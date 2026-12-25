"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/ui/icons";
import { flattenRichBlocks } from "./rich-flatten";
import { loadDrawing, mergeDelta, watchDrawing, type DrawingState } from "./drawing-source";

export interface DrawingOptions {
  /** The document this editor shows; drawings made from it belong to it. */
  docId: string;
  canEdit: boolean;
  /** Open the full canvas editor for a drawing. */
  onEdit(pageId: string): void;
  /** Go to a linked canvas page. */
  onOpenPage(pageId: string): void;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    drawing: { insertDrawing: (pageId: string, frameId?: string) => ReturnType };
  }
}

const MIN_H = 160;
const MAX_H = 1400;

/**
 * A canvas inside a document: either a drawing that belongs to this document, or a canvas page of
 * the board linked here. It is shown live from the canvas's own elements (rendered as SVG, so
 * many fit on a page) and opens in the full canvas editor to change it.
 */
export const Drawing = Node.create<DrawingOptions>({
  name: "drawing",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions: () => ({ docId: "", canEdit: false, onEdit: () => {}, onOpenPage: () => {} }),
  addAttributes() {
    return {
      pageId: { default: null, parseHTML: (el) => el.getAttribute("data-page"), renderHTML: (a) => ({ "data-page": a.pageId }) },
      /** Only this frame of the canvas; all of it without one. */
      frameId: { default: null, parseHTML: (el) => el.getAttribute("data-frame"), renderHTML: (a) => (a.frameId ? { "data-frame": a.frameId } : {}) },
      height: {
        default: 380,
        parseHTML: (el) => Number(el.getAttribute("data-height")) || 380,
        renderHTML: (a) => ({ "data-height": a.height }),
      },
    };
  },
  parseHTML: () => [{ tag: "div[data-drawing]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-drawing": "" })],
  addCommands() {
    return {
      insertDrawing:
        (pageId, frameId) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { pageId, frameId: frameId ?? null } }),
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(DrawingView);
  },
});

type View = { x: number; y: number; s: number };

function DrawingView({ node, updateAttributes, selected, extension }: ReactNodeViewProps) {
  const opts = extension.options as DrawingOptions;
  const pageId = node.attrs.pageId as string;
  const frameId = node.attrs.frameId as string | null;
  const height = node.attrs.height as number;
  const [state, setState] = useState<DrawingState>({ kind: "loading" });
  const [embedded, setEmbedded] = useState<boolean | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);

  const reload = useCallback(() => {
    void loadDrawing(pageId).then((s) => {
      setState(s);
      if (s.kind === "ready") setEmbedded(s.embeddedIn === opts.docId);
    });
  }, [pageId, opts.docId]);

  // Load, then follow the canvas live: deltas are merged; a "pull" or reconnect reloads.
  useEffect(() => {
    reload();
    return watchDrawing(pageId, (delta) => {
      if (!delta) return reload();
      setState((s) => (s.kind === "ready" ? { ...s, elements: mergeDelta(s.elements, delta) } : s));
    });
  }, [pageId, reload]);

  const frame = frameId && state.kind === "ready" ? state.elements.find((e) => e.id === frameId) : undefined;
  /** The frame was deleted from its canvas. */
  const gone = !!frameId && state.kind === "ready" && !frame;

  // Render (a little after the last change, so live drawing doesn't re-render every stroke).
  useEffect(() => {
    if (state.kind !== "ready") return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const [{ exportToSvg }, { installEffects }] = await Promise.all([import("@excalidraw/excalidraw"), import("@/features/editor/draw-effects")]);
      installEffects();
      if (cancelled || !holder.current) return;
      if (!state.elements.length || gone) {
        holder.current.replaceChildren();
        setSize(null);
        return;
      }
      const svg = await exportToSvg({
        elements: flattenRichBlocks(state.elements as never),
        files: Object.fromEntries(state.files.map((f) => [f.id, f])),
        appState: { viewBackgroundColor: (state.appState.viewBackgroundColor as string) ?? "#ffffff", exportBackground: false, exportWithDarkMode: false },
        // A frame is shown as its own page, without its outline or name.
        ...(frame ? { exportingFrame: frame as never, exportPadding: 0 } : { exportPadding: 24 }),
      });
      if (cancelled || !holder.current) return;
      const w = Number(svg.getAttribute("width")) || 1;
      const h = Number(svg.getAttribute("height")) || 1;
      svg.setAttribute("aria-hidden", "true");
      holder.current.replaceChildren(svg);
      setSize({ w, h });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [state, frame, gone]);

  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    const ro = new ResizeObserver(() => setBox({ w: vp.clientWidth, h: vp.clientHeight }));
    ro.observe(vp);
    return () => ro.disconnect();
  }, []);
  // Until moved by hand, the drawing is fitted into the block.
  const fitted = (): View | null => {
    if (!size || !box) return null;
    const s = Math.min(box.w / size.w, box.h / size.h, 2);
    return { s, x: (box.w - size.w * s) / 2, y: (box.h - size.h * s) / 2 };
  };
  const shown = view ?? fitted();

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const cur = shown;
    if (!box || !cur) return;
    const px = cx ?? box.w / 2;
    const py = cy ?? box.h / 2;
    const s = Math.min(8, Math.max(0.05, cur.s * factor));
    setView({ s, x: px - ((px - cur.x) * s) / cur.s, y: py - ((py - cur.y) * s) / cur.s });
  };

  // Ctrl/⌘ + wheel (and trackpad pinch) zooms; a plain wheel keeps scrolling the document.
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  });

  const drag = useRef<{ x: number; y: number; v: View } | null>(null);
  const resize = useRef<{ y: number; h: number } | null>(null);
  const [liveH, setLiveH] = useState<number | null>(null);

  const page = state.kind === "ready" ? state.title : "";
  const frameName = frame ? (frame.name as string | null) || "Frame" : "";
  const title = frameName || page;
  const count = state.kind === "ready" ? state.elements.length : 0;
  return (
    <NodeViewWrapper
      className={`drawing-block my-5 overflow-hidden rounded-[12px] bg-paper shadow-[0_0_0_1px_var(--rule)] ${selected ? "outline-2 outline-offset-2 outline-cobalt" : ""}`}
      contentEditable={false}
    >
      <div className="flex h-11 items-center gap-1 border-b border-rule px-2" data-drag-handle="">
        <Icon name="canvasPage" size={16} className="ml-1 shrink-0 text-muted" />
        <span className="min-w-0 truncate text-[14px] font-medium">{title || "Drawing"}</span>
        <span className="shrink-0 text-[13px] text-muted">{frame ? `· Frame in ${page}` : embedded === false ? "· Linked canvas" : ""}</span>
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          <BlockButton label="Zoom out" onPress={() => zoomAt(1 / 1.25)}>
            <Icon name="minus" size={16} />
          </BlockButton>
          <BlockButton label="Fit the drawing" onPress={() => setView(null)}>
            <span className="min-w-10 text-[13px] tabular-nums">{shown ? `${Math.round(shown.s * 100)}%` : "Fit"}</span>
          </BlockButton>
          <BlockButton label="Zoom in" onPress={() => zoomAt(1.25)}>
            <Icon name="plus" size={16} />
          </BlockButton>
          {embedded === false && (
            <BlockButton label="Open this canvas" onPress={() => opts.onOpenPage(pageId)}>
              <Icon name="open" size={16} />
            </BlockButton>
          )}
          {opts.canEdit && state.kind === "ready" && (
            <button
              type="button"
              onClick={() => opts.onEdit(pageId)}
              className="ml-1 h-8 rounded-[7px] bg-ink px-3 text-[13px] font-semibold text-paper hover:bg-ink/85"
            >
              Edit drawing
            </button>
          )}
        </span>
      </div>
      <div
        ref={viewport}
        className="relative cursor-grab touch-pan-y overflow-hidden bg-white active:cursor-grabbing"
        style={{ height: liveH ?? height }}
        onDoubleClick={() => opts.canEdit && state.kind === "ready" && opts.onEdit(pageId)}
        onPointerDown={(e) => {
          if (!shown || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, v: shown };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setView({ ...d.v, x: d.v.x + e.clientX - d.x, y: d.v.y + e.clientY - d.y });
        }}
        onPointerUp={() => (drag.current = null)}
        // A finger moving up or down scrolls the document instead.
        onPointerCancel={() => (drag.current = null)}
      >
        <div
          ref={holder}
          className="absolute top-0 left-0 origin-top-left"
          style={shown ? { transform: `translate(${shown.x}px, ${shown.y}px) scale(${shown.s})` } : { visibility: "hidden" }}
        />
        {gone ? (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-6 text-center text-[14px] text-muted">
            <p>The frame shown here was deleted from “{page}”.</p>
            {opts.canEdit && (
              <button type="button" onClick={() => updateAttributes({ frameId: null })} className="h-8 rounded-[7px] border border-rule-strong px-3 text-[13px] font-semibold text-[#1b1d23] hover:border-[#1b1d23]">
                Show the whole canvas
              </button>
            )}
          </div>
        ) : state.kind !== "ready" || !count ? (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-[14px] text-muted">
            {state.kind === "loading"
              ? "Loading drawing…"
              : state.kind === "denied"
                ? "This drawing isn't shared with you."
                : state.kind === "offline"
                  ? "This drawing hasn't been opened on this device, so it can't be shown offline."
                  : opts.canEdit
                    ? "An empty drawing. Double-click or choose Edit drawing to start."
                    : "An empty drawing."}
          </div>
        ) : null}
        <p className="sr-only">
          {title ? `Drawing: ${title}` : "Drawing"}, {count} {count === 1 ? "shape" : "shapes"}
        </p>
      </div>
      {opts.canEdit && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Drawing height"
          aria-valuenow={height}
          aria-valuemin={MIN_H}
          aria-valuemax={MAX_H}
          tabIndex={0}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 80 : 20;
            if (e.key === "ArrowDown") updateAttributes({ height: Math.min(MAX_H, height + step) });
            else if (e.key === "ArrowUp") updateAttributes({ height: Math.max(MIN_H, height - step) });
            else return;
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            resize.current = { y: e.clientY, h: height };
          }}
          onPointerMove={(e) => {
            const r = resize.current;
            if (r) setLiveH(Math.min(MAX_H, Math.max(MIN_H, r.h + e.clientY - r.y)));
          }}
          onPointerUp={() => {
            if (liveH !== null) updateAttributes({ height: Math.round(liveH) });
            resize.current = null;
            setLiveH(null);
          }}
          className="group grid h-3 cursor-ns-resize place-items-center border-t border-rule outline-none focus-visible:bg-cobalt-soft"
        >
          <span className="h-1 w-10 rounded-full bg-rule-strong group-hover:bg-muted" />
        </div>
      )}
    </NodeViewWrapper>
  );
}

function BlockButton({ label, onPress, children }: { label: string; onPress(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onPress}
      className="grid h-8 min-w-8 place-items-center rounded-[7px] px-1 text-muted hover:bg-paper-2 hover:text-ink"
    >
      {children}
    </button>
  );
}
