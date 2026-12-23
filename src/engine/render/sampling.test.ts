import { DIMENSION, diskPoint, lowDiscrepancy, spherePoint, tentOffset } from "./sampling";

const N = 512;
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("lowDiscrepancy", () => {
  it("stays in [0, 1) and averages to one half in every dimension", () => {
    for (let d = 0; d < 12; d++) {
      const values = Array.from({ length: N }, (_, i) => lowDiscrepancy(i, d));
      expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...values)).toBeLessThan(1);
      expect(mean(values)).toBeCloseTo(0.5, 1);
    }
  });

  it("leaves no large gap in any dimension at the sample counts in use", () => {
    for (const n of [44, 72, 112, 160]) {
      for (let d = 0; d < 10; d++) {
        const values = Array.from({ length: n }, (_, i) => lowDiscrepancy(i, d)).sort((a, b) => a - b);
        const gaps = values.map((v, i) => (i === 0 ? v + 1 - values[n - 1] : v - values[i - 1]));
        expect(Math.max(...gaps)).toBeLessThan(3 / n);
      }
    }
  });
});

describe("shape mappings", () => {
  it("keeps disk points inside the unit disk, uniform by area", () => {
    const points = Array.from({ length: N }, (_, i) => diskPoint(lowDiscrepancy(i, 0), lowDiscrepancy(i, 1)));
    const radii = points.map(([x, y]) => Math.hypot(x, y));
    expect(Math.max(...radii)).toBeLessThanOrEqual(1);
    expect(radii.filter((r) => r < Math.SQRT1_2).length / N).toBeCloseTo(0.5, 1);
  });

  it("puts sphere points on the unit sphere with no preferred direction", () => {
    const points = Array.from({ length: N }, (_, i) => spherePoint(lowDiscrepancy(i, 4), lowDiscrepancy(i, 5)));
    for (const p of points) expect(Math.hypot(...p)).toBeCloseTo(1, 10);
    for (const axis of [0, 1, 2]) expect(mean(points.map((p) => p[axis]))).toBeCloseTo(0, 1);
  });

  it("maps the unit interval to a symmetric tent", () => {
    expect(tentOffset(0)).toBe(-1);
    expect(tentOffset(0.5)).toBe(0);
    expect(tentOffset(1)).toBe(1);
    expect(tentOffset(0.25)).toBeCloseTo(-tentOffset(0.75), 10);
  });
});

describe("DIMENSION", () => {
  it("feeds every light and the lens from their own sequence", () => {
    const used = Object.values(DIMENSION).flat();
    expect(new Set(used).size).toBe(used.length);
    for (const d of used) expect(lowDiscrepancy(3, d)).not.toBeNaN();
  });
});
