import type { WeatherCondition, WeatherSnapshot } from "../weather/types";
import { luminance } from "./curve";
import {
  type SceneInput,
  type SceneState,
  bloomChanged,
  deriveSceneState,
  needsNewPicture,
} from "./sceneState";

const TOKYO = 35.7;
const NOON = { azimuth: 180, apparentAltitude: 45 };
const NIGHT = { azimuth: 0, apparentAltitude: -40 };
const NO_MOON = { position: { azimuth: 0, apparentAltitude: -30 }, illumination: 0 };
const FULL_MOON = { position: { azimuth: 150, apparentAltitude: 40 }, illumination: 1 };

function snapshot(overrides: Partial<WeatherSnapshot>): WeatherSnapshot {
  return {
    condition: "clear",
    cloudCoverPct: 0,
    precipitationMm: 0,
    temperatureC: 20,
    isDay: true,
    fetchedAt: 0,
    ...overrides,
  };
}

function state(overrides: Partial<SceneInput> = {}): SceneState {
  return deriveSceneState({
    sun: NOON,
    moon: NO_MOON,
    weather: null,
    latitude: TOKYO,
    date: new Date(2026, 5, 15),
    ...overrides,
  });
}

const at = (altitude: number, azimuth = 180): SceneState =>
  state({ sun: { azimuth, apparentAltitude: altitude } });
const under = (condition: WeatherCondition): SceneState => state({ weather: snapshot({ condition }) });

describe("deriveSceneState: day and night", () => {
  it("brightens steadily from midnight to noon", () => {
    const altitudes = [-40, -12, -8, -5, -2, 0, 3, 8, 15, 30, 45];
    const levels = altitudes.map((alt) => luminance(at(alt).sky));
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeGreaterThanOrEqual(levels[i - 1]);
    expect(levels[levels.length - 1] / levels[0]).toBeGreaterThan(100);
  });

  it("shows night darker than day even after the exposure has adapted", () => {
    const seen = (s: SceneState): number => luminance(s.room) * s.exposure;
    expect(at(-40).exposure).toBeGreaterThan(at(45).exposure);
    expect(seen(at(-40))).toBeLessThan(seen(at(45)));
    expect(seen(at(-40))).toBeGreaterThan(0);
  });

  it("has no direct sunlight below the horizon, and a warmer, weaker sun near it", () => {
    expect(luminance(at(-5).key.irradiance)).toBe(0);
    const low = at(5).key.irradiance;
    const high = at(45).key.irradiance;
    expect(luminance(low)).toBeLessThan(luminance(high));
    expect(low[2] / low[0]).toBeLessThan(high[2] / high[0]);
  });

  it("switches the lamp and the lights outside on after sunset", () => {
    expect(luminance(at(20).lamp)).toBe(0);
    expect(at(20).outside.lights).toBe(0);
    expect(luminance(at(-10).lamp)).toBeGreaterThan(0);
    expect(at(-10).outside.lights).toBe(1);
  });

  it("puts the morning light on the left and the evening light on the right", () => {
    expect(at(10, 110).key.direction[0]).toBeLessThan(-0.5);
    expect(at(10, 250).key.direction[0]).toBeGreaterThan(0.5);
  });
});

describe("deriveSceneState: moon", () => {
  it("lights the sill at night, by its phase", () => {
    const full = state({ sun: NIGHT, moon: FULL_MOON });
    const half = state({ sun: NIGHT, moon: { ...FULL_MOON, illumination: 0.5 } });
    expect(luminance(full.key.irradiance)).toBeGreaterThan(0);
    expect(luminance(half.key.irradiance)).toBeCloseTo(luminance(full.key.irradiance) / 2, 6);
    expect(full.key.irradiance[2]).toBeGreaterThan(full.key.irradiance[0]);
  });

  it("does not matter by day or below the horizon", () => {
    expect(state({ moon: FULL_MOON }).key).toEqual(state().key);
    expect(luminance(state({ sun: NIGHT }).key.irradiance)).toBe(0);
  });
});

describe("deriveSceneState: weather", () => {
  it("takes the sun away in rain, fog, snow and storms and keeps the skylight", () => {
    for (const condition of ["rain", "fog", "snow", "storm"] as const) {
      const s = under(condition);
      expect(luminance(s.key.irradiance)).toBe(0);
      expect(luminance(s.sky)).toBeGreaterThan(0);
      expect(luminance(s.sky)).toBeLessThan(luminance(under("clear").sky));
    }
  });

  it("softens the shadows when the cloud gets thicker", () => {
    const cover = (pct: number): SceneState =>
      state({ weather: snapshot({ condition: "cloudy", cloudCoverPct: pct }) });
    expect(cover(20).key.angularRadius).toBeLessThan(cover(90).key.angularRadius);
    expect(luminance(cover(20).key.irradiance)).toBeGreaterThan(luminance(cover(90).key.irradiance));
  });

  it("turns a blue sky gray", () => {
    const blueness = (s: SceneState): number => s.outside.zenith[2] / s.outside.zenith[0];
    expect(blueness(under("clear"))).toBeGreaterThan(1.5);
    expect(blueness(under("rain"))).toBeLessThan(1.2);
  });

  it("passes the season and the weather through", () => {
    expect(state().season.month).toBe(5);
    expect(state({ latitude: -34 }).season.month).toBe(11);
    expect(under("storm").weather.lightning).toBe(true);
  });
});

describe("needsNewPicture", () => {
  it("keeps the picture while nothing visible has changed", () => {
    expect(needsNewPicture(state(), state())).toBe(false);
    expect(needsNewPicture(at(45, 180), at(45.05, 180.2))).toBe(false);
  });

  it("follows the sun every couple of minutes", () => {
    expect(needsNewPicture(at(45, 180), at(45, 182))).toBe(true);
  });

  it("does not chase the moon's direction when it gives no light", () => {
    const moonAt = (azimuth: number): SceneState =>
      state({ sun: NIGHT, moon: { position: { azimuth, apparentAltitude: 40 }, illumination: 0 } });
    expect(needsNewPicture(moonAt(100), moonAt(250))).toBe(false);
  });

  it("reacts to weather, season, sky, sunlight and lamp", () => {
    expect(needsNewPicture(under("clear"), under("snow"))).toBe(true);
    expect(needsNewPicture(state(), state({ date: new Date(2026, 6, 15) }))).toBe(true);
    expect(needsNewPicture(at(-1), at(-1.6))).toBe(true);
    const base = state();
    expect(needsNewPicture(base, { ...base, lamp: [0.2, 0.1, 0.05] })).toBe(true);
    expect(needsNewPicture(base, { ...base, sky: [0.5, 0.5, 0.5] })).toBe(true);
    expect(needsNewPicture(base, { ...base, key: { ...base.key, irradiance: [5, 5, 5] } })).toBe(true);
  });
});

describe("bloomChanged", () => {
  const stage = { openness: 0.5, shedProgress: 0.2 };

  it("ignores what the eye cannot see and reports the rest", () => {
    expect(bloomChanged(stage, { openness: 0.505, shedProgress: 0.205 })).toBe(false);
    expect(bloomChanged(stage, { openness: 0.6, shedProgress: 0.2 })).toBe(true);
    expect(bloomChanged(stage, { openness: 0.5, shedProgress: 0.3 })).toBe(true);
  });
});
