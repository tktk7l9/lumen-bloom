import * as THREE from "three";
import type { PetalShapeOptions } from "../../../engine/geometry/petalShape";
import { phyllotaxis } from "../../../engine/geometry/phyllotaxis";
import { bladeSurface, leafSurface, petalSurface, solidSurface, stemSurface } from "../surfaces";
import { type Paint, gradient, petalGeometry } from "./petalGeometry";
import { type Frame, type Part, type Plant, UP, smaller, standing, vary, within } from "./plant";
import { orientedPose } from "../bloomRig";

// Parts that many species share: leaf shapes, flower centers, stamens.

export const white = (): THREE.Color => new THREE.Color(1, 1, 1);

/** Petal tissue for geometry that carries its own colors. */
export const petalMaterial = (ruffle = 1, roughness = 0.6): THREE.MeshStandardMaterial =>
  petalSurface({ vertexColors: true, roughness, ruffle });

export const greenStem = (hex = 0x7f9f52): THREE.MeshStandardMaterial =>
  stemSurface({ color: hex, roughness: 0.66 });

/** Leaf outlines: an oval blade on a short stalk, a lance, a round blade. */
export const LEAF_SHAPES = {
  oval: { width: 0.52, base: 0.1, widest: 0.4, tip: 1.15, stalk: 0.12, fold: 0.5, bend: { start: -0.25, end: 1.1, power: 1.2 }, rows: 14, cols: 8 },
  lance: { width: 0.24, base: 0.3, widest: 0.35, tip: 1.2, fold: 0.55, bend: { start: -0.2, end: 1, power: 1.3 }, rows: 14, cols: 6 },
  round: { width: 0.86, base: 0.25, widest: 0.42, tip: 0.6, stalk: 0.2, fold: 0.3, bend: { start: -0.3, end: 0.9 }, rows: 14, cols: 10 },
} satisfies Record<string, PetalShapeOptions>;

export function leafPart(
  plant: Plant,
  shape: PetalShapeOptions,
  hex = 0x6d9444,
  roughness = 0.6,
  glow = 1,
): Part {
  return plant.part("leaves", leafGeometry(shape, hex), leafSurface({ vertexColors: true, roughness, glow }));
}

/** A leaf that is a little darker at its base. */
export const leafGeometry = (shape: PetalShapeOptions, hex: number): THREE.BufferGeometry =>
  petalGeometry(shape, gradient(new THREE.Color(hex).multiplyScalar(0.8).getHex(), hex));

/** Strap leaves of bulbs and grasses. */
export const bladePart = (plant: Plant, shape: PetalShapeOptions, hex: number, roughness = 0.6): Part =>
  plant.part("leaves", leafGeometry(shape, hex), bladeSurface({ vertexColors: true, roughness }));

/** Long leaves that stand in the vase with the stems and rise over its rim. */
export function addBlades(
  plant: Plant,
  part: Part,
  o: { count: number; lengthM: number; rimYM: number; neckRadiusM: number; leanDeg?: readonly [number, number] },
): void {
  const [least, most] = o.leanDeg ?? [6, 26];
  for (let k = 0; k < o.count; k++) {
    const azimuth = ((k + plant.between(0.1, 0.9)) / o.count) * Math.PI * 2;
    const out = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth) * 0.7).normalize();
    const lean = plant.between(least, most) * THREE.MathUtils.DEG2RAD;
    const along = UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(out, Math.sin(lean));
    const at = out.clone().multiplyScalar(o.neckRadiusM * 0.7).setY(o.rimYM - 0.012);
    const pose = orientedPose(at, along, out.clone().negate(), o.lengthM * plant.between(0.72, 1.12));
    part.add(pose, { bud: smaller(pose, 0.8), color: vary(plant, 0.3) });
  }
}

export interface DiscOptions {
  radiusM: number;
  /** Height of the dome over its rim; negative for a dish. */
  domeM: number;
  florets: number;
  centerHex: number;
  rimHex: number;
  /** Height of a floret relative to its width. */
  tall?: number;
}

/**
 * The tightly packed center of a daisy: florets in a golden-angle spiral on
 * a dome. `detail` 0 is enough for flowers the size of a coin.
 */
export function createDisc(plant: Plant, detail = 1): { add(frame: Frame, o: DiscOptions, scale?: number): void } {
  const florets = plant.part(
    "discs",
    new THREE.IcosahedronGeometry(1, detail),
    solidSurface({ color: 0xffffff, roughness: 0.8 }),
  );
  const center = new THREE.Color();
  const rim = new THREE.Color();
  return {
    add(frame, o, scale = 1) {
      center.set(o.centerHex);
      rim.set(o.rimHex);
      const radius = o.radiusM * scale;
      const dome = o.domeM * scale;
      const size = (radius / Math.sqrt(o.florets)) * 1.02;
      for (const [x, z] of phyllotaxis(o.florets, radius)) {
        const r = Math.min(1, Math.hypot(x, z) / radius);
        const y = dome * (1 - r * r);
        const slope = (-2 * dome * r) / radius;
        const outward = new THREE.Vector3(x, 0, z).normalize();
        const normal = UP.clone().addScaledVector(outward, -slope).normalize();
        const s = size * (0.86 + 0.26 * plant.rand());
        const pose = standing(new THREE.Vector3(x, y, z), normal, new THREE.Vector3(s, s * (o.tall ?? 1.5), s));
        florets.add(within(frame, pose), {
          bud: within(frame, { ...pose, position: pose.position.clone().multiplyScalar(0.6), scale: pose.scale.clone().multiplyScalar(0.6) }),
          color: center.clone().lerp(rim, r ** 1.6).multiply(vary(plant, 0.35)),
        });
      }
    },
  };
}

export interface StamenOptions {
  count: number;
  lengthM: number;
  /** Lean away from the axis at the center and at the edge of the tuft. */
  spreadDeg: readonly [inner: number, outer: number];
  /** Radius of the ring or tuft they grow from. */
  radiusM: readonly [inner: number, outer: number];
  heightM?: number;
  /** Half the length of an anther. */
  antherM: number;
  shedAt?: () => number;
}

/** Threads with a pollen sac on the end. `add` places one flower's tuft. */
export function createStamens(
  plant: Plant,
  filamentHex: number,
  antherHex: number,
  filamentRadiusM = 0.00022,
): { add(frame: Frame, o: StamenOptions, scale?: number): void } {
  // Threads of the smallest flowers are thinner than a pixel.
  const fine = filamentRadiusM < 0.0002;
  const thread = new THREE.CylinderGeometry(0.75, 1, 1, fine ? 3 : 5, 1, true);
  thread.translate(0, 0.5, 0);
  const filaments = plant.part("filaments", thread, solidSurface({ color: filamentHex, roughness: 0.6, glow: 0.5 }));
  const sac = fine ? new THREE.SphereGeometry(1, 4, 3) : new THREE.SphereGeometry(1, 7, 5);
  sac.scale(0.42, 1, 0.42);
  const anthers = plant.part("anthers", sac, solidSurface({ color: antherHex, roughness: 0.85, glow: 0.3 }));
  return {
    add(frame, o, scale = 1) {
      const [near, far] = o.radiusM;
      for (let i = 0; i < o.count; i++) {
        const share = Math.sqrt((i + 0.5) / o.count);
        const azimuth = i * 2.399963 + plant.rand() * 0.4;
        const radial = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
        const lean = THREE.MathUtils.lerp(...o.spreadDeg, share) + plant.between(-7, 7);
        const along = UP.clone()
          .multiplyScalar(Math.cos(lean * THREE.MathUtils.DEG2RAD))
          .addScaledVector(radial, Math.sin(lean * THREE.MathUtils.DEG2RAD));
        const base = radial.clone().multiplyScalar((near + (far - near) * share) * scale);
        base.y = (o.heightM ?? 0) * scale;
        const length = o.lengthM * scale * plant.between(0.82, 1.12);
        const shedAt = o.shedAt?.();
        const thickness = filamentRadiusM * scale;
        const filament = standing(base, along, new THREE.Vector3(thickness, length, thickness));
        filaments.add(within(frame, filament), {
          bud: within(frame, { ...filament, scale: new THREE.Vector3(thickness, length * 0.3, thickness) }),
          shedAt,
        });
        const lie = along.clone().addScaledVector(radial, plant.between(-0.8, 1.4)).normalize();
        const anther = standing(base.clone().addScaledVector(along, length), lie, o.antherM * scale);
        anthers.add(within(frame, anther), {
          bud: within(frame, { ...anther, position: base.clone().addScaledVector(along, length * 0.3), scale: anther.scale.clone().multiplyScalar(0.4) }),
          shedAt,
          color: vary(plant, 0.35),
        });
      }
    },
  };
}

/** Color of a petal that is paler or deeper at its base, with a little of it left along the edges. */
export function fadeFrom(baseColor: THREE.Color, color: THREE.Color, until: number, tipLight = 1.06): Paint {
  const tip = color.clone().multiplyScalar(tipLight);
  const body = new THREE.Color();
  return (s, t, out) => {
    body.copy(color).lerp(tip, t);
    const share = 1 - THREE.MathUtils.smoothstep(t + 0.08 * s * s, until * 0.25, until);
    out.copy(body).lerp(baseColor, share);
  };
}

/** The green base of a flower head, where the stem widens into it. */
export function createCalyx(plant: Plant, hex = 0x7a9a4c): { add(frame: Frame, radiusM: number, depthM: number): void } {
  const profile = [
    [0.12, -1],
    [0.3, -0.92],
    [0.72, -0.55],
    [0.98, -0.12],
    [1, 0],
    [0.8, 0.04],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const cups = plant.part("calyxes", new THREE.LatheGeometry(profile, 14), stemSurface({ color: hex, roughness: 0.7 }));
  return {
    add(frame, radiusM, depthM) {
      const pose = standing(new THREE.Vector3(), UP, new THREE.Vector3(radiusM, depthM, radiusM));
      cups.add(within(frame, pose), {
        bud: within(frame, { ...pose, scale: new THREE.Vector3(radiusM * 0.7, depthM, radiusM * 0.7) }),
      });
    },
  };
}
