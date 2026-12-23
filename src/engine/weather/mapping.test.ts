import { weatherLook, wmoToCondition } from "./mapping";
import type { WeatherCondition, WeatherSnapshot } from "./types";

describe("wmoToCondition", () => {
  const table: Array<[number, ReturnType<typeof wmoToCondition>]> = [
    [0, "clear"],
    [1, "cloudy"],
    [2, "cloudy"],
    [3, "cloudy"],
    [45, "fog"],
    [48, "fog"],
    [51, "rain"],
    [55, "rain"],
    [61, "rain"],
    [67, "rain"],
    [80, "rain"],
    [82, "rain"],
    [71, "snow"],
    [75, "snow"],
    [77, "snow"],
    [85, "snow"],
    [86, "snow"],
    [95, "storm"],
    [99, "storm"],
    [4, "cloudy"], // unassigned code — falls back
    [49, "cloudy"],
    [68, "cloudy"],
    [200, "storm"], // way out of range but >=95, treated as storm
  ];

  it.each(table)("maps WMO code %i to %s", (code, expected) => {
    expect(wmoToCondition(code)).toBe(expected);
  });
});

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

describe("weatherLook", () => {
  it("shows a clear sky while the weather is unknown", () => {
    expect(weatherLook(null)).toEqual(weatherLook(snapshot({ condition: "clear" })));
    expect(weatherLook(null)).toMatchObject({ direct: 1, cloud: 0, rain: 0, snow: 0, lightning: false });
  });

  it("keeps every quantity within 0 to 1 for every condition", () => {
    const conditions: WeatherCondition[] = ["clear", "cloudy", "fog", "rain", "snow", "storm"];
    for (const condition of conditions) {
      const { lightning, ...levels } = weatherLook(
        snapshot({ condition, cloudCoverPct: 130, precipitationMm: 60, temperatureC: -30 }),
      );
      expect(lightning).toBe(condition === "storm");
      for (const level of Object.values(levels)) {
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });

  it("follows the cloud cover from a few clouds to a closed sky", () => {
    const few = weatherLook(snapshot({ condition: "cloudy", cloudCoverPct: 30 }));
    const half = weatherLook(snapshot({ condition: "cloudy", cloudCoverPct: 60 }));
    const closed = weatherLook(snapshot({ condition: "cloudy", cloudCoverPct: 100 }));
    expect(few.direct).toBeGreaterThan(0.9);
    expect(half.direct).toBeLessThan(few.direct);
    expect(closed.direct).toBeLessThan(half.direct);
    expect(closed.direct).toBeGreaterThan(0);
    expect(closed.veil).toBeGreaterThan(few.veil);
  });

  it("scales rain with precipitation, with a visible minimum", () => {
    expect(weatherLook(snapshot({ condition: "rain", precipitationMm: 0 })).rain).toBeCloseTo(0.25, 5);
    expect(weatherLook(snapshot({ condition: "rain", precipitationMm: 2.5 })).rain).toBeCloseTo(0.5, 5);
    expect(weatherLook(snapshot({ condition: "storm", precipitationMm: 50 })).rain).toBe(1);
    expect(weatherLook(snapshot({ condition: "clear", precipitationMm: 2 })).rain).toBe(0);
  });

  it("snows and lies white only when it is snowing", () => {
    const snowing = weatherLook(snapshot({ condition: "snow", precipitationMm: 5, temperatureC: -1 }));
    expect(snowing).toMatchObject({ snow: 1, snowCover: 1, rain: 0, direct: 0 });
    expect(weatherLook(snapshot({ condition: "rain" }))).toMatchObject({ snow: 0, snowCover: 0 });
  });

  it("grows frost below freezing only", () => {
    expect(weatherLook(snapshot({ temperatureC: 3 })).frost).toBe(0);
    expect(weatherLook(snapshot({ temperatureC: -3 })).frost).toBeCloseTo(0.5, 5);
    expect(weatherLook(snapshot({ temperatureC: -15 })).frost).toBe(1);
  });
});
