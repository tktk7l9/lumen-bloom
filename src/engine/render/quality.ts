// How much work the renderer may do on this device. The picture is the sum
// of many passes, so a slower device gets fewer passes and pixels, and it is
// measured rather than guessed: the first passes decide.

export interface QualityTier {
  /** Upper limit for rendered pixels; the canvas is scaled up from there. */
  pixels: number;
  /** Passes that make up a finished picture. */
  samples: number;
  /** Side of the shadow map for direct light; the soft lights use half of it. */
  shadowMap: number;
  /** Rays of sunlight followed through a glass vase in every pass. */
  photons: number;
}

export const QUALITY_TIERS: readonly QualityTier[] = [
  { pixels: 3_200_000, samples: 160, shadowMap: 2048, photons: 24_000 },
  { pixels: 1_700_000, samples: 112, shadowMap: 2048, photons: 24_000 },
  { pixels: 950_000, samples: 72, shadowMap: 1024, photons: 16_000 },
  { pixels: 480_000, samples: 44, shadowMap: 1024, photons: 12_000 },
  // Machines without a graphics card.
  { pixels: 240_000, samples: 32, shadowMap: 512, photons: 4_000 },
];

/** Phones start a step lower: their screens are small and heat is a concern. */
export function startingTier(viewportWidth: number, viewportHeight: number, coarsePointer: boolean): number {
  return coarsePointer || Math.min(viewportWidth, viewportHeight) < 600 ? 2 : 1;
}

export interface Pace {
  tier: number;
  /** Passes drawn per animation frame. */
  passesPerFrame: number;
}

const MAX_PASSES_PER_FRAME = 4;
const FAST_FRAME_MS = 21;
const SLOW_FRAME_MS = 70;
const VERY_SLOW_FRAME_MS = 180;
const HOPELESS_FRAME_MS = 450;

/**
 * Adjust to the measured time between animation frames while refining. A
 * change of tier means starting the picture over, so only clearly slow
 * devices step down, and nothing steps back up.
 */
export function adjustPace(pace: Pace, frameMs: number): Pace {
  const last = QUALITY_TIERS.length - 1;
  if (frameMs > SLOW_FRAME_MS && pace.passesPerFrame > 1) return { ...pace, passesPerFrame: 1 };
  if (frameMs > HOPELESS_FRAME_MS) return { ...pace, tier: last };
  if (frameMs > VERY_SLOW_FRAME_MS) return { ...pace, tier: Math.min(last, pace.tier + 2) };
  if (frameMs > SLOW_FRAME_MS) return { ...pace, tier: Math.min(last, pace.tier + 1) };
  if (frameMs < FAST_FRAME_MS) {
    return { ...pace, passesPerFrame: Math.min(MAX_PASSES_PER_FRAME, pace.passesPerFrame + 1) };
  }
  return pace;
}

/** Drawing-buffer size for a viewport: native resolution, limited to the tier's pixels. */
export function bufferSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  tier: QualityTier,
): readonly [width: number, height: number] {
  const width = Math.max(1, cssWidth) * devicePixelRatio;
  const height = Math.max(1, cssHeight) * devicePixelRatio;
  const scale = Math.min(1, Math.sqrt(tier.pixels / (width * height)));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}
