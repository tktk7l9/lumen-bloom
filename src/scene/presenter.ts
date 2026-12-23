import * as THREE from "three";
import { bakeSurface, drawFullscreen, fullscreenMaterial } from "./bake";
import { GLARE_BLUR, GLARE_SOURCE, KEEP, PRESENT } from "./shaders/present";
import { DROPS } from "./shaders/surfaces";
import { type OutsideUniforms, createOutsideUniforms } from "./shared";

const GLARE_SCALE = 4;
const DROPS_SIZE = 1024;

/** Weather in front of and behind the glass, 0–1 each. */
export interface PaneWeather {
  rain: number;
  snow: number;
  frost: number;
}

export interface Presenter {
  /** The view through the window as it is shown now. */
  readonly outside: OutsideUniforms;
  readonly weather: PaneWeather;
  /** Compile these for the canvas and for an off-screen target respectively. */
  readonly onScreen: readonly THREE.Material[];
  readonly offScreen: readonly THREE.Material[];
  setSize(width: number, height: number): void;
  setCamera(camera: THREE.PerspectiveCamera): void;
  /** The picture in the making: a sum of `passes` passes, exposed for its own light. */
  setPicture(sum: THREE.Texture, passes: number, exposure: number): void;
  /** Share of the new picture on screen; the rest is the one kept last. */
  setBlend(blend: number): void;
  /** Freeze what is on screen as the picture to fade from. */
  keep(): void;
  /** Redo the soft glow around bright areas; needed whenever the picture changed. */
  updateGlare(): void;
  /** Draw the frame. `flash` is the strength of a lightning flash. */
  draw(timeSec: number, flash: number): void;
}

export function createPresenter(renderer: THREE.WebGLRenderer): Presenter {
  const outside = createOutsideUniforms();
  const weather: PaneWeather = { rain: 0, snow: 0, frost: 0 };
  const half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
  let kept = new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  let spare = kept.clone();
  const glareA = new THREE.WebGLRenderTarget(1, 1, half);
  const glareB = new THREE.WebGLRenderTarget(1, 1, half);

  const picture = {
    uSum: { value: null as THREE.Texture | null },
    uPrevious: { value: kept.texture },
    uSumScale: { value: 1 },
    uBlend: { value: 1 },
    uExposure: { value: 1 },
    uEye: { value: new THREE.Vector3() },
    uForward: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() },
    uUp: { value: new THREE.Vector3() },
  };
  const present = fullscreenMaterial(
    {
      ...outside,
      ...picture,
      uGlare: { value: glareA.texture },
      uDrops: { value: null as THREE.Texture | null },
      uRain: { value: 0 },
      uSnow: { value: 0 },
      uFrost: { value: 0 },
      uFlash: { value: 0 },
    },
    PRESENT,
  );
  const glareSource = fullscreenMaterial({ ...outside, ...picture }, GLARE_SOURCE);
  const blur = fullscreenMaterial(
    { uImage: { value: null as THREE.Texture | null }, uStep: { value: new THREE.Vector2() } },
    GLARE_BLUR,
  );
  const keep = fullscreenMaterial({ ...picture }, KEEP);

  return {
    outside,
    weather,
    onScreen: [present],
    offScreen: [glareSource, blur, keep],
    setSize(width, height) {
      kept.setSize(width, height);
      spare.setSize(width, height);
      const w = Math.ceil(width / GLARE_SCALE);
      const h = Math.ceil(height / GLARE_SCALE);
      glareA.setSize(w, h);
      glareB.setSize(w, h);
    },
    setCamera(camera) {
      const { uEye, uForward, uRight, uUp } = picture;
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      camera.matrixWorld.extractBasis(uRight.value, uUp.value, uForward.value);
      uForward.value.negate();
      uRight.value.multiplyScalar(tan * camera.aspect);
      uUp.value.multiplyScalar(tan);
      uEye.value.copy(camera.position);
    },
    setPicture(sum, passes, exposure) {
      picture.uSum.value = sum;
      picture.uSumScale.value = 1 / Math.max(1, passes);
      picture.uExposure.value = exposure;
    },
    setBlend(blend) {
      picture.uBlend.value = blend;
    },
    keep() {
      drawFullscreen(renderer, keep, spare);
      [kept, spare] = [spare, kept];
      picture.uPrevious.value = kept.texture;
      renderer.setRenderTarget(null);
    },
    updateGlare() {
      drawFullscreen(renderer, glareSource, glareB);
      // Scaled to the picture's height, so the glow is as wide on every screen.
      const reach = 0.0053;
      const step = blur.uniforms.uStep.value as THREE.Vector2;
      blur.uniforms.uImage.value = glareB.texture;
      step.set((reach * glareA.height) / glareA.width, 0);
      drawFullscreen(renderer, blur, glareA);
      blur.uniforms.uImage.value = glareA.texture;
      step.set(0, reach);
      drawFullscreen(renderer, blur, glareB);
      present.uniforms.uGlare.value = glareB.texture;
      renderer.setRenderTarget(null);
    },
    draw(timeSec, flash) {
      const u = present.uniforms;
      // The pattern of drops is only needed once it has rained.
      if (weather.rain > 0 && !u.uDrops.value) {
        u.uDrops.value = bakeSurface(renderer, {
          width: DROPS_SIZE,
          height: DROPS_SIZE,
          body: DROPS,
          wrap: THREE.RepeatWrapping,
          type: THREE.UnsignedByteType,
          anisotropy: 4,
        }).texture;
      }
      outside.uTime.value = timeSec;
      u.uRain.value = weather.rain;
      u.uSnow.value = weather.snow;
      u.uFrost.value = weather.frost;
      u.uFlash.value = flash;
      drawFullscreen(renderer, present, null);
    },
  };
}
