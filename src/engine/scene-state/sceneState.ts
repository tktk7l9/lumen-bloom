// Sun, moon and weather → everything the renderer needs to light the window
// scene. The units are relative: 10 is direct sunlight around noon, and the
// other levels keep a believable ratio to it, so one exposure rule works
// from noon to a moonless night. A staging curve, not photometry.

import type { MoonPosition } from "../astro/lunar";
import type { SunPosition } from "../astro/solar";
import type { BloomStage } from "../bloomCycle";
import { clamp } from "../util/clamp";
import { weatherLook } from "../weather/mapping";
import type { WeatherLook, WeatherSnapshot } from "../weather/types";
import { type GardenSeason, gardenSeason } from "../window/season";
import { type Direction, angleBetweenDeg, toWindowAxes, windowLightDirection } from "../window/windowSun";
import { kelvinToRgb01 } from "./colorTemp";
import {
  type ColorCurve,
  type Curve,
  type Rgb,
  add,
  colorCurve,
  linearCurve,
  logCurve,
  luminance,
  mix,
  multiply,
  scale,
} from "./curve";

/** The one light with hard edges: the sun by day, the moon by night. */
export interface KeyLight {
  direction: Direction;
  /** Irradiance on a surface facing it. */
  irradiance: Rgb;
  /** Angular radius in radians: how soft the shadow edges are. */
  angularRadius: number;
}

/** What is seen through the glass, far out of focus. */
export interface OutsideLook {
  zenith: Rgb;
  horizon: Rgb;
  /** Light around the sun (or moon), and where that is. */
  glow: Rgb;
  glowDirection: Direction;
  /** Light falling on the garden from the sky, and from the sun. */
  gardenSky: Rgb;
  gardenSun: Rgb;
  /** Windows and street lamps, 0 by day – 1 at night. */
  lights: number;
}

export interface SceneState {
  key: KeyLight;
  /** Average radiance of the view, which lights the room through the opening. */
  sky: Rgb;
  /** Radiance of the room itself, after the light has bounced around in it. */
  room: Rgb;
  /** Irradiance from the room's lamp on the flowers; black by day. */
  lamp: Rgb;
  outside: OutsideLook;
  season: GardenSeason;
  weather: WeatherLook;
  exposure: number;
}

export interface MoonInput {
  position: Pick<MoonPosition, "azimuth" | "apparentAltitude">;
  /** Illuminated fraction of the disk, 0–1. */
  illumination: number;
}

export interface SceneInput {
  sun: Pick<SunPosition, "azimuth" | "apparentAltitude">;
  moon: MoonInput;
  weather: WeatherSnapshot | null;
  latitude: number;
  date: Date;
}

const SUN_IRRADIANCE = 10;
const MOON_IRRADIANCE = 0.3;
const MOON_COLOR: Rgb = [0.62, 0.77, 1];
const LAMP_IRRADIANCE = 0.42;
const LAMP_COLOR: Rgb = [1, 0.6, 0.3];
/** Real angular radius of the sun, a little widened by haze near it. */
const DISC_RADIUS = 0.0055;
const VEILED_RADIUS = 0.05;

/** Sky radiance by sun altitude, clear sky. */
const SKY_LEVEL: Curve = [
  [-14, 0.006],
  [-9, 0.012],
  [-6, 0.045],
  [-3, 0.16],
  [0, 0.42],
  [5, 0.82],
  [12, 1.2],
  [25, 1.65],
  [45, 1.95],
];

const SKY_COLOR: ColorCurve = [
  [-12, [0.5, 0.68, 1.2]],
  [-5, [0.55, 0.72, 1.2]],
  [-1, [0.88, 0.88, 1.05]],
  [4, [1.02, 0.96, 0.92]],
  [15, [0.95, 0.98, 1]],
];

const ZENITH_COLOR: ColorCurve = [
  [-12, [0.32, 0.5, 1.25]],
  [-4, [0.36, 0.55, 1.25]],
  [3, [0.55, 0.75, 1.15]],
  [20, [0.58, 0.8, 1.15]],
];

const HORIZON_COLOR: ColorCurve = [
  [-12, [0.7, 0.75, 1.1]],
  [-5, [1.05, 0.85, 0.95]],
  [0, [1.6, 1.0, 0.65]],
  [8, [1.35, 1.2, 1]],
  [25, [1.22, 1.24, 1.22]],
];

const CLOUD_COLOR: Rgb = [1.05, 1.08, 1.12];

const KELVIN: Curve = [
  [-1, 2100],
  [4, 3000],
  [12, 4300],
  [40, 5700],
];

/** Kasten–Young relative air mass: 1 overhead, about 38 at the horizon. */
function airMass(altitudeDeg: number): number {
  const alt = Math.max(0, altitudeDeg);
  return 1 / (Math.sin((alt * Math.PI) / 180) + 0.50572 * (alt + 6.07995) ** -1.6364);
}

function smoothstep(from: number, to: number, x: number): number {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Black-body color in linear light, normalized to its strongest channel. */
function warmth(kelvin: number): Rgb {
  const [r, g, b] = kelvinToRgb01(kelvin);
  return [r ** 2.2, g ** 2.2, b ** 2.2];
}

function sunIrradiance(altitudeDeg: number): Rgb {
  const level =
    SUN_IRRADIANCE * Math.exp(-0.11 * (airMass(altitudeDeg) - 1)) * smoothstep(-1.2, 1.5, altitudeDeg);
  return scale(warmth(linearCurve(KELVIN, altitudeDeg)), level);
}

function moonIrradiance(moon: MoonInput, sunAltitudeDeg: number): Rgb {
  const night = 1 - smoothstep(-9, -3, sunAltitudeDeg);
  const height = smoothstep(0, 18, moon.position.apparentAltitude);
  return scale(MOON_COLOR, MOON_IRRADIANCE * night * height * clamp(moon.illumination, 0, 1));
}

/** The camera opens up in the dark, but not all the way: night stays darker than day. */
function exposureFor(roomLevel: number): number {
  return clamp(0.82 * (roomLevel / 0.58) ** -0.62, 0.6, 6);
}

export function deriveSceneState({ sun, moon, weather, latitude, date }: SceneInput): SceneState {
  const look = weatherLook(weather);
  const altitude = sun.apparentAltitude;

  // Sun and moon share one light: by the time the moon counts, the sun is gone.
  const sunLight = sunIrradiance(altitude);
  const moonLight = moonIrradiance(moon, altitude);
  const byDay = luminance(sunLight) >= luminance(moonLight);
  const body = byDay ? sun : moon.position;
  const clearKey = byDay ? sunLight : moonLight;
  const key: KeyLight = {
    direction: windowLightDirection(body.azimuth, Math.max(body.apparentAltitude, 0), latitude),
    irradiance: scale(clearKey, look.direct),
    angularRadius: DISC_RADIUS + (VEILED_RADIUS - DISC_RADIUS) * look.veil,
  };

  const skyLevel = logCurve(SKY_LEVEL, altitude) * look.sky;
  const sky = scale(mix(colorCurve(SKY_COLOR, altitude), CLOUD_COLOR, look.cloud * 0.7), skyLevel);

  const lampOn = 1 - smoothstep(-5, 1.5, altitude);
  const lamp = scale(LAMP_COLOR, LAMP_IRRADIANCE * lampOn);

  // Light that came in through the glass and has bounced off floor and walls.
  const entering = -key.direction[2];
  const room = add(
    add(multiply(scale(sky, 0.2), [1.04, 1, 0.94]), multiply(scale(key.irradiance, 0.03 * entering), [1, 0.95, 0.86])),
    scale(lamp, 0.075),
  );

  const zenith = scale(colorCurve(ZENITH_COLOR, altitude), 0.95 * skyLevel);
  const horizon = scale(colorCurve(HORIZON_COLOR, altitude), 1.05 * skyLevel);
  const cloudy = scale(CLOUD_COLOR, 1.12 * skyLevel);
  const outside: OutsideLook = {
    zenith: mix(zenith, cloudy, look.cloud * 0.92),
    horizon: mix(horizon, cloudy, look.cloud * 0.85),
    glow: scale(byDay ? warmth(linearCurve(KELVIN, altitude)) : MOON_COLOR, luminance(clearKey) * 0.16 * look.direct),
    glowDirection: toWindowAxes(body.azimuth, body.apparentAltitude, latitude),
    gardenSky: scale(sky, 2.1),
    gardenSun: key.irradiance,
    lights: 1 - smoothstep(-6, 0, altitude),
  };

  return {
    key,
    sky,
    room,
    lamp,
    outside,
    season: gardenSeason(date, latitude),
    weather: look,
    exposure: exposureFor(luminance(room)),
  };
}

/** Largest relative change between two colors, 0 = equal; `floor` hides changes too dim to see. */
function colorChange(a: Rgb, b: Rgb, floor: number): number {
  return Math.max(...a.map((v, i) => Math.abs(v - b[i]) / (Math.max(v, b[i]) + floor)));
}

const KEY_TURN_DEG = 0.6;
const LEVEL_CHANGE = 0.04;
const BLOOM_CHANGE = 0.012;

/**
 * Whether the finished picture for `shown` no longer fits `next`. The sun
 * creeps along all day; a new picture every couple of minutes follows it
 * closely enough, and in between nothing has to be drawn.
 */
export function needsNewPicture(shown: SceneState, next: SceneState): boolean {
  if (shown.season.month !== next.season.month) return true;
  if (Object.entries(next.weather).some(([k, v]) => Math.abs(Number(v) - Number(shown.weather[k as keyof WeatherLook])) > 0.02)) {
    return true;
  }
  const floor = 0.02 / next.exposure;
  if (
    luminance(next.key.irradiance) > floor &&
    angleBetweenDeg(shown.key.direction, next.key.direction) > KEY_TURN_DEG
  ) {
    return true;
  }
  return (
    colorChange(shown.key.irradiance, next.key.irradiance, floor) > LEVEL_CHANGE ||
    colorChange(shown.sky, next.sky, floor) > LEVEL_CHANGE ||
    colorChange(shown.lamp, next.lamp, floor) > LEVEL_CHANGE
  );
}

/** Whether the flowers have visibly opened, or dropped petals, since `shown`. */
export function bloomChanged(shown: BloomStage, next: BloomStage): boolean {
  return (
    Math.abs(shown.openness - next.openness) > BLOOM_CHANGE ||
    Math.abs(shown.shedProgress - next.shedProgress) > BLOOM_CHANGE
  );
}
