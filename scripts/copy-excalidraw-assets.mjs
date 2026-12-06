// Self-host Excalidraw's fonts so the editor never depends on a CDN and works offline.
import { cpSync, existsSync } from "node:fs";

const from = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const to = "public/fonts";
if (!existsSync(from)) throw new Error(`Missing ${from}; run npm install first`);
cpSync(from, to, { recursive: true });
console.log(`Copied Excalidraw fonts to ${to}`);
