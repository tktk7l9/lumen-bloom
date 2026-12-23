import { gardenSeason } from "./season";

const month = (m: number): Date => new Date(2026, m, 15);

describe("gardenSeason", () => {
  it("is densest in summer and barest in winter", () => {
    expect(gardenSeason(month(6), 35).cover).toBeGreaterThan(gardenSeason(month(0), 35).cover);
  });

  it("turns from green to red in autumn", () => {
    const [summerR, summerG] = gardenSeason(month(6), 35).accent;
    const [autumnR, autumnG] = gardenSeason(month(10), 35).accent;
    expect(summerG).toBeGreaterThan(summerR);
    expect(autumnR).toBeGreaterThan(autumnG);
  });

  it("is half a year apart south of the equator", () => {
    for (let m = 0; m < 12; m++) {
      expect(gardenSeason(month(m), -34)).toEqual(gardenSeason(month((m + 6) % 12), 35));
    }
  });

  it("reflects no more light than falls on it", () => {
    for (let m = 0; m < 12; m++) {
      const s = gardenSeason(month(m), 35);
      for (const c of [...s.leafDark, ...s.leafLight, ...s.accent, ...s.ground, s.cover, s.accentShare]) {
        expect(c).toBeGreaterThan(0);
        expect(c).toBeLessThan(1);
      }
    }
  });
});
