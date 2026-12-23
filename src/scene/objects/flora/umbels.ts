import * as THREE from "three";
import { type BouquetOptions, layoutBouquet } from "../../../engine/geometry/flowerLayout";
import { GOLDEN_ANGLE_RAD } from "../../../engine/geometry/phyllotaxis";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { orientedPose } from "../bloomRig";
import { solidSurface } from "../surfaces";
import { type Blossom, createBlossoms } from "./blossom";
import { LEAF_SHAPES, fadeFrom, greenStem, leafPart, petalMaterial } from "./parts";
import { type Paint, gradient, merged, painted, petalGeometry } from "./petalGeometry";
import {
  type FloraOptions,
  type Frame,
  Plant,
  UP,
  addLeaves,
  bow,
  closedPose,
  frameAt,
  nodesAlong,
  perColor,
  petalPose,
  smaller,
  standing,
  stemCurve,
  toward,
  vary,
  vector,
  within,
} from "./plant";

// Heads made of many small flowers: the ball of a hydrangea or an ornamental
// onion, the yellow raceme of rapeseed, and the red spider lily, whose
// flowers all look outward from the top of a bare stalk.

const color = (hex: number): THREE.Color => new THREE.Color(hex);

/** Evenly spread directions over a ball, from the top down to `toDeg` from it. */
function directions(count: number, toDeg: number): THREE.Vector3[] {
  const lowest = Math.cos(toDeg * THREE.MathUtils.DEG2RAD);
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - ((i + 0.5) / count) * (1 - lowest);
    const ring = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(i * GOLDEN_ANGLE_RAD) * ring, y, Math.sin(i * GOLDEN_ANGLE_RAD) * ring);
  });
}

/** Thin straight stalks from the middle of a head to its flowers. */
function createStalks(plant: Plant, hex: number, radiusM: number): { add(frame: Frame, from: THREE.Vector3, to: THREE.Vector3): void } {
  const stalk = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
  stalk.translate(0, 0.5, 0);
  const stalks = plant.part("stalks", stalk, greenStem(hex));
  return {
    add(frame, from, to) {
      const pose = standing(from, to.clone().sub(from), new THREE.Vector3(radiusM, from.distanceTo(to), radiusM));
      stalks.add(within(frame, pose));
    },
  };
}

// ------------------------------------------------------------- hydrangeas

interface MopHead {
  layout: Partial<BouquetOptions>;
  floretM: number;
  florets: number;
  sepal: PetalShapeOptions;
  paint: (c: THREE.Color) => Paint;
}

const HYDRANGEAS = {
  macrophylla: {
    layout: { headRadiusM: 0.062, elevationDeg: [26, 62], leaves: [2, 3] },
    floretM: 0.0145,
    florets: 112,
    sepal: { width: 0.98, base: 0.2, widest: 0.58, tip: 0.6, bend: { start: -0.1, end: 0.35 }, wrap: 0.35, rows: 5, cols: 5 },
    paint: (c) => fadeFrom(c.clone().lerp(color(0xf2f3e6), 0.65), c, 0.45, 1.1),
  },
  annabelle: {
    layout: { headRadiusM: 0.07, elevationDeg: [22, 58], leaves: [2, 2] },
    floretM: 0.0098,
    florets: 230,
    sepal: { width: 0.96, base: 0.25, widest: 0.55, tip: 0.55, bend: { start: 0, end: 0.3 }, wrap: 0.3, rows: 4, cols: 4 },
    paint: (c) => fadeFrom(color(0xcfdfa0), c, 0.5, 1.03),
  },
} satisfies Record<string, MopHead>;

export function createHydrangeas(o: FloraOptions, form: keyof typeof HYDRANGEAS): THREE.Group {
  const style: MopHead = HYDRANGEAS[form];
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, ...style.layout });
  const stemMaterial = greenStem(0x7f9550);
  const material = petalMaterial(1, 0.6);
  const sepals = perColor(o.paletteHex, (c) => plant.part("sepals", petalGeometry(style.sepal, style.paint(c)), material));
  const beads = plant.part("beads", new THREE.SphereGeometry(1, 6, 4), solidSurface({ color: 0xe6ecd8, roughness: 0.6 }));
  const leaves = leafPart(plant, { ...LEAF_SHAPES.oval, width: 0.66, waves: { count: 6, depth: 0.018 }, rows: 18, cols: 12 }, 0x5b8a3c, 0.5);
  const stalks = createStalks(plant, 0xa9bd86, 0.0006);

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0036, stemMaterial);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.105, liftDeg: 18 });
    const facing = vector(stem.headDirection);
    const radius = stem.headRadiusM - style.floretM * 0.35;
    const head = frameAt(vector(stem.headPosition).addScaledVector(facing, radius * 0.45), facing);
    const base = new THREE.Vector3(0, -radius * 0.45, 0);
    directions(style.florets, 122).forEach((direction, i) => {
      // The ball is uneven: florets stand at different heights and lean about.
      const reach = radius * plant.between(0.86, 1.03);
      const at = direction.clone().multiplyScalar(reach);
      at.y *= 0.86;
      const lean = new THREE.Vector3(plant.between(-1, 1), plant.between(-1, 1), plant.between(-1, 1));
      const floret = frameAt(at, direction.clone().addScaledVector(lean, 0.3), plant.rand() * 6);
      if (i % 5 === 0) stalks.add(head, base, at);
      const part = sepals.pick((stem.colorSeed + plant.between(0, 0.24)) % 1);
      const size = style.floretM * plant.between(0.86, 1.12);
      const tint = vary(plant, 0.22);
      const shedAt = 0.3 + plant.rand();
      for (let k = 0; k < 4; k++) {
        const place = { azimuthRad: (k + plant.between(-0.08, 0.08)) * (Math.PI / 2), tiltDeg: plant.between(2, 20), lengthM: size, radiusM: size * 0.04, heightM: (k % 2) * 0.0004 };
        part.add(within(head, within(floret, petalPose(place))), {
          bud: within(head, within(floret, closedPose(place, 60))),
          shedAt,
          color: tint,
        });
      }
      const bead = standing(new THREE.Vector3(0, 0.0007, 0), UP, style.floretM * 0.105);
      beads.add(within(head, within(floret, bead)), { shedAt });
    });
  }
  for (const part of sepals.made()) plant.shed({ part, count: 14, sizeM: style.floretM });
  return plant.finish(o.vaseBaseRadiusM);
}

// ------------------------------------------------------- ornamental onion

/** A small star of narrow petals around a green ovary, one unit in radius. */
function star(petals: number, shape: PetalShapeOptions, paint: Paint, tiltDeg: number, middleHex: number): THREE.BufferGeometry {
  const petal = petalGeometry(shape, paint);
  return merged([
    ...Array.from({ length: petals }, (_, k): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      petal,
      petalPose({ azimuthRad: (k / petals) * Math.PI * 2, tiltDeg, lengthM: 1, radiusM: 0.06 }),
    ]),
    [painted(new THREE.SphereGeometry(0.2, 5, 4), middleHex), standing(new THREE.Vector3(0, 0.12, 0), UP, 1)],
  ]);
}

export function createAlliums(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: 0.044, leaves: [0, 0], elevationDeg: [64, 86], droopScale: 0.25, freeLengthScale: 1.9 });
  const stemMaterial = greenStem(0x93a95e);
  const material = petalMaterial(0, 0.55);
  const stars = perColor(o.paletteHex, (c) =>
    plant.part("florets", star(6, { width: 0.3, base: 0.7, widest: 0.35, tip: 1, bend: { end: 0.4 }, wrap: 0.4, rows: 3, cols: 2 }, fadeFrom(c.clone().multiplyScalar(0.75), c, 0.4, 1.15), 22, 0x7f8f4a), material),
  );
  const stalks = createStalks(plant, 0x9aa070, 0.00035);
  for (const stem of stems) {
    plant.stem(stemCurve(stem), 0.0038, stemMaterial);
    const facing = vector(stem.headDirection);
    const radius = stem.headRadiusM;
    const head = frameAt(vector(stem.headPosition).addScaledVector(facing, radius * 0.9), facing);
    const base = new THREE.Vector3(0, -radius * 0.12, 0);
    const part = stars.pick(stem.colorSeed);
    for (const direction of directions(300, 164)) {
      const at = direction.clone().multiplyScalar(radius * plant.between(0.88, 1.03));
      stalks.add(head, base, at);
      const pose = frameAt(at, direction, plant.rand() * 6);
      const open = { ...pose, scale: new THREE.Vector3().setScalar(0.0066 * plant.between(0.85, 1.15)) };
      part.add(within(head, open), {
        bud: within(head, { ...smaller(open, 0.35), position: at.clone().multiplyScalar(0.7) }),
        shedAt: 0.4 + plant.rand(),
        color: vary(plant, 0.35),
      });
    }
  }
  for (const part of stars.made()) plant.shed({ part, count: 22, sizeM: 0.006 });
  return plant.finish(o.vaseBaseRadiusM);
}

// --------------------------------------------------------------- rapeseed

export function createNanohana(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: 0.026, leaves: [2, 3], elevationDeg: [58, 84], droopScale: 0.6, freeLengthScale: 1.25 });
  const stemMaterial = greenStem(0x9dba6a);
  const material = petalMaterial(0.8, 0.6);
  const petals = perColor(o.paletteHex, (c) =>
    plant.part("petals", petalGeometry({ width: 0.8, base: 0.18, widest: 0.68, tip: 0.5, bend: { start: -0.5, end: 0.7 }, wrap: 0.3, rows: 5, cols: 4 }, gradient(c.clone().multiplyScalar(0.8).getHex(), c.getHex())), material),
  );
  const buds = plant.part("buds", new THREE.SphereGeometry(1, 7, 6), solidSurface({ color: 0xffffff, roughness: 0.6, glow: 0.5 }));
  const leaves = leafPart(plant, { width: 0.36, base: 0.85, widest: 0.25, tip: 1.05, fold: 0.4, wrap: -0.2, bend: { start: -0.1, end: 1.1 }, waves: { count: 4, depth: 0.03 }, rows: 14, cols: 8 }, 0x86a96c);
  const stalks = createStalks(plant, 0xa9c070, 0.00045);
  const world: Frame = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0021, stemMaterial, 0.0014);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.07, liftDeg: 34 });
    const part = petals.pick(stem.colorSeed);
    const length = curve.getLength();
    const count = 26;
    for (const node of nodesAlong(curve, { count, from: 1 - 0.05 / length, to: 1, phase: plant.rand() * 6 })) {
      // Open flowers ring the shoot; they end about level with the buds on top.
      const leaving = toward(node.along, node.out, 0.62 - 0.3 * node.share);
      const end = node.at.clone().addScaledVector(leaving, THREE.MathUtils.lerp(0.026, 0.008, node.share));
      end.y += 0.006 * (1 - node.share);
      stalks.add(world, node.at, end);
      if (node.share > 0.66) {
        const size = 0.0021 * plant.between(0.8, 1.15);
        buds.add(standing(end, leaving, new THREE.Vector3(size, size * 1.7, size)), { color: color(node.share > 0.85 ? 0xa9b84a : 0xd6cc3a).multiply(vary(plant, 0.2)) });
        continue;
      }
      const flower = frameAt(end, toward(leaving, UP, 0.25), plant.rand() * 6);
      const shedAt = plant.rand() * 1.3;
      const tint = vary(plant, 0.14);
      for (let k = 0; k < 4; k++) {
        // The four petals of a crucifer stand in an X rather than a cross.
        const place = { azimuthRad: k * (Math.PI / 2) + (k % 2 ? 0.16 : -0.16), tiltDeg: plant.between(14, 30), lengthM: 0.0092 * plant.between(0.9, 1.1), radiusM: 0.0006 };
        part.add(within(flower, petalPose(place)), { bud: within(flower, closedPose(place)), shedAt, color: tint });
      }
      const middle = standing(new THREE.Vector3(0, 0.002, 0), UP, new THREE.Vector3(0.0011, 0.0024, 0.0011));
      buds.add(within(flower, middle), { color: color(0xdcc83a) });
    }
  }
  for (const part of petals.made()) plant.shed({ part, count: 26, sizeM: 0.0085 });
  return plant.finish(o.vaseBaseRadiusM);
}

// ----------------------------------------------- red spider lily, nerine

interface SpiderLily {
  blossom: Blossom;
  florets: number;
  /** Length of the florets' stalks and of the stamens that arch out of them. */
  stalkM: number;
  stamenM: number;
  antherHex: number;
}

const SPIDER_LILIES = {
  higanbana: {
    blossom: {
      radiusM: 0.028,
      petal: { width: 0.13, base: 0.6, widest: 0.5, tip: 0.9, wrap: -0.5, bend: { start: -0.15, end: 3.5, power: 1.35 }, waves: { count: 5, depth: 0.022 }, rows: 16, cols: 4 },
      paint: (c) => fadeFrom(c.clone().multiplyScalar(0.75), c, 0.3, 1.12),
      ruffle: 1.4,
      whorls: [{ count: 6, tiltDeg: 64, length: 1.55 }],
      attach: 0.06,
      tiltJitterDeg: 16,
      calyx: { radiusM: 0.0026, depthM: 0.007, hex: 0x8a8a4a },
    },
    florets: 7,
    stalkM: 0.01,
    stamenM: 0.074,
    antherHex: 0xb8502a,
  },
  nerine: {
    blossom: {
      radiusM: 0.027,
      petal: { width: 0.2, base: 0.5, widest: 0.55, tip: 0.85, wrap: -0.3, bend: { start: -0.1, end: 1.9, power: 1.6 }, waves: { count: 4, depth: 0.03 }, rows: 14, cols: 5 },
      paint: (c) => (s, t, out) => out.copy(c).lerp(c.clone().multiplyScalar(0.7), 0.6 * Math.exp(-(s * s) / 0.04)).lerp(color(0xfbe3ec), 0.18 * t),
      ruffle: 1.2,
      whorls: [{ count: 6, tiltDeg: 52, length: 1.3 }],
      attach: 0.06,
      tiltJitterDeg: 16,
      calyx: { radiusM: 0.0024, depthM: 0.006, hex: 0x9aa862 },
    },
    florets: 9,
    stalkM: 0.026,
    stamenM: 0.036,
    antherHex: 0x7a3a52,
  },
} satisfies Record<string, SpiderLily>;

/** Where the stamens go, one unit long: straight out of the flower (+Y), then up (+Z). */
const STAMEN_ARC = new THREE.CubicBezierCurve3(
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, 0.45, -0.1),
  new THREE.Vector3(0, 0.85, 0),
  new THREE.Vector3(0, 0.9, 0.46),
);

export function createSpiderLilies(o: FloraOptions, form: keyof typeof SPIDER_LILIES): THREE.Group {
  const style: SpiderLily = SPIDER_LILIES[form];
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: form === "nerine" ? 0.055 : 0.06, leaves: [0, 0], elevationDeg: [66, 86], droopScale: 0.25, freeLengthScale: 1.55 });
  const stemMaterial = greenStem(0x7f9a50);
  const blossoms = createBlossoms(plant, style.blossom, o.paletteHex);
  const threads = perColor(o.paletteHex, (c) => {
    const thread = new THREE.TubeGeometry(STAMEN_ARC, 14, 0.0052, 4);
    return plant.part("filaments", thread, solidSurface({ color: c.clone().multiplyScalar(1.05), roughness: 0.55, glow: 0.7 }));
  });
  const anthers = plant.part("anthers", new THREE.SphereGeometry(1, 6, 5), solidSurface({ color: style.antherHex, roughness: 0.85 }));

  for (const stem of stems) {
    plant.stem(stemCurve(stem), 0.0034, stemMaterial);
    const top = vector(stem.headPosition);
    const axis = vector(stem.headDirection);
    const thread = threads.pick(stem.colorSeed);
    const phase = plant.rand() * 6;
    for (let k = 0; k < style.florets; k++) {
      const turn = phase + (k / style.florets) * Math.PI * 2 + plant.between(-0.15, 0.15);
      const side = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
      const facing = toward(side, axis, form === "nerine" ? 0.42 : 0.24);
      const base = top.clone().addScaledVector(toward(side, axis, 0.5), style.stalkM);
      plant.twig(bow(top, axis, base), 0.0013, stemMaterial);
      base.addScaledVector(facing, 0.006);
      blossoms.add(frameAt(base, facing, plant.rand() * 6), { radiusM: style.blossom.radiusM * plant.between(0.9, 1.08), colorSeed: stem.colorSeed });
      for (let j = 0; j < 7; j++) {
        const spread = new THREE.Vector3(plant.between(-1, 1), plant.between(-1, 1), plant.between(-1, 1));
        const along = facing.clone().addScaledVector(spread, 0.26).normalize();
        const pose = orientedPose(base, along, axis, style.stamenM * plant.between(0.86, 1.08));
        const shedAt = 0.35 + plant.rand();
        thread.add(pose, { bud: smaller(pose, 0.25), shedAt });
        const end = (p: typeof pose): THREE.Vector3 => STAMEN_ARC.getPoint(1).multiply(p.scale).applyQuaternion(p.quaternion).add(p.position);
        const anther = standing(end(pose), along, new THREE.Vector3(0.0009, 0.002, 0.0009));
        anthers.add(anther, { bud: { ...anther, position: end(smaller(pose, 0.25)) }, shedAt });
      }
    }
  }
  for (const part of blossoms.petals()) plant.shed({ part, count: 12, sizeM: 0.034 });
  return plant.finish(o.vaseBaseRadiusM);
}
