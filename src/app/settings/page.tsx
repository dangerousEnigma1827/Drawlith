"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AppBand } from "@/features/scenes/app-band";
import { ACTIONS } from "@/features/editor/chrome/actions";
import { resetLayout } from "@/features/editor/layout";
import { withNewStyle } from "@/features/editor/new-styles";
import { SHAPES, shapeById } from "@/features/editor/shape-defs";
import { PRESETS, presetOf, takeWorkspace, type PresetId } from "@/features/editor/workspaces";
import { FACES, MORE_FACES } from "@/lib/faces";
import { BACKGROUNDS, DEFAULT_PREFERENCES, NEW_KINDS, savePreferences, usePreferences, type Preferences } from "@/lib/preferences";
import { newBoardUrl } from "@/lib/new-board";
import { isGuest, useSession } from "@/lib/session";
import { Button, Keys } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { Segmented } from "@/ui/segmented";
import { Select } from "@/ui/select";
import { Splash } from "@/ui/splash";
import { Switch } from "@/ui/switch";
import { BackgroundPicture, BoardsPicture, CanvasPreview, faceName, FinishPicture, GridPicture, NewThingsPreview, PreviewFaces, ShapePicture, SizePicture, ThemePicture, WeightPicture, WorkspacePreview } from "./previews";
import { sectionAt } from "./snap";

const SECTIONS = [
  ["general", "General"],
  ["canvas", "Canvas"],
  ["drawing", "New shapes and text"],
  ["workspace", "Workspace"],
  ["boards", "Boards"],
] as const;

const KIND_NAMES = { shape: "shapes", line: "lines and arrows", draw: "drawings", text: "text" };

export default function SettingsPage() {
  const session = useSession();
  const router = useRouter();
  const prefs = usePreferences();
  const [note, setNote] = useState<string | null>(null);
  /** What the settings were before they were reset. */
  const [before, setBefore] = useState<Preferences | null>(null);
  // What was saved is said for a moment; longer where it can be undone.
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => (setNote(null), setBefore(null)), before ? 12_000 : 3000);
    return () => clearTimeout(t);
  }, [note, before]);
  if (session.status === "loading") return <Splash busy title="Loading settings…" />;
  const account = session.status === "signed-in" && !isGuest(session.session);

  const change = async (to: Partial<Preferences>, message?: string) => {
    const where = await savePreferences({ ...prefs, ...to });
    setBefore(null);
    setNote(message ?? (where === "account" ? "Saved to your account." : "Saved in this browser."));
  };
  const set = <K extends keyof Preferences>(key: K, value: Preferences[K], message?: string) => {
    if (key === "toolbar" || key === "outline" || key === "properties") resetLayout(key);
    return change({ [key]: value }, message);
  };
  /** As change, with an Undo beside the message. */
  const clear = async (to: Partial<Preferences>, message: string) => {
    const was = prefs;
    await change(to, message);
    setBefore(was);
  };
  const preset = presetOf(prefs);
  const styled = NEW_KINDS.filter((k) => prefs.newStyles[k]);

  const undo = async () => {
    if (!before) return;
    resetLayout();
    await savePreferences(before);
    setBefore(null);
    setNote("Your settings are back.");
  };

  return (
    // --top: what stays over the page while it scrolls.
    <div className="flex min-h-dvh flex-col" style={{ "--top": account ? "64px" : "0px" } as CSSProperties}>
      <PreviewFaces />
      {account ? (
        <AppBand email={session.session.user.email ?? ""} onNew={() => router.push(newBoardUrl())} />
      ) : null}
      <main className="mx-auto w-full max-w-[960px] px-4 pt-8 pb-20 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1 rounded-[6px] text-[14px] text-muted hover:text-ink">
          <Icon name="back" size={16} />
          {account ? "All boards" : "Back"}
        </Link>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <h1 className="display text-[32px] leading-10 font-semibold">Settings</h1>
            <p className="mt-1 max-w-[60ch] text-[14px] text-muted">{account ? "Used on every device you sign in on." : "Used in this browser. Sign in to have them on every device."}</p>
          </div>
          <Button
            icon="restore"
            onClick={async () => {
              resetLayout();
              const was = prefs;
              await savePreferences(DEFAULT_PREFERENCES);
              setBefore(was);
              setNote("Everything is back to Drawlith's defaults, with your toolbar, favourite shapes and new-shape styles.");
            }}
          >
            Reset to defaults
          </Button>
        </div>

        <div className="mt-6 md:grid md:grid-cols-[176px_1fr] md:gap-10">
          <SectionNav />

          <div className="min-w-0 space-y-10 max-md:mt-6">
            <Section id="general" title="General">
              <Row label="Theme" hint="System follows your computer. The Dark theme switch in a menu changes this too.">
                <Segmented
                  label="Theme"
                  value={prefs.theme}
                  options={[["light", "Light", <ThemePicture key="l" theme="light" />], ["dark", "Dark", <ThemePicture key="d" theme="dark" />], ["system", "System", <ThemePicture key="s" theme="system" />]]}
                  onChange={(v) => void set("theme", v)}
                />
              </Row>
              <Row label="Reduce motion" hint="Menus, panels and switches change at once, without moving.">
                <Switch label="Reduce motion" on={prefs.reducedMotion} onChange={(v) => void set("reducedMotion", v)} />
              </Row>
              <Row label="Hints" hint="Short tips on an empty board and while drawing an arrow point by point.">
                <Switch label="Hints" on={prefs.hints} onChange={(v) => void set("hints", v)} />
              </Row>
            </Section>

            <Section id="canvas" title="Canvas" lead="How new boards and canvas pages start. A board you already have keeps its own background and grid.">
              <CanvasPreview prefs={prefs} />
              <Row label="Background" hint="White turns near-black in the dark theme. The others stay as they are.">
                <Segmented label="Background" value={prefs.background} options={BACKGROUNDS.map(([c, name]) => [c, name, <BackgroundPicture key={c} color={c} />] as const)} onChange={(v) => void set("background", v)} />
              </Row>
              <Row label="Show grid" hint="Lines to draw by. On their own they hold nothing in place.">
                <Switch label="Show grid" on={prefs.grid} onChange={(v) => void set("grid", v)} />
              </Row>
              <Row label="Grid size" hint="Used by the lines and by Snap to grid.">
                <Segmented
                  label="Grid size"
                  value={prefs.gridSize}
                  options={[[10, "Fine", <GridPicture key="f" size={10} />], [20, "Medium", <GridPicture key="m" size={20} />], [40, "Wide", <GridPicture key="w" size={40} />]]}
                  onChange={(v) => void set("gridSize", v)}
                />
              </Row>
              <Row label="Snap to grid" hint="What you move, draw and resize lands on the grid, whether or not it shows.">
                <Switch label="Snap to grid" on={prefs.snapToGrid} onChange={(v) => void set("snapToGrid", v)} />
              </Row>
              <Row label="Snap to objects" hint="What you move lines up with the edges and middles of other things. Every board opens with this.">
                <Switch label="Snap to objects" on={prefs.snapToObjects} onChange={(v) => void set("snapToObjects", v)} />
              </Row>
              <Row label="Use on every board" hint="Puts Show grid, Grid size and Snap to grid on the boards you already have, the next time each opens.">
                <Button
                  size="sm"
                  onClick={() =>
                    void set("gridAppliedAt", Date.now(), `Every board will use these the next time it opens: grid ${prefs.grid ? "on" : "off"}, Snap to grid ${prefs.snapToGrid ? "on" : "off"}.`)
                  }
                >
                  Apply to all boards
                </Button>
              </Row>
            </Section>

            <Section id="drawing" title="New shapes and text" lead="What new things start as. Restyling one on a board never changes these.">
              <NewThingsPreview prefs={prefs} />
              <Row label="Drawing finish" hint="Hand-drawn lines, or clean ones.">
                <Segmented label="Drawing finish" value={prefs.style} options={[["sketch", "Sketch", <FinishPicture key="s" clean={false} />], ["clean", "Clean", <FinishPicture key="c" clean />]]} onChange={(v) => void set("style", v)} />
              </Row>
              <Row label="Line weight">
                <Segmented
                  label="Line weight"
                  value={prefs.strokeWidth}
                  options={[[1, "Fine", <WeightPicture key="1" weight={1} />], [2, "Medium", <WeightPicture key="2" weight={2} />], [4, "Heavy", <WeightPicture key="4" weight={4} />]]}
                  onChange={(v) => void set("strokeWidth", v)}
                />
              </Row>
              <Row label="Typeface" hint={[...FACES, ...MORE_FACES].find((f) => f.id === prefs.fontFamily)?.hint}>
                <Select label="Typeface" value={prefs.fontFamily} options={[...FACES, ...MORE_FACES].map((f) => ({ value: f.id, label: f.name, style: { fontFamily: faceName(f.id), fontSize: 17 } }))} onChange={(v) => void set("fontFamily", v)} />
              </Row>
              <Row label="Text size">
                <Segmented
                  label="Text size"
                  value={prefs.fontSize}
                  options={([[16, "Caption"], [20, "Body"], [28, "Heading"], [36, "Title"]] as const).map(([v, name]) => [v, name, <SizePicture key={v} size={v} face={prefs.fontFamily} />] as const)}
                  onChange={(v) => void set("fontSize", v)}
                />
              </Row>
              <Row
                label="Styles you gave new things"
                hint={
                  styled.length
                    ? `New ${styled.map((k) => KIND_NAMES[k]).join(", ")} start with a style you gave them on a board, whatever is set above.`
                    : "None yet. Select something on a board and use “Use for new…” in its panel."
                }
              >
                {styled.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {styled.map((k) => (
                      <Button key={k} size="sm" onClick={() => void clear({ newStyles: withNewStyle(prefs.newStyles, k, {}) }, `New ${KIND_NAMES[k]} start as set here.`)}>
                        Reset {KIND_NAMES[k]}
                      </Button>
                    ))}
                  </div>
                )}
              </Row>
              <Row label={ACTIONS.keepTool.label} hint="Draw one shape after another without picking the tool again.">
                <Switch label={ACTIONS.keepTool.label} on={prefs.keepTool} onChange={(v) => void set("keepTool", v)} />
              </Row>
            </Section>

            <Section id="workspace" title="Workspace" lead="What is around the canvas when a board opens.">
              <WorkspacePreview prefs={prefs} />
              <Row label="Toolbar" hint={`${ACTIONS.toolbar.shortcut} hides and shows it on a board.`}>
                <Segmented label="Toolbar" value={prefs.toolbar} options={[["full", "Icons and labels"], ["compact", "Icons only"], ["hidden", "Hidden"]]} onChange={(v) => void set("toolbar", v)} />
              </Row>
              <Row label="Tools set up for" hint={`${PRESETS.find((p) => p.id === preset)?.hint ?? "The arrangement you made yourself."} Right-click the toolbar on a board to make your own; it is kept when you pick another.`}>
                <Select
                  label="Tools set up for"
                  value={preset}
                  options={[...PRESETS.map((p): { value: PresetId | "own"; label: string } => ({ value: p.id, label: p.name })), ...(preset === "own" || prefs.ownWorkspace ? [{ value: "own" as const, label: "Your own" }] : [])]}
                  onChange={(v) => void change(takeWorkspace(prefs, v))}
                />
              </Row>
              <Row label="First shape" hint="What the toolbar's shapes button draws when a board opens.">
                <Select label="First shape" value={prefs.firstShape} options={SHAPES.map((d) => ({ value: d.id, label: d.label, picture: <ShapePicture def={d} /> }))} onChange={(v) => void set("firstShape", v)} />
              </Row>
              <Row label="Favourite shapes" hint={prefs.favouriteShapes.flatMap((id) => shapeById(id)?.label ?? []).join(", ") || "None yet. The star beside a shape in the shape picker adds it."}>
                {prefs.favouriteShapes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-muted">
                    {SHAPES.filter((d) => prefs.favouriteShapes.includes(d.id)).map((d) => (
                      <ShapePicture key={d.id} def={d} size={20} />
                    ))}
                    <Button size="sm" onClick={() => void clear({ favouriteShapes: [] }, "Your favourite shapes are cleared.")}>
                      Clear
                    </Button>
                  </div>
                )}
              </Row>
              <Row label="Properties" hint={`The style of what you select: a panel on the right, or a small bar beside it. ${ACTIONS.properties.shortcut} hides and shows it.`}>
                <Segmented label="Properties" value={prefs.properties} options={[["full", "Panel"], ["compact", "Bar only"], ["hidden", "Hidden"]]} onChange={(v) => void set("properties", v)} />
              </Row>
              <Row label={ACTIONS.leftPanel.label} hint={`Everything written on a board, and its layers, on the left. ${ACTIONS.leftPanel.shortcut} hides and shows it.`}>
                <Switch label="Outline panel" on={prefs.outline} onChange={(v) => void set("outline", v)} />
              </Row>
              <Row label="Keyboard shortcuts" hint="Press this on any board to see them all.">
                <Keys combo="?" />
              </Row>
            </Section>

            <Section id="boards" title="Boards">
              <Row label="Show boards as">
                <Segmented label="Show boards as" value={prefs.boardsView} options={[["grid", "Grid", <BoardsPicture key="g" view="grid" />], ["list", "List", <BoardsPicture key="l" view="list" />]]} onChange={(v) => void set("boardsView", v)} />
              </Row>
              <Row label="Sort boards by">
                <Segmented label="Sort boards by" value={prefs.boardsSort} options={[["updated", "Last edited"], ["created", "Created"], ["name", "Name"]]} onChange={(v) => void set("boardsSort", v)} />
              </Row>
              <Row label="Name new boards" hint="A new board opens with its name selected, ready to type.">
                <Switch label="Name new boards" on={prefs.nameNewBoards} onChange={(v) => void set("nameNewBoards", v)} />
              </Row>
            </Section>
          </div>
        </div>
      </main>
      <p
        role="status"
        aria-live="polite"
        className={note ? "fixed bottom-4 left-1/2 z-40 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-[10px] bg-inst px-4 py-2.5 text-[14px] text-on-inst shadow-inst" : "sr-only"}
      >
        {note}
        {note && before && (
          <button type="button" onClick={() => void undo()} className="ml-3 rounded-[4px] font-semibold underline underline-offset-4">
            Undo
          </button>
        )}
      </p>
    </div>
  );
}

/** The sections, with the one being read marked: a column beside them, or a strip on top where there is no room. */
function SectionNav() {
  const [active, setActive] = useState<string>(SECTIONS[0][0]);
  const list = useRef<HTMLUListElement>(null);
  /** A section you chose stays marked until you scroll on, even one too short to reach the top. */
  const chosen = useRef(false);
  useEffect(() => {
    const read = () => {
      if (chosen.current) return;
      const tops = SECTIONS.map(([id]) => document.getElementById(id)!.getBoundingClientRect().top);
      setActive(SECTIONS[sectionAt(tops, 160, innerHeight + scrollY >= document.documentElement.scrollHeight - 2)][0]);
    };
    const release = () => (chosen.current = false);
    const byHand = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    addEventListener("scroll", read, { passive: true });
    addEventListener("resize", read);
    for (const e of byHand) addEventListener(e, release, { passive: true, capture: true });
    // The page opens on a loading screen, so the browser had nowhere to go for a link to a section.
    const linked = SECTIONS.find(([id]) => `#${id}` === location.hash)?.[0];
    if (linked) document.getElementById(linked)!.scrollIntoView();
    read();
    return () => {
      removeEventListener("scroll", read);
      removeEventListener("resize", read);
      for (const e of byHand) removeEventListener(e, release, { capture: true });
    };
  }, []);
  // In the strip, keep the marked one in sight.
  useEffect(() => {
    const ul = list.current!;
    const a = ul.querySelector<HTMLElement>("[aria-current]");
    if (a && ul.scrollWidth > ul.clientWidth) ul.scrollTo({ left: a.offsetLeft - (ul.clientWidth - a.offsetWidth) / 2 });
  }, [active]);
  return (
    <nav aria-label="Settings sections" className="sticky top-(--top) z-20 bg-paper max-md:-mx-4 max-md:border-b max-md:border-rule max-md:sm:-mx-6 md:top-[calc(var(--top)+24px)] md:self-start">
      <ul ref={list} className="relative flex gap-1 max-md:overflow-x-auto max-md:px-4 max-md:py-2 max-md:[scrollbar-width:none] max-md:sm:px-6 md:flex-col">
        {SECTIONS.map(([id, label]) => (
          <li key={id} className="shrink-0">
            <a
              href={`#${id}`}
              aria-current={active === id ? "location" : undefined}
              onClick={() => {
                chosen.current = true;
                setActive(id);
              }}
              className={`focus-inset flex h-9 items-center rounded-[8px] px-3 text-[14px] whitespace-nowrap ${active === id ? "bg-paper-3 font-semibold text-ink" : "text-muted hover:bg-paper-2 hover:text-ink"}`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-[calc(var(--top)+68px)] md:scroll-mt-[calc(var(--top)+24px)]">
      <h2 id={`${id}-title`} className="text-[19px] leading-7 font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      {lead && <p className="mt-0.5 text-[14px] text-muted">{lead}</p>}
      <div className="mt-3 divide-y divide-rule border-y border-rule">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-label={label} aria-describedby={hint && id} className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:gap-6">
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium">{label}</p>
        {hint && (
          <p id={id} className="mt-0.5 max-w-[56ch] text-[13.5px] leading-5 text-muted">
            {hint}
          </p>
        )}
      </div>
      <div className="max-w-full sm:max-w-[65%] sm:shrink-0">{children}</div>
    </div>
  );
}
