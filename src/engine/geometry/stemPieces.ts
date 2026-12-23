// The part of every stem that stands in the vase, as short straight pieces.
// The glass is ray traced, and the rays need something simple to test against.

import type { Point3 } from "./flowerLayout";

export interface StemPath {
  /** Points along the stem from its foot upward. */
  points: readonly Point3[];
  radiusM: number;
}

export interface StemPiece {
  a: Point3;
  b: Point3;
  radiusM: number;
}

const PIECES_PER_STEM = 6;

/** Point where the segment a–b crosses the height `y`. */
function crossing(a: Point3, b: Point3, y: number): Point3 {
  const t = (y - a[1]) / (b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t];
}

/** The stretch of a rising path between two heights. */
function clip(points: readonly Point3[], fromY: number, toY: number): Point3[] {
  const kept: Point3[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const previous = points[i - 1];
    if (previous && previous[1] < fromY && p[1] > fromY) kept.push(crossing(previous, p, fromY));
    if (previous && previous[1] < toY && p[1] > toY) {
      kept.push(crossing(previous, p, toY));
      break;
    }
    if (p[1] >= fromY && p[1] <= toY) kept.push(p);
  }
  return kept;
}

/**
 * Cut the stems into at most `maxPieces` pieces between two heights. A
 * dense bunch gets fewer pieces per stem before any stem is left out.
 */
export function stemPieces(
  stems: readonly StemPath[],
  fromY: number,
  toY: number,
  maxPieces: number,
): StemPiece[] {
  const perStem = Math.max(1, Math.min(PIECES_PER_STEM, Math.floor(maxPieces / Math.max(1, stems.length))));
  const pieces: StemPiece[] = [];
  for (const { points, radiusM } of stems) {
    const inside = clip(points, fromY, toY);
    if (inside.length < 2) continue;
    const at = (k: number): Point3 => inside[Math.round((k / perStem) * (inside.length - 1))];
    for (let k = 0; k < perStem && pieces.length < maxPieces; k++) {
      if (at(k) !== at(k + 1)) pieces.push({ a: at(k), b: at(k + 1), radiusM });
    }
  }
  return pieces;
}
