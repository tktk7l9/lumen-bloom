import * as THREE from "three";
import { corollaShape } from "../../../engine/geometry/corolla";
import { type BouquetOptions, layoutBouquet } from "../../../engine/geometry/flowerLayout";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { petalSurface, solidSurface } from "../surfaces";
import { type Blossom, createBlossoms } from "./blossom";
import { LEAF_SHAPES, addBlades, bladePart, fadeFrom, greenStem, leafPart, petalMaterial } from "./parts";
import { gradient, gridToGeometry, merged, petalGeometry, stops } from "./petalGeometry";
import {
  type FloraOptions,
  Plant,
  UP,
  across,
  addLeaves,
  bow,
  frameAt,
  nodesAlong,
  perColor,
  petalPose,
  shareAt,
  smaller,
  standing,
  stemCurve,
  toward,
  vary,
  vector,
} from "./plant";

// Flowers set one above the other along the top of a stem, from lavender to
// gladiolus, and the bells and lanterns that sit at the nodes of theirs.

const color = (hex: number): THREE.Color => new THREE.Color(hex);
const DOWN = new THREE.Vector3(0, -1, 0);
const ROOM = new THREE.Vector3(0, 0, 1);

/** Stems of a plant that carries its flowers along them rather than on top. */
function spikes(o: FloraOptions, layout: Partial<BouquetOptions>, radiusM: number, hex: number, tipM = radiusM * 0.6) {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, ...layout });
  const material = greenStem(hex);
  const curves = stems.map(stemCurve);
  for (const curve of curves) plant.stem(curve, radiusM, material, tipM);
  return { plant, stems, curves, material };
}

/** Share of the curve at which its last `lengthM` metres begin. */
const lastPart = (curve: THREE.Curve<THREE.Vector3>, lengthM: number): number => 1 - lengthM / curve.getLength();

// --------------------------------------------------------------- lavender

export function createLavender(o: FloraOptions): THREE.Group {
  const { plant, stems, curves } = spikes(o, { headRadiusM: 0.013, leaves: [1, 2], elevationDeg: [66, 90], droopScale: 0.4, freeLengthScale: 1.4 }, 0.0009, 0x93a87a);
  const calyx = (c: THREE.Color): THREE.BufferGeometry =>
    gridToGeometry(
      corollaShape({ profile: [[0.1, 0], [0.2, 0.25], [0.22, 0.7], [0.17, 1]], ribs: { count: 6, depth: 0.12 }, rows: 3, cols: 8 }),
      stops([0, color(0x8b9478)], [0.45, c.clone().lerp(color(0x8b8494), 0.35)], [1, c.clone().multiplyScalar(0.8)]),
    );
  const lobe = petalGeometry({ width: 0.9, base: 0.4, widest: 0.6, tip: 0.5, bend: { start: 0, end: 0.7 }, rows: 3, cols: 2 }, gradient(0xffffff, 0xffffff));
  // Two lobes stand up, three hang down.
  const corolla = merged(
    [80, 122, 205, 270, 335].map((deg): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      lobe,
      petalPose({ azimuthRad: (deg * Math.PI) / 180, tiltDeg: 24, lengthM: 1, radiusM: 0.1 }),
    ]),
  );
  const calyxes = perColor(o.paletteHex, (c) => plant.part("calyxes", calyx(c), petalMaterial(0, 0.8)));
  const flowers = plant.part("corollas", corolla, petalMaterial(0, 0.6));
  const leaves = leafPart(plant, { width: 0.09, base: 0.7, widest: 0.5, tip: 0.7, wrap: -0.8, bend: { start: -0.1, end: 0.5 }, rows: 8, cols: 3 }, 0x93a786);

  stems.forEach((stem, i) => {
    const curve = curves[i];
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.036, liftDeg: 52 });
    const part = calyxes.pick(stem.colorSeed);
    const bright = color(o.paletteHex[Math.floor(stem.colorSeed * o.paletteHex.length)]).multiplyScalar(1.25);
    const lengthM = plant.between(0.036, 0.05);
    const from = lastPart(curve, lengthM);
    const rings = 7;
    for (let r = 0; r < rings; r++) {
      const share = r / (rings - 1);
      // The lowest ring often sits by itself, a little way down.
      const t = r === 0 ? from - 0.012 / curve.getLength() : from + (1 - from) * share;
      const count = share > 0.8 ? 5 : 8;
      for (const node of nodesAlong(curve, { count, from: t, to: t, phase: r * 0.7, turnRad: (Math.PI * 2) / count })) {
        const facing = toward(node.along, node.out, 0.58 - 0.34 * share);
        const size = 0.0062 * (1 - 0.3 * share) * plant.between(0.85, 1.15);
        const at = node.at.clone().addScaledVector(node.along, plant.between(-0.0012, 0.0012));
        const pose = standing(at, facing, size);
        part.add(pose, { bud: smaller(pose, 0.6), color: vary(plant, 0.35) });
        if (plant.rand() > 0.36) continue;
        const open = { ...frameAt(at.clone().addScaledVector(facing, size * 0.95), facing, plant.rand() * 6), scale: new THREE.Vector3().setScalar(0.0032) };
        flowers.add(open, { bud: smaller(open, 0.2), shedAt: plant.rand() * 1.2, color: bright.clone().multiply(vary(plant, 0.15)) });
      }
    }
  });
  plant.shed({ part: flowers, count: 40, sizeM: 0.003, tints: o.paletteHex.map(color) });
  return plant.finish(o.vaseBaseRadiusM);
}

// --------------------------------------------------------- grape hyacinth

export function createMuscari(o: FloraOptions): THREE.Group {
  const { plant, stems, curves } = spikes(o, { headRadiusM: 0.016, leaves: [0, 0], elevationDeg: [70, 90], droopScale: 0.35, freeLengthScale: 0.95 }, 0.0021, 0x8a9a62);
  const urn = corollaShape({ profile: [[0.12, 0], [0.36, 0.2], [0.42, 0.55], [0.25, 0.9], [0.29, 1]], lobes: { count: 6, depth: 0.04 }, rows: 7, cols: 12 });
  const bells = perColor(o.paletteHex, (c) =>
    plant.part("bells", gridToGeometry(urn, stops([0, c.clone().multiplyScalar(0.8)], [0.6, c], [0.88, c], [0.96, color(0xe9ecf8)])), petalMaterial(0, 0.5)),
  );
  const blades = bladePart(plant, { width: 0.05, base: 0.85, widest: 0.5, tip: 0.8, wrap: 1.4, bend: { start: 0.05, end: 1, power: 1.7 }, rows: 14, cols: 4 }, 0x6f9a55, 0.5);
  stems.forEach((stem, i) => {
    const curve = curves[i];
    const part = bells.pick(stem.colorSeed);
    const count = 44;
    const lengthM = plant.between(0.034, 0.044);
    for (const node of nodesAlong(curve, { count, from: lastPart(curve, lengthM), to: 1, phase: plant.rand() * 6 })) {
      // Bells hang at the foot of the spike and still point up at its top.
      const facing = node.out.clone().addScaledVector(node.along, -0.5 + 1.9 * node.share ** 1.6).normalize();
      const size = 0.0068 * (1 - 0.52 * node.share ** 1.5) * plant.between(0.9, 1.1);
      const at = node.at.clone().addScaledVector(node.out, 0.0028 * (1 - 0.6 * node.share));
      const pose = standing(at, facing, size);
      part.add(pose, { bud: smaller(pose, 0.55), shedAt: 0.5 + plant.rand(), color: vary(plant, 0.25).multiplyScalar(1 + 0.4 * node.share ** 3) });
    }
  });
  addBlades(plant, blades, { count: 9, lengthM: 0.13, rimYM: o.vaseRimYM, neckRadiusM: o.vaseNeckRadiusM, leanDeg: [12, 44] });
  for (const part of bells.made()) plant.shed({ part, count: 12, sizeM: 0.006 });
  return plant.finish(o.vaseBaseRadiusM);
}

// --------------------------------------------------------------- hyacinth

const HYACINTH: Blossom = {
  radiusM: 0.0135,
  petal: { width: 0.34, base: 0.75, widest: 0.4, tip: 0.75, wrap: 0.9, bend: { start: -0.15, end: 2.7, power: 1.9 }, rows: 9, cols: 4 },
  paint: (c) => (s, t, out) =>
    out.copy(c).lerp(c.clone().multiplyScalar(0.66), 0.65 * Math.exp(-(s * s) / 0.05) * t).lerp(color(0xffffff), 0.12 * (1 - t)),
  ruffle: 0.5,
  roughness: 0.42,
  whorls: [{ count: 6, tiltDeg: 74, length: 1.5 }],
  attach: 0.16,
  tiltJitterDeg: 10,
};

export function createHyacinths(o: FloraOptions): THREE.Group {
  const { plant, stems, curves, material } = spikes(o, { headRadiusM: 0.033, leaves: [0, 0], elevationDeg: [72, 90], droopScale: 0.25, freeLengthScale: 1.05 }, 0.0056, 0x93ae62, 0.0034);
  const blossoms = createBlossoms(plant, HYACINTH, o.paletteHex);
  const blades = bladePart(plant, { width: 0.13, base: 0.8, widest: 0.45, tip: 0.8, wrap: 1.5, bend: { start: 0.05, end: 0.55, power: 1.6 }, rows: 14, cols: 6 }, 0x6b9a50, 0.42);
  stems.forEach((stem, i) => {
    const curve = curves[i];
    for (const node of nodesAlong(curve, { count: 34, from: lastPart(curve, 0.088), to: 0.995, phase: plant.rand() * 6 })) {
      const leaving = toward(node.out, node.along, 0.16 + 0.5 * node.share ** 2);
      const base = node.at.clone().addScaledVector(leaving, 0.0075);
      plant.twig(bow(node.at, node.along, base), 0.0011, material, { rows: 3 });
      const open = 1 - 0.55 * THREE.MathUtils.smoothstep(node.share, 0.82, 1);
      blossoms.add(frameAt(base, leaving, plant.rand() * 6), {
        radiusM: HYACINTH.radiusM * (1 - 0.28 * node.share ** 2) * plant.between(0.9, 1.08),
        colorSeed: stem.colorSeed,
        open,
        shedAt: 0.4 + plant.rand(),
      });
    }
  });
  addBlades(plant, blades, { count: 6, lengthM: 0.13, rimYM: o.vaseRimYM, neckRadiusM: o.vaseNeckRadiusM, leanDeg: [16, 40] });
  for (const part of blossoms.petals()) plant.shed({ part, count: 10, sizeM: 0.016 });
  return plant.finish(o.vaseBaseRadiusM);
}

// -------------------------------------------------------------- gladiolus

const GLADIOLUS: Blossom = {
  radiusM: 0.041,
  petal: { width: 0.72, base: 0.3, widest: 0.6, tip: 0.66, wrap: { base: 1.6, tip: 0.2 }, bend: { start: -0.12, end: 0.95, power: 1.6 }, waves: { count: 2.4, depth: 0.035 }, rows: 13, cols: 10 },
  paint: (c) => fadeFrom(c.clone().lerp(color(0xfaf0d2), 0.7), c, 0.42, 1.05),
  ruffle: 1.3,
  whorls: [
    { count: 3, tiltDeg: 42, length: 1.12, width: 0.86 },
    { count: 3, tiltDeg: 46, length: 1.05, turn: 0.5, heightM: 0.0006 },
  ],
  attach: 0.05,
  tiltJitterDeg: 9,
  stamens: { count: 3, lengthM: 0.022, spreadDeg: [2, 12], radiusM: [0.0005, 0.001], antherM: 0.0032, filamentHex: 0xf2e6e0, antherHex: 0x8a6a9a, threadM: 0.0005 },
};

export function createGladiolus(o: FloraOptions): THREE.Group {
  const { plant, stems, curves } = spikes(o, { headRadiusM: 0.04, leaves: [0, 0], elevationDeg: [62, 82], droopScale: 0.3, freeLengthScale: 2.35 }, 0.0042, 0x86a457, 0.0018);
  const blossoms = createBlossoms(plant, GLADIOLUS, o.paletteHex);
  const bracts = bladePart(plant, { width: 0.42, base: 0.9, widest: 0.25, tip: 1.2, wrap: 2, bend: { start: -0.1, end: 0.3 }, rows: 9, cols: 6 }, 0x86a85a, 0.55);
  const blades = bladePart(plant, { width: 0.075, base: 0.9, widest: 0.4, tip: 1.1, fold: 0.5, bend: { end: 0.3 }, rows: 14, cols: 4 }, 0x679450, 0.5);
  stems.forEach((stem, i) => {
    const curve = curves[i];
    const count = 12;
    for (const node of nodesAlong(curve, { count, from: Math.max(lastPart(curve, 0.24), shareAt(curve, o.vaseRimYM + 0.035)), to: 0.995 })) {
      // Two ranks that lean toward the light, the lowest open first.
      const k = Math.round(node.share * (count - 1));
      const side = new THREE.Vector3(k % 2 ? 1 : -1, 0, plant.between(0.9, 1.5)).normalize();
      const facing = toward(side, node.along, 0.24 + 0.4 * node.share);
      const open = THREE.MathUtils.smoothstep(1 - node.share, 0.22, 0.6);
      const spathe = standing(node.at, toward(node.along, side, 0.4), 0.042 * (1 - 0.5 * node.share));
      bracts.add(spathe, { color: vary(plant, 0.25) });
      if (node.share > 0.78) continue;
      blossoms.add(frameAt(node.at.clone().addScaledVector(facing, 0.016), facing, plant.rand() * 6), {
        radiusM: GLADIOLUS.radiusM * (1 - 0.42 * node.share) * plant.between(0.92, 1.05),
        colorSeed: stem.colorSeed,
        open,
      });
    }
  });
  addBlades(plant, blades, { count: 5, lengthM: 0.24, rimYM: o.vaseRimYM, neckRadiusM: o.vaseNeckRadiusM, leanDeg: [4, 18] });
  for (const part of blossoms.petals()) plant.shed({ part, count: 4, sizeM: 0.038 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ---------------------------------------------------------------- gentian

export function createRindou(o: FloraOptions): THREE.Group {
  const { plant, stems, curves, material } = spikes(o, { headRadiusM: 0.034, leaves: [0, 0], elevationDeg: [64, 86], droopScale: 0.4, freeLengthScale: 1.45 }, 0.0023, 0x84904e, 0.0016);
  const bell = corollaShape({
    profile: [[0.09, 0], [0.13, 0.2], [0.17, 0.45], [0.21, 0.66], [0.27, 0.84], [0.4, 1]],
    lobes: { count: 5, depth: 0.16, pointed: true },
    ribs: { count: 5, depth: 0.1 },
    rows: 16,
    cols: 40,
  });
  const bells = perColor(o.paletteHex, (c) => {
    // Pale and speckled with green outside, deep blue at the points.
    const body = stops([0, color(0xb9c08a)], [0.3, c.clone().lerp(color(0xdfe2ea), 0.45)], [0.62, c], [1, c.clone().multiplyScalar(0.85)]);
    return plant.part("bells", gridToGeometry(bell, body), petalMaterial(0, 0.55));
  });
  const leaves = leafPart(plant, { ...LEAF_SHAPES.lance, width: 0.27 }, 0x5f8a42, 0.5);
  stems.forEach((stem, i) => {
    const curve = curves[i];
    const part = bells.pick(stem.colorSeed);
    // Pairs of leaves at every node, flowers in the upper three.
    const nodes = 7;
    for (const node of nodesAlong(curve, { count: nodes, from: lastPart(curve, 0.13), to: 0.99, phase: plant.rand() * 6, turnRad: Math.PI / 2 })) {
      for (const side of [1, -1]) {
        const out = node.out.clone().multiplyScalar(side);
        const along = toward(out, node.along, 0.34);
        const pose = { ...frameAt(node.at, along), scale: new THREE.Vector3().setScalar(0.056 * (1 - 0.25 * node.share) * plant.between(0.85, 1.1)) };
        pose.quaternion.copy(facingUp(along, node.along));
        leaves.add(pose, { bud: smaller(pose, 0.6), color: vary(plant, 0.3) });
      }
      const top = node.share === 1;
      if (node.share < 0.6) continue;
      const count = top ? 4 : 2;
      for (let k = 0; k < count; k++) {
        const side = across(node.along, (k / count) * Math.PI * 2 + plant.rand());
        const facing = toward(node.along, side, top && k === 0 ? 0.06 : plant.between(0.22, 0.42));
        facing.z += 0.12;
        facing.normalize();
        const base = node.at.clone().addScaledVector(facing, 0.007);
        plant.twig(bow(node.at, facing, base), 0.0012, material, { rows: 2 });
        const size = 0.047 * plant.between(0.8, 1.06);
        const pose = { ...frameAt(base, facing, plant.rand() * 6), scale: new THREE.Vector3(size, size, size) };
        part.add(pose, { bud: { ...pose, scale: new THREE.Vector3(size * 0.5, size * 0.85, size * 0.5) }, color: vary(plant, 0.16) });
      }
    }
  });
  for (const part of bells.made()) plant.shed({ part, count: 3, sizeM: 0.03 });
  return plant.finish(o.vaseBaseRadiusM);
}

/** Rotation of a leaf that points along `y` and shows its upper side toward `up`. */
function facingUp(y: THREE.Vector3, up: THREE.Vector3): THREE.Quaternion {
  const z = up.clone().addScaledVector(y, -up.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
}

// -------------------------------------------------------- Chinese lantern

export function createHozuki(o: FloraOptions): THREE.Group {
  const { plant, stems, curves, material } = spikes(o, { headRadiusM: 0.036, leaves: [0, 0], elevationDeg: [48, 78], droopScale: 0.7, freeLengthScale: 1.9 }, 0.0026, 0xa3a45a, 0.0014);
  const shape = corollaShape({
    profile: [[0.08, 0], [0.42, 0.06], [0.72, 0.32], [0.78, 0.62], [0.56, 0.98], [0.24, 1.28], [0.03, 1.5]],
    ribs: { count: 5, depth: 0.13 },
    rows: 18,
    cols: 40,
  });
  const husk = color(o.paletteHex[0]);
  // Five ridges and a net of veins between them, darker than the paper.
  const veins = husk.clone().multiplyScalar(0.55);
  const husks = plant.part(
    "husks",
    gridToGeometry(shape, (s, t, out) => {
      const ridge = Math.max(0, Math.cos(s * Math.PI * 5)) ** 14;
      const between = Math.max(0, Math.cos(s * Math.PI * 15)) ** 20 * 0.5;
      const net = Math.max(0, Math.sin(t * 34 + Math.cos(s * Math.PI * 10) * 2.4)) ** 10 * 0.35;
      out.copy(husk).lerp(color(0xf59a2e), 0.28 * (1 - t)).lerp(veins, Math.min(1, ridge * 0.6 + between + net));
      out.lerp(color(0xa9b05a), 1 - THREE.MathUtils.smoothstep(t, 0, 0.05));
    }),
    petalSurface({ vertexColors: true, roughness: 0.7, ruffle: 0 }),
  );
  const berries = plant.part("berries", new THREE.SphereGeometry(1, 12, 9), solidSurface({ color: 0xd2421a, roughness: 0.35, glow: 0.5 }));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.oval, width: 0.62, waves: { count: 3, depth: 0.03 } }, 0x7c9a48);
  stems.forEach((_, i) => {
    const curve = curves[i];
    const count = 6;
    for (const node of nodesAlong(curve, { count, from: Math.max(lastPart(curve, 0.2), shareAt(curve, o.vaseRimYM + 0.045)), to: 0.97, phase: plant.rand() * 6 })) {
      const size = 0.0235 * (1 - 0.3 * node.share) * plant.between(0.88, 1.12);
      const out = node.out.clone().setY(0).normalize();
      const hang = node.at.clone().addScaledVector(out, 0.012).add(new THREE.Vector3(0, -0.012, 0));
      plant.twig(bow(node.at, toward(out, UP, 0.5), hang), 0.0009, material, { rows: 6 });
      const facing = DOWN.clone().addScaledVector(out, plant.between(0.02, 0.3)).normalize();
      const pose = { ...frameAt(hang, facing, plant.rand() * 6), scale: new THREE.Vector3(size, size, size) };
      husks.add(pose, { bud: smaller(pose, 0.55), color: vary(plant, 0.22) });
      berries.add(standing(hang.clone().addScaledVector(facing, size * 0.62), facing, size * 0.3));
      if (node.share < 0.55) continue;
      const along = toward(out.clone().negate(), UP, 0.3);
      const leaf = { position: node.at.clone(), quaternion: facingUp(along, UP), scale: new THREE.Vector3().setScalar(0.05 * plant.between(0.8, 1.1)) };
      leaves.add(leaf, { bud: smaller(leaf, 0.6), shedAt: 0.3 + plant.rand(), color: vary(plant, 0.3) });
    }
  });
  plant.shed({ part: leaves, count: 5, sizeM: 0.045 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ---------------------------------------------------------- morning glory

const ASAGAO_RADIUS_M = 0.036;

const IVY_LEAF: PetalShapeOptions = { width: 0.86, base: 0.66, widest: 0.24, tip: 1.1, stalk: 0.26, fold: 0.3, bend: { start: -0.4, end: 1.2 }, rows: 16, cols: 10 };

export function createAsagao(o: FloraOptions): THREE.Group {
  const { plant, stems, curves, material } = spikes(o, { headRadiusM: ASAGAO_RADIUS_M, leaves: [2, 3], elevationDeg: [-4, 30], freeLengthScale: 1.2 }, 0.0013, 0x8fae5c);
  const funnel = corollaShape({
    profile: [[0.07, 0], [0.09, 0.35], [0.13, 0.7], [0.27, 1.02], [0.58, 1.24], [0.88, 1.33], [1.02, 1.32]],
    lobes: { count: 5, depth: 0.045 },
    ribs: { count: 5, depth: 0.012 },
    frill: { count: 10, depth: 0.014 },
    rows: 18,
    cols: 60,
  });
  const flowers = perColor(o.paletteHex, (c) => {
    const white = color(0xf8f4fa);
    const ray = c.clone().multiplyScalar(0.72);
    return plant.part(
      "funnels",
      gridToGeometry(funnel, (s, t, out) => {
        // White tube, five deeper rays up the folds, a narrow white rim.
        const fold = Math.max(0, Math.cos(s * Math.PI * 5)) ** 8;
        out.copy(c).lerp(ray, fold * 0.7);
        out.lerp(white, 1 - THREE.MathUtils.smoothstep(t, 0.42, 0.62));
        out.lerp(white, 0.75 * THREE.MathUtils.smoothstep(t, 0.95, 0.985));
      }),
      petalMaterial(0, 0.62),
    );
  });
  const furled = gridToGeometry(
    corollaShape({ profile: [[0.05, 0], [0.09, 0.4], [0.13, 0.75], [0.1, 1.05], [0.01, 1.35]], ribs: { count: 5, depth: 0.2 }, twist: 4.4, rows: 18, cols: 20 }),
    stops([0, color(0xeef0d8)], [0.5, color(0xefe6f2)], [1, color(o.paletteHex[0]).lerp(color(0xefe6f2), 0.25)]),
  );
  const buds = plant.part("buds", furled, petalMaterial(0, 0.6));
  const sepals = leafPart(plant, { ...LEAF_SHAPES.lance, width: 0.2, bend: { end: 0.4 }, rows: 6, cols: 3 }, 0x86a85a);
  const leaves = leafPart(plant, IVY_LEAF, 0x6a9a48);

  const cup = (at: THREE.Vector3, facing: THREE.Vector3): void => {
    const frame = frameAt(at, facing);
    for (let k = 0; k < 5; k++) {
      const pose = petalPose({ azimuthRad: (k / 5) * Math.PI * 2, tiltDeg: 74, lengthM: 0.015, radiusM: 0.002 });
      sepals.add({
        position: pose.position.applyQuaternion(frame.quaternion).add(at),
        quaternion: frame.quaternion.clone().multiply(pose.quaternion),
        scale: pose.scale,
      });
    }
  };
  stems.forEach((stem, i) => {
    const curve = curves[i];
    const facing = vector(stem.headDirection);
    const base = vector(stem.headPosition);
    const pose = { ...frameAt(base, facing, plant.rand() * 6), scale: new THREE.Vector3().setScalar(stem.headRadiusM) };
    flowers.pick(stem.colorSeed).add(pose, {
      bud: { ...pose, scale: new THREE.Vector3(0.24, 0.8, 0.24).multiplyScalar(stem.headRadiusM) },
      shedAt: 0.2 + plant.rand() * 0.8,
      color: vary(plant, 0.1),
    });
    cup(base, facing);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.066, liftDeg: 16 });
    const [node] = nodesAlong(curve, { count: 1, from: 0.84, to: 0.84, phase: plant.rand() * 6 });
    const leaving = toward(node.out, UP, 0.5);
    const end = node.at.clone().addScaledVector(leaving, 0.024);
    plant.twig(bow(node.at, node.along, end), 0.0009, material);
    buds.add(standing(end, toward(leaving, UP, 0.4), 0.026 * plant.between(0.8, 1.1)));
    cup(end, toward(leaving, UP, 0.4));
    plant.twig(tendril(node.at, toward(node.out.negate(), ROOM, 0.3)), 0.00045, material, { rows: 60, sides: 4 });
  });
  for (const part of flowers.made()) plant.shed({ part, count: 1, sizeM: 0.02 });
  return plant.finish(o.vaseBaseRadiusM);
}

/** The curled thread a climber holds on with. */
function tendril(from: THREE.Vector3, along: THREE.Vector3): THREE.Curve<THREE.Vector3> {
  const u = across(along, 0);
  const v = across(along, Math.PI / 2);
  const points = Array.from({ length: 40 }, (_, k) => {
    const t = k / 39;
    const radius = 0.005 * THREE.MathUtils.smoothstep(t, 0.25, 0.6) * (1 - 0.5 * t);
    return from
      .clone()
      .addScaledVector(along, 0.05 * t)
      .addScaledVector(u, radius * Math.cos(t * 26))
      .addScaledVector(v, radius * Math.sin(t * 26))
      .add(new THREE.Vector3(0, 0.012 * Math.sin(t * 3), 0));
  });
  return new THREE.CatmullRomCurve3(points);
}

// ----------------------------------------------------------- pampas grass

/** Seed with the fan of silky hairs at its foot that makes the plume shine. */
function spikelet(hex: number): THREE.BufferGeometry {
  const hair = petalGeometry({ width: 0.022, base: 1, widest: 0.2, tip: 1, bend: { end: 0.5 }, rows: 2, cols: 2 }, gradient(0xf4ead4, 0xfffaf0));
  const seed = petalGeometry({ width: 0.12, base: 0.5, widest: 0.4, tip: 1, wrap: 1, rows: 3, cols: 2 }, gradient(0x9a7a4a, hex));
  return merged([
    [seed, petalPose({ azimuthRad: 0, tiltDeg: 90, lengthM: 0.55 })],
    ...Array.from({ length: 7 }, (_, k): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      hair,
      petalPose({ azimuthRad: k * 2.4, tiltDeg: 38 + (k % 3) * 14, lengthM: 0.8 + (k % 2) * 0.25 }),
    ]),
  ]);
}

export function createSusuki(o: FloraOptions): THREE.Group {
  const { plant, stems, curves, material } = spikes(o, { headRadiusM: 0.022, leaves: [1, 1], elevationDeg: [62, 84], droopScale: 0.35, freeLengthScale: 2 }, 0.0017, 0xb9ad6a, 0.0009);
  const spikelets = perColor(o.paletteHex, (c) => plant.part("spikelets", spikelet(c.getHex()), petalMaterial(0, 0.55)));
  const blades = bladePart(plant, { width: 0.032, base: 0.9, widest: 0.4, tip: 1.1, fold: 0.5, bend: { start: 0.05, end: 1.7, power: 1.8 }, rows: 22, cols: 3 }, 0x9aa85c, 0.55);
  stems.forEach((stem, i) => {
    const curve = curves[i];
    const part = spikelets.pick(stem.colorSeed);
    addLeaves(plant, blades, curve, stem.leaves, { lengthM: 0.26, liftDeg: 66 });
    // Every plume droops to one side, as if the wind had just passed.
    const wind = new THREE.Vector3(stem.headDirection[0] >= 0 ? 1 : -1, 0, plant.between(-0.2, 0.5)).normalize();
    const strands = 13;
    for (const node of nodesAlong(curve, { count: strands, from: lastPart(curve, 0.05), to: 1, phase: plant.rand() * 6 })) {
      const lengthM = 0.125 * plant.between(0.75, 1.1) * (1 - 0.2 * node.share);
      const leaving = node.along.clone().addScaledVector(node.out, 0.22).addScaledVector(wind, 0.25).normalize();
      const end = node.at.clone().addScaledVector(leaving, lengthM * 0.86).addScaledVector(wind, lengthM * 0.42).add(new THREE.Vector3(0, -lengthM * 0.2, 0));
      const strand = bow(node.at, leaving, end);
      plant.twig(strand, 0.0004, material, { rows: 10, sides: 3 });
      for (const seat of nodesAlong(strand, { count: 34, from: 0.08, to: 1, phase: plant.rand() * 6, turnRad: 2.2 })) {
        const pose = { ...frameAt(seat.at, toward(seat.along, seat.out, 0.26), plant.rand() * 6), scale: new THREE.Vector3().setScalar(0.0088 * plant.between(0.8, 1.15)) };
        part.add(pose, { bud: smaller(pose, 0.45), shedAt: 0.3 + plant.rand() * 1.4, color: vary(plant, 0.2) });
      }
    }
  });
  for (const part of spikelets.made()) plant.shed({ part, count: 30, sizeM: 0.008 });
  return plant.finish(o.vaseBaseRadiusM);
}
