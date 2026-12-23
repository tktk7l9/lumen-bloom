import { QUALITY_TIERS, adjustPace, bufferSize, startingTier } from "./quality";

describe("quality tiers", () => {
  it("get lighter one after the other", () => {
    for (let i = 1; i < QUALITY_TIERS.length; i++) {
      expect(QUALITY_TIERS[i].pixels).toBeLessThan(QUALITY_TIERS[i - 1].pixels);
      expect(QUALITY_TIERS[i].samples).toBeLessThan(QUALITY_TIERS[i - 1].samples);
      expect(QUALITY_TIERS[i].photons).toBeLessThanOrEqual(QUALITY_TIERS[i - 1].photons);
      expect(QUALITY_TIERS[i].shadowMap).toBeLessThanOrEqual(QUALITY_TIERS[i - 1].shadowMap);
    }
  });

  it("start lower on phones and small windows", () => {
    const desktop = startingTier(1600, 900, false);
    expect(startingTier(390, 844, true)).toBeGreaterThan(desktop);
    expect(startingTier(1024, 1366, true)).toBeGreaterThan(desktop);
    expect(startingTier(500, 400, false)).toBeGreaterThan(desktop);
  });
});

describe("adjustPace", () => {
  const pace = { tier: 1, passesPerFrame: 1 };

  it("adds passes on a fast device, up to a limit", () => {
    let p = pace;
    for (let i = 0; i < 10; i++) p = adjustPace(p, 8);
    expect(p).toEqual({ tier: 1, passesPerFrame: 4 });
  });

  it("holds when frames take a normal time", () => {
    expect(adjustPace(pace, 34)).toBe(pace);
  });

  it("drops to one pass per frame before it lowers the quality", () => {
    expect(adjustPace({ tier: 1, passesPerFrame: 3 }, 90)).toEqual({ tier: 1, passesPerFrame: 1 });
    expect(adjustPace(pace, 90)).toEqual({ tier: 2, passesPerFrame: 1 });
  });

  it("skips a tier on a very slow device and stops at the last one", () => {
    const last = QUALITY_TIERS.length - 1;
    expect(adjustPace(pace, 400)).toEqual({ tier: 3, passesPerFrame: 1 });
    expect(adjustPace({ tier: last - 1, passesPerFrame: 1 }, 400).tier).toBe(last);
    expect(adjustPace({ tier: last, passesPerFrame: 1 }, 90).tier).toBe(last);
  });

  it("goes straight to the lightest tier without a graphics card", () => {
    expect(adjustPace(pace, 1500)).toEqual({ tier: QUALITY_TIERS.length - 1, passesPerFrame: 1 });
  });
});

describe("bufferSize", () => {
  const tier = { pixels: 1_000_000, samples: 10, shadowMap: 1024, photons: 1000 };

  it("is native while the tier allows it", () => {
    expect(bufferSize(400, 300, 2, tier)).toEqual([800, 600]);
  });

  it("scales a large screen down and keeps its shape", () => {
    const [w, h] = bufferSize(2560, 1440, 2, tier);
    expect(w * h).toBeLessThanOrEqual(1_005_000);
    expect(w / h).toBeCloseTo(2560 / 1440, 2);
  });

  it("never collapses to nothing", () => {
    expect(bufferSize(0, 0, 1, tier)).toEqual([1, 1]);
  });
});
