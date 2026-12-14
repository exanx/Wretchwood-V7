import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const CHAIR_MODEL_URL = '/assets/models/furniture/Chair_Green-v2-v2.glb';
export const WARD_BED_MODEL_URL = '/assets/models/furniture/New_Bed_V5.glb';
export const GODDESS_STATUE_MODEL_URL = '/assets/models/furniture/goddess_statue10K-v1.glb';
export const OFFICE_DESK_MODEL_URL = '/assets/models/furniture/office_desk_2K-v1-v8.glb';
export const BUNK_BED_MODEL_URL = '/assets/models/furniture/bunk_bed-v2.glb';
export const DRIP_STAND_MODEL_URL = '/assets/models/furniture/drip_stand-v2.glb';
export const EXECUTIVE_CHAIR_MODEL_URL = '/assets/models/furniture/executive_chair_v1-v3.glb';
export const HOSPITAL_TROLLEY_MODEL_URL = '/assets/models/furniture/hospital_trolley-v1-v6.glb';
export const NIGHTSTAND_MODEL_URL = '/assets/models/furniture/nightstand-v1-v7.glb';
export const OLD_BATH_MODEL_URL = '/assets/models/furniture/old_bath-v1.glb';
export const OLD_PHONE_MODEL_URL = '/assets/models/furniture/old_phone-v3.glb';
export const SINK_MODEL_URL = '/assets/models/furniture/sink-v1.glb';
export const TOILET_MODEL_URL = '/assets/models/furniture/toilet-v2.glb';
export const WHEELCHAIR_MODEL_URL = '/assets/models/furniture/wheelchair_30-v3.glb';
export const FILING_CABINET_GREEN_MODEL_URL = '/assets/models/furniture/filing_cabinet_green-v4.glb';
export const RUSTY_METAL_CABINET_MODEL_URL = '/assets/models/furniture/rusty_metal_cabinet-v3.glb';
export const URBAN_DUSTBIN_MODEL_URL = '/assets/models/furniture/urban_office_dustbin_v6.glb';
export const FIRE_EXTINGUISHER_MODEL_URL = '/assets/models/furniture/water_fire_extinguisher_low_poly-v3.glb';
export const CRUCIFIX_MODEL_URL = '/assets/models/Collectibles/crucifix-v1.glb';

export interface ModelNormalizeOptions {
  targetHeight?: number;
  targetFootprint?: number;
  maxFootprint?: number;
  rotateY?: number;
  albedoScale?: number;
  maxEnvMapIntensity?: number;
  maxAnisotropy?: number;
}

export interface ModelTemplate {
  root: THREE.Group;
  size: THREE.Vector3;
}

export const DEFAULT_CHAIR_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.85,
  maxFootprint: 0.58,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_WARD_BED_OPTIONS: ModelNormalizeOptions = {
  targetFootprint: 2.02,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_GODDESS_STATUE_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 2.96,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.75,
  maxAnisotropy: 2,
};

export const DEFAULT_OFFICE_DESK_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.76,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_BUNK_BED_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 1.72,
  maxFootprint: 2.08,
  rotateY: Math.PI,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_DRIP_STAND_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 2.1,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.75,
  maxAnisotropy: 2,
};

export const DEFAULT_EXECUTIVE_CHAIR_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.96,
  maxFootprint: 0.76,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_HOSPITAL_TROLLEY_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.91,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.75,
  maxAnisotropy: 2,
};

export const DEFAULT_NIGHTSTAND_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.64,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_OLD_BATH_OPTIONS: ModelNormalizeOptions = {
  targetFootprint: 1.72,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.74,
  maxAnisotropy: 2,
};

export const DEFAULT_OLD_PHONE_OPTIONS: ModelNormalizeOptions = {
  targetFootprint: 0.28,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_SINK_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 1.04,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.74,
  maxAnisotropy: 2,
};

export const DEFAULT_TOILET_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.88,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.74,
  maxAnisotropy: 2,
};

export const DEFAULT_WHEELCHAIR_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.94,
  rotateY: -Math.PI / 2,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.74,
  maxAnisotropy: 2,
};

export const DEFAULT_FILING_CABINET_GREEN_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 1.56,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_RUSTY_METAL_CABINET_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 1.74,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_URBAN_DUSTBIN_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.38,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.72,
  maxAnisotropy: 2,
};

export const DEFAULT_FIRE_EXTINGUISHER_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.66,
  albedoScale: 0.88,
  maxEnvMapIntensity: 0.74,
  maxAnisotropy: 2,
};

export const DEFAULT_CRUCIFIX_OPTIONS: ModelNormalizeOptions = {
  targetHeight: 0.36,
  albedoScale: 0.94,
  maxEnvMapIntensity: 0.86,
  maxAnisotropy: 2,
};

let sharedGltfLoader: GLTFLoader | null = null;
const templatePromiseCache = new Map<string, Promise<ModelTemplate | null>>();
const resolvedTemplateCache = new Map<string, ModelTemplate | null>();

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedGltfLoader;
}

function tuneLoadedMaterial(
  mat: THREE.Material,
  options: Required<Pick<ModelNormalizeOptions, 'albedoScale' | 'maxEnvMapIntensity' | 'maxAnisotropy'>>
): void {
  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, options.maxEnvMapIntensity);
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = Math.min(mat.map.anisotropy ?? 1, options.maxAnisotropy);
    }
    if (options.albedoScale < 1) {
      mat.color.multiplyScalar(options.albedoScale);
    }
    mat.needsUpdate = true;
  }
}

function normalizeModelTemplate(
  rawScene: THREE.Object3D,
  options: ModelNormalizeOptions = {}
): ModelTemplate {
  const wrapper = new THREE.Group();
  wrapper.add(rawScene);

  if (options.rotateY) {
    rawScene.rotation.y += options.rotateY;
  }

  rawScene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(rawScene);
  const rawSize = rawBox.getSize(new THREE.Vector3());

  let scaleFactor = 1;
  if (options.targetHeight && rawSize.y > 0.0001) {
    scaleFactor = options.targetHeight / rawSize.y;
  } else if (options.targetFootprint) {
    const horizMax = Math.max(rawSize.x, rawSize.z, 0.0001);
    scaleFactor = options.targetFootprint / horizMax;
  }
  if (options.maxFootprint) {
    const horizMax = Math.max(rawSize.x, rawSize.z, 0.0001);
    scaleFactor = Math.min(scaleFactor, options.maxFootprint / horizMax);
  }
  if (Number.isFinite(scaleFactor) && scaleFactor > 0 && scaleFactor !== 1) {
    rawScene.scale.multiplyScalar(scaleFactor);
  }

  rawScene.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(rawScene);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  rawScene.position.x -= scaledCenter.x;
  rawScene.position.z -= scaledCenter.z;
  rawScene.position.y -= scaledBox.min.y;

  const albedoScale = options.albedoScale ?? 0.88;
  const maxEnvMapIntensity = options.maxEnvMapIntensity ?? 0.72;
  const maxAnisotropy = options.maxAnisotropy ?? 2;

  wrapper.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        tuneLoadedMaterial(m, { albedoScale, maxEnvMapIntensity, maxAnisotropy });
      }
    } else if (mat) {
      tuneLoadedMaterial(mat, { albedoScale, maxEnvMapIntensity, maxAnisotropy });
    }
  });

  wrapper.updateMatrixWorld(true);
  const finalSize = new THREE.Box3().setFromObject(wrapper).getSize(new THREE.Vector3());
  return { root: wrapper, size: finalSize };
}

export function getLoadedModelSync(url: string): ModelTemplate | null {
  return resolvedTemplateCache.get(url) ?? null;
}

export function loadModelTemplate(
  url: string,
  options: ModelNormalizeOptions = {}
): Promise<ModelTemplate | null> {
  const existing = templatePromiseCache.get(url);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<ModelTemplate | null> => {
    try {
      const gltf = await getGltfLoader().loadAsync(url);
      const template = normalizeModelTemplate(gltf.scene, options);
      resolvedTemplateCache.set(url, template);
      return template;
    } catch {
      resolvedTemplateCache.set(url, null);
      return null;
    }
  })();

  templatePromiseCache.set(url, promise);
  return promise;
}

export function instantiateModelClone(
  template: ModelTemplate,
  options?: { castShadow?: boolean; receiveShadow?: boolean }
): THREE.Group {
  const clone = template.root.clone(true);
  if (options && (options.castShadow !== undefined || options.receiveShadow !== undefined)) {
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (options.castShadow !== undefined) obj.castShadow = options.castShadow;
        if (options.receiveShadow !== undefined) obj.receiveShadow = options.receiveShadow;
      }
    });
  }
  return clone;
}

export async function preloadHospitalModels(): Promise<void> {
  const queue: Array<[string, ModelNormalizeOptions]> = [
    [GODDESS_STATUE_MODEL_URL, DEFAULT_GODDESS_STATUE_OPTIONS],
    [CHAIR_MODEL_URL, DEFAULT_CHAIR_OPTIONS],
    [OFFICE_DESK_MODEL_URL, DEFAULT_OFFICE_DESK_OPTIONS],
    [OLD_PHONE_MODEL_URL, DEFAULT_OLD_PHONE_OPTIONS],
    [EXECUTIVE_CHAIR_MODEL_URL, DEFAULT_EXECUTIVE_CHAIR_OPTIONS],
    [HOSPITAL_TROLLEY_MODEL_URL, DEFAULT_HOSPITAL_TROLLEY_OPTIONS],
    [WARD_BED_MODEL_URL, DEFAULT_WARD_BED_OPTIONS],
    [NIGHTSTAND_MODEL_URL, DEFAULT_NIGHTSTAND_OPTIONS],
    [DRIP_STAND_MODEL_URL, DEFAULT_DRIP_STAND_OPTIONS],
    [BUNK_BED_MODEL_URL, DEFAULT_BUNK_BED_OPTIONS],
    [OLD_BATH_MODEL_URL, DEFAULT_OLD_BATH_OPTIONS],
    [SINK_MODEL_URL, DEFAULT_SINK_OPTIONS],
    [TOILET_MODEL_URL, DEFAULT_TOILET_OPTIONS],
    [WHEELCHAIR_MODEL_URL, DEFAULT_WHEELCHAIR_OPTIONS],
    [FILING_CABINET_GREEN_MODEL_URL, DEFAULT_FILING_CABINET_GREEN_OPTIONS],
    [RUSTY_METAL_CABINET_MODEL_URL, DEFAULT_RUSTY_METAL_CABINET_OPTIONS],
    [URBAN_DUSTBIN_MODEL_URL, DEFAULT_URBAN_DUSTBIN_OPTIONS],
    [FIRE_EXTINGUISHER_MODEL_URL, DEFAULT_FIRE_EXTINGUISHER_OPTIONS],
    [CRUCIFIX_MODEL_URL, DEFAULT_CRUCIFIX_OPTIONS],
  ];
  for (const [url, opts] of queue) {
    await loadModelTemplate(url, opts);
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }
}
