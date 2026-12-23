import * as THREE from "three";
import type { BloomStage } from "../../engine/bloomCycle";

/** A pose an InstancedMesh instance can be lerped toward/from by openness. */
export interface InstancePose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Non-uniform scale is common (e.g. a bud swelling more along its length axis). */
  scale: THREE.Vector3;
}

/** Something that reacts to the week's current bloom/shed stage. */
export interface BloomElement {
  applyStage(stage: BloomStage): void;
}

const scratchMatrix = new THREE.Matrix4();
const scratchPosition = new THREE.Vector3();
const scratchQuaternion = new THREE.Quaternion();
const scratchScale = new THREE.Vector3();

/**
 * Shared core for every InstancedMesh-based bloom/shed effect: each instance
 * lerps bud→open by `stage.openness`, and is hidden (zero-scale) once its
 * own seeded shed threshold has been passed by `stage.shedProgress` — order
 * is per-instance/random, not index-truncated, since real shedding doesn't
 * happen in ring order. Pass `openPoses` again as `budPoses` for elements
 * that don't animate open (shed-only), and an all-above-1 `shedAt` for
 * elements that never shed (open-only). Defaults to a fully open, unshed
 * look immediately, so a species still renders correctly even before its
 * first `applyStage` call from the bloom-cycle driver.
 */
export function addAnimatedInstances(
  mesh: THREE.InstancedMesh,
  openPoses: readonly InstancePose[],
  budPoses: readonly InstancePose[],
  shedAt: ArrayLike<number>,
): BloomElement {
  const handle: BloomElement = {
    applyStage(stage: BloomStage): void {
      for (let i = 0; i < openPoses.length; i++) {
        if (shedAt[i] <= stage.shedProgress) {
          scratchMatrix.makeScale(0, 0, 0);
        } else {
          scratchPosition.lerpVectors(budPoses[i].position, openPoses[i].position, stage.openness);
          scratchQuaternion.slerpQuaternions(
            budPoses[i].quaternion,
            openPoses[i].quaternion,
            stage.openness,
          );
          scratchScale.lerpVectors(budPoses[i].scale, openPoses[i].scale, stage.openness);
          scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
        }
        mesh.setMatrixAt(i, scratchMatrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
  handle.applyStage({ openness: 1, shedProgress: 0 });
  return handle;
}

/**
 * Pose with local +Y (a petal's length axis) along `dir` and local +Z (its
 * cup/face normal) as close to `faceHint` as the right angle allows. With
 * the petal-grid convention — a positive bend pushes the tip toward −Z —
 * this makes "which way the tip curls" explicit: pass the flower's axis
 * as `faceHint` for tepals that recurve away from it, or UP for strands
 * that sag under their own weight.
 */
export function orientedPose(
  position: THREE.Vector3,
  dir: THREE.Vector3,
  faceHint: THREE.Vector3,
  scale: THREE.Vector3 | number,
): InstancePose {
  const y = dir.clone().normalize();
  const z = faceHint.clone().addScaledVector(y, -faceHint.dot(y));
  if (z.lengthSq() < 1e-8) {
    // faceHint is parallel to dir: any perpendicular will do.
    z.set(1, 0, 0).addScaledVector(y, -y.x);
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  }
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  const basis = new THREE.Matrix4().makeBasis(x, y, z);
  return {
    position: position.clone(),
    quaternion: new THREE.Quaternion().setFromRotationMatrix(basis),
    scale: typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : scale.clone(),
  };
}

export interface FloorDebrisOptions {
  /** Reuse the species' own already-built petal/leaf/bud geometry & material — no new assets. */
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  count: number;
  sizeM: number;
  radiusM: { min: number; max: number };
  rand: () => number;
  /**
   * Colors to pick from per fallen piece (a bunch mixing colors sheds all
   * of them), for parts whose geometry carries no color of its own.
   */
  tints?: readonly THREE.Color[];
}

/** Clear of the table by this much, so the two surfaces do not flicker into each other. */
const REST_M = 0.0005;

/**
 * Fallen debris scattered flat on the floor near the vase, revealed by
 * growing `InstancedMesh.count` as `shedProgress` rises — placement is
 * computed once at construction (deterministic per the arrangement's own
 * seed), so no per-frame matrix work is needed, only a cheap count bump.
 * Debris accumulates and stays (monotonic in shedProgress) rather than
 * resetting until the arrangement itself rotates out.
 */
export function addFloorDebris(parent: THREE.Group, opts: FloorDebrisOptions): BloomElement {
  const mesh = new THREE.InstancedMesh(opts.geometry, opts.material, opts.count);
  mesh.name = "fallen";

  const matrix = new THREE.Matrix4();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const color = new THREE.Color();
  opts.geometry.computeBoundingBox();
  /** How far the piece reaches below its own origin when it lies face up. */
  const belowOrigin = Math.max(0, -(opts.geometry.boundingBox as THREE.Box3).min.z);

  for (let i = 0; i < opts.count; i++) {
    // Petal-grid local Y is the length axis, Z is the cup/face normal — lying
    // flat means Y sweeps the horizontal plane and Z points close to +Y (up).
    const lengthAngle = opts.rand() * Math.PI * 2;
    dir.set(Math.cos(lengthAngle), 0, Math.sin(lengthAngle));
    normal.set((opts.rand() - 0.5) * 0.3, 1, (opts.rand() - 0.5) * 0.3).normalize();
    side.crossVectors(normal, dir).normalize();
    normal.crossVectors(side, dir);
    matrix.makeBasis(side, dir, normal);
    const s = opts.sizeM * (0.85 + opts.rand() * 0.3);
    matrix.scale(new THREE.Vector3(s, s, s));
    const placeAngle = opts.rand() * Math.PI * 2;
    const radius = opts.radiusM.min + opts.rand() * (opts.radiusM.max - opts.radiusM.min);
    matrix.setPosition(Math.cos(placeAngle) * radius, REST_M + belowOrigin * s, Math.sin(placeAngle) * radius);
    mesh.setMatrixAt(i, matrix);
    if (opts.tints?.length) {
      color.copy(opts.tints[Math.floor(opts.rand() * opts.tints.length)]).offsetHSL(0, 0, (opts.rand() - 0.5) * 0.08);
      mesh.setColorAt(i, color);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.count = 0;
  parent.add(mesh);

  return {
    applyStage(stage: BloomStage): void {
      mesh.count = Math.round(opts.count * stage.shedProgress);
    },
  };
}

/** Let the group's elements follow the week through `userData.setBloomStage`. */
export function attachBloomCycle(group: THREE.Group, elements: readonly BloomElement[]): void {
  group.userData.setBloomStage = (stage: BloomStage): void => {
    for (const el of elements) el.applyStage(stage);
  };
}
