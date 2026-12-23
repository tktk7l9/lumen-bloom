import * as THREE from "three";
import type { SceneState } from "../engine/scene-state/sceneState";

/**
 * Uniforms every lit material reads. There is one stage per page, so they
 * live here once instead of being handed through every flower builder.
 */
export const shared = {
  /** Direction toward the key light for the current pass, world space. */
  uKeyDirection: { value: new THREE.Vector3(0, 1, 0) },
  uKeyIrradiance: { value: new THREE.Color(0, 0, 0) },
  /** Changes every pass; seeds the per-pixel noise that averages out. */
  uPass: { value: 0 },
  /** Which way the two area-light samples (window, bounce/lamp) face. */
  uEmitterNormal: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)] },
  /** Squared distance below which an area-light sample stops getting brighter. */
  uEmitterNear: { value: [0.0001, 0.05] },
  uCaustics: { value: null as THREE.Texture | null },
  /** 0 when no light is focused by the vase. */
  uCausticsLevel: { value: 0 },
  uPetalMap: { value: null as THREE.Texture | null },
  uLeafMap: { value: null as THREE.Texture | null },
};

/** Half the side of the square of table (centered on the vase) that receives caustics. */
export const CAUSTICS_HALF_M = 0.6;

/** Uniforms of the view through the window (shaders/outside.ts). */
export interface OutsideUniforms extends Record<string, THREE.IUniform> {
  uGarden: THREE.IUniform<THREE.Texture | null>;
  uBokeh: THREE.IUniform<THREE.Texture | null>;
  uZenith: THREE.IUniform<THREE.Color>;
  uHorizon: THREE.IUniform<THREE.Color>;
  uGlow: THREE.IUniform<THREE.Color>;
  uGlowDirection: THREE.IUniform<THREE.Vector3>;
  uGardenSky: THREE.IUniform<THREE.Color>;
  uGardenSun: THREE.IUniform<THREE.Color>;
  uLights: THREE.IUniform<number>;
  uHaze: THREE.IUniform<number>;
  uSnowCover: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
}

export function createOutsideUniforms(): OutsideUniforms {
  return {
    uGarden: { value: null },
    uBokeh: { value: null },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uGlowDirection: { value: new THREE.Vector3(0, 0, -1) },
    uGardenSky: { value: new THREE.Color() },
    uGardenSun: { value: new THREE.Color() },
    uLights: { value: 0 },
    uHaze: { value: 0 },
    uSnowCover: { value: 0 },
    uTime: { value: 0 },
  };
}

/** The view as the vase, the curtain and the reflections see it while a picture is made. */
export const outside = createOutsideUniforms();

/** Move `uniforms` toward the look of `state`: 1 = all the way. */
export function blendOutside(uniforms: OutsideUniforms, state: SceneState, amount: number): void {
  const { outside: look, weather } = state;
  const color = new THREE.Color();
  uniforms.uZenith.value.lerp(color.setRGB(...look.zenith), amount);
  uniforms.uHorizon.value.lerp(color.setRGB(...look.horizon), amount);
  uniforms.uGlow.value.lerp(color.setRGB(...look.glow), amount);
  uniforms.uGardenSky.value.lerp(color.setRGB(...look.gardenSky), amount);
  uniforms.uGardenSun.value.lerp(color.setRGB(...look.gardenSun), amount);
  uniforms.uGlowDirection.value.lerp(new THREE.Vector3(...look.glowDirection), amount).normalize();
  uniforms.uLights.value += (look.lights - uniforms.uLights.value) * amount;
  uniforms.uHaze.value += (weather.haze - uniforms.uHaze.value) * amount;
  uniforms.uSnowCover.value += (weather.snowCover - uniforms.uSnowCover.value) * amount;
}
