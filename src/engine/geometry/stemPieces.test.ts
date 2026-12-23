import { describe, expect, it } from "vitest";
import type { Point3 } from "./flowerLayout";
import { type StemPath, stemPieces } from "./stemPieces";

const straight = (x: number, top = 0.3): StemPath => ({
  radiusM: 0.004,
  points: Array.from({ length: 31 }, (_, i): Point3 => [x, (top * i) / 30, 0]),
});

describe("stemPieces", () => {
  it("covers a stem between the two heights without gaps", () => {
    const pieces = stemPieces([straight(0.01)], 0.015, 0.215, 32);
    expect(pieces).toHaveLength(6);
    expect(pieces[0].a[1]).toBeCloseTo(0.015);
    expect(pieces[5].b[1]).toBeCloseTo(0.215);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i].a).toEqual(pieces[i - 1].b);
    expect(pieces.every((p) => p.radiusM === 0.004 && p.a[0] === 0.01)).toBe(true);
  });

  it("gives every stem of a dense bunch fewer pieces rather than dropping stems", () => {
    const stems = Array.from({ length: 12 }, (_, i) => straight(i));
    const pieces = stemPieces(stems, 0, 0.2, 32);
    expect(pieces.length).toBeLessThanOrEqual(32);
    expect(new Set(pieces.map((p) => p.a[0])).size).toBe(12);
  });

  it("never returns more than the limit", () => {
    expect(stemPieces(Array.from({ length: 40 }, (_, i) => straight(i)), 0, 0.2, 32)).toHaveLength(32);
  });

  it("ends where a short stem ends, and skips one that never reaches the range", () => {
    const short = stemPieces([straight(0, 0.1)], 0.015, 0.215, 32);
    expect(short.at(-1)?.b[1]).toBeCloseTo(0.1);
    expect(stemPieces([straight(0, 0.01)], 0.015, 0.215, 32)).toEqual([]);
    expect(stemPieces([], 0, 1, 32)).toEqual([]);
  });

  it("drops pieces of zero length when a stem has few points", () => {
    const two: StemPath = { radiusM: 0.003, points: [[0, 0, 0], [0, 0.1, 0]] };
    const pieces = stemPieces([two], 0, 0.2, 32);
    expect(pieces).toHaveLength(1);
  });
});
