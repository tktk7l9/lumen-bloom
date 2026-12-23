import * as THREE from "three";
import { mulberry32 } from "../../engine/geometry/prng";
import { type Detail, lit } from "../litMaterial";
import { CURTAIN } from "../shaders/windowLight";

const WIDTH = 0.5;
const HEIGHT = 1.62;
const COLUMNS = 300;
const ROWS = 30;
const FOLDS = 5.4;

/** Smooth random curve through 64 seeded values. */
function wander(seed: number): (x: number) => number {
  const rand = mulberry32(seed);
  const values = Array.from({ length: 64 }, () => rand() * 2 - 1);
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return values[i & 63] * (1 - u) + values[(i + 1) & 63] * u;
  };
}

/** Sheer linen drawn to the left of the window, hanging in uneven folds. */
export function createCurtain(weave: Detail["map"]): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(WIDTH, HEIGHT, COLUMNS, ROWS);
  const position = geometry.getAttribute("position");
  const spacing = wander(5);
  const depth = wander(8);
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / WIDTH + 0.5;
    const v = position.getY(i) / HEIGHT + 0.5;
    const phase = u * FOLDS * Math.PI * 2 + 1.6 * spacing(u * 5) + 0.35 * Math.sin(v * 3 + u * 5);
    const amplitude = CURTAIN.foldDepth * (0.75 + 0.4 * depth(u * 9));
    const loose = 1 - v;
    position.setXYZ(
      i,
      CURTAIN.edgeX - WIDTH + u * WIDTH + 0.006 * Math.cos(phase) + 0.015 * loose * spacing(u * 3 + 7),
      0.012 + v * HEIGHT,
      CURTAIN.z + Math.sin(phase) * amplitude + 0.012 * loose,
    );
  }
  geometry.computeVertexNormals();
  const material = lit(
    new THREE.MeshStandardMaterial({
      color: 0xf7f5f1,
      roughness: 0.9,
      side: THREE.DoubleSide,
      envMapIntensity: 0.05,
    }),
    {
      thin: [0.72, 0.7, 0.66],
      sheer: 0.2,
      detail: {
        map: weave,
        at: "vSt*vec2(1.3,2.2)",
        tint: "diffuseColor.rgb *= pow( detail.r * 1.11, 2.2 );",
        height: "g",
        depthM: 0.00012,
      },
    },
  );
  return new THREE.Mesh(geometry, material);
}
