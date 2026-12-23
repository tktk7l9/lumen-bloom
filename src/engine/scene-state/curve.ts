// Piecewise curves over the sun's altitude. Light levels between noon and
// midnight span three orders of magnitude, so they interpolate in log space.

export type Rgb = readonly [r: number, g: number, b: number];

/** Rows of [altitude in degrees, value], ascending altitude. */
export type Curve = ReadonlyArray<readonly [at: number, value: number]>;
export type ColorCurve = ReadonlyArray<readonly [at: number, color: Rgb]>;

/** Rows around `x` and how far between them it lies; clamped to the ends. */
function locate(rows: ReadonlyArray<readonly [number, unknown]>, x: number): readonly [number, number] {
  if (x <= rows[0][0]) return [0, 0];
  for (let i = 1; i < rows.length; i++) {
    if (x <= rows[i][0]) return [i - 1, (x - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0])];
  }
  return [rows.length - 2, 1];
}

/** Smooth in ratios rather than differences; every value must be positive. */
export function logCurve(curve: Curve, x: number): number {
  const [i, t] = locate(curve, x);
  return curve[i][1] ** (1 - t) * curve[i + 1][1] ** t;
}

export function linearCurve(curve: Curve, x: number): number {
  const [i, t] = locate(curve, x);
  return curve[i][1] * (1 - t) + curve[i + 1][1] * t;
}

export function colorCurve(curve: ColorCurve, x: number): Rgb {
  const [i, t] = locate(curve, x);
  return mix(curve[i][1], curve[i + 1][1], t);
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scale(c: Rgb, k: number): Rgb {
  return [c[0] * k, c[1] * k, c[2] * k];
}

export function multiply(a: Rgb, b: Rgb): Rgb {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

export function add(a: Rgb, b: Rgb): Rgb {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function luminance(c: Rgb): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
