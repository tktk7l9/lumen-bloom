// The window the vase stands in front of: one opening in the wall plane
// `z = WINDOW.z`, divided into panes by glazing bars. Scene units are
// metres, +Y up, +Z into the room. The same numbers drive the frame
// geometry, the light samples and the shader that cuts sunlight to shape.

import { lowDiscrepancy } from "../render/sampling";

export const WINDOW = {
  z: -0.3,
  centerX: 0.13,
  /** Bottom edge of the glass above the table. */
  bottomY: 0.055,
  halfWidth: 0.62,
  halfHeight: 0.645,
  columns: 2,
  rows: 3,
  /** Half the width of a glazing bar. */
  barHalf: 0.013,
} as const;

export const WINDOW_CENTER_Y = WINDOW.bottomY + WINDOW.halfHeight;
export const WINDOW_AREA = 4 * WINDOW.halfWidth * WINDOW.halfHeight;

/** Distance to the nearest inner glazing bar's center line along one axis. */
function barDistance(offset: number, half: number, cells: number): number {
  const cell = (2 * half) / cells;
  const line = Math.round((offset + half) / cell);
  // The lines at the two ends are the outer frame, not a bar.
  if (line <= 0 || line >= cells) return Infinity;
  return Math.abs(offset + half - line * cell);
}

/** Whether light passes at (u, v), measured in metres from the opening's center. */
export function isOpen(u: number, v: number): boolean {
  if (Math.abs(u) > WINDOW.halfWidth || Math.abs(v) > WINDOW.halfHeight) return false;
  return (
    barDistance(u, WINDOW.halfWidth, WINDOW.columns) > WINDOW.barHalf &&
    barDistance(v, WINDOW.halfHeight, WINDOW.rows) > WINDOW.barHalf
  );
}

/** Point on the opening for sample `i`; a sample that lands on a bar slides off it. */
export function openingPoint(i: number, dimU: number, dimV: number): readonly [u: number, v: number] {
  const u = (lowDiscrepancy(i, dimU) * 2 - 1) * WINDOW.halfWidth;
  const v = (lowDiscrepancy(i, dimV) * 2 - 1) * WINDOW.halfHeight;
  return [
    slideOffBar(u, WINDOW.halfWidth, WINDOW.columns),
    slideOffBar(v, WINDOW.halfHeight, WINDOW.rows),
  ];
}

function slideOffBar(offset: number, half: number, cells: number): number {
  const d = barDistance(offset, half, cells);
  if (d > WINDOW.barHalf) return offset;
  // Mirror the bar's width onto the glass next to it, away from the line.
  const cell = (2 * half) / cells;
  const line = Math.round((offset + half) / cell) * cell - half;
  return offset + (offset >= line ? 1.01 : -1.01) * WINDOW.barHalf;
}
