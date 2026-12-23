import * as THREE from "three";
import type { StemPath } from "../../engine/geometry/stemPieces";
import { LAYER } from "../layers";
import { type SurfaceOptions, lit, shadowCaster } from "../litMaterial";
import { shared } from "../shared";

// What plants are made of. Flower builders pick the kind of tissue and its
// color; how it lets light through, catches it on fine hairs, and how its
// veins run is decided here for all of them.

type Parameters = THREE.MeshStandardMaterialParameters;

interface Tissue {
  /** Overrides how much every copy bends away from the shared geometry, 0–1. */
  ruffle?: number;
  /** Light that gets through, compared to a thin leaf or, for solid parts, to a petal. */
  glow?: number;
}

function tissue(
  parameters: Parameters,
  options: SurfaceOptions,
  passShare: number,
): THREE.MeshStandardMaterial {
  const material = lit(new THREE.MeshStandardMaterial(parameters), options);
  if (passShare > 0 || options.ruffle) {
    material.userData.caster = shadowCaster(passShare, options.ruffle ?? 0);
  }
  return material;
}

/** Petals and everything as thin: they glow when the light is behind them. */
export function petalSurface({ ruffle = 1, ...parameters }: Parameters & Tissue): THREE.MeshStandardMaterial {
  return tissue(
    { envMapIntensity: 0.45, ...parameters, side: THREE.DoubleSide },
    {
      thin: [0.88, 0.83, 0.77],
      bounced: 0.3,
      ruffle,
      detail: {
        map: shared.uPetalMap,
        tint: "diffuseColor.rgb *= detail.r * 1.25;",
        height: "g",
        depthM: 0.00016,
      },
    },
    0.4,
  );
}

/** Broad leaves with a net of veins. */
export function leafSurface({ ruffle = 0.7, glow = 1, ...parameters }: Parameters & Tissue): THREE.MeshStandardMaterial {
  return tissue(
    { envMapIntensity: 0.35, ...parameters, side: THREE.DoubleSide },
    {
      thin: [0.75 * glow, 1.05 * glow, 0.3 * glow],
      bounced: 0.2,
      fuzz: 0.05,
      ruffle,
      detail: {
        map: shared.uLeafMap,
        tint: `diffuseColor.rgb *= detail.r * 1.2;
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.7 + vec3( 0.05, 0.075, 0.025 ), detail.g * 0.7 );`,
        height: "b",
        depthM: 0.00035,
      },
    },
    0.1,
  );
}

/** Strap leaves, blades and bracts, whose veins run side by side to the tip. */
export function bladeSurface({ ruffle = 0.5, glow = 0.55, ...parameters }: Parameters & Tissue): THREE.MeshStandardMaterial {
  return tissue(
    { envMapIntensity: 0.5, ...parameters, side: THREE.DoubleSide },
    {
      thin: [0.7 * glow, glow, 0.3 * glow],
      bounced: 0.2,
      fuzz: 0.04,
      ruffle,
      detail: {
        map: shared.uPetalMap,
        tint: "diffuseColor.rgb *= 0.35 + detail.r * 0.85;",
        height: "g",
        depthM: 0.00025,
      },
    },
    0.12,
  );
}

/** Green stems: fine lengthwise streaks and a halo of hairs against the light. */
export function stemSurface(parameters: Parameters): THREE.MeshStandardMaterial {
  return tissue(
    { envMapIntensity: 0.4, ...parameters },
    {
      thin: [0.2, 0.26, 0.09],
      bounced: 0.4,
      fuzz: 0.16,
      shade:
        "( 0.78 + 0.34 * noise2( vec2( vSt.y * 26.0, vSt.x * 9.0 ) ) + 0.22 * noise2( vec2( vSt.y * 70.0, vSt.x * 160.0 ) ) )",
    },
    0.25,
  );
}

/** Bark: lengthwise cracks, pale lenticels across. */
export function barkSurface(parameters: Parameters): THREE.MeshStandardMaterial {
  return tissue(
    { envMapIntensity: 0.3, ...parameters },
    {
      shade:
        "( 0.45 + 0.75 * noise2( vec2( vSt.y * 22.0, vSt.x * 34.0 ) ) + 0.4 * noise2( vec2( vSt.y * 9.0, vSt.x * 420.0 ) ) + 0.9 * smoothstep( 0.86, 0.95, noise2( vec2( vSt.y * 14.0, vSt.x * 300.0 ) ) ) )",
    },
    0,
  );
}

/** Solid small parts: florets, stamens, buds, berries. Juicy or fluffy ones glow a little. */
export function solidSurface({ glow = 0, ...parameters }: Parameters & Tissue): THREE.MeshStandardMaterial {
  return tissue(
    { envMapIntensity: 0.5, ...parameters },
    {
      thin: glow ? [0.95 * glow, 0.9 * glow, 0.84 * glow] : undefined,
      bounced: 0.3,
      fuzz: 0.05,
      shade: "( 0.88 + 0.24 * noise2( vWorld.xy * 1400.0 + vWorld.zz * 900.0 ) )",
    },
    glow * 0.6,
  );
}

const TUBE_ROWS = 48;
const TUBE_SIDES = 12;

/** A stem along `curve`: slightly uneven, from `radiusM` at its foot to `tipRadiusM`. */
export function stemGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  radiusM: number,
  tipRadiusM: number,
  rows: number = TUBE_ROWS,
  sides: number = TUBE_SIDES,
): THREE.TubeGeometry {
  const geometry = new THREE.TubeGeometry(curve, rows, radiusM, sides, false);
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < position.count; i++) {
    const t = Math.floor(i / (sides + 1)) / rows;
    const around = ((i % (sides + 1)) / sides) * Math.PI * 2;
    const uneven = 0.03 * Math.sin(t * 23 + radiusM * 9000) + 0.025 * Math.sin(around * 5 + t * 4);
    const change = (tipRadiusM - radiusM) * t + radiusM * uneven;
    position.setXYZ(
      i,
      position.getX(i) + normal.getX(i) * change,
      position.getY(i) + normal.getY(i) * change,
      position.getZ(i) + normal.getZ(i) * change,
    );
  }
  return geometry;
}

/**
 * Stem mesh that also remembers its path. The water and the glass in front
 * of a stem are ray traced, and need the path rather than the triangles.
 */
export function createStem(
  curve: THREE.Curve<THREE.Vector3>,
  radiusM: number,
  material: THREE.MeshStandardMaterial,
  tipRadiusM: number = radiusM,
): THREE.Mesh {
  const mesh = new THREE.Mesh(stemGeometry(curve, radiusM, tipRadiusM), material);
  mesh.name = "stem";
  mesh.userData.stem = { curve, radiusM } satisfies StemUserData;
  return mesh;
}

interface StemUserData {
  curve: THREE.Curve<THREE.Vector3>;
  radiusM: number;
}

/** Paths of all stems in world space, and the color most of them have. */
export function collectStems(root: THREE.Object3D): { paths: StemPath[]; color: THREE.Color } {
  const paths: StemPath[] = [];
  const color = new THREE.Color(0.1, 0.16, 0.04);
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const stem = object.userData.stem as StemUserData | undefined;
    if (!stem) return;
    const scale = object.getWorldScale(new THREE.Vector3()).x;
    paths.push({
      points: stem.curve
        .getSpacedPoints(40)
        .map((p) => p.applyMatrix4(object.matrixWorld).toArray()),
      radiusM: stem.radiusM * scale,
    });
    color.copy(((object as THREE.Mesh).material as THREE.MeshStandardMaterial).color);
  });
  return { paths, color };
}

/** Put a finished plant into the picture: shadows, and the layer reflections leave out. */
export function finishSubject(root: THREE.Object3D): void {
  root.traverse((object) => {
    object.layers.set(LAYER.subject);
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = object.receiveShadow = true;
    // Instances move while the flowers open, which would outdate the culling bounds.
    object.frustumCulled = false;
    const caster = (object.material as THREE.Material).userData.caster as THREE.Material | undefined;
    if (caster) object.customDepthMaterial = caster;
  });
}
