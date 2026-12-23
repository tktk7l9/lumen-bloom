export type WeatherCondition = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";

export interface WeatherSnapshot {
  condition: WeatherCondition;
  cloudCoverPct: number;
  /** Current-hour precipitation, mm — used to scale rain and snow. */
  precipitationMm: number;
  temperatureC: number;
  isDay: boolean;
  /** epoch ms this snapshot was fetched, for staleness checks. */
  fetchedAt: number;
}

export type WeatherFetchResult =
  | { ok: true; snapshot: WeatherSnapshot }
  | { ok: false; error: "network" | "http" | "parse" };

/** What the weather does to the light and to the view through the window. */
export interface WeatherLook {
  /** Share of direct sun- or moonlight that gets through, 0–1. */
  direct: number;
  /** Cloud in front of the sun blurs its edge: 0 = sharp disc, 1 = a wide glow. */
  veil: number;
  /** Brightness of the sky compared with a clear one. */
  sky: number;
  /** 0 = blue sky, 1 = white or gray cloud. */
  cloud: number;
  /** Contrast the air takes from the garden outside, 0–1. */
  haze: number;
  /** Drops on the glass and rain behind it, 0–1. */
  rain: number;
  /** Falling snow, 0–1. */
  snow: number;
  /** Snow lying on the sill outside and in the garden, 0–1. */
  snowCover: number;
  /** Ice creeping in from the edges of the panes, 0–1. */
  frost: number;
  /** Occasional lightning flashes. */
  lightning: boolean;
}
