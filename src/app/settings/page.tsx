"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AppBand } from "@/features/scenes/app-band";
import { ACTIONS } from "@/features/editor/chrome/actions";
import type { Pen } from "@/features/editor/editor-ui";
import { resetLayout } from "@/features/editor/layout";
import { penFor, withNewStyle } from "@/features/editor/new-styles";
import { SHAPES, shapeById } from "@/features/editor/shape-defs";
import { PRESETS, presetOf, takeWorkspace, type PresetId } from "@/features/editor/workspaces";
import { FACES, faceFile, MORE_FACES } from "@/lib/faces";
import { BACKGROUNDS, DEFAULT_PREFERENCES, NEW_KINDS, savePreferences, usePreferences, type Preferences } from "@/lib/preferences";
import { isGuest, useSession } from "@/lib/session";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { Splash } from "@/ui/splash";

const SECTIONS = [
  ["canvas", "Canvas"],
  ["appearance", "Appearance"],
  ["drawing", "Drawing"],
  ["toolbar", "Toolbar and shapes"],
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

  return (
    <div className="flex min-h-dvh flex-col">
      {account ? (
        <AppBand email={session.session.user.email ?? ""} onNew={() => router.push(`/board?id=${crypto.randomUUID()}&new=1`)} />
      ) : null}
      <main className="mx-auto w-full max-w-[960px] px-4 pt-8 pb-28 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1 rounded-[6px] text-[14px] text-muted outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt">
          <Icon name="back" size={16} />
          {account ? "All boards" : "Back"}
        </Link>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="display text-[32px] leading-10 font-semibold">Settings</h1>
            <p className="mt-1 max-w-[60ch] text-[14px] text-muted">
              {account
                ? "How new boards start and how Drawlith behaves, on every device you sign in on. A board you change keeps its own background and grid."
                : "How new boards start and how Drawlith behaves in this browser. Sign in to use them on every device."}
              {" Reset to defaults also clears your toolbar arrangement, favourite shapes and the styles you gave new shapes."}
            </p>
          </div>
          <Button
            icon="restore"
            onClick={async () => {
              resetLayout();
              const was = prefs;
              await savePreferences(DEFAULT_PREFERENCES);
              setBefore(was);
              setNote("Everything here is back to Drawlith's defaults.");
            }}
          >
            Reset to defaults
          </Button>
        </div>
        <p role="status" aria-live="polite" className="mt-3 h-5 text-[13px] text-muted">
          {note}
          {before && (
            <button
              type="button"
              onClick={async () => {
                resetLayout();
                await savePreferences(before);
                setBefore(null);
                setNote("Your settings are back.");
              }}
              className="ml-2 font-medium text-ink underline underline-offset-4"
            >
              Undo
            </button>
          )}
        </p>

        <div className="mt-4 grid gap-10 md:grid-cols-[168px_1fr]">
          <nav aria-label="Settings sections" className="hidden md:block">
            <ul className="sticky top-24 space-y-0.5">
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="flex h-9 items-center rounded-[8px] px-3 text-[14px] text-muted outline-none hover:bg-paper-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="min-w-0 space-y-12">
            <Section id="canvas" title="Canvas" lead="Where every new board and canvas page starts. To change the grid of a board you already have, use the menu on that board.">
              <BoardPreview prefs={prefs} />
              <Row label="Background" hint="The colour of new boards.">
                <div role="radiogroup" aria-label="Background" className="flex gap-1.5">
                  {BACKGROUNDS.map(([c, name]) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={prefs.background === c}
                      aria-label={name}
                      title={name}
                      onClick={() => void set("background", c)}
                      className={`size-8 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${prefs.background === c ? "ring-2 ring-cobalt ring-offset-2 ring-offset-paper" : ""}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </Row>
              <Row label="Show grid" hint="New boards open with grid lines. They are only a guide: nothing snaps to them unless Snap to grid is on.">
                <Toggle label="Show grid" on={prefs.grid} onChange={(v) => void set("grid", v)} />
              </Row>
              <Row label="Grid size" hint="Space between grid lines.">
                <Choice label="Grid size" value={prefs.gridSize} options={[[10, "Fine"], [20, "Medium"], [40, "Wide"]]} onChange={(v) => void set("gridSize", v)} />
              </Row>
              <Row label="Snap to grid" hint="On new boards, what you move, draw and resize lands on the grid, whether or not it shows.">
                <Toggle label="Snap to grid" on={prefs.snapToGrid} onChange={(v) => void set("snapToGrid", v)} />
              </Row>
              <Row label="Snap to objects" hint="Shapes line up with the edges and centres of others as you move them. Every board opens with this setting.">
                <Toggle label="Snap to objects" on={prefs.snapToObjects} onChange={(v) => void set("snapToObjects", v)} />
              </Row>
              <Row label="Use on every board" hint="Boards you already have keep their own grid settings. This puts Show grid, Grid size and Snap to grid on all of them the next time each opens.">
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

            <Section id="appearance" title="Appearance">
              <Row label="Theme" hint="System follows your computer's light or dark setting. The Dark theme switch in a menu chooses Light or Dark instead of System.">
                <Choice label="Theme" value={prefs.theme} options={[["light", "Light"], ["dark", "Dark"], ["system", "System"]]} onChange={(v) => void set("theme", v)} />
              </Row>
              <Row label="Toolbar" hint={`The tools at the bottom of a board. ${ACTIONS.toolbar.shortcut} hides and shows it there.`}>
                <Choice label="Toolbar" value={prefs.toolbar} options={[["full", "Icons and labels"], ["compact", "Icons only"], ["hidden", "Hidden"]]} onChange={(v) => void set("toolbar", v)} />
              </Row>
              <Row label="Properties" hint="The style of what you select: a panel on the right, or a small bar beside the selection.">
                <Choice label="Properties" value={prefs.properties} options={[["full", "Panel"], ["compact", "Bar only"], ["hidden", "Hidden"]]} onChange={(v) => void set("properties", v)} />
              </Row>
              <Row label={ACTIONS.leftPanel.label} hint={`Everything written on a board, and its layers, on the left. ${ACTIONS.leftPanel.shortcut} hides and shows it there.`}>
                <Toggle label="Outline panel" on={prefs.outline} onChange={(v) => void set("outline", v)} />
              </Row>
              <Row label="Reduce motion" hint="Menus and panels appear without animating.">
                <Toggle label="Reduce motion" on={prefs.reducedMotion} onChange={(v) => void set("reducedMotion", v)} />
              </Row>
            </Section>

            <Section id="drawing" title="Drawing" lead="What new shapes and text start as. Restyling a shape never changes these.">
              <Row label="Style" hint="Hand-drawn lines, or clean ones.">
                <Choice label="Style" value={prefs.style} options={[["sketch", "Sketch"], ["clean", "Clean"]]} onChange={(v) => void set("style", v)} />
              </Row>
              <Row label="Line weight">
                <Choice label="Line weight" value={prefs.strokeWidth} options={[[1, "Fine"], [2, "Medium"], [4, "Heavy"]]} onChange={(v) => void set("strokeWidth", v)} />
              </Row>
              <Row label="Typeface">
                <Select label="Typeface" value={prefs.fontFamily} options={[...FACES, ...MORE_FACES].map((f) => [f.id, f.name])} onChange={(v) => void set("fontFamily", Number(v))} />
              </Row>
              <Row label="Text size">
                <Choice label="Text size" value={prefs.fontSize} options={[[16, "Caption"], [20, "Body"], [28, "Heading"], [36, "Title"]]} onChange={(v) => void set("fontSize", v)} />
              </Row>
              <Row label={ACTIONS.keepTool.label} hint="Draw one shape after another without picking the tool again. Each shape still ends when you let go.">
                <Toggle label={ACTIONS.keepTool.label} on={prefs.keepTool} onChange={(v) => void set("keepTool", v)} />
              </Row>
              <Row label="Hints" hint="Short tips on an empty board and while drawing an arrow point by point.">
                <Toggle label="Hints" on={prefs.hints} onChange={(v) => void set("hints", v)} />
              </Row>
            </Section>

            <Section id="toolbar" title="Toolbar and shapes" lead="Your tools and shapes, the same on every board. You can also change these on a board: right-click the toolbar, or open the shape picker.">
              <Row label="Set up the toolbar for" hint={`${PRESETS.find((p) => p.id === preset)?.hint ?? "The arrangement you made yourself."} An arrangement of your own is kept when you pick another.`}>
                <Select
                  label="Set up the toolbar for"
                  value={preset}
                  options={[...PRESETS.map((p): [string, string] => [p.id, p.name]), ...(preset === "own" || prefs.ownWorkspace ? [["own", "Your own"] as [string, string]] : [])]}
                  onChange={(v) => void change(takeWorkspace(prefs, v as PresetId | "own"))}
                />
              </Row>
              <Row label="First shape" hint="What the toolbar's shapes button draws when a board opens.">
                <Select label="First shape" value={prefs.firstShape} options={SHAPES.map((d) => [d.id, d.label])} onChange={(v) => void set("firstShape", v)} />
              </Row>
              <Row label="Favourite shapes" hint={prefs.favouriteShapes.flatMap((id) => shapeById(id)?.label ?? []).join(", ") || "None yet. The star beside a shape in the shape picker adds it."}>
                {prefs.favouriteShapes.length > 0 && (
                  <Button size="sm" onClick={() => void clear({ favouriteShapes: [] }, "Your favourite shapes are cleared.")}>
                    Clear
                  </Button>
                )}
              </Row>
              <Row
                label="Styles you gave new shapes"
                hint={
                  styled.length
                    ? `New ${styled.map((k) => KIND_NAMES[k]).join(", ")} start with a style you gave them on a board, whatever Drawing says above.`
                    : "None yet. Select something on a board and use “Use for new…” in its panel."
                }
              >
                <div className="flex flex-wrap gap-1.5">
                  {styled.map((k) => (
                    <Button key={k} size="sm" onClick={() => void clear({ newStyles: withNewStyle(prefs.newStyles, k, {}) }, `New ${KIND_NAMES[k]} start as set under Drawing.`)}>
                      Reset {KIND_NAMES[k]}
                    </Button>
                  ))}
                </div>
              </Row>
            </Section>

            <Section id="boards" title="Boards">
              <Row label="Name new boards" hint="A new board opens with its name selected, ready to type.">
                <Toggle label="Name new boards" on={prefs.nameNewBoards} onChange={(v) => void set("nameNewBoards", v)} />
              </Row>
              <Row label="Show boards as">
                <Choice label="Show boards as" value={prefs.boardsView} options={[["grid", "Grid"], ["list", "List"]]} onChange={(v) => void set("boardsView", v)} />
              </Row>
              <Row label="Sort boards by">
                <Choice label="Sort boards by" value={prefs.boardsSort} options={[["updated", "Last edited"], ["created", "Created"], ["name", "Name"]]} onChange={(v) => void set("boardsSort", v)} />
              </Row>
              <Row label="Keyboard shortcuts" hint="Press ? on any board to see them all.">
                <span className="grid h-8 min-w-8 place-items-center rounded-[6px] border border-rule px-2 text-[13px] font-semibold">?</span>
              </Row>
            </Section>
          </div>
        </div>
      </main>
    </div>
  );
}

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className="text-[19px] leading-7 font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      {lead && <p className="mt-0.5 text-[14px] text-muted">{lead}</p>}
      <div className="mt-3 divide-y divide-rule border-y border-rule">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:gap-6">
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium">{label}</p>
        {hint && <p className="mt-0.5 max-w-[56ch] text-[13.5px] leading-5 text-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 rounded-full outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${on ? "bg-cobalt" : "bg-rule-strong"}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-[9px] bg-paper-2 p-0.5">
      {options.map(([v, name]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`h-8 rounded-[7px] px-3 text-[13.5px] outline-none transition-colors focus-visible:outline-2 focus-visible:outline-cobalt ${
            value === v ? "bg-paper font-semibold text-ink shadow-[0_1px_2px_rgb(10_12_20/0.12)]" : "text-muted hover:text-ink"
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(v: string): void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field h-9 cursor-pointer rounded-[8px] px-2.5 text-[14px]">
      {options.map(([v, name]) => (
        <option key={v} value={v}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** Loads a typeface for the preview, under a name of its own. */
function usePreviewFace(id: number) {
  const family = `Preview ${id}`;
  useEffect(() => {
    const face = new FontFace(family, `url("${faceFile(id)}")`);
    document.fonts.add(face);
    face.load().catch(() => {}); // The page's own face stands in.
  }, [id, family]);
  return family;
}

const DASH: Record<string, string> = { dashed: "8 7", dotted: "1.5 6" };
/** The line of a new thing, as an SVG draws it. */
const lineOf = (p: Pen) => ({ stroke: p.strokeColor, strokeWidth: p.strokeWidth, strokeDasharray: DASH[p.strokeStyle], opacity: p.opacity / 100 });

/** A new board as your settings make it: its background, its grid, and a shape, an arrow and a text as new ones start. */
function BoardPreview({ prefs }: { prefs: Preferences }) {
  const step = prefs.gridSize * 0.9;
  const [shape, line, text] = [penFor(prefs, "shape"), penFor(prefs, "line"), penFor(prefs, "text")];
  const family = usePreviewFace(text.fontFamily);
  return (
    <div className="py-4">
      <svg viewBox="0 0 560 120" role="img" aria-label="A new board with these settings" className="h-[120px] w-full rounded-[10px] border border-rule" style={{ background: prefs.background }}>
        {prefs.grid && (
          <g stroke="#dde1e6" strokeWidth="1">
            {Array.from({ length: Math.ceil(560 / step) }, (_, i) => (
              <line key={`v${i}`} x1={i * step} y1="0" x2={i * step} y2="120" />
            ))}
            {Array.from({ length: Math.ceil(120 / step) }, (_, i) => (
              <line key={`h${i}`} x1="0" y1={i * step} x2="560" y2={i * step} />
            ))}
          </g>
        )}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path {...lineOf(shape)} fill={shape.backgroundColor === "transparent" ? "none" : shape.backgroundColor} d={shape.roughness ? "M60 34c40-2 80 1 120-1M58 34c1 18-1 36 1 54M60 88c40 1 80-1 121 1M180 33c-1 19 1 36 0 55" : "M60 34h120v54H60z"} />
          <path {...lineOf(line)} d={line.roughness ? "M200 61c30 1 60-2 92 0M282 52l11 9-11 9" : "M200 61h92M282 52l10 9-10 9"} />
        </g>
        <text x="320" y="68" fill={text.strokeColor} opacity={text.opacity / 100} fontSize={text.fontSize} fontFamily={`"${family}", sans-serif`}>
          New idea
        </text>
      </svg>
    </div>
  );
}
