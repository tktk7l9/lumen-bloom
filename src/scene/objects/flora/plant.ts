import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LeafLayout, StemLayout } from "../../../engine/geometry/flowerLayout";
import { mulberry32 } from "../../../engine/geometry/prng";
import { type InstancePose, addAnimatedInstances, addFloorDebris, attachBloomCycle, orientedPose } from "../bloomRig";
import { createStem, stemGeometry } from "../surfaces";
import { GOLDEN_ANGLE_RAD } from "../../../engine/geometry/phyllotaxis";

// What all flower builders have in common. A builder decides on a few parts
// (a petal, a leaf, an anther), then places copies of them all over the
// plant; the copies of one part become one instanced mesh. Builders work in
// real metres.

/** The vase and the catalog entry, as every flower builder gets them. */
export interface FloraOptions {
  paletteHex: readonly number[];
  stemCount: number;
  seed: number;
  vaseRimYM: number;
  vaseNeckRadiusM: number;
  vaseBaseRadiusM: number;
}

export const UP: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
/** `shedAt` of parts that stay on the plant all week. */
export const NEVER = 2;

const RADIANS = Math.PI / 180;
/** Closed buds: petals this steep, this close to the axis, this short. */
const BUD = { tiltDeg: 84, radius: 0.3, length: 0.45, width: 0.6 };
const FURLED_LEAF = 0.55;
const FACE_FROM = 0.78;

export interface PlaceOptions {
  /** Pose while the flower is still closed; the same as the open one by default. */
  bud?: InstancePose;
  /** When in the week's shedding it falls, 0–1; it stays by default. */
  shedAt?: number;
  /** Multiplies the colors of the part. */
  color?: THREE.Color;
}

interface Copy extends PlaceOptions {
  open: InstancePose;
}

export class Part {
  private readonly copies: Copy[] = [];
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly name: string;

  constructor(name: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    this.name = name;
    this.geometry = geometry;
    this.material = material;
  }

  get size(): number {
    return this.copies.length;
  }

  add(open: InstancePose, options: PlaceOptions = {}): void {
    this.copies.push({ open, ...options });
  }

  build(group: THREE.Group): ReturnType<typeof addAnimatedInstances> {
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.copies.length);
    mesh.name = this.name;
    if (this.copies.some((c) => c.color)) {
      const white = new THREE.Color(1, 1, 1);
      this.copies.forEach((c, i) => mesh.setColorAt(i, c.color ?? white));
    }
    group.add(mesh);
    return addAnimatedInstances(
      mesh,
      this.copies.map((c) => c.open),
      this.copies.map((c) => c.bud ?? c.open),
      this.copies.map((c) => c.shedAt ?? NEVER),
    );
  }
}

export interface Litter {
  part: Pick<Part, "geometry" | "material">;
  count: number;
  sizeM: number;
  tints?: readonly THREE.Color[];
}

export class Plant {
  readonly rand: () => number;
  private readonly group = new THREE.Group();
  private readonly parts: Part[] = [];
  private readonly litter: Litter[] = [];
  private readonly twigs = new Map<THREE.Material, THREE.BufferGeometry[]>();

  constructor(seed: number) {
    this.rand = mulberry32(seed + 601);
  }

  part(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): Part {
    const part = new Part(name, geometry, material);
    this.parts.push(part);
    return part;
  }

  /** Random number between `from` and `to`. */
  between(from: number, to: number): number {
    return from + (to - from) * this.rand();
  }

  stem(
    curve: THREE.Curve<THREE.Vector3>,
    radiusM: number,
    material: THREE.MeshStandardMaterial,
    tipRadiusM = radiusM * 0.86,
  ): void {
    this.group.add(createStem(curve, radiusM, material, tipRadiusM));
  }

  /** A thin side stem. All of one material end up in one mesh. */
  twig(
    curve: THREE.Curve<THREE.Vector3>,
    radiusM: number,
    material: THREE.Material,
    { tipM = radiusM * 0.7, rows = 8, sides = 5 } = {},
  ): void {
    const known = this.twigs.get(material) ?? [];
    known.push(stemGeometry(curve, radiusM, tipM, rows, sides));
    this.twigs.set(material, known);
  }

  /** What lies on the table around the vase once the flowers shed. */
  shed(litter: Litter): void {
    this.litter.push(litter);
  }

  finish(vaseBaseRadiusM: number): THREE.Group {
    for (const [material, geometries] of this.twigs) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.name = "twigs";
      this.group.add(mesh);
    }
    const elements = this.parts.filter((part) => part.size > 0).map((part) => part.build(this.group));
    for (const { part, count, sizeM, tints } of this.litter) {
      elements.push(
        addFloorDebris(this.group, {
          geometry: part.geometry,
          material: part.material,
          count,
          sizeM,
          radiusM: { min: vaseBaseRadiusM * 1.15, max: vaseBaseRadiusM * 3.6 },
          rand: this.rand,
          tints,
        }),
      );
    }
    attachBloomCycle(this.group, elements);
    return this.group;
  }
}

export const vector = ([x, y, z]: readonly [number, number, number]): THREE.Vector3 =>
  new THREE.Vector3(x, y, z);

export function stemCurve(stem: StemLayout): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(stem.controlPoints.map(vector), false, "centripetal");
}

/** Curve that leaves `from` in one direction and bends over to `to`. */
export function bow(from: THREE.Vector3, leaving: THREE.Vector3, to: THREE.Vector3): THREE.Curve<THREE.Vector3> {
  const middle = from.clone().addScaledVector(leaving, from.distanceTo(to) * 0.5);
  return new THREE.QuadraticBezierCurve3(from, middle, to);
}

export interface Node {
  at: THREE.Vector3;
  along: THREE.Vector3;
  /** Away from the stem. */
  out: THREE.Vector3;
  /** 0 at the first node, 1 at the last. */
  share: number;
}

/** Places along a stem, each turned against the one before, as flowers and leaves sit on it. */
export function nodesAlong(
  curve: THREE.Curve<THREE.Vector3>,
  o: { count: number; from: number; to: number; phase?: number; turnRad?: number },
): Node[] {
  return Array.from({ length: o.count }, (_, k) => {
    const share = o.count > 1 ? k / (o.count - 1) : 0;
    const t = Math.min(1, o.from + (o.to - o.from) * share);
    const along = curve.getTangentAt(t);
    return { at: curve.getPointAt(t), along, out: across(along, (o.phase ?? 0) + k * (o.turnRad ?? GOLDEN_ANGLE_RAD)), share };
  });
}

/** Share of a rising curve at which it reaches the height `y`. */
export function shareAt(curve: THREE.Curve<THREE.Vector3>, y: number): number {
  let share = 0;
  while (share < 1 && curve.getPointAt(share).y < y) share += 0.02;
  return Math.min(1, share);
}

/** Direction at a right angle to `axis`, turned by `angle` around it. */
export function across(axis: THREE.Vector3, angle: number): THREE.Vector3 {
  const side = new THREE.Vector3(1, 0, 0);
  if (Math.abs(axis.x) > 0.9) side.set(0, 0, 1);
  side.addScaledVector(axis, -side.dot(axis)).normalize();
  return side.applyAxisAngle(axis, angle);
}

/** Between two directions: `share` 0 is `a`, 1 is `b`. */
export const toward = (a: THREE.Vector3, b: THREE.Vector3, share: number): THREE.Vector3 =>
  a.clone().lerp(b, share).normalize();

/** The pose of a bud or a young leaf: the same thing, smaller. */
export const smaller = (pose: InstancePose, share: number): InstancePose => ({
  ...pose,
  scale: pose.scale.clone().multiplyScalar(share),
});

/**
 * One part per palette color, made when a flower of that color comes up.
 * Petals carry their own coloring (pale bases, dark veins), so it cannot be
 * left to a tint per copy.
 */
export function perColor(
  paletteHex: readonly number[],
  make: (color: THREE.Color, index: number) => Part,
): { pick(seed: number): Part; made(): Part[] } {
  const parts: Part[] = [];
  return {
    pick(seed) {
      const i = Math.floor(seed * paletteHex.length);
      parts[i] ??= make(new THREE.Color(paletteHex[i]), i);
      return parts[i];
    },
    made: () => parts.filter(Boolean),
  };
}

/** Tint for one copy: a little lighter or darker, warmer or cooler than the next. */
export function vary(plant: Plant, amount: number): THREE.Color {
  const light = 1 + (plant.rand() - 0.5) * amount;
  const warm = (plant.rand() - 0.5) * amount * 0.4;
  return new THREE.Color(light * (1 + warm), light, light * (1 - warm));
}

/** A flower head's own frame: +Y is where it looks. */
export interface Frame {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export function frameAt(position: THREE.Vector3, facing: THREE.Vector3, spinRad = 0): Frame {
  const quaternion = new THREE.Quaternion()
    .setFromUnitVectors(UP, facing.clone().normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(UP, spinRad));
  return { position: position.clone(), quaternion };
}

/** Carry a pose from a head's frame to the plant's. */
export function within(frame: Frame, pose: InstancePose): InstancePose {
  return {
    position: pose.position.clone().applyQuaternion(frame.quaternion).add(frame.position),
    quaternion: frame.quaternion.clone().multiply(pose.quaternion),
    scale: pose.scale,
  };
}

export interface PetalPlace {
  azimuthRad: number;
  /** Angle above the plane the flower lies in; 90° points where the flower looks. */
  tiltDeg: number;
  lengthM: number;
  /** Where the base sits: distance from the axis, and height along it. */
  radiusM?: number;
  heightM?: number;
  /** Width relative to the geometry's proportions. */
  width?: number;
  /** Turn about its own length. */
  rollRad?: number;
}

/** Pose of a petal around the axis of its head (+Y), showing its face (+Z) inward and up. */
export function petalPose(p: PetalPlace): InstancePose {
  const cos = Math.cos(p.azimuthRad);
  const sin = Math.sin(p.azimuthRad);
  const tilt = p.tiltDeg * RADIANS;
  const along = new THREE.Vector3(cos * Math.cos(tilt), Math.sin(tilt), sin * Math.cos(tilt));
  const face = new THREE.Vector3(-cos * Math.sin(tilt), Math.cos(tilt), -sin * Math.sin(tilt));
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(along, face), along, face),
  );
  if (p.rollRad) quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, p.rollRad));
  const radius = p.radiusM ?? 0;
  return {
    position: new THREE.Vector3(cos * radius, p.heightM ?? 0, sin * radius),
    quaternion,
    scale: new THREE.Vector3(p.lengthM * (p.width ?? 1), p.lengthM, p.lengthM),
  };
}

/**
 * The same petal in the closed bud. Around a wide center (`gather` near 1)
 * the petals stay where they are and lean inward over it instead.
 */
export function closedPose(p: PetalPlace, budTiltDeg = BUD.tiltDeg, gather: number = BUD.radius): InstancePose {
  return petalPose({
    ...p,
    tiltDeg: Math.max(p.tiltDeg, budTiltDeg),
    lengthM: p.lengthM * BUD.length,
    radiusM: (p.radiusM ?? 0) * gather,
    width: (p.width ?? 1) * BUD.width,
    rollRad: 0,
  });
}

/** Pose of something round, standing along `axis`. */
export function standing(position: THREE.Vector3, axis: THREE.Vector3, scale: THREE.Vector3 | number): InstancePose {
  return {
    position: position.clone(),
    quaternion: new THREE.Quaternion().setFromUnitVectors(UP, axis.clone().normalize()),
    scale: typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : scale,
  };
}

export interface LeafPlace {
  lengthM: number;
  /** Angle between the leaf and the stem's cross-section; 90° follows the stem. */
  liftDeg: number;
  /** Width relative to the geometry's proportions. */
  width?: number;
}

/** Leaves of one stem: they come off along it, upper side to the light. */
export function addLeaves(
  plant: Plant,
  part: Part,
  curve: THREE.Curve<THREE.Vector3>,
  leaves: readonly LeafLayout[],
  place: LeafPlace,
): void {
  const looking = curve.getTangentAt(1).setY(0).normalize();
  for (const leaf of leaves) {
    const at = curve.getPointAt(leaf.t);
    const tangent = curve.getTangentAt(leaf.t);
    const azimuth = leaf.azimuthDeg * RADIANS;
    const out = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
    // Close to the flower, a leaf that grew forward would cover its face.
    if (leaf.t > FACE_FROM && out.dot(looking) > 0.2) out.negate();
    out.addScaledVector(tangent, -out.dot(tangent)).normalize();
    const lift = (place.liftDeg + (plant.rand() - 0.5) * 24) * RADIANS;
    const along = out.multiplyScalar(Math.cos(lift)).addScaledVector(tangent, Math.sin(lift));
    const length = place.lengthM * leaf.scale;
    const pose = orientedPose(
      at,
      along,
      tangent,
      new THREE.Vector3(length * (place.width ?? 1), length, length),
    );
    pose.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, (plant.rand() - 0.5) * 0.7));
    part.add(pose, {
      bud: smaller(pose, FURLED_LEAF),
      shedAt: 0.35 + plant.rand(),
      color: vary(plant, 0.4),
    });
  }
}
