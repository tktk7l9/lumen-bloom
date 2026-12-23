/** Render layers. The room itself is on layer 0, which every camera sees. */
export const LAYER = {
  /** Walls and lamp behind the camera: only reflections show them. */
  reflectedOnly: 1,
  /** Flowers and vase: in the picture, but not in the room that they reflect. */
  subject: 2,
} as const;
