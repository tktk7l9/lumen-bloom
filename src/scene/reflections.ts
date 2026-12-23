import * as THREE from "three";
import { drawFullscreen, fullscreenMaterial } from "./bake";
import type { LightRig } from "./lightRig";
import { LAYER } from "./layers";
import { NOISE } from "./shaders/noise";
import { OUTSIDE } from "./shaders/outside";
import { outside } from "./shared";

// What shiny things reflect: the lit room itself, drawn from the vase's
// position into a cube. The glass looks straight into it, everything else
// uses blurred versions of it.

const FACE_SIZE = 256;
const SAMPLES_PER_FACE = 8;
/** Passes far from the ones the picture starts with, so the two do not share noise. */
const SAMPLE_STRIDE = 5;

type Axis = readonly [x: number, y: number, z: number];

/** Right, up and forward of every cube face as WebGL stores it, in its face order. */
const FACES: ReadonlyArray<readonly [right: Axis, up: Axis, forward: Axis]> = [
  [[0, 0, -1], [0, -1, 0], [1, 0, 0]],
  [[0, 0, 1], [0, -1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  [[1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, -1, 0], [0, 0, -1]],
];

export interface Reflections {
  readonly cube: THREE.CubeTexture;
  readonly faces: number;
  readonly materials: readonly THREE.Material[];
  readonly camera: THREE.Camera;
  readonly passTarget: THREE.WebGLRenderTarget;
  /** Draw one face; after the last one, `finish()` updates the blurred versions. */
  captureFace(scene: THREE.Scene, lights: LightRig, face: number): void;
  finish(scene: THREE.Scene): void;
}

export function createReflections(renderer: THREE.WebGLRenderer): Reflections {
  const cube = new THREE.WebGLCubeRenderTarget(FACE_SIZE, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const pass = new THREE.WebGLRenderTarget(FACE_SIZE, FACE_SIZE, { type: THREE.HalfFloatType });
  const camera = new THREE.PerspectiveCamera(90, 1, 0.05, 40);
  camera.layers.enable(LAYER.reflectedOnly);
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let blurred: THREE.WebGLCubeRenderTarget | null = null;

  const add = fullscreenMaterial(
    {
      ...outside,
      uImage: { value: pass.texture },
      uShare: { value: 1 / SAMPLES_PER_FACE },
      uRight: { value: new THREE.Vector3() },
      uUp: { value: new THREE.Vector3() },
      uForward: { value: new THREE.Vector3() },
    },
    /* glsl */ `
uniform sampler2D uImage;uniform float uShare;uniform vec3 uRight,uUp,uForward;
${NOISE}${OUTSIDE}
void main(){
  vec2 s=vUv*2.-1.;
  vec4 c=texture2D(uImage,vUv);
  vec3 view=outsideColor(normalize(uForward+uRight*s.x+uUp*s.y),2.);
  gl_FragColor=vec4(clamp(c.rgb+(1.-c.a)*view,vec3(0.),vec3(20.))*uShare,1.);
}`,
  );
  add.blending = THREE.CustomBlending;
  add.blendSrc = THREE.OneFactor;
  add.blendDst = THREE.OneFactor;
  add.transparent = true;

  const eye = new THREE.Vector3(0, 0.13, 0);
  const right = add.uniforms.uRight.value as THREE.Vector3;
  const up = add.uniforms.uUp.value as THREE.Vector3;
  const forward = add.uniforms.uForward.value as THREE.Vector3;
  const back = new THREE.Vector3();

  return {
    cube: cube.texture,
    faces: FACES.length,
    materials: [add],
    camera,
    passTarget: pass,
    captureFace(scene, lights, face) {
      const [r, u, f] = FACES[face];
      right.set(...r);
      up.set(...u);
      forward.set(...f);
      camera.matrixWorld.makeBasis(right, up, back.copy(forward).negate()).setPosition(eye);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(cube, face);
      renderer.clear();
      for (let i = 0; i < SAMPLES_PER_FACE; i++) {
        lights.sample(i * SAMPLE_STRIDE + face);
        renderer.setRenderTarget(pass);
        renderer.render(scene, camera);
        drawFullscreen(renderer, add, cube, face);
      }
      renderer.setRenderTarget(null);
    },
    finish(scene) {
      blurred = pmrem.fromCubemap(cube.texture, blurred);
      scene.environment = blurred.texture;
    },
  };
}
