import * as THREE from "three";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { type DiscOptions, type StamenOptions, createCalyx, createDisc, createStamens, petalMaterial } from "./parts";
import { type Paint, petalGeometry } from "./petalGeometry";
import { type Frame, type Part, type Plant, closedPose, perColor, petalPose, vary, within } from "./plant";

// A flower made of separate petals in one or a few whorls, with whatever
// sits in its middle. Daisies, lilies, irises and cherry blossoms are all
// described this way; how they sit on the plant is up to their builders.

export interface Whorl {
  count: number;
  /** Angle above the plane the flower lies in. */
  tiltDeg: number;
  /** Petal length as a share of the flower's radius. */
  length: number;
  /** Turn against the first whorl, in petal widths. */
  turn?: number;
  width?: number;
  heightM?: number;
  /** For whorls with petals of their own. */
  petal?: PetalShapeOptions;
  paint?: (color: THREE.Color) => Paint;
}

export interface Blossom {
  /** Radius of the open flower the sizes below are meant for. */
  radiusM: number;
  petal: PetalShapeOptions;
  paint: (color: THREE.Color) => Paint;
  /** How much every petal differs from the next, and how matte it is. */
  ruffle?: number;
  roughness?: number;
  whorls: readonly Whorl[];
  /** Where the petals are attached, as a share of the radius. */
  attach: number;
  /**
   * For flowers with a wide center: its size in the bud, as a share of the
   * open flower's. The rays close over it instead of standing up around the axis.
   */
  budCenter?: number;
  /** Random differences in the angle of the petals. */
  tiltJitterDeg?: number;
  disc?: DiscOptions;
  stamens?: Omit<StamenOptions, "shedAt"> & { filamentHex: number; antherHex: number; threadM?: number };
  pistil?: { lengthM: number; hex: number; tipHex: number; threadM: number; tipM: number };
  calyx?: { radiusM: number; depthM: number; hex: number };
}

export interface BlossomOptions {
  radiusM?: number;
  /** Picks the color, 0–1. */
  colorSeed?: number;
  /** 1 is fully open, 0 a closed bud that stays closed. */
  open?: number;
  /** When its petals fall, 0–1; every petal in its own time by default. */
  shedAt?: number;
}

const BUD_TILT_DEG = 86;
const BUD_LENGTH = 0.62;
/** Rays in the bud lean inward over the disc. */
const OVER_CENTER_DEG = 122;

export function createBlossoms(
  plant: Plant,
  style: Blossom,
  paletteHex: readonly number[],
): { add(frame: Frame, options?: BlossomOptions): void; petals(): Part[] } {
  // Whorls that share a petal also share its geometry.
  const kinds = [...new Set(style.whorls.map((w) => w.petal ?? style.petal))];
  const material = petalMaterial(style.ruffle, style.roughness);
  const colored = kinds.map((shape) => {
    const paint = style.whorls.find((w) => (w.petal ?? style.petal) === shape)?.paint ?? style.paint;
    return perColor(paletteHex, (color) => plant.part("petals", petalGeometry(shape, paint(color)), material));
  });
  const disc = style.disc && createDisc(plant, style.disc.florets < 50 ? 0 : 1);
  const { stamens: s, pistil: p } = style;
  const stamens = s && createStamens(plant, s.filamentHex, s.antherHex, s.threadM);
  const pistils = p && createStamens(plant, p.hex, p.tipHex, p.threadM);
  const calyx = style.calyx && createCalyx(plant, style.calyx.hex);

  const closed: readonly [tiltDeg?: number, gather?: number] =
    style.budCenter ? [OVER_CENTER_DEG, style.budCenter] : [];

  return {
    add(frame, { radiusM = style.radiusM, colorSeed = 0, open = 1, shedAt } = {}) {
      const scale = radiusM / style.radiusM;
      for (const whorl of style.whorls) {
        const part = colored[kinds.indexOf(whorl.petal ?? style.petal)].pick(colorSeed);
        const step = (Math.PI * 2) / whorl.count;
        for (let k = 0; k < whorl.count; k++) {
          const tilt = whorl.tiltDeg + plant.between(-0.5, 0.5) * (style.tiltJitterDeg ?? 6);
          const place = {
            azimuthRad: (k + (whorl.turn ?? 0) + plant.between(-0.14, 0.14)) * step,
            tiltDeg: THREE.MathUtils.lerp(BUD_TILT_DEG, tilt, open),
            lengthM: radiusM * whorl.length * plant.between(0.92, 1.05) * THREE.MathUtils.lerp(BUD_LENGTH, 1, open),
            radiusM: radiusM * style.attach,
            heightM: (whorl.heightM ?? 0) * scale,
            width: (whorl.width ?? 1) * plant.between(0.92, 1.08),
            rollRad: plant.between(-0.12, 0.12),
          };
          part.add(within(frame, petalPose(place)), {
            bud: within(frame, closedPose(place, ...closed)),
            shedAt: shedAt ?? plant.rand(),
            color: vary(plant, 0.12),
          });
        }
      }
      if (style.calyx) calyx?.add(frame, style.calyx.radiusM * scale, style.calyx.depthM * scale);
      if (open < 0.4) return;
      if (style.disc) disc?.add(frame, style.disc, scale);
      if (s) stamens?.add(frame, { ...s, shedAt: shedAt === undefined ? undefined : () => shedAt }, scale * (0.6 + 0.4 * open));
      if (p) {
        pistils?.add(frame, { count: 1, lengthM: p.lengthM, spreadDeg: [2, 8], radiusM: [0, 0], antherM: p.tipM }, scale);
      }
    },
    petals: () => colored.flatMap((c) => c.made()),
  };
}
