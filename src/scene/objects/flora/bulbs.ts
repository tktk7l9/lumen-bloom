import * as THREE from "three";
import { type BouquetOptions, type StemLayout, layoutBouquet } from "../../../engine/geometry/flowerLayout";
import { corollaShape, spatheShape } from "../../../engine/geometry/corolla";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { solidSurface } from "../surfaces";
import { type Blossom, createBlossoms } from "./blossom";
import { LEAF_SHAPES, addBlades, bladePart, fadeFrom, greenStem, leafPart, petalMaterial } from "./parts";
import { type Paint, gridToGeometry, stops } from "./petalGeometry";
import {
  type FloraOptions,
  type Frame,
  Plant,
  UP,
  addLeaves,
  bow,
  frameAt,
  nodesAlong,
  perColor,
  smaller,
  standing,
  stemCurve,
  toward,
  vary,
  vector,
  within,
} from "./plant";

// Flowers from bulbs and rhizomes: tulips, lilies, amaryllis, daffodils,
// irises and callas. Six tepals or one rolled bract on a bare or leafy stalk,
// and strap leaves that rise straight from the vase.

const color = (hex: number): THREE.Color => new THREE.Color(hex);

/** Strap-shaped blade that arches over near its end. */
const strap = (width: number, bend = 0.9): PetalShapeOptions => ({
  width,
  base: 0.75,
  widest: 0.4,
  tip: 1.1,
  wrap: { base: 1.2, tip: 0.3 },
  bend: { start: 0.02, end: bend, power: 1.8 },
  rows: 18,
  cols: 5,
});

interface Bunch {
  plant: Plant;
  stems: StemLayout[];
  curves: THREE.Curve<THREE.Vector3>[];
  /** Frame at the end of every stem, looking where the head looks. */
  heads: Frame[];
}

function plantStems(
  o: FloraOptions,
  layout: Partial<BouquetOptions>,
  stem: { radiusM: number; hex?: number; tipM?: number },
): Bunch {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, ...layout });
  const material = greenStem(stem.hex);
  const curves = stems.map(stemCurve);
  for (const curve of curves) plant.stem(curve, stem.radiusM, material, stem.tipM);
  const heads = stems.map((s) => frameAt(vector(s.headPosition), vector(s.headDirection), plant.rand() * Math.PI * 2));
  return { plant, stems, curves, heads };
}

// ---------------------------------------------------------------- tulips

/** Tulip tepal: a feathered flame up the middle, paler edges, yellow at the foot. */
const flame = (c: THREE.Color): Paint => {
  const edge = c.clone().lerp(color(0xffe6d2), 0.32);
  const foot = color(0xe9d98a);
  return (s, t, out) => {
    out.copy(c).lerp(edge, s * s * (0.35 + 0.65 * t));
    out.lerp(foot, 1 - THREE.MathUtils.smoothstep(t, 0.04, 0.2));
  };
};

const TULIP: Blossom = {
  radiusM: 0.027,
  petal: { width: 0.74, base: 0.42, widest: 0.5, tip: 0.72, wrap: 1.9, bend: { start: 1, end: -1.75 }, rows: 14, cols: 12 },
  paint: flame,
  ruffle: 0.55,
  roughness: 0.42,
  whorls: [
    { count: 3, tiltDeg: 86, length: 2.15 },
    { count: 3, tiltDeg: 88, length: 2.1, turn: 0.5, width: 1.05 },
  ],
  attach: 0.14,
  tiltJitterDeg: 9,
  stamens: { count: 6, lengthM: 0.013, spreadDeg: [10, 24], radiusM: [0.002, 0.003], antherM: 0.0034, filamentHex: 0x3a3340, antherHex: 0x241d2c, threadM: 0.0007 },
  calyx: { radiusM: 0.0052, depthM: 0.005, hex: 0x9db36a },
};

export function createTulips(o: FloraOptions): THREE.Group {
  const { plant, stems, curves, heads } = plantStems(
    o,
    { headRadiusM: TULIP.radiusM, leaves: [1, 1], elevationDeg: [38, 74], droopScale: 0.9 },
    { radiusM: 0.0031, hex: 0x9ab56a },
  );
  const blossoms = createBlossoms(plant, TULIP, o.paletteHex);
  const leaves = bladePart(plant, { ...strap(0.24, 0.8), base: 0.55, waves: { count: 1.6, depth: 0.02 } }, 0x7fa06e);
  stems.forEach((stem, i) => {
    blossoms.add(heads[i], { radiusM: stem.headRadiusM, colorSeed: stem.colorSeed });
    addLeaves(plant, leaves, curves[i], stem.leaves, { lengthM: 0.13, liftDeg: 62 });
  });
  addBlades(plant, leaves, { count: 3, lengthM: 0.15, rimYM: o.vaseRimYM, neckRadiusM: o.vaseNeckRadiusM, leanDeg: [14, 34] });
  for (const part of blossoms.petals()) plant.shed({ part, count: 5, sizeM: 0.054 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ------------------------------------------------------ lilies, amaryllis

/** Tepal with a green groove along its middle, deepest at the throat. */
const grooved = (green: number, amount: number) => (c: THREE.Color): Paint => {
  const groove = color(green);
  return (s, t, out) =>
    out.copy(c).lerp(groove, amount * Math.exp(-(s * s) / 0.05) * (1 - THREE.MathUtils.smoothstep(t, 0.2, 0.85)));
};

const LILY: Blossom = {
  radiusM: 0.076,
  petal: { width: 0.4, base: 0.32, widest: 0.46, tip: 0.95, wrap: { base: 1.1, tip: -0.2 }, bend: { start: -0.08, end: 1.5, power: 1.7 }, waves: { count: 2.6, depth: 0.018 }, rows: 18, cols: 10 },
  paint: grooved(0xc9d98a, 0.75),
  whorls: [
    { count: 3, tiltDeg: 50, length: 1.12, width: 0.78 },
    { count: 3, tiltDeg: 53, length: 1.12, turn: 0.5, width: 1.12, heightM: 0.0006 },
  ],
  attach: 0.045,
  tiltJitterDeg: 7,
  stamens: { count: 6, lengthM: 0.05, spreadDeg: [14, 26], radiusM: [0.001, 0.003], antherM: 0.0058, filamentHex: 0xdfe8b8, antherHex: 0x9a4414, threadM: 0.0007 },
  pistil: { lengthM: 0.06, hex: 0xd9e4b0, tipHex: 0xa79a80, threadM: 0.001, tipM: 0.0024 },
  calyx: { radiusM: 0.0045, depthM: 0.004, hex: 0xb9cc84 },
};

/** Asiatic lilies are smaller, open flatter and look up. */
const UPRIGHT_LILY: Blossom = {
  ...LILY,
  radiusM: 0.062,
  paint: (c) => fadeFrom(c.clone().lerp(color(0x8a2a08), 0.45), c, 0.55),
  stamens: { ...(LILY.stamens as NonNullable<Blossom["stamens"]>), lengthM: 0.04, antherM: 0.005, filamentHex: 0xe9a25a },
  pistil: { lengthM: 0.046, hex: 0xe9a868, tipHex: 0x9a5a3a, threadM: 0.0009, tipM: 0.002 },
};

const LILY_BUD = [[0.02, 0], [0.12, 0.12], [0.16, 0.45], [0.14, 0.78], [0.02, 1]] as const;

export function createLilies(o: FloraOptions, form: "trumpet" | "upright"): THREE.Group {
  const style = form === "trumpet" ? LILY : UPRIGHT_LILY;
  const { plant, stems, curves, heads } = plantStems(
    o,
    { headRadiusM: style.radiusM * 0.92, leaves: [6, 8], elevationDeg: form === "trumpet" ? [-8, 22] : [34, 66], freeLengthScale: 1.35 },
    { radiusM: 0.0036, hex: 0x86a45a },
  );
  const blossoms = createBlossoms(plant, style, o.paletteHex);
  const leaves = leafPart(plant, { ...LEAF_SHAPES.lance, width: 0.2 }, 0x5e8a3e, 0.42);
  const bud = gridToGeometry(
    corollaShape({ profile: LILY_BUD, ribs: { count: 3, depth: 0.1 }, rows: 12, cols: 18 }),
    stops([0, color(0x9bb56a)], [0.55, color(0xc6d29a)], [1, color(o.paletteHex[0]).lerp(color(0xc6d29a), 0.4)]),
  );
  const buds = plant.part("buds", bud, petalMaterial(0, 0.5));
  const pedicel = greenStem(0x8dab60);
  stems.forEach((stem, i) => {
    blossoms.add(heads[i], { radiusM: stem.headRadiusM / 0.92, colorSeed: stem.colorSeed });
    addLeaves(plant, leaves, curves[i], stem.leaves, { lengthM: 0.075, liftDeg: 26 });
    for (const node of nodesAlong(curves[i], { count: 2, from: 0.9, to: 0.95, phase: plant.rand() * 6, turnRad: 2.4 })) {
      const leaving = toward(node.along, node.out, 0.55);
      const end = node.at.clone().addScaledVector(leaving, 0.04).add(new THREE.Vector3(0, 0.012, 0));
      plant.twig(bow(node.at, leaving, end), 0.0017, pedicel);
      const lengthM = 0.062 * plant.between(0.7, 1);
      buds.add(standing(end, toward(leaving, UP, 0.35), lengthM), { color: vary(plant, 0.12) });
    }
  });
  for (const part of blossoms.petals()) plant.shed({ part, count: 4, sizeM: style.radiusM });
  return plant.finish(o.vaseBaseRadiusM);
}

const AMARYLLIS: Blossom = {
  radiusM: 0.068,
  petal: { width: 0.54, base: 0.3, widest: 0.52, tip: 0.86, wrap: { base: 1.2, tip: 0.1 }, bend: { start: -0.05, end: 0.85, power: 1.5 }, waves: { count: 1.8, depth: 0.018 }, rows: 16, cols: 12 },
  // A pale star shines out of the throat.
  paint: (c) => (s, t, out) => {
    const star = Math.exp(-(s * s) / 0.03) * (1 - THREE.MathUtils.smoothstep(t, 0.12, 0.62));
    out.copy(c).lerp(color(0xeaf0c8), Math.max(star * 0.8, 1 - THREE.MathUtils.smoothstep(t, 0.02, 0.16)));
  },
  roughness: 0.45,
  whorls: [
    { count: 3, tiltDeg: 40, length: 1.12, width: 0.92 },
    { count: 3, tiltDeg: 43, length: 1.06, turn: 0.5, width: 1, heightM: 0.0008 },
  ],
  attach: 0.06,
  tiltJitterDeg: 9,
  stamens: { count: 6, lengthM: 0.05, spreadDeg: [4, 14], radiusM: [0.001, 0.003], antherM: 0.0034, filamentHex: 0xf0b8a8, antherHex: 0xe9cf7a, threadM: 0.0007 },
  pistil: { lengthM: 0.062, hex: 0xe89a90, tipHex: 0xf2e0d8, threadM: 0.0008, tipM: 0.0016 },
  calyx: { radiusM: 0.0062, depthM: 0.011, hex: 0x8fae5a },
};

export function createAmaryllis(o: FloraOptions): THREE.Group {
  const { plant, stems } = plantStems(
    o,
    { headRadiusM: 0.082, leaves: [0, 0], elevationDeg: [70, 84], droopScale: 0.35, freeLengthScale: 1.2 },
    { radiusM: 0.0078, hex: 0x8fb06a, tipM: 0.0068 },
  );
  const blossoms = createBlossoms(plant, AMARYLLIS, o.paletteHex);
  const pedicel = greenStem(0x8fae5a);
  for (const stem of stems) {
    const top = vector(stem.headPosition);
    // Two or three flowers share a scape and look away from each other.
    const count = 2 + Math.floor(plant.rand() * 2);
    const middle = Math.atan2(stem.headDirection[0], stem.headDirection[2]) * 0.5;
    for (let k = 0; k < count; k++) {
      const turn = middle + (k - (count - 1) / 2) * (count > 2 ? 1.25 : 1.5) + plant.between(-0.15, 0.15);
      const facing = new THREE.Vector3(Math.sin(turn), plant.between(-0.02, 0.22), Math.cos(turn)).normalize();
      const base = top.clone().addScaledVector(facing, 0.03).add(new THREE.Vector3(0, 0.012, 0));
      plant.twig(bow(top, toward(facing, UP, 0.5), base), 0.0035, pedicel, { sides: 8 });
      blossoms.add(frameAt(base.addScaledVector(facing, 0.008), facing, plant.rand() * 6), {
        radiusM: AMARYLLIS.radiusM * plant.between(0.88, 1.04),
        colorSeed: stem.colorSeed,
      });
    }
  }
  for (const part of blossoms.petals()) plant.shed({ part, count: 4, sizeM: 0.066 });
  return plant.finish(o.vaseBaseRadiusM);
}

// -------------------------------------------------------------- daffodils

const tepals = (radiusM: number, width: number): Blossom => ({
  radiusM,
  petal: { width, base: 0.4, widest: 0.48, tip: 0.72, wrap: 0.4, bend: { start: 0.05, end: 0.12 }, rows: 11, cols: 9 },
  paint: (c) => fadeFrom(c.clone().lerp(color(0xe9e6a8), 0.45), c, 0.35),
  ruffle: 1.2,
  roughness: 0.55,
  whorls: [
    { count: 3, tiltDeg: 2, length: 0.98 },
    { count: 3, tiltDeg: 6, length: 0.95, turn: 0.5, heightM: radiusM * 0.02 },
  ],
  attach: 0.05,
  tiltJitterDeg: 12,
  stamens: { count: 6, lengthM: radiusM * 0.3, spreadDeg: [4, 14], radiusM: [0, radiusM * 0.04], antherM: radiusM * 0.05, filamentHex: 0xe8dc8a, antherHex: 0xe9b92a },
  calyx: { radiusM: radiusM * 0.11, depthM: radiusM * 0.5, hex: 0x9db56a },
});

const DAFFODILS = {
  /** One large flower with a long frilled trumpet. */
  trumpet: {
    blossom: tepals(0.042, 0.66),
    cup: corollaShape({ profile: [[0.13, 0], [0.19, 0.18], [0.22, 0.42], [0.25, 0.68], [0.36, 0.84]], frill: { count: 14, depth: 0.03 }, ribs: { count: 12, depth: 0.03 }, rows: 14, cols: 56 }),
    layout: { headRadiusM: 0.042, elevationDeg: [-8, 14] },
    stemM: 0.0026,
  },
  /** Bunch-flowered: several small, shallow-cupped flowers on each stalk. */
  bunch: {
    blossom: tepals(0.0175, 0.74),
    cup: corollaShape({ profile: [[0.16, 0], [0.28, 0.16], [0.34, 0.32], [0.35, 0.42]], frill: { count: 9, depth: 0.012 }, rows: 8, cols: 30 }),
    layout: { headRadiusM: 0.036, elevationDeg: [30, 60] },
    stemM: 0.0024,
  },
} satisfies Record<string, { blossom: Blossom; cup: ReturnType<typeof corollaShape>; layout: Partial<BouquetOptions>; stemM: number }>;

export function createNarcissus(o: FloraOptions, form: keyof typeof DAFFODILS): THREE.Group {
  const style = DAFFODILS[form];
  const { plant, stems, heads } = plantStems(o, { ...style.layout, leaves: [0, 0] }, { radiusM: style.stemM, hex: 0x8fac62 });
  const [tepalHex, cupHex = 0xe8b93a] = o.paletteHex;
  const blossoms = createBlossoms(plant, style.blossom, [tepalHex]);
  const cups = plant.part("cups", gridToGeometry(style.cup, fadeFrom(color(0xd9c24a), color(cupHex), 0.3, 1.05)), petalMaterial(0, 0.55));
  const sheaths = bladePart(plant, { width: 0.3, base: 0.8, widest: 0.3, tip: 1.2, wrap: 2.4, bend: { start: 0.1, end: 0.6 }, rows: 8, cols: 5 }, 0xb7a06a, 0.8);
  const blades = bladePart(plant, strap(0.055, 0.5), 0x6f9560, 0.5);
  const pedicel = greenStem(0x9db56a);

  const flower = (frame: Frame, radiusM: number): void => {
    blossoms.add(frame, { radiusM });
    const pose = standing(new THREE.Vector3(), UP, radiusM);
    cups.add(within(frame, pose), { bud: within(frame, smaller(pose, 0.5)), color: vary(plant, 0.1) });
  };
  stems.forEach((stem, i) => {
    const top = vector(stem.headPosition);
    const back = vector(stem.headDirection);
    sheaths.add(standing(top.clone().addScaledVector(back, -0.012), toward(back, UP, 0.6), 0.03), { color: vary(plant, 0.2) });
    if (form === "trumpet") {
      flower({ ...heads[i], position: heads[i].position.clone().addScaledVector(back, 0.02) }, stem.headRadiusM);
      return;
    }
    const count = 4 + Math.floor(plant.rand() * 3);
    for (let k = 0; k < count; k++) {
      const turn = (k / count) * Math.PI * 2 + plant.rand();
      const facing = new THREE.Vector3(Math.cos(turn), plant.between(-0.15, 0.55), Math.sin(turn) * 0.7 + 0.55).normalize();
      const end = top.clone().addScaledVector(toward(facing, UP, 0.35), plant.between(0.02, 0.032));
      plant.twig(bow(top, UP, end), 0.0011, pedicel);
      flower(frameAt(end.addScaledVector(facing, 0.006), facing, plant.rand() * 6), style.blossom.radiusM * plant.between(0.88, 1.08));
    }
  });
  addBlades(plant, blades, { count: 7, lengthM: form === "trumpet" ? 0.19 : 0.21, rimYM: o.vaseRimYM, neckRadiusM: o.vaseNeckRadiusM });
  return plant.finish(o.vaseBaseRadiusM);
}

// ------------------------------------------------------------------ irises

/** Fall of an iris: veins fan out from a yellow signal at its throat. */
const signal = (yellow: number, reach: number, veins: number) => (c: THREE.Color): Paint => {
  const throat = color(yellow);
  const light = c.clone().lerp(color(0xf4eefc), 0.75);
  const deep = c.clone().multiplyScalar(0.62);
  return (s, t, out) => {
    const vein = 0.5 + 0.5 * Math.cos(s * 22);
    out.copy(c).lerp(deep, 0.3 * vein * (1 - 0.6 * t));
    out.lerp(light, veins * (1 - THREE.MathUtils.smoothstep(t, reach, reach + 0.25)) * (1 - vein * 0.8));
    out.lerp(throat, (1 - THREE.MathUtils.smoothstep(t, reach * 0.55, reach)) * Math.exp(-(s * s) / 0.35));
  };
};

const styleArm: PetalShapeOptions = { width: 0.3, base: 0.5, widest: 0.75, tip: 0.6, blunt: 0.3, teeth: { count: 2, depth: 0.12 }, wrap: -1.2, bend: { start: 0.25, end: 0.75 }, rows: 9, cols: 6 };
const lighter = (c: THREE.Color): Paint => fadeFrom(c.clone().lerp(color(0xf6f0fb), 0.6), c.clone().lerp(color(0xf6f0fb), 0.25), 0.7);

const IRISES = {
  /** Ayame: three hanging falls with a netted throat, three upright standards. */
  ayame: {
    radiusM: 0.046,
    petal: { width: 0.66, base: 0.2, widest: 0.7, tip: 0.55, stalk: 0.12, wrap: { base: 0.7, tip: -0.5 }, bend: { start: 0.12, end: 2.1, power: 1.25 }, rows: 20, cols: 18 },
    paint: signal(0xe9c04a, 0.34, 0.85),
    whorls: [
      { count: 3, tiltDeg: 40, length: 1.25 },
      { count: 3, tiltDeg: 74, length: 1.1, turn: 0.5, petal: { width: 0.36, base: 0.2, widest: 0.62, tip: 0.7, stalk: 0.14, wrap: 1.1, bend: { start: 0.25, end: -0.55 }, rows: 14, cols: 8 }, paint: (c) => fadeFrom(c.clone().multiplyScalar(0.7), c, 0.4, 1.12) },
      { count: 3, tiltDeg: 48, length: 0.62, heightM: 0.002, petal: styleArm, paint: lighter },
    ],
    attach: 0.05,
    tiltJitterDeg: 6,
    calyx: { radiusM: 0.0052, depthM: 0.03, hex: 0x7f9f5a },
  },
  /** Hanashobu: broad overlapping falls laid out flat, each with a thin yellow flash. */
  hanashoubu: {
    radiusM: 0.066,
    petal: { width: 0.94, base: 0.16, widest: 0.66, tip: 0.5, blunt: 0.15, stalk: 0.08, wrap: { base: 0.6, tip: -0.3 }, bend: { start: 0, end: 1.15, power: 1.2 }, waves: { count: 2.4, depth: 0.03 }, rows: 18, cols: 16 },
    paint: signal(0xf0cf3a, 0.24, 0.6),
    ruffle: 1.3,
    whorls: [
      { count: 3, tiltDeg: 24, length: 1.06 },
      { count: 3, tiltDeg: 31, length: 0.98, turn: 0.5, width: 0.94, heightM: 0.0012 },
      { count: 3, tiltDeg: 62, length: 0.42, heightM: 0.002, petal: styleArm, paint: lighter },
    ],
    attach: 0.045,
    tiltJitterDeg: 10,
    calyx: { radiusM: 0.0056, depthM: 0.032, hex: 0x86a45e },
  },
} satisfies Record<string, Blossom>;

export function createIrises(o: FloraOptions, form: keyof typeof IRISES): THREE.Group {
  const style: Blossom = IRISES[form];
  const { plant, stems, heads } = plantStems(
    o,
    { headRadiusM: style.radiusM, leaves: [0, 0], elevationDeg: form === "ayame" ? [62, 80] : [42, 64], droopScale: 0.3, freeLengthScale: 1.35 },
    { radiusM: 0.0027, hex: 0x86a55c },
  );
  const blossoms = createBlossoms(plant, style, o.paletteHex);
  stems.forEach((stem, i) => {
    const at = heads[i].position.clone().addScaledVector(vector(stem.headDirection), 0.02);
    blossoms.add({ ...heads[i], position: at }, { radiusM: stem.headRadiusM, colorSeed: stem.colorSeed });
  });
  const blades = bladePart(plant, { ...strap(0.06, 0.35), wrap: 0, fold: 0.9 }, 0x6f9a58, 0.5);
  addBlades(plant, blades, { count: form === "ayame" ? 7 : 5, lengthM: form === "ayame" ? 0.22 : 0.17, rimYM: o.vaseRimYM, neckRadiusM: o.vaseNeckRadiusM, leanDeg: [3, 17] });
  for (const part of blossoms.petals()) plant.shed({ part, count: 2, sizeM: style.radiusM });
  return plant.finish(o.vaseBaseRadiusM);
}

// ------------------------------------------------------------------ callas

const CALLA_HEIGHT_M = 0.088;

export function createCallas(o: FloraOptions): THREE.Group {
  const { plant, stems } = plantStems(
    o,
    { headRadiusM: 0.036, leaves: [0, 0], elevationDeg: [48, 72], freeLengthScale: 1.3, droopScale: 0.8 },
    { radiusM: 0.0046, hex: 0x86a85c, tipM: 0.0052 },
  );
  const shape = spatheShape({ height: 1, footRadius: 0.075, mouthRadius: 0.27 });
  const spathes = perColor(o.paletteHex, (c) => {
    const green = color(0xa9c26a);
    return plant.part("spathes", gridToGeometry(shape, stops([0, green], [0.32, c.clone().lerp(green, 0.12)], [1, c])), petalMaterial(0, 0.38));
  });
  const spadix = new THREE.CapsuleGeometry(0.036, 0.5, 6, 12);
  spadix.translate(0, 0.32, 0);
  const spadices = plant.part("spadices", spadix, solidSurface({ color: 0xf6c832, roughness: 0.9, glow: 0.5 }));
  for (const stem of stems) {
    const frame = frameAt(vector(stem.headPosition), vector(stem.headDirection), plant.between(-0.5, 0.5));
    const size = CALLA_HEIGHT_M * plant.between(0.86, 1.1);
    const pose = standing(new THREE.Vector3(0, -size * 0.04, 0), UP, size);
    const rolled = new THREE.Vector3(size * 0.42, size * 0.94, size * 0.42);
    spathes.pick(stem.colorSeed).add(within(frame, pose), { bud: within(frame, { ...pose, scale: rolled }), color: vary(plant, 0.06) });
    spadices.add(within(frame, pose), { bud: within(frame, smaller(pose, 0.7)) });
  }
  return plant.finish(o.vaseBaseRadiusM);
}
