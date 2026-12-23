import * as THREE from "three";
import { type BranchHabit, type BranchNode, growBranches } from "../../../engine/geometry/branchGrowth";
import { corollaShape } from "../../../engine/geometry/corolla";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { orientedPose } from "../bloomRig";
import { barkSurface, bladeSurface, leafSurface, solidSurface } from "../surfaces";
import { type Blossom, createBlossoms } from "./blossom";
import { type DoubleFlower, addDoubleFlower, zoneParts } from "./doubles";
import { LEAF_SHAPES, fadeFrom, greenStem, leafGeometry, leafPart, petalMaterial } from "./parts";
import { type Paint, gradient, gridToGeometry, merged, petalGeometry, stops } from "./petalGeometry";
import {
  type FloraOptions,
  type Part,
  Plant,
  UP,
  across,
  bow,
  frameAt,
  nodesAlong,
  petalPose,
  smaller,
  standing,
  toward,
  vary,
  vector,
} from "./plant";

// Cut branches. All of them are grown the same way (branchGrowth.ts); a
// species is its habit plus what sits at the nodes: blossoms on bare wood,
// maple leaves in flat sprays, berries, needles, hanging racemes.

export interface BranchFloraOptions extends FloraOptions {
  branchHex: number;
}

const color = (hex: number): THREE.Color => new THREE.Color(hex);
const ROOM = new THREE.Vector3(0, 0, 1);

interface Spot extends Pick<BranchNode, "t" | "tip"> {
  at: THREE.Vector3;
  along: THREE.Vector3;
  out: THREE.Vector3;
  /** 0 on the main shoot, more on its twigs. */
  order: number;
}

interface Wood {
  plant: Plant;
  spots: Spot[];
  bark: THREE.MeshStandardMaterial;
}

/** Grow the wood and return the places where something sits on it. */
function branchWood(o: BranchFloraOptions, habit: BranchHabit, radiusM: number, tipM = 0.0011): Wood {
  const plant = new Plant(o.seed);
  const bark = barkSurface({ color: o.branchHex, roughness: 0.85 });
  const spots: Spot[] = [];
  for (const shoot of growBranches({ ...habit, ...o, count: o.stemCount })) {
    const curve = new THREE.CatmullRomCurve3(shoot.points.map(vector), false, "centripetal");
    if (shoot.order === 0) plant.stem(curve, radiusM, bark, tipM);
    else plant.twig(curve, radiusM * (shoot.order === 1 ? 0.42 : 0.28), bark, { tipM: tipM * 0.8, rows: 18, sides: 7 });
    for (const node of shoot.nodes) {
      spots.push({ at: vector(node.at), along: vector(node.along), out: vector(node.out), t: node.t, tip: node.tip, order: shoot.order });
    }
  }
  return { plant, spots, bark };
}

/** `count` of the spots, spread over all branches. */
const pickEvenly = (spots: readonly Spot[], count: number): Set<Spot> =>
  new Set(spots.filter((_, i) => Math.floor((i * count) / spots.length) !== Math.floor(((i - 1) * count) / spots.length)));

/** Place a leaf with its upper side to the light. */
function addLeaf(plant: Plant, part: Part, at: THREE.Vector3, along: THREE.Vector3, sizeM: number, o: { evergreen?: boolean; tint?: THREE.Color; rollRad?: number } = {}): void {
  const pose = orientedPose(at, along, UP, sizeM * plant.between(0.82, 1.12));
  pose.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, plant.between(-1, 1) * (o.rollRad ?? 0.45)));
  part.add(pose, {
    bud: smaller(pose, o.evergreen ? 0.94 : 0.4),
    shedAt: o.evergreen ? undefined : 0.15 + plant.rand(),
    color: (o.tint ?? color(0xffffff)).clone().multiply(vary(plant, 0.35)),
  });
}

// ------------------------------------------------- blossoms on bare wood

interface BlossomBranch {
  habit: BranchHabit;
  radiusM: number;
  blossom: Blossom;
  /** Chance of flowers at a node, and how many sit together. */
  chance: number;
  cluster: readonly [min: number, max: number];
  /** Share of flowers still in bud. */
  buds: number;
  budHex?: number;
  /** Stalk from the wood to the flower. */
  stalkM: number;
  stalkHex: number;
  /** Flowers hang (negative) or look up. */
  lift?: number;
  /** Flowers only at the ends of the twigs. */
  tipsOnly?: boolean;
  leaf?: { shape: PetalShapeOptions; lengthM: number; hex: number; chance: number };
}

const UME_HABIT: BranchHabit = { lengthM: [0.2, 0.42], nodeM: 0.019, kink: 0.17, lift: 0.035, twigs: { chance: 0.42, lengthM: 0.2, angleDeg: 44 } };

const UME: BlossomBranch = {
  habit: UME_HABIT,
  radiusM: 0.0042,
  blossom: {
    radiusM: 0.0128,
    petal: { width: 0.98, base: 0.2, widest: 0.6, tip: 0.5, bend: { start: 0.1, end: -0.5 }, wrap: 0.8, rows: 6, cols: 6 },
    paint: (c) => fadeFrom(c.clone().multiplyScalar(0.72), c, 0.4, 1.12),
    whorls: [{ count: 5, tiltDeg: 16, length: 0.95 }],
    attach: 0.08,
    tiltJitterDeg: 14,
    stamens: { count: 26, lengthM: 0.0066, spreadDeg: [8, 62], radiusM: [0.0002, 0.001], antherM: 0.0006, filamentHex: 0xf8efe8, antherHex: 0xf0c83a, threadM: 0.00012 },
    calyx: { radiusM: 0.0026, depthM: 0.003, hex: 0x7a3434 },
  },
  chance: 0.55,
  cluster: [1, 2],
  buds: 0.42,
  stalkM: 0.0022,
  stalkHex: 0x6a3a34,
};

const BLOSSOM_BRANCHES = {
  ume: UME,
  hakubai: {
    ...UME,
    blossom: { ...UME.blossom, paint: (c) => fadeFrom(color(0xe6ecc4), c, 0.35, 1.03), calyx: { radiusM: 0.0026, depthM: 0.003, hex: 0x8a4a3a } },
  },
  // Cherry: loose bunches on long stalks, notched petals, bronze young leaves.
  sakura: {
    habit: { lengthM: [0.22, 0.42], nodeM: 0.026, kink: 0.11, lift: 0.03, twigs: { chance: 0.5, lengthM: 0.2, angleDeg: 46 } },
    radiusM: 0.0042,
    blossom: {
      radiusM: 0.0175,
      petal: { width: 0.78, base: 0.18, widest: 0.62, tip: 0.5, blunt: 0.32, teeth: { count: 1, depth: 0 }, bend: { start: 0.05, end: -0.15 }, wrap: 0.45, rows: 6, cols: 4 },
      paint: (c) => fadeFrom(c.clone().lerp(color(0xd98aa6), 0.35), c, 0.35, 1.06),
      whorls: [{ count: 5, tiltDeg: 12, length: 0.97 }],
      attach: 0.06,
      tiltJitterDeg: 14,
      stamens: { count: 18, lengthM: 0.0082, spreadDeg: [6, 48], radiusM: [0.0002, 0.0012], antherM: 0.00055, filamentHex: 0xf7dfe6, antherHex: 0xe9c25a, threadM: 0.00012 },
      calyx: { radiusM: 0.0018, depthM: 0.006, hex: 0x9a5a4e },
    },
    chance: 0.5,
    cluster: [2, 5],
    buds: 0.2,
    budHex: 0xe58aa8,
    stalkM: 0.02,
    stalkHex: 0x9aa05a,
    lift: -0.35,
    leaf: { shape: { ...LEAF_SHAPES.oval, width: 0.42 }, lengthM: 0.022, hex: 0x9a6a3e, chance: 0.1 },
  },
  // Peach: deep pink, close along straight shoots.
  momo: {
    habit: { lengthM: [0.24, 0.44], nodeM: 0.017, kink: 0.05, lift: 0.05, twigs: { chance: 0.24, lengthM: 0.22, angleDeg: 36 } },
    radiusM: 0.0038,
    blossom: {
      radiusM: 0.0185,
      petal: { width: 0.72, base: 0.2, widest: 0.58, tip: 0.55, bend: { start: 0.05, end: -0.25 }, wrap: 0.6, rows: 7, cols: 6 },
      paint: (c) => fadeFrom(c.clone().multiplyScalar(0.66), c, 0.4, 1.1),
      ruffle: 1.3,
      whorls: [
        { count: 5, tiltDeg: 12, length: 0.96 },
        { count: 5, tiltDeg: 28, length: 0.82, turn: 0.5, heightM: 0.0006 },
      ],
      attach: 0.06,
      tiltJitterDeg: 16,
      stamens: { count: 22, lengthM: 0.0085, spreadDeg: [6, 46], radiusM: [0.0002, 0.0012], antherM: 0.0006, filamentHex: 0xf6c6d6, antherHex: 0xd99a4a, threadM: 0.00013 },
      calyx: { radiusM: 0.0026, depthM: 0.004, hex: 0x7a3a3e },
    },
    chance: 0.55,
    cluster: [1, 2],
    buds: 0.35,
    stalkM: 0.0025,
    stalkHex: 0x7a4a3a,
    leaf: { shape: { ...LEAF_SHAPES.lance, width: 0.2 }, lengthM: 0.024, hex: 0x8fb552, chance: 0.12 },
  },
  // Wintersweet: nodding flowers of translucent wax, dark red inside.
  roubai: {
    habit: { lengthM: [0.22, 0.42], nodeM: 0.02, kink: 0.08, lift: 0.035, twigs: { chance: 0.4, lengthM: 0.19, angleDeg: 48 }, opposite: true },
    radiusM: 0.004,
    blossom: {
      radiusM: 0.0118,
      petal: { width: 0.44, base: 0.4, widest: 0.5, tip: 0.75, bend: { start: 0.25, end: -0.35 }, wrap: 0.8, rows: 5, cols: 3 },
      paint: (c) => fadeFrom(c.clone().multiplyScalar(0.8), c, 0.4, 1.08),
      roughness: 0.32,
      whorls: [
        { count: 7, tiltDeg: 34, length: 1.08 },
        { count: 7, tiltDeg: 48, length: 0.95, turn: 0.5, heightM: 0.0003 },
        { count: 6, tiltDeg: 60, length: 0.52, turn: 0.2, heightM: 0.0006, petal: { width: 0.6, base: 0.4, widest: 0.5, tip: 0.7, wrap: 1, bend: { start: 0.2, end: -0.3 }, rows: 3, cols: 2 }, paint: () => gradient(0x6a2028, 0x9a4a3a) },
      ],
      attach: 0.1,
      tiltJitterDeg: 14,
      stamens: { count: 6, lengthM: 0.004, spreadDeg: [8, 24], radiusM: [0.0003, 0.001], antherM: 0.0007, filamentHex: 0xe9d08a, antherHex: 0xf0dc9a, threadM: 0.0002 },
      calyx: { radiusM: 0.0022, depthM: 0.003, hex: 0x8a7a3a },
    },
    chance: 0.62,
    cluster: [1, 2],
    buds: 0.38,
    stalkM: 0.003,
    stalkHex: 0x7a6a44,
    lift: -0.5,
  },
  // Dogwood: four notched bracts around a green button, held flat to the sky.
  hanamizuki: {
    habit: { lengthM: [0.24, 0.42], nodeM: 0.036, kink: 0.09, lift: 0.05, twigs: { chance: 0.62, lengthM: 0.17, angleDeg: 50 }, opposite: true },
    radiusM: 0.004,
    blossom: {
      radiusM: 0.037,
      petal: { width: 0.82, base: 0.22, widest: 0.62, tip: 0.5, blunt: 0.42, teeth: { count: 1, depth: 0 }, bend: { start: -0.05, end: 0.4, power: 1.6 }, wrap: 0.35, waves: { count: 1.5, depth: 0.02 }, rows: 12, cols: 10 },
      // White at the heart, and a dark pinch at the notch.
      paint: (c) => (s, t, out) => {
        out.copy(c).lerp(color(0xfaf6ee), 0.85 * (1 - THREE.MathUtils.smoothstep(t, 0.12, 0.62)));
        out.lerp(color(0x9a5a4a), 0.8 * THREE.MathUtils.smoothstep(t, 0.95, 1) * Math.exp(-(s * s) / 0.06));
      },
      whorls: [
        { count: 2, tiltDeg: 12, length: 1 },
        { count: 2, tiltDeg: 17, length: 0.9, turn: 0.5, heightM: 0.0004 },
      ],
      attach: 0.06,
      tiltJitterDeg: 12,
      disc: { radiusM: 0.0042, domeM: 0.0024, florets: 26, centerHex: 0x9fb84a, rimHex: 0xc6c85a, tall: 1.6 },
      calyx: { radiusM: 0.0022, depthM: 0.003, hex: 0x8a9a5a },
    },
    chance: 1,
    cluster: [1, 1],
    buds: 0.1,
    stalkM: 0.014,
    stalkHex: 0x8a9a5a,
    lift: 0.7,
    tipsOnly: true,
    leaf: { shape: { ...LEAF_SHAPES.oval, width: 0.5 }, lengthM: 0.03, hex: 0x8fa64e, chance: 0.7 },
  },
} satisfies Record<string, BlossomBranch>;

export type BlossomBranchKind = keyof typeof BLOSSOM_BRANCHES;

export function createBlossomBranches(kind: BlossomBranchKind, o: BranchFloraOptions): THREE.Group {
  const style: BlossomBranch = BLOSSOM_BRANCHES[kind];
  const { plant, spots } = branchWood(o, style.habit, style.radiusM);
  const [petalHex] = o.paletteHex;
  const blossoms = createBlossoms(plant, style.blossom, [petalHex]);
  const buds = plant.part("buds", new THREE.SphereGeometry(1, 8, 6), solidSurface({ color: style.budHex ?? petalHex, roughness: 0.6, glow: 0.5 }));
  const caps = plant.part("bud-scales", new THREE.SphereGeometry(1, 7, 4, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), solidSurface({ color: style.blossom.calyx?.hex ?? style.stalkHex, roughness: 0.75 }));
  const leaves = style.leaf && leafPart(plant, style.leaf.shape, style.leaf.hex, 0.5);
  const stalk = greenStem(style.stalkHex);

  for (const spot of spots) {
    if (style.leaf && leaves && (spot.tip || !style.tipsOnly) && plant.rand() < style.leaf.chance) {
      for (const side of [1, -1]) {
        addLeaf(plant, leaves, spot.at, toward(spot.out.clone().multiplyScalar(side), spot.along, 0.45), style.leaf.lengthM);
      }
    }
    if (style.tipsOnly ? !spot.tip : spot.t < 0.1 || plant.rand() > style.chance) continue;
    const count = Math.round(plant.between(...style.cluster));
    for (let k = 0; k < count; k++) {
      const side = count > 1 ? spot.out.clone().applyAxisAngle(spot.along, (k / count) * Math.PI * 2 + plant.rand()) : spot.out.clone();
      const leaving = style.tipsOnly ? spot.along.clone() : side;
      const end = spot.at.clone().addScaledVector(leaving, style.stalkM * plant.between(0.8, 1.2) + 0.0015);
      const facing = leaving.clone().addScaledVector(ROOM, style.tipsOnly ? 0.45 : 0.3);
      facing.y += style.lift ?? 0.1;
      facing.normalize();
      if (style.stalkM > 0.01) {
        end.addScaledVector(facing, style.stalkM * 0.5);
        plant.twig(bow(spot.at, leaving, end), 0.0006, stalk, { rows: 5, sides: 4 });
      }
      if (plant.rand() < style.buds) {
        const size = style.blossom.radiusM * 0.24 * plant.between(0.75, 1.15);
        const center = end.clone().addScaledVector(facing, size * 0.8);
        buds.add(standing(center, facing, new THREE.Vector3(size, size * 1.15, size)), { color: vary(plant, 0.15), shedAt: 0.3 + plant.rand() });
        caps.add(standing(center, facing, size * 1.07), { color: vary(plant, 0.2) });
        continue;
      }
      blossoms.add(frameAt(end.addScaledVector(facing, 0.001), facing, plant.rand() * 6), {
        radiusM: style.blossom.radiusM * plant.between(0.86, 1.08),
        open: plant.rand() < 0.2 ? plant.between(0.45, 0.7) : plant.between(0.85, 1),
      });
    }
  }
  for (const part of blossoms.petals()) plant.shed({ part, count: 26, sizeM: style.blossom.radiusM * 0.95 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ------------------------------------------------------- leafy branches

/** Maple leaf: seven pointed lobes that share one base, a unit across. */
function mapleLeaf(hex: number, edgeHex: number): THREE.BufferGeometry {
  const lobes = [
    [0, 1],
    [38, 0.93],
    [-38, 0.93],
    [78, 0.72],
    [-78, 0.72],
    [122, 0.4],
    [-122, 0.4],
  ] as const;
  const lobe = petalGeometry(
    { width: 0.36, base: 0.62, widest: 0.36, tip: 1.5, fold: 0.35, bend: { start: -0.05, end: 0.55, power: 1.5 }, rows: 6, cols: 2 },
    gradient(hex, edgeHex),
  );
  return merged(
    lobes.map(([deg, length]): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      lobe,
      {
        position: new THREE.Vector3(0, 0, Math.abs(deg) * 0.00004),
        quaternion: new THREE.Quaternion().setFromAxisAngle(ROOM, (deg * Math.PI) / 180),
        scale: new THREE.Vector3(length * 0.8 + 0.12, length, length).multiplyScalar(0.62),
      },
    ]),
  );
}

export function createMapleBranches(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.24, 0.42], nodeM: 0.03, kink: 0.1, lift: 0.01, twigs: { chance: 0.5, lengthM: 0.2, angleDeg: 46 }, opposite: true };
  const { plant, spots } = branchWood(o, habit, 0.0036, 0.0008);
  const surface = leafSurface({ vertexColors: true, roughness: 0.58, ruffle: 0 });
  // Every leaf turns in its own time: red at the tips, still yellow inside.
  const leaves = o.paletteHex.map((hex, i) =>
    plant.part("leaves", mapleLeaf(color(hex).lerp(color(0xe0b04a), 0.25).getHex(), color(o.paletteHex[Math.max(0, i - 1)]).lerp(color(hex), 0.4).getHex()), surface),
  );
  const stalk = greenStem(0xa8523a);
  for (const spot of spots) {
    if (spot.order === 0 && spot.t < 0.3) continue;
    // Outer leaves have turned first.
    const turned = plant.between(0, 0.75) + 0.35 * (1 - spot.t);
    const part = leaves[Math.min(leaves.length - 1, Math.floor(turned * leaves.length))];
    for (const side of spot.tip ? [1, -1, 0] : [1, -1]) {
      // Pairs spread out flat, one layer over the next.
      const out = side === 0 ? spot.along.clone() : spot.out.clone().multiplyScalar(side);
      out.y *= 0.25;
      const leaving = toward(out.normalize(), spot.along, side === 0 ? 0 : 0.35);
      const end = spot.at.clone().addScaledVector(leaving, 0.02 * plant.between(0.7, 1.2));
      plant.twig(bow(spot.at, leaving, end), 0.0004, stalk, { rows: 4, sides: 4 });
      const along = leaving.clone();
      along.y -= plant.between(0.1, 0.55);
      const lengthM = 0.058 * plant.between(0.72, 1.1);
      const pose = orientedPose(end, along, UP.clone().addScaledVector(ROOM, 0.55), lengthM);
      pose.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, plant.between(-0.5, 0.5)));
      part.add(pose, { bud: smaller(pose, 0.75), shedAt: 0.1 + plant.rand(), color: vary(plant, 0.3) });
    }
  }
  for (const part of leaves) plant.shed({ part, count: 5, sizeM: 0.052 });
  return plant.finish(o.vaseBaseRadiusM);
}

/** Enkianthus: fresh green rosettes at the end of every twig, one layer above the other. */
export function createDoudanBranches(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.26, 0.42], nodeM: 0.03, kink: 0.16, lift: 0.02, twigs: { chance: 0.95, lengthM: 0.21, angleDeg: 52 } };
  const { plant, spots, bark } = branchWood(o, habit, 0.0034, 0.0008);
  const surface = leafSurface({ vertexColors: true, roughness: 0.55 });
  const leaves = o.paletteHex.map((hex) =>
    plant.part("leaves", leafGeometry({ width: 0.5, base: 0.16, widest: 0.62, tip: 0.72, stalk: 0.08, fold: 0.35, bend: { start: -0.2, end: 0.7 }, rows: 8, cols: 4 }, color(hex).lerp(color(0x9cc85a), 0.3).getHex()), surface),
  );
  for (const spot of spots) {
    if (spot.order === 0 && spot.t < 0.25) continue;
    if (!spot.tip && plant.rand() > 0.72) continue;
    const up = toward(spot.tip ? spot.along : spot.out, UP, 0.62);
    const base = spot.at.clone().addScaledVector(up, spot.tip ? 0.002 : 0.012);
    if (!spot.tip) plant.twig(bow(spot.at, spot.out, base), 0.0006, bark, { rows: 4, sides: 4 });
    const count = 5 + Math.floor(plant.rand() * 3);
    const phase = plant.rand() * 6;
    for (let k = 0; k < count; k++) {
      const out = across(up, phase + (k / count) * Math.PI * 2);
      addLeaf(plant, leaves[Math.floor(plant.rand() * leaves.length)], base, toward(out, up, plant.between(0.14, 0.4)), 0.03);
    }
  }
  for (const part of leaves) plant.shed({ part, count: 6, sizeM: 0.027 });
  return plant.finish(o.vaseBaseRadiusM);
}

/** Eucalyptus: round, waxy, blue-green leaves in crossed pairs. */
export function createEucalyptus(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.24, 0.42], nodeM: 0.023, kink: 0.05, lift: -0.012, twigs: { chance: 0.26, lengthM: 0.22, angleDeg: 40 }, opposite: true, splay: 0.3 };
  const { plant, spots } = branchWood(o, habit, 0.0027, 0.0008);
  const surface = leafSurface({ vertexColors: true, roughness: 0.72, ruffle: 0.6, glow: 0.3 });
  const leaves = o.paletteHex.map((hex) =>
    plant.part("leaves", leafGeometry({ width: 0.92, base: 0.3, widest: 0.5, tip: 0.5, stalk: 0.08, fold: 0.18, wrap: 0.3, bend: { start: -0.1, end: 0.45 }, rows: 9, cols: 8 }, hex), surface),
  );
  for (const spot of spots) {
    if (spot.t < 0.08 && spot.order === 0) continue;
    const sizeM = 0.04 * (1 - 0.5 * spot.t ** 2);
    for (const side of spot.tip ? [1] : [1, -1]) {
      const out = toward(spot.out.clone().multiplyScalar(side), spot.along, spot.tip ? 0.8 : 0.38);
      addLeaf(plant, leaves[Math.floor(plant.rand() * leaves.length)], spot.at, out, sizeM, { evergreen: true, rollRad: 0.6 });
    }
  }
  return plant.finish(o.vaseBaseRadiusM);
}

// -------------------------------------------------------------- berries

/** Heavenly bamboo: drooping panicles of red berries over feathered leaves. */
export function createNanten(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.13, 0.25], nodeM: 0.045, kink: 0.05, lift: 0.06, twigs: { chance: 0, lengthM: 0, angleDeg: 0 } };
  const { plant, spots } = branchWood(o, habit, 0.0038, 0.0024);
  const [berryHex, leafHex = 0x4e6b30] = o.paletteHex;
  const berry = new THREE.SphereGeometry(1, 12, 8);
  // The dark dot where the flower was.
  const shade = new Float32Array(berry.getAttribute("position").count * 3).map((_, i) => {
    const y = berry.getAttribute("position").getY(Math.floor(i / 3));
    return y > 0.99 ? 0.16 : 1;
  });
  berry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  const berries = plant.part("berries", berry, solidSurface({ color: 0xffffff, vertexColors: true, roughness: 0.3, envMapIntensity: 0.9, glow: 0.45 }));
  const leaves = [leafHex, 0x6f8a3a, 0x8a4a2c].map((hex) =>
    leafPart(plant, { width: 0.32, base: 0.3, widest: 0.42, tip: 1.05, fold: 0.35, bend: { start: -0.1, end: 0.6 }, rows: 9, cols: 4 }, hex, 0.42),
  );
  const red = greenStem(0x8a3a2e);
  const redBerry = color(berryHex);

  const leaflet = (at: THREE.Vector3, along: THREE.Vector3, sizeM: number, tone: number): void => {
    const part = leaves[tone > 0.82 ? 2 : tone > 0.5 ? 1 : 0];
    addLeaf(plant, part, at, along, sizeM, { evergreen: true, rollRad: 0.55 });
  };
  /** Three times divided leaf: a stalk, pairs of side stalks, leaflets on each. */
  const feather = (at: THREE.Vector3, out: THREE.Vector3, lengthM: number): void => {
    const tone = plant.rand();
    const end = at.clone().addScaledVector(out, lengthM).add(new THREE.Vector3(0, -lengthM * 0.12, 0));
    const rachis = bow(at, toward(out, UP, 0.45), end);
    plant.twig(rachis, 0.0011, red, { rows: 10 });
    for (const t of [0.42, 0.66, 0.86, 1]) {
      const from = rachis.getPointAt(t);
      const ahead = rachis.getTangentAt(t);
      const side = new THREE.Vector3().crossVectors(ahead, UP).normalize();
      for (const s of t === 1 ? [0] : [-1, 1]) {
        const along = toward(ahead, side.clone().multiplyScalar(s || 1), s === 0 ? 0 : 0.58);
        const pinnaM = lengthM * (t === 1 ? 0.3 : 0.44 - 0.2 * t);
        const pinna = bow(from, along, from.clone().addScaledVector(along, pinnaM).add(new THREE.Vector3(0, -pinnaM * 0.16, 0)));
        plant.twig(pinna, 0.0006, red, { rows: 4, sides: 4 });
        const across_ = new THREE.Vector3().crossVectors(along, UP).normalize();
        for (const u of [0.45, 0.78]) {
          for (const q of [-1, 1]) {
            leaflet(pinna.getPointAt(u), toward(along, across_.clone().multiplyScalar(q), 0.52), 0.037, tone + plant.between(-0.15, 0.15));
          }
        }
        leaflet(pinna.getPointAt(1), pinna.getTangentAt(1), 0.046, tone + plant.between(-0.15, 0.15));
      }
    }
  };
  const panicle = (at: THREE.Vector3, along: THREE.Vector3, lengthM: number): void => {
    const lean = along.clone().setY(0).addScaledVector(ROOM, 0.3).normalize();
    const end = at.clone().addScaledVector(along, lengthM * 0.45).addScaledVector(lean, lengthM * 0.62).add(new THREE.Vector3(0, -lengthM * 0.2, 0));
    const axis = bow(at, along, end);
    plant.twig(axis, 0.0018, red, { rows: 12, sides: 6 });
    for (const node of nodesAlong(axis, { count: 24, from: 0.16, to: 1, phase: plant.rand() * 6 })) {
      const reach = lengthM * 0.34 * (1 - 0.72 * node.share) * plant.between(0.75, 1.15);
      const leaving = toward(node.out, node.along, 0.35);
      const tip = node.at.clone().addScaledVector(leaving, reach).add(new THREE.Vector3(0, -reach * 0.25, 0));
      const side = bow(node.at, leaving, tip);
      plant.twig(side, 0.0007, red, { rows: 4, sides: 4 });
      const count = 2 + Math.round(reach / 0.0105);
      for (const seat of nodesAlong(side, { count, from: 0.4, to: 1, phase: plant.rand() * 6 })) {
        const size = 0.0041 * plant.between(0.88, 1.12);
        const facing = toward(seat.out, seat.along, seat.share);
        const center = seat.at.clone().addScaledVector(facing, size * 1.5);
        plant.twig(new THREE.LineCurve3(seat.at, center), 0.0004, red, { rows: 1, sides: 3 });
        const pose = standing(center, facing, new THREE.Vector3(size, size * 0.94, size));
        berries.add(pose, { bud: smaller(pose, 0.6), shedAt: 0.5 + plant.rand(), color: redBerry.clone().multiply(vary(plant, 0.35)) });
      }
    }
  };
  for (const spot of spots) {
    if (spot.tip) {
      panicle(spot.at, toward(spot.along, UP, 0.4), 0.14);
      for (let k = 0; k < 2; k++) feather(spot.at, toward(across(UP, k * 2.6 + plant.rand()), UP, 0.3), 0.13);
      continue;
    }
    if (spot.t < 0.3) continue;
    const out = spot.out.clone().setY(0.35).normalize();
    feather(spot.at, out, 0.15 * plant.between(0.85, 1.1));
  }
  plant.shed({ part: berries, count: 14, sizeM: 0.004, tints: [redBerry] });
  return plant.finish(o.vaseBaseRadiusM);
}

/** Mimosa: sprays of fluffy yellow balls among silver feathered leaves. */
export function createMimosa(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.22, 0.38], nodeM: 0.024, kink: 0.09, lift: 0, twigs: { chance: 0.7, lengthM: 0.17, angleDeg: 44 }, splay: 0.28 };
  const { plant, spots } = branchWood(o, habit, 0.003, 0.0008);
  const [ballHex, leafHex = 0x8a9a7b] = o.paletteHex;
  // Stamens stand off the ball in every direction, so its outline is ragged.
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const position = ball.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const reach = 0.82 + 0.3 * Math.abs(Math.sin(x * 37.1 + y * 53.7 + z * 71.3));
    position.setXYZ(i, x * reach, y * reach, z * reach);
  }
  ball.computeVertexNormals();
  const balls = plant.part("balls", ball, solidSurface({ color: color(ballHex).lerp(color(0xffdf4a), 0.4), roughness: 0.95, glow: 0.9 }));
  const frond = plant.part("leaves", mimosaFrond(leafHex), bladeSurface({ vertexColors: true, roughness: 0.75, ruffle: 0 }));
  const stalk = greenStem(0xa3a468);
  for (const spot of spots) {
    if (spot.t < 0.16 && spot.order === 0) continue;
    if (plant.rand() < 0.4) {
      const along = toward(spot.out, spot.along, 0.5);
      const pose = orientedPose(spot.at, along, UP, 0.062 * plant.between(0.75, 1.1));
      frond.add(pose, { bud: smaller(pose, 0.8), color: vary(plant, 0.25) });
    }
    if (spot.order === 0 && spot.t < 0.35) continue;
    // A raceme of balls, bent by its own weight.
    const leaving = toward(spot.out, spot.along, spot.tip ? 0.8 : 0.35);
    const lengthM = 0.042 * plant.between(0.7, 1.2);
    const end = spot.at.clone().addScaledVector(leaving, lengthM).add(new THREE.Vector3(0, -lengthM * 0.35, 0));
    const axis = bow(spot.at, leaving, end);
    plant.twig(axis, 0.0006, stalk, { rows: 5, sides: 4 });
    for (const node of nodesAlong(axis, { count: 12, from: 0.18, to: 1, phase: plant.rand() * 6 })) {
      const size = 0.0048 * (1 - 0.3 * node.share) * plant.between(0.85, 1.15);
      const center = node.at.clone().addScaledVector(node.out, 0.0066 * (1 - 0.4 * node.share));
      const pose = standing(center, node.out, size);
      balls.add(pose, { bud: smaller(pose, 0.55), shedAt: 0.3 + plant.rand(), color: vary(plant, 0.25) });
    }
  }
  plant.shed({ part: balls, count: 40, sizeM: 0.0032 });
  return plant.finish(o.vaseBaseRadiusM);
}

/** Leaf of a silver wattle, one unit long: a rib with pairs of combs. */
function mimosaFrond(hex: number): THREE.BufferGeometry {
  const strip = (width: number): PetalShapeOptions => ({ width, base: 0.9, widest: 0.5, tip: 0.6, rows: 2, cols: 1 });
  const leaflet = leafGeometry(strip(0.24), hex);
  const pieces: Array<[THREE.BufferGeometry, ReturnType<typeof petalPose>]> = [];
  const inPlane = (x: number, y: number, deg: number, scale: number): ReturnType<typeof petalPose> => ({
    position: new THREE.Vector3(x, y, 0.02 * Math.abs(x)),
    quaternion: new THREE.Quaternion().setFromAxisAngle(ROOM, (deg * Math.PI) / 180),
    scale: new THREE.Vector3(scale, scale, scale),
  });
  pieces.push([leafGeometry(strip(0.02), hex), inPlane(0, 0, 0, 1)]);
  for (let k = 0; k < 7; k++) {
    const y = 0.16 + k * 0.125;
    const reach = 0.42 * Math.sin(Math.PI * (0.25 + 0.62 * (k / 7)));
    for (const side of [-1, 1]) {
      const angle = 52;
      const [dx, dy] = [Math.sin((angle * Math.PI) / 180) * side, Math.cos((angle * Math.PI) / 180)];
      for (let j = 1; j <= 9; j++) {
        const at = (reach * j) / 9;
        for (const q of [-1, 1]) pieces.push([leaflet, inPlane(dx * at, y + dy * at, -side * angle + q * 62, 0.07)]);
      }
    }
  }
  return merged(pieces);
}

/** Beautyberry: tight bunches of violet beads in the leaf axils along arching twigs. */
export function createMurasakishikibu(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.26, 0.42], nodeM: 0.027, kink: 0.04, lift: -0.035, twigs: { chance: 0.32, lengthM: 0.24, angleDeg: 40 }, opposite: true, splay: 0.35 };
  const { plant, spots } = branchWood(o, habit, 0.0027, 0.0008);
  const [berryHex, leafHex = 0x6f8a44] = o.paletteHex;
  const berries = plant.part("berries", new THREE.SphereGeometry(1, 6, 4), solidSurface({ color: berryHex, roughness: 0.3, envMapIntensity: 0.9, glow: 0.5 }));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.oval, width: 0.42, waves: { count: 5, depth: 0.014 } }, leafHex);
  const stalk = greenStem(0x8a7a5a);
  for (const spot of spots) {
    if (spot.t < 0.12 && spot.order === 0) continue;
    for (const side of [1, -1]) {
      const out = spot.out.clone().multiplyScalar(side);
      addLeaf(plant, leaves, spot.at, toward(out, spot.along, 0.4), 0.052 * (1 - 0.35 * spot.t));
      if (spot.t > 0.9) continue;
      const middle = spot.at.clone().addScaledVector(toward(out, UP, 0.3), 0.008);
      const count = 11 + Math.floor(plant.rand() * 5);
      for (let k = 0; k < count; k++) {
        const y = 1 - ((k + 0.5) / count) * 1.7;
        const ring = Math.sqrt(1 - y * y);
        const direction = new THREE.Vector3(Math.cos(k * 2.4) * ring, y, Math.sin(k * 2.4) * ring);
        const size = 0.0024 * plant.between(0.85, 1.12);
        const center = middle.clone().addScaledVector(direction, 0.0058 * plant.between(0.8, 1.05));
        if (k % 3 === 0) plant.twig(new THREE.LineCurve3(spot.at, center), 0.0003, stalk, { rows: 1, sides: 3 });
        const pose = standing(center, direction, size);
        berries.add(pose, { bud: smaller(pose, 0.55), shedAt: 0.5 + plant.rand(), color: vary(plant, 0.3) });
      }
    }
  }
  plant.shed({ part: berries, count: 18, sizeM: 0.002 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ----------------------------------------------------- large single blooms

const CAMELLIA_LEAF: PetalShapeOptions = { ...LEAF_SHAPES.oval, width: 0.48, wrap: -0.25, bend: { start: -0.15, end: 0.7 } };

interface BloomBranch {
  habit: BranchHabit;
  radiusM: number;
  blossom: Blossom;
  leaf?: { lengthM: number; roughness: number; shape: PetalShapeOptions };
  /** Flowers per branch at most; the rest of the tips carry buds. */
  blooms: number;
  /** The whole flower drops at once, as camellias do. */
  dropsWhole?: boolean;
  bud: { sizeM: number; stretch: number; hex: number; furry?: boolean };
  /** Look of the flower: along the twig, or turned to the room. */
  upright?: number;
}

const CAMELLIA_HABIT: BranchHabit = { lengthM: [0.17, 0.34], nodeM: 0.021, kink: 0.09, lift: 0.045, twigs: { chance: 0.42, lengthM: 0.13, angleDeg: 46 } };

const BLOOM_BRANCHES = {
  // Camellia: a deep red cup around a column of fused stamens.
  camellia: {
    habit: CAMELLIA_HABIT,
    radiusM: 0.0038,
    blossom: {
      radiusM: 0.037,
      petal: { width: 0.94, base: 0.35, widest: 0.6, tip: 0.5, blunt: 0.3, teeth: { count: 1, depth: 0 }, wrap: 1.3, bend: { start: 0.42, end: -0.5 }, roll: 0.5, rows: 13, cols: 11 },
      paint: (c) => fadeFrom(c.clone().multiplyScalar(0.7), c, 0.35, 1.1),
      ruffle: 0.7,
      roughness: 0.42,
      whorls: [
        { count: 3, tiltDeg: 40, length: 1.1 },
        { count: 4, tiltDeg: 48, length: 1.02, turn: 0.5, heightM: 0.001 },
      ],
      attach: 0.1,
      tiltJitterDeg: 9,
      stamens: { count: 80, lengthM: 0.02, spreadDeg: [3, 15], radiusM: [0.0015, 0.0045], antherM: 0.0014, filamentHex: 0xf6eecb, antherHex: 0xf0bd2a, threadM: 0.0004 },
      calyx: { radiusM: 0.006, depthM: 0.007, hex: 0x8a9a4a },
    },
    leaf: { lengthM: 0.066, roughness: 0.24, shape: CAMELLIA_LEAF },
    blooms: 2,
    dropsWhole: true,
    bud: { sizeM: 0.0075, stretch: 1.4, hex: 0xb8323a },
    upright: 0.15,
  },
  // Sasanqua: opens flat, with loose stamens and crinkled petals.
  sazanka: {
    habit: { ...CAMELLIA_HABIT, nodeM: 0.017, twigs: { chance: 0.5, lengthM: 0.13, angleDeg: 48 } },
    radiusM: 0.0034,
    blossom: {
      radiusM: 0.034,
      petal: { width: 0.82, base: 0.22, widest: 0.62, tip: 0.5, blunt: 0.3, teeth: { count: 1, depth: 0 }, wrap: 0.5, bend: { start: 0.1, end: -0.1 }, waves: { count: 2, depth: 0.04 }, rows: 12, cols: 10 },
      paint: (c) => fadeFrom(c.clone().lerp(color(0xffffff), 0.55), c, 0.5, 1.06),
      ruffle: 1.5,
      whorls: [
        { count: 5, tiltDeg: 10, length: 0.98 },
        { count: 4, tiltDeg: 24, length: 0.86, turn: 0.5, heightM: 0.0008 },
      ],
      attach: 0.08,
      tiltJitterDeg: 16,
      stamens: { count: 90, lengthM: 0.0125, spreadDeg: [4, 58], radiusM: [0.0006, 0.004], antherM: 0.0011, filamentHex: 0xf4e6b0, antherHex: 0xedb62a, threadM: 0.00022 },
      calyx: { radiusM: 0.0045, depthM: 0.005, hex: 0x8a9a4a },
    },
    leaf: { lengthM: 0.046, roughness: 0.26, shape: CAMELLIA_LEAF },
    blooms: 3,
    bud: { sizeM: 0.0058, stretch: 1.35, hex: 0xe58aa8 },
    upright: 0.12,
  },
  // Yulan magnolia: thick ivory goblets standing on bare twigs.
  magnolia: {
    habit: { lengthM: [0.22, 0.4], nodeM: 0.036, kink: 0.13, lift: 0.09, twigs: { chance: 0.6, lengthM: 0.15, angleDeg: 46 } },
    radiusM: 0.0044,
    blossom: {
      radiusM: 0.04,
      petal: { width: 0.56, base: 0.42, widest: 0.62, tip: 0.6, wrap: { base: 1.5, tip: 0.9 }, bend: { start: 0.72, end: -0.95 }, rows: 15, cols: 10 },
      paint: (c) => fadeFrom(c.clone().lerp(color(0xd9b0bc), 0.4), c, 0.32, 1.02),
      ruffle: 0.9,
      roughness: 0.42,
      whorls: [
        { count: 3, tiltDeg: 62, length: 1.9 },
        { count: 3, tiltDeg: 70, length: 1.86, turn: 0.5, heightM: 0.0008 },
        { count: 3, tiltDeg: 82, length: 1.75, turn: 0.2, heightM: 0.0016 },
      ],
      attach: 0.09,
      tiltJitterDeg: 14,
      stamens: { count: 40, lengthM: 0.012, spreadDeg: [2, 24], radiusM: [0.0006, 0.004], antherM: 0.0016, filamentHex: 0xd9c98a, antherHex: 0xc9a08a, threadM: 0.0005 },
      calyx: { radiusM: 0.0052, depthM: 0.007, hex: 0x7a7a5a },
    },
    blooms: 2,
    bud: { sizeM: 0.0075, stretch: 2, hex: 0x9a9c7e, furry: true },
    upright: 0.75,
  },
} satisfies Record<string, BloomBranch>;

export function createBloomBranches(kind: keyof typeof BLOOM_BRANCHES, o: BranchFloraOptions): THREE.Group {
  const style: BloomBranch = BLOOM_BRANCHES[kind];
  const { plant, spots } = branchWood(o, style.habit, style.radiusM, 0.0014);
  const blossoms = createBlossoms(plant, style.blossom, [o.paletteHex[0]]);
  const leaves = style.leaf && leafPart(plant, style.leaf.shape, color(o.paletteHex[2] ?? 0x2d5a2b).lerp(color(0x4f8a3a), 0.45).getHex(), style.leaf.roughness, 0.55);
  const buds = plant.part("buds", new THREE.SphereGeometry(1, 12, 10), solidSurface({ color: style.bud.hex, roughness: style.bud.furry ? 0.95 : 0.55 }));
  const scales = plant.part("bud-scales", new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.6), solidSurface({ color: style.bud.furry ? 0x6a6048 : 0x8a9a52, roughness: 0.8 }));
  const blooming = pickEvenly(spots.filter((spot) => spot.tip), style.blooms * o.stemCount);
  for (const spot of spots) {
    if (leaves && style.leaf && !(spot.order === 0 && spot.t < 0.2)) {
      addLeaf(plant, leaves, spot.at, toward(spot.out, spot.along, 0.42), style.leaf.lengthM, { evergreen: true });
      if (spot.tip) {
        for (let k = 0; k < 3; k++) addLeaf(plant, leaves, spot.at, toward(across(spot.along, k * 2.1 + 0.6), spot.along, 0.36), style.leaf.lengthM * 0.92, { evergreen: true });
      }
    }
    if (!spot.tip) continue;
    const facing = toward(toward(spot.along, ROOM, 0.42), UP, style.upright ?? 0);
    if (blooming.has(spot)) {
      const at = spot.at.clone().addScaledVector(facing, 0.007);
      blossoms.add(frameAt(at, facing, plant.rand() * 6), {
        radiusM: style.blossom.radiusM * plant.between(0.86, 1.06),
        open: plant.rand() < 0.25 ? plant.between(0.5, 0.75) : plant.between(0.88, 1),
        shedAt: style.dropsWhole ? plant.rand() : undefined,
      });
      continue;
    }
    const along = toward(spot.along, UP, 0.3);
    const size = style.bud.sizeM * plant.between(0.7, 1.1);
    const center = spot.at.clone().addScaledVector(along, size * style.bud.stretch * 0.8);
    const scale = new THREE.Vector3(size, size * style.bud.stretch, size);
    buds.add(standing(center, along, scale), { color: vary(plant, 0.2) });
    scales.add(standing(center, along, scale.clone().multiplyScalar(1.05)), { color: vary(plant, 0.2) });
  }
  for (const part of blossoms.petals()) plant.shed({ part, count: style.dropsWhole ? 10 : 14, sizeM: style.blossom.radiusM * 0.95 });
  return plant.finish(o.vaseBaseRadiusM);
}

const creamy = (c: THREE.Color): Paint => fadeFrom(color(0xf0e4b0), c, 0.4, 1.02);

const GARDENIA: DoubleFlower = {
  zones: [
    { petal: { width: 0.72, base: 0.3, widest: 0.6, tip: 0.55, blunt: 0.15, wrap: 0.7, bend: { start: 0, end: 0.35 }, rows: 11, cols: 9 }, count: 8, tiltDeg: [2, 14], length: [1, 0.96], radius: [0.07, 0.07], jitterDeg: 12, ruffle: 0.9, paint: creamy },
    { petal: { width: 0.78, base: 0.35, widest: 0.6, tip: 0.55, blunt: 0.2, wrap: 1.1, bend: { start: 0.35, end: -0.35 }, rows: 10, cols: 8 }, count: 8, tiltDeg: [26, 46], length: [0.88, 0.74], radius: [0.08, 0.06], height: [0.02, 0.04], jitterDeg: 10, ruffle: 0.8, paint: creamy },
    { petal: { width: 0.9, base: 0.45, widest: 0.6, tip: 0.55, blunt: 0.25, wrap: 2.2, bend: { start: 0.4, end: -0.6 }, rows: 9, cols: 8 }, count: 8, tiltDeg: [60, 86], length: [0.64, 0.48], radius: [0.09, 0.02], height: [0.04, 0.06], jitterDeg: 7, ruffle: 0.5, paint: creamy },
  ],
};

/** Gardenia: creamy double flowers over crowded glossy leaves. */
export function createGardenias(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { ...CAMELLIA_HABIT, lengthM: [0.14, 0.29], nodeM: 0.022, opposite: true };
  const { plant, spots } = branchWood(o, habit, 0.0034, 0.0016);
  const petals = zoneParts(plant, GARDENIA, color(o.paletteHex[0]));
  const leaves = leafPart(plant, { ...CAMELLIA_LEAF, width: 0.42 }, color(o.paletteHex[2] ?? 0x254a24).lerp(color(0x4f8a3a), 0.45).getHex(), 0.24, 0.55);
  const furled = gridToGeometry(
    corollaShape({ profile: [[0.05, 0], [0.12, 0.25], [0.2, 0.6], [0.15, 0.85], [0.01, 1.05]], ribs: { count: 6, depth: 0.16 }, twist: 2.6, rows: 14, cols: 24 }),
    stops([0, color(0x8aa45a)], [0.35, color(0xc9d49a)], [0.8, color(0xf4f0dc)]),
  );
  const buds = plant.part("buds", furled, petalMaterial(0, 0.45));
  const blooming = pickEvenly(spots.filter((spot) => spot.tip), 2 * o.stemCount);
  for (const spot of spots) {
    if (spot.order > 0 || spot.t > 0.25) {
      for (const side of [1, -1]) addLeaf(plant, leaves, spot.at, toward(spot.out.clone().multiplyScalar(side), spot.along, 0.4), 0.064, { evergreen: true });
    }
    if (!spot.tip) continue;
    const facing = toward(toward(spot.along, ROOM, 0.45), UP, 0.25);
    if (blooming.has(spot)) {
      const frame = frameAt(spot.at.clone().addScaledVector(facing, 0.008), facing, plant.rand() * 6);
      addDoubleFlower(plant, frame, GARDENIA, petals, 0.036 * plant.between(0.88, 1.08));
    } else {
      buds.add(standing(spot.at, toward(spot.along, UP, 0.3), 0.034 * plant.between(0.8, 1.1)), { color: vary(plant, 0.1) });
    }
  }
  plant.shed({ part: petals[0], count: 14, sizeM: 0.033 });
  return plant.finish(o.vaseBaseRadiusM);
}

/** Fragrant olive: tufts of tiny orange flowers in the axils of leathery leaves. */
export function createKinmokusei(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.17, 0.32], nodeM: 0.021, kink: 0.07, lift: 0.045, twigs: { chance: 0.24, lengthM: 0.15, angleDeg: 46 }, opposite: true };
  const { plant, spots } = branchWood(o, habit, 0.0034, 0.0012);
  const [flowerHex, leafHex = 0x2a4a26] = o.paletteHex;
  const lobe = petalGeometry({ width: 0.72, base: 0.5, widest: 0.55, tip: 0.55, wrap: 1, bend: { start: 0.1, end: -0.3 }, rows: 2, cols: 2 }, gradient(flowerHex, color(flowerHex).lerp(color(0xffc04a), 0.45).getHex()));
  const flower = merged(
    Array.from({ length: 4 }, (_, k): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      lobe,
      petalPose({ azimuthRad: (k * Math.PI) / 2, tiltDeg: 30, lengthM: 1, radiusM: 0.06 }),
    ]),
  );
  const flowers = plant.part("flowers", flower, petalMaterial(0, 0.55));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.oval, width: 0.36, wrap: -0.2 }, color(leafHex).lerp(color(0x5a8a3c), 0.5).getHex(), 0.32, 0.6);
  const stalk = greenStem(0xc9a24a);
  for (const spot of spots) {
    if (spot.order === 0 && spot.t < 0.15) continue;
    for (const side of [1, -1]) {
      const out = spot.out.clone().multiplyScalar(side);
      addLeaf(plant, leaves, spot.at, toward(out, spot.along, 0.42), 0.07, { evergreen: true });
      if (spot.tip) continue;
      const count = 8 + Math.floor(plant.rand() * 5);
      for (let k = 0; k < count; k++) {
        const leaving = toward(toward(out, spot.along, plant.between(0.1, 0.6)), across(spot.along, plant.rand() * 6), 0.42);
        const end = spot.at.clone().addScaledVector(leaving, 0.009 * plant.between(0.6, 1.25));
        plant.twig(new THREE.LineCurve3(spot.at, end), 0.00028, stalk, { rows: 1, sides: 3 });
        const pose = { ...frameAt(end, leaving, plant.rand() * 6), scale: new THREE.Vector3().setScalar(0.0044 * plant.between(0.8, 1.15)) };
        flowers.add(pose, { bud: smaller(pose, 0.4), shedAt: plant.rand(), color: vary(plant, 0.22) });
      }
    }
  }
  plant.shed({ part: flowers, count: 70, sizeM: 0.0033 });
  return plant.finish(o.vaseBaseRadiusM);
}

// -------------------------------------------------- wisteria and pine

/** A pea flower one unit across: a raised banner, two wings, the keel between them. */
function peaFlower(bannerHex: number, wingHex: number): THREE.BufferGeometry {
  const petal = (width: number, base: number, wrap: number, end: number, from: number, to: number): THREE.BufferGeometry =>
    petalGeometry({ width, base, widest: 0.55, tip: 0.5, blunt: 0.2, wrap, bend: { start: 0, end }, rows: 5, cols: 4 }, gradient(from, to));
  const pale = color(bannerHex).lerp(color(0xffffff), 0.45).getHex();
  // +Y is where the flower looks, +Z is up.
  const place = (deg: number, side: number, lengthM: number): ReturnType<typeof petalPose> =>
    orientedPose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side, Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)),
      new THREE.Vector3(0, 1, 0.2),
      lengthM,
    );
  return merged([
    [petal(1, 0.35, 0.5, 0.9, pale, bannerHex), place(62, 0, 0.62)],
    [petal(0.6, 0.4, 0.9, -0.4, bannerHex, wingHex), place(-14, 0.2, 0.52)],
    [petal(0.6, 0.4, 0.9, -0.4, bannerHex, wingHex), place(-14, -0.2, 0.52)],
    [petal(0.4, 0.5, 2.2, -0.6, pale, wingHex), place(-26, 0, 0.46)],
  ]);
}

export function createWisteria(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.18, 0.34], nodeM: 0.034, kink: 0.17, lift: 0.02, twigs: { chance: 0.62, lengthM: 0.12, angleDeg: 55 }, splay: 0.7 };
  const { plant, spots } = branchWood(o, habit, 0.0042, 0.0016);
  const [flowerHex, tipHex = flowerHex, leafHex = 0x7fa05a] = o.paletteHex;
  const flowers = plant.part("flowers", peaFlower(flowerHex, tipHex), petalMaterial(0, 0.6));
  const buds = plant.part("buds", new THREE.SphereGeometry(1, 7, 5), solidSurface({ color: tipHex, roughness: 0.6, glow: 0.6 }));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.lance, width: 0.34, stalk: 0.04 }, color(leafHex).lerp(color(0xa8c05a), 0.3).getHex());
  const stalk = greenStem(0x9aa86a);
  const upper = spots.filter((spot) => spot.tip || (spot.t > 0.35 && spot.at.y > o.vaseRimYM + 0.09));
  const hanging = pickEvenly(upper, 3 * o.stemCount);
  for (const spot of spots) {
    if (spot.order === 0 && spot.t < 0.35) continue;
    if (hanging.has(spot)) {
      // Hanging raceme: open at the top, tight buds at the end.
      const lengthM = 0.165 * plant.between(0.75, 1.15);
      const out = spot.out.clone().setY(0).addScaledVector(ROOM, 0.35).normalize();
      const start = spot.at.clone().addScaledVector(out, 0.012);
      const end = start.clone().addScaledVector(out, lengthM * 0.14).add(new THREE.Vector3(0, -lengthM, 0));
      const axis = bow(spot.at, toward(out, UP, 0.2), end);
      plant.twig(axis, 0.0011, stalk, { rows: 14, sides: 5 });
      for (const node of nodesAlong(axis, { count: 62, from: 0.1, to: 1, phase: plant.rand() * 6 })) {
        const reach = 0.0175 * (1 - 0.72 * node.share ** 1.3);
        const leaving = toward(node.out, node.along, 0.12);
        const seat = node.at.clone().addScaledVector(leaving, reach);
        plant.twig(bow(node.at, leaving, seat), 0.00038, stalk, { rows: 2, sides: 3 });
        if (node.share > 0.74) {
          const size = 0.0026 * (1.35 - node.share);
          buds.add(standing(seat, leaving, new THREE.Vector3(size, size * 1.9, size)), { color: vary(plant, 0.25) });
          continue;
        }
        const pose = orientedPose(seat, toward(leaving, UP, 0.12), UP, 0.0165 * (1 - 0.45 * node.share) * plant.between(0.88, 1.1));
        flowers.add(pose, { bud: smaller(pose, 0.35), shedAt: plant.rand() * 1.1, color: vary(plant, 0.22) });
      }
    }
    if (plant.rand() > 0.42) continue;
    // Feathered leaf: pairs of leaflets and one at the end.
    const out = toward(spot.out, UP, 0.3);
    const lengthM = 0.1 * plant.between(0.7, 1.1);
    const rachis = bow(spot.at, out, spot.at.clone().addScaledVector(out, lengthM).add(new THREE.Vector3(0, -lengthM * 0.3, 0)));
    plant.twig(rachis, 0.0006, stalk, { rows: 6, sides: 4 });
    for (let k = 0; k <= 5; k++) {
      const t = 0.3 + 0.14 * k;
      const at = rachis.getPointAt(Math.min(1, t));
      const ahead = rachis.getTangentAt(Math.min(1, t));
      const side = new THREE.Vector3().crossVectors(ahead, UP).normalize();
      for (const s of k === 5 ? [0] : [-1, 1]) addLeaf(plant, leaves, at, s === 0 ? ahead : toward(ahead, side.clone().multiplyScalar(s), 0.62), 0.034);
    }
  }
  plant.shed({ part: flowers, count: 40, sizeM: 0.013 });
  return plant.finish(o.vaseBaseRadiusM);
}

export function createPineBranches(o: BranchFloraOptions): THREE.Group {
  const habit: BranchHabit = { lengthM: [0.16, 0.34], nodeM: 0.015, kink: 0.1, lift: 0.03, twigs: { chance: 0.3, lengthM: 0.14, angleDeg: 62 } };
  const { plant, spots } = branchWood(o, habit, 0.0056, 0.0026);
  const [needleHex] = o.paletteHex;
  const needle = leafGeometry({ width: 0.021, base: 0.9, widest: 0.5, tip: 0.5, wrap: 2, bend: { start: -0.05, end: 0.25 }, rows: 5, cols: 2 }, color(needleHex).lerp(color(0x5a7a4a), 0.3).getHex());
  const needles = plant.part("needles", needle, bladeSurface({ vertexColors: true, roughness: 0.45, ruffle: 0 }));
  const sheaths = plant.part("sheaths", new THREE.CylinderGeometry(0.6, 1, 1, 5), solidSurface({ color: 0x8a6a44, roughness: 0.9 }));
  const candles = plant.part("candles", new THREE.CapsuleGeometry(1, 5, 3, 7), solidSurface({ color: 0xc9b28a, roughness: 0.8 }));
  for (const spot of spots) {
    // Needles stay on for two or three years: the older wood is bare.
    if (spot.t < (spot.order === 0 ? 0.42 : 0.3)) continue;
    const count = spot.tip ? 15 : 7;
    for (let k = 0; k < count; k++) {
      const out = across(spot.along, (k / count) * Math.PI * 2 + plant.rand());
      const along = toward(spot.along, out, spot.tip ? plant.between(0.12, 0.5) : plant.between(0.4, 0.58));
      along.y += 0.12;
      along.normalize();
      const at = spot.at.clone().addScaledVector(spot.along, plant.between(-0.006, 0.006)).addScaledVector(out, 0.0016);
      sheaths.add(standing(at.clone().addScaledVector(along, 0.002), along, new THREE.Vector3(0.0006, 0.0055, 0.0006)));
      const lengthM = 0.078 * plant.between(0.8, 1.12);
      const tint = vary(plant, 0.35);
      // Two needles share every sheath.
      for (const side of [-1, 1]) {
        const lean = along.clone().addScaledVector(across(along, k), side * 0.05).normalize();
        needles.add(orientedPose(at.clone().addScaledVector(along, 0.004), lean, out.clone().multiplyScalar(side), lengthM), { color: tint });
      }
    }
    if (!spot.tip) continue;
    for (let k = 0; k < 3; k++) {
      const along = toward(toward(spot.along, UP, 0.4), across(spot.along, k * 2.1), k === 0 ? 0 : 0.24);
      const size = 0.0018 * (k === 0 ? 1.15 : 0.85);
      candles.add(standing(spot.at.clone().addScaledVector(along, 0.007), along, size), { color: vary(plant, 0.15) });
    }
  }
  return plant.finish(o.vaseBaseRadiusM);
}
