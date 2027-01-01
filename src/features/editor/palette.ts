import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { useSyncExternalStore } from "react";

/**
 * A board's palette: nine colours, in the order of the hues, that the colour controls offer. Every
 * drawing keeps plain colours of its own, so older versions, exports and other boards need to know
 * nothing about palettes; changing the palette changes the colours that came from the one before.
 */
export type Palette = { name: string; colors: string[] };
export type Hue = { name: string; shades: [string, string, string, string] };

const GREY: Hue = { name: "Grey", shades: ["#e9ecef", "#adb5bd", "#495057", "#1b1d23"] };
const NAMES = ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Violet", "Pink", "Brown"];
/** Ten hues, each in four shades from a pale fill to a deep ink. */
const STANDARD: Hue[] = [
  GREY,
  { name: "Red", shades: ["#ffe3e3", "#ffa8a8", "#e03131", "#a61e1e"] },
  { name: "Orange", shades: ["#ffe8cc", "#ffc078", "#f08c00", "#b35c00"] },
  { name: "Yellow", shades: ["#fff3bf", "#ffe58a", "#f2b705", "#946c00"] },
  { name: "Green", shades: ["#d3f9d8", "#8ce99a", "#2f9e44", "#1b6b2c"] },
  { name: "Teal", shades: ["#c5f6fa", "#66d9e8", "#0c8599", "#095c6b"] },
  { name: "Blue", shades: ["#d0ebff", "#74c0fc", "#1971c2", "#0b4a8a"] },
  { name: "Violet", shades: ["#e5dbff", "#b197fc", "#7048e8", "#4a2bb3"] },
  { name: "Pink", shades: ["#ffdeeb", "#faa2c1", "#d6336c", "#9c1c4a"] },
  { name: "Brown", shades: ["#f1e4d8", "#d4b296", "#8d5b3e", "#5c3a26"] },
];
export const DEFAULT_PALETTE: Palette = { name: "Drawlith", colors: STANDARD.slice(1).map((h) => h.shades[2]) };
const hex = (s: string) => s.split(" ").map((c) => `#${c}`);
export const PALETTES: Palette[] = [
  DEFAULT_PALETTE,
  { name: "Harbour", colors: hex("c8553d e08e45 e9c46a 4f8a5b 2a9d8f 1d5b79 4a4e8c b5577a 7a5c45") },
  { name: "Chalk", colors: hex("e58a8a f0ad7a f2d479 94c99a 86c9c9 8ab4e6 b0a1e8 e89fc0 bfa08a") },
  { name: "Print", colors: hex("d62828 f77f00 fcbf49 2b9348 00a6a6 0057b8 5f0f9c e0218a 7f4f24") },
  { name: "Woodland", colors: hex("a63d2f c9772b d9b24c 3f6b3a 3b7a6b 3d6480 5d4f7a a3566b 6b4a2f") },
  { name: "Arcade", colors: hex("ff3b5c ff8a00 ffd500 00c26e 00c2d1 2e6bff 8a3ffc ff2fb3 a05a2c") },
];

const mix = (c: string, into: number, share: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - share) + into * share).toString(16).padStart(2, "0")).join("")}`;
const sameColors = (a: Palette, b: Palette) => a.colors.join() === b.colors.join();
export function huesOf(p: Palette | null): Hue[] {
  if (!p || sameColors(p, DEFAULT_PALETTE)) return STANDARD;
  return [GREY, ...p.colors.map((c, i): Hue => ({ name: NAMES[i], shades: [mix(c, 255, 0.82), mix(c, 255, 0.5), c, mix(c, 0, 0.35)] }))];
}

/** A palette from storage or from another person, or null if it isn't one. */
export function readPalette(raw: unknown): Palette | null {
  const p = raw as Palette | null;
  if (!p || typeof p !== "object" || typeof p.name !== "string" || !Array.isArray(p.colors)) return null;
  if (p.colors.length !== NAMES.length || !p.colors.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))) return null;
  return { name: p.name.slice(0, 120), colors: p.colors.map((c) => c.toLowerCase()) };
}

/** Which colour becomes which. The board's own palette comes first, then any other it may have had. */
export function swaps(next: Palette, from: readonly (Palette | null)[]) {
  const to = huesOf(next);
  const map = new Map<string, string>();
  for (const p of from) huesOf(p).forEach((h, i) => i && h.shades.forEach((c, s) => map.has(c) || map.set(c, to[i].shades[s])));
  // What is already right stays.
  for (const h of to) for (const c of h.shades) if (!huesOf(from[0]).some((o) => o.shades.includes(c))) map.delete(c);
  return map;
}

/** Keys of customData that hold colours. */
const COLOURED = ["drawlithFx", "drawlithFrameFill", "drawlithRich"];
/** The element in other colours, or null when none of its colours change. */
export function recolour(e: ExcalidrawElement, map: ReadonlyMap<string, string>): ExcalidrawElement | null {
  let changed = false;
  const one = (c: string) => {
    const to = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c) ? map.get(c.slice(0, 7).toLowerCase()) : undefined;
    if (!to || to === c.slice(0, 7).toLowerCase()) return c;
    changed = true;
    return to + c.slice(7);
  };
  const walk = (v: unknown): unknown =>
    typeof v === "string"
      ? one(v)
      : Array.isArray(v)
        ? v.map(walk)
        : v && typeof v === "object"
          ? // Words are never colours, even if they look like one.
            Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "text" && typeof x === "string" ? x : walk(x)]))
          : v;
  const custom = e.customData && Object.fromEntries(Object.entries(e.customData).map(([k, v]) => [k, COLOURED.includes(k) ? walk(v) : v]));
  const next = { ...e, strokeColor: one(e.strokeColor), backgroundColor: one(e.backgroundColor), ...(custom ? { customData: custom } : {}) } as ExcalidrawElement;
  return changed ? next : null;
}

// The palette of the open board.
let current: Palette | null = null;
const listeners = new Set<() => void>();
export const boardPalette = {
  get: () => current,
  set(p: Palette | null) {
    current = p && !sameColors(p, DEFAULT_PALETTE) ? p : null;
    listeners.forEach((l) => l());
  },
};
// Whether the open board is light to draw on: it decides what default ink looks like.
let lightPaper = true;
export const boardPaper = {
  set(light: boolean) {
    if (light === lightPaper) return;
    lightPaper = light;
    listeners.forEach((l) => l());
  },
};
export const useLightPaper = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => lightPaper,
    () => true,
  );
export const useBoardPalette = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    boardPalette.get,
    () => null,
  );
