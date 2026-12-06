import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { IconName } from "@/ui/icons";
import { freeSpot } from "./sticky-note";

type Skeleton = Record<string, unknown>;

const INK = "#1b1d23";
const flat = { roughness: 0, strokeWidth: 1, fillStyle: "solid" } as const;

/** A box with words in it, written from the top left. */
function box(x: number, y: number, width: number, height: number, text: string, extra: Skeleton = {}): Skeleton {
  return {
    type: "rectangle",
    x,
    y,
    width,
    height,
    backgroundColor: "#ffffff",
    strokeColor: "#adb5bd",
    roundness: { type: 3 },
    ...flat,
    ...extra,
    label: { text, fontSize: 18, fontFamily: 6, textAlign: "left", verticalAlign: "top", strokeColor: INK },
  };
}
const heading = (x: number, y: number, text: string, fontSize = 28): Skeleton => ({ type: "text", x, y, text, fontSize, fontFamily: 6, strokeColor: INK });
const note = (x: number, y: number, text: string, fill = "#ffe58a"): Skeleton =>
  box(x, y, 220, 110, text, { backgroundColor: fill, strokeColor: "transparent" });
/** A named frame holding the given elements (they move with it, and it becomes a page in PDFs). */
function frame(x: number, y: number, width: number, height: number, name: string, kids: Skeleton[] = []): Skeleton[] {
  const named = kids.map((k, i) => ({ ...k, id: (k.id as string | undefined) ?? `${name}-${i}` }));
  return [{ type: "frame", x, y, width, height, name, children: named.map((k) => k.id) }, ...named];
}

export interface Template {
  id: string;
  name: string;
  hint: string;
  icon: IconName;
  /** Built at the origin; placed in the middle of the view when inserted. */
  build(): { width: number; height: number; elements: Skeleton[] };
}

export const TEMPLATES: Template[] = [
  {
    id: "kanban",
    name: "Kanban board",
    hint: "To do, doing and done, as frames you can drag notes between.",
    icon: "boards",
    build: () => {
      const cols = ["To do", "Doing", "Done"];
      return {
        width: 3 * 280 + 2 * 40,
        height: 560,
        elements: [
          ...frame(0, 0, 280, 560, cols[0], [note(30, 40, "Write the first task here"), note(30, 170, "Another task", "#c6e2ff")]),
          ...frame(320, 0, 280, 560, cols[1], [note(350, 40, "In progress", "#ffd5a8")]),
          ...frame(640, 0, 280, 560, cols[2], [note(670, 40, "Finished", "#c9f0cf")]),
        ],
      };
    },
  },
  {
    id: "meeting",
    name: "Meeting notes",
    hint: "Who, what was discussed, what was decided and who does what next.",
    icon: "note",
    build: () => ({
      width: 640,
      height: 720,
      elements: frame(0, 0, 640, 720, "Meeting notes", [
        heading(32, 32, "Meeting title"),
        box(32, 90, 576, 56, "Date ·  Attendees "),
        box(32, 170, 576, 150, "Agenda\n• \n• \n• "),
        box(32, 340, 576, 150, "Notes\n"),
        box(32, 510, 280, 180, "Decisions\n• "),
        box(328, 510, 280, 180, "Actions\n☐ \n☐ "),
      ]),
    }),
  },
  {
    id: "cornell",
    name: "Cornell notes",
    hint: "Study notes: cues and questions on the left, notes on the right, a summary below.",
    icon: "textbox",
    build: () => ({
      width: 760,
      height: 820,
      elements: frame(0, 0, 760, 820, "Cornell notes", [
        heading(32, 28, "Topic"),
        box(32, 90, 200, 520, "Cues & questions\n"),
        box(248, 90, 480, 520, "Notes\n"),
        box(32, 626, 696, 166, "Summary\n"),
      ]),
    }),
  },
  {
    id: "mindmap",
    name: "Mind map",
    hint: "A central idea with branches; arrows stay attached when you move things.",
    icon: "shapes",
    build: () => {
      const centre: Skeleton = {
        id: "centre",
        type: "ellipse",
        x: 300,
        y: 200,
        width: 220,
        height: 110,
        backgroundColor: "#c6e2ff",
        strokeColor: INK,
        ...flat,
        strokeWidth: 2,
        label: { text: "Main idea", fontSize: 22, fontFamily: 6, strokeColor: INK },
      };
      const spots: [number, number][] = [
        [0, 0],
        [620, 0],
        [0, 420],
        [620, 420],
      ];
      const branches = spots.flatMap(([x, y], i): Skeleton[] => [
        { ...box(x, y, 200, 90, `Branch ${i + 1}`), id: `b${i}` },
        (() => {
          // From the idea's outline to the branch's edge (8px short of each).
          const [dx, dy] = [x + 100 - 410, y + 45 - 255];
          const out = 1 / Math.hypot(dx / 118, dy / 63);
          const into = 1 - Math.min(108 / Math.abs(dx), 53 / Math.abs(dy));
          return {
            type: "arrow",
            x: 410 + dx * out,
            y: 255 + dy * out,
            points: [
              [0, 0],
              [dx * (into - out), dy * (into - out)],
            ],
            strokeColor: INK,
            ...flat,
            strokeWidth: 2,
            endArrowhead: null,
            start: { id: "centre" },
            end: { id: `b${i}` },
          };
        })(),
      ]);
      return { width: 820, height: 510, elements: [centre, ...branches] };
    },
  },
  {
    id: "proscons",
    name: "Pros and cons",
    hint: "Two columns to weigh a decision.",
    icon: "alignCenterH",
    build: () => ({
      width: 640,
      height: 520,
      elements: [
        heading(0, 0, "Decision"),
        box(0, 60, 310, 460, "Pros\n+ ", { backgroundColor: "#d3f9d8", strokeColor: "transparent" }),
        box(330, 60, 310, 460, "Cons\n− ", { backgroundColor: "#ffe3e3", strokeColor: "transparent" }),
      ],
    }),
  },
  {
    id: "timeline",
    name: "Timeline",
    hint: "Five milestones along a line; add or drag them as plans change.",
    icon: "line",
    build: () => {
      const steps = ["Start", "Milestone", "Milestone", "Milestone", "Finish"];
      return {
        width: 1000,
        height: 220,
        elements: [
          { type: "line", x: 0, y: 40, strokeColor: INK, ...flat, strokeWidth: 2, points: [[0, 0], [1000, 0]] },
          ...steps.flatMap((s, i): Skeleton[] => [
            { type: "ellipse", x: i * 245 - 10, y: 30, width: 20, height: 20, backgroundColor: i === 0 || i === 4 ? INK : "#ffffff", strokeColor: INK, ...flat, strokeWidth: 2 },
            box(i * 245 - 90, 80, 180, 120, `${s}\nDate · what happens`),
          ]),
        ],
      };
    },
  },
];

/** Puts a template in the middle of the view, selects it and brings it into view. */
export function insertTemplate(api: ExcalidrawImperativeAPI, t: Template) {
  const { width, height, elements } = t.build();
  const { x, y } = freeSpot(api, width, height);
  // Fresh ids per insert, applied to the references too, so arrows stay bound and frames keep their children.
  const tag = crypto.randomUUID().slice(0, 8);
  const fresh = (id: unknown) => (typeof id === "string" ? `${id}-${tag}` : id);
  const moved = elements.map((e) => ({
    ...e,
    x: (e.x as number) + x,
    y: (e.y as number) + y,
    ...(e.id ? { id: fresh(e.id) } : {}),
    ...(e.children ? { children: (e.children as string[]).map(fresh) } : {}),
    ...(e.start ? { start: { id: fresh((e.start as { id: string }).id) } } : {}),
    ...(e.end ? { end: { id: fresh((e.end as { id: string }).id) } } : {}),
  }));
  const created = convertToExcalidrawElements(moved as never);
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...created],
    appState: { selectedElementIds: Object.fromEntries(created.filter((e) => e.type !== "text" || !e.containerId).map((e) => [e.id, true])) } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  api.scrollToContent(created, { fitToViewport: true, viewportZoomFactor: 0.8, animate: true });
}
