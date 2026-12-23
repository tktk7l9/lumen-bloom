import { type GridPoint, type PetalGrid, petalShape } from "./petalShape";

const row = (grid: PetalGrid, i: number): readonly GridPoint[] => grid.positions.slice(i * grid.cols, (i + 1) * grid.cols);
const middle = (grid: PetalGrid, i: number): GridPoint => row(grid, i)[(grid.cols - 1) / 2];
const widthOf = (grid: PetalGrid, i: number): number => row(grid, i)[grid.cols - 1][0] - row(grid, i)[0][0];
const last = (grid: PetalGrid): number => grid.rows - 1;

describe("petalShape", () => {
  it("is a grid from base to tip, one unit long and flat without further options", () => {
    const grid = petalShape({ width: 0.4 });
    expect(grid.rows).toBe(13);
    expect(grid.cols).toBe(9);
    expect(grid.positions).toHaveLength(13 * 9);
    expect(middle(grid, 0)).toEqual([0, 0, 0]);
    expect(middle(grid, last(grid))[1]).toBeCloseTo(1, 9);
    for (const [, , z] of grid.positions) expect(z).toBeCloseTo(0, 9);
  });

  it("is widest where asked, as wide as asked, and closes at the tip", () => {
    const grid = petalShape({ width: 0.5, widest: 0.4, base: 0.3, rows: 40 });
    const widths = grid.rowT.map((_, i) => widthOf(grid, i));
    const widest = widths.indexOf(Math.max(...widths));
    expect(Math.max(...widths)).toBeCloseTo(0.5, 2);
    expect(grid.rowT[widest]).toBeCloseTo(0.4, 1);
    expect(widths[0]).toBeCloseTo(0.5 * 0.3, 6);
    expect(widths[widths.length - 1]).toBeCloseTo(0, 6);
  });

  it("narrows faster toward the end with a higher tip value", () => {
    const near = (tip: number): number => {
      const grid = petalShape({ width: 0.5, tip, rows: 20 });
      return widthOf(grid, 17);
    };
    expect(near(0.5)).toBeGreaterThan(near(1));
    expect(near(1)).toBeGreaterThan(near(1.6));
  });

  it("starts with a thin stalk", () => {
    const grid = petalShape({ width: 0.6, stalk: 0.3, rows: 20 });
    grid.rowT.forEach((t, i) => {
      if (t < 0.3) expect(widthOf(grid, i)).toBeLessThan(0.06);
    });
    expect(Math.max(...grid.halfWidths)).toBeCloseTo(0.3, 2);
  });

  it("leaves a blunt tip some width, rounded off at the corners", () => {
    const grid = petalShape({ width: 0.5, blunt: 0.4 });
    const tip = row(grid, last(grid));
    expect(widthOf(grid, last(grid))).toBeCloseTo(0.5 * 0.4, 6);
    expect(tip[0][1]).toBeLessThan(middle(grid, last(grid))[1]);
  });

  it("cuts notches into the tip only", () => {
    const plain = petalShape({ width: 0.5, blunt: 0.4 });
    const notched = petalShape({ width: 0.5, blunt: 0.4, teeth: { count: 1, depth: 0.1 } });
    expect(middle(notched, last(notched))[1]).toBeCloseTo(middle(plain, last(plain))[1] - 0.1, 6);
    expect(middle(notched, 2)[1]).toBeCloseTo(middle(plain, 2)[1], 9);
  });

  it("curls across without changing its width along the surface", () => {
    const flat = petalShape({ width: 0.8, cols: 40 });
    const curled = petalShape({ width: 0.8, cols: 40, wrap: 2 });
    const across = (grid: PetalGrid): number => {
      const points = row(grid, 7);
      return points.slice(1).reduce((sum, p, k) => sum + Math.hypot(...p.map((v, axis) => v - points[k][axis])), 0);
    };
    expect(across(curled)).toBeCloseTo(across(flat), 3);
    expect(row(curled, 7)[0][2]).toBeGreaterThan(0.05);
    expect(widthOf(curled, 7)).toBeLessThan(widthOf(flat, 7));
  });

  it("can curl more at the tip than at the base", () => {
    const grid = petalShape({ width: 0.8, base: 1, widest: 0.5, blunt: 1, wrap: { base: 0, tip: 1.5 } });
    expect(row(grid, 0)[0][2]).toBeCloseTo(0, 6);
    expect(row(grid, last(grid))[0][2]).toBeGreaterThan(0.05);
  });

  it("folds along the midrib", () => {
    const grid = petalShape({ width: 0.5, fold: 1 });
    const [edge] = row(grid, 7);
    expect(edge[2]).toBeCloseTo(Math.abs(edge[0]) * Math.tan(0.5), 6);
    expect(middle(grid, 7)[2]).toBeCloseTo(0, 9);
  });

  it("bends away from the face, and keeps its length", () => {
    const grid = petalShape({ width: 0.3, bend: { start: 0.2, end: 1, power: 2 }, rows: 40 });
    const spine = grid.rowT.map((_, i) => middle(grid, i));
    const length = spine.slice(1).reduce((sum, p, k) => sum + Math.hypot(...p.map((v, axis) => v - spine[k][axis])), 0);
    expect(spine[spine.length - 1][2]).toBeLessThan(-0.3);
    expect(length).toBeCloseTo(1, 2);
  });

  it("rolls back at the rim alone", () => {
    const plain = petalShape({ width: 0.4, rows: 20 });
    const rolled = petalShape({ width: 0.4, rows: 20, roll: 1.5 });
    expect(middle(rolled, 8)[2]).toBeCloseTo(middle(plain, 8)[2], 2);
    expect(middle(rolled, last(rolled))[2]).toBeLessThan(-0.1);
  });

  it("waves along both edges while the midrib stays calm", () => {
    const grid = petalShape({ width: 0.4, rows: 30, waves: { count: 3, depth: 0.05 } });
    const edge = grid.rowT.map((_, i) => row(grid, i)[0][2]);
    expect(Math.max(...edge)).toBeGreaterThan(0.03);
    expect(Math.min(...edge)).toBeLessThan(-0.03);
    grid.rowT.forEach((_, i) => expect(middle(grid, i)[2]).toBeCloseTo(0, 9));
  });
});
