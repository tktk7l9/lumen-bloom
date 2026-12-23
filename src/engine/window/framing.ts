// Where the camera stands. It looks at the vase from the same direction for
// every arrangement and only steps back far enough to fit it, so a tall
// branch and a small bouquet both fill the picture, on a wide screen as on a phone.

export interface SubjectBounds {
  /** Highest point above the table. */
  topM: number;
  /** Farthest point from the vase's axis, seen from the front. */
  halfWidthM: number;
}

export interface Framing {
  position: readonly [x: number, y: number, z: number];
  target: readonly [x: number, y: number, z: number];
  /** Distance from the camera to the vase: where the lens is focused. */
  distanceM: number;
}

export const FIELD_OF_VIEW_DEG = 19;
/** Unit direction from the vase to the camera: a little from the left, looking slightly down. */
const TOWARD_CAMERA = [-0.189, 0.121, 0.9745] as const;

/** Height of the picture as a multiple of the arrangement's. */
const HEIGHT_MARGIN = 1.16;
const WIDTH_MARGIN = 1.24;
/** Which height of the subject sits in the middle of a wide picture. */
const CENTER_WIDE = 0.475;
/** A tall picture has room to spare; the lower part of it belongs to the info card. */
const CENTER_TALL = 0.24;
const MIN_TOP_M = 0.36;

export function frameSubject(bounds: SubjectBounds, aspect: number): Framing {
  const top = Math.max(bounds.topM, MIN_TOP_M);
  const halfTan = Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360);
  const forHeight = (top * HEIGHT_MARGIN) / 2 / halfTan;
  const forWidth = (bounds.halfWidthM * WIDTH_MARGIN) / (halfTan * aspect);
  const distanceM = Math.max(forHeight, forWidth);
  // 0 while the height decides, approaching 1 as the picture gets narrower.
  const spare = 1 - forHeight / distanceM;
  const center = top * (CENTER_WIDE + (CENTER_TALL - CENTER_WIDE) * Math.min(1, spare * 2));
  return {
    position: [
      TOWARD_CAMERA[0] * distanceM,
      center + TOWARD_CAMERA[1] * distanceM,
      TOWARD_CAMERA[2] * distanceM,
    ],
    target: [0, center, 0],
    distanceM,
  };
}
