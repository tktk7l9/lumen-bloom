import * as THREE from "three";
import { type BouquetOptions, type LeafLayout, layoutBouquet } from "../../../engine/geometry/flowerLayout";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { type Blossom, createBlossoms } from "./blossom";
import { LEAF_SHAPES, fadeFrom, greenStem, leafPart } from "./parts";
import { type FloraOptions, Plant, addLeaves, frameAt, stemCurve, vector } from "./plant";

// Open, single flowers: petals in one or a few whorls around a center you
// can see. They differ in the petal, the whorls and the center.

interface RayFlower extends Blossom {
  layout: Partial<BouquetOptions>;
  stemRadiusM: number;
  stemHex?: number;
  leaf?: { shape: PetalShapeOptions; lengthM: number; liftDeg: number; hex?: number; roughness?: number };
  /** Leaves right under the flower, like an anemone's ruff. */
  ruff?: { count: number; lengthM: number; belowM: number };
}

const RUFF_LEAF: PetalShapeOptions = { width: 0.16, base: 0.5, widest: 0.5, tip: 1.2, bend: { start: -0.2, end: 0.7 }, rows: 8, cols: 3 };

const pale = (hex: number) => new THREE.Color(hex);

const FLOWERS = {
  cosmos: {
    radiusM: 0.036,
    layout: { leaves: [2, 4], freeLengthScale: 1.2 },
    petal: { width: 0.66, base: 0.16, widest: 0.74, tip: 0.5, blunt: 0.55, teeth: { count: 3, depth: 0.07 }, bend: { start: 0.05, end: 0.28, power: 2 }, wrap: -0.35, rows: 12, cols: 12 },
    paint: (c) => fadeFrom(c.clone().multiplyScalar(0.72), c, 0.4, 1.12),
    whorls: [{ count: 8, tiltDeg: 9, length: 0.9 }],
    attach: 0.1,
    tiltJitterDeg: 9,
    disc: { radiusM: 0.0052, domeM: 0.0016, florets: 70, centerHex: 0xc98a16, rimHex: 0xf0c02e, tall: 2.2 },
    stemRadiusM: 0.0011,
    leaf: { shape: { width: 0.035, base: 0.8, widest: 0.4, tip: 0.9, bend: { start: -0.2, end: 0.9 }, rows: 8, cols: 2 }, lengthM: 0.05, liftDeg: 42 },
  },
  anemone: {
    radiusM: 0.038,
    layout: { leaves: [0, 0] },
    petal: { width: 0.78, base: 0.22, widest: 0.62, tip: 0.55, bend: { start: 0.1, end: -0.35 }, wrap: 0.75, rows: 12, cols: 10 },
    paint: (c) => fadeFrom(pale(0xf3ece4).lerp(c, 0.1), c, 0.34),
    whorls: [
      { count: 6, tiltDeg: 14, length: 0.96 },
      { count: 6, tiltDeg: 27, length: 0.86, turn: 0.5, heightM: 0.001 },
    ],
    attach: 0.1,
    tiltJitterDeg: 10,
    disc: { radiusM: 0.0062, domeM: 0.0052, florets: 90, centerHex: 0x17131d, rimHex: 0x231c2e, tall: 1.2 },
    stamens: { count: 70, lengthM: 0.0085, spreadDeg: [30, 66], radiusM: [0.004, 0.0062], heightM: 0.0005, antherM: 0.0011, filamentHex: 0x2a2036, antherHex: 0x1d1826 },
    stemRadiusM: 0.0022,
    ruff: { count: 9, lengthM: 0.026, belowM: 0.022 },
  },
  gerbera: {
    radiusM: 0.049,
    layout: { leaves: [0, 0], elevationDeg: [4, 30] },
    petal: { width: 0.2, base: 0.35, widest: 0.7, tip: 0.5, blunt: 0.35, teeth: { count: 3, depth: 0.025 }, bend: { start: -0.1, end: 0.42, power: 1.6 }, wrap: -0.7, rows: 10, cols: 5 },
    paint: (c) => fadeFrom(c.clone().lerp(pale(0xffe9a8), 0.35), c, 0.45),
    whorls: [
      { count: 30, tiltDeg: 5, length: 0.8 },
      { count: 28, tiltDeg: 14, length: 0.72, turn: 0.5, heightM: 0.0015 },
      { count: 26, tiltDeg: 30, length: 0.3, turn: 0.2, width: 1.4, heightM: 0.003 },
    ],
    attach: 0.21,
    budCenter: 0.65,
    tiltJitterDeg: 8,
    disc: { radiusM: 0.0098, domeM: 0.0022, florets: 170, centerHex: 0x3c2a14, rimHex: 0xc9a04a, tall: 2.6 },
    stemRadiusM: 0.0026,
    stemHex: 0x86a45a,
  },
  margaret: {
    radiusM: 0.027,
    layout: { leaves: [2, 4], freeLengthScale: 1.05 },
    petal: { width: 0.34, base: 0.4, widest: 0.62, tip: 0.5, blunt: 0.2, bend: { start: -0.05, end: 0.4, power: 1.7 }, wrap: -0.6, rows: 9, cols: 6 },
    paint: (c) => fadeFrom(c.clone().multiply(pale(0xe9ecd2)), c, 0.3),
    whorls: [
      { count: 13, tiltDeg: 4, length: 0.78 },
      { count: 9, tiltDeg: 11, length: 0.74, turn: 0.5, heightM: 0.0008 },
    ],
    attach: 0.23,
    budCenter: 0.65,
    tiltJitterDeg: 9,
    disc: { radiusM: 0.0068, domeM: 0.003, florets: 120, centerHex: 0xd99a14, rimHex: 0xf2c62e, tall: 1.6 },
    stemRadiusM: 0.0013,
    leaf: { shape: { ...LEAF_SHAPES.lance, waves: { count: 4, depth: 0.03 } }, lengthM: 0.045, liftDeg: 36 },
  },
  // Four broad crinkled petals in two crossed pairs around a pale green
  // ovary, on hairy bare stems.
  poppy: {
    radiusM: 0.036,
    layout: { leaves: [0, 0], freeLengthScale: 1.15, elevationDeg: [8, 40] },
    petal: { width: 1.3, base: 0.16, widest: 0.66, tip: 0.5, blunt: 0.45, bend: { start: 0.05, end: -0.45 }, wrap: 1.1, waves: { count: 2.6, depth: 0.05 }, rows: 14, cols: 16 },
    paint: (c) => fadeFrom(c.clone().lerp(pale(0xf4e88a), 0.55), c, 0.4),
    ruffle: 1.7,
    whorls: [
      { count: 2, tiltDeg: 20, length: 1 },
      { count: 2, tiltDeg: 34, length: 0.94, turn: 0.5, heightM: 0.001 },
    ],
    attach: 0.05,
    tiltJitterDeg: 10,
    disc: { radiusM: 0.0038, domeM: 0.0055, florets: 40, centerHex: 0xb7c46a, rimHex: 0x9cb35c, tall: 1 },
    stamens: { count: 90, lengthM: 0.0105, spreadDeg: [12, 52], radiusM: [0.0034, 0.005], antherM: 0.0011, filamentHex: 0xf0e08a, antherHex: 0xf0b92a },
    stemRadiusM: 0.0012,
    stemHex: 0x8ba566,
  },
  // Balloon flower: five lobes fused into a wide bell with drawn-out points.
  kikyou: {
    radiusM: 0.034,
    layout: { leaves: [3, 4] },
    petal: { width: 0.98, base: 0.42, widest: 0.46, tip: 0.95, bend: { start: -0.35, end: 0.85 }, wrap: 0.5, rows: 13, cols: 10 },
    paint: (c) => fadeFrom(c.clone().lerp(pale(0xe8e4f4), 0.4), c, 0.35),
    whorls: [{ count: 5, tiltDeg: 24, length: 1 }],
    attach: 0.06,
    tiltJitterDeg: 3,
    stamens: { count: 5, lengthM: 0.009, spreadDeg: [8, 34], radiusM: [0.001, 0.0016], antherM: 0.0022, filamentHex: 0xf1edf6, antherHex: 0xd8cfe2 },
    stemRadiusM: 0.0015,
    leaf: { shape: LEAF_SHAPES.oval, lengthM: 0.045, liftDeg: 34, hex: 0x6a9058 },
  },
  // Hellebore: five broad overlapping sepals in a shallow cup around a boss
  // of pale stamens, the whole flower hanging its head a little.
  hellebore: {
    radiusM: 0.032,
    layout: { leaves: [2, 3], elevationDeg: [-26, 4] },
    petal: { width: 0.98, base: 0.3, widest: 0.52, tip: 0.62, bend: { start: 0, end: -0.4 }, wrap: 0.8, rows: 12, cols: 10 },
    paint: (c) => fadeFrom(c.clone().lerp(pale(0xb9cf7a), 0.6), c, 0.42),
    whorls: [{ count: 5, tiltDeg: 22, length: 0.98 }],
    attach: 0.05,
    tiltJitterDeg: 8,
    stamens: { count: 80, lengthM: 0.0098, spreadDeg: [6, 58], radiusM: [0.001, 0.0045], antherM: 0.0012, filamentHex: 0xe9ecc6, antherHex: 0xf0e7a8 },
    stemRadiusM: 0.0019,
    stemHex: 0x8c9a5e,
    leaf: { shape: { ...LEAF_SHAPES.lance, width: 0.3, waves: { count: 5, depth: 0.02 } }, lengthM: 0.055, liftDeg: 28, hex: 0x567f46 },
  },
  clematis: {
    radiusM: 0.05,
    layout: { leaves: [2, 3], elevationDeg: [0, 30] },
    petal: { width: 0.54, base: 0.3, widest: 0.46, tip: 0.82, bend: { start: -0.1, end: 0.38, power: 1.4 }, wrap: -0.3, fold: 0.22, waves: { count: 3.2, depth: 0.028 }, rows: 14, cols: 10 },
    paint: (c) => (s, t, out) => {
      // A paler bar runs down the middle.
      out.copy(c).lerp(pale(0xf6eef4), 0.4 * Math.exp(-(s * s) / 0.03) * (1 - t * 0.7));
    },
    whorls: [{ count: 7, tiltDeg: 8, length: 0.96 }],
    attach: 0.05,
    tiltJitterDeg: 8,
    stamens: { count: 60, lengthM: 0.0125, spreadDeg: [4, 50], radiusM: [0.0006, 0.003], antherM: 0.002, filamentHex: 0xefe6cf, antherHex: 0x6f4458 },
    stemRadiusM: 0.0013,
    stemHex: 0x8a8a58,
    leaf: { shape: LEAF_SHAPES.oval, lengthM: 0.055, liftDeg: 26 },
  },
  // Japanese anemone: rounded overlapping sepals, a green ball ringed with
  // yellow stamens, held up on tall wiry stems.
  shumeigiku: {
    radiusM: 0.03,
    layout: { leaves: [1, 2], freeLengthScale: 1.3, elevationDeg: [4, 34] },
    petal: { width: 0.8, base: 0.24, widest: 0.6, tip: 0.5, blunt: 0.12, bend: { start: 0.05, end: -0.2 }, wrap: 0.6, rows: 12, cols: 10 },
    paint: (c) => fadeFrom(c.clone().multiplyScalar(0.86), c, 0.3),
    whorls: [
      { count: 5, tiltDeg: 10, length: 0.98 },
      { count: 3, tiltDeg: 18, length: 0.9, turn: 0.5, heightM: 0.0008 },
    ],
    attach: 0.06,
    tiltJitterDeg: 9,
    disc: { radiusM: 0.0032, domeM: 0.0034, florets: 60, centerHex: 0x9fbe52, rimHex: 0x86a840, tall: 1 },
    stamens: { count: 64, lengthM: 0.0066, spreadDeg: [46, 74], radiusM: [0.0024, 0.0034], antherM: 0.0009, filamentHex: 0xf1e6b4, antherHex: 0xeab82c },
    stemRadiusM: 0.0013,
    leaf: { shape: { ...LEAF_SHAPES.oval, width: 0.62, waves: { count: 5, depth: 0.025 } }, lengthM: 0.055, liftDeg: 24 },
  },
  // Tsuwabuki: loose yellow daisies; the plant's round glossy leaves sit low.
  tsuwabuki: {
    radiusM: 0.025,
    layout: { leaves: [1, 2], freeLengthScale: 1.15, elevationDeg: [6, 40] },
    petal: { width: 0.27, base: 0.4, widest: 0.5, tip: 0.6, bend: { start: 0, end: 0.35 }, wrap: -0.4, rows: 9, cols: 5 },
    paint: (c) => fadeFrom(c.clone().multiplyScalar(0.85), c, 0.3),
    whorls: [{ count: 12, tiltDeg: 6, length: 0.78 }],
    attach: 0.24,
    budCenter: 0.65,
    tiltJitterDeg: 12,
    disc: { radiusM: 0.0062, domeM: 0.002, florets: 70, centerHex: 0xc98414, rimHex: 0xf0b92c, tall: 2.6 },
    stemRadiusM: 0.0018,
    leaf: { shape: LEAF_SHAPES.round, lengthM: 0.07, liftDeg: 18, hex: 0x4f8240, roughness: 0.32 },
  },
} satisfies Record<string, RayFlower>;

function createRayFlowers(o: FloraOptions, style: RayFlower): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: style.radiusM, ...style.layout });
  const stemMaterial = greenStem(style.stemHex);
  const base = style.radiusM * style.attach;
  const calyx = { radiusM: Math.max(0.0024, base * 1.05), depthM: Math.max(0.004, base * 0.9), hex: style.stemHex ?? 0x7a9a4c };
  const blossoms = createBlossoms(plant, { calyx, ...style }, o.paletteHex);
  const leaves = style.leaf && leafPart(plant, style.leaf.shape, style.leaf.hex, style.leaf.roughness);
  const ruff = style.ruff && leafPart(plant, RUFF_LEAF);

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, style.stemRadiusM, stemMaterial);
    if (leaves && style.leaf) addLeaves(plant, leaves, curve, stem.leaves, style.leaf);
    if (ruff && style.ruff) {
      const { count, lengthM, belowM } = style.ruff;
      const around: LeafLayout[] = Array.from({ length: count }, (_, k) => ({
        t: 1 - belowM / curve.getLength(),
        azimuthDeg: (k / count) * 360 + plant.between(-16, 16),
        scale: plant.between(0.75, 1.15),
      }));
      addLeaves(plant, ruff, curve, around, { lengthM, liftDeg: 18 });
    }
    const frame = frameAt(vector(stem.headPosition), vector(stem.headDirection), plant.rand() * Math.PI);
    blossoms.add(frame, { radiusM: stem.headRadiusM, colorSeed: stem.colorSeed });
  }

  const petals = blossoms.petals();
  for (const part of petals) {
    plant.shed({ part, count: Math.ceil((stems.length * 5) / petals.length), sizeM: style.radiusM * 0.85 });
  }
  return plant.finish(o.vaseBaseRadiusM);
}

export type RayFlowerKind = keyof typeof FLOWERS;

export const createRayFlower = (kind: RayFlowerKind, o: FloraOptions): THREE.Group =>
  createRayFlowers(o, FLOWERS[kind]);
