import { corollaShape, spatheShape } from "./corolla";
import type { GridPoint, PetalGrid } from "./petalShape";

const BELL = [
  [0.1, 0],
  [0.3, 0.4],
  [0.3, 0.8],
  [0.5, 1],
] as const;

const row = (grid: PetalGrid, i: number): readonly GridPoint[] => grid.positions.slice(i * grid.cols, (i + 1) * grid.cols);
const radius = ([x, , z]: GridPoint): number => Math.hypot(x, z);
const rim = (grid: PetalGrid): readonly GridPoint[] => row(grid, grid.rows - 1);

describe("corollaShape", () => {
  it("turns the profile around the axis and closes the circle", () => {
    const grid = corollaShape({ profile: BELL });
    expect(grid.positions).toHaveLength(13 * 31);
    expect(grid.closed).toBe(true);
    for (const p of row(grid, 0)) {
      expect(radius(p)).toBeCloseTo(0.1, 9);
      expect(p[1]).toBeCloseTo(0, 9);
    }
    for (const p of rim(grid)) {
      expect(radius(p)).toBeCloseTo(0.5, 9);
      expect(p[1]).toBeCloseTo(1, 9);
    }
    for (let i = 0; i < grid.rows; i++) expect(row(grid, i)[grid.cols - 1]).toEqual(row(grid, i)[0]);
  });

  it("passes through every point of the profile", () => {
    const grid = corollaShape({ profile: BELL, rows: 9 });
    BELL.forEach(([r, y], k) => {
      const [p] = row(grid, k * 3);
      expect(radius(p)).toBeCloseTo(r, 9);
      expect(p[1]).toBeCloseTo(y, 9);
    });
  });

  it.each([true, false])("cuts lobes into the rim (pointed: %s)", (pointed) => {
    const grid = corollaShape({ profile: BELL, cols: 60, lobes: { count: 5, depth: 0.4, pointed } });
    const heights = rim(grid)
      .slice(0, 60)
      .map(([, y]) => y);
    // Highest in the middle of the five lobes, lowest between them.
    expect(heights.filter((y) => y > 0.999)).toHaveLength(5);
    expect(heights[6]).toBeLessThan(0.8);
    for (const p of row(grid, 0)) expect(p[1]).toBeCloseTo(0, 9);
  });

  it("raises ribs along the wall that fade toward the base", () => {
    const grid = corollaShape({ profile: BELL, cols: 48, ribs: { count: 6, depth: 0.1 } });
    const spread = (i: number): number => {
      const radii = row(grid, i).map(radius);
      return Math.max(...radii) / Math.min(...radii);
    };
    expect(spread(6)).toBeGreaterThan(1.15);
    expect(spread(0)).toBeCloseTo(1, 9);
  });

  it("frills the rim and turns it against the base", () => {
    const grid = corollaShape({ profile: BELL, cols: 48, frill: { count: 6, depth: 0.05 }, twist: 1 });
    const heights = rim(grid).map(([, y]) => y);
    expect(Math.max(...heights)).toBeCloseTo(1.05, 6);
    expect(Math.min(...heights)).toBeCloseTo(0.95, 6);
    const [x, , z] = rim(grid)[0];
    expect(Math.atan2(z, x)).toBeCloseTo(1, 9);
  });
});

describe("spatheShape", () => {
  const spathe = spatheShape({ height: 1, footRadius: 0.05, mouthRadius: 0.3 });

  it("is a funnel: narrow at the foot, wide at the mouth", () => {
    expect(Math.max(...row(spathe, 0).map(radius))).toBeLessThan(0.06);
    expect(Math.max(...rim(spathe).map(radius))).toBeGreaterThan(0.3);
    expect(spathe.closed).toBeUndefined();
  });

  it("rises to a tip at the back that curls away, and is low in front", () => {
    const mouth = rim(spathe);
    const tip = mouth[(spathe.cols - 1) / 2];
    expect(tip[1]).toBe(Math.max(...mouth.map(([, y]) => y)));
    expect(tip[2]).toBeLessThan(-0.4);
    const front = mouth.reduce((a, b) => (b[2] > a[2] ? b : a));
    expect(front[1]).toBeLessThan(tip[1] * 0.7);
  });

  it("wraps one edge over the other", () => {
    const mouth = rim(spathe);
    const [first, final] = [mouth[0], mouth[mouth.length - 1]];
    // Both edges are past the front, on each other's side.
    expect(first[0] * final[0]).toBeLessThan(0);
    expect(radius(final)).toBeGreaterThan(radius(first) * 1.1);
  });
});
