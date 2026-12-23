// Bouquet layout with vase statics: each cut stem is a lever resting
// against the vase — its foot pushes on the inside of the base on one side,
// it pivots on the rim edge on the opposite side, and above the rim it
// arcs outward and down under the head's weight. The maximum lean falls
// out of the vessel's real geometry (neck radius, base radius, depth), so
// stems in a slim bottle stand taller than stems in a wide-mouthed jar.
// Then the hand that arranged them: heads are nudged apart until they no
// longer hide each other, and turned toward the room (+Z).
// Deterministic per seed and Three.js-independent for testability.
// All lengths are real metres.

import { mulberry32 } from "./prng";

export type Point3 = readonly [x: number, y: number, z: number];

export interface LeafLayout {
  /** Position along the stem curve, 0 (vase floor) .. 1 (head). */
  t: number;
  /** Direction the leaf points, compass-style around the stem. */
  azimuthDeg: number;
  /** Size relative to the species' usual leaf. */
  scale: number;
}

export interface StemLayout {
  /**
   * Curve control points: foot (against the far base wall) → rim contact →
   * arcing up and outward above the rim → turning into the head's direction.
   */
  controlPoints: readonly Point3[];
  headPosition: Point3;
  /** Unit vector the flower face points toward: outward along the lean, but mostly to the room. */
  headDirection: Point3;
  /** Radius of the whole head including its petals. */
  headRadiusM: number;
  /** 0..1, picks the color of the head. */
  colorSeed: number;
  leaves: readonly LeafLayout[];
}

export interface BouquetOptions {
  stemCount: number;
  vaseNeckRadiusM: number;
  vaseRimYM: number;
  /** Where the stems bottom out inside the vase — under the waterline. */
  vaseBottomYM: number;
  /** Interior base radius — where a leaning stem's foot comes to rest. */
  vaseBaseRadiusM: number;
  seed: number;
  /**
   * Multiplier on how far the free stretch bows under the head's weight:
   * 1 = the default soft-stemmed droop, 0 = a rigid stem that keeps the
   * pivot angle straight up (iris, spider lily, grass culms).
   */
  droopScale: number;
  /** Multiplier on the above-rim length (tall grasses stand well over the rim). */
  freeLengthScale: number;
  /** Typical radius of a flower head of this species. */
  headRadiusM: number;
  /** How far the heads look up, lowest and highest. */
  elevationDeg: readonly [min: number, max: number];
  /** Leaves on the stretch above the rim, fewest and most. */
  leaves: readonly [min: number, max: number];
}

export const DEFAULT_BOUQUET: BouquetOptions = {
  stemCount: 4,
  vaseNeckRadiusM: 0.032,
  vaseRimYM: 0.2,
  vaseBottomYM: 0.013,
  vaseBaseRadiusM: 0.035,
  seed: 5,
  droopScale: 1,
  freeLengthScale: 1,
  headRadiusM: 0.035,
  elevationDeg: [-6, 24],
  leaves: [2, 3],
};

/** Heads of one species in one bunch differ by about this much either way. */
const HEAD_VARIATION = 0.16;
/** Distance between two heads as a share of the sum of their radii. */
const HEAD_GAP = 0.98;
/** Depth counts less: two heads behind each other still hide one another. */
const DEPTH_WEIGHT = 0.22;
/** Height of the lowest head over the rim, as a share of its radius. */
const LOWEST_HEAD = 0.62;
const SPREAD_ROUNDS = 60;
/** The last bit of the stem points the way the flower looks. */
const NECK_M = 0.014;

const add = (a: Point3, b: Point3, k = 1): Point3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** How far every head has to move so that no two overlap too much. */
function spreadHeads(heads: ReadonlyArray<{ at: Point3; radiusM: number }>, floorY: number): Point3[] {
  const at = heads.map((h) => h.at);
  for (let round = 0; round < SPREAD_ROUNDS; round++) {
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const d = add(at[j], at[i], -1);
        const distance = Math.hypot(d[0], d[1], d[2] * DEPTH_WEIGHT);
        const missing = (heads[i].radiusM + heads[j].radiusM) * HEAD_GAP - distance;
        if (missing <= 0) continue;
        const push = (0.5 * missing) / Math.max(distance, 1e-4);
        const step: Point3 = [d[0] * push * 0.5, d[1] * push * 0.5, d[2] * push * 0.5 * DEPTH_WEIGHT];
        at[i] = add(at[i], step, -1);
        at[j] = add(at[j], step);
      }
    }
    for (let i = 0; i < at.length; i++) {
      const lowest = floorY + heads[i].radiusM * LOWEST_HEAD;
      if (at[i][1] < lowest) at[i] = [at[i][0], lowest, at[i][2]];
    }
  }
  return at.map((p, i) => add(p, heads[i].at, -1));
}

/** Layout a bouquet of stems leaning on the vase rim, seeded for repeatability. */
export function layoutBouquet(opts?: Partial<BouquetOptions>): StemLayout[] {
  const o: BouquetOptions = { ...DEFAULT_BOUQUET, ...opts };
  const rand = mulberry32(o.seed);
  const n = Math.max(1, Math.floor(o.stemCount));

  const drafts = Array.from({ length: n }, (_, i) => {
    // Wide jitter on purpose — real arrangements cluster and gap, they
    // don't space themselves evenly around the compass.
    const azimuthDeg = (i / n) * 360 + (rand() - 0.5) * (360 / n) * 1.2;
    const az = (azimuthDeg * Math.PI) / 180;
    const cos = Math.cos(az);
    const sin = Math.sin(az);

    // Statics inside the vessel: the foot rests against the base interior
    // on the FAR side of the lean, the stem crosses the opening and pivots
    // on the near rim edge. The resulting in-vase lean angle is whatever
    // that geometry dictates.
    const footR = o.vaseBaseRadiusM * 0.6 * (0.4 + rand() * 0.6);
    const rimR = o.vaseNeckRadiusM * (0.74 + rand() * 0.1);
    const foot: Point3 = [-cos * footR, o.vaseBottomYM, -sin * footR];
    const rimY = o.vaseRimYM - 0.004;
    const rim: Point3 = [cos * rimR, rimY, sin * rimR];
    const drop = rimY - o.vaseBottomYM;
    const leanRad = Math.atan2(rimR + footR, drop);

    // Above the rim the stem continues at the pivot angle, then bows
    // further outward-and-down under the head — long stems droop hard,
    // short ones barely clear the rim and rest against it.
    const freeLenM = (0.06 + rand() * 0.11) * o.freeLengthScale;
    const droopRad = (0.2 + rand() * 0.5) * Math.min(1, freeLenM / 0.115) * o.droopScale;
    const seg = freeLenM / 3;
    const point = (prev: Point3, phi: number): Point3 => [
      prev[0] + Math.sin(phi) * cos * seg,
      prev[1] + Math.cos(phi) * seg,
      prev[2] + Math.sin(phi) * sin * seg,
    ];
    const p1 = point(rim, leanRad + droopRad * 0.3);
    const p2 = point(p1, leanRad + droopRad * 0.65);
    const tip = point(p2, leanRad + droopRad);

    // Faces follow the lean, turned to where people look from.
    const [lowest, highest] = o.elevationDeg;
    const elevation = ((lowest + rand() * (highest - lowest)) * Math.PI) / 180;
    const x = cos * 0.62;
    const z = sin * 0.34 + 0.72;
    const flat = Math.hypot(x, z);
    const headDirection: Point3 = [
      (Math.cos(elevation) * x) / flat,
      Math.sin(elevation),
      (Math.cos(elevation) * z) / flat,
    ];

    // Leaves live on the above-rim stretch; where that starts on the curve
    // depends on this stem's in-vase vs free length.
    const inVaseLen = Math.hypot(rimR + footR, drop);
    const rimT = inVaseLen / (inVaseLen + freeLenM);
    const [fewest, most] = o.leaves;
    const leafCount = fewest + Math.floor(rand() * (most - fewest + 1));
    const leaves: LeafLayout[] = [];
    for (let j = 0; j < leafCount; j++) {
      leaves.push({
        t: rimT + ((j + 0.35 + rand() * 0.4) / (leafCount + 0.4)) * 0.78 * (1 - rimT),
        // Around the stem in steps close to the golden angle, as they grow.
        azimuthDeg: azimuthDeg + 40 + j * 137.5 + (rand() - 0.5) * 70,
        scale: 1.12 - 0.3 * (j / leafCount) + (rand() - 0.5) * 0.24,
      });
    }

    return {
      foot,
      rim,
      p1,
      p2,
      tip,
      headDirection,
      headRadiusM: o.headRadiusM * (1 - HEAD_VARIATION + rand() * 2 * HEAD_VARIATION),
      colorSeed: rand(),
      leaves,
    };
  });

  const moves = spreadHeads(
    drafts.map((d) => ({ at: d.tip, radiusM: d.headRadiusM })),
    o.vaseRimYM,
  );
  return drafts.map(({ foot, rim, p1, p2, tip, headDirection, ...rest }, i) => {
    const moved = add(tip, moves[i]);
    return {
      controlPoints: [
        foot,
        rim,
        add(p1, moves[i], 0.14),
        add(p2, moves[i], 0.5),
        add(moved, headDirection, -NECK_M),
        moved,
      ],
      headPosition: moved,
      headDirection,
      ...rest,
    };
  });
}
