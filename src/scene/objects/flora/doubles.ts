import * as THREE from "three";
import { type BouquetOptions, layoutBouquet } from "../../../engine/geometry/flowerLayout";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { GOLDEN_ANGLE_RAD } from "../../../engine/geometry/phyllotaxis";
import {
  LEAF_SHAPES,
  type StamenOptions,
  createCalyx,
  createStamens,
  fadeFrom,
  greenStem,
  leafPart,
  petalMaterial,
} from "./parts";
import { type Paint, petalGeometry } from "./petalGeometry";
import {
  type FloraOptions,
  type Frame,
  type Part,
  Plant,
  addLeaves,
  closedPose,
  frameAt,
  petalPose,
  stemCurve,
  vary,
  vector,
  within,
} from "./plant";

// Double flowers: dozens of petals set in one golden-angle spiral that
// closes toward the middle. A species is a list of zones from the outside
// in, each with its own petal and its own range of angles and lengths.

type Range = readonly [outer: number, inner: number];

export interface Zone {
  petal: PetalShapeOptions;
  count: number;
  /** Angle above the plane of the flower. */
  tiltDeg: Range;
  /** Lengths, attachment radius and height are shares of the head's radius. */
  length: Range;
  radius: Range;
  height?: Range;
  width?: Range;
  /** Random difference in angle from petal to petal. */
  jitterDeg?: number;
  ruffle?: number;
  paint?: (color: THREE.Color) => Paint;
}

export interface DoubleFlower {
  zones: readonly Zone[];
  stamens?: Omit<StamenOptions, "shedAt"> & { filamentHex: number; antherHex: number };
}

interface DoubleStyle extends DoubleFlower {
  layout: Partial<BouquetOptions>;
  stemRadiusM: number;
  stemHex?: number;
  calyx: { radius: number; depthM: number };
  leaf?: { shape: PetalShapeOptions; lengthM: number; liftDeg: number; hex?: number; roughness?: number };
}

const soft = (c: THREE.Color): Paint => fadeFrom(c.clone().lerp(new THREE.Color(0xf6efd0), 0.35), c, 0.42, 1.08);

const FLOWERS = {
  peony: {
    layout: { headRadiusM: 0.058, leaves: [2, 3], elevationDeg: [4, 34], freeLengthScale: 1.05 },
    zones: [
      { petal: { width: 0.98, base: 0.2, widest: 0.62, tip: 0.5, blunt: 0.3, teeth: { count: 2, depth: 0.05 }, wrap: 1, bend: { start: 0.25, end: -0.75 }, roll: 0.5, rows: 13, cols: 12 }, count: 9, tiltDeg: [14, 34], length: [1.02, 0.94], radius: [0.08, 0.07], jitterDeg: 14, ruffle: 1.3 },
      { petal: { width: 0.66, base: 0.2, widest: 0.7, tip: 0.5, blunt: 0.5, teeth: { count: 3, depth: 0.08 }, wrap: 0.9, bend: { start: 0.2, end: -0.7 }, roll: 0.5, rows: 11, cols: 9 }, count: 46, tiltDeg: [36, 82], length: [0.86, 0.7], radius: [0.1, 0.02], height: [0.02, 0.05], jitterDeg: 22, ruffle: 2.2 },
    ],
    calyx: { radius: 0.13, depthM: 0.01 },
    stemRadiusM: 0.0032,
    leaf: { shape: { ...LEAF_SHAPES.oval, width: 0.4 }, lengthM: 0.085, liftDeg: 26, hex: 0x567f3e, roughness: 0.42 },
  },
  dahlia: {
    layout: { headRadiusM: 0.05, leaves: [2, 3], elevationDeg: [4, 30] },
    zones: [
      { petal: { width: 0.4, base: 0.35, widest: 0.52, tip: 0.68, wrap: { base: 2.6, tip: 1.1 }, bend: { start: 0, end: 0.25 }, rows: 9, cols: 7 }, count: 46, tiltDeg: [-12, 40], length: [0.94, 0.72], radius: [0.1, 0.09], height: [-0.06, 0.05], jitterDeg: 7, ruffle: 0.5 },
      { petal: { width: 0.44, base: 0.4, widest: 0.5, tip: 0.7, wrap: { base: 2.8, tip: 1.8 }, bend: { start: 0.1, end: -0.5 }, rows: 8, cols: 6 }, count: 44, tiltDeg: [40, 88], length: [0.68, 0.24], radius: [0.09, 0.01], height: [0.05, 0.12], jitterDeg: 6, ruffle: 0.4 },
    ],
    calyx: { radius: 0.2, depthM: 0.008 },
    stemRadiusM: 0.0027,
    leaf: { shape: LEAF_SHAPES.oval, lengthM: 0.07, liftDeg: 24, hex: 0x5b8442 },
  },
  mum: {
    layout: { headRadiusM: 0.046, leaves: [2, 4], elevationDeg: [6, 34] },
    zones: [
      { petal: { width: 0.2, base: 0.5, widest: 0.6, tip: 0.5, blunt: 0.3, wrap: 1.6, bend: { start: 0.2, end: -0.4 }, rows: 9, cols: 4 }, count: 62, tiltDeg: [-6, 40], length: [0.94, 0.86], radius: [0.1, 0.08], height: [-0.06, 0.04], jitterDeg: 12, ruffle: 0.7 },
      { petal: { width: 0.24, base: 0.5, widest: 0.62, tip: 0.5, blunt: 0.35, wrap: 1.8, bend: { start: 0.35, end: -1.5 }, rows: 9, cols: 4 }, count: 78, tiltDeg: [40, 88], length: [0.84, 0.42], radius: [0.08, 0.01], height: [0.04, 0.08], jitterDeg: 10, ruffle: 0.6 },
    ],
    calyx: { radius: 0.17, depthM: 0.008 },
    stemRadiusM: 0.0024,
    leaf: { shape: { ...LEAF_SHAPES.oval, width: 0.58, waves: { count: 3.5, depth: 0.04 } }, lengthM: 0.058, liftDeg: 22, hex: 0x5a8048 },
  },
  carnation: {
    layout: { headRadiusM: 0.03, leaves: [2, 3], elevationDeg: [10, 46], freeLengthScale: 1.1 },
    zones: [
      { petal: { width: 1.02, base: 0.1, widest: 0.86, tip: 0.5, blunt: 0.92, teeth: { count: 9, depth: 0.07 }, wrap: 0.5, bend: { start: -0.2, end: 0.6, power: 2 }, waves: { count: 2.4, depth: 0.06 }, rows: 11, cols: 20 }, count: 16, tiltDeg: [8, 42], length: [0.98, 0.9], radius: [0.06, 0.05], jitterDeg: 14, ruffle: 2.2 },
      { petal: { width: 0.9, base: 0.1, widest: 0.88, tip: 0.5, blunt: 0.92, teeth: { count: 7, depth: 0.08 }, wrap: 1.2, bend: { start: 0, end: 0.4, power: 2 }, waves: { count: 2.4, depth: 0.08 }, rows: 10, cols: 16 }, count: 24, tiltDeg: [44, 86], length: [0.86, 0.72], radius: [0.05, 0.01], jitterDeg: 18, ruffle: 2.6 },
    ],
    calyx: { radius: 0.23, depthM: 0.021 },
    stemRadiusM: 0.0018,
    stemHex: 0x8aa57c,
    leaf: { shape: { ...LEAF_SHAPES.lance, width: 0.1 }, lengthM: 0.06, liftDeg: 48, hex: 0x86a283 },
  },
  rose: {
    layout: { headRadiusM: 0.041, leaves: [2, 3], elevationDeg: [12, 48], freeLengthScale: 1.05 },
    zones: [
      { petal: { width: 1.12, base: 0.3, widest: 0.6, tip: 0.55, blunt: 0.22, wrap: 1.3, bend: { start: 0.75, end: -1 }, roll: 1.5, rows: 14, cols: 12 }, count: 9, tiltDeg: [30, 58], length: [1.06, 0.98], radius: [0.07, 0.07], jitterDeg: 9, ruffle: 0.6 },
      { petal: { width: 1.16, base: 0.35, widest: 0.62, tip: 0.55, blunt: 0.25, wrap: 2.1, bend: { start: 0.5, end: -0.75 }, roll: 1.1, rows: 13, cols: 12 }, count: 9, tiltDeg: [62, 76], length: [0.96, 0.9], radius: [0.08, 0.05], jitterDeg: 6, ruffle: 0.5 },
      { petal: { width: 0.95, base: 0.5, widest: 0.6, tip: 0.55, blunt: 0.3, wrap: 3.4, bend: { start: 0.35, end: -0.6 }, roll: 0.5, rows: 11, cols: 12 }, count: 14, tiltDeg: [78, 90], length: [0.9, 0.78], radius: [0.16, 0.03], jitterDeg: 4, ruffle: 0.35, width: [1, 0.62] },
    ],
    calyx: { radius: 0.15, depthM: 0.011 },
    stemRadiusM: 0.0024,
    leaf: { shape: { ...LEAF_SHAPES.oval, width: 0.62 }, lengthM: 0.052, liftDeg: 26, hex: 0x4f7a3c, roughness: 0.42 },
  },
  lisianthus: {
    layout: { headRadiusM: 0.034, leaves: [2, 3], elevationDeg: [10, 44], freeLengthScale: 1.1 },
    zones: [
      { petal: { width: 0.96, base: 0.26, widest: 0.64, tip: 0.5, blunt: 0.25, wrap: 1.1, bend: { start: 0.5, end: -0.9 }, roll: 1.1, waves: { count: 1.8, depth: 0.035 }, rows: 13, cols: 11 }, count: 8, tiltDeg: [34, 52], length: [1.06, 1], radius: [0.05, 0.05], jitterDeg: 9, ruffle: 1.2 },
      { petal: { width: 0.9, base: 0.3, widest: 0.64, tip: 0.5, blunt: 0.25, wrap: 1.6, bend: { start: 0.45, end: -0.8 }, roll: 0.7, rows: 12, cols: 10 }, count: 8, tiltDeg: [58, 74], length: [0.94, 0.78], radius: [0.08, 0.05], jitterDeg: 9, ruffle: 1.2 },
    ],
    stamens: { count: 6, lengthM: 0.012, spreadDeg: [6, 22], radiusM: [0.001, 0.003], antherM: 0.0021, filamentHex: 0xcfd99a, antherHex: 0xe9c33a },
    calyx: { radius: 0.12, depthM: 0.01 },
    stemRadiusM: 0.0018,
    stemHex: 0x8fa983,
    leaf: { shape: { ...LEAF_SHAPES.oval, stalk: 0.02, width: 0.44 }, lengthM: 0.05, liftDeg: 34, hex: 0x7c9f78 },
  },
  ranunculus: {
    layout: { headRadiusM: 0.031, leaves: [0, 2], elevationDeg: [10, 48], freeLengthScale: 1.1 },
    zones: [
      { petal: { width: 0.96, base: 0.35, widest: 0.6, tip: 0.5, blunt: 0.2, wrap: 1.2, bend: { start: 0.3, end: -0.7 }, rows: 11, cols: 9 }, count: 24, tiltDeg: [8, 48], length: [1, 0.86], radius: [0.06, 0.08], height: [0, 0.03], jitterDeg: 8, ruffle: 0.7 },
      { petal: { width: 1, base: 0.5, widest: 0.6, tip: 0.5, blunt: 0.25, wrap: 2.2, bend: { start: 0.6, end: -1.4 }, rows: 10, cols: 9 }, count: 40, tiltDeg: [52, 88], length: [0.84, 0.42], radius: [0.12, 0.02], height: [0.03, 0.06], jitterDeg: 5, ruffle: 0.4 },
    ],
    calyx: { radius: 0.16, depthM: 0.006 },
    stemRadiusM: 0.0021,
    stemHex: 0x8fa85c,
    leaf: { shape: { ...LEAF_SHAPES.lance, width: 0.2, waves: { count: 3, depth: 0.03 } }, lengthM: 0.05, liftDeg: 36 },
  },
} satisfies Record<string, DoubleStyle>;

/** One petal part per zone, for flowers of one color. */
export function zoneParts(plant: Plant, flower: DoubleFlower, color: THREE.Color): Part[] {
  return flower.zones.map((zone) =>
    plant.part("petals", petalGeometry(zone.petal, (zone.paint ?? soft)(color)), petalMaterial(zone.ruffle)),
  );
}

const lerp = ([a, b]: Range, k: number): number => a + (b - a) * k;

/** Place all petals of one double flower. */
export function addDoubleFlower(
  plant: Plant,
  frame: Frame,
  flower: DoubleFlower,
  parts: readonly Part[],
  radiusM: number,
  shedAt: () => number | undefined = () => plant.rand(),
): void {
  let index = 0;
  flower.zones.forEach((zone, z) => {
    for (let k = 0; k < zone.count; k++) {
      const depth = zone.count > 1 ? k / (zone.count - 1) : 0;
      const place = {
        azimuthRad: index * GOLDEN_ANGLE_RAD + plant.between(-0.16, 0.16),
        tiltDeg: lerp(zone.tiltDeg, depth) + plant.between(-0.5, 0.5) * (zone.jitterDeg ?? 6),
        lengthM: radiusM * lerp(zone.length, depth) * plant.between(0.93, 1.06),
        radiusM: radiusM * lerp(zone.radius, depth),
        heightM: radiusM * lerp(zone.height ?? [0, 0], depth),
        width: lerp(zone.width ?? [1, 1], depth) * plant.between(0.94, 1.07),
        rollRad: plant.between(-0.1, 0.1),
      };
      parts[z].add(within(frame, petalPose(place)), {
        bud: within(frame, closedPose(place)),
        shedAt: shedAt(),
        color: vary(plant, 0.12),
      });
      index++;
    }
  });
}

function createDoubleFlowers(o: FloraOptions, style: DoubleStyle): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, ...style.layout });
  const stemMaterial = greenStem(style.stemHex);
  const colors = new Map<number, Part[]>();
  const petalsOf = (hex: number): Part[] => {
    const known = colors.get(hex) ?? zoneParts(plant, style, new THREE.Color(hex));
    colors.set(hex, known);
    return known;
  };
  const leaves = style.leaf && leafPart(plant, style.leaf.shape, style.leaf.hex, style.leaf.roughness);
  const calyx = createCalyx(plant, style.stemHex);
  const stamens = style.stamens && createStamens(plant, style.stamens.filamentHex, style.stamens.antherHex, 0.0004);

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, style.stemRadiusM, stemMaterial);
    if (leaves && style.leaf) addLeaves(plant, leaves, curve, stem.leaves, style.leaf);
    const facing = vector(stem.headDirection);
    const frame = frameAt(
      vector(stem.headPosition).addScaledVector(facing, style.calyx.depthM * 0.8),
      facing,
      plant.rand() * Math.PI * 2,
    );
    calyx.add(frame, stem.headRadiusM * style.calyx.radius, style.calyx.depthM);
    const hex = o.paletteHex[Math.floor(stem.colorSeed * o.paletteHex.length)];
    addDoubleFlower(plant, frame, style, petalsOf(hex), stem.headRadiusM);
    if (stamens && style.stamens) stamens.add(frame, style.stamens);
  }

  const outer = [...colors.values()].map(([first]) => first);
  for (const part of outer) {
    plant.shed({ part, count: Math.ceil((stems.length * 8) / outer.length), sizeM: (style.layout.headRadiusM as number) * 0.85 });
  }
  return plant.finish(o.vaseBaseRadiusM);
}

export type DoubleFlowerKind = keyof typeof FLOWERS;

export const createDoubleFlower = (kind: DoubleFlowerKind, o: FloraOptions): THREE.Group =>
  createDoubleFlowers(o, FLOWERS[kind]);
