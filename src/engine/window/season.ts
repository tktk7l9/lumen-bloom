// The garden outside through the year. The view is far out of focus, so a
// month is just a handful of colors and how much of the trees is in leaf.

import type { Rgb } from "../scene-state/curve";

export interface GardenSeason {
  /** Month index 0–11 as the northern hemisphere counts it. */
  month: number;
  /** Shaded and sunlit foliage, linear reflectance. */
  leafDark: Rgb;
  leafLight: Rgb;
  /** Flowers, autumn leaves or bare twigs scattered through the trees. */
  accent: Rgb;
  /** Share of the canopy that wears the accent color, 0–1. */
  accentShare: number;
  /** How closed the canopy is, 0 (bare) – 1 (dense). */
  cover: number;
  /** Lawn and shrubs at the bottom of the view. */
  ground: Rgb;
}

type Row = readonly [leafDark: Rgb, leafLight: Rgb, accent: Rgb, accentShare: number, cover: number, ground: Rgb];

const WINTER_DARK: Rgb = [0.05, 0.07, 0.04];
const WINTER_LIGHT: Rgb = [0.17, 0.2, 0.1];
const TWIGS: Rgb = [0.2, 0.15, 0.11];
const STRAW: Rgb = [0.27, 0.23, 0.13];

const MONTHS: readonly Row[] = [
  [WINTER_DARK, WINTER_LIGHT, TWIGS, 0.62, 0.52, STRAW],
  [WINTER_DARK, WINTER_LIGHT, TWIGS, 0.58, 0.52, STRAW],
  [[0.064, 0.087, 0.048], [0.267, 0.33, 0.158], [0.55, 0.36, 0.4], 0.3, 0.56, [0.243, 0.274, 0.149]],
  [[0.067, 0.114, 0.044], [0.353, 0.454, 0.189], [0.74, 0.5, 0.55], 0.42, 0.66, [0.233, 0.327, 0.14]],
  [[0.059, 0.113, 0.043], [0.348, 0.48, 0.176], [0.464, 0.581, 0.253], 0.2, 0.78, [0.217, 0.334, 0.132]],
  [[0.048, 0.095, 0.04], [0.259, 0.392, 0.142], [0.316, 0.433, 0.191], 0.15, 0.84, [0.178, 0.295, 0.116]],
  [[0.038, 0.084, 0.03], [0.22, 0.352, 0.118], [0.311, 0.405, 0.155], 0.12, 0.88, [0.168, 0.285, 0.106]],
  [[0.046, 0.085, 0.031], [0.245, 0.354, 0.12], [0.362, 0.409, 0.159], 0.14, 0.86, [0.193, 0.287, 0.108]],
  [[0.056, 0.095, 0.033], [0.272, 0.365, 0.131], [0.42, 0.4, 0.1], 0.14, 0.82, [0.202, 0.288, 0.116]],
  [[0.063, 0.087, 0.04], [0.302, 0.341, 0.138], [0.5, 0.34, 0.08], 0.22, 0.76, [0.225, 0.272, 0.124]],
  [[0.08, 0.07, 0.03], [0.4, 0.3, 0.09], [0.56, 0.2, 0.06], 0.46, 0.68, [0.27, 0.24, 0.1]],
  [WINTER_DARK, WINTER_LIGHT, [0.34, 0.2, 0.1], 0.5, 0.56, STRAW],
];

/** The garden for a date; six months shifted in the southern hemisphere, like the flowers. */
export function gardenSeason(date: Date, latitude: number): GardenSeason {
  const month = (date.getMonth() + (latitude < 0 ? 6 : 0)) % 12;
  const [leafDark, leafLight, accent, accentShare, cover, ground] = MONTHS[month];
  return { month, leafDark, leafLight, accent, accentShare, cover, ground };
}
