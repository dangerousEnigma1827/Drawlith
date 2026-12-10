/**
 * How a shape is filled, kept apart from which colour fills it. Both live in the engine's own two
 * properties, so saved boards, exports and collaborators need nothing new:
 *   none     backgroundColor "transparent"
 *   semi     the colour with SEMI_ALPHA appended (#rrggbbaa), drawn solid
 *   solid    the colour as picked, drawn solid
 *   pattern  the colour as picked, drawn hatched or cross-hatched
 */
export type FillMode = "none" | "semi" | "solid" | "pattern";
export type Fill = { backgroundColor: string; fillStyle: string };
export type FillChange = { mode?: FillMode; color?: string; pattern?: string };

/** About 35% of the colour: clearly tinted, with what is underneath still readable. */
export const SEMI_ALPHA = "59";
const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX8 = /^#[0-9a-f]{8}$/i;

export function fillModeOf({ backgroundColor: bg, fillStyle }: Fill): FillMode {
  if (!bg || bg === "transparent") return "none";
  if (HEX8.test(bg) && bg.slice(7).toLowerCase() !== "ff") return "semi";
  return fillStyle === "solid" ? "solid" : "pattern";
}

/** The colour a fill uses, without its translucency; null when there is none. */
export function fillColorOf({ backgroundColor: bg }: Fill): string | null {
  if (!bg || bg === "transparent") return null;
  return (HEX8.test(bg) ? bg.slice(0, 7) : bg).toLowerCase();
}

/**
 * The fill after a change. A colour picked for an unfilled shape fills it solid; a mode picked for
 * an unfilled shape uses `fallback` (the colour picked last). Each shape keeps its own colour when
 * only the mode changes.
 */
export function changeFill(cur: Fill, change: FillChange, fallback: string): Fill {
  const was = fillModeOf(cur);
  const color = change.color ?? fillColorOf(cur) ?? fallback;
  const mode = change.pattern ? "pattern" : (change.mode ?? (was === "none" && change.color ? "solid" : was));
  const pattern = change.pattern ?? (cur.fillStyle !== "solid" ? cur.fillStyle : "hachure");
  switch (mode) {
    case "none":
      return { backgroundColor: "transparent", fillStyle: cur.fillStyle };
    case "semi":
      // Only a plain hex colour can take an alpha; anything else stays as it is, drawn solid.
      return { backgroundColor: HEX6.test(color) ? color + SEMI_ALPHA : color, fillStyle: "solid" };
    case "solid":
      return { backgroundColor: color, fillStyle: "solid" };
    case "pattern":
      return { backgroundColor: color, fillStyle: pattern };
  }
}
