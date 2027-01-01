import { beforeAll, describe, expect, it, vi } from "vitest";
import { BACKGROUNDS } from "@/lib/preferences";
import { asShown, boardIsLight, inkKey, inkOnBoard, inkStaysDark, installDarkCanvas, isLightFill } from "./dark-canvas";

const INK = "#1b1d23";
const el = (o: object = {}) => ({ id: "e", type: "rectangle", x: 0, y: 0, width: 100, height: 40, strokeColor: INK, backgroundColor: "transparent", ...o });
const on = (...els: ReturnType<typeof el>[]) => new Map(els.map((e) => [e.id, e]));

describe("default ink", () => {
  it.each(BACKGROUNDS.flatMap(([c, n]) => [[n, "light", c], [n, "dark", c]] as const))("reads on %s in the %s theme", (_, theme, paper) => {
    const shown = theme === "dark" && paper === "#ffffff" ? "#121212" : paper;
    expect(isLightFill(inkOnBoard(INK, paper, theme === "dark"))).toBe(!isLightFill(shown));
  });
  it("reads on a dark background in the light theme", () => expect(isLightFill(inkOnBoard(INK, "#121212", false))).toBe(true));
  it("leaves a colour someone chose", () => expect(inkOnBoard("#e03131", "#ffffff", true)).toBe("#e03131"));
  it("takes a see-through background for the theme's own", () => expect([boardIsLight("transparent", true), boardIsLight("transparent", false)]).toEqual([false, true]));

  it("follows what it lies on before the board", () => {
    const text = el({ id: "t", type: "text", x: 40, y: 10, width: 20, height: 20 });
    const at = (light: boolean, ...under: ReturnType<typeof el>[]) => inkStaysDark(text, on(...under, text), light);
    expect([at(true), at(false)]).toEqual([true, false]);
    expect(at(true, el({ backgroundColor: "#1b1d23" }))).toBe(false);
    expect(at(false, el({ backgroundColor: "#ffd43b" }))).toBe(true);
    const box = el({ id: "box" });
    const label = { ...text, containerId: "box" };
    expect(inkStaysDark(label, on(box, label), true)).toBe(true);
    const hatched = (fill: string) => el({ id: "box", backgroundColor: fill, fillStyle: "hachure" });
    for (const fill of ["#a5d8ff", "#1b1d23"])
      for (const light of [true, false]) {
        expect(inkStaysDark(label, on(hatched(fill), label), light)).toBe(light);
        expect(at(light, hatched(fill))).toBe(light);
      }
    expect(inkStaysDark(label, on(el({ id: "box", backgroundColor: "#a5d8ff", fillStyle: "solid" }), label), false)).toBe(true);
    const framed = (fill?: string) => inkStaysDark(el({ frameId: "f" }), on(el({ id: "f", type: "frame", customData: { drawlithFrameFill: fill } })), true);
    expect([framed(), framed("#121212")]).toEqual([true, false]);
  });
});

describe("as the board is drawn", () => {
  class Context {
    canvas!: unknown;
    style = "";
    painted: string[] = [];
    drawlith?: object;
    get fillStyle() {
      return this.style;
    }
    set fillStyle(v: string) {
      this.style = v;
    }
    strokeStyle = "";
    setTransform() {}
    fillRect() {
      this.painted.push(this.style);
    }
  }
  Object.defineProperty(Context.prototype, "strokeStyle", { configurable: true, set() {}, get: () => "" });
  class Canvas {
    constructor(readonly theme: string) {}
    classList = { contains: (c: string) => c === "excalidraw__canvas" };
    closest = (s: string) => (s === `.theme--${this.theme}` ? this : null);
  }
  beforeAll(() => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("CanvasRenderingContext2D", Context);
    vi.stubGlobal("HTMLCanvasElement", Canvas);
    installDarkCanvas();
  });
  /** One frame: its background, then an element with this ink on the image the engine keeps of it. */
  const frame = (theme: string, paper: string, ink: string) => {
    const board = new Context();
    board.canvas = new Canvas(theme);
    board.setTransform();
    board.fillStyle = paper;
    (board.fillRect as (...a: number[]) => void)(0, 0, 9, 9);
    const image = new Context();
    image.drawlith = { element: el(), map: on(), dark: theme === "dark" };
    image.fillStyle = ink;
    return { paper: board.painted[0], ink: image.style, key: inkKey(el(), on()) };
  };
  it("darkens only a white board, and lightens ink only there", () => {
    expect(frame("dark", "#ffffff", INK)).toMatchObject({ paper: "#121212", ink: "#d5d4d0" });
    expect(frame("dark", "#eff7f1", INK)).toMatchObject({ paper: "#eff7f1", ink: INK });
    expect(frame("light", "#ffffff", INK)).toMatchObject({ paper: "#ffffff", ink: INK });
    expect(frame("light", "#121212", INK).ink).toBe("#d5d4d0");
  });
  it("draws things again when the background changes what ink they need", () => expect(frame("dark", "#ffffff", INK).key).not.toBe(frame("dark", "#eff7f1", INK).key));
  it("draws a label again when its box is hatched instead of filled", () => {
    frame("dark", "#ffffff", INK);
    const label = el({ id: "t", type: "text", containerId: "box" });
    const key = (fillStyle: string) => inkKey(label, on(el({ id: "box", backgroundColor: "#a5d8ff", fillStyle }), label));
    expect(key("hachure")).not.toBe(key("solid"));
  });
  it("keeps chosen colours, also ones the grid uses", () => {
    for (const c of ["#e03131", "#dddddd"]) expect(frame("dark", "#ffffff", c).ink).toBe(c);
  });
});

describe("a picture of the board", () => {
  const base = { type: "rectangle", x: 0, y: 0, width: 100, height: 50, backgroundColor: "transparent", fillStyle: "solid" };
  const at = (els: object[], paper: string, dark: boolean) => asShown(els as never[], paper, dark) as unknown as { strokeColor: string; backgroundColor: string; customData?: unknown }[];
  const ours = { ...base, id: "ours", strokeColor: "#1b1d23" };
  const chosen = { ...base, id: "chosen", strokeColor: "#e03131", backgroundColor: "#ffec99" };
  const image = { ...base, id: "image", type: "image", strokeColor: "transparent" };
  it("changes only the theme's own ink in the dark", () => {
    const [a, b, c] = at([ours, chosen, image], "#ffffff", true);
    expect(a.strokeColor).toBe("#d5d4d0");
    expect([b, c]).toEqual([chosen, image]);
    expect(at([ours, chosen], "#ffffff", false)).toEqual([ours, chosen]);
  });
  it("keeps a background someone chose, and ink that reads on it, in either theme", () => {
    for (const dark of [true, false]) {
      expect(at([ours], "#fff9db", dark)[0].strokeColor).toBe("#1b1d23");
      expect(at([ours], "#121212", dark)[0].strokeColor).toBe("#d5d4d0");
    }
  });
  it("keeps the ink of words on a light box, and changes coloured words like the rest", () => {
    const box = { ...chosen, id: "box" };
    const label = { ...base, id: "t", type: "text", containerId: "box", strokeColor: "#1e1e1e" };
    expect(at([box, label], "#ffffff", true)[1].strokeColor).toBe("#1e1e1e");
    const runs = (c: string) => ({ drawlithFx: { text: { runs: [{ from: 0, to: 2, mark: { c } }] } } });
    const words = { ...base, id: "w", type: "text", strokeColor: "#e03131", customData: runs("#1b1d23") };
    expect(at([words], "#ffffff", true)[0]).toMatchObject({ strokeColor: "#e03131", customData: runs("#d5d4d0") });
  });
});
