// One petal, sepal or leaf as a grid of points: its outline, how it curls
// across, how it bends along, and the notches at its tip. Lengths are in
// units of the petal's own length; whoever places it scales it. Pure math,
// so shapes can be tested without a WebGL context.

export type GridPoint = readonly [x: number, y: number, z: number];

export interface PetalShapeOptions {
  /** Greatest width. */
  width: number;
  /** Rows along the length and columns across. */
  rows?: number;
  cols?: number;
  /** Width at the base as a share of the greatest width. */
  base?: number;
  /** Where along the length it is widest, 0–1. */
  widest?: number;
  /** Outline of the tip: 0.5 is round, 1 a plain point, more is drawn out. */
  tip?: number;
  /** Share of the width that is left at the very end, for tips that look cut off. */
  blunt?: number;
  /** Share of the length that is only a thin stalk. */
  stalk?: number;
  /** Notches in the tip. */
  teeth?: { count: number; depth: number };
  /** Angle the cross-section curls through, in radians; positive lifts the edges toward the face. */
  wrap?: number | { base: number; tip: number };
  /** Angle between the two halves along the midrib, in radians; positive like `wrap`. */
  fold?: number;
  /**
   * How the centerline turns away from the face, in radians: `start` at the
   * base, `end` more at the tip, most of it near the tip with a high `power`.
   */
  bend?: { start?: number; end: number; power?: number };
  /** Angle the rim alone rolls back, in radians. */
  roll?: number;
  /** Even waves along both edges. */
  waves?: { count: number; depth: number };
}

export interface PetalGrid {
  /** rows × cols points, base row first: x across, y along the length, +z the side the flower shows. */
  positions: readonly GridPoint[];
  rows: number;
  cols: number;
  /** Share of the length of every row. */
  rowT: readonly number[];
  /** Half the width of every row, measured along the surface. */
  halfWidths: readonly number[];
  /** The last column lies on the first, as in a funnel. */
  closed?: boolean;
}

const STALK_WIDTH = 0.045;
/** Rows crowd toward the tip, where the outline turns fastest. */
const ROW_CROWDING = 1.35;
const BEND_STEPS = 6;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Half the width at `t`. */
function outline(o: PetalShapeOptions, t: number): number {
  const { width, base = 0.3, widest = 0.6, tip = 0.5, blunt = 0, stalk = 0 } = o;
  if (stalk > 0 && t < stalk) return STALK_WIDTH / 2;
  const u = (t - stalk) / (1 - stalk);
  let share: number;
  if (u < widest) {
    share = base + (1 - base) * Math.sin((Math.PI / 2) * (u / widest));
  } else {
    const q = (u - widest) / (1 - widest);
    share = blunt + (1 - blunt) * Math.max(0, 1 - q * q) ** tip;
  }
  return (width / 2) * share;
}

export function petalShape(o: PetalShapeOptions): PetalGrid {
  const rows = (o.rows ?? 12) + 1;
  const cols = (o.cols ?? 8) + 1;
  const wrap = typeof o.wrap === "object" ? o.wrap : { base: o.wrap ?? 0, tip: o.wrap ?? 0 };
  const { start = 0, end = 0, power = 1 } = o.bend ?? {};
  const fold = o.fold ?? 0;
  const headingAt = (t: number): number => start + end * t ** power + (o.roll ?? 0) * t ** 7;
  const positions: GridPoint[] = [];
  const rowT: number[] = [];
  const halfWidths: number[] = [];
  let y = 0;
  let z = 0;
  let before = 0;

  for (let i = 0; i < rows; i++) {
    const t = 1 - (1 - i / (rows - 1)) ** ROW_CROWDING;
    for (let k = 1; k <= BEND_STEPS && i > 0; k++) {
      const middle = before + ((k - 0.5) / BEND_STEPS) * (t - before);
      const heading = headingAt(middle);
      y += (Math.cos(heading) * (t - before)) / BEND_STEPS;
      z -= (Math.sin(heading) * (t - before)) / BEND_STEPS;
    }
    before = t;
    const heading = headingAt(t);
    const half = outline(o, t);
    const curl = (wrap.base + (wrap.tip - wrap.base) * t) / 2;
    const nearTip = smooth(0.55, 1, t);
    rowT.push(t);
    halfWidths.push(half);
    for (let j = 0; j < cols; j++) {
      const s = (j / (cols - 1)) * 2 - 1;
      let x = half * s;
      let lift = 0;
      if (Math.abs(curl) > 1e-4) {
        x = (half * Math.sin(s * curl)) / curl;
        lift = (half * (1 - Math.cos(s * curl))) / curl;
      }
      if (fold !== 0) {
        lift += Math.abs(x) * Math.sin(fold / 2);
        x *= Math.cos(fold / 2);
      }
      if (o.waves) {
        const side = s < 0 ? 2.1 : 0;
        lift += o.waves.depth * s * s * smooth(0.05, 0.4, t) * Math.sin(Math.PI * 2 * o.waves.count * t + side);
      }
      let along = 0;
      if (o.teeth) along -= o.teeth.depth * nearTip * (0.5 - 0.5 * Math.cos(Math.PI * (s + 1) * o.teeth.count));
      // The end of a cut-off tip is an arc, not a straight line.
      if (o.blunt) along -= 0.35 * half * nearTip * s * s;
      positions.push([
        x,
        y + lift * Math.sin(heading) + along * Math.cos(heading),
        z + lift * Math.cos(heading) - along * Math.sin(heading),
      ]);
    }
  }
  return { positions, rows, cols, rowT, halfWidths };
}
