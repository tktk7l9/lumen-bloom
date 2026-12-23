import * as THREE from "three";
import { DIMENSION, diskPoint, lowDiscrepancy, spherePoint } from "../engine/render/sampling";
import { luminance } from "../engine/scene-state/curve";
import type { SceneState } from "../engine/scene-state/sceneState";
import { WINDOW, WINDOW_AREA, WINDOW_CENTER_Y, openingPoint } from "../engine/window/opening";
import { shared } from "./shared";
import { CURTAIN } from "./shaders/windowLight";

/** The part of the scene that casts shadows, as a sphere the shadow maps are fitted to. */
export interface Subject {
  center: THREE.Vector3;
  radius: number;
}

/** Where the room lamp stands, out of the picture on the left. */
export const LAMP = { position: [-1, 0.95, 0.9], radius: 0.12 } as const;

/** Average reflectance of the oak table, for the light it throws back up. */
const TABLE_ALBEDO = [0.5, 0.37, 0.25] as const;
const TABLE_HALF_WIDTH = 1.25;
const TABLE_FRONT_Z = 1.3;

/** Light the room gives off by direction: dark below the table edge, dim along the window wall. */
const FROM_BELOW = [0.345, 0.262, 0.2] as const;
const FROM_WINDOW_WALL = 0.21;

/** Wide enough to act as a point light; the emitter's own facing limits it (see litMaterial.ts). */
const SPOT_ANGLE = 3.13;
const SHADOW_DEPTH = 7;
/** Shadow bias as a distance toward the light: a petal's thickness and a little more. */
const BIAS_M = 0.0016;

export interface LightRig {
  /** Identifies the shadow map of the sun or moon. */
  readonly keyShadowCamera: THREE.Camera;
  setSubject(subject: Subject): void;
  setState(state: SceneState): void;
  setShadowMapSize(size: number): void;
  /** Move every light to its sample for pass `i`. */
  sample(i: number): void;
}

export function createLightRig(scene: THREE.Scene): LightRig {
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  const room = new THREE.DirectionalLight(0xffffff, 1);
  const sky = new THREE.SpotLight(0xffffff, 1, 0, SPOT_ANGLE, 0.001, 2);
  const bounce = new THREE.SpotLight(0xffffff, 1, 0, SPOT_ANGLE, 0.001, 2);
  const lights = [sun, room, sky, bounce] as const;
  for (const light of lights) {
    light.castShadow = true;
    light.shadow.radius = 1;
    light.shadow.normalBias = 0;
    scene.add(light, light.target);
  }

  const subject: Subject = { center: new THREE.Vector3(0, 0.25, 0), radius: 0.36 };
  let state: SceneState | null = null;

  const direction = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const point = new THREE.Vector3();

  function placeDirectional(light: THREE.DirectionalLight, toward: THREE.Vector3): void {
    light.position.copy(subject.center).addScaledVector(toward, 2);
    light.target.position.copy(subject.center);
  }

  /** Fit a spot light's shadow camera around the subject, so its map is not wasted on the room. */
  function placeSpot(light: THREE.SpotLight, from: THREE.Vector3): void {
    light.position.copy(from);
    light.target.position.copy(subject.center);
    const d = from.distanceTo(subject.center);
    const r = subject.radius;
    const near = Math.max(0.02, d - r);
    const far = d + 6;
    const camera = light.shadow.camera;
    camera.near = near;
    camera.far = far;
    const half = Math.min(1.35, Math.asin(Math.min(0.97, r / Math.max(d, r * 1.03))));
    light.shadow.focus = half / light.angle;
    camera.updateProjectionMatrix();
    light.shadow.bias = (-BIAS_M * far * near) / ((far - near) * d * d);
  }

  function sampleSun(s: SceneState, i: number): void {
    direction.set(...s.key.direction);
    side.set(0, 1, 0).cross(direction).normalize();
    up.crossVectors(direction, side);
    const [x, y] = diskPoint(
      lowDiscrepancy(i, DIMENSION.disc[0]),
      lowDiscrepancy(i, DIMENSION.disc[1]),
    );
    direction
      .addScaledVector(side, x * s.key.angularRadius)
      .addScaledVector(up, y * s.key.angularRadius)
      .normalize();
    placeDirectional(sun, direction);
    sun.color.setRGB(...s.key.irradiance);
    shared.uKeyDirection.value.copy(direction);
    shared.uKeyIrradiance.value.copy(sun.color);
  }

  function sampleRoom(s: SceneState, i: number): void {
    direction.set(
      ...spherePoint(
        lowDiscrepancy(i, DIMENSION.room[0]),
        lowDiscrepancy(i, DIMENSION.room[1]),
      ),
    );
    placeDirectional(room, direction);
    room.color.setRGB(...s.room);
    if (direction.y < -0.05) room.color.multiply(tint.setRGB(...FROM_BELOW));
    else if (direction.z < -0.5) room.color.multiplyScalar(FROM_WINDOW_WALL);
    room.intensity = 4 * Math.PI;
  }
  const tint = new THREE.Color();

  function sampleSky(s: SceneState, i: number): void {
    const [u, v] = openingPoint(i, ...DIMENSION.window);
    point.set(WINDOW.centerX + u, WINDOW_CENTER_Y + v, WINDOW.z);
    placeSpot(sky, point);
    sky.color.setRGB(...s.sky);
    const throughCurtain = point.x < CURTAIN.edgeX ? 0.45 : 1;
    sky.intensity = WINDOW_AREA * 0.92 * throughCurtain;
    shared.uEmitterNormal.value[0].set(0, 0, 1);
  }

  /** Sunlight that has landed on the table and lights the flowers from below. */
  function sampleTable(s: SceneState, i: number): boolean {
    const [dx, dy, dz] = s.key.direction;
    if (dy < 0.01) return false;
    const [u, v] = openingPoint(i, ...DIMENSION.bounce);
    const x = WINDOW.centerX + u;
    const y = WINDOW_CENTER_Y + v;
    const t = y / dy;
    point.set(x - dx * t, 0.01, WINDOW.z - dz * t);
    if (Math.abs(point.x) > TABLE_HALF_WIDTH || point.z > TABLE_FRONT_Z) return false;
    placeSpot(bounce, point);
    bounce.color.setRGB(...s.key.irradiance).multiply(tint.setRGB(...TABLE_ALBEDO));
    bounce.intensity = (WINDOW_AREA * 0.92 * -dz) / Math.PI;
    shared.uEmitterNormal.value[1].set(0, 1, 0);
    return true;
  }

  function sampleLamp(s: SceneState, i: number): void {
    // A point on the shade; a fresh one every pass gives the lamp its soft edge.
    point.set(
      ...spherePoint(
        lowDiscrepancy(i, DIMENSION.bounce[0]),
        lowDiscrepancy(i, DIMENSION.bounce[1]),
      ),
    );
    point.multiplyScalar(LAMP.radius).add(side.set(...LAMP.position));
    placeSpot(bounce, point);
    bounce.color.setRGB(...s.lamp);
    bounce.intensity = side.set(...LAMP.position).distanceToSquared(subject.center);
    shared.uEmitterNormal.value[1].copy(subject.center).sub(point).normalize();
  }

  return {
    keyShadowCamera: sun.shadow.camera,
    setSubject(next) {
      subject.center.copy(next.center);
      subject.radius = next.radius;
      for (const light of [sun, room]) {
        const camera = light.shadow.camera;
        camera.left = camera.bottom = -next.radius;
        camera.right = camera.top = next.radius;
        camera.near = 0.1;
        camera.far = SHADOW_DEPTH;
        camera.updateProjectionMatrix();
      }
      sun.shadow.bias = -0.0011 / (SHADOW_DEPTH - 0.1);
      room.shadow.bias = -0.002 / (SHADOW_DEPTH - 0.1);
    },
    setState(next) {
      state = next;
    },
    setShadowMapSize(size) {
      for (const light of lights) {
        const mapSize = light === sun ? size : size / 2;
        if (light.shadow.mapSize.x === mapSize) continue;
        light.shadow.mapSize.set(mapSize, mapSize);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
    },
    sample(i) {
      if (!state) return;
      sampleSun(state, i);
      sampleRoom(state, i);
      sampleSky(state, i);
      // The fourth light stands for the sunlit table by day and the lamp by
      // night. Around dusk both count, so the passes take turns.
      const table = luminance(state.key.irradiance) > 0.002;
      const lamp = luminance(state.lamp) > 0;
      const turn = table && lamp ? 2 : 1;
      if (lamp && (!table || i % 2 === 1)) sampleLamp(state, i);
      else if (!table || !sampleTable(state, i)) bounce.intensity = 0;
      bounce.intensity *= turn;
    },
  };
}
