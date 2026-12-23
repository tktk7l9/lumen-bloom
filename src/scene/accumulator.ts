import * as THREE from "three";
import { DIMENSION, diskPoint, lowDiscrepancy, tentOffset } from "../engine/render/sampling";
import { drawFullscreen, fullscreenMaterial } from "./bake";
import { shared } from "./shared";
import { ADD_PASS } from "./shaders/present";

// The room is drawn many times over, each time with the lights, the lens and
// the pixel grid moved a little, and the results are summed. The average has
// soft shadows, bounced light, depth of field and smooth edges at once.

export interface Accumulator {
  /** Sum of all passes so far; divide by `passes`. Alpha: 0 where the window is open. */
  readonly sum: THREE.Texture;
  readonly passes: number;
  /** Color and depth of the current pass without the vase, which the vase refracts. */
  readonly roomColor: THREE.Texture;
  readonly roomDepth: THREE.Texture;
  readonly materials: readonly THREE.Material[];
  /** Target the scene is drawn into, for compiling its programs. */
  readonly roomTarget: THREE.WebGLRenderTarget;
  setSize(width: number, height: number): void;
  restart(): void;
  addPass(draw: PassHooks): void;
}

export interface PassHooks {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Objects drawn over the room in the same pass, reading its color and depth. */
  vesselScene: THREE.Scene;
  lensRadius: number;
  focusDistance: number;
  /** Called with the pass index before anything is drawn. */
  prepare(pass: number): void;
}

export function createAccumulator(renderer: THREE.WebGLRenderer): Accumulator {
  const half = {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  } as const;
  const room = new THREE.WebGLRenderTarget(1, 1, {
    ...half,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const vessel = new THREE.WebGLRenderTarget(1, 1, half);
  // Sums need more precision than half floats. Two targets take turns, so no
  // blending is involved: phones cannot blend into 32-bit floats.
  const sumType = renderer.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
  const makeSum = (): THREE.WebGLRenderTarget =>
    new THREE.WebGLRenderTarget(1, 1, {
      type: sumType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
  let front = makeSum();
  let back = makeSum();
  let passes = 0;
  let width = 1;
  let height = 1;

  const add = fullscreenMaterial(
    {
      uSum: { value: null },
      uRoom: { value: room.texture },
      uVessel: { value: vessel.texture },
      uFirst: { value: 1 },
    },
    ADD_PASS,
  );

  const basePosition = new THREE.Vector3();
  const baseQuaternion = new THREE.Quaternion();
  const offset = new THREE.Vector3();

  /** Move the camera across the lens and within the pixel; everything at the focus distance stays put. */
  function jitter(camera: THREE.PerspectiveCamera, hooks: PassHooks, i: number): void {
    const near = camera.near;
    const top = Math.tan((camera.fov * Math.PI) / 360) * near;
    const right = top * camera.aspect;
    const [lx, ly] = diskPoint(
      lowDiscrepancy(i, DIMENSION.lens[0]),
      lowDiscrepancy(i, DIMENSION.lens[1]),
    );
    const dx = lx * hooks.lensRadius;
    const dy = ly * hooks.lensRadius;
    camera.position.copy(basePosition).add(offset.set(dx, dy, 0).applyQuaternion(baseQuaternion));
    const px = (tentOffset(lowDiscrepancy(i, DIMENSION.disc[1])) * 1.8 * right) / width;
    const py = (tentOffset(lowDiscrepancy(i, DIMENSION.room[1])) * 1.8 * top) / height;
    const sx = px - (dx * near) / hooks.focusDistance;
    const sy = py - (dy * near) / hooks.focusDistance;
    camera.projectionMatrix.makePerspective(
      sx - right,
      sx + right,
      sy + top,
      sy - top,
      near,
      camera.far,
      camera.coordinateSystem,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  return {
    get sum() {
      return front.texture;
    },
    get passes() {
      return passes;
    },
    roomColor: room.texture,
    roomDepth: room.depthTexture as THREE.Texture,
    roomTarget: room,
    materials: [add],
    setSize(w, h) {
      width = w;
      height = h;
      for (const target of [room, vessel, front, back]) target.setSize(w, h);
      passes = 0;
    },
    restart() {
      passes = 0;
    },
    addPass(hooks) {
      const { camera } = hooks;
      const i = passes;
      shared.uPass.value = i;
      hooks.prepare(i);

      basePosition.copy(camera.position);
      baseQuaternion.copy(camera.quaternion);
      jitter(camera, hooks, i);

      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(room);
      renderer.render(hooks.scene, camera);
      renderer.setRenderTarget(vessel);
      renderer.render(hooks.vesselScene, camera);

      camera.position.copy(basePosition);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      add.uniforms.uSum.value = front.texture;
      add.uniforms.uFirst.value = i === 0 ? 1 : 0;
      drawFullscreen(renderer, add, back);
      [front, back] = [back, front];
      renderer.setRenderTarget(null);
      passes = i + 1;
    },
  };
}
