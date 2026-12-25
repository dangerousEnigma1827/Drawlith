import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { Gradient, Shadow } from "./effects";
import type { Engine } from "./engine";
import { freeSpot } from "./sticky-note";

/**
 * Starting points, written as code so they stay small and are made of ordinary shapes: everything in
 * them can be edited, and each use gets elements of its own. Read only when the Templates tab opens.
 */
type Skeleton = Record<string, unknown> & { type: string; x: number; y: number };
type Part = { frame?: { name: string; w: number; h: number; fill: string }; x?: number; y?: number; draw: Skeleton[] };
export interface Template {
  id: string;
  name: string;
  hint: string;
  group: "Diagrams" | "Planning" | "Slides and posters";
  parts(): Part[];
}

const INK = "#1b1d23";
const [HAND, SANS, POSTER] = [5, 6, 7];
type Extra = Record<string, unknown> & { gradient?: Omit<Gradient, "kind"> & { kind?: Gradient["kind"] }; shadow?: Shadow };

const props = ({ gradient, shadow, ...rest }: Extra) => ({
  ...rest,
  ...(gradient || shadow ? { customData: { drawlithFx: { ...(gradient ? { gradient: { kind: "linear", ...gradient } } : {}), ...(shadow ? { shadow } : {}) } } } : {}),
  ...(gradient ? { backgroundColor: gradient.stops[0] } : {}),
});
const shape =
  (type: "rectangle" | "ellipse" | "diamond") =>
  (x: number, y: number, width: number, height: number, fill: string, extra: Extra = {}): Skeleton => ({
    type, x, y, width, height, backgroundColor: fill, fillStyle: "solid", strokeColor: "transparent", strokeWidth: 2, roughness: 0, roundness: null, ...props(extra),
  });
const rect = shape("rectangle");
const oval = shape("ellipse");
const round = (value: number) => ({ roundness: { type: 3, value } });
/** Text whose x is its left edge, middle or right edge, by its alignment. */
const text = (x: number, y: number, words: string, fontSize: number, extra: Extra = {}): Skeleton => ({
  type: "text", x, y, text: words, fontSize, fontFamily: SANS, strokeColor: INK, textAlign: "left", verticalAlign: "top", lineHeight: 1.25, ...props(extra),
});
const centre = { textAlign: "center" };
const line = (x: number, y: number, dx: number, dy: number, color = INK, extra: Extra = {}): Skeleton => ({
  type: "line", x, y, width: Math.abs(dx), height: Math.abs(dy), points: [[0, 0], [dx, dy]], strokeColor: color, strokeWidth: 2, roughness: 0, ...props(extra),
});
/** A shape with words in it. */
const box = (id: string, x: number, y: number, w: number, h: number, words: string, fill: string, extra: Extra & { kind?: "rectangle" | "ellipse" | "diamond"; size?: number; ink?: string; font?: number } = {}): Skeleton => {
  const { kind = "rectangle", size = 20, ink = INK, font = SANS, ...rest } = extra;
  return { ...shape(kind)(x, y, w, h, fill, { ...(kind === "rectangle" ? round(12) : {}), strokeColor: INK, ...rest }), id, label: { text: words, fontSize: size, fontFamily: font, strokeColor: ink, textAlign: "center", verticalAlign: "middle" } };
};

/** An arrow from one shape's edge to another's, turning a corner halfway when they aren't in line. */
function join(a: Skeleton, b: Skeleton, extra: Extra & { words?: string; way?: "across" | "down" } = {}): Skeleton {
  const { words, way, ...rest } = extra;
  const [aw, ah, bw, bh] = [a.width, a.height, b.width, b.height] as number[];
  const [ax, ay, bx, by] = [a.x + aw / 2, a.y + ah / 2, b.x + bw / 2, b.y + bh / 2];
  const across = way ? way === "across" : Math.abs(bx - ax) - (aw + bw) / 2 > Math.abs(by - ay) - (ah + bh) / 2;
  const gap = 6;
  const s = across ? Math.sign(bx - ax) : Math.sign(by - ay);
  const from = across ? [ax + s * (aw / 2 + gap), ay] : [ax, ay + s * (ah / 2 + gap)];
  const to = across ? [bx - s * (bw / 2 + gap), by] : [bx, by - s * (bh / 2 + gap)];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const straight = Math.abs(across ? dy : dx) < 2;
  const points = straight ? [[0, 0], [dx, dy]] : across ? [[0, 0], [dx / 2, 0], [dx / 2, dy], [dx, dy]] : [[0, 0], [0, dy / 2], [dx, dy / 2], [dx, dy]];
  return {
    type: "arrow", x: from[0], y: from[1], width: Math.abs(dx), height: Math.abs(dy), points, strokeColor: INK, strokeWidth: 2, roughness: 0, roundness: null, endArrowhead: "triangle",
    start: { id: a.id }, end: { id: b.id }, ...(words ? { label: { text: words, fontSize: 16, fontFamily: SANS } } : {}), ...rest,
  };
}

const lifted: Shadow = { x: 0, y: 14, blur: 32, color: INK, opacity: 32 };
const block = (n: number, color = INK): Shadow => ({ x: n, y: n, blur: 0, color, opacity: 100 });

// ---------------------------------------------------------------------------

export const TEMPLATES: Template[] = [
  {
    id: "flowchart",
    name: "Flowchart",
    hint: "Steps and a decision",
    group: "Diagrams",
    parts() {
      const start = box("start", -20, 0, 240, 76, "Order arrives", "#b2f2bb", { kind: "ellipse" });
      const check = box("check", 0, 136, 200, 80, "Check the stock", "#ffffff");
      const inStock = box("instock", -30, 310, 260, 150, "All in\nstock?", "#ffec99", { kind: "diamond" });
      const pack = box("pack", 0, 555, 200, 80, "Pack and label", "#ffffff");
      const sent = box("sent", -20, 695, 240, 76, "Sent", "#b2f2bb", { kind: "ellipse" });
      const ask = box("ask", 340, 345, 220, 80, "Tell the customer\nhow long it takes", "#ffffff", { size: 18 });
      const wait = box("wait", 640, 310, 260, 150, "Will they\nwait?", "#ffec99", { kind: "diamond" });
      const order = box("order", 670, 136, 200, 80, "Order more", "#a5d8ff");
      const refund = box("refund", 670, 555, 200, 80, "Refund", "#ffc9c9");
      return [{ draw: [start, check, inStock, pack, sent, ask, wait, order, refund, join(start, check), join(check, inStock), join(inStock, pack, { words: "Yes" }), join(pack, sent), join(inStock, ask, { words: "No" }), join(ask, wait), join(wait, order, { words: "Yes" }), join(wait, refund, { words: "No" }), join(order, check)] }];
    },
  },
  {
    id: "mindmap",
    name: "Mind map",
    hint: "One idea and its branches",
    group: "Diagrams",
    parts() {
      const middle = box("m", -190, -80, 380, 160, "Neighbourhood\ngarden", "#ffd43b", { kind: "ellipse", size: 30, font: HAND });
      const branches: [string, string, string, number, number, string[]][] = [
        ["grow", "What to grow", "#b2f2bb", 1, -230, ["Tomatoes, beans", "Herbs by the gate", "Flowers for bees"]],
        ["who", "Who helps", "#a5d8ff", 1, 90, ["Saturday crew", "The school", "A watering rota"]],
        ["money", "Money", "#ffc9c9", -1, -230, ["Council grant", "Seed swap", "Summer sale"]],
        ["place", "The place", "#d0bfff", -1, 90, ["Old car park", "Water tap", "Fence and shed"]],
      ];
      const draw: Skeleton[] = [middle];
      for (const [id, name, fill, side, y, leaves] of branches) {
        const b = box(id, side > 0 ? 290 : -470, y + 40, 180, 64, name, fill, { size: 22, font: HAND, ...round(20) });
        const edge = side > 0 ? 150 : -150;
        const near = side > 0 ? b.x : b.x + 180;
        draw.push(b, { ...line(edge, y < 0 ? -48 : 48, near - edge, b.y + 32 - (y < 0 ? -48 : 48)), strokeWidth: 4, strokeColor: INK, points: [[0, 0], [(near - edge) * 0.45, (b.y + 32 - (y < 0 ? -48 : 48)) * 0.75], [near - edge, b.y + 32 - (y < 0 ? -48 : 48)]], roundness: { type: 2 } });
        leaves.forEach((l, i) => {
          const ly = y + 12 + i * 60;
          const far = side > 0 ? b.x + 180 : b.x;
          draw.push({ ...line(far, b.y + 32, side * 60, ly + 14 - b.y - 32), points: [[0, 0], [side * 26, (ly + 14 - b.y - 32) * 0.7], [side * 60, ly + 14 - b.y - 32]], roundness: { type: 2 } }, text(far + side * 72, ly, l, 20, { fontFamily: HAND, textAlign: side > 0 ? "left" : "right" }));
        });
      }
      return [{ draw }];
    },
  },
  {
    id: "architecture",
    name: "System architecture",
    hint: "Services, a queue and stores",
    group: "Diagrams",
    parts() {
      const zone = (x: number, y: number, w: number, h: number, name: string, fill: string, ink: string) => [rect(x, y, w, h, fill, { ...round(20), strokeColor: ink, strokeStyle: "dashed" }), text(x + 20, y + 14, name, 18, { strokeColor: ink })];
      const web = box("web", 40, 80, 170, 80, "Web app", "#ffffff");
      const phone = box("phone", 40, 240, 170, 80, "Phone app", "#ffffff");
      const gate = box("gate", 340, 160, 170, 80, "API gateway", "#a5d8ff");
      const users = box("users", 620, 60, 180, 80, "Accounts", "#ffffff");
      const orders = box("orders", 620, 180, 180, 80, "Orders", "#ffffff");
      const mail = box("mail", 620, 420, 180, 80, "Mail sender", "#ffffff");
      const queue = box("queue", 620, 310, 180, 56, "Queue", "#ffec99", round(14));
      const db1 = box("db1", 930, 60, 170, 80, "Users DB", "#b2f2bb", { kind: "ellipse" });
      const db2 = box("db2", 930, 180, 170, 80, "Orders DB", "#b2f2bb", { kind: "ellipse" });
      const post = box("post", 930, 420, 170, 80, "Email provider", "#e9ecef", { size: 18 });
      return [
        {
          draw: [
            ...zone(0, 20, 250, 340, "People", "#f8f9fa", "#495057"), ...zone(590, 10, 240, 520, "Our services", "#e7f5ff", "#1864ab"), ...zone(900, 10, 230, 280, "Stores", "#ebfbee", "#2b8a3e"),
            web, phone, gate, users, orders, mail, queue, db1, db2, post,
            join(web, gate), join(phone, gate), join(gate, users), join(gate, orders), join(users, db1), join(orders, db2), join(orders, queue), join(queue, mail), join(mail, post, { strokeStyle: "dashed" }),
          ],
        },
      ];
    },
  },
  {
    id: "sequence",
    name: "Sequence",
    hint: "Who asks whom, in order",
    group: "Diagrams",
    parts() {
      const names = ["Browser", "Server", "Payments"];
      const draw: Skeleton[] = [];
      names.forEach((n, i) => draw.push({ ...line(90 + i * 320, 64, 0, 500, "#868e96"), strokeStyle: "dashed" }, box(`p${i}`, i * 320, 0, 180, 64, n, ["#a5d8ff", "#ffffff", "#ffec99"][i])));
      draw.push(rect(402, 120, 16, 390, "#dee2e6", { strokeColor: INK }), rect(722, 230, 16, 130, "#dee2e6", { strokeColor: INK }));
      const call = (y: number, from: number, to: number, words: string, back = false) => {
        const [a, b] = [from, to].map((v) => 90 + v * 320);
        const s = Math.sign(b - a);
        const [x, end] = [a + (from ? s * 12 : 2), b - (to ? s * 12 : -2)];
        draw.push({ type: "arrow", x, y, width: Math.abs(end - x), height: 0, points: [[0, 0], [end - x, 0]], strokeColor: INK, strokeWidth: 2, roughness: 0, roundness: null, endArrowhead: back ? "arrow" : "triangle", strokeStyle: back ? "dashed" : "solid" }, text((x + end) / 2, y - 30, words, 18, centre));
      };
      call(140, 0, 1, "Pay for basket");
      call(250, 1, 2, "Charge the card");
      call(340, 2, 1, "Paid, with a receipt", true);
      call(490, 1, 0, "Show thank you", true);
      draw.push(rect(470, 390, 200, 60, "#fff3bf", { ...round(6), strokeColor: "#e67700" }), text(570, 409, "Save the order", 18, centre));
      return [{ draw }];
    },
  },
  {
    id: "tables",
    name: "Database tables",
    hint: "Tables and how they relate",
    group: "Diagrams",
    parts() {
      const draw: Skeleton[] = [];
      const table = (id: string, x: number, y: number, name: string, fill: string, rows: [string, string][]) => {
        const h = 52 + rows.length * 36 + 10;
        const body = { ...rect(x, y, 270, h, "#ffffff", { strokeColor: INK, ...round(10) }), id };
        draw.push(body, rect(x, y, 270, 46, fill, { strokeColor: INK, ...round(10) }), text(x + 16, y + 11, name, 19));
        rows.forEach(([n, t], i) => draw.push(text(x + 16, y + 58 + i * 36, n, 17), text(x + 254, y + 58 + i * 36, t, 17, { textAlign: "right", strokeColor: "#868e96" })));
        return body;
      };
      const readers = table("readers", 0, 0, "Readers", "#a5d8ff", [["id", "key"], ["name", "text"], ["joined", "date"]]);
      const loans = table("loans", 420, 0, "Loans", "#ffec99", [["id", "key"], ["reader_id", "link"], ["book_id", "link"], ["due", "date"]]);
      const books = table("books", 840, 0, "Books", "#b2f2bb", [["id", "key"], ["title", "text"], ["author_id", "link"], ["shelf", "text"]]);
      const authors = table("authors", 840, 330, "Authors", "#d0bfff", [["id", "key"], ["name", "text"]]);
      const many = { startArrowhead: "crowfoot_one", endArrowhead: "crowfoot_many" };
      draw.push(join(readers, loans, many), join(books, loans, many), join(authors, books, { ...many, way: "down" }));
      return [{ draw }];
    },
  },
  {
    id: "kanban",
    name: "Task board",
    hint: "To do, doing and done",
    group: "Planning",
    parts() {
      const draw: Skeleton[] = [];
      const columns: [string, string, string, string[]][] = [
        ["To do", "#e9ecef", "#ffffff", ["Book the room", "Write the invitation", "Find two speakers"]],
        ["Doing", "#ffec99", "#fff9db", ["Print name badges", "Order the food"]],
        ["Done", "#b2f2bb", "#ebfbee", ["Pick a date", "Agree the budget"]],
      ];
      columns.forEach(([name, head, card, tasks], i) => {
        const x = i * 320;
        draw.push(rect(x, 0, 290, 480, "#f8f9fa", { ...round(16), strokeColor: "#ced4da" }), rect(x + 16, 16, 258, 48, head, round(10)), text(x + 32, 27, name, 20), text(x + 258, 27, String(tasks.length), 20, { textAlign: "right" }));
        tasks.forEach((t, k) => draw.push(box(`c${i}${k}`, x + 16, 84 + k * 100, 258, 84, t, card, { size: 18, strokeColor: "#adb5bd", ...round(10) })));
      });
      return [{ draw }];
    },
  },
  {
    id: "roadmap",
    name: "Roadmap",
    hint: "Work across four months",
    group: "Planning",
    parts() {
      const draw: Skeleton[] = [];
      ["March", "April", "May", "June"].forEach((m, i) => draw.push(text(190 + i * 260, 0, m, 22), line(180 + i * 260, 0, 0, 400, "#ced4da")));
      draw.push(line(0, 44, 1220, 0, INK));
      const lanes: [string, [string, number, number, string][]][] = [
        ["Design", [["Research", 0, 1, "#d0bfff"], ["Prototype", 1.1, 1, "#d0bfff"], ["Polish", 2.7, 0.9, "#d0bfff"]]],
        ["Build", [["Groundwork", 0.6, 1.2, "#a5d8ff"], ["Main features", 1.9, 1.5, "#a5d8ff"]]],
        ["Launch", [["Early testers", 1.6, 1, "#ffd8a8"], ["Open to all", 3.1, 0.85, "#ffa94d"]]],
      ];
      lanes.forEach(([name, bars], i) => {
        const y = 74 + i * 112;
        draw.push(text(0, y + 18, name, 20));
        if (i) draw.push(line(0, y - 22, 1220, 0, "#e9ecef"));
        bars.forEach(([w, at, long, fill], k) => draw.push(box(`b${i}${k}`, 180 + at * 260, y, long * 260, 64, w, fill, { size: 18, strokeColor: "transparent", ...round(14) })));
      });
      return [{ draw }];
    },
  },
  {
    id: "pitch",
    name: "Pitch slides",
    hint: "Four slides that belong together",
    group: "Slides and posters",
    parts() {
      const [deep, lime, pale] = ["#0b3d3a", "#c8f169", "#eef5ee"];
      const slide = (i: number, name: string, fill: string, draw: Skeleton[]): Part => ({ x: i * 2000, frame: { name, w: 1920, h: 1080, fill }, draw });
      const small = (words: string, ink: string) => text(120, 960, words, 30, { strokeColor: ink });
      return [
        slide(0, "Title", deep, [
          oval(1180, -260, 1100, 1100, lime), oval(1480, 470, 760, 760, "#1f6f63"),
          text(120, 330, "Tidewater", 200, { fontFamily: POSTER, strokeColor: "#ffffff", lineHeight: 1 }),
          text(126, 570, "Clean harbours, run by\nthe towns around them", 60, { strokeColor: pale }), small("Your name, spring 2027", lime),
        ]),
        slide(1, "Problem", pale, [
          text(120, 120, "Harbour water is tested\nfour times a year", 104, { fontFamily: POSTER, strokeColor: deep, lineHeight: 1.1 }),
          text(120, 430, "By the time a spill shows up in a report, the tide has\nmoved it down the coast.", 44, { strokeColor: deep }),
          ...[0, 1, 2, 3].map((i) => oval(120 + i * 150, 680, 110, 110, "#1f6f63")),
          ...Array.from({ length: 8 }, (_, i) => oval(720 + i * 135, 680, 110, 110, "transparent", { strokeColor: "#9db8ae", strokeWidth: 4 })),
          text(120, 830, "4 months with a test", 36, { strokeColor: deep }), text(720, 830, "8 months of guessing", 36, { strokeColor: "#5d7a70" }),
        ]),
        slide(2, "How it works", pale, [
          text(120, 120, "A buoy, a boat, a map", 104, { fontFamily: POSTER, strokeColor: deep }),
          ...([["Buoy", "Reads the water\nevery ten minutes", lime, deep], ["Boat", "A local crew checks\nanything odd", "#1f6f63", "#ffffff"], ["Map", "Everyone in town\nsees the result", deep, "#ffffff"]] as const).flatMap(([h, p, fill, ink], i) => [
            rect(120 + i * 580, 380, 520, 460, fill, round(36)), text(176 + i * 580, 430, h, 72, { fontFamily: POSTER, strokeColor: ink }), text(176 + i * 580, 640, p, 44, { strokeColor: ink }),
          ]),
        ]),
        slide(3, "The ask", lime, [
          oval(-300, 560, 900, 900, "#b2df4b"),
          text(120, 130, "We need two harbours\nto start", 150, { fontFamily: POSTER, strokeColor: deep, lineHeight: 1.08 }),
          text(126, 520, "A year of testing, a crew of six,\nand one of your quays.", 56, { strokeColor: deep }),
          rect(1080, 770, 720, 170, deep, round(40)), text(1440, 822, "hello@example.com", 54, { ...centre, strokeColor: lime }),
        ]),
      ];
    },
  },
  {
    id: "poster",
    name: "Event poster",
    hint: "A2, for a night of music",
    group: "Slides and posters",
    parts: () => [
      {
        frame: { name: "Poster", w: 1191, h: 1684, fill: "#2b1055" },
        draw: [
          oval(145, 170, 900, 900, "#ff6b6b", { gradient: { angle: 90, stops: ["#ffd43b", "#f03e8c"] } }),
          ...Array.from({ length: 7 }, (_, i) => rect(100, 700 + i * 58, 990, 8 + i * 7, "#2b1055")),
          text(595, 76, "Friday 14 August", 48, { ...centre, strokeColor: "#ffd43b" }),
          text(595, 1090, "Rooftop\nSessions", 210, { ...centre, fontFamily: POSTER, strokeColor: "#ffffff", lineHeight: 0.98 }),
          text(100, 1548, "Four bands, one roof,\ndoors at seven", 36, { strokeColor: "#e5dbff" }), text(1091, 1548, "The Old Mill\nTickets at the door", 36, { textAlign: "right", strokeColor: "#e5dbff" }),
        ],
      },
    ],
  },
  {
    id: "post",
    name: "Social post",
    hint: "Square, with one clear message",
    group: "Slides and posters",
    parts: () => [
      {
        frame: { name: "Square post", w: 1080, h: 1080, fill: "#1971c2" },
        draw: [
          rect(90, 90, 900, 720, "#ffffff", { ...round(40), strokeColor: INK, strokeWidth: 4, shadow: block(22) }),
          text(150, 150, "Three things\nI'd tell a new\ndesigner", 104, { fontFamily: POSTER, lineHeight: 1.08 }),
          text(150, 560, "1. Show the rough version.\n2. Ask what it's for.\n3. Cut a third of it.", 46, { lineHeight: 1.4 }),
          oval(90, 880, 110, 110, "#ffd43b", { strokeColor: INK, strokeWidth: 4 }), text(145, 906, "A", 48, { ...centre, fontFamily: POSTER }), text(230, 912, "@yourname", 40, { strokeColor: "#ffffff" }),
        ],
      },
    ],
  },
  {
    id: "infographic",
    name: "Infographic",
    hint: "One subject in numbers",
    group: "Slides and posters",
    parts() {
      const W = 1080;
      const bars: [string, number, string][] = [["Bread", 32, "#e8590c"], ["Vegetables", 26, "#2f9e44"], ["Leftovers", 22, "#1971c2"], ["Dairy", 12, "#f08c00"], ["Meat", 8, "#c2255c"]];
      return [
        {
          frame: { name: "Infographic", w: W, h: 1920, fill: "#fff4e6" },
          draw: [
            rect(0, 0, W, 560, "#e8590c"),
            text(80, 90, "What we\nthrow away", 168, { fontFamily: POSTER, strokeColor: "#ffffff", lineHeight: 1.02 }),
            text(84, 460, "A week in one shared kitchen (sample figures)", 38, { strokeColor: "#ffe8cc" }),
            text(80, 640, "Share of the bin", 52, { fontFamily: POSTER }),
            ...bars.flatMap(([name, share, fill], i) => [text(80, 744 + i * 92, name, 36), rect(320, 740 + i * 92, share * 17, 58, fill, round(12)), text(340 + share * 17, 746 + i * 92, `${share}%`, 36)]),
            line(80, 1240, 920, 0, "#d9480f"),
            text(80, 1290, "Easy wins", 52, { fontFamily: POSTER }),
            ...([["Freeze", "half the loaf", "#ffd8a8"], ["Plan", "three dinners", "#b2f2bb"], ["Label", "every box", "#a5d8ff"]] as const).flatMap(([h, p, fill], i) => [rect(80 + i * 320, 1390, 280, 280, fill, round(32)), text(220 + i * 320, 1460, h, 60, { ...centre, fontFamily: POSTER }), text(220 + i * 320, 1560, p, 32, centre)]),
            text(80, 1780, "Swap in your own numbers: make each bar 17 units wide per percent.", 28, { strokeColor: "#868e96" }),
          ],
        },
      ];
    },
  },
  {
    id: "quote",
    name: "Quote card",
    hint: "Words worth sharing",
    group: "Slides and posters",
    parts: () => [
      {
        frame: { name: "Quote", w: 1080, h: 1080, fill: "#d0ebff" },
        draw: [
          rect(110, 170, 860, 700, "#ffffff", { ...round(28), shadow: lifted }),
          text(170, 190, "“", 260, { fontFamily: POSTER, strokeColor: "#4263eb", lineHeight: 1 }),
          text(176, 400, "Put your favourite\nline here, on three\nshort rows.", 78, { fontFamily: HAND, lineHeight: 1.3 }),
          line(176, 750, 90, 0, "#4263eb", { strokeWidth: 4 }), text(290, 730, "Who said it", 38, { strokeColor: "#495057" }),
        ],
      },
    ],
  },
];

/** Text is measured as it is made, so its typefaces must be here first. */
const FACES = ["Excalifont", "Nunito", "Lilita One"];
export async function buildTemplate(t: Template): Promise<ExcalidrawElement[]> {
  await Promise.all(FACES.map((f) => document.fonts.load(`20px "${f}"`))).catch(() => {});
  return t.parts().flatMap(({ frame, x = 0, y = 0, draw }) => {
    const made = convertToExcalidrawElements(draw as never) as ExcalidrawElement[];
    if (!frame) return made;
    const { name, w, h, fill } = frame;
    const [f] = convertToExcalidrawElements([{ type: "frame", children: [], name, x, y, width: w, height: h }] as never) as ExcalidrawElement[];
    return [...made.map((e) => ({ ...e, x: e.x + x, y: e.y + y, frameId: f.id })), { ...f, x, y, width: w, height: h, customData: { drawlithFrameFill: fill } } as ExcalidrawElement];
  });
}

const box4 = (els: readonly ExcalidrawElement[]) => {
  const [x, y] = [Math.min(...els.map((e) => e.x)), Math.min(...els.map((e) => e.y))];
  return { x, y, w: Math.max(...els.map((e) => e.x + e.width)) - x, h: Math.max(...els.map((e) => e.y + e.height)) - y };
};
/** Puts freshly made elements in free space, and shows them clear of a panel that wide on the right. One undo step. */
export function placeInFreeSpace(engine: Engine, made: readonly ExcalidrawElement[], panel = 0) {
  const { api } = engine;
  const b = box4(made);
  const all = api.getSceneElements();
  // Beside what is there: templates are large, and the middle of the view is rarely free.
  const have = all.length ? box4(all) : null;
  const at = have ? { x: have.x + have.w + 160, y: have.y } : freeSpot(api, b.w, b.h);
  const placed = made.map((e) => ({ ...e, x: e.x - b.x + at.x, y: e.y - b.y + at.y })) as ExcalidrawElement[];
  api.updateScene({ elements: [...api.getSceneElementsIncludingDeleted(), ...placed], appState: { selectedElementIds: {}, selectedGroupIds: {} } as never, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  api.setActiveTool({ type: "selection" });
  api.scrollToContent(placed, { fitToViewport: true, viewportZoomFactor: 0.75, animate: true, duration: 300, canvasOffsets: { right: panel } });
}
