import * as THREE from "three";
import { compileFullscreen } from "./bake";

export interface PrecompileJob {
  /** Draws into `target` with `camera`. */
  scene: THREE.Scene;
  camera: THREE.Camera;
  target: THREE.WebGLRenderTarget | null;
}

export interface PrecompileOptions {
  /** Scenes to compile; the first is the one with shadows. */
  jobs: readonly PrecompileJob[];
  onScreen: readonly THREE.Material[];
  offScreen: readonly THREE.Material[];
  offScreenTarget: THREE.WebGLRenderTarget;
  /** Ends the current task; awaited between the per-program finishing steps. */
  yieldBetween: () => Promise<void>;
}

/**
 * Link every program the first frame uses before that frame is drawn. With
 * KHR_parallel_shader_compile the driver links them off the main thread,
 * so the first frame no longer stalls on shader linking in one long task.
 *
 * Linking alone is not the whole cost: the first uniform/attribute query
 * on a program (three's getUniforms()/getAttributes(), normally done
 * inside the first render) is a synchronous round trip that waits for the
 * GPU process, and over all programs that added up to one long task. They
 * are issued here one program per task instead.
 *
 * Resolves to a release function: a program is freed as soon as no material
 * uses it, so the shadow stand-ins must live until the shadow pass's own
 * depth materials have picked the programs up in the first frame.
 */
export async function precompile(
  renderer: THREE.WebGLRenderer,
  o: PrecompileOptions,
): Promise<() => void> {
  const standIns: THREE.Material[] = [];
  const release = (): void => {
    for (const m of standIns) m.dispose();
  };
  try {
    for (const { scene, camera, target } of o.jobs) {
      await withTarget(renderer, target, () => renderer.compileAsync(scene, camera));
      await o.yieldBetween();
    }
    const [{ scene, camera, target }] = o.jobs;
    await withTarget(renderer, target, () => compileShadowDepth(renderer, scene, camera, standIns));
    for (const material of o.offScreen) await compileFullscreen(renderer, material, o.offScreenTarget);
    for (const material of o.onScreen) await compileFullscreen(renderer, material, null);
    // Snapshot: the list can change while we yield (a scene update landing
    // mid-boot may release a program), and a released program must not be
    // queried, so each one is re-checked after the yield.
    for (const program of [...(renderer.info.programs ?? [])]) {
      await o.yieldBetween();
      if (!renderer.info.programs?.includes(program)) continue;
      program.getUniforms();
      program.getAttributes();
    }
  } catch (error) {
    release();
    throw error;
  }
  return release;
}

/** Run the synchronous part of a compileAsync call with `target` bound: program keys depend on it. */
function withTarget(
  renderer: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget | null,
  start: () => Promise<unknown>,
): Promise<unknown> {
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try {
    return start();
  } finally {
    renderer.setRenderTarget(previous);
  }
}

/**
 * Compile the depth programs of every visible shadow caster by briefly
 * swapping in its depth material on the real object (so instancing and
 * other per-object program flags match), then restoring it. The swap only
 * lasts for compile()'s synchronous part.
 */
function compileShadowDepth(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  standIns: THREE.Material[],
): Promise<unknown> {
  const swapped: Array<{ mesh: THREE.Mesh; material: THREE.Mesh["material"] }> = [];
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || !object.castShadow) return;
    swapped.push({ mesh: object, material: object.material });
    if (object.customDepthMaterial) {
      object.material = object.customDepthMaterial;
      return;
    }
    // What WebGLShadowMap makes of a material without its own depth material.
    const { shadowSide } = object.material as THREE.Material;
    const standIn = new THREE.MeshDepthMaterial({ side: shadowSide ?? THREE.DoubleSide });
    standIns.push(standIn);
    object.material = standIn;
  });
  try {
    return renderer.compileAsync(scene, camera);
  } finally {
    for (const { mesh, material } of swapped) mesh.material = material;
  }
}
