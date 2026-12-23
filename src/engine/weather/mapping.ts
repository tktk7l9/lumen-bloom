// WMO weather-code interpretation → coarse condition bucket, and
// condition → what it does to the scene. See https://open-meteo.com/en/docs
// ("WMO Weather interpretation codes") for the code table.

import { clamp } from "../util/clamp";
import type { WeatherCondition, WeatherLook, WeatherSnapshot } from "./types";

export function wmoToCondition(code: number): WeatherCondition {
  if (code === 0) return "clear";
  if (code >= 1 && code <= 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) return "snow";
  if (code >= 95) return "storm";
  return "cloudy"; // unassigned WMO code — a neutral, plausible fallback
}

type SkyLook = Pick<WeatherLook, "direct" | "veil" | "sky" | "cloud" | "haze">;

const CLEAR: SkyLook = { direct: 1, veil: 0, sky: 1, cloud: 0, haze: 0 };

// Under rain, snow and fog the sun does not get through at all; the soft
// light of the whole sky is what is left.
const SKIES: Record<Exclude<WeatherCondition, "cloudy">, SkyLook> = {
  clear: CLEAR,
  fog: { direct: 0, veil: 1, sky: 0.85, cloud: 1, haze: 0.8 },
  rain: { direct: 0, veil: 1, sky: 0.62, cloud: 1, haze: 0.3 },
  snow: { direct: 0, veil: 1, sky: 0.8, cloud: 1, haze: 0.45 },
  storm: { direct: 0, veil: 1, sky: 0.3, cloud: 1, haze: 0.35 },
};

/**
 * Cloudy is the state the wallpaper sits in most often, and it runs from a
 * few clouds to a closed sky, so it follows the measured cloud cover.
 */
function cloudySky(cover: number): SkyLook {
  const thick = cover * cover;
  return { direct: 1 - 0.85 * thick, veil: thick, sky: 1 - 0.18 * thick, cloud: cover, haze: 0.08 * cover };
}

const PRECIPITATION_FOR_FULL_INTENSITY_MM = 5;
/** Even a trace of rain or snow should be visible as such. */
const MIN_PRECIPITATION = 0.25;
/** Ice starts on the panes at freezing and covers their edges at −6 °C. */
const FROST_RANGE_C = 6;

/** Weather snapshot → scene look; null means the weather is not known, shown as a clear sky. */
export function weatherLook(snapshot: WeatherSnapshot | null): WeatherLook {
  if (!snapshot) {
    return { ...CLEAR, rain: 0, snow: 0, snowCover: 0, frost: 0, lightning: false };
  }
  const { condition, temperatureC } = snapshot;
  const sky =
    condition === "cloudy" ? cloudySky(clamp(snapshot.cloudCoverPct / 100, 0, 1)) : SKIES[condition];
  const precipitation = clamp(
    snapshot.precipitationMm / PRECIPITATION_FOR_FULL_INTENSITY_MM,
    MIN_PRECIPITATION,
    1,
  );
  return {
    ...sky,
    rain: condition === "rain" || condition === "storm" ? precipitation : 0,
    snow: condition === "snow" ? precipitation : 0,
    snowCover: condition === "snow" ? 1 : 0,
    frost: clamp(-temperatureC / FROST_RANGE_C, 0, 1),
    lightning: condition === "storm",
  };
}
