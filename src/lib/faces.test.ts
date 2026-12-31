import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { FACES, faceFile, MORE_FACES } from "./faces";

it("points each typeface at a file that is there", () => {
  // The engine's are copied to public/fonts when the site is built.
  const at = (f: string) => (f.startsWith("/fonts/more/") ? `public${f}` : `node_modules/@excalidraw/excalidraw/dist/prod${f}`);
  expect([...FACES, ...MORE_FACES].map((f) => at(faceFile(f.id))).filter((f) => !existsSync(f))).toEqual([]);
});
