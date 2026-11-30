// Geometry of the WeoSnap mark: one continuous rounded line that swings
// above and below a baseline. Traced from the brand logo (1600px artboard).

export const VIEWBOX = "255 355 1090 890";
export const STROKE = 50;

const BASE_Y = 798;
// x of each vertical stroke, left to right.
const XS = [383, 483, 585, 687, 789, 891, 993, 1095, 1195];
// Apex offset of each loop from the baseline (+ is down). Alternates bottom/top.
const APEX = [107, -208, 218, -403, 403, -319, 166, -140];
// Lead-in/out arcs end 48px off the baseline; loops can't shrink past that.
const BOTTOM_MIN = 846;
const TOP_MAX = 750;

export const LOOP_COUNT = APEX.length;
export const LOGO_SCALES: readonly number[] = APEX.map(() => 1);

/** Path `d` for the mark with each loop's height multiplied by `scales[i]`. */
export function wavePath(scales: readonly number[] = LOGO_SCALES): string {
  let d = `M292 798H335A48 48 0 0 1 383 846`;
  for (let i = 0; i < LOOP_COUNT; i++) {
    const x1 = XS[i + 1];
    const r = (x1 - XS[i]) / 2;
    const apex = BASE_Y + APEX[i] * (scales[i] ?? 1);
    const bottom = i % 2 === 0;
    const cy = bottom ? Math.max(apex - r, BOTTOM_MIN) : Math.min(apex + r, TOP_MAX);
    d += `V${cy.toFixed(1)}A${r} ${r} 0 0 ${bottom ? 0 : 1} ${x1} ${cy.toFixed(1)}`;
  }
  return d + `V750A48 48 0 0 0 1243 798H1308`;
}
