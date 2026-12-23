import { add, colorCurve, linearCurve, logCurve, luminance, mix, multiply, scale } from "./curve";

const LEVELS = [
  [-10, 0.01],
  [0, 1],
  [10, 100],
] as const;

describe("curves", () => {
  it("hit every row and hold the end values outside them", () => {
    for (const [at, value] of LEVELS) {
      expect(logCurve(LEVELS, at)).toBeCloseTo(value, 10);
      expect(linearCurve(LEVELS, at)).toBeCloseTo(value, 10);
    }
    expect(logCurve(LEVELS, -90)).toBeCloseTo(0.01, 10);
    expect(logCurve(LEVELS, 90)).toBeCloseTo(100, 10);
    expect(linearCurve(LEVELS, 90)).toBeCloseTo(100, 10);
  });

  it("go halfway in ratios (log) or in differences (linear)", () => {
    expect(logCurve(LEVELS, -5)).toBeCloseTo(0.1, 10);
    expect(linearCurve(LEVELS, 5)).toBeCloseTo(50.5, 10);
  });

  it("blend colors between rows", () => {
    const curve = [
      [0, [0, 0, 1]],
      [10, [1, 0, 0]],
    ] as const;
    expect(colorCurve(curve, 2.5)).toEqual([0.25, 0, 0.75]);
    expect(colorCurve(curve, -1)).toEqual([0, 0, 1]);
  });
});

describe("color arithmetic", () => {
  it("works channel by channel", () => {
    expect(mix([0, 1, 2], [2, 1, 0], 0.5)).toEqual([1, 1, 1]);
    expect(scale([1, 2, 3], 2)).toEqual([2, 4, 6]);
    expect(multiply([1, 2, 3], [2, 0.5, 1])).toEqual([2, 1, 3]);
    expect(add([1, 2, 3], [1, 1, 1])).toEqual([2, 3, 4]);
    expect(luminance([1, 1, 1])).toBeCloseTo(1, 10);
  });
});
