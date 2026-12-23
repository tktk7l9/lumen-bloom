import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { SceneState } from "../../engine/scene-state/sceneState";
import { WINDOW, WINDOW_CENTER_Y } from "../../engine/window/opening";
import { bakeSurface } from "../bake";
import { LAYER } from "../layers";
import { LAMP } from "../lightRig";
import { type Detail, lit } from "../litMaterial";
import { LINEN, OAK, OAK_SIZE, PAINT } from "../shaders/surfaces";
import { createCurtain } from "./curtain";

const TABLE_WIDTH = 5;
const TABLE_FRONT_Z = 3.2;

export interface WindowRoom {
  group: THREE.Group;
  /** Brightness of what only reflections see: walls behind the camera, the lamp. */
  setState(state: SceneState): void;
}

/** `detail` scales the baked textures: 1 on a computer, less on a phone. */
export async function createWindowRoom(
  renderer: THREE.WebGLRenderer,
  detail: number,
  yieldBetween: () => Promise<void>,
): Promise<WindowRoom> {
  const group = new THREE.Group();
  const size = (n: number): number => 2 ** Math.round(Math.log2(n * detail));

  const oak = bakeSurface(renderer, {
    width: size(4096),
    height: size(2048),
    body: OAK,
    wrap: THREE.MirroredRepeatWrapping,
    type: THREE.UnsignedByteType,
    anisotropy: 8,
  });
  await yieldBetween();
  const paint = bakeSurface(renderer, {
    width: size(1024),
    height: size(1024),
    body: PAINT,
    wrap: THREE.MirroredRepeatWrapping,
  });
  const linen = bakeSurface(renderer, {
    width: size(1024),
    height: size(1024),
    body: LINEN,
    wrap: THREE.RepeatWrapping,
    type: THREE.UnsignedByteType,
    anisotropy: 4,
  });
  await yieldBetween();

  group.add(createTable({ value: oak.texture }));
  group.add(createFrame({ value: paint.texture }));
  group.add(createCurtain({ value: linen.texture }));
  const surroundings = createSurroundings();
  group.add(surroundings.group);

  return { group, setState: surroundings.setState };
}

function createTable(map: Detail["map"]): THREE.Mesh {
  const depth = TABLE_FRONT_Z - WINDOW.z;
  const material = lit(new THREE.MeshPhysicalMaterial({ roughness: 0.4, envMapIntensity: 0.8 }), {
    caustics: true,
    detail: {
      map,
      at: `vec2(vWorld.x/${OAK_SIZE[0].toFixed(2)}+.5,.95-(vWorld.z+.3)/${OAK_SIZE[1].toFixed(2)})`,
      tint: "diffuseColor.rgb *= pow( detail.rgb, vec3( 2.2 ) );",
      height: "a",
      depthM: 0.00022,
    },
    // Less light reaches the crevice where the table meets the window.
    shade: "(1.0 - 0.35 * exp( - max( 0.0, vWorld.z + 0.26 ) / 0.03 ))",
  });
  const table = new THREE.Mesh(new THREE.PlaneGeometry(TABLE_WIDTH, depth), material);
  table.rotation.x = -Math.PI / 2;
  table.position.z = WINDOW.z + depth / 2;
  table.receiveShadow = true;
  return table;
}

function createFrame(map: Detail["map"]): THREE.Group {
  const group = new THREE.Group();
  const paint: Detail = {
    map,
    at: "vec2(vWorld.x+vWorld.z*.83,vWorld.y+vWorld.z*.61)/1.2",
    tint: "diffuseColor.rgb *= pow( detail.r * 1.11, 2.2 );",
    height: "g",
    depthM: 0.0002,
  };
  const wood = lit(
    new THREE.MeshPhysicalMaterial({ color: 0xf7f5f0, roughness: 0.5, envMapIntensity: 0.45 }),
    { detail: paint },
  );
  const plaster = lit(
    new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.95, envMapIntensity: 0.05 }),
    { detail: { ...paint, depthM: 0.0005 } },
  );

  const box = (
    [w, h, d]: readonly [number, number, number],
    [x, y, z]: readonly [number, number, number],
    material: THREE.Material = wood,
  ): void => {
    const radius = Math.min(0.0025, d / 3, w / 3, h / 3);
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const { z, centerX: cx, bottomY, halfWidth: hw, halfHeight: hh, barHalf } = WINDOW;
  const height = 2 * hh;
  const top = bottomY + height;
  // Casing: two posts, the lintel, the sill with its lip.
  for (const s of [-1, 1]) box([0.05, top + 0.05, 0.06], [cx + s * (hw + 0.025), (top + 0.05) / 2, z]);
  box([2 * hw + 0.1, 0.06, 0.06], [cx, top + 0.03, z]);
  box([2 * hw + 0.16, bottomY, 0.075], [cx, bottomY / 2, z + 0.005]);
  box([2 * hw + 0.16, 0.012, 0.1], [cx, 0.006, z + 0.03]);
  // Glazing bars: a flat strip with a narrower molding on the room side.
  const bar = barHalf * 2;
  for (let i = 1; i < WINDOW.columns; i++) {
    const x = cx - hw + (2 * hw * i) / WINDOW.columns;
    box([bar, height, 0.034], [x, WINDOW_CENTER_Y, z]);
    box([bar * 0.45, height, 0.046], [x, WINDOW_CENTER_Y, z + 0.002]);
  }
  for (let j = 1; j < WINDOW.rows; j++) {
    const y = bottomY + (height * j) / WINDOW.rows;
    box([2 * hw, bar, 0.034], [cx, y, z]);
    box([2 * hw, bar * 0.45, 0.046], [cx, y, z + 0.002]);
  }
  // The wall around the window.
  const wallZ = z + 0.055;
  for (const s of [-1, 1]) box([2.4, 3, 0.02], [cx + s * (hw + 0.05 + 1.2), 1.5, wallZ], plaster);
  box([2 * hw + 0.1, 1.4, 0.02], [cx, top + 0.05 + 0.7, wallZ], plaster);
  return group;
}

/** Plain panels standing in for the room behind the camera, and the lamp's glowing shade. */
function createSurroundings(): Pick<WindowRoom, "group" | "setState"> {
  const group = new THREE.Group();
  const panels: Array<{ material: THREE.MeshBasicMaterial; level: number }> = [];
  const panel = (
    level: number,
    position: readonly [number, number, number],
    rotation: readonly [number, number],
  ): void => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), material);
    mesh.position.set(...position);
    mesh.rotation.set(rotation[0], rotation[1], 0);
    panels.push({ material, level });
    group.add(mesh);
  };
  panel(1, [0, 2, 3.7], [0, 0]);
  panel(0.41, [-3.6, 2, 0], [0, Math.PI / 2]);
  panel(0.41, [3.6, 2, 0], [0, Math.PI / 2]);
  panel(0.52, [0, 2.8, 1.9], [Math.PI / 2, 0]);

  const lamp = new THREE.Mesh(new THREE.SphereGeometry(LAMP.radius, 24, 16), new THREE.MeshBasicMaterial());
  lamp.position.set(...LAMP.position);
  group.add(lamp);
  group.traverse((o) => o.layers.set(LAYER.reflectedOnly));

  // Radiance that makes a sphere of this size cast the lamp's irradiance on the vase.
  const lampGain = lamp.position.lengthSq() / (Math.PI * LAMP.radius ** 2);
  return {
    group,
    setState(state) {
      for (const { material, level } of panels) material.color.setRGB(...state.room).multiplyScalar(level);
      lamp.material.color.setRGB(...state.lamp).multiplyScalar(lampGain);
    },
  };
}
