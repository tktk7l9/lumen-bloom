// Flowers whose petals have grown together: funnels, bells, trumpets, urns
// and papery lanterns. All of them are one curve turned around the axis,
// with lobes cut into the rim, ribs along the wall or a frill at the edge.
// The axis is +Y, the open end up. Pure math, like petalShape.ts.

import type { GridPoint, PetalGrid } from "./petalShape";

export interface CorollaOptions {
  /** Radius and height along the wall, from the base to the rim. */
  profile: ReadonlyArray<readonly [radius: number, height: number]>;
  rows?: number;
  /** Columns around; the last one closes the circle on top of the first. */
  cols?: number;
  /** Lobes at the rim: how far the cuts between them reach down the wall, 0–1. */
  lobes?: { count: number; depth: number; pointed?: boolean };
  /** Ridges along the wall, as a share of the radius. */
  ribs?: { count: number; depth: number };
  /** Waves up and down at the rim, in units of the profile. */
  frill?: { count: number; depth: number };
  /** Turn of the rim against the base, in radians. */
  twist?: number;
}

/** Value of a smooth curve through `values` at `t`, 0–1. */
function along(values: readonly number[], t: number): number {
  const last = values.length - 1;
  const i = Math.min(last - 1, Math.floor(t * last));
  const f = t * last - i;
  const p1 = values[i];
  const p2 = values[i + 1];
  const p0 = values[i - 1] ?? 2 * p1 - p2;
  const p3 = values[i + 2] ?? 2 * p2 - p1;
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

/** How deep the rim is cut at `angle`: 0 in the middle of a lobe, 1 between two. */
function cut(lobes: NonNullable<CorollaOptions["lobes"]>, angle: number): number {
  const half = (lobes.count * angle) / 2;
  return lobes.pointed ? Math.abs(Math.sin(half)) ** 1.3 : 1 - Math.abs(Math.cos(half)) ** 0.7;
}

export function corollaShape(o: CorollaOptions): PetalGrid {
  const rows = (o.rows ?? 12) + 1;
  const cols = (o.cols ?? 30) + 1;
  const radii = o.profile.map(([radius]) => radius);
  const heights = o.profile.map(([, height]) => height);
  const positions: GridPoint[] = [];
  const rowT: number[] = [];
  const halfWidths: number[] = [];
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    rowT.push(t);
    halfWidths.push(along(radii, t) * Math.PI);
    for (let j = 0; j < cols; j++) {
      const angle = ((j % (cols - 1)) / (cols - 1)) * Math.PI * 2;
      const at = t * (1 - (o.lobes ? o.lobes.depth * cut(o.lobes, angle) : 0));
      const rib = o.ribs ? 1 + o.ribs.depth * Math.cos(o.ribs.count * angle) * Math.sin(Math.PI * Math.min(1, t * 1.1)) : 1;
      const radius = Math.max(0, along(radii, at)) * rib;
      const frill = o.frill ? o.frill.depth * Math.sin(o.frill.count * angle) * t ** 6 : 0;
      const turned = angle + (o.twist ?? 0) * t;
      positions.push([Math.cos(turned) * radius, along(heights, at) + frill, Math.sin(turned) * radius]);
    }
  }
  return { positions, rows, cols, rowT, halfWidths, closed: true };
}

export interface SpatheOptions {
  /** Height of the tip at the back; the whole shape is about this tall. */
  height: number;
  /** Radius at the foot and where the funnel opens. */
  footRadius: number;
  mouthRadius: number;
  rows?: number;
  cols?: number;
}

/** Half the angle the leaf goes around: more than a full turn, so the edges overlap. */
const SPATHE_HALF_TURN = 3.55;

/**
 * The bract of a calla: one leaf rolled into a funnel. It is low in front
 * (+Z), where one edge lies over the other, and rises at the back to a tip
 * that curls away.
 */
export function spatheShape(o: SpatheOptions): PetalGrid {
  const rows = (o.rows ?? 22) + 1;
  const cols = (o.cols ?? 40) + 1;
  const positions: GridPoint[] = [];
  const rowT: number[] = [];
  const halfWidths: number[] = [];
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    rowT.push(t);
    halfWidths.push(o.mouthRadius * Math.PI * t);
    for (let j = 0; j < cols; j++) {
      const s = (j / (cols - 1)) * 2 - 1;
      const angle = s * SPATHE_HALF_TURN;
      // The rim drops from the tip toward the overlap in front.
      const back = Math.exp(-((angle / 0.85) ** 2));
      const rim = 0.5 + 0.32 * Math.cos(angle / 2) ** 2 + 0.18 * back;
      const height = o.height * rim * t;
      // Narrow tube below, then flaring; the rim itself rolls outward.
      const flare = t ** 2.4;
      const overlap = 1 + 0.09 * s;
      const roll = 0.42 * t ** 7 * (1 - 0.35 * back);
      const radius = (o.footRadius + (o.mouthRadius - o.footRadius) * flare) * overlap * (1 + roll);
      const curlBack = o.height * 0.16 * back * t ** 6;
      positions.push([
        Math.sin(angle) * radius,
        height - o.height * 0.05 * t ** 9,
        -Math.cos(angle) * radius - curlBack,
      ]);
    }
  }
  return { positions, rows, cols, rowT, halfWidths };
}
