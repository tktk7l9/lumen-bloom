import * as THREE from "three";
import type { Arrangement, FloraKind } from "../../engine/arrangements";
import type { BloomStage } from "../../engine/bloomCycle";
import { stemPieces } from "../../engine/geometry/stemPieces";
import { DEFAULT_VASE_PROFILE, type VaseProfileOptions } from "../../engine/geometry/vaseProfile";
import { MAX_STEM_PIECES } from "../shaders/vessel";
import {
  type BranchFloraOptions,
  createBloomBranches,
  createBlossomBranches,
  createDoudanBranches,
  createEucalyptus,
  createGardenias,
  createKinmokusei,
  createMapleBranches,
  createMimosa,
  createMurasakishikibu,
  createNanten,
  createPineBranches,
  createWisteria,
} from "./flora/branches";
import {
  createAmaryllis,
  createCallas,
  createIrises,
  createLilies,
  createNarcissus,
  createTulips,
} from "./flora/bulbs";
import { createDoubleFlower } from "./flora/doubles";
import { createRayFlower } from "./flora/rays";
import {
  createAsagao,
  createGladiolus,
  createHozuki,
  createHyacinths,
  createLavender,
  createMuscari,
  createRindou,
  createSusuki,
} from "./flora/spikes";
import { createKasumisou, createKogiku, createOminaeshi, createWaremokou } from "./flora/sprays";
import { createSunflowers } from "./flora/sunflower";
import { createAlliums, createHydrangeas, createNanohana, createSpiderLilies } from "./flora/umbels";
import { GLASS_FLOOR_M, type GlassVaseShape } from "./glassVase";
import { collectStems, finishSubject } from "./surfaces";
import { createOpaqueVase } from "./vase";

/** The catalog describes vases for the old, deeper room; the window calls for smaller ones. */
const VASE_SCALE = 0.64;
const DEFAULT_BARK_HEX = 0x4a3a30;

export interface ArrangementModel {
  /** Flowers and, unless it is glass, the vase; in scene metres, standing on y = 0. */
  group: THREE.Group;
  /** Set when the vase is glass, which is drawn by ray tracing. */
  glass: GlassVaseShape | null;
  /** Space the arrangement takes up when it is fully open. */
  bounds: THREE.Box3;
  setBloomStage(stage: BloomStage): void;
}

/** Flowers and vase for one catalog arrangement. */
export function createArrangement(a: Arrangement): ArrangementModel {
  const designed = { ...DEFAULT_VASE_PROFILE, ...a.vase.profile };
  const profile: VaseProfileOptions = {
    heightM: designed.heightM * VASE_SCALE,
    neckRadiusM: designed.neckRadiusM * VASE_SCALE,
    bellyRadiusM: designed.bellyRadiusM * VASE_SCALE,
    baseRadiusM: designed.baseRadiusM * VASE_SCALE,
    segments: designed.segments,
  };
  const flora = BUILDERS[a.flora.kind]({
    paletteHex: a.flora.paletteHex,
    branchHex: a.flora.branchHex ?? DEFAULT_BARK_HEX,
    stemCount: a.flora.stemCount,
    seed: a.flora.seed,
    vaseRimYM: profile.heightM,
    vaseNeckRadiusM: profile.neckRadiusM,
    vaseBaseRadiusM: profile.baseRadiusM,
  });
  const group = new THREE.Group();
  group.add(flora);
  if (a.vase.style.kind !== "glass") group.add(createOpaqueVase(profile, a.vase.style));
  finishSubject(group);

  const { paths, color } = collectStems(group);
  const bounds = new THREE.Box3().setFromObject(group);
  bounds.expandByPoint(new THREE.Vector3(-profile.bellyRadiusM, 0, -profile.bellyRadiusM));
  bounds.expandByPoint(new THREE.Vector3(profile.bellyRadiusM, profile.heightM, profile.bellyRadiusM));

  return {
    group,
    glass:
      a.vase.style.kind === "glass"
        ? {
            profile,
            tintHex: a.vase.style.colorHex,
            stems: stemPieces(paths, GLASS_FLOOR_M, profile.heightM + 0.01, MAX_STEM_PIECES),
            stemColor: color,
          }
        : null,
    bounds,
    setBloomStage(stage) {
      (flora.userData.setBloomStage as (stage: BloomStage) => void)(stage);
    },
  };
}

/** How every kind in the catalog is built. */
const BUILDERS: Record<FloraKind, (o: BranchFloraOptions) => THREE.Group> = {
  sunflower: createSunflowers,
  tulip: createTulips,
  lily: (o) => createLilies(o, "trumpet"),
  uprightLily: (o) => createLilies(o, "upright"),
  amaryllis: createAmaryllis,
  narcissus: (o) => createNarcissus(o, "bunch"),
  daffodil: (o) => createNarcissus(o, "trumpet"),
  iris: (o) => createIrises(o, "ayame"),
  hanashoubu: (o) => createIrises(o, "hanashoubu"),
  calla: createCallas,

  cosmos: (o) => createRayFlower("cosmos", o),
  anemone: (o) => createRayFlower("anemone", o),
  gerbera: (o) => createRayFlower("gerbera", o),
  margaret: (o) => createRayFlower("margaret", o),
  poppy: (o) => createRayFlower("poppy", o),
  kikyou: (o) => createRayFlower("kikyou", o),
  hellebore: (o) => createRayFlower("hellebore", o),
  clematis: (o) => createRayFlower("clematis", o),
  shumeigiku: (o) => createRayFlower("shumeigiku", o),
  tsuwabuki: (o) => createRayFlower("tsuwabuki", o),

  peony: (o) => createDoubleFlower("peony", o),
  dahlia: (o) => createDoubleFlower("dahlia", o),
  mum: (o) => createDoubleFlower("mum", o),
  carnation: (o) => createDoubleFlower("carnation", o),
  rose: (o) => createDoubleFlower("rose", o),
  lisianthus: (o) => createDoubleFlower("lisianthus", o),
  ranunculus: (o) => createDoubleFlower("ranunculus", o),

  hydrangea: (o) => createHydrangeas(o, "macrophylla"),
  annabelle: (o) => createHydrangeas(o, "annabelle"),
  allium: createAlliums,
  nanohana: createNanohana,
  higanbana: (o) => createSpiderLilies(o, "higanbana"),
  nerine: (o) => createSpiderLilies(o, "nerine"),

  kasumisou: createKasumisou,
  ominaeshi: createOminaeshi,
  waremokou: createWaremokou,
  kogiku: createKogiku,

  lavender: createLavender,
  muscari: createMuscari,
  hyacinth: createHyacinths,
  gladiolus: createGladiolus,
  rindou: createRindou,
  hozuki: createHozuki,
  asagao: createAsagao,
  susuki: createSusuki,

  ume: (o) => createBlossomBranches("ume", o),
  hakubai: (o) => createBlossomBranches("hakubai", o),
  sakura: (o) => createBlossomBranches("sakura", o),
  momo: (o) => createBlossomBranches("momo", o),
  roubai: (o) => createBlossomBranches("roubai", o),
  hanamizuki: (o) => createBlossomBranches("hanamizuki", o),
  camellia: (o) => createBloomBranches("camellia", o),
  sazanka: (o) => createBloomBranches("sazanka", o),
  magnolia: (o) => createBloomBranches("magnolia", o),
  gardenia: createGardenias,
  osmanthus: createKinmokusei,
  momiji: createMapleBranches,
  doudan: createDoudanBranches,
  eucalyptus: createEucalyptus,
  nanten: createNanten,
  mimosa: createMimosa,
  murasakishikibu: createMurasakishikibu,
  wisteria: createWisteria,
  pine: createPineBranches,
};
