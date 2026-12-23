import { type BouquetOptions, DEFAULT_BOUQUET, type StemLayout, layoutBouquet } from "./flowerLayout";

/** Stems alone in the vase with tiny heads, which nothing pushes aside. */
const singleStems = (options: Partial<BouquetOptions> = {}): StemLayout[] =>
  [1, 2, 3, 4, 5, 6].flatMap((seed) => layoutBouquet({ stemCount: 1, seed, headRadiusM: 0.001, ...options }));

describe("layoutBouquet", () => {
  it("is deterministic for a given seed", () => {
    expect(layoutBouquet({ seed: 5 })).toEqual(layoutBouquet({ seed: 5 }));
  });

  it("produces a different layout for a different seed", () => {
    expect(layoutBouquet({ seed: 1 })).not.toEqual(layoutBouquet({ seed: 2 }));
  });

  it("honors stemCount and clamps it to at least one", () => {
    expect(layoutBouquet({ stemCount: 4 })).toHaveLength(4);
    expect(layoutBouquet({ stemCount: 0 })).toHaveLength(1);
  });

  it("rests every foot against the base interior on the FAR side of the lean", () => {
    for (const stem of layoutBouquet({ stemCount: 6, seed: 9 })) {
      const [fx, fy, fz] = stem.controlPoints[0];
      const [rx, , rz] = stem.controlPoints[1];
      // Foot and rim contact sit on opposite sides of the vase axis…
      expect(fx * rx + fz * rz).toBeLessThan(0);
      // …and the foot stays inside the base.
      expect(Math.hypot(fx, fz)).toBeLessThanOrEqual(DEFAULT_BOUQUET.vaseBaseRadiusM);
      expect(fy).toBe(DEFAULT_BOUQUET.vaseBottomYM);
    }
  });

  it("pivots on the rim edge: contact point at rim height near the neck radius", () => {
    for (const stem of layoutBouquet({ stemCount: 6, seed: 3 })) {
      const [rx, ry, rz] = stem.controlPoints[1];
      expect(ry).toBeCloseTo(DEFAULT_BOUQUET.vaseRimYM - 0.004, 9);
      const r = Math.hypot(rx, rz);
      expect(r).toBeGreaterThan(DEFAULT_BOUQUET.vaseNeckRadiusM * 0.73);
      expect(r).toBeLessThanOrEqual(DEFAULT_BOUQUET.vaseNeckRadiusM * 0.85);
    }
  });

  it("leans outward above the rim: the tip sits farther from the axis than the rim contact", () => {
    for (const stem of layoutBouquet({ stemCount: 6, seed: 7 })) {
      const [rx, , rz] = stem.controlPoints[1];
      const tip = stem.controlPoints[stem.controlPoints.length - 1];
      expect(Math.hypot(tip[0], tip[2])).toBeGreaterThan(Math.hypot(rx, rz));
    }
  });

  it("droops progressively: each free segment is less vertical than the last", () => {
    for (const stem of singleStems()) {
      const [, rim, p1, p2] = stem.controlPoints;
      const rise = (a: readonly number[], b: readonly number[]): number => {
        const dy = b[1] - a[1];
        const dh = Math.hypot(b[0] - a[0], b[2] - a[2]);
        return dy / dh; // higher = more vertical
      };
      expect(rise(rim, p1)).toBeGreaterThan(rise(p1, p2));
      expect(rise(p1, p2)).toBeGreaterThan(rise(p2, stem.headPosition));
    }
  });

  it("droopScale 0 keeps the free stretch straight at the pivot angle", () => {
    for (const stem of singleStems({ droopScale: 0 })) {
      const [foot, rim] = stem.controlPoints;
      const tip = stem.headPosition;
      // Foot → rim and rim → tip are collinear: a rigid stem leaning on the rim.
      const a = [rim[0] - foot[0], rim[1] - foot[1], rim[2] - foot[2]];
      const b = [tip[0] - rim[0], tip[1] - rim[1], tip[2] - rim[2]];
      const cos =
        (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
      expect(cos).toBeCloseTo(1, 6);
    }
  });

  it("freeLengthScale stretches the above-rim stretch without touching the in-vase part", () => {
    const base = layoutBouquet({ stemCount: 3, seed: 4 });
    const tall = layoutBouquet({ stemCount: 3, seed: 4, freeLengthScale: 2 });
    base.forEach((stem, i) => {
      expect(tall[i].controlPoints[0]).toEqual(stem.controlPoints[0]);
      expect(tall[i].controlPoints[1]).toEqual(stem.controlPoints[1]);
      const length = (s: typeof stem): number => {
        let sum = 0;
        for (let k = 2; k < s.controlPoints.length; k++) {
          const p = s.controlPoints[k - 1];
          const q = s.controlPoints[k];
          sum += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        }
        return sum;
      };
      expect(length(tall[i])).toBeGreaterThan(length(stem) * 1.5);
    });
  });

  it("keeps every head above the rim at a plausible height", () => {
    const rimY = DEFAULT_BOUQUET.vaseRimYM;
    for (const stem of layoutBouquet({ seed: 9 })) {
      const [, headY] = stem.headPosition;
      expect(headY).toBeGreaterThan(rimY + 0.01);
      expect(headY).toBeLessThan(rimY + 0.3);
    }
  });

  it("varies stem length enough that some heads hug the rim and some ride high", () => {
    const heights = layoutBouquet({ stemCount: 8, seed: 5 }).map(
      (s) => s.headPosition[1] - DEFAULT_BOUQUET.vaseRimYM,
    );
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.05);
  });

  it("turns every face to the room, looking up within the species' range", () => {
    for (const stem of layoutBouquet({ stemCount: 6, seed: 3, elevationDeg: [-10, 20] })) {
      const [dx, dy, dz] = stem.headDirection;
      expect(Math.hypot(dx, dy, dz)).toBeCloseTo(1, 9);
      expect(dy).toBeGreaterThanOrEqual(Math.sin((-10 * Math.PI) / 180) - 1e-9);
      expect(dy).toBeLessThanOrEqual(Math.sin((20 * Math.PI) / 180) + 1e-9);
      expect(dz).toBeGreaterThan(0.3);
      // Sideways it follows the lean.
      expect(dx * stem.controlPoints[1][0]).toBeGreaterThanOrEqual(0);
    }
  });

  it("varies the size of the heads a little around the species' usual one", () => {
    const radii = layoutBouquet({ stemCount: 8, seed: 7, headRadiusM: 0.05 }).map((s) => s.headRadiusM);
    for (const radius of radii) {
      expect(radius).toBeGreaterThanOrEqual(0.05 * 0.84);
      expect(radius).toBeLessThanOrEqual(0.05 * 1.16);
    }
    expect(new Set(radii).size).toBe(8);
  });

  it("gives each stem as many leaves as asked for, between the rim and the head", () => {
    const counts = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const stem of layoutBouquet({ stemCount: 4, seed, leaves: [1, 2] })) {
        counts.add(stem.leaves.length);
        for (const leaf of stem.leaves) {
          expect(leaf.t).toBeGreaterThan(0.5);
          expect(leaf.t).toBeLessThan(0.95);
          expect(leaf.scale).toBeGreaterThan(0.6);
          expect(leaf.scale).toBeLessThan(1.3);
        }
      }
    }
    expect(counts).toEqual(new Set([1, 2]));
    expect(layoutBouquet({ leaves: [0, 0] }).every((s) => s.leaves.length === 0)).toBe(true);
  });

  it("moves heads apart until they no longer hide each other, and off the rim", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const stems = layoutBouquet({ stemCount: 5, seed, headRadiusM: 0.05 });
      stems.forEach((a, i) => {
        expect(a.headPosition[1]).toBeGreaterThan(DEFAULT_BOUQUET.vaseRimYM + a.headRadiusM * 0.6);
        for (const b of stems.slice(i + 1)) {
          const apart = Math.hypot(a.headPosition[0] - b.headPosition[0], a.headPosition[1] - b.headPosition[1]);
          expect(apart).toBeGreaterThan((a.headRadiusM + b.headRadiusM) * 0.45);
        }
      });
    }
  });

  it("ends every stem in its head, coming from behind it", () => {
    for (const stem of layoutBouquet({ stemCount: 5, seed: 2 })) {
      const [neck, tip] = stem.controlPoints.slice(-2);
      expect(tip).toEqual(stem.headPosition);
      const along = tip.map((v, i) => v - neck[i]);
      const cos = along.reduce((sum, v, i) => sum + v * stem.headDirection[i], 0) / Math.hypot(...along);
      expect(cos).toBeCloseTo(1, 6);
    }
  });

  it("colorSeed stays within [0, 1)", () => {
    for (const stem of layoutBouquet({ stemCount: 8, seed: 11 })) {
      expect(stem.colorSeed).toBeGreaterThanOrEqual(0);
      expect(stem.colorSeed).toBeLessThan(1);
    }
  });

  it("a slimmer vessel yields more upright in-vase lean angles", () => {
    const leanOf = (neck: number, base: number): number => {
      const stem = layoutBouquet({ seed: 4, stemCount: 1, vaseNeckRadiusM: neck, vaseBaseRadiusM: base })[0];
      const [fx, fy, fz] = stem.controlPoints[0];
      const [rx, ry, rz] = stem.controlPoints[1];
      return Math.atan2(Math.hypot(rx - fx, rz - fz), ry - fy);
    };
    expect(leanOf(0.03, 0.035)).toBeLessThan(leanOf(0.06, 0.07));
  });

  it("merges partial options with the defaults", () => {
    expect(layoutBouquet({ seed: 4 })).toHaveLength(DEFAULT_BOUQUET.stemCount);
  });
});
