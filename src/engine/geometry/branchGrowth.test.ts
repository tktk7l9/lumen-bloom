import { type BranchOptions, type Shoot, growBranches } from "./branchGrowth";
import type { Point3 } from "./flowerLayout";

const PLUM: BranchOptions = {
  count: 3,
  seed: 7,
  lengthM: [0.2, 0.42],
  nodeM: 0.02,
  kink: 0.15,
  lift: 0.03,
  twigs: { chance: 0.5, lengthM: 0.2, angleDeg: 45 },
  vaseRimYM: 0.2,
  vaseNeckRadiusM: 0.03,
  vaseBaseRadiusM: 0.035,
};

const dot = (a: Point3, b: Point3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mains = (shoots: readonly Shoot[]): Shoot[] => shoots.filter((s) => s.order === 0);
const twigs = (shoots: readonly Shoot[]): Shoot[] => shoots.filter((s) => s.order > 0);

describe("growBranches", () => {
  it("is deterministic per seed", () => {
    expect(growBranches(PLUM)).toEqual(growBranches(PLUM));
    expect(growBranches(PLUM)).not.toEqual(growBranches({ ...PLUM, seed: 8 }));
  });

  it("stands every main shoot in the vase, leaning on the rim", () => {
    const shoots = mains(growBranches(PLUM));
    expect(shoots).toHaveLength(3);
    for (const { points } of shoots) {
      const [foot, rim] = points;
      expect(foot[1]).toBeLessThan(0.02);
      expect(Math.hypot(foot[0], foot[2])).toBeLessThan(PLUM.vaseBaseRadiusM);
      expect(rim[1]).toBeCloseTo(PLUM.vaseRimYM, 2);
      expect(Math.hypot(rim[0], rim[2])).toBeLessThan(PLUM.vaseNeckRadiusM);
      expect(foot[0] * rim[0] + foot[2] * rim[2]).toBeLessThan(0);
    }
  });

  it("sets branches of clearly different length", () => {
    const heights = mains(growBranches(PLUM)).map(({ points }) => points[points.length - 1][1]);
    expect(heights[2]).toBeGreaterThan(heights[0] + 0.08);
  });

  it("gives a single branch the full length", () => {
    const [only] = mains(growBranches({ ...PLUM, count: 1, kink: 0, lift: 0 }));
    expect(only.nodes.length * PLUM.nodeM).toBeGreaterThan(0.36);
  });

  it("numbers the nodes along the shoot and marks its tip", () => {
    for (const { nodes } of growBranches(PLUM)) {
      expect(nodes.filter((n) => n.tip)).toEqual([nodes[nodes.length - 1]]);
      expect(nodes[nodes.length - 1].t).toBe(1);
      nodes.slice(1).forEach((n, i) => expect(n.t).toBeGreaterThan(nodes[i].t));
    }
  });

  it("points buds away from the wood, at right angles", () => {
    for (const { nodes } of growBranches(PLUM)) {
      for (const { along, out } of nodes) {
        expect(Math.hypot(...along)).toBeCloseTo(1, 9);
        expect(Math.hypot(...out)).toBeCloseTo(1, 9);
        expect(dot(along, out)).toBeCloseTo(0, 9);
      }
    }
  });

  it("grows twigs out of nodes, shorter than the shoot they sit on", () => {
    const shoots = growBranches(PLUM);
    expect(twigs(shoots).length).toBeGreaterThan(3);
    expect(Math.max(...shoots.map((s) => s.order))).toBeLessThanOrEqual(2);
    const nodes = shoots.flatMap((s) => s.nodes.map((n) => n.at));
    for (const twig of twigs(shoots)) expect(nodes).toContain(twig.points[0]);
  });

  it("grows twigs in pairs on species with opposite buds", () => {
    const shoots = growBranches({ ...PLUM, opposite: true });
    const starts = twigs(shoots).map((s) => s.points[0].join());
    expect(starts.length).toBeGreaterThan(0);
    for (const start of new Set(starts)) expect(starts.filter((s) => s === start)).toHaveLength(2);
  });

  it("reaches up or arches over with the habit's lift, and spreads with its splay", () => {
    const tips = (o: Partial<BranchOptions>): Point3[] =>
      mains(growBranches({ ...PLUM, kink: 0, twigs: { ...PLUM.twigs, chance: 0 }, ...o })).map(({ points }) => points[points.length - 1]);
    const height = (points: Point3[]): number => points.reduce((sum, p) => sum + p[1], 0);
    const spread = (points: Point3[]): number => points.reduce((sum, p) => sum + Math.hypot(p[0], p[2]), 0);
    expect(height(tips({ lift: 0.06 }))).toBeGreaterThan(height(tips({ lift: -0.06 })));
    expect(spread(tips({ splay: 0.6 }))).toBeGreaterThan(spread(tips({ splay: 0 })));
  });

  it("copes with a shoot that points straight at the camera", () => {
    const flat = growBranches({ ...PLUM, vaseRimYM: 0.02, vaseNeckRadiusM: 0.2, vaseBaseRadiusM: 0.4, splay: 3, count: 24, kink: 0.6 });
    for (const { points } of flat) for (const p of points) for (const v of p) expect(Number.isFinite(v)).toBe(true);
  });
});
