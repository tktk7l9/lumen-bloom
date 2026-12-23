import { FIELD_OF_VIEW_DEG, frameSubject } from "./framing";

const halfTan = Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360);
const BOUQUET = { topM: 0.47, halfWidthM: 0.18 };

describe("frameSubject", () => {
  it("fits the whole arrangement, whatever its size and the screen's shape", () => {
    for (const aspect of [0.46, 0.75, 1, 16 / 9, 21 / 9]) {
      for (const bounds of [BOUQUET, { topM: 0.62, halfWidthM: 0.25 }, { topM: 0.2, halfWidthM: 0.08 }]) {
        const { target, distanceM } = frameSubject(bounds, aspect);
        const halfHeight = distanceM * halfTan;
        expect(target[1] - halfHeight).toBeLessThan(0);
        expect(target[1] + halfHeight).toBeGreaterThan(bounds.topM);
        expect(halfHeight * aspect).toBeGreaterThan(bounds.halfWidthM);
      }
    }
  });

  it("stands farther away on a phone and leaves the lower part of the picture free", () => {
    const wide = frameSubject(BOUQUET, 16 / 9);
    const tall = frameSubject(BOUQUET, 0.46);
    expect(tall.distanceM).toBeGreaterThan(wide.distanceM);
    expect(tall.target[1]).toBeLessThan(wide.target[1]);
  });

  it("does not crawl up to a tiny arrangement", () => {
    expect(frameSubject({ topM: 0.1, halfWidthM: 0.05 }, 16 / 9).distanceM).toBeGreaterThan(1.1);
  });

  it("measures the distance it reports", () => {
    const { position, target, distanceM } = frameSubject(BOUQUET, 16 / 9);
    expect(Math.hypot(...position.map((p, i) => p - target[i]))).toBeCloseTo(distanceM, 2);
  });
});
