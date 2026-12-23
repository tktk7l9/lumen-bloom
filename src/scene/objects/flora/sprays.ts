import * as THREE from "three";
import { type BouquetOptions, layoutBouquet } from "../../../engine/geometry/flowerLayout";
import { sprayLayout } from "../../../engine/geometry/spray";
import { solidSurface } from "../surfaces";
import { type Blossom, createBlossoms } from "./blossom";
import { LEAF_SHAPES, fadeFrom, greenStem, leafPart, petalMaterial } from "./parts";
import { gradient, merged, painted, petalGeometry } from "./petalGeometry";
import {
  type FloraOptions,
  Plant,
  UP,
  across,
  addLeaves,
  bow,
  frameAt,
  petalPose,
  smaller,
  standing,
  stemCurve,
  toward,
  vary,
  vector,
} from "./plant";

// Airy plants whose stems divide again and again and carry something small
// at every end: gypsophila, golden lace, burnet, and spray chrysanthemums.

interface Forks {
  /** How often a shoot divides, and into how many. */
  levels: number;
  splits: readonly [min: number, max: number];
  /** Length of the first shoots; each next level is `shrink` times as long. */
  lengthM: number;
  shrink: number;
  angleDeg: number;
  /** Pull upward, which levels the ends off. */
  lift: number;
  radiusM: number;
}

/** Divide a shoot until the last level and call `onEnd` at every end. */
function fork(
  plant: Plant,
  o: Forks,
  material: THREE.Material,
  from: THREE.Vector3,
  heading: THREE.Vector3,
  onEnd: (at: THREE.Vector3, along: THREE.Vector3) => void,
  level = 0,
): void {
  const count = Math.round(plant.between(...o.splits));
  const phase = plant.rand() * 6;
  const length = o.lengthM * o.shrink ** level;
  const angle = o.angleDeg * THREE.MathUtils.DEG2RAD;
  for (let k = 0; k < count; k++) {
    // One shoot carries on, the others leave it sideways.
    const open = k === 0 ? angle * 0.25 : angle * plant.between(0.7, 1.25);
    const side = across(heading, phase + (k / count) * Math.PI * 2);
    const leaving = heading.clone().multiplyScalar(Math.cos(open)).addScaledVector(side, Math.sin(open));
    leaving.y += o.lift;
    leaving.normalize();
    const to = from.clone().addScaledVector(leaving, length * plant.between(0.7, 1.2));
    const radius = o.radiusM * 0.72 ** level;
    plant.twig(bow(from, toward(heading, leaving, 0.6), to), radius, material, { rows: 4, sides: 4, tipM: radius * 0.8 });
    if (level + 1 < o.levels) fork(plant, o, material, to, leaving, onEnd, level + 1);
    else onEnd(to, leaving);
  }
}

const color = (hex: number): THREE.Color => new THREE.Color(hex);

// ------------------------------------------------------------- gypsophila

export function createKasumisou(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: 0.034, leaves: [0, 1], elevationDeg: [40, 80], freeLengthScale: 1.05 });
  const stemMaterial = greenStem(0x8aa870);
  const petal = petalGeometry({ width: 0.62, base: 0.3, widest: 0.7, tip: 0.5, blunt: 0.4, bend: { end: 0.4 }, wrap: 0.5, rows: 3, cols: 2 }, gradient(0xe6ead2, o.paletteHex[0]));
  // Five petals, then two smaller rings standing up inside them.
  const rings = [
    { count: 6, tiltDeg: 12, lengthM: 1 },
    { count: 5, tiltDeg: 40, lengthM: 0.8 },
    { count: 4, tiltDeg: 66, lengthM: 0.6 },
  ];
  const flower = merged([
    ...rings.flatMap((ring, r) =>
      Array.from({ length: ring.count }, (_, k): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
        petal,
        petalPose({ azimuthRad: ((k + r * 0.5) / ring.count) * Math.PI * 2, tiltDeg: ring.tiltDeg, lengthM: ring.lengthM, radiusM: 0.05 }),
      ]),
    ),
    [painted(new THREE.SphereGeometry(0.3, 5, 4), 0xa9bd7a), standing(new THREE.Vector3(0, -0.22, 0), UP, 1)],
  ]);
  const flowers = plant.part("flowers", flower, petalMaterial(0, 0.7));
  const buds = plant.part("buds", new THREE.SphereGeometry(1, 6, 5), solidSurface({ color: 0xdfe6c4, roughness: 0.6, glow: 0.5 }));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.lance, width: 0.12 }, 0x86a678);
  const forks: Forks = { levels: 3, splits: [3, 4], lengthM: 0.038, shrink: 0.68, angleDeg: 40, lift: 0.12, radiusM: 0.0007 };

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0012, stemMaterial, 0.0008);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.03, liftDeg: 30 });
    fork(plant, forks, stemMaterial, vector(stem.headPosition), vector(stem.headDirection), (at, along) => {
      if (plant.rand() < 0.2) {
        const size = 0.0013 * plant.between(0.7, 1.1);
        buds.add(standing(at, along, new THREE.Vector3(size, size * 1.25, size)));
        return;
      }
      const facing = toward(along, new THREE.Vector3(plant.between(-1, 1), plant.between(-0.2, 1), plant.between(-0.4, 1)), 0.4);
      const pose = { ...frameAt(at, facing, plant.rand() * 6), scale: new THREE.Vector3().setScalar(0.005 * plant.between(0.72, 1.15)) };
      flowers.add(pose, { bud: smaller(pose, 0.4), shedAt: 0.3 + plant.rand(), color: vary(plant, 0.08) });
    });
  }
  plant.shed({ part: flowers, count: 40, sizeM: 0.0036 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ------------------------------------------------------------ golden lace

export function createOminaeshi(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: 0.036, leaves: [1, 2], elevationDeg: [62, 86], droopScale: 0.4, freeLengthScale: 1.35 });
  const stemMaterial = greenStem(0xa8b04a);
  const petal = petalGeometry({ width: 0.8, base: 0.3, widest: 0.6, tip: 0.5, bend: { end: 0.4 }, rows: 2, cols: 2 }, gradient(color(o.paletteHex[0]).multiplyScalar(0.8).getHex(), o.paletteHex[0]));
  const flower = merged(
    Array.from({ length: 5 }, (_, k): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      petal,
      petalPose({ azimuthRad: (k / 5) * Math.PI * 2, tiltDeg: 24, lengthM: 1, radiusM: 0.05 }),
    ]),
  );
  const flowers = plant.part("flowers", flower, petalMaterial(0, 0.7));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.lance, waves: { count: 4, depth: 0.03 } }, 0x7a9a4a);
  const forks: Forks = { levels: 3, splits: [3, 3], lengthM: 0.036, shrink: 0.62, angleDeg: 44, lift: 0.5, radiusM: 0.0008 };

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0015, stemMaterial, 0.001);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.05, liftDeg: 30 });
    fork(plant, forks, stemMaterial, vector(stem.headPosition), vector(stem.headDirection), (at, along) => {
      for (let k = 0; k < 9; k++) {
        const side = across(along, (k / 8) * Math.PI * 2 + plant.rand());
        const reach = k === 0 ? 0 : 0.0052;
        const to = at.clone().addScaledVector(side, reach).addScaledVector(along, plant.between(0.001, 0.0024));
        const pose = { ...frameAt(to, toward(UP, side, plant.between(0, 0.35)), plant.rand() * 6), scale: new THREE.Vector3().setScalar(0.0032 * plant.between(0.8, 1.15)) };
        flowers.add(pose, { bud: smaller(pose, 0.4), shedAt: 0.3 + plant.rand(), color: vary(plant, 0.25) });
      }
    });
  }
  plant.shed({ part: flowers, count: 60, sizeM: 0.002 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ----------------------------------------------------------------- burnet

export function createWaremokou(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: 0.026, leaves: [0, 1], elevationDeg: [64, 88], droopScale: 0.35, freeLengthScale: 1.5 });
  const stemMaterial = greenStem(0x7f8a4e);
  const grains: Array<[THREE.BufferGeometry, ReturnType<typeof standing>]> = [];
  const grain = new THREE.SphereGeometry(1, 5, 4);
  const [dark, light = dark] = o.paletteHex;
  const mix = new THREE.Color();
  // An egg-shaped head of tightly packed florets, one unit tall.
  for (let k = 0; k < 74; k++) {
    const y = 1 - ((k + 0.5) / 74) * 2;
    const ring = Math.sqrt(1 - y * y);
    const out = new THREE.Vector3(Math.cos(k * 2.399963) * ring, y, Math.sin(k * 2.399963) * ring);
    mix.set(dark).lerp(color(light), (k % 5) / 4).multiplyScalar(y > 0.75 ? 0.75 : 1);
    grains.push([painted(grain.clone(), mix.getHex()), standing(new THREE.Vector3(out.x * 0.3, 0.5 + out.y * 0.46, out.z * 0.3), out, 0.075)]);
  }
  const heads = plant.part("heads", merged(grains), solidSurface({ vertexColors: true, roughness: 0.85, glow: 0.35 }));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.oval, width: 0.42 }, 0x6d9052);
  const forks: Forks = { levels: 2, splits: [2, 2], lengthM: 0.062, shrink: 0.7, angleDeg: 27, lift: 0.22, radiusM: 0.0008 };

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0012, stemMaterial, 0.0009);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.026, liftDeg: 30 });
    fork(plant, forks, stemMaterial, vector(stem.headPosition), vector(stem.headDirection), (at, along) => {
      const tall = plant.between(0.011, 0.02);
      const pose = standing(at, along, new THREE.Vector3(tall * 0.62 + 0.0035, tall, tall * 0.62 + 0.0035));
      heads.add(pose, { bud: smaller(pose, 0.5), color: vary(plant, 0.4) });
    });
  }
  return plant.finish(o.vaseBaseRadiusM);
}

// --------------------------------------------------- spray chrysanthemums

const SMALL_MUM: Blossom = {
  radiusM: 0.0145,
  petal: { width: 0.3, base: 0.5, widest: 0.62, tip: 0.5, blunt: 0.25, wrap: 0.8, bend: { start: 0.05, end: 0.1 }, rows: 5, cols: 3 },
  paint: (c) => fadeFrom(c.clone().lerp(color(0xf2ecc8), 0.3), c, 0.4, 1.08),
  whorls: [
    { count: 17, tiltDeg: 3, length: 0.84 },
    { count: 15, tiltDeg: 17, length: 0.76, turn: 0.5, heightM: 0.0006 },
    { count: 11, tiltDeg: 36, length: 0.56, turn: 0.2, heightM: 0.0012 },
  ],
  attach: 0.16,
  budCenter: 0.65,
  tiltJitterDeg: 12,
  disc: { radiusM: 0.0036, domeM: 0.0016, florets: 34, centerHex: 0xb9b83a, rimHex: 0xe6c234, tall: 1.4 },
  calyx: { radiusM: 0.003, depthM: 0.0034, hex: 0x86a45a },
};

export function createKogiku(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const layout: Partial<BouquetOptions> = { headRadiusM: 0.034, leaves: [3, 4], elevationDeg: [44, 78], droopScale: 0.6 };
  const stems = layoutBouquet({ ...o, ...layout });
  const stemMaterial = greenStem(0x7f9c56);
  const blossoms = createBlossoms(plant, SMALL_MUM, o.paletteHex);
  const leaves = leafPart(plant, { ...LEAF_SHAPES.oval, width: 0.64, waves: { count: 3.5, depth: 0.045 } }, 0x5c8448);

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0018, stemMaterial);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.042, liftDeg: 24 });
    const top = frameAt(vector(stem.headPosition), vector(stem.headDirection));
    const at = (p: readonly [number, number, number]): THREE.Vector3 => vector(p).applyQuaternion(top.quaternion).add(top.position);
    const heads = sprayLayout({
      shoots: 6,
      seed: o.seed + Math.floor(stem.colorSeed * 9973),
      spanM: 0.05,
      reachM: 0.036,
      sagM: 0.012,
      headRadiusM: { min: 0.0125, max: 0.0165 },
      budFraction: 0.18,
    });
    for (const head of heads) {
      plant.twig(new THREE.CatmullRomCurve3(head.pedicel.map(at)), 0.0009, stemMaterial);
      const facing = vector(head.facing).applyQuaternion(top.quaternion);
      // The bunch faces the room like the larger flowers do.
      facing.z += 0.35;
      const frame = frameAt(at(head.pedicel[3]), facing, plant.rand() * 6);
      blossoms.add(frame, { radiusM: head.headRadiusM, colorSeed: stem.colorSeed, open: head.bud ? 0.25 : plant.between(0.82, 1) });
    }
  }
  for (const part of blossoms.petals()) plant.shed({ part, count: 12, sizeM: 0.011 });
  return plant.finish(o.vaseBaseRadiusM);
}
