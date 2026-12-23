// The Three.js half of the app, loaded as its own chunk. The orchestrator
// renders the DOM overlays (the page's largest contentful paint) from the
// small chunk and only then needs three, so its download does not sit in
// front of the first meaningful paint.
//
// A photograph in the making: the room is drawn over and over with slightly
// different light and lens positions until the average is clean, then it
// stands still and only the view outside goes on moving. When the light or
// the flowers have changed enough, the next picture is made out of sight
// and faded in.

import * as THREE from "three";
import type { Arrangement } from "../engine/arrangements";
import type { BloomStage } from "../engine/bloomCycle";
import {
  type Pace,
  QUALITY_TIERS,
  adjustPace,
  bufferSize,
  startingTier,
} from "../engine/render/quality";
import { type SceneState, bloomChanged, needsNewPicture } from "../engine/scene-state/sceneState";
import { type Framing, FIELD_OF_VIEW_DEG, frameSubject } from "../engine/window/framing";
import { createAccumulator } from "./accumulator";
import { bakeSurface } from "./bake";
import { type Garden, paintGarden } from "./garden";
import { LAYER } from "./layers";
import { createLightRig } from "./lightRig";
import { type ArrangementModel, createArrangement } from "./objects/arrangementFactory";
import { createGlassVase } from "./objects/glassVase";
import { createWindowRoom } from "./objects/windowRoom";
import { precompile } from "./precompile";
import { createPresenter } from "./presenter";
import { createReflections } from "./reflections";
import { LEAF, PETAL } from "./shaders/surfaces";
import { blendOutside, outside, shared } from "./shared";

export interface StageOptions {
  /** Hold everything still: no weather motion, no fades. */
  reducedMotion: boolean;
  /** Ends the current task, to keep the page responsive while the stage is built. */
  yieldBetween: () => Promise<void>;
  /** Fixes the quality instead of measuring it. */
  tier?: number;
}

export interface Stage {
  setArrangement(arrangement: Arrangement): void;
  setBloomStage(stage: BloomStage): void;
  setScene(state: SceneState): void;
  resize(): void;
  /** Link the shaders of the first frames without blocking on them. */
  precompile(): Promise<void>;
  /** Work on the picture if it is not finished, and draw one frame. */
  frame(dtSec: number): void;
  /** Passes in the current picture so far, and how many it takes. */
  readonly passes: number;
  readonly passesNeeded: number;
  /** Frames per second worth drawing right now. */
  readonly frameRate: number;
}

/** A picture with new flowers fades in early and goes on improving; slow changes wait until it is done. */
const EARLY_PASSES = 12;
const FADE_SEC = 1.6;
/** Radius of the lens, as a share of the distance it is focused at. */
const LENS_RATIO = 0.0054;
/** The first frames after a change include one-off work and say little about the device. */
const WARMUP_FRAMES = 3;
const MEASURED_FRAMES = 6;
/** A device this slow is not kept waiting for all of them. */
const MEASURED_MS = 900;

const FLASH_SEC = 0.35;

/** Frames per second while the picture is made, with weather in the window, and otherwise. */
const RATES = { refining: 60, weather: 30, calm: 10 } as const;
/** Leaves a machine that draws without a graphics card room for everything else. */
const SLOW_RATES = { refining: 8, weather: 8, calm: 2 } as const;

export async function createStage(canvas: HTMLCanvasElement, options: StageOptions): Promise<Stage> {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  // Film-like tone mapping happens in the last pass (shaders/present.ts).
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  // PCFSoftShadowMap was removed in three r18x: the shadow pass silently
  // swaps it for PCFShadowMap on the first frame, which would change every
  // program's cache key after precompile() and force a relink.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // The GPU can drop the context while the wallpaper runs for days (sleep,
  // driver reset). three restores itself, but not what was rendered into
  // targets, and nearly everything here was. Starting over is the reliable
  // way back; settings are stored.
  canvas.addEventListener("webglcontextrestored", () => window.location.reload());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, 0.1, 30);
  camera.layers.enable(LAYER.subject);

  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  let pace: Pace = {
    tier: options.tier ?? startingTier(window.innerWidth, window.innerHeight, coarsePointer),
    passesPerFrame: 1,
  };

  const detail = pace.tier < 2 ? 1 : 0.5;
  shared.uPetalMap.value = bakeSurface(renderer, { width: 512, height: 1024, body: PETAL }).texture;
  shared.uLeafMap.value = bakeSurface(renderer, {
    width: 1024 * detail,
    height: 1024 * detail,
    body: LEAF,
  }).texture;
  await options.yieldBetween();
  const room = await createWindowRoom(renderer, detail, options.yieldBetween);
  scene.add(room.group);

  const lights = createLightRig(scene);
  const glassVase = createGlassVase(lights.keyShadowCamera);
  scene.add(glassVase.shadow);
  const accumulator = createAccumulator(renderer);
  const presenter = createPresenter(renderer);
  const reflections = createReflections(renderer);
  glassVase.setSource(accumulator.roomColor, accumulator.roomDepth, reflections.cube);
  // Materials need an environment from the start, or they would all be
  // compiled again once there is one.
  reflections.finish(scene);
  await options.yieldBetween();

  let garden: Garden | null = null;
  let gardenMonth = -1;
  let model: ArrangementModel | null = null;
  let framing: Framing | null = null;
  let bloom: BloomStage | null = null;
  let shownBloom: BloomStage | null = null;
  /** The light of the picture being made (or shown, once it is finished). */
  let state: SceneState | null = null;

  let facesLeft = 0;
  /** How much of the current picture is on screen; it is hidden until `revealAt` passes. */
  let blend = 1;
  let revealAt = 0;
  let glareStale = true;
  let everDrawn = false;
  let timeSec = 0;
  let nextFlashSec = 6;
  let flashLeftSec = 0;
  let frameTimes: number[] = [];
  let lastFrameAt = 0;
  let releaseStandIns: (() => void) | null = null;

  const samples = (): number => QUALITY_TIERS[pace.tier].samples;

  /** Start over with the current flowers and light. `reveal`: passes before it starts to fade in. */
  function startPicture(reveal: number): void {
    if (everDrawn && accumulator.passes > 0 && blend > 0) presenter.keep();
    blend = everDrawn ? 0 : 1;
    revealAt = reveal;
    accumulator.restart();
    frameTimes = [];
  }

  function applyFraming(): void {
    if (!model) return;
    const { bounds } = model;
    const halfWidthM = Math.max(-bounds.min.x, bounds.max.x);
    framing = frameSubject({ topM: bounds.max.y, halfWidthM }, camera.aspect);
    camera.position.set(...framing.position);
    camera.lookAt(...framing.target);
    camera.updateMatrixWorld();
    presenter.setCamera(camera);
  }

  function resize(): void {
    const tier = QUALITY_TIERS[pace.tier];
    const [width, height] = bufferSize(
      window.innerWidth,
      window.innerHeight,
      window.devicePixelRatio,
      tier,
    );
    if (canvas.width === width && canvas.height === height && everDrawn) return;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    accumulator.setSize(width, height);
    presenter.setSize(width, height);
    glassVase.setSize(width, height);
    glassVase.setPhotons(tier.photons);
    lights.setShadowMapSize(tier.shadowMap);
    applyFraming();
    // The kept picture has the old size: show the new one as it comes.
    blend = 1;
    revealAt = 0;
    glareStale = true;
  }

  function applyState(next: SceneState): void {
    state = next;
    if (next.season.month !== gardenMonth) {
      gardenMonth = next.season.month;
      garden?.dispose();
      garden = paintGarden(renderer, next.season);
      for (const uniforms of [outside, presenter.outside]) {
        uniforms.uGarden.value = garden.view;
        uniforms.uBokeh.value = garden.bokeh;
      }
    }
    lights.setState(next);
    room.setState(next);
    blendOutside(outside, next, 1);
    facesLeft = reflections.faces;
    const [r, g, b] = next.room.map((v, i) => v * 1.6 + next.sky[i] * 0.4);
    glassVase.setRoomLight(new THREE.Color(r, g, b));
  }

  function drawPass(): void {
    if (!framing || !state) return;
    accumulator.addPass({
      scene,
      camera,
      vesselScene: glassVase.scene,
      focusDistance: framing.distanceM * 0.985,
      // Closed down a little in the rain, so the drops on the glass can be seen.
      lensRadius: framing.distanceM * LENS_RATIO * (1 - 0.5 * state.weather.rain),
      prepare(pass) {
        lights.sample(pass);
        glassVase.drawCaustics(renderer);
      },
    });
  }

  function setSubjectVisible(visible: boolean): void {
    if (model) model.group.visible = visible;
    glassVase.shadow.visible = visible && !!model?.glass;
  }

  /** One step of the picture; true while there is more to do. */
  function improve(): boolean {
    if (!state || !framing) return false;
    if (facesLeft > 0) {
      // Reflections leave the flowers out, so their shadows are not needed either.
      setSubjectVisible(false);
      reflections.captureFace(scene, lights, reflections.faces - facesLeft);
      setSubjectVisible(true);
      facesLeft -= 1;
      if (facesLeft === 0) reflections.finish(scene);
      return true;
    }
    if (accumulator.passes >= samples()) return false;
    for (let i = 0; i < pace.passesPerFrame && accumulator.passes < samples(); i++) drawPass();
    glareStale = true;
    return true;
  }

  /** The clock, because the step a frame is given leaves out long waits. */
  function measure(): void {
    const now = performance.now();
    const frameMs = now - lastFrameAt;
    lastFrameAt = now;
    if (options.tier !== undefined) return;
    frameTimes.push(frameMs);
    const measured = frameTimes.slice(WARMUP_FRAMES).sort((a, b) => a - b);
    if (measured.length < MEASURED_FRAMES && measured.reduce((sum, ms) => sum + ms, 0) < MEASURED_MS) return;
    const next = adjustPace(pace, measured[Math.floor(measured.length / 2)]);
    frameTimes = [];
    if (next.tier === pace.tier) {
      pace = next;
      return;
    }
    pace = next;
    resize();
    accumulator.restart();
  }

  /** Move what is on screen toward the new picture. */
  function fade(dtSec: number): void {
    if (!state) return;
    if (blend < 1 && accumulator.passes >= Math.min(revealAt, samples())) {
      const before = blend;
      blend = options.reducedMotion ? 1 : Math.min(1, blend + dtSec / FADE_SEC);
      glareStale = true;
      follow((blend - before) / (1 - before));
    } else if (blend === 1 && !everDrawn) {
      follow(1);
    }
    const t = blend * blend * (3 - 2 * blend);
    presenter.setPicture(accumulator.sum, accumulator.passes, state.exposure);
    presenter.setBlend(t);
  }

  /** The live view outside changes along with the picture of the room. */
  function follow(amount: number): void {
    if (!state) return;
    const { weather } = presenter;
    blendOutside(presenter.outside, state, amount);
    weather.rain += (state.weather.rain - weather.rain) * amount;
    weather.snow += (state.weather.snow - weather.snow) * amount;
    weather.frost += (state.weather.frost - weather.frost) * amount;
  }

  /** Strength of a lightning flash: two quick pulses, seconds apart from the next. */
  function lightning(dtSec: number): number {
    if (options.reducedMotion || !state?.weather.lightning) return 0;
    nextFlashSec -= dtSec;
    if (nextFlashSec <= 0) {
      flashLeftSec = FLASH_SEC;
      nextFlashSec = 6 + Math.random() * 12;
    }
    if (flashLeftSec <= 0) return 0;
    flashLeftSec = Math.max(0, flashLeftSec - dtSec);
    const p = flashLeftSec / FLASH_SEC;
    return 1.6 * Math.sin(p * Math.PI) * (0.65 + 0.35 * Math.sin(p * 40));
  }

  return {
    setArrangement(arrangement) {
      if (model) {
        scene.remove(model.group);
        disposeDeep(model.group);
      }
      model = createArrangement(arrangement);
      scene.add(model.group);
      glassVase.setShape(model.glass);
      const sphere = model.bounds.getBoundingSphere(new THREE.Sphere());
      lights.setSubject({ center: sphere.center, radius: sphere.radius });
      if (bloom) model.setBloomStage(bloom);
      shownBloom = bloom;
      applyFraming();
      startPicture(EARLY_PASSES);
    },
    setBloomStage(next) {
      bloom = next;
      if (!model || (shownBloom && !bloomChanged(shownBloom, next))) return;
      model.setBloomStage(next);
      shownBloom = next;
      startPicture(Infinity);
    },
    setScene(next) {
      if (state && !needsNewPicture(state, next)) return;
      applyState(next);
      startPicture(Infinity);
    },
    resize,
    async precompile() {
      if (!model) return;
      const target = accumulator.roomTarget;
      releaseStandIns = await precompile(renderer, {
        jobs: [
          { scene, camera, target },
          { scene: glassVase.scene, camera, target },
          { scene: glassVase.causticsScene, camera, target: glassVase.causticsTarget },
        ],
        onScreen: presenter.onScreen,
        offScreen: [...accumulator.materials, ...reflections.materials, ...presenter.offScreen],
        offScreenTarget: glassVase.causticsTarget,
        yieldBetween: options.yieldBetween,
      });
    },
    frame(dtSec) {
      if (!options.reducedMotion) timeSec += dtSec;
      const working = improve();
      if (working && accumulator.passes > 0) measure();
      fade(dtSec);
      if (glareStale) {
        presenter.updateGlare();
        glareStale = false;
      }
      presenter.draw(timeSec, lightning(dtSec));
      if (accumulator.passes > 0) {
        everDrawn = true;
        releaseStandIns?.();
        releaseStandIns = null;
      }
    },
    get passes() {
      return accumulator.passes;
    },
    get passesNeeded() {
      return samples();
    },
    get frameRate() {
      const { rain, snow } = presenter.weather;
      const rates = pace.tier === QUALITY_TIERS.length - 1 ? SLOW_RATES : RATES;
      if (facesLeft > 0 || accumulator.passes < samples() || blend < 1) return rates.refining;
      if (options.reducedMotion) return 0;
      return rain > 0 || snow > 0 || state?.weather.lightning ? rates.weather : rates.calm;
    },
  };
}

function disposeDeep(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    if (object instanceof THREE.InstancedMesh) object.dispose();
    (object.material as THREE.Material).dispose();
  });
}
