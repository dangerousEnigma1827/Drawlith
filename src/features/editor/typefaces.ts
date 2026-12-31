import { drawlithEngine, FONT_FAMILY } from "@excalidraw/excalidraw";
import { MORE_FACES, OURS } from "@/lib/faces";

export { FACES, MORE_FACES, type Face } from "@/lib/faces";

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
