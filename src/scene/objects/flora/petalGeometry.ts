import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type PetalGrid, type PetalShapeOptions, petalShape } from "../../../engine/geometry/petalShape";

interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

/** Color at a point of a petal: `s` −1..1 across, `t` 0..1 from base to tip. */
export type Paint = (s: number, t: number, out: THREE.Color) => void;

/** Color that changes evenly from the base to the tip. */
export function gradient(baseHex: number, tipHex: number): Paint {
  const base = new THREE.Color(baseHex);
  const tip = new THREE.Color(tipHex);
  return (_s, t, out) => out.copy(base).lerp(tip, t * t * (3 - 2 * t));
}

/** Several colors along the petal, each reached at its own place. */
export function stops(...list: ReadonlyArray<readonly [t: number, color: THREE.Color]>): Paint {
  return (_s, t, out) => {
    const next = list.findIndex(([at]) => at >= t);
    if (next <= 0) {
      out.copy(list[next === 0 ? 0 : list.length - 1][1]);
      return;
    }
    const [from, a] = list[next - 1];
    const [to, b] = list[next];
    out.lerpColors(a, b, THREE.MathUtils.smoothstep(t, from, to));
  };
}

/**
 * Indexed BufferGeometry of a petal one unit long. UV runs across and along
 * it; `span` holds half the width at each point and the length, which the
 * shader needs to vary the shape from petal to petal.
 */
export function gridToGeometry(grid: PetalGrid, paint: Paint): THREE.BufferGeometry {
  const { positions, rows, cols, rowT, halfWidths } = grid;
  const color = new THREE.Color();
  const position = new Float32Array(positions.length * 3);
  const colors = new Float32Array(positions.length * 3);
  const uvs = new Float32Array(positions.length * 2);
  const spans = new Float32Array(positions.length * 2);
  positions.forEach((p, i) => {
    const row = Math.floor(i / cols);
    const across = (i % cols) / (cols - 1);
    position.set(p, i * 3);
    paint(across * 2 - 1, rowT[row], color);
    colors.set([color.r, color.g, color.b], i * 3);
    uvs.set([across, rowT[row]], i * 2);
    spans.set([halfWidths[row], 1], i * 2);
  });

  const index: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const c = a + cols;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute("span", new THREE.BufferAttribute(spans, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (grid.closed) closeSeam(geometry, rows, cols);
  return geometry;
}

/** The first and the last column are the same line, so they need the same normals. */
function closeSeam(geometry: THREE.BufferGeometry, rows: number, cols: number): void {
  const normal = geometry.getAttribute("normal");
  const n = new THREE.Vector3();
  const other = new THREE.Vector3();
  for (let row = 0; row < rows; row++) {
    const a = row * cols;
    const b = a + cols - 1;
    n.fromBufferAttribute(normal, a).add(other.fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
}

export const petalGeometry = (shape: PetalShapeOptions, paint: Paint): THREE.BufferGeometry =>
  gridToGeometry(petalShape(shape), paint);

/** Give any indexed geometry the attributes petals have, in one color. */
export function painted(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const { count } = geometry.getAttribute("position");
  const { r, g, b } = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("span", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return geometry;
}

/** One geometry out of several, for flowers so small that they move as a whole. */
export function merged(
  pieces: ReadonlyArray<readonly [geometry: THREE.BufferGeometry, pose: Pose]>,
): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4();
  return mergeGeometries(
    pieces.map(([geometry, { position, quaternion, scale }]) =>
      geometry.clone().applyMatrix4(matrix.compose(position, quaternion, scale)),
    ),
  );
}
