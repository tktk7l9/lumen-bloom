import * as THREE from "three";
import { type VaseProfileOptions, vaseKnots } from "../../engine/geometry/vaseProfile";
import type { StemPiece } from "../../engine/geometry/stemPieces";
import { QUALITY_TIERS } from "../../engine/render/quality";
import { LAYER } from "../layers";
import { createShadowCaster } from "../litMaterial";
import { CAUSTICS_HALF_M, outside, shared } from "../shared";
import {
  CAUSTICS_FRAGMENT,
  CAUSTICS_VERTEX,
  MAX_STEM_PIECES,
  PROFILE_KNOTS,
  VESSEL_FRAGMENT,
  VESSEL_VERTEX,
} from "../shaders/vessel";

/** Height of the inner bottom: stems stand on it. Matches BASE in the vessel shader. */
export const GLASS_FLOOR_M = 0.0095;
const WATER_LEVEL = 0.6;
/** Share of the soft light that still gets past the vase; the sun is followed by photons instead. */
const SOFT_LIGHT_THROUGH = 0.82;
const MAX_PHOTONS = Math.max(...QUALITY_TIERS.map((tier) => tier.photons));
const CAUSTICS_SIZE = 512;

export interface GlassVaseShape {
  /** Silhouette, already in scene metres. */
  profile: VaseProfileOptions;
  tintHex: number;
  stems: readonly StemPiece[];
  stemColor: THREE.Color;
}

export interface GlassVase {
  /** Drawn over the room in its own pass. */
  readonly scene: THREE.Scene;
  /** Invisible stand-in that casts the vase's shadow in the main scene. */
  readonly shadow: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly causticsScene: THREE.Scene;
  readonly causticsTarget: THREE.WebGLRenderTarget;
  setShape(shape: GlassVaseShape | null): void;
  setSource(color: THREE.Texture, depth: THREE.Texture, room: THREE.CubeTexture): void;
  setSize(width: number, height: number): void;
  setRoomLight(light: THREE.Color): void;
  /** How many rays of sunlight every pass follows. */
  setPhotons(count: number): void;
  /** Call after the camera has been moved for this pass, before drawing. */
  drawCaustics(renderer: THREE.WebGLRenderer): void;
}

/** Closed surface just outside the glass, where the view rays start. */
function hullGeometry(profile: VaseProfileOptions): THREE.LatheGeometry {
  const knots = vaseKnots(profile);
  const points = [new THREE.Vector2(0, 0)];
  const steps = 90;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const next = knots.findIndex((k, n) => n > 0 && t <= k.t);
    const a = knots[next - 1];
    const b = knots[next];
    const ease = 0.5 - 0.5 * Math.cos((Math.PI * (t - a.t)) / (b.t - a.t));
    points.push(new THREE.Vector2(a.r + (b.r - a.r) * ease + 0.00008, t * profile.heightM));
  }
  points.push(new THREE.Vector2(0, profile.heightM + 0.0001));
  return new THREE.LatheGeometry(points, 128);
}

/** `keyShadowCamera` tells the sun's shadow map apart from those of the soft lights. */
export function createGlassVase(keyShadowCamera: THREE.Camera): GlassVase {
  const stemA = Array.from({ length: MAX_STEM_PIECES }, () => new THREE.Vector4());
  const stemB = Array.from({ length: MAX_STEM_PIECES }, () => new THREE.Vector3());
  const vessel = {
    uKnots: { value: Array.from({ length: PROFILE_KNOTS }, () => new THREE.Vector2()) },
    uHeight: { value: 0.2 },
    uWaterY: { value: 0.12 },
    uGlassTint: { value: new THREE.Color(1, 1, 1) },
    uWaterTint: { value: new THREE.Color(0.975, 0.99, 0.982) },
    uStemA: { value: stemA },
    uStemB: { value: stemB },
    uStemCount: { value: 0 },
  };
  const viewProjection = new THREE.Matrix4();
  const nearFar = new THREE.Vector2();
  const resolution = new THREE.Vector2(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...vessel,
      ...outside,
      uPass: shared.uPass,
      uKeyDirection: shared.uKeyDirection,
      uKeyIrradiance: shared.uKeyIrradiance,
      uSceneColor: { value: null },
      uSceneDepth: { value: null },
      uRoomCube: { value: null },
      uViewProjection: { value: viewProjection },
      uNearFar: { value: nearFar },
      uResolution: { value: resolution },
      uStemColor: { value: new THREE.Color(0.2, 0.3, 0.1) },
      uRoomLight: { value: new THREE.Color() },
    },
    vertexShader: VESSEL_VERTEX,
    fragmentShader: VESSEL_FRAGMENT,
  });

  const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.layers.set(LAYER.subject);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const { near, far } = camera as THREE.PerspectiveCamera;
    nearFar.set(near, far);
  };
  const scene = new THREE.Scene();
  scene.add(mesh);

  const caster = createShadowCaster(SOFT_LIGHT_THROUGH);
  const shadow = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
  );
  shadow.castShadow = true;
  shadow.customDepthMaterial = caster;
  shadow.onBeforeShadow = (_renderer, _object, _camera, shadowCamera) => {
    caster.userData.passShare.value = shadowCamera === keyShadowCamera ? 0 : SOFT_LIGHT_THROUGH;
  };
  shadow.frustumCulled = false;
  shadow.visible = false;
  shadow.layers.set(LAYER.subject);

  const photons = new THREE.BufferGeometry();
  const starts = new Float32Array(MAX_PHOTONS * 3);
  for (let i = 0; i < MAX_PHOTONS; i++) {
    starts[i * 3] = (0.5 + i * 0.7548776662466927) % 1;
    starts[i * 3 + 1] = (0.5 + i * 0.5698402909980532) % 1;
  }
  photons.setAttribute("position", new THREE.BufferAttribute(starts, 3));
  const causticsMaterial = new THREE.ShaderMaterial({
    uniforms: {
      ...vessel,
      uPass: shared.uPass,
      uKeyDirection: shared.uKeyDirection,
      uKeyIrradiance: shared.uKeyIrradiance,
      uMaxRadius: { value: 0.05 },
      uPhotonCount: { value: MAX_PHOTONS },
      uTexelArea: { value: ((2 * CAUSTICS_HALF_M) / CAUSTICS_SIZE) ** 2 },
    },
    vertexShader: CAUSTICS_VERTEX,
    fragmentShader: CAUSTICS_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  });
  const points = new THREE.Points(photons, causticsMaterial);
  points.frustumCulled = false;
  const causticsScene = new THREE.Scene();
  causticsScene.add(points);
  const causticsTarget = new THREE.WebGLRenderTarget(CAUSTICS_SIZE, CAUSTICS_SIZE, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  shared.uCaustics.value = causticsTarget.texture;
  const flatCamera = new THREE.OrthographicCamera();

  return {
    scene,
    shadow,
    material,
    causticsScene,
    causticsTarget,
    setShape(shape) {
      mesh.visible = shadow.visible = shape !== null;
      if (!shape) return;
      const knots = vaseKnots(shape.profile);
      knots.forEach(({ t, r }, i) => vessel.uKnots.value[i].set(t, r));
      vessel.uHeight.value = shape.profile.heightM;
      vessel.uWaterY.value = shape.profile.heightM * WATER_LEVEL;
      // Even colorless glass is a little green through its thickness.
      vessel.uGlassTint.value.set(shape.tintHex);
      vessel.uGlassTint.value.setRGB(
        ...(vessel.uGlassTint.value.toArray().map((c, i) => Math.min([0.985, 0.995, 0.99][i], c ** 0.8)) as [
          number,
          number,
          number,
        ]),
      );
      vessel.uStemCount.value = shape.stems.length;
      shape.stems.forEach(({ a, b, radiusM }, i) => {
        stemA[i].set(...a, radiusM);
        stemB[i].set(...b);
      });
      (material.uniforms.uStemColor.value as THREE.Color).copy(shape.stemColor);
      causticsMaterial.uniforms.uMaxRadius.value = Math.max(...knots.map((k) => k.r)) * 1.05;
      mesh.geometry.dispose();
      mesh.geometry = shadow.geometry = hullGeometry(shape.profile);
    },
    setSource(color, depth, room) {
      material.uniforms.uSceneColor.value = color;
      material.uniforms.uSceneDepth.value = depth;
      material.uniforms.uRoomCube.value = room;
    },
    setSize(width, height) {
      resolution.set(width, height);
    },
    setRoomLight(light) {
      (material.uniforms.uRoomLight.value as THREE.Color).copy(light);
    },
    setPhotons(count) {
      photons.setDrawRange(0, count);
      causticsMaterial.uniforms.uPhotonCount.value = count;
    },
    drawCaustics(renderer) {
      const { r, g, b } = shared.uKeyIrradiance.value;
      const lit = mesh.visible && Math.max(r, g, b) > 1e-3;
      shared.uCausticsLevel.value = lit ? 1 : 0;
      if (!lit) return;
      renderer.setRenderTarget(causticsTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.render(causticsScene, flatCamera);
    },
  };
}
