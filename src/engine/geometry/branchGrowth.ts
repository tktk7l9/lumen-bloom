// Cut branches as they grow: a main shoot that changes direction a little at
// every node, side twigs that leave it at an angle, and nodes where leaves
// and flowers sit. The stem stands in the vase like the flower stems do:
// foot against the base, resting on the opposite edge of the rim.
// Pure, seeded, in real metres.

import type { Point3 } from "./flowerLayout";
import { GOLDEN_ANGLE_RAD } from "./phyllotaxis";
import { mulberry32 } from "./prng";

export interface BranchHabit {
  /** Length of the main shoot above the rim, shortest and longest. */
  lengthM: readonly [min: number, max: number];
  /** Distance between two nodes. */
  nodeM: number;
  /** How far the shoot turns at a node, in radians. */
  kink: number;
  /** Pull toward the light (positive) or the ground, per node. */
  lift: number;
  /** Side twigs: chance per node, length of the longest, angle to the shoot. */
  twigs: { chance: number; lengthM: number; angleDeg: number };
  /** Leaves and twigs come in pairs, each pair crossing the one below. */
  opposite?: boolean;
  /** How far the branches lean apart on top of what the vase allows, in radians. */
  splay?: number;
}

export interface BranchNode {
  at: Point3;
  /** Direction the shoot grows in here. */
  along: Point3;
  /** Direction away from the shoot in which a leaf or flower sits. */
  out: Point3;
  /** Position on its shoot above the rim, 0–1. */
  t: number;
  /** Last node of its shoot. */
  tip: boolean;
}

export interface Shoot {
  /** From the foot in the vase, or from the parent shoot, to the tip. */
  points: readonly Point3[];
  nodes: readonly BranchNode[];
  /** 0 for the main shoot, 1 for its twigs, 2 for theirs. */
  order: number;
}

export interface BranchOptions extends BranchHabit {
  count: number;
  seed: number;
  vaseRimYM: number;
  vaseNeckRadiusM: number;
  vaseBaseRadiusM: number;
}

const FOOT_Y_M = 0.012;
const MAX_ORDER = 2;
/** Twigs grow in the middle of a shoot, not at its very foot or tip. */
const TWIG_RANGE = [0.12, 0.86] as const;
/** Depth of the bunch relative to its width: it is arranged to be seen from the room. */
const DEPTH = 0.55;
/** The window is behind the vase: shoots that come this close turn away from it. */
const BACK_M = 0.13;
const TURN_BACK = 3;

const add = (a: Point3, b: Point3, k = 1): Point3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: Point3): Point3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const cross = (a: Point3, b: Point3): Point3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Direction at `angle` around `axis`. */
function around(axis: Point3, angle: number): Point3 {
  const side = unit(cross(axis, Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  return add(add([0, 0, 0], side, Math.cos(angle)), cross(axis, side), Math.sin(angle));
}

export function growBranches(o: BranchOptions): Shoot[] {
  const rand = mulberry32(o.seed);
  const jitter = (amount: number): number => (rand() - 0.5) * 2 * amount;
  const shoots: Shoot[] = [];

  const grow = (start: readonly Point3[], heading: Point3, lengthM: number, order: number): void => {
    const count = Math.max(2, Math.round(lengthM / o.nodeM));
    const points = [...start];
    const nodes: BranchNode[] = [];
    const twigs: Array<{ from: Point3; heading: Point3; lengthM: number }> = [];
    const phase = rand() * Math.PI * 2;
    let at = start[start.length - 1];
    let along = heading;
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      at = add(at, along, (lengthM / count) * (1 + jitter(0.18)));
      points.push(at);
      const angle = phase + k * (o.opposite ? Math.PI / 2 : GOLDEN_ANGLE_RAD) + jitter(0.25);
      const out = around(along, angle);
      nodes.push({ at, along, out, t, tip: k === count });

      if (order < MAX_ORDER && t > TWIG_RANGE[0] && t < TWIG_RANGE[1] && rand() < o.twigs.chance / (order + 1)) {
        const open = ((o.twigs.angleDeg + jitter(12)) * Math.PI) / 180;
        const length = o.twigs.lengthM * (1.1 - 0.6 * t) * (0.7 + 0.5 * rand()) * (order ? 0.5 : 1);
        for (const side of o.opposite ? [1, -1] : [1]) {
          const leaving = add(add([0, 0, 0], along, Math.cos(open)), out, Math.sin(open) * side);
          if (length > o.nodeM * 1.4) twigs.push({ from: at, heading: unit(leaving), lengthM: length });
        }
      }
      // The shoot swings the other way at every node, and is drawn up or down.
      const swing = around(along, phase * 1.7 + jitter(0.5));
      const turned = add(along, swing, (k % 2 ? 1 : -1) * o.kink * (0.6 + 0.8 * rand()));
      along = unit(add(turned, [0, o.lift, TURN_BACK * Math.max(0, -BACK_M - at[2])]));
    }
    shoots.push({ points, nodes, order });
    for (const twig of twigs) grow([twig.from], twig.heading, twig.lengthM, order + 1);
  };

  const phase = rand() * Math.PI * 2;
  for (let i = 0; i < o.count; i++) {
    const azimuth = phase + ((i + jitter(0.18)) / o.count) * Math.PI * 2;
    const lean: Point3 = unit([Math.cos(azimuth), 0, Math.sin(azimuth) * DEPTH]);
    const foot = add([0, FOOT_Y_M, 0], lean, -o.vaseBaseRadiusM * 0.5);
    const rim = add([0, o.vaseRimYM - 0.004, 0], lean, o.vaseNeckRadiusM * 0.72);
    const inVase = unit(add(rim, foot, -1));
    const heading = unit(add(inVase, lean, (o.splay ?? 0.15) * (0.5 + rand())));
    // One tall, one middling, one low: the way three branches are set.
    const share = o.count > 1 ? i / (o.count - 1) : 1;
    const lengthM = o.lengthM[0] + (o.lengthM[1] - o.lengthM[0]) * Math.min(1, Math.max(0, share + jitter(0.12)));
    grow([foot, rim], heading, lengthM, 0);
  }
  return shoots;
}
