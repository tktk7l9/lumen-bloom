// Sample patterns for the accumulating renderer: every frame it draws the
// scene once per "sample", moving the light and the camera a little, and
// averages the results. Low-discrepancy sequences spread those samples
// evenly, so a few dozen already give smooth penumbrae.

/**
 * Strides of ten additive recurrences, one per dimension. Found by a random
 * search that kept the largest gap in each dimension and the closest pair in
 * every two dimensions within bounds for 44 to 160 samples; the well-known
 * R-sequence strides cluster badly in single dimensions at these counts.
 */
const STRIDES = [
  0.180048835, 0.291161382, 0.150617492, 0.057956398, 0.742275706, 0.551938617, 0.901416317,
  0.80878588, 0.576140645, 0.56141808,
] as const;

/** Value in [0, 1) of dimension `d` for sample `i`. */
export function lowDiscrepancy(i: number, d: number): number {
  return (0.5 + (i + 1) * STRIDES[d % STRIDES.length] + d * 0.137) % 1;
}

/** Uniform point on the unit disk from two uniform values. */
export function diskPoint(u: number, v: number): readonly [x: number, y: number] {
  const r = Math.sqrt(u);
  const a = v * Math.PI * 2;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** Uniform direction on the unit sphere from two uniform values. */
export function spherePoint(u: number, v: number): readonly [x: number, y: number, z: number] {
  const y = 1 - 2 * u;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const a = v * Math.PI * 2;
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

/** Uniform value → offset in [-1, 1] with a tent-shaped density (a pixel filter). */
export function tentOffset(u: number): number {
  return u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u);
}

/**
 * Which dimension of the sample pattern drives what, so that two things that
 * move together in one pass are never fed the same sequence by accident.
 */
export const DIMENSION = {
  disc: [0, 1],
  window: [2, 3],
  room: [4, 5],
  bounce: [6, 7],
  lens: [8, 9],
} as const;
