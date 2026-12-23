// Builds the real Three.js arrangements in node (no WebGL needed to build
// geometry) and checks what screenshots cannot pin down: every build is
// deterministic, finite through the whole week, in front of the window, and
// within the per-arrangement triangle/draw-call budget.

import * as THREE from "three";
import { ARRANGEMENTS, type Arrangement, findArrangement } from "../../engine/arrangements";
import type { BloomStage } from "../../engine/bloomCycle";
import { WINDOW } from "../../engine/window/opening";
import { MAX_STEM_PIECES } from "../shaders/vessel";
import { type ArrangementModel, createArrangement } from "./arrangementFactory";

const BUD: BloomStage = { openness: 0, shedProgress: 0 };
const HALF: BloomStage = { openness: 0.5, shedProgress: 0 };
const PEAK: BloomStage = { openness: 1, shedProgress: 0 };
const SHED: BloomStage = { openness: 1, shedProgress: 1 };

/** The sash bars stand out this far from the glass. */
const SASH_M = 0.025;
/** One pass draws this for the picture and again for every shadow map. */
const TRIANGLE_BUDGET = 350_000;
const DRAW_CALL_BUDGET = 20;

const find = (id: string): Arrangement => findArrangement(id) as Arrangement;

function build(id: string, stage: BloomStage = PEAK): ArrangementModel {
  const model = createArrangement(find(id));
  model.setBloomStage(stage);
  model.group.updateMatrixWorld(true);
  return model;
}

function meshes(model: ArrangementModel): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  model.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) out.push(obj);
  });
  return out;
}

const named = (model: ArrangementModel, name: string): THREE.InstancedMesh[] =>
  meshes(model).filter((m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh && m.name === name);

const total = (list: readonly THREE.InstancedMesh[]): number => list.reduce((sum, m) => sum + m.count, 0);

function census(model: ArrangementModel): { triangles: number; drawCalls: number } {
  let triangles = 0;
  let drawCalls = 0;
  for (const mesh of meshes(model)) {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const perInstance = (geometry.index ? geometry.index.count : geometry.getAttribute("position").count) / 3;
    const instances = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    triangles += perInstance * instances;
    if (instances > 0) drawCalls++;
  }
  return { triangles, drawCalls };
}

const allFinite = (model: ArrangementModel): boolean =>
  meshes(model).every((mesh) => {
    const arrays: ArrayLike<number>[] = [mesh.geometry.getAttribute("position").array, mesh.matrixWorld.elements];
    if (mesh instanceof THREE.InstancedMesh) arrays.push(mesh.instanceMatrix.array);
    return arrays.every((array) => Array.from(array).every(Number.isFinite));
  });

/** Where every copy of a part stands, and how large it is. */
function copies(mesh: THREE.InstancedMesh): Array<{ at: THREE.Vector3; size: number }> {
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(i, matrix);
    return {
      at: new THREE.Vector3().setFromMatrixPosition(matrix),
      size: new THREE.Vector3().setFromMatrixScale(matrix).y,
    };
  });
}

const ids = ARRANGEMENTS.map((a) => a.id);

describe.each(ids)("arrangement %s", (id) => {
  const model = build(id);

  it("stays finite at every stage of the week", () => {
    for (const stage of [BUD, HALF, PEAK, SHED]) {
      model.setBloomStage(stage);
      expect(allFinite(model)).toBe(true);
    }
    model.setBloomStage(PEAK);
  });

  it("fits between the window and the camera, and into the picture", () => {
    const { min, max } = model.bounds;
    expect(min.y).toBeGreaterThanOrEqual(0);
    expect(max.y).toBeGreaterThan(0.25);
    expect(max.y).toBeLessThan(0.75);
    expect(min.z).toBeGreaterThan(WINDOW.z + SASH_M);
    expect(Math.max(-min.x, max.x, max.z)).toBeLessThan(0.4);
  });

  it("keeps within the triangle and draw-call budget", () => {
    for (const stage of [PEAK, SHED]) {
      model.setBloomStage(stage);
      const { triangles, drawCalls } = census(model);
      expect(triangles).toBeLessThan(TRIANGLE_BUDGET);
      expect(drawCalls).toBeLessThanOrEqual(DRAW_CALL_BUDGET);
    }
    model.setBloomStage(PEAK);
  });

  it("hands the stems in a glass vase to the ray tracer", () => {
    if (find(id).vase.style.kind !== "glass") {
      expect(model.glass).toBeNull();
      return;
    }
    const stems = model.glass?.stems ?? [];
    expect(stems.length).toBeGreaterThan(0);
    expect(stems.length).toBeLessThanOrEqual(MAX_STEM_PIECES);
  });
});

describe("createArrangement", () => {
  it.each(["sunflower", "sakura", "hyacinth", "kuchinashi", "kogiku"])("builds %s the same way every time", (id) => {
    const a = meshes(build(id));
    const b = meshes(build(id));
    expect(a.map((m) => m.name)).toEqual(b.map((m) => m.name));
    a.forEach((mesh, i) => {
      expect(mesh.geometry.getAttribute("position").array).toEqual(b[i].geometry.getAttribute("position").array);
      if (mesh instanceof THREE.InstancedMesh) {
        const other = b[i] as THREE.InstancedMesh;
        expect(mesh.instanceMatrix.array).toEqual(other.instanceMatrix.array);
        expect(mesh.instanceColor?.array).toEqual(other.instanceColor?.array);
      }
    });
  });

  it("keeps every flower above the rim of the vase", () => {
    for (const id of ["rose", "sunflower", "tulip", "cosmos", "hydrangea", "kogiku"]) {
      const { group, setBloomStage } = build(id);
      setBloomStage(PEAK);
      const rimY = Math.max(...stemRims(group));
      for (const mesh of [...named(build(id), "petals"), ...named(build(id), "sepals")]) {
        for (const { at } of copies(mesh)) expect(at.y, id).toBeGreaterThan(rimY - 0.01);
      }
    }
  });

  it("closes the petals into smaller buds before the week's opening", () => {
    for (const id of ["rose", "sakura", "cosmos"]) {
      const size = (stage: BloomStage): number[] => named(build(id, stage), "petals").flatMap((m) => copies(m).map((c) => c.size));
      const bud = size(BUD);
      size(PEAK).forEach((open, i) => expect(bud[i], id).toBeLessThan(open));
    }
  });

  it("drops petals onto the table around the vase as the week ends", () => {
    const start = build("rose");
    const end = build("rose", SHED);
    expect(total(named(start, "fallen"))).toBe(0);
    const fallen = named(end, "fallen").flatMap(copies);
    expect(fallen.length).toBeGreaterThan(5);
    for (const { at } of fallen) {
      expect(at.y).toBeGreaterThan(0);
      expect(at.y).toBeLessThan(0.04);
      expect(Math.hypot(at.x, at.z)).toBeGreaterThan(0.03);
    }
    const onStems = (model: ArrangementModel): number =>
      named(model, "petals").flatMap(copies).filter((c) => c.size > 0).length;
    expect(onStems(end)).toBeLessThan(onStems(start) * 0.7);
  });

  it("casts lighter shadows from petals than from wood", () => {
    for (const mesh of meshes(build("sakura"))) {
      expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
      const share = (mesh.customDepthMaterial?.userData.passShare as { value: number } | undefined)?.value ?? 0;
      if (mesh.name === "petals") expect(share).toBeGreaterThan(0.2);
      if (mesh.name === "stem") expect(share).toBeLessThan(0.1);
    }
  });
});

/** Height at which the stems cross the rim, read from their paths. */
function stemRims(root: THREE.Object3D): number[] {
  const out: number[] = [];
  root.traverse((o) => {
    const stem = o.userData.stem as { curve: THREE.CatmullRomCurve3 } | undefined;
    if (stem) out.push(stem.curve.points[1].y);
  });
  return out;
}

describe("sunflower", () => {
  const sunflower = build("sunflower");
  const heads = find("sunflower").flora.stemCount;

  it("packs hundreds of florets into every disc, the open ones outside", () => {
    expect(total(named(sunflower, "disc-beds"))).toBe(heads);
    expect(total(named(sunflower, "closed-florets")) + total(named(sunflower, "open-florets"))).toBe(heads * 760);
  });

  it("rings every head with long rays", () => {
    const rays = total(named(sunflower, "petals")) / heads;
    expect(rays).toBeGreaterThanOrEqual(40);
    expect(rays).toBeLessThanOrEqual(60);
  });
});

describe("sakura", () => {
  it("gives every blossom five petals", () => {
    const model = build("sakura");
    expect(total(named(model, "petals"))).toBe(total(named(model, "calyxes")) * 5);
  });
});

describe("kuchinashi (gardenia)", () => {
  it("holds a few double blooms among glossy leaves and buds", () => {
    const model = build("kuchinashi");
    expect(total(named(model, "petals"))).toBeGreaterThan(100);
    expect(total(named(model, "leaves"))).toBeGreaterThan(100);
    expect(total(named(model, "buds"))).toBeGreaterThan(5);
  });
});
