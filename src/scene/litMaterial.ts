import * as THREE from "three";
import type { Rgb } from "../engine/scene-state/curve";
import { CAUSTICS_HALF_M, shared } from "./shared";
import { NOISE } from "./shaders/noise";
import { PETAL_SHAPE } from "./shaders/petalShape";
import { WINDOW_LIGHT } from "./shaders/windowLight";

// Every surface in the scene is a three.js standard material whose lighting
// is adapted to this renderer. Each pass draws the scene with one sample of
// every light, so there is no ambient term: soft light, bounced light and
// the light inside petals all come from the average of many passes.
//
// The lights are always the same four, in this order:
//   directional 0  sun or moon, cut to shape by the window
//   directional 1  one direction of the light the room itself gives off
//   spot 0         one point of the window, shining as bright as the sky
//   spot 1         one point where sunlight hits the table, or of the lamp

/** A baked surface (see bake.ts) laid over the material. */
export interface Detail {
  map: { value: THREE.Texture | null };
  /** GLSL position in the texture, in terms of `vWorld` or `vSt`; the UV itself by default. */
  at?: string;
  /** GLSL statement that applies `vec4 detail` to `diffuseColor.rgb`. */
  tint: string;
  /** Channel holding the relief, and its depth in metres. */
  height: "r" | "g" | "b" | "a";
  depthM: number;
}

export interface SurfaceOptions {
  /** Light passing through a thin sheet (petal, leaf, cloth), as a color filter. */
  thin?: Rgb;
  /** Share of light that reaches shaded parts after bouncing between neighbours of the same color. */
  bounced?: number;
  /** Fine hairs that catch light along the outline, 0–1. */
  fuzz?: number;
  /** Give every instance its own curl and wavy edge; needs the `span` attribute. */
  ruffle?: number;
  /** Receives the light that the glass vase focuses. */
  caustics?: boolean;
  detail?: Detail;
  /** GLSL factor on the color, in terms of `vWorld` (metres) and `vSt` (UV). */
  shade?: string;
  /** Share of pixels left open in every pass, for cloth that can be seen through. */
  sheer?: number;
}

/** Replace a snippet of a three.js shader, or fail loudly after an upgrade moved it. */
export function replaceChunk(source: string, snippet: string, replacement: string): string {
  if (!source.includes(snippet)) throw new Error(`Shader snippet not found: ${snippet}`);
  return source.replace(snippet, () => replacement);
}

const DIRECT_DIFFUSE =
  "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );";
const DIRECT_SPECULAR = "reflectedLight.directSpecular += irradiance * specularBRDF";
const CLEARCOAT_SPECULAR = "clearcoatSpecularDirect += ccIrradiance";
const SPOT_INFO = "getSpotLightInfo( spotLight, geometryPosition, directLight );";
const DIRECTIONAL_INFO = "getDirectionalLightInfo( directionalLight, directLight );";
const SHADOWED = /\? (getShadow\(.*\)) : 1\.0;/g;
const DIFFUSE_ENVIRONMENT = "irradiance += getIBLIrradiance( geometryNormal );";

function directLightModel(o: SurfaceOptions): string {
  let extra = "";
  if (o.thin) {
    // Light that enters the far side of a petal leaves it on this side; more
    // of it when looking toward the light.
    extra += `
  { float back = saturate( dot( - geometryNormal, directLight.direction ) );
    // It crosses the pigment twice, so it comes out more saturated.
    vec3 filtered = material.diffuseContribution * mix( vec3( 1.0 ), material.diffuseContribution, 0.35 );
    float ahead = pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 6.0 );
    reflectedLight.directDiffuse += directLight.color * back * uThin * filtered * ( 1.0 + 1.3 * ahead ) * RECIPROCAL_PI; }`;
  }
  if (o.fuzz) {
    extra += `
  { float rim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 );
    float wrap = saturate( dot( geometryNormal, directLight.direction ) * 0.5 + 0.5 );
    reflectedLight.directDiffuse += directLight.color * wrap * rim * ${o.fuzz.toFixed(3)} * RECIPROCAL_PI; }`;
  }
  let model = THREE.ShaderChunk.lights_physical_pars_fragment;
  model = replaceChunk(model, DIRECT_DIFFUSE, DIRECT_DIFFUSE + extra);
  // Only the sun makes a highlight. The window and the room are seen in the
  // environment map; a highlight from their samples would count them twice.
  model = replaceChunk(
    model,
    DIRECT_SPECULAR,
    "reflectedLight.directSpecular += highlight * irradiance * specularBRDF",
  );
  model = replaceChunk(
    model,
    CLEARCOAT_SPECULAR,
    "clearcoatSpecularDirect += highlight * ccIrradiance",
  );
  return `float highlight = 0.0;\n${model}`;
}

function lightLoops(o: SurfaceOptions): string {
  const spot = `${SPOT_INFO}
		{ vec3 toLight = spotLight.position - geometryPosition;
			float d2 = dot( toLight, toLight );
			float facing = dot( - directLight.direction, ( viewMatrix * vec4( uEmitterNormal[ i ], 0.0 ) ).xyz );
			directLight.color *= max( 0.0, facing ) * max( d2, 0.01 ) / max( d2, uEmitterNear[ i ] );
			directLight.visible = facing > 0.0; }`;
  const directional = `${DIRECTIONAL_INFO}
		#if UNROLLED_LOOP_INDEX == 0
			directLight.color *= throughWindow( vWorld, uKeyDirection );
			highlight = 1.0;
		#else
			highlight = 0.0;
		#endif`;
  const loops = replaceChunk(
    replaceChunk(THREE.ShaderChunk.lights_fragment_begin, SPOT_INFO, spot),
    DIRECTIONAL_INFO,
    directional,
  );
  if (!o.bounced) return loops;
  return loops.replace(
    SHADOWED,
    `? mix( diffuseColor.rgb * ${o.bounced.toFixed(3)}, vec3( 1.0 ), $1 ) : vec3( 1.0 );`,
  );
}

const EMBOSS = /* glsl */ `
vec3 emboss( vec3 n, float dhdx, float dhdy, float side ) {
	vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
	vec3 r1 = cross( sy, n ), r2 = cross( n, sx );
	float det = dot( sx, r1 ) * side;
	vec3 slope = sign( det ) * ( dhdx * r1 + dhdy * r2 );
	return normalize( abs( det ) * n - slope );
}
`;

function fragmentShader(source: string, o: SurfaceOptions): string {
  let f = replaceChunk(
    source,
    "#include <common>",
    `#include <common>
varying vec3 vWorld;
varying vec2 vSt;
uniform vec3 uThin, uKeyDirection, uEmitterNormal[ 2 ];
uniform float uEmitterNear[ 2 ], uPass, uCausticsLevel;
uniform sampler2D uDetail, uCaustics;
${NOISE}${WINDOW_LIGHT}`,
  );
  f = replaceChunk(f, "#include <lights_physical_pars_fragment>", directLightModel(o) + EMBOSS);
  f = replaceChunk(f, "#include <lights_fragment_begin>", lightLoops(o));

  // Diffuse light from the environment is what the sampled lights stand for.
  let maps = replaceChunk(THREE.ShaderChunk.lights_fragment_maps, DIFFUSE_ENVIRONMENT, "");
  if (o.caustics) {
    maps += `
	{ vec2 q = vWorld.xz / ${(CAUSTICS_HALF_M * 2).toFixed(3)} + 0.5;
		if ( uCausticsLevel > 0.0 && all( greaterThan( q, vec2( 0.0 ) ) ) && all( lessThan( q, vec2( 1.0 ) ) ) )
			reflectedLight.directDiffuse += texture2D( uCaustics, q ).rgb * uCausticsLevel * BRDF_Lambert( material.diffuseContribution ); }`;
  }
  f = replaceChunk(f, "#include <lights_fragment_maps>", maps);

  let color = "#include <color_fragment>";
  if (o.sheer) {
    color += `
	if ( stipple( gl_FragCoord.xy, uPass ) < ${o.sheer.toFixed(3)} * ( 0.4 + 0.6 * abs( normalize( vNormal ).z ) ) ) discard;`;
  }
  if (o.detail) color += `\n	vec4 detail = texture2D( uDetail, ${o.detail.at ?? "vSt"} );\n	${o.detail.tint}`;
  if (o.shade) color += `\n	diffuseColor.rgb *= ${o.shade};`;
  f = replaceChunk(f, "#include <color_fragment>", color);

  if (o.detail) {
    const { height, depthM } = o.detail;
    f = replaceChunk(
      f,
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
	{ vec2 st = ${o.detail.at ?? "vSt"};
		float h = texture2D( uDetail, st ).${height};
		normal = emboss( normal,
			( texture2D( uDetail, st + dFdx( st ) ).${height} - h ) * ${depthM.toFixed(6)},
			( texture2D( uDetail, st + dFdy( st ) ).${height} - h ) * ${depthM.toFixed(6)}, faceDirection ); }`,
    );
  }
  return f;
}

function vertexShader(source: string, o: SurfaceOptions): string {
  let v = replaceChunk(
    source,
    "#include <common>",
    `#include <common>
varying vec3 vWorld;
varying vec2 vSt;
${o.ruffle ? PETAL_SHAPE : ""}`,
  );
  if (o.ruffle) {
    v = replaceChunk(
      v,
      "#include <beginnormal_vertex>",
      `#include <beginnormal_vertex>
	vec3 shaped = position;
	shapePetal( shaped, objectNormal );`,
    );
    v = replaceChunk(v, "#include <begin_vertex>", "#include <begin_vertex>\n	transformed = shaped;");
  }
  return replaceChunk(
    v,
    "#include <worldpos_vertex>",
    `#include <worldpos_vertex>
	{ vec4 world = vec4( transformed, 1.0 );
		#ifdef USE_INSTANCING
			world = instanceMatrix * world;
		#endif
		vWorld = ( modelMatrix * world ).xyz;
		vSt = uv; }`,
  );
}

/** Adapt a standard or physical material to the sampled lighting. */
export function lit<T extends THREE.MeshStandardMaterial>(material: T, options: SurfaceOptions = {}): T {
  const thin = { value: new THREE.Color(...(options.thin ?? [0, 0, 0])) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uKeyDirection: shared.uKeyDirection,
      uEmitterNormal: shared.uEmitterNormal,
      uEmitterNear: shared.uEmitterNear,
      uPass: shared.uPass,
      uCaustics: shared.uCaustics,
      uCausticsLevel: shared.uCausticsLevel,
      uThin: thin,
      uDetail: options.detail?.map ?? { value: null },
    });
    shader.vertexShader = vertexShader(shader.vertexShader, options);
    shader.fragmentShader = fragmentShader(shader.fragmentShader, options);
  };
  const { thin: _, detail, ...rest } = options;
  const key = JSON.stringify([!!options.thin, rest, detail && { ...detail, map: undefined }]);
  material.customProgramCacheKey = () => key;
  if (options.ruffle) material.defines = { ...material.defines, RUFFLE: options.ruffle.toFixed(3) };
  material.shadowSide = THREE.DoubleSide;
  return material;
}

const casters = new Map<string, THREE.MeshDepthMaterial>();

/**
 * Shadow caster that lets a share of the light through: every pass drops
 * other pixels, so the average is a lighter shadow.
 */
export function createShadowCaster(passShare: number, ruffle = 0): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  const share = { value: passShare };
  material.userData.passShare = share;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPass = shared.uPass;
    shader.uniforms.uPassShare = share;
    shader.fragmentShader = replaceChunk(
      replaceChunk(
        shader.fragmentShader,
        "#include <common>",
        `#include <common>\nuniform float uPass, uPassShare;\n${NOISE}`,
      ),
      "void main() {",
      "void main() {\n	if ( hash31( vec3( gl_FragCoord.xy, uPass * 17.0 + gl_FragCoord.z * 4000.0 ) ) < uPassShare ) discard;",
    );
    if (!ruffle) return;
    shader.vertexShader = replaceChunk(
      replaceChunk(shader.vertexShader, "#include <common>", `#include <common>\n${PETAL_SHAPE}`),
      "#include <begin_vertex>",
      "#include <begin_vertex>\n	{ vec3 n = normal; shapePetal( transformed, n ); }",
    );
  };
  const programKey = `shadow|${ruffle > 0}`;
  material.customProgramCacheKey = () => programKey;
  if (ruffle) material.defines = { RUFFLE: ruffle.toFixed(3) };
  return material;
}

/** The same caster for every surface that asks for the same one. */
export function shadowCaster(passShare: number, ruffle = 0): THREE.MeshDepthMaterial {
  const key = `${passShare}|${ruffle}`;
  const known = casters.get(key) ?? createShadowCaster(passShare, ruffle);
  casters.set(key, known);
  return known;
}
