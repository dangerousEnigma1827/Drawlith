import { drawlithEngine, FONT_FAMILY } from "@excalidraw/excalidraw";

/**
 * The typefaces of the board. The first six come with the engine; the others are ours, served from our
 * own site and read when first used. A text stores the number, so a number never changes its meaning.
 */
export type Face = { id: number; name: string; family: string; hint: string };
export const FACES: Face[] = [
  { id: 6, name: "Sans", family: "Nunito", hint: "Round and friendly." },
  { id: 9, name: "Plain", family: "Liberation Sans", hint: "Neutral, like Arial." },
  { id: 7, name: "Poster", family: "Lilita One", hint: "Heavy, for titles." },
  { id: 5, name: "Hand", family: "Excalifont", hint: "Handwritten." },
  { id: 8, name: "Mono", family: "Comic Shanns", hint: "Casual, every letter the same width." },
  { id: 3, name: "Code", family: "Cascadia", hint: "For code, every letter the same width." },
];
/** [face, file, units per em, ascender, descender, line height] */
const OURS: [Face, string, number, number, number, number][] = [
  [{ id: 21, name: "Book", family: "Lora", hint: "A text serif, easy to read at length." }, "lora", 1000, 1006, -274, 1.3],
  [{ id: 22, name: "Soft serif", family: "Fraunces", hint: "Warm, for headings." }, "fraunces", 2000, 1956, -510, 1.25],
  [{ id: 23, name: "Fashion", family: "Abril Fatface", hint: "Thick and thin, for big titles." }, "abril-fatface", 1000, 1058, -291, 1.2],
  [{ id: 24, name: "Narrow", family: "Barlow Condensed", hint: "Fits long words in little room." }, "barlow-condensed", 1000, 1000, -200, 1.2],
  [{ id: 25, name: "Geometric", family: "Josefin Sans", hint: "Even shapes, 1920s posters." }, "josefin-sans", 1000, 750, -250, 1.2],
  [{ id: 26, name: "Pen", family: "Caveat", hint: "A quick handwritten note." }, "caveat", 1000, 960, -300, 1.2],
  [{ id: 27, name: "Script", family: "Pacifico", hint: "A brush, for signs and invitations." }, "pacifico", 1000, 1303, -453, 1.5],
  [{ id: 28, name: "Comic", family: "Bangers", hint: "Loud, for comics and stickers." }, "bangers", 1000, 883, -181, 1.15],
];
export const MORE_FACES = OURS.map(([f]) => f);
const EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";

// Before anything asks the engine for a family's name.
Object.assign(FONT_FAMILY as Record<string, number>, Object.fromEntries(MORE_FACES.map((f) => [f.family, f.id])));
/** The engine's own line height for each typeface. */
export const LINE_HEIGHT: Record<number, number> = { 1: 1.25, 2: 1.15, 3: 1.2, 5: 1.25, 6: 1.35, 7: 1.15, 8: 1.25, 9: 1.15, ...Object.fromEntries(OURS.map(([f, , , , , h]) => [f.id, h])) };

/** Tells the engine how to load our typefaces, measure their lines and put them in an SVG. */
export function registerTypefaces() {
  for (const [f, file, unitsPerEm, ascender, descender, lineHeight] of OURS) {
    const face = (set: string, unicodeRange: string) => ({ uri: `${location.origin}/fonts/more/${file}-${set}.woff2`, descriptors: { unicodeRange } });
    drawlithEngine.Fonts.register(f.family, { metrics: { unitsPerEm, ascender, descender, lineHeight } }, face("latin", LATIN), face("latin-ext", EXT));
  }
}
