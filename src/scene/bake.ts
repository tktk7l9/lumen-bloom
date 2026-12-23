import * as THREE from "three";
import { NOISE } from "./shaders/noise";

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** A material for one full-screen pass; `vUv` runs from 0 to 1 over the target. */
export function fullscreenMaterial(
  uniforms: Record<string, THREE.IUniform>,
  fragmentShader: string,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `varying vec2 vUv;\n${fragmentShader}`,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
}

/** Draw one full-screen pass into `target` (null = the canvas), or into one face of a cube. */
export function drawFullscreen(
  renderer: THREE.WebGLRenderer,
  material: THREE.Material,
  target: THREE.WebGLRenderTarget | null,
  face = 0,
): void {
  quad.material = material;
  renderer.setRenderTarget(target, face);
  // The pass covers every pixel, or is meant to add to what is there.
  renderer.autoClear = false;
  renderer.render(quad, camera);
  renderer.autoClear = true;
}

/** Start compiling a full-screen material for the kind of target it will draw into. */
export function compileFullscreen(
  renderer: THREE.WebGLRenderer,
  material: THREE.Material,
  target: THREE.WebGLRenderTarget | null,
): Promise<unknown> {
  quad.material = material;
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const pending = renderer.compileAsync(quad, camera);
  renderer.setRenderTarget(previous);
  return pending;
}

export interface BakeOptions {
  width: number;
  height: number;
  /** GLSL body of `vec4 surface(vec2 uv)`. */
  body: string;
  /** Declarations placed before the function. */
  head?: string;
  uniforms?: Record<string, THREE.IUniform>;
  wrap?: THREE.Wrapping;
  /** 8 bits do for masks and relief; dark linear colors need half floats. */
  type?: THREE.TextureDataType;
  anisotropy?: number;
}

/** Evaluate a procedural surface once and keep it as a mipmapped texture. */
export function bakeSurface(renderer: THREE.WebGLRenderer, o: BakeOptions): THREE.WebGLRenderTarget {
  const wrap = o.wrap ?? THREE.ClampToEdgeWrapping;
  const target = new THREE.WebGLRenderTarget(o.width, o.height, {
    type: o.type ?? THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: wrap,
    wrapT: wrap,
    anisotropy: o.anisotropy ?? 1,
  });
  const material = fullscreenMaterial(
    o.uniforms ?? {},
    `${NOISE}${o.head ?? ""}
vec4 surface(vec2 uv){${o.body}}
void main(){gl_FragColor=surface(vUv);}`,
  );
  drawFullscreen(renderer, material, target);
  renderer.setRenderTarget(null);
  material.dispose();
  return target;
}
