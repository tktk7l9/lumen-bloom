import * as THREE from "three";
import { layoutBouquet } from "../../../engine/geometry/flowerLayout";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { phyllotaxis } from "../../../engine/geometry/phyllotaxis";
import { solidSurface } from "../surfaces";
import { type Blossom, createBlossoms } from "./blossom";
import { fadeFrom, greenStem, leafPart } from "./parts";
import { gradient, merged, painted, petalGeometry } from "./petalGeometry";
import {
  type FloraOptions,
  type Frame,
  type Part,
  Plant,
  UP,
  addLeaves,
  frameAt,
  petalPose,
  smaller,
  standing,
  stemCurve,
  vary,
  vector,
  within,
} from "./plant";

// Sunflowers. The face is what people know them by, so it is built floret by
// floret: closed ones in the middle, open ones with forked stigmas around
// them, in the spiral the seeds follow later.

const RADIUS_M = 0.076;
const DISC_M = 0.031;
const FLORETS = 760;
/** Share of the disc radius beyond which the florets have opened. */
const OPEN_FROM = 0.7;
/** The head is this thick; the stem ends at its back. */
const HEAD_DEPTH_M = 0.0165;

const RAYS: Blossom = {
  radiusM: RADIUS_M,
  petal: { width: 0.34, base: 0.4, widest: 0.42, tip: 0.72, wrap: { base: 0.8, tip: 0.2 }, bend: { start: -0.06, end: 0.42, power: 2.2 }, rows: 12, cols: 6 },
  paint: (c) => fadeFrom(new THREE.Color(0xe89a0c), c, 0.35, 1.06),
  ruffle: 1.1,
  whorls: [
    { count: 21, tiltDeg: 6, length: 0.62, heightM: -0.001 },
    { count: 19, tiltDeg: 17, length: 0.58, turn: 0.5, heightM: 0.001 },
    { count: 9, tiltDeg: 30, length: 0.5, turn: 0.2, heightM: 0.0028 },
  ],
  attach: 0.385,
  budCenter: 1,
  tiltJitterDeg: 21,
};

const HEART_LEAF: PetalShapeOptions = {
  width: 0.8,
  base: 0.6,
  widest: 0.2,
  tip: 1.05,
  stalk: 0.24,
  fold: 0.35,
  wrap: -0.3,
  bend: { start: -0.35, end: 1.35, power: 1.1 },
  waves: { count: 3.4, depth: 0.045 },
  rows: 20,
  cols: 12,
};

/** Bracts behind the head: three rows, each more folded back than the last. */
const BRACTS = [
  { count: 17, tiltDeg: -3, radius: 0.99, heightM: -0.001, lengthM: 0.03 },
  { count: 15, tiltDeg: -24, radius: 0.86, heightM: -0.0065, lengthM: 0.029 },
  { count: 12, tiltDeg: -43, radius: 0.6, heightM: -0.0115, lengthM: 0.026 },
];

/** Height of the face at `r` (0 center, 1 rim): a dimple, a swelling, a rounded edge. */
const faceHeight = (r: number): number =>
  0.0062 +
  0.0042 * Math.sin(Math.min(1, r * 1.08) * Math.PI * 0.92) -
  0.003 * (1 - THREE.MathUtils.smoothstep(r, 0, 0.45)) -
  0.0075 * THREE.MathUtils.smoothstep(r, 0.86, 1.02);

/** An open floret: a tube with five spread tips, and the forked stigma over it. */
function openFloret(): THREE.BufferGeometry {
  const at = (y: number): THREE.Vector3 => new THREE.Vector3(0, y, 0);
  const tube = new THREE.CylinderGeometry(0.00062, 0.00044, 0.0042, 6, 1, true);
  const lobe = petalGeometry(
    { width: 0.7, base: 0.7, widest: 0.3, tip: 0.8, bend: { end: 0.9 }, rows: 2, cols: 2 },
    gradient(0xc88a1c, 0xeab43a),
  );
  const stigma = new THREE.CylinderGeometry(0.00014, 0.00014, 0.0024, 4, 1);
  const lean = (side: number): THREE.Vector3 => new THREE.Vector3(side, 0.7, 0).normalize();
  return merged([
    [painted(tube, 0xb0741a), standing(at(0.0021), UP, 1)],
    ...Array.from({ length: 5 }, (_, k): [THREE.BufferGeometry, ReturnType<typeof petalPose>] => [
      lobe,
      petalPose({ azimuthRad: (k / 5) * Math.PI * 2, tiltDeg: 48, lengthM: 0.0016, radiusM: 0.00055, heightM: 0.0042 }),
    ]),
    [painted(stigma, 0xc08a2a), standing(at(0.0048), UP, 1)],
    ...[-1, 1].map((side): [THREE.BufferGeometry, ReturnType<typeof standing>] => [
      painted(stigma.clone(), 0xd8a43a),
      standing(at(0.006).addScaledVector(lean(side), 0.0008), lean(side), new THREE.Vector3(1, 0.7, 1)),
    ]),
  ]);
}

function createFaces(plant: Plant): { add(frame: Frame, scale: number): void } {
  const surface = solidSurface({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const profile = Array.from({ length: 16 }, (_, i) => new THREE.Vector2(Math.max(1e-4, (i / 15) * DISC_M), faceHeight(i / 15) - 0.0022));
  const bed = plant.part("disc-beds", new THREE.LatheGeometry(profile, 36), solidSurface({ color: 0x2c2012, roughness: 0.9, side: THREE.DoubleSide }));
  const closed = plant.part("closed-florets", painted(new THREE.SphereGeometry(1, 6, 5), 0xffffff), surface);
  const open = plant.part("open-florets", openFloret(), surface);
  const green = new THREE.Color(0x504a1c);
  const brown = new THREE.Color(0x3a2411);
  const amber = new THREE.Color(0x7a4a16);

  return {
    add(frame, scale) {
      bed.add(within(frame, standing(new THREE.Vector3(), UP, scale)));
      for (const [x, z] of phyllotaxis(FLORETS, DISC_M)) {
        const r = Math.hypot(x, z) / DISC_M;
        const slope = (faceHeight(r + 0.02) - faceHeight(r - 0.02)) / (0.04 * DISC_M);
        const outward = new THREE.Vector3(x, 0, z).normalize();
        const up = UP.clone().addScaledVector(outward, -slope).normalize();
        up.addScaledVector(outward, 0.7 * THREE.MathUtils.smoothstep(r, 0.8, 1)).normalize();
        const at = new THREE.Vector3(x, faceHeight(r), z).multiplyScalar(scale);
        if (r > OPEN_FROM + 0.05 * plant.rand()) {
          const height = scale * plant.between(0.75, 1.15);
          const pose = standing(at, up, new THREE.Vector3(scale * 1.1, height, scale * 1.1));
          pose.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, plant.rand() * 6.28));
          open.add(within(frame, pose), { bud: within(frame, smaller(pose, 0.5)), color: vary(plant, 0.4) });
          continue;
        }
        const size = DISC_M * (0.027 + 0.012 * r) * plant.between(0.9, 1.1) * scale;
        const color = green.clone().lerp(brown, THREE.MathUtils.smoothstep(r, 0.1, 0.42));
        color.lerp(amber, THREE.MathUtils.smoothstep(r, 0.48, 0.74) * plant.between(0.5, 1));
        const pose = standing(at, up, new THREE.Vector3(size, size * (1.7 + 0.8 * r), size));
        closed.add(within(frame, pose), { color: color.multiply(vary(plant, 0.35)) });
      }
    },
  };
}

function createBacks(plant: Plant): { add(frame: Frame, scale: number): void } {
  const cup = [
    [0.0046, -HEAD_DEPTH_M],
    [0.0085, -0.015],
    [DISC_M * 0.55, -0.0118],
    [DISC_M * 0.86, -0.0072],
    [DISC_M, -0.0015],
    [DISC_M * 0.97, 0.0035],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const cups = plant.part("receptacles", new THREE.LatheGeometry(cup, 30), greenStem(0x7a9450));
  const bracts: Part = leafPart(
    plant,
    { width: 0.46, base: 0.75, widest: 0.3, tip: 1.5, wrap: 0.4, bend: { start: 0, end: 0.7, power: 1.6 }, rows: 10, cols: 4 },
    0x7c9a4a,
  );
  return {
    add(frame, scale) {
      cups.add(within(frame, standing(new THREE.Vector3(), UP, scale)));
      for (const row of BRACTS) {
        for (let k = 0; k < row.count; k++) {
          const pose = petalPose({
            azimuthRad: ((k + plant.rand() * 0.7) / row.count) * Math.PI * 2,
            tiltDeg: row.tiltDeg + plant.between(-9, 9),
            lengthM: row.lengthM * scale * plant.between(0.8, 1.2),
            radiusM: DISC_M * row.radius * scale,
            heightM: row.heightM * scale,
          });
          bracts.add(within(frame, pose), { color: vary(plant, 0.3) });
        }
      }
    },
  };
}

export function createSunflowers(o: FloraOptions): THREE.Group {
  const plant = new Plant(o.seed);
  const stems = layoutBouquet({ ...o, headRadiusM: RADIUS_M, leaves: [1, 1], elevationDeg: [0, 20], freeLengthScale: 1.55 });
  const rays = createBlossoms(plant, RAYS, [0xffcb1e]);
  const faces = createFaces(plant);
  const backs = createBacks(plant);
  const leaves = leafPart(plant, HEART_LEAF, 0x4f7c30);
  const stemMaterial = greenStem(0x7f9f4a);

  for (const stem of stems) {
    const curve = stemCurve(stem);
    plant.stem(curve, 0.0046, stemMaterial, 0.0042);
    addLeaves(plant, leaves, curve, stem.leaves, { lengthM: 0.1, liftDeg: 20 });
    const facing = vector(stem.headDirection);
    const scale = stem.headRadiusM / RADIUS_M;
    const frame = frameAt(
      vector(stem.headPosition).addScaledVector(facing, HEAD_DEPTH_M * scale),
      facing,
      plant.rand() * Math.PI,
    );
    rays.add(frame, { radiusM: stem.headRadiusM });
    faces.add(frame, scale);
    backs.add(frame, scale);
  }
  for (const part of rays.petals()) plant.shed({ part, count: stems.length * 7, sizeM: RADIUS_M * 0.6 });
  return plant.finish(o.vaseBaseRadiusM);
}
