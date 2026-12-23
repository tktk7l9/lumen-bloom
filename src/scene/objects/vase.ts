import * as THREE from "three";
import type { VaseStyle } from "../../engine/arrangements";
import { offsetProfileInward } from "../../engine/geometry/profileOffset";
import { type VaseProfileOptions, vaseProfile } from "../../engine/geometry/vaseProfile";
import { lit } from "../litMaterial";

const WALL_M = 0.0055;
const FLOOR_M = 0.012;
const SEGMENTS = 128;

/**
 * Ceramic or metal vase, thrown as one closed outline: a recessed foot that
 * lifts it off the table by a hair, the outer wall, a rounded lip, and the
 * inside. Glass vases are ray traced instead (glassVase.ts).
 */
export function createOpaqueVase(profile: VaseProfileOptions, style: VaseStyle): THREE.Mesh {
  const outer = vaseProfile({ ...profile, segments: 80 });
  const inner = offsetProfileInward(outer, WALL_M, 0.004);
  const [footR] = outer[0];
  const points = [
    new THREE.Vector2(0.0001, 0.003),
    new THREE.Vector2(footR - 0.008, 0.003),
    new THREE.Vector2(footR - 0.0065, 0),
    new THREE.Vector2(footR - 0.0022, 0.0004),
  ];
  for (const [r, y] of outer.slice(1)) points.push(new THREE.Vector2(r, y));
  const [rimR, rimY] = outer[outer.length - 1];
  const lip = WALL_M / 2;
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    points.push(new THREE.Vector2(rimR - lip + lip * Math.cos(a), rimY + lip * Math.sin(a)));
  }
  for (let i = inner.length - 1; i >= 0 && inner[i][1] > FLOOR_M; i--) {
    points.push(new THREE.Vector2(inner[i][0], inner[i][1]));
  }
  points.push(new THREE.Vector2(0.0001, FLOOR_M));

  // The glaze pools and thins as it runs down; the wheel leaves faint rings.
  const shade =
    "( 0.93 + 0.08 * noise2( vWorld.xy * 90.0 + vWorld.zz * 60.0 ) + 0.06 * noise2( vec2( vWorld.x * 30.0, vWorld.y * 420.0 ) ) )";
  const material =
    style.kind === "metal"
      ? new THREE.MeshPhysicalMaterial({
          color: style.colorHex,
          metalness: 0.9,
          roughness: 0.34,
          envMapIntensity: 1,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshPhysicalMaterial({
          color: style.colorHex,
          roughness: 0.46,
          clearcoat: 0.55,
          clearcoatRoughness: 0.14,
          envMapIntensity: 0.6,
          side: THREE.DoubleSide,
        });
  return new THREE.Mesh(new THREE.LatheGeometry(points, SEGMENTS), lit(material, { shade }));
}
