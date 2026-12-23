// Where the sun (or moon) stands as seen through the window.
//
// The window faces the equator: south in the northern hemisphere, north in
// the southern. That is the side the sun is on for most of the day, so the
// morning light comes from the left in Japan and the evening light from the
// right. Scene axes: +X right, +Y up, −Z out through the window.

import { sunDirection } from "../geometry/sunVector";

export type Direction = readonly [x: number, y: number, z: number];

// In summer the sun rises and sets behind the wall, and at noon it stands so
// high that its light only grazes the sill. A true window would lose it
// then. This keeps it in front of the glass by at least this much (staging,
// not astronomy), without a jump at any time of day.
const MIN_FORWARD = 0.6;
const BLEND = 0.15;

/** Compass azimuth the window looks out to, in degrees. */
export function windowAzimuthDeg(latitude: number): number {
  return latitude < 0 ? 0 : 180;
}

/** Unit vector toward a body at (azimuth, altitude), in scene axes, with nothing adjusted. */
export function toWindowAxes(azimuthDeg: number, altitudeDeg: number, latitude: number): Direction {
  const [x, y, z] = sunDirection(azimuthDeg - windowAzimuthDeg(latitude), altitudeDeg);
  return [x, y, z];
}

/** Unit vector toward the light, kept in front of the window. */
export function windowLightDirection(
  azimuthDeg: number,
  altitudeDeg: number,
  latitude: number,
): Direction {
  const [x, y, z] = toWindowAxes(azimuthDeg, altitudeDeg, latitude);
  const forward = -z;
  // Smooth maximum of `forward` and MIN_FORWARD.
  const gap = forward - MIN_FORWARD;
  const kept = (forward + MIN_FORWARD + Math.hypot(gap, BLEND)) / 2;
  const length = Math.hypot(x, y, kept);
  return [x / length, y / length, -kept / length];
}

/** Angle between two unit vectors, in degrees. */
export function angleBetweenDeg(a: Direction, b: Direction): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
}
