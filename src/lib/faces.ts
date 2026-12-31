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
/** [face, file in /fonts/more, units per em, ascender, descender, line height] */
export const OURS: [Face, string, number, number, number, number][] = [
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
const ENGINE_FILES: Record<number, string> = {
  6: "Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg",
  9: "Liberation/LiberationSans-Regular",
  7: "Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ",
  5: "Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9",
  8: "ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4",
  3: "Cascadia/CascadiaCode-Regular",
};
/** The file with a typeface's basic letters, to show it on a page without the engine. */
export const faceFile = (id: number) => `/fonts/${ENGINE_FILES[id] ?? `more/${OURS.find(([f]) => f.id === id)?.[1]}-latin`}.woff2`;
