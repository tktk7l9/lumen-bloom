// The lit materials rewrite snippets of three.js' own shaders. An update of
// three.js can move or rename them, which would only show in a browser as a
// blank picture; here it fails without a WebGL context.

import * as THREE from "three";
import { createShadowCaster, lit, replaceChunk, shadowCaster } from "./litMaterial";
import { barkSurface, bladeSurface, leafSurface, petalSurface, solidSurface, stemSurface } from "./objects/surfaces";

interface Shader {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** What the renderer hands to `onBeforeCompile`, and what comes back. */
function compile(material: THREE.Material, library: "physical" | "depth" = "physical"): Shader {
  const { vertexShader, fragmentShader } = THREE.ShaderLib[library];
  const shader: Shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return shader;
}

const occurrences = (text: string, part: string): number => text.split(part).length - 1;

describe("replaceChunk", () => {
  it("replaces the snippet literally", () => {
    expect(replaceChunk("a = b;", "b", "$& + $1")).toBe("a = $& + $1;");
  });

  it("fails loudly when three.js no longer contains the snippet", () => {
    expect(() => replaceChunk("a = b;", "c", "d")).toThrow("Shader snippet not found: c");
  });
});

describe("lit", () => {
  it.each([
    ["plain", lit(new THREE.MeshStandardMaterial())],
    ["physical with caustics", lit(new THREE.MeshPhysicalMaterial({ clearcoat: 1 }), { caustics: true })],
    ["sheer cloth", lit(new THREE.MeshStandardMaterial(), { sheer: 0.3, thin: [0.5, 0.5, 0.5] })],
    ["petal", petalSurface({ color: 0xff0000 })],
    ["leaf", leafSurface({ color: 0x00ff00 })],
    ["blade", bladeSurface({ color: 0x00ff00 })],
    ["stem", stemSurface({ color: 0x00ff00 })],
    ["bark", barkSurface({ color: 0x553322 })],
    ["berry", solidSurface({ color: 0xff0000, glow: 0.5 })],
  ])("finds every snippet it changes in the shaders of this three.js version: %s", (_, material) => {
    const { fragmentShader, vertexShader, uniforms } = compile(material);
    expect(fragmentShader).toContain("throughWindow( vWorld, uKeyDirection )");
    expect(vertexShader).toContain("vWorld = ( modelMatrix * world ).xyz;");
    expect(uniforms).toHaveProperty("uPass");
  });

  it("lights shaded parts of thin tissue, for every kind of light", () => {
    const plain = compile(lit(new THREE.MeshStandardMaterial())).fragmentShader;
    const bounced = compile(petalSurface({})).fragmentShader;
    // One replacement each for directional, spot and point lights.
    expect(occurrences(plain, ") : 1.0;")).toBeGreaterThanOrEqual(2);
    expect(occurrences(bounced, "vec3( 1.0 ), getShadow(")).toBe(occurrences(plain, "? getShadow("));
    expect(occurrences(bounced, "? getShadow(")).toBe(0);
  });

  it("leaves out the ambient light that the passes stand for", () => {
    expect(compile(lit(new THREE.MeshStandardMaterial())).fragmentShader).not.toContain("irradiance += getIBLIrradiance( geometryNormal );");
  });

  it("shares a program between materials that differ only in color", () => {
    const [a, b] = [petalSurface({ color: 0xff0000 }), petalSurface({ color: 0x0000ff })];
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(a.customProgramCacheKey()).not.toBe(leafSurface({}).customProgramCacheKey());
  });
});

describe("shadow casters", () => {
  it.each([0, 1])("drop a share of the pixels, and follow the petals' own shape (ruffle %s)", (ruffle) => {
    const { fragmentShader, vertexShader, uniforms } = compile(createShadowCaster(0.4, ruffle), "depth");
    expect(fragmentShader).toContain("< uPassShare ) discard;");
    expect(uniforms.uPassShare.value).toBe(0.4);
    expect(vertexShader.includes("shapePetal( transformed, n )")).toBe(ruffle > 0);
  });

  it("are shared between surfaces that need the same one", () => {
    expect(shadowCaster(0.4, 1)).toBe(shadowCaster(0.4, 1));
    expect(shadowCaster(0.4, 1)).not.toBe(shadowCaster(0.1, 1));
  });
});
