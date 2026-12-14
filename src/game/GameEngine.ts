import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BinauralAudioEngine } from './binauralAudio';
import {
  CHAPTER_CARDS,
  DIARY_ENTRIES,
  DIRECTORS_PASS_CODE,
  DIRECTORS_PASS_STORAGE_KEY,
  findDiaryEntry,
  getDiaryCategoryCounts,
  normalizeDifficulty,
  SAVE_STORAGE_KEY,
  STARTING_DIARY_IDS,
  ZONE_METADATA,
} from './storyData';
import {
  CRUCIFIX_MODEL_URL,
  DEFAULT_CRUCIFIX_OPTIONS,
  getLoadedModelSync,
  instantiateModelClone,
  loadModelTemplate,
  preloadHospitalModels,
} from './modelRegistry';
import { SurgeonDirector, SurgeonHauntPhase } from './surgeonAI';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  ActiveModal,
  ChapterCardData,
  FloorSurface,
  GameSettings,
  HudSnapshot,
  OnboardingTipData,
  SaveData,
  ZoneId,
} from './types';
import { VhsRenderPipeline } from './vhsRenderer';
import {
  AabbCollider,
  buildZoneWorld,
  BuiltZone,
  HideLocker,
  SwingingDoor,
  WorldInteractable,
} from './worldBuilder';

const _forwardVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _rayCenter = new THREE.Vector2(0, 0);
const _offBulbColor = new THREE.Color(0x0b0d0e);
const _litBulbColor = new THREE.Color();
const _finalBulbColor = new THREE.Color();
const _strobeOffBulbColor = new THREE.Color(0x330707);
const _aqDummy = new THREE.Object3D();
const _aqOffBulbColor = new THREE.Color(0x131719);
const _aqOnBulbColor = new THREE.Color(0xb8f4ff);
const _aqOffWaterColor = new THREE.Color(0x0f191b);
const _aqOnWaterColor = new THREE.Color(0x1d8a96);
const _aqOffBackdropColor = new THREE.Color(0x283236);
const _aqOnBackdropColor = new THREE.Color(0xffffff);
const _surgeonLookDir = { x: 0, z: -1 };

const SPOT_POOL_SIZE = 8;
const SPOT_SHADOW_COUNT = 3;
const POINT_POOL_SIZE = 6;

interface SpotPoolCandidate {
  fl: import('./worldBuilder').FlickerLight;
  distSq: number;
  fade: number;
  shadowScore: number;
}

interface PointPoolCandidate {
  pos: THREE.Vector3;
  colorHex: number;
  intensity: number;
  distance: number;
  decay: number;
  distSq: number;
}

export type FloorWingWarpId =
  | 'entrance'
  | 'er_dept'
  | 'doctor_rooms'
  | 'patient_wing'
  | 'private_nursing'
  | 'forensic_spine'
  | 'ward1'
  | 'ward2'
  | 'prison'
  | 'medicine'
  | 'autopsy'
  | 'body_intake'
  | 'cold_storage'
  | 'basement'
  | 'basement_service'
  | 'second_floor'
  | 'second_floor_psych'
  | 'second_floor_ob'
  | 'second_floor_wards'
  | 'mental_ward_cells'
  | 'third_floor'
  | 'third_floor_supt'
  | 'third_floor_quarters'
  | 'third_floor_solarium'
  | 'third_floor_pharmacy';

const WING_WARP_COORDS: Record<
  FloorWingWarpId,
  { zone: ZoneId; pos: [number, number, number]; yaw: number; label: string }
> = {
  entrance: { zone: 'first_floor', pos: [2.4, 1.65, 16.2], yaw: 0, label: 'Grand Lobby & Waiting Hall' },
  er_dept: { zone: 'first_floor', pos: [14.0, 1.65, 19.2], yaw: -Math.PI / 2, label: '1F Emergency Dept (ER)' },
  doctor_rooms: { zone: 'first_floor', pos: [2.0, 1.65, -8.8], yaw: 0, label: 'Floor 1F · Doctor Foyer' },
  patient_wing: { zone: 'inpatient_wing', pos: [-12.2, 1.65, -17.3], yaw: 0, label: 'Inpatient Wing (Rooms 1–12)' },
  private_nursing: { zone: 'inpatient_wing', pos: [-29.9, 1.65, -17.3], yaw: 0, label: 'Private Nursing Suites 1–4' },
  forensic_spine: { zone: 'forensic_wing', pos: [0, 1.65, -2.0], yaw: 0, label: 'Forensic, Rad, Blood & 8-ICU' },
  ward1: { zone: 'ward_01', pos: [9.3, 1.65, -2.7], yaw: Math.PI / 2, label: 'Ward 01 Male' },
  ward2: { zone: 'ward_02', pos: [-9.3, 1.65, -4.7], yaw: -Math.PI / 2, label: 'Ward 02 Female' },
  prison: { zone: 'prison', pos: [12.2, 1.65, 0], yaw: Math.PI / 2, label: 'Prisoner Detention Block' },
  medicine: { zone: 'first_floor', pos: [-12.8, 1.65, -2.9], yaw: 0, label: 'Medicine Storage Room 01' },
  autopsy: { zone: 'autopsy', pos: [-9.2, 1.65, 0], yaw: -Math.PI / 2, label: '2F Surgery OR-1 & Room Z' },
  body_intake: { zone: 'mortuary', pos: [-11.0, 1.65, -3.2], yaw: 0, label: 'Post-Mortem Corridor & Intake' },
  cold_storage: { zone: 'mortuary', pos: [-53.5, 1.65, 0], yaw: Math.PI / 2, label: 'Post-Mortem Mortuary & Cold Stor' },
  basement: { zone: 'basement', pos: [23.1, 5.25, 0], yaw: Math.PI / 2, label: 'Hospital Basement (B1-W)' },
  basement_service: { zone: 'basement_service', pos: [13.0, 1.65, 11.9], yaw: 0, label: 'Sub-Level B1-East (Supply & Freight)' },
  second_floor: { zone: 'second_floor', pos: [7.4, 1.65, 8.3], yaw: Math.PI / 2, label: 'Floor 2X · Elevator Cab' },
  second_floor_psych: { zone: 'second_floor', pos: [13.2, 1.65, 2.2], yaw: -Math.PI / 2, label: 'Floor 2X · Suite 204 & EEG' },
  second_floor_ob: { zone: 'second_floor', pos: [15.0, 1.65, 9.0], yaw: -Math.PI / 2, label: 'Floor 2X · OB & Nursery' },
  second_floor_wards: { zone: 'mental_ward', pos: [-15.8, 1.65, 1.5], yaw: -Math.PI / 2, label: 'Mental Ward · Dayroom & Airlock' },
  mental_ward_cells: { zone: 'mental_ward', pos: [3.2, 1.65, -10.0], yaw: -Math.PI / 2, label: 'Mental Ward · Seclusion 2B-1..6' },
  third_floor: { zone: 'third_floor', pos: [7.4, 1.65, 8.3], yaw: Math.PI / 2, label: 'Floor 3F · Penthouse Rotunda' },
  third_floor_supt: { zone: 'third_floor', pos: [-0.5, 1.65, -17.0], yaw: 0, label: '3F · Supt. Office & Quarters' },
  third_floor_quarters: { zone: 'third_floor_quarters', pos: [-1.5, 1.65, 0], yaw: Math.PI / 2, label: '3F West · Resident Quarters & Canteen' },
  third_floor_solarium: { zone: 'third_floor_solarium', pos: [20.2, 1.65, 0], yaw: -Math.PI / 2, label: '3F East · Grand Auditorium' },
  third_floor_pharmacy: { zone: 'third_floor_solarium', pos: [11.0, 1.65, 3.6], yaw: Math.PI, label: '3F East · Osteology & Skeleton Hall' },
};

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOpenModal: (modal: ActiveModal) => void;
  onContextLost: (lost: boolean) => void;
  onSettingsSync?: (settings: GameSettings) => void;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly vhsPipeline: VhsRenderPipeline;
  private readonly textures: ProceduralTextureSet;
  public readonly audio: BinauralAudioEngine;
  private readonly raycaster = new THREE.Raycaster();
  private envMapTex: THREE.Texture | null = null;

  private readonly camcorderSpot: THREE.SpotLight;
  private readonly camcorderSpillSpot: THREE.SpotLight;
  private readonly camcorderFillLight: THREE.PointLight;
  private readonly nightVisionSpot: THREE.SpotLight;
  private readonly nightVisionFill: THREE.PointLight;
  private readonly heavyTorchSpot: THREE.SpotLight;
  private readonly heavyTorchSpill: THREE.SpotLight;
  private readonly camcorderTarget = new THREE.Object3D();
  private readonly ambientLight: THREE.HemisphereLight;
  private readonly spotPool: Array<{
    light: THREE.SpotLight;
    target: THREE.Object3D;
    assignedFl: import('./worldBuilder').FlickerLight | null;
  }> = [];
  private readonly pointPool: THREE.PointLight[] = [];
  private readonly spotCandidates: SpotPoolCandidate[] = [];
  private readonly pointCandidates: PointPoolCandidate[] = [];
  private readonly shadowedSpotLights = new Set<import('./worldBuilder').FlickerLight>();

  private currentZone: BuiltZone | null = null;
  private zoneBaseAmbient = 0.009;
  private settings: GameSettings;

  // Player & Runtime State
  private isPlaying = false;
  private isPaused = false;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private zoneId: ZoneId = 'first_floor';
  private playerPos = new THREE.Vector3(2.4, 1.65, 16.2);
  private yaw = 0;
  private pitch = 0;
  private prevYawForBank = 0;
  private rollBank = 0;
  private bobPhase = 0;
  private stepDistAccum = 0;
  private sprintExhausted = false;
  private sprintFovOffset = 0;

  private battery = 100;
  private spareCells = 3;
  private batteryReloading = false;
  private batteryReloadTimer = 0;
  private readonly batteryReloadDuration = 2.2;
  private batteryReloadStartPct = 0;
  private preReloadFlashlight = true;
  private preReloadHeavyTorch = false;
  private preReloadNightVision = false;
  private flashlightOn = true;
  private heavyTorchOn = false;
  private nightVisionOn = false;
  private zoomLevel = 1.0;
  private targetZoom = 1.0;
  private stamina = 100;
  private elapsedTapeSeconds = 0;

  private collectedDiaryIds = new Set<string>();
  private unlockedDoors = new Set<string>();
  private solvedPuzzles = new Set<string>();
  private visitedChapters = new Set<ZoneId>();
  private openedCupboards = new Set<string>();
  private breakerState: [boolean, boolean, boolean] = [false, false, false];
  private activeLightSwitches = new Set<string>();
  private manuallyOffCircuits = new Set<string>();
  private generatorOn = false;
  private hauntCueTimer = 14;
  private newbornCryTimer = 10;
  private directorsPass = false;
  private hasCrucifix = false;
  private crucifixHeld = false;
  private crucifixCooldown = 0;
  private crucifixBanishedTimer = 0;
  private crucifixEquipBlend = 0;
  private crucifixCastPulse = 0;
  private crucifixViewRig: THREE.Group | null = null;
  private crucifixModelHolder: THREE.Group | null = null;
  private crucifixWardLight: THREE.PointLight | null = null;
  private autosaveAccum = 0;

  // Overlays
  private prologueActive = false;
  private prologueTimer = 0;
  private prologueCaption: string | null = null;
  private chapterCard: ChapterCardData | null = null;
  private chapterCardTimer = 0;
  private onboardingStep = -1;
  private onboardingStepTimer = 0;
  private activeWhisper: string | null = null;
  private activeWhisperTimer = 0;
  private cutBanner: string | null = null;
  private cutBannerTimer = 0;
  private manualCutTear = 0;
  private hoveredInteractable: WorldInteractable | null = null;
  private firstFloorReturnPos = new THREE.Vector3(2.4, 1.65, 16.2);
  private firstFloorReturnYaw = 0;
  private readonly surgeonDirector = new SurgeonDirector();
  private playerHits = 0;
  private readonly maxPlayerHits = 2;
  private bloodVignette = 0;
  private damageInvulnTimer = 0;
  private healRecoveryTimer = 0;
  private playerSprinting = false;
  private isCrouching = false;
  private crouchBlend = 0;
  private wasUnderCrawlCover = false;
  private activeHideLocker: HideLocker | null = null;
  private hideSpotCompromised = false;
  private lockerSlitsBlend = 0;
  private lockerAnim: {
    phase: 'entering' | 'exiting';
    locker: HideLocker;
    elapsed: number;
    duration: number;
    startX: number;
    startZ: number;
    startY: number;
    startYaw: number;
    startPitch: number;
    threshX: number;
    threshZ: number;
    endX: number;
    endZ: number;
    endY: number;
    endYaw: number;
    doorCloseTriggered: boolean;
  } | null = null;
  private hauntPhase: SurgeonHauntPhase = 'dormant';
  private hauntWarningText: string | null = null;
  private surgeonProximity = 0;
  private surgeonPeekGlitch = 0;
  private elevatorRide: {
    timer: number;
    duration: number;
    humPlayed: boolean;
    switched: boolean;
    doorOpened: boolean;
    targetZone: ZoneId;
    destPos: [number, number, number];
    destYaw: number;
    destDoorId: string;
    bannerText: string;
    arrivalWhisper: string;
    triggerChapter: boolean;
    shakeY: number;
    shakeRoll: number;
  } | null = null;
  private zoneTransition: {
    phase: 'out' | 'in';
    timer: number;
    durationOut: number;
    durationIn: number;
    targetZone: ZoneId;
    targetPos?: THREE.Vector3;
    targetYaw?: number;
    cutBannerText?: string;
    whisperText?: string;
    triggerChapter?: boolean;
  } | null = null;

  private keys = new Set<string>();
  private touchMoveF = 0;
  private touchMoveR = 0;
  private touchSprinting = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private raycastAccum = 0;
  private frameId = 0;
  private disposed = false;
  private isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
  private needsPausedRender = true;
  private lastHudSnapshot: HudSnapshot | null = null;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = {
      ...initialSettings,
      difficulty: normalizeDifficulty(initialSettings.difficulty),
      realisticShadows: Boolean(initialSettings.realisticShadows),
    };
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.directorsPass = this.loadStoredDirectorsPass();
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.isRealisticShadowsActive();
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.updateRendererPixelRatio();
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.borderColor = '#e8e1e1';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010202);
    this.scene.fog = new THREE.FogExp2(0x010202, 0.026);
    this.scene.environmentIntensity = 0.008;
    this.syncEnvironmentLighting();

    this.camera = new THREE.PerspectiveCamera(68, width / height, 0.08, 120);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.buildCrucifixViewRig();

    this.ambientLight = new THREE.HemisphereLight(0xdce6f0, 0x161412, 0.004);
    this.scene.add(this.ambientLight);

    // Fixed dynamic pool of zone lights (avoids recompiling shaders per zone / exceeding mobile uniform limits)
    for (let i = 0; i < SPOT_POOL_SIZE; i += 1) {
      const spot = new THREE.SpotLight(0xfff5e4, 0, 18, Math.PI / 3, 0.55, 1.5);
      const target = new THREE.Object3D();
      spot.castShadow = false;
      if (i < SPOT_SHADOW_COUNT) {
        const res = i === 0 ? 1024 : 768;
        spot.shadow.mapSize.set(res, res);
        spot.shadow.camera.near = 0.28;
        spot.shadow.camera.far = 11.5;
        spot.shadow.bias = -0.00035;
        spot.shadow.normalBias = 0.022;
        spot.shadow.radius = 2.8;
        spot.shadow.focus = 0.88;
      }
      spot.target = target;
      this.scene.add(spot, target);
      this.spotPool.push({ light: spot, target, assignedFl: null });
    }
    for (let i = 0; i < POINT_POOL_SIZE; i += 1) {
      const pt = new THREE.PointLight(0xfff5e4, 0, 12, 1.6);
      pt.castShadow = false;
      this.scene.add(pt);
      this.pointPool.push(pt);
    }

    // Sony Betamovie Halogen Lamp + Peripheral Spill + Fill
    this.camcorderSpot = new THREE.SpotLight(0xfff5e4, 7.5, 22, Math.PI / 3.6, 0.62, 1.42);
    this.camcorderSpot.castShadow = false;
    this.camcorderSpot.shadow.mapSize.set(1024, 1024);
    this.camcorderSpot.shadow.camera.near = 0.18;
    this.camcorderSpot.shadow.camera.far = 17;
    this.camcorderSpot.shadow.bias = -0.00028;
    this.camcorderSpot.shadow.normalBias = 0.018;
    this.camcorderSpot.shadow.radius = 2.4;
    this.camcorderSpot.shadow.focus = 0.92;
    this.scene.add(this.camcorderSpot, this.camcorderTarget);
    this.camcorderSpot.target = this.camcorderTarget;

    this.camcorderSpillSpot = new THREE.SpotLight(0xf6eedf, 2.2, 13, Math.PI / 2.2, 0.85, 1.45);
    this.camcorderSpillSpot.castShadow = false;
    this.camcorderSpillSpot.target = this.camcorderTarget;
    this.scene.add(this.camcorderSpillSpot);

    this.camcorderFillLight = new THREE.PointLight(0xeef5f8, 1.1, 6.2, 1.7);
    this.scene.add(this.camcorderFillLight);

    // Heavy Inspection Torch [Q]
    this.heavyTorchSpot = new THREE.SpotLight(0xfff6e5, 0, 32, Math.PI / 4.0, 0.5, 1.25);
    this.heavyTorchSpot.castShadow = false;
    this.heavyTorchSpot.shadow.mapSize.set(1024, 1024);
    this.heavyTorchSpot.shadow.camera.near = 0.18;
    this.heavyTorchSpot.shadow.camera.far = 23;
    this.heavyTorchSpot.shadow.bias = -0.00028;
    this.heavyTorchSpot.shadow.normalBias = 0.018;
    this.heavyTorchSpot.shadow.radius = 2.2;
    this.heavyTorchSpot.shadow.focus = 0.92;
    this.heavyTorchSpot.target = this.camcorderTarget;
    this.scene.add(this.heavyTorchSpot);

    this.heavyTorchSpill = new THREE.SpotLight(0xfff3de, 0, 18, Math.PI / 2.1, 0.8, 1.3);
    this.heavyTorchSpill.castShadow = false;
    this.heavyTorchSpill.target = this.camcorderTarget;
    this.scene.add(this.heavyTorchSpill);

    // NightShot IR Emitter (illuminates dark interiors without alerting the Surgeon)
    this.nightVisionSpot = new THREE.SpotLight(0xd9fce8, 0, 17, Math.PI / 2.5, 0.72, 1.35);
    this.nightVisionSpot.castShadow = false;
    this.nightVisionSpot.target = this.camcorderTarget;
    this.scene.add(this.nightVisionSpot);

    this.nightVisionFill = new THREE.PointLight(0xcbf7de, 0, 6.2, 1.5);
    this.scene.add(this.nightVisionFill);

    this.vhsPipeline = new VhsRenderPipeline(width / height);
    this.vhsPipeline.uniforms.uGrain.value = this.settings.vhsGrain;
    this.textures = createProceduralTextures(Math.min(2, this.renderer.capabilities.getMaxAnisotropy()));
    this.audio = new BinauralAudioEngine();
    this.audio.setMasterVolume(this.settings.masterVolume);

    this.raycaster.layers.set(1);
    this.raycaster.far = 4.2;

    void preloadHospitalModels();
    this.surgeonDirector.preload();
    this.loadZone('first_floor', true);
    this.surgeonDirector.detachFromScene();
    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private updateRendererPixelRatio(): void {
    const targetDpr =
      this.isSoftwareGl || !this.isRawVisualsActive()
        ? 1
        : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(targetDpr);
  }

  private ensureEnvMap(): void {
    if (this.envMapTex) return;
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envMapTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();
  }

  private syncEnvironmentLighting(): void {
    if (this.isRawVisualsActive()) {
      this.ensureEnvMap();
      this.scene.environment = this.envMapTex;
    } else {
      this.scene.environment = null;
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public handleViewportResize(): void {
    this.handleResize();
  }

  private handleVisibilityChange = (): void => {
    this.isDocumentHidden = document.hidden;
    if (!this.isDocumentHidden) {
      this.clock.getDelta();
      this.needsPausedRender = true;
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateRendererPixelRatio();
    this.renderer.setSize(w, h);
    this.vhsPipeline.updateInternalSize(w / h);
    this.needsPausedRender = true;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private handleContextRestored = (): void => {
    this.needsPausedRender = true;
    this.callbacks.onContextLost(false);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  public requestPointerLock(): void {
    if (!this.isPlaying || this.isPaused) return;
    const el = this.renderer.domElement;
    if (document.pointerLockElement !== el && el.requestPointerLock) {
      try {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore browser gesture requirement errors
      }
    }
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.pointerLocked = false;
  }

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.isPlaying || this.isPaused) return;
    this.audio.resume();

    if (this.prologueActive) {
      if (e.button === 0) {
        this.skipPrologue(true);
      }
      return;
    }

    if (e.button === 2) {
      this.toggleZoom();
      return;
    }

    if (e.button === 0) {
      if (this.lockerAnim) return;
      if (this.activeHideLocker && this.pointerLocked) {
        this.exitHideLocker();
        return;
      }
      if (!this.pointerLocked) {
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.requestPointerLock();
      }
      if (!this.activeHideLocker && this.hoveredInteractable) {
        this.interactWith(this.hoveredInteractable);
      } else if (!this.activeHideLocker && this.hasCrucifix && this.crucifixHeld) {
        this.castCrucifixWard();
      }
    }
  };

  private handleMouseUp = (): void => {
    this.draggingLook = false;
  };

  private clampLookInLocker(): void {
    if (!this.activeHideLocker || this.lockerAnim) return;
    let delta = this.yaw - this.activeHideLocker.insideYaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    delta = THREE.MathUtils.clamp(delta, -0.48, 0.48);
    this.yaw = this.activeHideLocker.insideYaw + delta;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.58, 0.58);
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.isPlaying || this.isPaused || this.prologueActive || this.lockerAnim) return;

    const sens = 0.0021 * this.settings.mouseSensitivity / Math.max(1, this.zoomLevel * 0.72);
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.32, 1.32);
      this.clampLookInLocker();
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.15;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.15, -1.32, 1.32);
      this.clampLookInLocker();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.isPlaying && !this.isPaused) {
        e.preventDefault();
        if (this.lockerAnim) return;
        if (this.activeHideLocker) {
          this.exitHideLocker();
          return;
        }
        this.setPaused(true);
        this.callbacks.onOpenModal({ type: 'pause' });
      }
      return;
    }

    if (!this.isPlaying || this.isPaused) return;

    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    if (this.prologueActive) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        this.skipPrologue(true);
      }
      return;
    }

    this.keys.add(e.code);

    if (e.code === 'KeyE') {
      e.preventDefault();
      this.triggerPrimaryInteract();
    } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      e.preventDefault();
      this.toggleCrouch();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      this.toggleFlashlight();
    } else if (e.code === 'KeyQ') {
      e.preventDefault();
      this.toggleHeavyTorch();
    } else if (e.code === 'KeyN') {
      e.preventDefault();
      this.toggleNightVision();
    } else if (e.code === 'KeyZ') {
      e.preventDefault();
      this.toggleZoom();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      this.reloadBatteryCell();
    } else if (e.code === 'KeyX') {
      e.preventDefault();
      this.toggleCrucifix();
    } else if (e.code === 'KeyJ' || e.code === 'Tab') {
      e.preventDefault();
      this.setPaused(true);
      this.callbacks.onOpenModal({ type: 'diary' });
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public setTouchMove(moveRight: number, moveForward: number, sprinting: boolean): void {
    this.touchMoveR = THREE.MathUtils.clamp(moveRight, -1, 1);
    this.touchMoveF = THREE.MathUtils.clamp(moveForward, -1, 1);
    this.touchSprinting = sprinting;
  }

  public applyTouchLookDelta(dx: number, dy: number): void {
    if (!this.isPlaying || this.isPaused || this.prologueActive || this.lockerAnim) return;
    const sens = 0.0038 * this.settings.mouseSensitivity / Math.max(1, this.zoomLevel * 0.72);
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.32, 1.32);
    this.clampLookInLocker();
  }

  public toggleFlashlight(): void {
    if (!this.isPlaying || this.isPaused || this.batteryReloading) return;
    this.flashlightOn = !this.flashlightOn;
    this.audio.playUiSound('flashlight_toggle');
    this.emitHud();
  }

  public toggleHeavyTorch(): void {
    if (!this.isPlaying || this.isPaused || this.batteryReloading) return;
    this.heavyTorchOn = !this.heavyTorchOn;
    this.audio.playUiSound('flashlight_toggle');
    this.emitHud();
  }

  public toggleNightVision(): void {
    if (!this.isPlaying || this.isPaused || this.batteryReloading) return;
    this.nightVisionOn = !this.nightVisionOn;
    this.audio.playUiSound('nv_toggle');
    this.emitHud();
  }

  public toggleZoom(): void {
    if (!this.isPlaying || this.isPaused) return;
    this.targetZoom = this.targetZoom > 1.3 ? 1.0 : 2.1;
    this.audio.playUiSound('click');
    this.emitHud();
  }

  private buildCrucifixViewRig(): void {
    const rig = new THREE.Group();
    rig.name = 'HeldCrucifixRig';
    rig.position.set(0.24, -0.22, -0.44);
    rig.visible = false;

    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x26292d,
      roughness: 0.85,
      metalness: 0.05,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc2997e,
      roughness: 0.72,
      metalness: 0.02,
    });

    // Single right-hand grip holding the lower shaft of the crucifix
    const handGroup = new THREE.Group();
    handGroup.position.set(0.01, -0.1, 0.02);
    handGroup.rotation.set(0.18, -0.12, -0.1);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.28, 10), sleeveMat);
    forearm.rotation.x = 1.25;
    forearm.rotation.z = -0.22;
    forearm.position.set(0.055, -0.095, 0.14);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.039, 0.045, 10), skinMat);
    cuff.rotation.x = 1.25;
    cuff.rotation.z = -0.22;
    cuff.position.set(0.022, -0.042, 0.055);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.078, 0.042), skinMat);
    palm.position.set(0.008, -0.005, 0.008);

    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.048), skinMat);
    thumb.position.set(-0.024, 0.015, 0.014);
    thumb.rotation.set(0.2, 0.35, -0.2);

    const fingerCurl = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.068, 0.026), skinMat);
    fingerCurl.position.set(-0.006, -0.006, -0.022);
    handGroup.add(forearm, cuff, palm, thumb, fingerCurl);
    rig.add(handGroup);

    // Crucifix mount oriented so the flat backside (+Z) faces the player camera
    // and the sculpted corpus front (-Z) faces outward toward demons.
    const modelHolder = new THREE.Group();
    modelHolder.position.set(0, -0.135, 0);
    modelHolder.rotation.y = Math.PI;
    rig.add(modelHolder);

    const fallbackCross = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0x9b7a42, roughness: 0.42, metalness: 0.52 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3f2618, roughness: 0.72, metalness: 0.08 });
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.024), woodMat);
    barV.position.set(0, 0.17, 0);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.032, 0.024), woodMat);
    barH.position.set(0, 0.23, 0);
    const frontStud = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.014), goldMat);
    frontStud.position.set(0, 0.21, 0.016);
    fallbackCross.add(barV, barH, frontStud);
    modelHolder.add(fallbackCross);

    const attachCrucifixTpl = (tpl: NonNullable<ReturnType<typeof getLoadedModelSync>>) => {
      modelHolder.remove(fallbackCross);
      fallbackCross.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      goldMat.dispose();
      woodMat.dispose();
      const clone = instantiateModelClone(tpl, { castShadow: false, receiveShadow: false });
      modelHolder.add(clone);
      rig.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
        }
      });
    };

    const cached = getLoadedModelSync(CRUCIFIX_MODEL_URL);
    if (cached) {
      attachCrucifixTpl(cached);
    } else {
      void loadModelTemplate(CRUCIFIX_MODEL_URL, DEFAULT_CRUCIFIX_OPTIONS).then((tpl) => {
        if (!tpl || this.disposed) return;
        attachCrucifixTpl(tpl);
      });
    }

    const wardLight = new THREE.PointLight(0xffcf88, 0, 7.5, 1.5);
    wardLight.position.set(-0.05, 0.08, -0.14);
    wardLight.castShadow = false;
    rig.add(wardLight);

    rig.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
      }
    });

    this.crucifixViewRig = rig;
    this.crucifixModelHolder = modelHolder;
    this.crucifixWardLight = wardLight;
    this.camera.add(rig);
  }

  private updateCrucifixRig(dt: number): void {
    const rig = this.crucifixViewRig;
    if (!rig) return;
    const show =
      this.isPlaying &&
      !this.prologueActive &&
      this.hasCrucifix &&
      this.crucifixHeld &&
      !this.activeHideLocker &&
      !this.lockerAnim;
    this.crucifixEquipBlend = THREE.MathUtils.damp(this.crucifixEquipBlend, show ? 1 : 0, 12, dt);
    if (this.crucifixCastPulse > 0) {
      this.crucifixCastPulse = Math.max(0, this.crucifixCastPulse - dt * 1.9);
    }
    if (this.crucifixEquipBlend < 0.02) {
      rig.visible = false;
      if (this.crucifixWardLight) this.crucifixWardLight.intensity = 0;
      return;
    }

    rig.visible = true;
    const pulse = Math.sin(Math.min(1, this.crucifixCastPulse) * Math.PI);
    const swayX = Math.sin(this.bobPhase * 0.5) * 0.008;
    const swayY = Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.006;
    const equipDrop = (1 - this.crucifixEquipBlend) * 0.24;

    rig.position.set(
      0.24 - pulse * 0.08 + swayX,
      -0.21 + pulse * 0.075 - swayY - equipDrop,
      -0.44 - pulse * 0.14
    );
    rig.rotation.set(
      -0.06 - pulse * 0.18 + (1 - this.crucifixEquipBlend) * 0.45,
      -0.08 + pulse * 0.06,
      0.04
    );

    if (this.crucifixWardLight) {
      const idleGlow = this.crucifixCooldown <= 0 ? 0.22 : 0.04;
      this.crucifixWardLight.intensity = (idleGlow + pulse * 3.8) * this.crucifixEquipBlend;
    }
  }

  public toggleCrucifix(): void {
    if (!this.isPlaying || this.isPaused || this.prologueActive || this.activeHideLocker || this.lockerAnim) {
      return;
    }
    if (!this.hasCrucifix) {
      this.showWhisper('Find the Sacred Crucifix on the 2F Hospital Chapel altar first.', 3.0);
      return;
    }
    this.crucifixHeld = !this.crucifixHeld;
    this.audio.playUiSound('click');
    this.showWhisper(
      this.crucifixHeld
        ? 'Crucifix raised — Left-Click (or Cast) to ward away demons.'
        : 'Crucifix lowered.',
      2.4
    );
    this.emitHud();
  }

  public castCrucifixWard(): void {
    if (
      !this.isPlaying ||
      this.isPaused ||
      this.prologueActive ||
      this.activeHideLocker ||
      this.lockerAnim
    ) {
      return;
    }
    if (!this.hasCrucifix) {
      this.showWhisper('Take the Crucifix from the 2F Chapel altar first.', 2.8);
      return;
    }
    if (!this.crucifixHeld) {
      this.crucifixHeld = true;
    }
    if (this.crucifixCooldown > 0) {
      this.audio.playUiSound('click');
      this.showWhisper(
        `Crucifix recharging — ready in ${Math.ceil(this.crucifixCooldown)}s.`,
        2.0
      );
      this.emitHud();
      return;
    }

    this.crucifixCastPulse = 1.0;
    this.audio.playUiSound('crucifix_ward');

    _surgeonLookDir.x = -Math.sin(this.yaw);
    _surgeonLookDir.z = -Math.cos(this.yaw);

    let banishedApparition = false;
    if (this.currentZone) {
      for (const anchor of Object.values(this.currentZone.marbasAnchors)) {
        if (!anchor.visible) continue;
        const dx = anchor.position.x - this.playerPos.x;
        const dz = anchor.position.z - this.playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 16.0) {
          anchor.visible = false;
          banishedApparition = true;
        }
      }
    }

    const result = this.currentZone
      ? this.surgeonDirector.banishByCrucifix(this.currentZone, this.playerPos, _surgeonLookDir, 68)
      : 'no_target';

    if (result === 'banished_active') {
      this.crucifixCooldown = 22;
      this.crucifixBanishedTimer = 68;
      this.manualCutTear = 0.22;
      this.audio.playUiSound('haunt_vanish');
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.hauntWarningText = this.surgeonDirector.getWarningText();
      this.showWhisper('The crucifix blazes — the demon recoils and is banished for now! (22s recharge)', 4.5);
    } else if (result === 'suppressed_warning') {
      this.crucifixCooldown = 22;
      this.crucifixBanishedTimer = 68;
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.hauntWarningText = this.surgeonDirector.getWarningText();
      this.showWhisper('Sacred ward repels the approaching breach! (22s recharge)', 4.0);
    } else if (banishedApparition) {
      this.crucifixCooldown = 14;
      this.showWhisper('The apparition dissolves in the crucifix light! (14s recharge)', 3.6);
    } else {
      this.crucifixCooldown = 5;
      this.showWhisper('Crucifix raised — no demon nearby.', 2.2);
    }
    this.emitHud();
  }

  public applyPinchZoom(scaleRatio: number): void {
    if (!this.isPlaying || this.isPaused || this.prologueActive) return;
    if (!Number.isFinite(scaleRatio) || scaleRatio <= 0) return;
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * scaleRatio, 1.0, 4.0);
  }

  public toggleCrouch(): void {
    if (
      !this.isPlaying ||
      this.isPaused ||
      this.prologueActive ||
      this.elevatorRide ||
      this.zoneTransition ||
      this.lockerAnim
    ) {
      return;
    }
    if (this.activeHideLocker) {
      this.exitHideLocker();
      return;
    }
    if (this.isCrouching) {
      if (this.isStandingBlocked()) {
        this.showWhisper("Can't stand up beneath bed.", 2.4);
        return;
      }
      this.isCrouching = false;
      this.audio.playUiSound('click');
      this.emitHud();
      return;
    }
    this.isCrouching = true;
    this.playerSprinting = false;
    this.audio.playUiSound('click');
    this.emitHud();
  }

  private lerpAngleShortest(from: number, to: number, t: number): number {
    let diff = to - from;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return from + diff * t;
  }

  private findSafeLockerThreshold(locker: HideLocker): { x: number; z: number } {
    const zone = this.currentZone;
    let ex = locker.exitPos.x;
    let ez = locker.exitPos.z;
    if (zone && this.isWorldPositionBlocked(ex, ez, zone.colliders, zone.swingingDoors)) {
      const candidates: Array<[number, number]> = [
        [locker.exitPos.x + 0.35, locker.exitPos.z],
        [locker.exitPos.x - 0.35, locker.exitPos.z],
        [locker.exitPos.x, locker.exitPos.z + 0.35],
        [locker.exitPos.x, locker.exitPos.z - 0.35],
      ];
      for (const [cx, cz] of candidates) {
        if (!this.isWorldPositionBlocked(cx, cz, zone.colliders, zone.swingingDoors)) {
          ex = cx;
          ez = cz;
          break;
        }
      }
    }
    return { x: ex, z: ez };
  }

  private enterHideLocker(locker: HideLocker): void {
    if (!this.currentZone || this.activeHideLocker || this.lockerAnim) return;
    this.hideSpotCompromised = this.surgeonDirector.isPlayerCurrentlySpotted();
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.wasUnderCrawlCover = false;
    this.playerSprinting = false;
    this.activeHideLocker = locker;
    locker.occupied = true;
    locker.doorMesh.visible = true;
    locker.targetAngle = 1.62;
    locker.interactable.subLabel = 'Exit Locker';
    this.hoveredInteractable = null;

    const thresh = this.findSafeLockerThreshold(locker);
    const baseFloor = this.computeFloorYAt(locker.insidePos.x, locker.insidePos.z);
    this.lockerAnim = {
      phase: 'entering',
      locker,
      elapsed: 0,
      duration: 0.84,
      startX: this.playerPos.x,
      startZ: this.playerPos.z,
      startY: this.playerPos.y,
      startYaw: this.yaw,
      startPitch: this.pitch,
      threshX: thresh.x,
      threshZ: thresh.z,
      endX: locker.insidePos.x,
      endZ: locker.insidePos.z,
      endY: baseFloor + 1.65,
      endYaw: locker.insideYaw,
      doorCloseTriggered: false,
    };

    this.audio.playUiSound('locker_door');
    if (this.hideSpotCompromised) {
      this.showWhisper('The Surgeon saw you enter this locker!', 3.2);
    } else {
      this.showWhisper('Inside locker — keep still and quiet.', 2.6);
    }
    this.emitHud();
  }

  public exitHideLocker(instant = false): void {
    if (!instant && this.lockerAnim) return;
    const locker = this.activeHideLocker ?? this.lockerAnim?.locker ?? null;
    this.activeHideLocker = null;
    this.hideSpotCompromised = false;
    this.wasUnderCrawlCover = false;

    if (instant) {
      this.lockerAnim = null;
      this.lockerSlitsBlend = 0;
      if (locker) {
        locker.occupied = false;
        locker.doorMesh.visible = true;
        locker.currentAngle = 0;
        locker.targetAngle = 0;
        locker.interactable.subLabel = 'Hide Inside Locker';
      }
      return;
    }

    if (!locker) return;

    locker.occupied = false;
    locker.doorMesh.visible = true;
    locker.targetAngle = 1.62;
    locker.interactable.subLabel = 'Hide Inside Locker';

    const thresh = this.findSafeLockerThreshold(locker);
    const floorY = this.computeFloorYAt(thresh.x, thresh.z);
    this.lockerAnim = {
      phase: 'exiting',
      locker,
      elapsed: 0,
      duration: 0.72,
      startX: this.playerPos.x,
      startZ: this.playerPos.z,
      startY: this.playerPos.y,
      startYaw: this.yaw,
      startPitch: this.pitch,
      threshX: thresh.x,
      threshZ: thresh.z,
      endX: thresh.x,
      endZ: thresh.z,
      endY: floorY + 1.65,
      endYaw: locker.exitYaw,
      doorCloseTriggered: false,
    };
    this.audio.playUiSound('locker_door');
    this.emitHud();
  }

  public triggerPrimaryInteract(): void {
    if (!this.isPlaying || this.isPaused || this.lockerAnim) return;
    this.audio.resume();
    if (this.prologueActive) {
      this.skipPrologue(false);
      return;
    }
    if (this.activeHideLocker) {
      this.exitHideLocker();
      return;
    }
    if (this.hoveredInteractable) {
      this.interactWith(this.hoveredInteractable);
    }
  }

  public skipPrologue(fromUserGesture = true): void {
    if (!this.prologueActive) return;
    this.prologueActive = false;
    this.prologueCaption = null;
    this.pitch = 0;
    this.onboardingStep = 0;
    this.onboardingStepTimer = 9.0;
    this.triggerChapterCard('first_floor');
    this.showWhisper(
      'Free exploration active: every hospital wing, ward, and elevator is unlocked. Open your 3D Notebook anytime.',
      5.2
    );
    if (fromUserGesture) {
      this.requestPointerLock();
    }
    this.emitHud();
  }

  public dismissOnboardingTip(): void {
    this.onboardingStep = -1;
    this.onboardingStepTimer = 0;
    this.emitHud();
  }

  public nextOnboardingTip(): void {
    if (this.onboardingStep < 0) return;
    if (this.onboardingStep >= 2) {
      this.onboardingStep = -1;
      this.onboardingStepTimer = 0;
    } else {
      this.onboardingStep += 1;
      this.onboardingStepTimer = 9.5;
    }
    this.emitHud();
  }

  private triggerChapterCard(zoneId: ZoneId): void {
    if (this.visitedChapters.has(zoneId)) return;
    this.visitedChapters.add(zoneId);
    this.chapterCard = CHAPTER_CARDS[zoneId];
    this.chapterCardTimer = 3.2;
    this.audio.playUiSound('chapter_sting');
    this.emitHud();
  }

  private loadStoredDirectorsPass(): boolean {
    try {
      const raw = localStorage.getItem(DIRECTORS_PASS_STORAGE_KEY);
      return raw === 'true' || raw === '1';
    } catch {
      return false;
    }
  }

  public isDirectorsPassActive(): boolean {
    return this.directorsPass;
  }

  private grantDirectorsPassAccess(): void {
    for (const entry of DIARY_ENTRIES) {
      this.collectedDiaryIds.add(entry.id);
    }
    for (const doorId of [
      'swing_opd_door',
      'door_ward1_enter',
      'swing_nurses_door',
      'door_ward2_enter',
      'swing_restricted_wing_door',
      'door_forensic_enter',
      'door_prison_enter',
      'swing_prison_door',
      'swing_med_door',
      'door_autopsy_enter',
      'door_b1e_sealed_enter',
      'door_mortuary_enter',
      'swing_cold_door',
      'door_basement_enter',
      'door_entrance_exit',
      'swing_2f_director_door',
      'door_mental_ward_enter',
      'door_mental_ward_exit',
      'swing_3f_quarters_door',
      'door_3f_quarters_enter',
      'door_quarters_exit',
      'door_3f_solarium_enter',
      'door_solarium_exit',
    ]) {
      this.unlockedDoors.add(doorId);
    }
    this.solvedPuzzles.add('service_breaker');
    this.solvedPuzzles.add('keypad_autopsy');
    this.solvedPuzzles.add('basement_fuse_box');
    this.breakerState = [true, false, true];
    this.generatorOn = true;
    for (const cid of [
      'circuit_generator',
      'circuit_lobby',
      'circuit_patient_wing',
      'circuit_forensic',
      'circuit_opd',
      'circuit_nurses',
      'circuit_ward1',
      'circuit_ward2',
      'circuit_prison',
      'circuit_autopsy',
      'circuit_mortuary',
      'circuit_basement',
      'circuit_basement_boiler',
      'circuit_b1e_east',
      'circuit_b1e_west',
      'circuit_2f_admin',
      'circuit_2f_psych',
      'circuit_2f_wards',
      'circuit_mw_dayroom',
      'circuit_mw_wards',
      'circuit_mw_seclusion',
      'circuit_3f_exec',
      'circuit_3f_service',
      'circuit_3f_quarters',
      'circuit_3f_solarium',
    ]) {
      this.activeLightSwitches.add(cid);
    }
    this.manuallyOffCircuits.clear();
    this.spareCells = Math.max(9, this.spareCells);
    this.stamina = 100;
    this.sprintExhausted = false;
    this.syncCurrentZoneState();
  }

  private syncCurrentZoneState(): void {
    const zone = this.currentZone;
    if (!zone) return;

    const powerReady = this.generatorOn || this.directorsPass;

    if (this.directorsPass) {
      for (const item of zone.interactables) {
        if ((item.kind === 'note' || item.kind === 'diary_item') && !item.collected) {
          item.collected = true;
          item.mesh.visible = false;
          item.hitBox.layers.disableAll();
        }
      }
      for (const door of zone.swingingDoors) {
        if (door.locked && !door.permanentlyLocked) {
          door.locked = false;
          door.interactable.label = door.interactable.label.replace(' [Locked]', '');
          door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
        }
      }
    }

    const genItem = zone.interactables.find((i) => i.id === 'gen_main');
    if (genItem) {
      genItem.label = powerReady
        ? 'Auxiliary Diesel Generator [RUNNING]'
        : 'Auxiliary Diesel Generator [OFFLINE]';
      genItem.subLabel = powerReady
        ? 'Unstable Backup Power Active — Wall Switches Enabled'
        : 'Pull Crank Lever to Restore Emergency Building Power';
      const pilotMat = genItem.mesh.userData.pilotMat as THREE.MeshBasicMaterial | undefined;
      if (pilotMat) {
        pilotMat.color.setHex(powerReady ? 0x34d399 : 0x7f1d1d);
      }
      const leverMesh = genItem.mesh.userData.leverMesh as THREE.Object3D | undefined;
      if (leverMesh) {
        leverMesh.rotation.x = powerReady ? -0.45 : 0.45;
      }
    }

    for (const sw of zone.lightSwitches) {
      const breakerReady =
        !sw.requiresBreakerId || this.solvedPuzzles.has(sw.requiresBreakerId) || this.directorsPass;
      if (!powerReady && sw.requiresGenerator) {
        sw.interactable.subLabel = 'Power Out — Start Backup Generator (East Alcove)';
      } else if (!breakerReady) {
        sw.interactable.subLabel = 'Requires Service Spine Breaker Power';
      } else {
        sw.interactable.subLabel = sw.isOn ? 'Turn Lights OFF' : 'Turn Lights ON';
      }
    }

    const serviceReady = this.solvedPuzzles.has('service_breaker') || this.directorsPass;
    const keypadReady = this.solvedPuzzles.has('keypad_autopsy') || this.directorsPass;
    const boilerFuseReady = this.solvedPuzzles.has('basement_fuse_box') || this.directorsPass;

    const boilerFuseBox = zone.interactables.find((i) => i.id === 'basement_fuse_box');
    if (boilerFuseBox) {
      const fLed = boilerFuseBox.mesh.userData.ledMat as THREE.MeshBasicMaterial | undefined;
      if (fLed) {
        fLed.color.setHex(boilerFuseReady ? 0x62e894 : 0xe06d44);
      }
      boilerFuseBox.subLabel = boilerFuseReady
        ? '20A Boiler Circuit: ENERGIZED'
        : 'Engage 20A Boiler Circuit Breaker';
    }

    const breakerCabinet = zone.interactables.find((i) => i.id === 'breaker_service_cabinet');
    if (breakerCabinet) {
      const brkPilot = breakerCabinet.mesh.userData.pilotMat as THREE.MeshBasicMaterial | undefined;
      if (brkPilot) {
        brkPilot.color.setHex(serviceReady ? 0x62e894 : 0xe06d44);
      }
      breakerCabinet.subLabel = serviceReady
        ? 'Main Relay: ENERGIZED'
        : 'Flip Relay Switches (I UP · II DN · III UP)';
    }

    const elevPanel = zone.interactables.find((i) => i.id === 'elevator_floor_panel');
    if (elevPanel) {
      elevPanel.subLabel = 'Select Floor (1F · 2F · 3F Executive Penthouse)';
    }

    for (const id of ['service_elev_panel_1f', 'service_elev_panel_2f', 'service_elev_panel_3f']) {
      const panel = zone.interactables.find((i) => i.id === id);
      if (panel) {
        panel.subLabel = 'Select Freight Stop (B1-E · 1F · 2F · 3F)';
      }
    }

    const keypad = zone.interactables.find((i) => i.id === 'keypad_autopsy');
    if (keypad) {
      const kLed = keypad.mesh.userData.ledMat as THREE.MeshBasicMaterial | undefined;
      if (kLed) {
        kLed.color.setHex(keypadReady ? 0x5ee090 : 0xd98e3b);
      }
      keypad.subLabel = keypadReady
        ? 'Code 4812 Verified — Surgery Doors Unlocked'
        : '2F Surgery Keypad (Free Exploration Unlocked)';
    }
  }

  public directorWarpToWing(wingId: FloorWingWarpId): void {
    if (!this.directorsPass || !this.isPlaying) return;
    const target = WING_WARP_COORDS[wingId];
    if (!target) return;
    this.audio.resume();
    this.prologueActive = false;
    this.prologueCaption = null;
    this.zoneTransition = null;
    this.elevatorRide = null;
    this.audio.playUiSound('unlock');
    if (wingId === 'ward1') {
      this.firstFloorReturnPos.set(-15.95, 1.65, 5.2);
      this.firstFloorReturnYaw = -Math.PI / 2;
    } else if (wingId === 'ward2') {
      this.firstFloorReturnPos.set(15.35, 1.65, 3.2);
      this.firstFloorReturnYaw = Math.PI / 2;
    } else if (wingId === 'prison') {
      this.firstFloorReturnPos.set(5.7, 1.65, -55.0);
      this.firstFloorReturnYaw = -Math.PI / 2;
    } else if (wingId === 'basement') {
      this.firstFloorReturnPos.set(25.5, -1.95, -15.3);
      this.firstFloorReturnYaw = Math.PI;
    } else if (wingId === 'basement_service' || wingId === 'body_intake' || wingId === 'cold_storage') {
      this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
      this.firstFloorReturnYaw = Math.PI;
    } else if (
      wingId === 'autopsy' ||
      wingId === 'second_floor' ||
      wingId === 'second_floor_psych' ||
      wingId === 'second_floor_ob' ||
      wingId === 'second_floor_wards' ||
      wingId === 'mental_ward_cells' ||
      wingId === 'third_floor' ||
      wingId === 'third_floor_supt' ||
      wingId === 'third_floor_quarters' ||
      wingId === 'third_floor_solarium' ||
      wingId === 'third_floor_pharmacy'
    ) {
      this.firstFloorReturnPos.set(13.2, 1.65, 10.9);
      this.firstFloorReturnYaw = Math.PI / 2;
    }
    if (this.zoneId !== target.zone) {
      this.loadZone(target.zone, false);
    }
    this.playerPos.set(target.pos[0], target.pos[1], target.pos[2]);
    this.yaw = target.yaw;
    this.pitch = 0;
    if (this.currentZone) {
      this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
    }
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
    this.cutBanner = `${ZONE_METADATA[target.zone].title.toUpperCase()} // ${target.label.toUpperCase()}`;
    this.cutBannerTimer = 1.8;
    this.manualCutTear = 0.22;
    this.showWhisper(`Director’s Pass warp: ${target.label}.`);
    this.isPaused = false;
    this.saveCheckpoint();
    this.requestPointerLock();
    this.emitHud();
  }

  public setDirectorsPass(enabled: boolean): void {
    this.directorsPass = enabled;
    try {
      localStorage.setItem(DIRECTORS_PASS_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage quota issues
    }
    if (enabled) {
      this.grantDirectorsPassAccess();
      this.battery = 100;
      this.batteryReloading = false;
      this.audio.playUiSound('unlock');
      if (this.isPlaying) {
        this.showWhisper('Director’s Pass active: all doors unlocked, all logs & gear granted.');
      }
    } else {
      this.audio.playUiSound('click');
      if (this.isPlaying) {
        this.showWhisper('Director’s Pass disabled.');
      }
    }
    this.updateRendererPixelRatio();
    this.syncEnvironmentLighting();
    this.needsPausedRender = true;
    this.saveCheckpoint();
    this.emitHud();
  }

  public redeemDirectorCode(code: string): boolean {
    if (code.trim().toLowerCase() === DIRECTORS_PASS_CODE) {
      this.setDirectorsPass(true);
      return true;
    }
    this.audio.playUiSound('locked');
    return false;
  }

  public reloadBatteryCell(): void {
    if (this.batteryReloading) return;
    if (this.directorsPass) {
      this.battery = 100;
      this.showWhisper('Director’s Pass active: unlimited camcorder power.');
      this.emitHud();
      return;
    }
    if (this.spareCells <= 0) {
      this.audio.playUiSound('locked');
      this.showWhisper('No spare NiCd cells remaining.');
      return;
    }
    if (this.battery >= 92) {
      this.showWhisper('Betamovie battery cell is already charged.');
      return;
    }
    this.batteryReloading = true;
    this.batteryReloadTimer = 0;
    this.batteryReloadStartPct = this.battery;
    this.preReloadFlashlight = this.flashlightOn;
    this.preReloadHeavyTorch = this.heavyTorchOn;
    this.preReloadNightVision = this.nightVisionOn;
    this.flashlightOn = false;
    this.heavyTorchOn = false;
    this.nightVisionOn = false;
    this.audio.playUiSound('click');
    this.showWhisper('Swapping spare NiCd battery cell...');
    this.emitHud();
  }

  private isRawVisualsActive(): boolean {
    return this.directorsPass && Boolean(this.settings.rawVisuals);
  }

  private isRealisticShadowsActive(): boolean {
    return !this.isSoftwareGl && Boolean(this.settings.realisticShadows);
  }

  private syncPlayerLightShadows(): void {
    const shadowsOn = this.isRealisticShadowsActive();
    const useHeavyShadow = shadowsOn && this.isPlaying && this.heavyTorchSpot.intensity > 0.15;
    const useCamShadow = shadowsOn && !useHeavyShadow && this.camcorderSpot.intensity > 0.15;
    this.heavyTorchSpot.castShadow = useHeavyShadow;
    this.camcorderSpot.castShadow = useCamShadow;
  }

  private segmentAabbHitFraction(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    colliders: AabbCollider[],
    pad = 0
  ): number | null {
    const dx = bx - ax;
    const dz = bz - az;
    let bestT: number | null = null;
    for (let i = 0; i < colliders.length; i += 1) {
      const c = colliders[i];
      if (!c.active || (!c.isWall && !c.isDoor)) continue;
      const minX = c.minX - pad;
      const maxX = c.maxX + pad;
      const minZ = c.minZ - pad;
      const maxZ = c.maxZ + pad;

      let tMin = 0;
      let tMax = 1;
      if (Math.abs(dx) < 1e-6) {
        if (ax < minX || ax > maxX) continue;
      } else {
        const invDx = 1 / dx;
        let t1 = (minX - ax) * invDx;
        let t2 = (maxX - ax) * invDx;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < 1e-6) {
        if (az < minZ || az > maxZ) continue;
      } else {
        const invDz = 1 / dz;
        let t1 = (minZ - az) * invDz;
        let t2 = (maxZ - az) * invDz;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin > 0.001 && tMin < 1 && (bestT === null || tMin < bestT)) {
        bestT = tMin;
      }
    }
    return bestT;
  }

  private setOffsetHandheldSpotPos(
    spot: THREE.SpotLight,
    basePos: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3
  ): void {
    const offX = right.x * 0.22 - up.x * 0.14 + forward.x * 0.1;
    const offY = right.y * 0.22 - up.y * 0.14 + forward.y * 0.1;
    const offZ = right.z * 0.22 - up.z * 0.14 + forward.z * 0.1;
    let t = 1;
    const colliders = this.currentZone?.colliders;
    if (colliders) {
      const hitT = this.segmentAabbHitFraction(
        basePos.x,
        basePos.z,
        basePos.x + offX,
        basePos.z + offZ,
        colliders,
        0.08
      );
      if (hitT !== null) {
        t = Math.max(0, hitT * 0.85);
      }
    }
    spot.position.set(basePos.x + offX * t, basePos.y + offY * t, basePos.z + offZ * t);
  }

  public updateSettings(next: GameSettings): void {
    this.settings = {
      ...next,
      difficulty: normalizeDifficulty(next.difficulty),
      rawVisuals: Boolean(next.rawVisuals),
      realisticShadows: Boolean(next.realisticShadows),
    };
    const shadowsOn = this.isRealisticShadowsActive();
    if (this.renderer.shadowMap.enabled !== shadowsOn) {
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.needsUpdate = true;
      if (!shadowsOn) {
        this.camcorderSpot.castShadow = false;
        this.heavyTorchSpot.castShadow = false;
        const releaseShadowMap = (light: THREE.SpotLight | undefined) => {
          if (light?.shadow?.map) {
            light.shadow.map.dispose();
            light.shadow.map = null;
          }
        };
        releaseShadowMap(this.camcorderSpot);
        releaseShadowMap(this.heavyTorchSpot);
        for (const slot of this.spotPool) {
          slot.light.castShadow = false;
          slot.assignedFl = null;
          releaseShadowMap(slot.light);
        }
        this.shadowedSpotLights.clear();
      }
    }
    this.audio.setMasterVolume(next.masterVolume);
    this.vhsPipeline.uniforms.uGrain.value = next.vhsGrain;
    this.updateRendererPixelRatio();
    this.syncEnvironmentLighting();
    this.needsPausedRender = true;
    if (this.isRawVisualsActive()) {
      this.cutBanner = null;
      this.manualCutTear = 0;
      this.sprintFovOffset = 0;
      this.rollBank = 0;
    }
    if (this.isPlaying) {
      this.saveCheckpoint();
    }
    this.emitHud();
  }

  private resetCombatState(): void {
    this.exitHideLocker(true);
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.wasUnderCrawlCover = false;
    this.hideSpotCompromised = false;
    this.lockerSlitsBlend = 0;
    this.hauntPhase = 'dormant';
    this.hauntWarningText = null;
    this.surgeonProximity = 0;
    this.playerHits = 0;
    this.bloodVignette = 0;
    this.damageInvulnTimer = 0;
    this.healRecoveryTimer = 0;
    this.playerSprinting = false;
  }

  public retryFromCheckpoint(): void {
    this.resetCombatState();
    this.isPaused = false;
    this.keys.clear();
    this.touchMoveF = 0;
    this.touchMoveR = 0;
    this.touchSprinting = false;
    this.elevatorRide = null;
    this.zoneTransition = null;

    const resumed = this.resumeSavedGame();
    if (!resumed) {
      this.audio.init();
      this.audio.resume();
      this.isPlaying = true;
      this.isPaused = false;
      this.prologueActive = false;
      this.prologueCaption = null;
      this.loadZone('first_floor', true);
      if (this.currentZone) {
        this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
      }
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
      this.requestPointerLock();
    }
    this.showWhisper('Signal restored at last safe checkpoint.', 3.6);
    this.emitHud();
  }

  public startNewGame(): void {
    this.audio.init();
    this.audio.resume();
    this.resetCombatState();
    this.isPlaying = true;
    this.isPaused = false;
    this.battery = 100;
    this.spareCells = 3;
    this.batteryReloading = false;
    this.flashlightOn = true;
    this.heavyTorchOn = false;
    this.nightVisionOn = false;
    this.zoomLevel = 1.0;
    this.targetZoom = 1.0;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.elapsedTapeSeconds = 0;

    this.collectedDiaryIds.clear();
    for (const id of STARTING_DIARY_IDS) {
      this.collectedDiaryIds.add(id);
    }
    this.unlockedDoors.clear();
    this.solvedPuzzles.clear();
    this.visitedChapters.clear();
    this.openedCupboards.clear();
    this.breakerState = [false, false, false];
    this.generatorOn = false;
    this.hasCrucifix = false;
    this.crucifixHeld = false;
    this.crucifixCooldown = 0;
    this.crucifixBanishedTimer = 0;
    this.crucifixEquipBlend = 0;
    this.crucifixCastPulse = 0;
    this.hauntCueTimer = 14;
    this.newbornCryTimer = 10;
    this.activeLightSwitches = new Set(['circuit_b1e_east', 'circuit_b1e_west', 'circuit_mortuary']);
    this.manuallyOffCircuits.clear();

    if (this.directorsPass) {
      this.grantDirectorsPassAccess();
    }

    this.loadZone('first_floor', true);
    this.firstFloorReturnPos.set(2.8, 1.65, 10.8);
    this.firstFloorReturnYaw = 0;
    this.zoneTransition = null;
    this.prologueActive = true;
    this.prologueTimer = 0;
    this.prologueCaption = '1984 // WRETCHWOOD STATE HOSPITAL — CASE TAPE SURVEY';
    this.chapterCard = null;
    this.onboardingStep = -1;

    this.saveCheckpoint();
    this.requestPointerLock();
    this.emitHud();
  }

  public resumeSavedGame(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return false;
      const save = JSON.parse(raw) as SaveData;
      this.audio.init();
      this.audio.resume();

      let validZone: ZoneId =
        save.zone === 'inpatient_wing' ||
        save.zone === 'forensic_wing' ||
        save.zone === 'ward_01' ||
        save.zone === 'ward_02' ||
        save.zone === 'prison' ||
        save.zone === 'autopsy' ||
        save.zone === 'mortuary' ||
        save.zone === 'basement' ||
        save.zone === 'basement_service' ||
        save.zone === 'second_floor' ||
        save.zone === 'mental_ward' ||
        save.zone === 'third_floor' ||
        save.zone === 'third_floor_quarters' ||
        save.zone === 'third_floor_solarium'
          ? save.zone
          : 'first_floor';

      let migratedLegacyForensic = false;
      let migratedSealedFreight = false;
      if (validZone === 'first_floor' && Array.isArray(save.playerPos) && save.playerPos.length === 3) {
        const [sx, , sz] = save.playerPos;
        const inBasementStairwell = sx >= 24.0 && sx <= 27.0 && sz <= -10.0 && sz >= -16.6;
        if (!inBasementStairwell && ((sz < -10.5 && sx >= 6.0) || (sx >= 4.4 && sx < 7.0 && sz < -50.0))) {
          validZone = 'forensic_wing';
          migratedLegacyForensic = true;
        } else if (sz < 9.6) {
          const inInpatientBounds = sx <= -6.0 && sz <= -7.5 && (sx <= -14.8 || sz <= -8.2);
          if (inInpatientBounds) {
            validZone = 'inpatient_wing';
          } else if (sx >= 16.8 && sx <= 20.0 && sz >= -5.6 && sz < -1.8) {
            migratedSealedFreight = true;
          }
        }
      }

      this.battery = THREE.MathUtils.clamp(save.battery ?? 100, 10, 100);
      this.spareCells = Math.max(0, save.spareCells ?? 2);
      this.elapsedTapeSeconds = Math.max(0, save.elapsedTapeSeconds ?? 0);
      this.flashlightOn = save.flashlightOn ?? true;
      this.heavyTorchOn = Boolean(save.heavyTorchOn);
      this.nightVisionOn = Boolean(save.nightVisionOn);
      this.collectedDiaryIds = new Set(save.collectedDiaryIds ?? []);
      for (const id of STARTING_DIARY_IDS) {
        this.collectedDiaryIds.add(id);
      }
      this.unlockedDoors = new Set(save.unlockedDoors ?? []);
      this.solvedPuzzles = new Set(save.solvedPuzzles ?? []);
      this.visitedChapters = new Set(
        (save.visitedChapters ?? []).filter(
          (z): z is ZoneId =>
            z === 'first_floor' ||
            z === 'inpatient_wing' ||
            z === 'forensic_wing' ||
            z === 'ward_01' ||
            z === 'ward_02' ||
            z === 'prison' ||
            z === 'autopsy' ||
            z === 'mortuary' ||
            z === 'basement' ||
            z === 'basement_service' ||
            z === 'second_floor' ||
            z === 'mental_ward' ||
            z === 'third_floor' ||
            z === 'third_floor_quarters' ||
            z === 'third_floor_solarium'
        )
      );
      this.breakerState = save.breakerState ?? [false, false, false];
      this.generatorOn = Boolean(save.generatorOn);
      this.hasCrucifix = Boolean(save.hasCrucifix);
      this.crucifixHeld = Boolean(save.crucifixHeld && save.hasCrucifix);
      this.crucifixCooldown = 0;
      this.crucifixBanishedTimer = 0;
      this.crucifixEquipBlend = this.crucifixHeld ? 1 : 0;
      this.crucifixCastPulse = 0;
      this.openedCupboards = new Set(save.openedCupboards ?? []);
      this.activeLightSwitches = new Set(save.activeLightSwitches ?? []);
      if (!save.activeLightSwitches || save.activeLightSwitches.length === 0) {
        this.activeLightSwitches.add('circuit_b1e_east');
        this.activeLightSwitches.add('circuit_b1e_west');
        this.activeLightSwitches.add('circuit_mortuary');
      } else {
        // Ensure legacy saves without standalone B1-East / Post-Mortem Annex circuits start illuminated
        if (validZone === 'basement_service') {
          this.activeLightSwitches.add('circuit_b1e_east');
          this.activeLightSwitches.add('circuit_b1e_west');
        }
        if (validZone === 'mortuary') {
          this.activeLightSwitches.add('circuit_mortuary');
        }
      }
      this.manuallyOffCircuits.clear();
      if (save.difficulty) {
        const syncedDifficulty = normalizeDifficulty(save.difficulty);
        if (syncedDifficulty !== this.settings.difficulty) {
          this.settings = { ...this.settings, difficulty: syncedDifficulty };
          this.callbacks.onSettingsSync?.(this.settings);
        }
      }
      if (save.directorsPass) {
        this.directorsPass = true;
      }
      if (this.directorsPass) {
        this.grantDirectorsPassAccess();
      }

      if (Array.isArray(save.returnPos) && save.returnPos.length === 3) {
        this.firstFloorReturnPos.set(save.returnPos[0], save.returnPos[1], save.returnPos[2]);
        this.firstFloorReturnYaw = save.returnYaw ?? 0;
      } else if (validZone === 'ward_01') {
        this.firstFloorReturnPos.set(-13.35, 1.65, 5.2);
        this.firstFloorReturnYaw = -Math.PI / 2;
      } else if (validZone === 'ward_02') {
        this.firstFloorReturnPos.set(13.35, 1.65, 3.2);
        this.firstFloorReturnYaw = Math.PI / 2;
      } else if (validZone === 'forensic_wing' || validZone === 'prison') {
        this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
        this.firstFloorReturnYaw = Math.PI;
      } else if (validZone === 'basement') {
        this.firstFloorReturnPos.set(24.0, -1.95, -15.3);
        this.firstFloorReturnYaw = Math.PI;
      } else if (validZone === 'basement_service' || validZone === 'mortuary') {
        this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
        this.firstFloorReturnYaw = Math.PI;
      } else if (
        validZone === 'second_floor' ||
        validZone === 'mental_ward' ||
        validZone === 'autopsy' ||
        validZone === 'third_floor' ||
        validZone === 'third_floor_quarters' ||
        validZone === 'third_floor_solarium'
      ) {
        this.firstFloorReturnPos.set(13.2, 1.65, 10.9);
        this.firstFloorReturnYaw = Math.PI / 2;
      } else {
        this.firstFloorReturnPos.set(2.8, 1.65, 10.8);
        this.firstFloorReturnYaw = 0;
      }

      this.resetCombatState();
      this.isPlaying = true;
      this.isPaused = false;
      this.prologueActive = false;
      this.prologueCaption = null;
      this.zoneTransition = null;
      this.batteryReloading = false;
      this.batteryReloadTimer = 0;
      this.keys.clear();
      this.touchMoveF = 0;
      this.touchMoveR = 0;
      this.touchSprinting = false;
      this.hoveredInteractable = null;
      this.zoomLevel = 1.0;
      this.targetZoom = 1.0;
      this.stamina = 100;
      this.sprintExhausted = false;
      this.cutBanner = null;
      this.cutBannerTimer = 0;
      this.chapterCard = null;
      this.chapterCardTimer = 0;
      this.onboardingStep = -1;

      this.loadZone(validZone, false);
      if (migratedLegacyForensic) {
        this.playerPos.set(0, 1.65, -2.0);
        this.yaw = 0;
        this.pitch = 0;
      } else if (migratedSealedFreight) {
        this.playerPos.set(18.4, 1.65, -0.7);
        this.yaw = Math.PI;
        this.pitch = 0;
      } else if (Array.isArray(save.playerPos) && save.playerPos.length === 3) {
        const [sx, sy, sz] = save.playerPos;
        const inDoctorsLounge = sx >= -4.2 && sx <= 5.8 && sz >= -17.5 && sz < -10.5;
        const inBasementStairwell = sx >= 24.0 && sx <= 27.0 && sz <= -10.0 && sz >= -16.6;
        const inNwVestibule = sx >= -18.2 && sx <= -14.8 && sz >= -7.5 && sz <= 0.4;
        if (
          validZone === 'first_floor' &&
          sz < 9.6 &&
          !inNwVestibule &&
          !inDoctorsLounge &&
          !inBasementStairwell &&
          (sx < -17.4 ||
            (sx < -14.8 && (sz > 0.4 || sz < -7.5)) ||
            (sx >= -14.8 && sx < -8.2 && sz < -7.5))
        ) {
          this.playerPos.set(-16.5, 1.65, -0.7);
          this.yaw = 0;
          this.pitch = 0;
        } else if (validZone === 'first_floor' && sx >= 18.5 && sx <= 29.5 && sz > 0.3 && sz <= 2.2) {
          this.playerPos.set(24.0, 1.65, -1.6);
          this.yaw = save.yaw ?? 0;
          this.pitch = 0;
        } else if (validZone === 'basement' && sz >= 7.5 && sx < 2.0) {
          this.playerPos.set(-8.0, 1.65, 5.5);
          this.yaw = 0;
          this.pitch = 0;
        } else {
          this.playerPos.set(sx, sy, sz);
          this.yaw = save.yaw ?? 0;
          this.pitch = save.pitch ?? 0;
        }
      }
      if (this.currentZone) {
        this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
      }
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
      this.showWhisper(`Resumed at ${ZONE_METADATA[validZone].title}.`);
      this.requestPointerLock();
      this.emitHud();
      return true;
    } catch {
      return false;
    }
  }

  public returnToTitle(): void {
    this.resetCombatState();
    this.isPlaying = false;
    this.isPaused = false;
    this.prologueActive = false;
    this.prologueCaption = null;
    this.zoneTransition = null;
    this.batteryReloading = false;
    this.batteryReloadTimer = 0;
    this.keys.clear();
    this.touchMoveF = 0;
    this.touchMoveR = 0;
    this.touchSprinting = false;
    this.hoveredInteractable = null;
    this.zoomLevel = 1.0;
    this.targetZoom = 1.0;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.activeWhisper = null;
    this.activeWhisperTimer = 0;
    this.cutBanner = null;
    this.cutBannerTimer = 0;
    this.chapterCard = null;
    this.chapterCardTimer = 0;
    this.onboardingStep = -1;
    this.hasCrucifix = false;
    this.crucifixHeld = false;
    this.crucifixCooldown = 0;
    this.crucifixBanishedTimer = 0;
    this.crucifixEquipBlend = 0;
    this.crucifixCastPulse = 0;
    if (this.crucifixViewRig) this.crucifixViewRig.visible = false;
    this.exitPointerLock();
    this.loadZone('first_floor', true);
    this.surgeonDirector.detachFromScene();
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.needsPausedRender = true;
    if (paused) {
      this.keys.clear();
      this.exitPointerLock();
    }
    this.emitHud();
  }

  public getCollectedDiaryIds(): string[] {
    return Array.from(this.collectedDiaryIds);
  }

  public getBreakerState(_puzzleId: string): [boolean, boolean, boolean] {
    return [...this.breakerState] as [boolean, boolean, boolean];
  }

  public updateBreaker(puzzleId: string, next: [boolean, boolean, boolean]): boolean {
    this.audio.playUiSound('breaker_flip');
    if (puzzleId === 'service_breaker') {
      this.breakerState = [...next] as [boolean, boolean, boolean];
      const solved = next[0] === true && next[1] === false && next[2] === true;
      if (solved && !this.solvedPuzzles.has('service_breaker')) {
        this.solvedPuzzles.add('service_breaker');
        if (this.generatorOn || this.directorsPass) {
          this.activeLightSwitches.add('circuit_forensic');
          this.activeLightSwitches.add('circuit_autopsy');
          this.activeLightSwitches.add('circuit_mortuary');
          this.manuallyOffCircuits.delete('circuit_forensic');
          this.manuallyOffCircuits.delete('circuit_autopsy');
          this.manuallyOffCircuits.delete('circuit_mortuary');
        }
        this.audio.playUiSound('unlock');
        if (this.currentZone) {
          const brk = this.currentZone.interactables.find((i) => i.id === 'breaker_service_cabinet');
          if (brk) {
            brk.subLabel = 'Main Relay: ENERGIZED';
          }
          if (this.generatorOn || this.directorsPass) {
            for (const sw of this.currentZone.lightSwitches) {
              if (sw.circuitId === 'circuit_forensic') {
                sw.isOn = true;
                sw.leverPivot.rotation.x = 0.55;
                sw.indicatorMat.color.setHex(0xf5ecd5);
                sw.interactable.subLabel = 'Turn Lights OFF';
              }
            }
            for (const fl of this.currentZone.flickerLights) {
              if (
                !fl.permanentlyDead &&
                (fl.circuitId === 'circuit_forensic' ||
                  fl.circuitId === 'circuit_autopsy' ||
                  fl.circuitId === 'circuit_mortuary')
              ) {
                fl.active = true;
                fl.cutoutTimer = 0;
                if (fl.flickerMode === 'fluorescent') {
                  fl.restrikeTimer = 0.25 + Math.random() * 0.55;
                }
              }
            }
          }
        }
        this.syncCurrentZoneState();
        this.showWhisper(
          'Main Relay energized! Restricted Forensic Wing Double Door (pair with Key), Autopsy Keypad & Forensic Spine powered.'
        );
        this.saveCheckpoint();
        this.emitHud();
      }
      return solved;
    }
    return false;
  }

  public solveKeypad(puzzleId: string): void {
    if (puzzleId === 'keypad_autopsy') {
      this.solvedPuzzles.add('keypad_autopsy');
      this.audio.playUiSound('unlock');
      this.syncCurrentZoneState();
      this.showWhisper('2F Surgery Suite Keypad verified (4812). Proceed to the OR-1 & Room Z doors.');
      this.saveCheckpoint();
      this.emitHud();
    }
  }

  private loadZone(zoneId: ZoneId, useDefaultSpawn: boolean): void {
    if (this.currentZone) {
      this.scene.remove(this.currentZone.root);
      this.currentZone.dispose();
      this.currentZone = null;
    }
    for (const slot of this.spotPool) {
      slot.assignedFl = null;
      slot.light.castShadow = false;
      slot.light.intensity = 0;
    }
    this.shadowedSpotLights.clear();

    this.zoneId = zoneId;
    const built = buildZoneWorld(
      zoneId,
      this.textures,
      {
        collectedDiaryIds: this.collectedDiaryIds,
        unlockedDoors: this.unlockedDoors,
        solvedPuzzles: this.solvedPuzzles,
        activeLightSwitches: this.activeLightSwitches,
        generatorOn: this.generatorOn || this.directorsPass,
        directorsPass: this.directorsPass,
        hasCrucifix: this.hasCrucifix,
        openedCupboards: this.openedCupboards,
      },
      this.isSoftwareGl
    );
    this.currentZone = built;
    this.scene.add(built.root);

    this.zoneBaseAmbient = built.ambientIntensity;
    this.ambientLight.intensity = built.ambientIntensity;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = built.fogDensity;
      this.scene.fog.color.setHex(zoneId === 'mortuary' ? 0x04070a : 0x010202);
    }

    this.exitHideLocker(true);
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.wasUnderCrawlCover = false;
    this.hideSpotCompromised = false;
    this.lockerSlitsBlend = 0;

    if (useDefaultSpawn) {
      this.playerPos.copy(built.spawnPos);
      this.yaw = built.spawnYaw;
      this.pitch = 0;
    }

    this.syncCurrentZoneState();
    if (this.isPlaying) {
      this.surgeonDirector.onZoneLoaded(built, this.scene, this.playerPos, this.settings.difficulty);
    } else {
      this.surgeonDirector.detachFromScene();
    }
    this.hauntPhase = this.surgeonDirector.getHauntPhase();
    this.hauntWarningText = this.surgeonDirector.getWarningText();
    this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
    this.hoveredInteractable = null;
    this.needsPausedRender = true;
  }

  private saveCheckpoint(): void {
    if (!this.isPlaying || this.playerHits >= this.maxPlayerHits) return;
    const data: SaveData = {
      zone: this.zoneId,
      playerPos: [this.playerPos.x, this.playerPos.y, this.playerPos.z],
      yaw: this.yaw,
      pitch: this.pitch,
      returnPos: [this.firstFloorReturnPos.x, this.firstFloorReturnPos.y, this.firstFloorReturnPos.z],
      returnYaw: this.firstFloorReturnYaw,
      battery: Math.round(this.battery),
      spareCells: this.spareCells,
      elapsedTapeSeconds: Math.floor(this.elapsedTapeSeconds),
      flashlightOn: this.flashlightOn,
      heavyTorchOn: this.heavyTorchOn,
      nightVisionOn: this.nightVisionOn,
      collectedDiaryIds: Array.from(this.collectedDiaryIds),
      unlockedDoors: Array.from(this.unlockedDoors),
      solvedPuzzles: Array.from(this.solvedPuzzles),
      visitedChapters: Array.from(this.visitedChapters),
      breakerState: [...this.breakerState] as [boolean, boolean, boolean],
      activeLightSwitches: Array.from(this.activeLightSwitches),
      generatorOn: this.generatorOn,
      directorsPass: this.directorsPass,
      difficulty: this.settings.difficulty,
      hasCrucifix: this.hasCrucifix,
      crucifixHeld: this.crucifixHeld,
      openedCupboards: Array.from(this.openedCupboards),
    };
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota issues
    }
  }

  private showWhisper(text: string, duration = 4.4): void {
    this.activeWhisper = text;
    this.activeWhisperTimer = duration;
    this.emitHud();
  }

  private interactWith(item: WorldInteractable): void {
    if (item.collected) return;

    if (item.kind === 'note' || item.kind === 'diary_item') {
      const entryId = item.targetId || item.id;
      this.collectedDiaryIds.add(entryId);
      item.collected = true;
      item.mesh.visible = false;
      item.hitBox.layers.disableAll();
      this.audio.playUiSound('page_turn');
      const entryObj = findDiaryEntry(entryId);
      this.showWhisper(
        entryObj ? `Logged in Notebook (${entryObj.code}): ${entryObj.title}` : `Bound to 3D Notebook: ${item.label}`
      );
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'diary',
        initialEntryId: entryId,
        initialCategory: entryObj?.category,
      });
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'generator') {
      if (this.generatorOn || this.directorsPass) {
        this.audio.playUiSound('click');
        this.showWhisper('Auxiliary Diesel Generator is already running (building power unstable).');
        return;
      }
      this.generatorOn = true;
      this.activeLightSwitches.add('circuit_generator');
      this.activeLightSwitches.add('circuit_lobby');
      this.manuallyOffCircuits.delete('circuit_generator');
      this.manuallyOffCircuits.delete('circuit_lobby');
      this.audio.playUiSound('alarm_klaxon');
      if (this.currentZone) {
        for (const sw of this.currentZone.lightSwitches) {
          if (sw.circuitId === 'circuit_lobby' || sw.circuitId === 'circuit_generator') {
            sw.isOn = true;
            sw.leverPivot.rotation.x = 0.55;
            sw.indicatorMat.color.setHex(0xf5ecd5);
            sw.interactable.subLabel = 'Turn Lights OFF';
          } else if (!sw.requiresBreakerId || this.solvedPuzzles.has(sw.requiresBreakerId)) {
            sw.indicatorMat.color.setHex(0x3b2220);
          }
        }
        for (const fl of this.currentZone.flickerLights) {
          if (
            !fl.permanentlyDead &&
            (fl.circuitId === 'circuit_generator' || fl.circuitId === 'circuit_lobby' || !fl.circuitId)
          ) {
            fl.active = true;
            fl.cutoutTimer = 0;
            if (fl.flickerMode === 'fluorescent') {
              fl.restrikeTimer = 0.25 + Math.random() * 0.55;
            }
          }
        }
      }
      this.syncCurrentZoneState();
      this.showWhisper(
        'Backup Generator cranked! Lobby & corridor power restored — circuits are erratic and burnt bulbs remain dead.'
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'light_switch') {
      const sw = this.currentZone?.lightSwitches.find((s) => s.id === item.id);
      if (!sw) return;
      if (sw.requiresGenerator && !this.generatorOn && !this.directorsPass) {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'Building power is out — start the Auxiliary Diesel Generator in the East Utility Alcove.'
        );
        return;
      }
      if (
        sw.requiresBreakerId &&
        !this.solvedPuzzles.has(sw.requiresBreakerId) &&
        !this.directorsPass
      ) {
        this.audio.playUiSound('locked');
        this.showWhisper('No power — install 30A Fuse & energize Service Spine Breaker Cabinet.');
        return;
      }
      sw.isOn = !sw.isOn;
      if (sw.isOn) {
        this.activeLightSwitches.add(sw.circuitId);
        this.manuallyOffCircuits.delete(sw.circuitId);
      } else {
        this.activeLightSwitches.delete(sw.circuitId);
        this.manuallyOffCircuits.add(sw.circuitId);
      }
      sw.leverPivot.rotation.x = sw.isOn ? 0.55 : -0.55;
      sw.indicatorMat.color.setHex(sw.isOn ? 0xf5ecd5 : 0x3b2220);
      sw.interactable.subLabel = sw.isOn ? 'Turn Lights OFF' : 'Turn Lights ON';
      if (this.currentZone) {
        for (const fl of this.currentZone.flickerLights) {
          if (fl.circuitId === sw.circuitId && !fl.permanentlyDead) {
            fl.active = sw.isOn;
            fl.cutoutTimer = 0;
            fl.sputterTimer = 0;
            if (sw.isOn && fl.flickerMode === 'fluorescent') {
              fl.restrikeTimer = 0.25 + Math.random() * 0.55;
            } else {
              fl.restrikeTimer = 0;
            }
          }
        }
      }
      this.audio.playUiSound('breaker_flip');
      this.showWhisper(`${sw.interactable.label}: ${sw.isOn ? 'ON' : 'OFF'}.`);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'swing_door') {
      const door = this.currentZone?.swingingDoors.find((d) => d.id === item.id);
      if (!door) return;
      this.handleSwingingDoor(door);
      return;
    }

    if (item.kind === 'cell_gate') {
      const doorId = item.targetId || item.id;
      const door = this.currentZone?.slidingDoors.find((d) => d.id === doorId);
      if (!door) return;
      door.isOpen = !door.isOpen;
      door.targetSlide = door.isOpen ? door.slideDist : 0;
      door.collider.active = !door.isOpen;
      door.interactable.subLabel = door.isOpen ? 'Slide Cell Gate Close' : 'Slide Cell Gate Open';
      this.audio.playUiSound(door.isOpen ? 'unlock' : 'click');
      this.showWhisper(`${door.interactable.label} ${door.isOpen ? 'slides open' : 'locks shut'}.`);
      this.emitHud();
      return;
    }

    if (item.kind === 'elevator_door') {
      const doorId = item.targetId || item.id;
      const door = this.currentZone?.slidingDoors.find((d) => d.id === doorId);
      if (!door) return;
      door.isOpen = !door.isOpen;
      door.targetSlide = door.isOpen ? door.slideDist : 0;
      door.collider.active = !door.isOpen;
      const isServiceGate = doorId.startsWith('sliding_service_elevator');
      door.interactable.subLabel = door.isOpen
        ? isServiceGate
          ? 'Close Freight Gates'
          : 'Close Elevator Doors'
        : isServiceGate
          ? 'Open Freight Gates'
          : 'Open Elevator Doors';
      this.audio.playUiSound(door.isOpen ? 'elevator_gate' : 'click');
      if (door.isOpen) {
        if (doorId === 'sliding_service_elevator_b1e') {
          this.showWhisper('Freight elevator gates rattle open into Sub-Level B1-East.');
        } else if (doorId === 'sliding_service_elevator_2f') {
          this.showWhisper('Freight elevator gates rattle open into Floor 2F Records Alcove.');
        } else if (doorId === 'sliding_service_elevator_3f') {
          this.showWhisper('Freight elevator gates rattle open into Floor 3F Penthouse Service Hall.');
        } else if (doorId === 'sliding_service_elevator_1f') {
          this.showWhisper('Staff Freight Elevator gates open — multi-floor hoist (B1-E · 1F · 2F · 3F) ready.');
        } else if (this.zoneId === 'third_floor') {
          this.showWhisper('Brass elevator doors glide open into the Floor 3F Crimson Rotunda.');
        } else if (this.zoneId === 'second_floor') {
          this.showWhisper('Elevator doors slide open into Floor 2X Lobby.');
        } else {
          this.showWhisper('Patient Elevator doors open — Floors 1F, 2F & 3F hoist ready.');
        }
      }
      this.emitHud();
      return;
    }

    if (item.kind === 'elevator_panel') {
      if (this.elevatorRide || this.zoneTransition) return;

      const isService =
        item.id.startsWith('service_elev_panel') ||
        this.zoneId === 'basement_service' ||
        this.zoneId === 'forensic_wing';

      this.audio.playUiSound('click');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'elevator',
        elevatorKind: isService ? 'freight' : 'patient',
        currentZone: this.zoneId,
      });
      return;
    }

    if (item.kind === 'keypad') {
      this.audio.playUiSound('click');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'keypad',
        puzzleId: 'keypad_autopsy',
        label: '2F Surgery OR-1 Keypad',
        expectedCode: '4812',
        hint: '4-digit code (doors remain unlocked for free exploration)',
      });
      return;
    }

    if (item.kind === 'breaker') {
      this.audio.playUiSound('click');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'breaker',
        puzzleId: 'service_breaker',
        title: 'Rear Doctor Foyer Breaker Cabinet',
        description:
          'Toggle the three main relay breakers (I UP · II DN · III UP) to energize the Diagnostic & Forensic lighting circuits.',
        solution: [true, false, true],
        energizedLabel: 'Main Relay: ENERGIZED',
        offlineLabel: 'Main Relay: STANDBY',
      });
      return;
    }

    if (item.kind === 'fuse_box') {
      if (item.id === 'basement_fuse_box') {
        if (this.solvedPuzzles.has('basement_fuse_box') || this.directorsPass) {
          this.audio.playUiSound('click');
          this.showWhisper('20A Boiler Circuit energized — Boiler Plant & Sub-Level Lab lit.');
          return;
        }
        this.solvedPuzzles.add('basement_fuse_box');
        this.activeLightSwitches.add('circuit_basement_boiler');
        this.manuallyOffCircuits.delete('circuit_basement_boiler');
        if (this.currentZone) {
          for (const fl of this.currentZone.flickerLights) {
            if (fl.circuitId === 'circuit_basement_boiler' && !fl.permanentlyDead) {
              fl.active = true;
              fl.cutoutTimer = 0;
              if (fl.flickerMode === 'fluorescent') {
                fl.restrikeTimer = 0.25 + Math.random() * 0.55;
              }
            }
          }
        }
        this.audio.playUiSound('unlock');
        this.syncCurrentZoneState();
        this.showWhisper('20A Boiler Circuit energized — Boiler Plant & Sub-Level Lab lights restored.');
        this.saveCheckpoint();
        this.emitHud();
      }
      return;
    }

    if (item.kind === 'lore_inspect') {
      if (item.id === 'inspect_boiler_wall') {
        this.audio.playSpatialCue('brick_scrape', { x: -15.5, y: 1.3, z: 0 }, 0.75);
        this.showWhisper('Uneven 1978 masonry sealing the western boiler recess.');
        return;
      }

      if (item.id === 'inspect_er_ambulance_door') {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'The exterior ER ambulance doors are chained and welded shut from inside — no exit out to the street.',
          4.8
        );
        return;
      }

      if (item.id === 'inspect_ash_pit') {
        this.audio.playSpatialCue('brick_scrape', { x: -54.2, y: 0.72, z: 4.78 }, 0.65);
        this.showWhisper('Bolted incinerator grate & soot-stained drainage pit.');
        return;
      }

      if (item.id === 'inspect_3f_roof_hatch') {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'The heavy steel rooftop bulkhead hatch is padlocked from the exterior per wind-load orders.',
          4.8
        );
        return;
      }

      if (item.id.startsWith('inspect_aquarium_')) {
        const powered = this.generatorOn || this.directorsPass;
        if (powered) {
          this.audio.playUiSound('click');
          this.showWhisper(
            'Aeration pumps and reef lamps are running — oxygen bubbles stream smoothly through the coral display.',
            4.8
          );
        } else {
          this.audio.playUiSound('locked');
          this.showWhisper(
            'Dark, stagnant saltwater tank with dormant airstones — restore the 1F backup generator to power its lights and oxygen pump.',
            5.0
          );
        }
        return;
      }
    }

    if (item.kind === 'crucifix_pickup') {
      item.collected = true;
      item.mesh.visible = false;
      item.hitBox.layers.disableAll();
      this.hasCrucifix = true;
      this.crucifixHeld = true;
      this.crucifixCooldown = 0;
      this.audio.playUiSound('crucifix_ward');
      this.showWhisper(
        'Taken Blessed Crucifix! Press [X] to toggle hold and Left-Click to cast away demons.',
        5.2
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'cupboard') {
      const cupboard = this.currentZone?.cupboards.find((c) => c.id === item.id);
      if (!cupboard) return;
      cupboard.isOpen = !cupboard.isOpen;
      cupboard.targetAngle = cupboard.isOpen ? 1.82 : 0;
      cupboard.interactable.subLabel = cupboard.isOpen ? 'Close Cupboard' : 'Open Cupboard';
      if (cupboard.isOpen) {
        this.openedCupboards.add(cupboard.id);
      } else {
        this.openedCupboards.delete(cupboard.id);
      }
      this.audio.playUiSound('click');
      this.showWhisper(
        cupboard.isOpen
          ? 'Opened Sacristy Oak Cupboard — brass chalice, prayer registers, and vestments stored inside.'
          : 'Closed Sacristy Oak Cupboard.',
        3.2
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'hide_locker') {
      if (this.activeHideLocker) {
        this.exitHideLocker();
        return;
      }
      const locker = this.currentZone?.hideLockers.find((l) => l.id === item.id);
      if (locker) {
        this.enterHideLocker(locker);
      }
      return;
    }

    if (item.kind === 'door') {
      this.handleExitPortal(item);
    }
  }

  private handleSwingingDoor(door: SwingingDoor): void {
    if (door.permanentlyLocked) {
      this.audio.playUiSound('locked');
      this.showWhisper(
        door.interactable.subLabel || 'Permanently sealed with padlocked iron bars — no key exists.'
      );
      return;
    }

    if (door.locked) {
      door.locked = false;
      this.unlockedDoors.add(door.id);
      door.interactable.label = door.interactable.label.replace(' [Locked]', '');
    }

    door.isOpen = !door.isOpen;
    const swingDir = door.swingDir ?? 1;
    door.targetAngle = door.isOpen ? 1.54 * swingDir : 0;
    door.collider.active = false;
    door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
    this.audio.playUiSound('click');
    this.saveCheckpoint();
    this.emitHud();
  }

  public selectElevatorDestination(elevatorKind: 'patient' | 'freight', targetZone: ZoneId): void {
    this.isPaused = false;
    if (targetZone === this.zoneId || this.elevatorRide || this.zoneTransition) {
      this.requestPointerLock();
      this.emitHud();
      return;
    }

    const patientStops: Partial<
      Record<
        ZoneId,
        {
          pos: [number, number, number];
          yaw: number;
          doorId: string;
          banner: string;
          whisper: string;
          label: string;
          triggerChapter: boolean;
        }
      >
    > = {
      first_floor: {
        pos: [15.6, 1.65, 10.9],
        yaw: Math.PI / 2,
        doorId: 'sliding_elevator_door',
        banner: 'GRAND LOBBY // STRETCHER ELEVATOR VESTIBULE',
        whisper: 'Returned to Floor 1F Grand Lobby Elevator.',
        label: 'Floor 1F Grand Lobby',
        triggerChapter: false,
      },
      second_floor: {
        pos: [7.4, 1.65, 8.3],
        yaw: Math.PI / 2,
        doorId: 'sliding_elevator_door_2f',
        banner: 'FLOOR 2X // MENTAL WARDS, PSYCHIATRY & ADMIN',
        whisper: 'Arrived at Floor 2X — Mental Wards, Psychiatry & Admin.',
        label: 'Floor 2F (Mental Wards & Admin)',
        triggerChapter: true,
      },
      third_floor: {
        pos: [7.4, 1.65, 8.3],
        yaw: Math.PI / 2,
        doorId: 'sliding_elevator_door_3f',
        banner: 'FLOOR 3F // EXECUTIVE PENTHOUSE, LIBRARY & MACHINE ROOM',
        whisper: 'Arrived at Floor 3F — Executive Penthouse, Quarters & Auditorium.',
        label: 'Floor 3F (Executive Penthouse)',
        triggerChapter: true,
      },
    };

    const freightStops: Partial<
      Record<
        ZoneId,
        {
          pos: [number, number, number];
          yaw: number;
          doorId: string;
          banner: string;
          whisper: string;
          label: string;
          triggerChapter: boolean;
        }
      >
    > = {
      basement_service: {
        pos: [13.0, 1.65, 11.9],
        yaw: 0,
        doorId: 'sliding_service_elevator_b1e',
        banner: 'SUB-LEVEL B1-EAST // SUPPLY, ARCHIVES & FREIGHT ANNEX',
        whisper: 'Arrived at Sub-Level B1-East — isolated from the Boiler Plant.',
        label: 'Sub-Level B1-East (Supply & Post-Mortem)',
        triggerChapter: true,
      },
      forensic_wing: {
        pos: [5.1, 1.65, -3.6],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_1f',
        banner: 'FORENSIC WING // AIRLOCK FREIGHT LIFT',
        whisper: 'Arrived at Floor 1F Forensic Wing Airlock.',
        label: 'Floor 1F (Forensic Airlock)',
        triggerChapter: false,
      },
      second_floor: {
        pos: [10.9, 1.65, -11.1],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_2f',
        banner: 'FLOOR 2X // RECORDS ARCHIVE FREIGHT LIFT',
        whisper: 'Arrived at Floor 2F Records & Freight Alcove.',
        label: 'Floor 2F (Records Archive)',
        triggerChapter: true,
      },
      third_floor: {
        pos: [10.9, 1.65, -11.1],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_3f',
        banner: 'FLOOR 3F // PENTHOUSE SERVICE & MACHINE ROOM',
        whisper: 'Arrived at Floor 3F Freight Service Hall & Machine Room.',
        label: 'Floor 3F (Penthouse Service)',
        triggerChapter: true,
      },
    };

    const table = elevatorKind === 'freight' ? freightStops : patientStops;
    const src = table[this.zoneId];
    const dest = table[targetZone];
    if (!dest) {
      this.requestPointerLock();
      this.emitHud();
      return;
    }

    if (src) {
      const srcDoor = this.currentZone?.slidingDoors.find((d) => d.id === src.doorId);
      if (srcDoor && srcDoor.isOpen) {
        srcDoor.isOpen = false;
        srcDoor.targetSlide = 0;
        srcDoor.collider.active = true;
        srcDoor.interactable.subLabel =
          elevatorKind === 'freight' ? 'Open Freight Gates' : 'Open Elevator Doors';
      }
      this.playerPos.set(src.pos[0], src.pos[1], src.pos[2]);
      this.camera.position.copy(this.playerPos);
    }

    if (this.zoneId === 'first_floor') {
      this.firstFloorReturnPos.set(13.2, 1.65, 10.9);
      this.firstFloorReturnYaw = Math.PI / 2;
    } else if (this.zoneId === 'forensic_wing') {
      this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
      this.firstFloorReturnYaw = Math.PI;
    }

    this.exitHideLocker(true);
    this.hoveredInteractable = null;
    this.audio.playUiSound('elevator_gate');
    this.elevatorRide = {
      timer: 0,
      duration: elevatorKind === 'freight' ? 2.35 : 2.25,
      humPlayed: false,
      switched: false,
      doorOpened: false,
      targetZone,
      destPos: dest.pos,
      destYaw: dest.yaw,
      destDoorId: dest.doorId,
      bannerText: dest.banner,
      arrivalWhisper: dest.whisper,
      triggerChapter: dest.triggerChapter,
      shakeY: 0,
      shakeRoll: 0,
    };
    this.showWhisper(`Moving to ${dest.label}...`);
    this.requestPointerLock();
    this.emitHud();
  }

  private beginZoneTransition(
    targetZone: ZoneId,
    targetPos?: THREE.Vector3,
    targetYaw?: number,
    cutBannerText?: string,
    whisperText?: string,
    triggerChapter = false
  ): void {
    if (this.zoneTransition) return;
    this.exitHideLocker(true);
    this.hoveredInteractable = null;
    this.manualCutTear = 0.24;
    this.zoneTransition = {
      phase: 'out',
      timer: 0,
      durationOut: 0.2,
      durationIn: 0.22,
      targetZone,
      targetPos,
      targetYaw,
      cutBannerText,
      whisperText,
      triggerChapter,
    };
  }

  private handleExitPortal(item: WorldInteractable): void {
    if (this.zoneTransition) return;

    if (item.id === 'door_entrance_exit') {
      this.audio.playUiSound('unlock');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'complete',
        entriesFound: this.collectedDiaryIds.size,
        timeSeconds: Math.floor(this.elapsedTapeSeconds),
        doorsUnlocked: this.unlockedDoors.size,
      });
      return;
    }

    const inpatientPortals: Record<
      string,
      { zone: ZoneId; pos: [number, number, number]; yaw: number; banner: string; whisper: string; chapter?: boolean }
    > = {
      door_inpatient_enter: {
        zone: 'inpatient_wing',
        pos: [-16.5, 1.65, -8.9],
        yaw: 0,
        banner: 'INPATIENT CARE WING // ROOMS 1–12, SUITES, REHAB & ISO-12',
        whisper: 'Entered the standalone NW Inpatient & Nursing Care Wing.',
        chapter: true,
      },
      door_inpatient_exit: {
        zone: 'first_floor',
        pos: [-16.5, 1.65, -6.1],
        yaw: Math.PI,
        banner: 'FLOOR 1F // NW INPATIENT VESTIBULE',
        whisper: 'Returned to First Floor (NW Access Vestibule).',
      },
    };
    const pairedPortal = inpatientPortals[item.id];
    if (pairedPortal) {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        pairedPortal.zone,
        new THREE.Vector3(pairedPortal.pos[0], pairedPortal.pos[1], pairedPortal.pos[2]),
        pairedPortal.yaw,
        pairedPortal.banner,
        pairedPortal.whisper,
        Boolean(pairedPortal.chapter)
      );
      return;
    }

    if (item.id === 'door_ward1_enter') {
      this.unlockedDoors.add('door_ward1_enter');
      this.audio.playUiSound('click');
      this.firstFloorReturnPos.set(-15.95, 1.65, 5.2);
      this.firstFloorReturnYaw = -Math.PI / 2;
      this.beginZoneTransition(
        'ward_01',
        undefined,
        undefined,
        'WARD 01 MALE // 8-BED BAY & BATH WING',
        'Entered Ward 01 Male.',
        true
      );
      return;
    }

    if (item.id === 'door_ward2_enter') {
      this.unlockedDoors.add('door_ward2_enter');
      this.audio.playUiSound('click');
      this.firstFloorReturnPos.set(15.35, 1.65, 3.2);
      this.firstFloorReturnYaw = Math.PI / 2;
      this.beginZoneTransition(
        'ward_02',
        undefined,
        undefined,
        'WARD 02 FEMALE // 8-BED BAY & BATH WING',
        'Entered Ward 02 Female.',
        true
      );
      return;
    }

    if (item.id === 'door_forensic_enter') {
      this.unlockedDoors.add('door_forensic_enter');
      this.unlockedDoors.add('swing_restricted_wing_door');
      this.audio.playUiSound('click');
      this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
      this.firstFloorReturnYaw = Math.PI;
      this.beginZoneTransition(
        'forensic_wing',
        new THREE.Vector3(0, 1.65, -2.0),
        0,
        'FORENSIC WING // STANDALONE PAVILION',
        'Entered the Standalone Diagnostic & Forensic Wing.',
        true
      );
      return;
    }

    if (item.id === 'door_forensic_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(8.7, 1.65, -9.1),
        Math.PI,
        'FLOOR 1F // REAR DOCTOR FOYER',
        'Returned to Floor 1F Rear Doctor Foyer.'
      );
      return;
    }

    if (item.id === 'door_prison_enter') {
      this.unlockedDoors.add('door_prison_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'prison',
        undefined,
        undefined,
        'PRISONER BLOCK // CELLS 1-8, GUARDS & SANATORY',
        'Entered Prisoner Detention Block.',
        true
      );
      return;
    }

    if (item.id === 'door_autopsy_enter') {
      this.unlockedDoors.add('door_autopsy_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'autopsy',
        undefined,
        undefined,
        '2F SURGERY SUITE // OR-1 & ROOM Z',
        'Entered 2F Surgery Suite (OR-1 & Room Z).',
        true
      );
      return;
    }

    if (item.id === 'door_b1e_sealed_enter') {
      this.unlockedDoors.add('door_b1e_sealed_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'mortuary',
        undefined,
        undefined,
        'POST-MORTEM ANNEX // BEYOND 1974 BULKHEAD',
        'Stepped through the 1974 sealed bulkhead into the foggy Post-Mortem Corridor.',
        true
      );
      return;
    }

    if (item.id === 'door_ward1_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(-15.95, 1.65, 5.2),
        -Math.PI / 2,
        'FLOOR 1F // WEST CORRIDOR',
        'Returned to Floor 1F West Corridor.'
      );
      return;
    }

    if (item.id === 'door_ward2_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(15.35, 1.65, 3.2),
        Math.PI / 2,
        'FLOOR 1F // EAST CORRIDOR',
        'Returned to Floor 1F East Corridor.'
      );
      return;
    }

    if (item.id === 'door_prison_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'forensic_wing',
        new THREE.Vector3(-3.6, 1.65, -43.25),
        -Math.PI / 2,
        'FORENSIC WING // DETENTION VESTIBULE',
        'Returned to Forensic Wing Detention Security Vestibule.'
      );
      return;
    }

    if (item.id === 'door_basement_enter') {
      this.unlockedDoors.add('door_basement_enter');
      this.audio.playUiSound('click');
      this.firstFloorReturnPos.set(25.5, -1.95, -15.3);
      this.firstFloorReturnYaw = Math.PI;
      this.beginZoneTransition(
        'basement',
        undefined,
        undefined,
        'HOSPITAL BASEMENT // BOILER, TUNNELS & LAUNDRY',
        'Descended stairwell into the Hospital Sub-Level Basement.',
        true
      );
      return;
    }

    if (item.id === 'door_basement_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(25.5, -1.95, -15.3),
        Math.PI,
        'FLOOR 1F // POWER & UTILITY PLANT',
        'Ascended stairwell to Power & Utility Plant.'
      );
      return;
    }

    if (item.id === 'door_mental_ward_enter') {
      this.unlockedDoors.add('door_mental_ward_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'mental_ward',
        undefined,
        undefined,
        'MENTAL WARD // DAYROOM, ECT & SECLUSION 2B',
        'Entered the Standalone Mental Ward (2A & 2B).',
        true
      );
      return;
    }

    if (item.id === 'door_mental_ward_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'second_floor',
        new THREE.Vector3(-8.8, 1.65, 3.0),
        -Math.PI / 2,
        'FLOOR 2X // CENTRAL ADMIN & PSYCHIATRY',
        'Returned to Floor 2X Central Admin.'
      );
      return;
    }

    if (item.id === 'door_autopsy_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'second_floor',
        new THREE.Vector3(-9.6, 1.65, 8.8),
        -Math.PI / 2,
        'FLOOR 2X // SURGICAL VESTIBULE',
        'Returned to Floor 2X Surgical Vestibule.'
      );
      return;
    }

    if (item.id === 'door_mortuary_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'basement_service',
        new THREE.Vector3(-21.2, 1.65, 0),
        -Math.PI / 2,
        'SUB-LEVEL B1-EAST // 1974 SEALED BULKHEAD',
        'Returned to Sub-Level B1-East Service Gallery.'
      );
      return;
    }

    if (item.id === 'door_3f_quarters_enter') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor_quarters',
        new THREE.Vector3(-1.5, 1.65, 0),
        Math.PI / 2,
        'FLOOR 3F WEST // RESIDENT QUARTERS & CANTEEN',
        'Entered the 3F Resident Staff Quarters, Bunk Rooms 301–304 & Mess Hall.',
        true
      );
      return;
    }

    if (item.id === 'door_quarters_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor',
        new THREE.Vector3(-15.5, 1.65, 2.5),
        -Math.PI / 2,
        'FLOOR 3F // EXECUTIVE PENTHOUSE & HALLS',
        'Returned to the Floor 3F Crimson Spine.'
      );
      return;
    }

    if (item.id === 'door_3f_solarium_enter') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor_solarium',
        new THREE.Vector3(1.5, 1.65, 0),
        -Math.PI / 2,
        'FLOOR 3F EAST // AUDITORIUM, OT & OSTEOLOGY',
        'Entered the 3F Grand Medical Auditorium, Occupational Therapy & Osteology Hall.',
        true
      );
      return;
    }

    if (item.id === 'door_solarium_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor',
        new THREE.Vector3(17.5, 1.65, 2.5),
        Math.PI / 2,
        'FLOOR 3F // EXECUTIVE PENTHOUSE & HALLS',
        'Returned to the Floor 3F Crimson Spine.'
      );
    }
  }

  private resolveAreaLabel(x: number, z: number): string {
    if (this.zoneId === 'forensic_wing') {
      if (x >= 3.2 && z >= -5.2 && z <= -2.0) return 'Staff Freight Elevator Cab (1F ↔ B1-E)';
      if (z >= -6.0) return 'Forensic Airlock & Security Vestibule';
      if (x > 1.8 && x <= 8.0 && z >= -18.0 && z <= -10.5) return 'Coroner’s Office & Records';
      if (x > 8.0 && z >= -18.0 && z <= -10.5) return 'Evidence & Specimen Vault';
      if (x > 1.8 && z >= -26.5 && z <= -20.5) return 'Blood Bank & Stat Lab';
      if (x > 1.8 && z >= -38.5 && z <= -28.5) {
        if (x > 8.6 && z <= -33.5) return 'Film Developing Darkroom';
        if (x > 8.6) return 'Clinical & Hematology Lab';
        return 'Radiology / X-Ray Suite';
      }
      if (x > 1.8 && z >= -55.5 && z <= -39.5) {
        if (x > 13.6) return z <= -47.5 ? 'ICU Isolation Bay 7' : 'ICU Isolation Bay 8';
        return 'Expanded 8-Bed ICU';
      }
      if (x < -1.8 && z >= -47.0 && z <= -39.5) return 'Detention Security Vestibule';
      return 'Restricted Forensic & Diagnostic Spine';
    }
    if (this.zoneId === 'ward_01') {
      return x < -11.0 ? 'Ward 1 Bathrooms' : 'Ward 01 Male';
    }
    if (this.zoneId === 'ward_02') {
      return x > 11.0 ? 'Ward 2 Bathrooms' : 'Ward 02 Female';
    }
    if (this.zoneId === 'prison') {
      if (x < -14.0) return 'Cell Guards Control Booth';
      if (x >= 4.6 && z >= 3.2) return 'Prisoner Sanatory Room';
      if (z <= -3.2) {
        if (x < -9.5) return 'Solitary Cell 5';
        if (x < -5.0) return 'Cell 6';
        if (x < -0.5) return 'Cell 7';
        return 'Cell 8';
      }
      if (z >= 3.2) {
        if (x < -9.5) return 'Cell 4';
        if (x < -5.0) return 'Cell 3';
        if (x < -0.5) return 'Cell 2';
        return 'Cell 1';
      }
      if (x >= 4.0) return 'East Entry Hall';
      return 'Grand Cell Hall';
    }
    if (this.zoneId === 'autopsy') {
      return x > 5.0 ? 'Room Z Observation Gallery' : '2F Surgery — Operating Room 1 (OR-1)';
    }
    if (this.zoneId === 'mortuary') {
      if (x <= -52.0 && z >= 9.0) return 'Cold Storage Freezer (-18°C)';
      if (x <= -52.0 && x >= -58.5 && z >= 5.2) return 'Mortuary Ash Pit & Crawlspace';
      if (x <= -52.0) return 'Mortuary 01';
      if (x >= -45.0 && x <= -23.0 && z <= -1.7) return 'Storage Bay 02 (Unlit)';
      if (x >= -38.0 && x <= -22.0 && z >= 1.7) return 'Sub-Level Autopsy & Prepare Room';
      if (x >= -16.0 && x <= -6.0 && z <= -1.7) return 'Body Intake & Bio-Decontam Bay';
      return 'Sub-Level Post-Mortem Corridor';
    }
    if (this.zoneId === 'basement') {
      if (x >= 15.6 && z >= -1.35 && z <= 1.35) return 'Stairwell to Floor 1F';
      if (x >= 13.5 && z >= -3.2 && z <= 3.2) return 'Basement Stairwell Landing';
      if (x >= -2.0 && z >= -3.2 && z <= 3.2) return 'Main Pipe Spine';
      if (x < -11.5 && z >= -2.5 && z <= 2.5) return 'Bricked-Up Boiler Wall (1978)';
      if (x < -9.5 && z <= -8.0) return 'Clinical Incinerator Alcove';
      if (x < -2.0) return 'Central Boiler & Chiller Plant';
      if (x >= 2.0 && z > 3.2) return 'Central Laundry & Linen Chute';
      if (x >= 10.0 && z < -8.0) return 'Dr. Thorne’s Hidden Basement Lab';
      if (x >= 10.0 && z < -3.2) return 'Basement Maintenance Shop';
      return 'Sub-Level Pipe & Sump Tunnels';
    }
    if (this.zoneId === 'basement_service') {
      if (x >= 11.4 && x <= 14.6 && z >= 10.0) return 'Staff Service / Freight Elevator Cab';
      if (x >= 14.6 && z >= 10.0) return 'Chemical & Cold Solvent Storage';
      if (x >= 8.0 && z >= 2.6) return 'Freight Lift Vestibule & Receiving Bay';
      if (x >= 0.0 && x < 8.0 && z >= 2.6) return 'Orderly Break & Locker Alcove';
      if (x >= -9.0 && x < 0.0 && z >= 2.6) return 'Electrical Switchgear & Pump Annex';
      if (x >= -18.0 && x < -9.0 && z >= 2.6) return 'Flooded Sump & Drainage Passage';
      if (x >= 10.0 && z <= -2.6) return 'Freight Ramp & Street Roll-Up Dock';
      if (x >= 0.0 && x < 10.0 && z <= -2.6) return 'Bulk Medical & Sterile Supply Depot';
      if (x >= -10.0 && x < 0.0 && z <= -2.6) return 'Sealed Patient Records & Microfilm Vault';
      if (x < -10.0 && z <= -2.6) return 'Decommissioned Equipment & Gurney Yard';
      if (x < -18.0) return '1974 Sealed Wall Portal (to Post-Mortem Annex)';
      return 'Central Sub-Level Service Gallery';
    }
    if (this.zoneId === 'second_floor') {
      if (x < -6.2 && z >= 5.0) return '2F Surgical Suite Vestibule (OR-1)';
      if (x >= 6.2 && x <= 8.6 && z >= 7.2 && z <= 9.4) return '2F Patient Elevator Cab';
      if (x >= 9.0 && x <= 12.8 && z >= -13.0 && z <= -9.2) return '2F Staff Freight Elevator Cab';
      if (x >= -6.2 && x <= 6.2 && z >= 5.0) return '2F Elevator Lobby & Reception';
      if (x >= -7.5 && x <= 1.6 && z <= -9.5) return 'Nursing Administration Office (Suite 203)';
      if (x >= -7.5 && x <= 1.6 && z < -2.0) return 'Stenography & Typist Pool';
      if (x > 1.6 && x <= 9.0 && z < -2.0) return 'Records & Billing Archive';
      if (x >= 18.5 && z >= 5.5) return 'Newborn Nursery (Cribs 1–4)';
      if (x >= 9.0 && z >= 5.5) return 'OB / Labor & Delivery Suite';
      if (x >= 23.0 && z < -1.5) return 'EEG Examination & Restraint Bay';
      if (x >= 23.0) return 'EEG Observation Control Room';
      if (x > 9.0 && z < -0.5) {
        if (x < 13.6) return 'Suite 204 · Sleep / Neuro-Monitoring';
        if (x < 18.2) return 'Psychiatry · Dr. Kessler’s Office';
        return 'Psychiatry · Dr. Mercer’s Office';
      }
      if (x > 9.0) return 'East Psychiatry Suite Corridor';
      if (x >= -16.5 && x <= -11.5 && z < -5.5) return '2F Chapel Office (Room 208-A)';
      if (x < -11.5 && z >= -5.5 && z <= 4.5) return '2F Hospital Chapel (Room 208)';
      if (x >= -11.5 && x < -7.5 && z < 1.0) return '2F Chapel Vestibule';
      if (x < -7.5 && z >= 1.0 && z <= 5.0) return 'Mental Ward Security Airlock';
      return '2F Central Administrative Spine';
    }
    if (this.zoneId === 'third_floor') {
      if (x >= 6.2 && x <= 8.6 && z >= 7.2 && z <= 9.4) return '3F Patient Elevator Cab';
      if (x >= 9.0 && x <= 12.8 && z >= -13.0 && z <= -9.2) return '3F Staff Freight Elevator Cab';
      if (x >= -4.0 && x <= 6.2 && z >= 5.0) return '3F Executive Rotunda & Reception';
      if (x >= -14.0 && x < -4.0 && z >= 5.0) return 'Locked Storage (Room 305)';
      if (x >= 8.6 && z >= 5.0) return 'Medical Reference Library (Room 304)';
      if (x < -14.0) return '3F West Wing Portal Vestibule';
      if (x > 16.0) return '3F East Wing Portal Vestibule';
      if (x >= -14.0 && x < -6.0 && z < 0.0 && z >= -9.5) return 'Morbidity & Ethics Boardroom (Room 302)';
      if (x >= -6.0 && x <= 5.0 && z < 0.0 && z >= -9.5) return 'Executive Penthouse Reception (301)';
      if (x >= -6.0 && x <= 5.0 && z < -9.5 && z >= -15.5) return 'Supt. Dr. Thorne’s Private Office';
      if (x >= 1.0 && x <= 5.0 && z < -15.5) return 'Superintendent’s Private Kitchenette';
      if (x >= -6.0 && x < 1.0 && z < -15.5) return 'Superintendent’s Residence Parlor';
      if (x >= -14.0 && x < -6.0 && z < -14.5) return 'Superintendent’s Master Bedroom';
      if (x >= -14.0 && x < -6.0 && z >= -14.5 && z <= -9.5) return 'Superintendent’s En-Suite Bath';
      if (x > 5.0 && x <= 9.0 && z < 0.0) return '3F Freight Service Hall';
      if (x > 9.0 && z < 0.0) return 'Elevator Machine Room & HVAC Penthouse';
      return '3F Grand Crimson Spine';
    }
    if (this.zoneId === 'third_floor_quarters') {
      if (x <= -30.4 && z <= -3.0) return 'Dietary Kitchenette';
      if (x <= -30.4) return 'Staff Canteen & Mess Hall';
      if (x <= -23.4 && z >= -9.0 && z <= -2.2) return 'Shared Staff Bath & Shower';
      if (x <= -23.4 && z >= 2.2 && z <= 10.5) return 'Physicians’ Lounge';
      if (x <= -23.4 && z > -2.2 && z < 2.2) return '3F West Resident Corridor';
      if (x >= -23.4 && x <= -19.0) {
        if (z < -2.2) return 'North Resident Wing · 2-Bed Corridor';
        if (z > 2.2) return 'South Resident Wing · 4-Bed & Doctors';
        return '3F Resident Quarters Cross-Intersection';
      }
      if (x < -23.4 && z <= -9.0) {
        if (z >= -15.5) return 'Staff Room 312 (2-Bed Quarters)';
        return 'Staff Room 314 (2-Bed Quarters)';
      }
      if (x > -19.0 && z <= -9.0) {
        if (z >= -15.5) return 'Staff Room 311 (2-Bed Quarters)';
        return 'Staff Room 313 (2-Bed Quarters)';
      }
      if (x < -23.4 && z >= 10.5) {
        if (z <= 17.5) return 'Staff Dormitory 315 (4-Bed)';
        if (z <= 24.5) return 'Dr. Kessler’s Attending Suite (317)';
        return 'Dr. Vance’s Chief Resident Suite (319)';
      }
      if (x > -19.0 && z >= 10.5) {
        if (z <= 17.5) return 'Staff Dormitory 316 (4-Bed)';
        if (z <= 24.5) return 'Dr. Mercer’s Attending Suite (318)';
        return 'Surgical Fellows Dormitory 320 (4-Bed)';
      }
      if (z <= -2.2) {
        if (x >= -5.0) return 'Nursing Supervisor’s Office (Room 300)';
        if (x >= -12.0) return 'Resident On-Call Bunk 301';
        return 'Resident On-Call Bunk 302';
      }
      if (z >= 2.2) {
        if (x >= -5.0) return 'Clean Linen & Housekeeping';
        if (x >= -12.0) return 'Resident On-Call Bunk 303';
        return 'Resident On-Call Bunk 304';
      }
      return '3F Resident Quarters Corridor';
    }
    if (this.zoneId === 'third_floor_solarium') {
      if (x >= 38.0) return 'Rooftop Penthouse Stair Landing';
      if (x >= 35.8) return 'Auditorium Backstage Corridor';
      if (x >= 32.4 && Math.abs(z) <= 7.4) return 'Auditorium Lecture Stage & Screen';
      if (x >= 29.6 && Math.abs(z) < 9.4) return 'Auditorium Orchestra Pit';
      if (x >= 21.2 && Math.abs(z) < 9.4) return 'Grand Medical Amphitheater Seating';
      if (x >= 21.2) return 'Auditorium Side Promenade Gallery';
      if (x >= 18.0) return 'Grand Auditorium Foyer & Marine Tank';
      if (z <= -2.2) return 'Occupational Therapy Studio (Room 308)';
      if (z >= 2.2) return 'Comparative Anatomy & Osteology Hall';
      return '3F East Auditorium Corridor';
    }
    if (this.zoneId === 'mental_ward') {
      if (x < -10.5) return 'Mental Ward Security Airlock';
      if (x <= -1.5 && z < -9.5) return 'ECT & Restraint Treatment Suite';
      if (x <= -1.5 && z < -2.0) return 'Nurses’ Observation Station';
      if (x > -1.5 && x < 2.5 && z < -2.0) return 'Ward 2B Cross-Corridor';
      if (x >= 21.5 && z < -2.0) return 'Hydrotherapy & Wet-Pack Bay';
      if (x >= 17.5 && x < 21.5 && z <= -12.0) return 'Restraint & Sterile Linen Room';
      if (x >= 17.5 && x < 21.5 && z < -2.0) return 'Ward 2B East Connector';
      if (x >= 2.5 && x < 17.5 && z <= -12.0) {
        if (x < 7.5) return 'Seclusion Cell 2B-1';
        if (x < 12.5) return 'Seclusion Cell 2B-2';
        return 'Seclusion Cell 2B-3';
      }
      if (x >= 2.5 && x < 17.5 && z >= -8.0 && z < -2.0) {
        if (x < 7.5) return 'Seclusion Cell 2B-4';
        if (x < 12.5) return 'Seclusion Cell 2B-5';
        return 'Seclusion Cell 2B-6';
      }
      if (x >= 2.5 && x < 17.5 && z < -2.0) return 'Ward 2B Seclusion Gallery';
      if (x >= 6.5 && z >= -2.0) return 'Ward 2A Acute Inpatient Bay';
      return 'Patient Dayroom Lounge';
    }

    if (this.zoneId === 'first_floor' && z >= 9.6) {
      if (x >= 11.0 && z >= 16.6) {
        return x < 17.0 ? 'ER Triage & Waiting Bay' : 'ER Trauma & Resuscitation Bays 1–3';
      }
      if (x >= 8.6 && x < 11.0 && z > 18.4) return 'Main Lobby · Emergency Entry Alcove';
      if (x >= -17.4 && x < -14.2 && z >= 13.0 && z <= 16.8) return 'Men’s Public Restroom';
      if (x >= -14.2 && x < -11.0 && z >= 13.0 && z <= 16.8) return 'Women’s Public Restroom';
      if (x < -11.0) return 'West Lobby & Restroom Alcove';
      if (x >= 11.0 && x <= 14.0 && z >= 13.6 && z <= 16.6) return 'Security & Information Office';
      if (x > 14.0 && x <= 16.8 && z >= 13.6 && z <= 16.6) return 'Staff Lockers Room (B-12)';
      if (x >= 14.4 && x <= 16.8 && z >= 9.6 && z <= 12.2) return 'Patient Elevator Cab';
      if (x > 11.0) return 'East Stretcher Elevator Vestibule';
      return 'Main Hospital Waiting Hall · Lobby';
    }

    if (this.zoneId === 'inpatient_wing') {
      if (x >= -18.2 && x <= -14.8 && z >= -12.0 && z <= -7.5) return 'NW Inpatient Access Corridor';
      if (x >= -14.8 && x < -11.9 && z >= -12.0 && z <= -8.2) return 'Clean Linen & Sterile Supply';
      if (x >= -11.9 && x <= -9.0 && z >= -12.0 && z <= -8.2) return 'Soiled Utility & Med Prep';
      if (x >= -31.6 && x <= -23.6 && z >= -12.0 && z <= -5.8) return 'Family Visiting Lounge';
      if (x >= -39.6 && x < -31.6 && z >= -15.5 && z <= -8.5) return 'Physical Therapy & Rehabilitation';
      if (x >= -22.4 && x <= -18.4 && z >= -18.0 && z <= -14.0) return 'Central Inpatient Nursing Station';
      if (x >= -9.0 && x <= -6.0 && z >= -15.5 && z <= -12.0) return 'Patient Wing Shared Bath & Shower';
      if (x >= -31.6 && x < -9.0 && z >= -15.5 && z <= -12.0) return 'Inpatient Nursing Concourse';
      if (x >= -13.8 && x <= -10.6 && z >= -42.5 && z < -15.5) return 'General Patient Corridor (Rooms 1–12)';
      if (x >= -18.4 && x < -13.8 && z >= -42.5 && z < -15.5) {
        if (z > -20.0) return 'Patient Room 1';
        if (z > -24.5) return 'Patient Room 2';
        if (z > -29.0) return 'Patient Room 3';
        if (z > -33.5) return 'Patient Room 4';
        if (z > -38.0) return 'Patient Room 9';
        return 'Patient Room 10';
      }
      if (x > -10.6 && x <= -6.0 && z >= -42.5 && z < -15.5) {
        if (z > -20.0) return 'Patient Room 5';
        if (z > -24.5) return 'Patient Room 6';
        if (z > -29.0) return 'Patient Room 7';
        if (z > -33.5) return 'Patient Room 8';
        if (z > -38.0) return 'Patient Room 11';
        return 'Patient Room 12';
      }
      if (x >= -33.0 && x <= -26.8 && z >= -37.5 && z < -34.5) return 'Isolation Scrub Anteroom';
      if (x >= -35.0 && x <= -24.8 && z >= -41.5 && z < -37.5) return 'Isolation Suite ISO-12';
      if (x >= -31.6 && x <= -28.2 && z >= -34.5 && z < -15.5) return 'Private Nursing Suites Corridor';
      if (x >= -37.4 && x < -31.6 && z >= -34.5 && z < -15.5) {
        if (z >= -22.3) return 'Private Nursing Suite 1';
        if (z >= -25.0) return 'Suite 1 En-Suite Bath';
        if (z >= -31.8) return 'Private Nursing Suite 2';
        return 'Suite 2 En-Suite Bath';
      }
      if (x > -28.2 && x <= -22.4 && z >= -34.5 && z < -15.5) {
        if (z >= -22.3) return 'Private Nursing Suite 3';
        if (z >= -25.0) return 'Suite 3 En-Suite Bath';
        if (z >= -31.8) return 'Private Nursing Suite 4';
        return 'Suite 4 En-Suite Bath';
      }
      return 'Inpatient Nursing Concourse';
    }

    if (x >= 24.3 && x <= 26.7 && z < -10.1 && z >= -16.4) {
      return 'Basement Stairwell (Utility Plant)';
    }

    if (x >= 20.0 && x <= 31.0 && z >= -10.1 && z <= 0.4) {
      return 'Power & Utility Plant';
    }

    if (z >= 0.4 && z < 9.6) {
      if (x >= -4.6 && x < -0.6 && z >= 4.6) return 'Triage Nurse Intake (Glass Window)';
      if (x >= -0.6 && x <= 4.6 && z >= 4.6) return 'Admissions Counter (Glass Window)';
      if (x >= -14.8 && x <= -6.2 && z <= 5.4) return 'OPD Exam Suite (Intake & Bays A/B)';
      if (x >= 6.2 && x <= 11.4 && z <= 4.8) return 'Nurses’ Station Records';
      if (x > 11.4 && x <= 14.6 && z <= 4.8) return 'Outpatient Pharmacy & Dispensary';
      if (x < -14.8) return 'West Outpatient Corridor';
      if (x > 14.6) return 'East Outpatient Corridor';
      return 'Outpatient Concourse';
    }

    if (x >= 16.8 && z >= -1.8 && z <= 0.4) {
      return 'East Service Corridor';
    }

    if (x >= -18.2 && x < -14.8 && z >= -7.5 && z < -1.8) {
      return 'NW Inpatient Wing Vestibule';
    }

    if (x >= -14.8 && x < -10.8 && z >= -7.5 && z < -1.8) {
      return 'Medicine Storage Room 01';
    }

    if (x >= -10.8 && x < -8.2 && z >= -7.5 && z < -1.8) {
      return 'Outpatient Blood & X-Ray Lab';
    }

    if (x >= -8.2 && x <= 7.0 && z >= -7.5 && z < -1.8) {
      if (x < -4.4) return 'Doctor Room 1 (Diagnostics)';
      if (x < -0.6) return 'Doctor Room 2 (Radiology)';
      if (x < 3.2) return 'Doctor Room 3 (Neurology)';
      return 'Doctor Room 4 (Cardiology)';
    }

    if (x >= 10.4 && x <= 15.6 && z >= -7.5 && z < -1.8) {
      return 'Outpatient Cast & Vitals Clinic';
    }

    if (x >= 7.0 && x <= 10.4 && z >= -10.5 && z < -1.8) {
      return 'East Clinical Access Passage';
    }

    if (x >= -8.2 && x <= 10.4 && z >= -10.5 && z < -7.5) {
      return 'Rear Doctor Foyer · Forensic Portal';
    }

    if (x >= -4.2 && x <= 5.8 && z >= -17.5 && z < -10.5) {
      return 'Doctors’ Lounge & Staff Suite';
    }

    if (x >= -18.2 && x <= 16.8 && z >= -1.8 && z < 0.4) {
      return 'North Cross-Corridor';
    }

    return 'Outpatient Corridor';
  }

  private computeFloorYAt(x: number, z: number): number {
    if (this.zoneId === 'first_floor' && x >= 24.3 && x <= 26.7 && z <= -10.1 && z >= -16.4) {
      const t = THREE.MathUtils.clamp((-10.1 - z) / 4.8, 0, 1);
      return -3.6 * t;
    }
    if (this.zoneId === 'basement' && x >= 15.6 && x <= 24.5 && z >= -1.35 && z <= 1.35) {
      const t = THREE.MathUtils.clamp((x - 15.6) / 6.4, 0, 1);
      return 3.6 * t;
    }
    if (this.zoneId === 'third_floor_solarium' && x >= 21.2 && x <= 35.8 && z > -9.4 && z < 9.4) {
      if (x < 23.3) return -0.18;
      if (x < 25.4) return -0.36;
      if (x < 27.5) return -0.54;
      if (x < 32.0) return -0.72;
      if (x < 32.4 && z >= -2.2 && z <= 2.2) return -0.45;
      if (z >= -7.4 && z <= 7.4) return -0.18;
      return -0.72;
    }
    return 0;
  }

  private computeTargetEyeY(): number {
    const eyeHeight = THREE.MathUtils.lerp(1.65, 0.45, this.crouchBlend);
    return this.computeFloorYAt(this.playerPos.x, this.playerPos.z) + eyeHeight;
  }

  private static readonly DOOR_PLAYER_RADIUS = 0.28;

  private isPositionBlocked(
    x: number,
    z: number,
    colliders: AabbCollider[],
    ignoreCrawlable = false
  ): boolean {
    const r = 0.34;
    for (const c of colliders) {
      if (!c.active) continue;
      if (ignoreCrawlable && c.crawlableUnder) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private isStandingBlocked(): boolean {
    const zone = this.currentZone;
    if (!zone) return false;
    return this.isPositionBlocked(this.playerPos.x, this.playerPos.z, zone.colliders, false);
  }

  private isUnderCrawlCover(): boolean {
    return this.isCrouching && this.isStandingBlocked();
  }

  private closestPointOnSegment2D(
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): { cx: number; cz: number; dist: number } {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq)) : 0;
    const cx = ax + abx * t;
    const cz = az + abz * t;
    return { cx, cz, dist: Math.hypot(px - cx, pz - cz) };
  }

  private isDoorVerticallyRelevant(door: SwingingDoor): boolean {
    const feetY = this.playerPos.y - 1.65;
    return feetY >= door.baseY - 0.5 && feetY <= door.baseY + door.height;
  }

  private getDoorLeafHit(
    x: number,
    z: number,
    door: SwingingDoor
  ): { cx: number; cz: number; dist: number; minDist: number; theta: number; isSecond: boolean } | null {
    if (!this.isDoorVerticallyRelevant(door)) return null;
    const inset = 0.04;
    const len = Math.max(inset + 0.05, door.leafWidth - 0.01);
    const minDist = GameEngine.DOOR_PLAYER_RADIUS + door.leafHalfThickness;

    let best: { cx: number; cz: number; dist: number; minDist: number; theta: number; isSecond: boolean } | null = null;

    const testLeaf = (px: number, pz: number, theta: number, isSecond: boolean): void => {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const ax = px + cosT * inset;
      const az = pz - sinT * inset;
      const bx = px + cosT * len;
      const bz = pz - sinT * len;
      const hit = this.closestPointOnSegment2D(x, z, ax, az, bx, bz);
      if (hit.dist < minDist && (!best || hit.dist < best.dist)) {
        best = { cx: hit.cx, cz: hit.cz, dist: hit.dist, minDist, theta, isSecond };
      }
    };

    testLeaf(door.pivot.position.x, door.pivot.position.z, door.baseRotY + door.currentAngle, false);
    if (door.secondPivot && door.secondBaseRotY !== undefined) {
      testLeaf(
        door.secondPivot.position.x,
        door.secondPivot.position.z,
        door.secondBaseRotY - door.currentAngle,
        true
      );
    }

    return best;
  }

  private getMinDoorLeafDistance(x: number, z: number, door: SwingingDoor): number {
    const inset = 0.04;
    const len = Math.max(inset + 0.05, door.leafWidth - 0.01);
    const calc = (px: number, pz: number, theta: number): number => {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      return this.closestPointOnSegment2D(
        x,
        z,
        px + cosT * inset,
        pz - sinT * inset,
        px + cosT * len,
        pz - sinT * len
      ).dist;
    };
    let dMin = calc(door.pivot.position.x, door.pivot.position.z, door.baseRotY + door.currentAngle);
    if (door.secondPivot && door.secondBaseRotY !== undefined) {
      dMin = Math.min(
        dMin,
        calc(door.secondPivot.position.x, door.secondPivot.position.z, door.secondBaseRotY - door.currentAngle)
      );
    }
    return dMin;
  }

  private findBlockingSwingingDoor(
    x: number,
    z: number,
    doors: SwingingDoor[],
    ignoreDoorId?: string,
    fromX?: number,
    fromZ?: number
  ): { door: SwingingDoor; cx: number; cz: number; dist: number; minDist: number; theta: number; isSecond: boolean } | null {
    let worst: {
      door: SwingingDoor;
      cx: number;
      cz: number;
      dist: number;
      minDist: number;
      theta: number;
      isSecond: boolean;
    } | null = null;
    for (const door of doors) {
      if (ignoreDoorId && door.id === ignoreDoorId) continue;
      const hit = this.getDoorLeafHit(x, z, door);
      if (!hit) continue;
      // If the player started slightly overlapping this leaf, permit movement that strictly separates from it
      if (fromX !== undefined && fromZ !== undefined) {
        const curDist = this.getMinDoorLeafDistance(fromX, fromZ, door);
        if (curDist < hit.minDist - 0.001 && hit.dist > curDist + 0.0002) {
          continue;
        }
      }
      if (!worst || hit.dist < worst.dist) {
        worst = { door, ...hit };
      }
    }
    return worst;
  }

  private isWorldPositionBlocked(
    x: number,
    z: number,
    colliders: AabbCollider[],
    doors: SwingingDoor[],
    ignoreDoorId?: string,
    fromX?: number,
    fromZ?: number,
    ignoreCrawlable = false
  ): boolean {
    if (this.isPositionBlocked(x, z, colliders, ignoreCrawlable)) return true;
    return this.findBlockingSwingingDoor(x, z, doors, ignoreDoorId, fromX, fromZ) !== null;
  }

  private resolveSwingingDoorPush(
    door: SwingingDoor,
    prevAngle: number,
    nextAngle: number,
    colliders: AabbCollider[],
    allDoors: SwingingDoor[]
  ): boolean {
    let px = this.playerPos.x;
    let pz = this.playerPos.z;
    let moved = false;

    for (let iter = 0; iter < 2; iter++) {
      const hit = this.getDoorLeafHit(px, pz, door);
      if (!hit) break;

      const vx = px - hit.cx;
      const vz = pz - hit.cz;
      let nx: number;
      let nz: number;
      if (hit.dist > 1e-4) {
        nx = vx / hit.dist;
        nz = vz / hit.dist;
      } else {
        const dTheta = (hit.isSecond ? -1 : 1) * (nextAngle - prevAngle);
        const dir = dTheta >= 0 ? 1 : -1;
        nx = -Math.sin(hit.theta) * dir;
        nz = -Math.cos(hit.theta) * dir;
      }

      const pushDist = hit.minDist - hit.dist + 0.008;
      const candidates: Array<[number, number]> = [
        [px + nx * pushDist, pz + nz * pushDist],
      ];
      if (Math.abs(nx) > 0.15) {
        candidates.push([px + Math.sign(nx) * Math.min(0.32, pushDist / Math.abs(nx)), pz]);
      }
      if (Math.abs(nz) > 0.15) {
        candidates.push([px, pz + Math.sign(nz) * Math.min(0.32, pushDist / Math.abs(nz))]);
      }

      let resolved = false;
      for (const [tx, tz] of candidates) {
        if (Math.hypot(tx - px, tz - pz) > 0.36) continue;
        if (this.isWorldPositionBlocked(tx, tz, colliders, allDoors, door.id)) continue;
        const postDist = this.getMinDoorLeafDistance(tx, tz, door);
        if (postDist >= hit.minDist - 0.003 || postDist > hit.dist + 0.004) {
          px = tx;
          pz = tz;
          moved = true;
          resolved = true;
          break;
        }
      }

      if (!resolved) {
        return false;
      }
    }

    // Final safety check against both leaves after push
    if (this.getDoorLeafHit(px, pz, door)) {
      return false;
    }

    if (moved) {
      this.playerPos.x = px;
      this.playerPos.z = pz;
    }
    return true;
  }

  private resolveFloorSurface(x: number, z: number): FloorSurface {
    const zone = this.currentZone;
    if (!zone) return 'tile';
    for (const sz of zone.surfaceZones) {
      if (x >= sz.minX && x <= sz.maxX && z >= sz.minZ && z <= sz.maxZ) {
        return sz.surface;
      }
    }
    return zone.defaultSurface;
  }

  private isPlayerInLitRoom(): boolean {
    const zone = this.currentZone;
    if (!zone) return false;
    for (const fl of zone.flickerLights) {
      if (fl.permanentlyDead || fl.currentIntensity <= 0.45) continue;
      if (fl.roomBounds) {
        for (const b of fl.roomBounds) {
          if (
            this.playerPos.x >= b.minX &&
            this.playerPos.x <= b.maxX &&
            this.playerPos.z >= b.minZ &&
            this.playerPos.z <= b.maxZ
          ) {
            return true;
          }
        }
      } else if (fl.position.distanceTo(this.playerPos) < 9.5) {
        return true;
      }
    }
    return false;
  }

  private updatePlayer(dt: number): void {
    const zone = this.currentZone;
    if (!zone) return;

    if (this.lockerAnim) {
      const anim = this.lockerAnim;
      anim.elapsed += dt;
      const p = Math.min(1, anim.elapsed / anim.duration);
      const ease = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };

      this.playerSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }

      if (anim.phase === 'entering') {
        if (p < 0.42) {
          const tA = ease(p / 0.42);
          this.playerPos.x = THREE.MathUtils.lerp(anim.startX, anim.threshX, tA);
          this.playerPos.z = THREE.MathUtils.lerp(anim.startZ, anim.threshZ, tA);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, tA * 0.7);
          this.yaw = this.lerpAngleShortest(anim.startYaw, anim.endYaw, tA);
          this.pitch = THREE.MathUtils.lerp(anim.startPitch, 0, tA);
        } else {
          const tB = ease((p - 0.42) / 0.58);
          this.playerPos.x = THREE.MathUtils.lerp(anim.threshX, anim.endX, tB);
          this.playerPos.z = THREE.MathUtils.lerp(anim.threshZ, anim.endZ, tB);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, 0.7 + tB * 0.3);
          this.yaw = anim.endYaw;
          this.pitch = 0;
          if (p >= 0.54 && !anim.doorCloseTriggered) {
            anim.doorCloseTriggered = true;
            anim.locker.targetAngle = 0;
          }
        }
      } else {
        // Exiting: swing door open first, then glide cleanly out into the room before door shuts
        if (p < 0.24) {
          const tWait = ease(p / 0.24) * 0.14;
          this.playerPos.x = THREE.MathUtils.lerp(anim.startX, anim.endX, tWait);
          this.playerPos.z = THREE.MathUtils.lerp(anim.startZ, anim.endZ, tWait);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, tWait);
          this.yaw = this.lerpAngleShortest(anim.startYaw, anim.endYaw, tWait);
          this.pitch = THREE.MathUtils.lerp(anim.startPitch, 0, tWait);
        } else {
          const tOut = ease(0.14 + 0.86 * ((p - 0.24) / 0.76));
          this.playerPos.x = THREE.MathUtils.lerp(anim.startX, anim.endX, tOut);
          this.playerPos.z = THREE.MathUtils.lerp(anim.startZ, anim.endZ, tOut);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, tOut);
          this.yaw = this.lerpAngleShortest(anim.startYaw, anim.endYaw, tOut);
          this.pitch = THREE.MathUtils.lerp(anim.startPitch, 0, tOut);
          if (p >= 0.78 && !anim.doorCloseTriggered) {
            anim.doorCloseTriggered = true;
            anim.locker.targetAngle = 0;
          }
        }
      }

      if (p >= 1) {
        this.playerPos.set(anim.endX, anim.endY, anim.endZ);
        this.yaw = anim.endYaw;
        this.pitch = 0;
        if (!anim.doorCloseTriggered) {
          anim.locker.targetAngle = 0;
        }
        this.lockerAnim = null;
      }

      this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, 0, 8, dt);
      this.rollBank = THREE.MathUtils.damp(this.rollBank, 0, 10, dt);
      return;
    }

    this.crouchBlend = THREE.MathUtils.damp(
      this.crouchBlend,
      this.isCrouching && !this.activeHideLocker ? 1 : 0,
      12,
      dt
    );

    if (this.activeHideLocker) {
      this.playerSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }
      const lockerEye =
        this.computeFloorYAt(this.activeHideLocker.insidePos.x, this.activeHideLocker.insidePos.z) + 1.65;
      this.playerPos.x = this.activeHideLocker.insidePos.x;
      this.playerPos.z = this.activeHideLocker.insidePos.z;
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, lockerEye, 12, dt);
      this.clampLookInLocker();
      this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, 0, 8, dt);
      this.rollBank = THREE.MathUtils.damp(this.rollBank, 0, 10, dt);
      return;
    }

    let moveF = this.touchMoveF;
    let moveR = this.touchMoveR;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;

    const len = Math.hypot(moveF, moveR);
    if (len > 1) {
      moveF /= len;
      moveR /= len;
    }

    const wantSprint =
      !this.isCrouching &&
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprinting) &&
      len > 0.1 &&
      !this.sprintExhausted;
    this.playerSprinting = wantSprint;

    if (wantSprint && !this.directorsPass) {
      this.stamina = Math.max(0, this.stamina - dt * 22);
      if (this.stamina <= 0.5) {
        this.sprintExhausted = true;
      }
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }
    }

    const speed = wantSprint ? 5.6 : this.isCrouching ? 1.85 : 3.55;
    _forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const dx = (_forwardVec.x * moveF + _rightVec.x * moveR) * speed * dt;
    const dz = (_forwardVec.z * moveF + _rightVec.z * moveR) * speed * dt;
    const ignoreCrawl = this.isCrouching;

    let movedDist = 0;
    const startX = this.playerPos.x;
    const startZ = this.playerPos.z;
    const stepMag = Math.hypot(dx, dz);
    if (stepMag > 0.0001) {
      const targetX = startX + dx;
      const targetZ = startZ + dz;
      const staticFullBlocked = this.isPositionBlocked(targetX, targetZ, zone.colliders, ignoreCrawl);
      const doorHit = !staticFullBlocked
        ? this.findBlockingSwingingDoor(targetX, targetZ, zone.swingingDoors, undefined, startX, startZ)
        : null;

      if (!staticFullBlocked && !doorHit) {
        this.playerPos.x = targetX;
        this.playerPos.z = targetZ;
        movedDist = stepMag;
      } else {
        let slidAlongLeaf = false;
        if (doorHit && doorHit.dist > 1e-4) {
          const nx = (targetX - doorHit.cx) / doorHit.dist;
          const nz = (targetZ - doorHit.cz) / doorHit.dist;
          const tx = -nz;
          const tz = nx;
          const proj = dx * tx + dz * tz;
          if (Math.abs(proj) > 0.0001) {
            const sx = startX + tx * proj;
            const sz = startZ + tz * proj;
            if (
              !this.isWorldPositionBlocked(
                sx,
                sz,
                zone.colliders,
                zone.swingingDoors,
                undefined,
                startX,
                startZ,
                ignoreCrawl
              )
            ) {
              this.playerPos.x = sx;
              this.playerPos.z = sz;
              movedDist = Math.abs(proj);
              slidAlongLeaf = true;
            }
          }
        }

        if (!slidAlongLeaf) {
          if (Math.abs(dx) > 0.0001) {
            const nx = this.playerPos.x + dx;
            if (
              !this.isWorldPositionBlocked(
                nx,
                this.playerPos.z,
                zone.colliders,
                zone.swingingDoors,
                undefined,
                this.playerPos.x,
                this.playerPos.z,
                ignoreCrawl
              )
            ) {
              movedDist += Math.abs(dx);
              this.playerPos.x = nx;
            }
          }
          if (Math.abs(dz) > 0.0001) {
            const nz = this.playerPos.z + dz;
            if (
              !this.isWorldPositionBlocked(
                this.playerPos.x,
                nz,
                zone.colliders,
                zone.swingingDoors,
                undefined,
                this.playerPos.x,
                this.playerPos.z,
                ignoreCrawl
              )
            ) {
              movedDist += Math.abs(dz);
              this.playerPos.z = nz;
            }
          }
        }
      }
    }

    const underCoverNow = this.isUnderCrawlCover();
    if (underCoverNow && !this.wasUnderCrawlCover) {
      this.hideSpotCompromised = this.surgeonDirector.isPlayerCurrentlySpotted();
      if (this.hideSpotCompromised) {
        this.showWhisper('The Surgeon saw you duck under cover!', 3.0);
      }
    } else if (!underCoverNow && this.wasUnderCrawlCover) {
      this.hideSpotCompromised = false;
    }
    this.wasUnderCrawlCover = underCoverNow;

    const targetEyeY = this.computeTargetEyeY();
    if (movedDist > 0.0005) {
      this.bobPhase += dt * (wantSprint ? 13.5 : this.isCrouching ? 6.2 : 8.5);
      this.stepDistAccum += movedDist;
      const stepStride = wantSprint ? 1.75 : this.isCrouching ? 1.05 : 1.35;
      if (this.stepDistAccum >= stepStride) {
        this.stepDistAccum = 0;
        const surface = this.resolveFloorSurface(this.playerPos.x, this.playerPos.z);
        this.audio.playFootstep(
          surface,
          { x: this.playerPos.x, y: this.playerPos.y - 1.65, z: this.playerPos.z },
          wantSprint ? 0.36 : this.isCrouching ? 0.08 : 0.22
        );
      }
    }
    const bobOffset =
      movedDist > 0.0005 ? Math.sin(this.bobPhase) * (wantSprint ? 0.048 : this.isCrouching ? 0.016 : 0.028) : 0;
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetEyeY + bobOffset, 12, dt);

    const targetFovOff = wantSprint && !this.isRawVisualsActive() ? 5.5 : 0;
    this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, targetFovOff, 8, dt);

    let yawDiff = this.yaw - this.prevYawForBank;
    if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.prevYawForBank = this.yaw;
    const targetBank = this.isRawVisualsActive()
      ? 0
      : THREE.MathUtils.clamp(yawDiff * 1.4, -0.04, 0.04);
    this.rollBank = THREE.MathUtils.damp(this.rollBank, targetBank, 10, dt);
  }

  private updateBatteryAndOptics(dt: number): void {
    this.battery = 100;
    this.batteryReloading = false;

    this.zoomLevel = THREE.MathUtils.damp(this.zoomLevel, this.targetZoom, 10, dt);
    const aspect = this.camera.aspect || 1;
    const portraitPad = aspect < 0.85 ? 8 : 0;
    const baseFov = (68 + portraitPad) / this.zoomLevel + this.sprintFovOffset;
    if (Math.abs(this.camera.fov - baseFov) > 0.05) {
      this.camera.fov = baseFov;
      this.camera.updateProjectionMatrix();
    }

    const shakeY = this.elevatorRide ? this.elevatorRide.shakeY : 0;
    const shakeRoll = this.elevatorRide ? this.elevatorRide.shakeRoll : 0;
    this.camera.position.set(this.playerPos.x, this.playerPos.y + shakeY, this.playerPos.z);
    this.camera.rotation.set(this.pitch, this.yaw, this.rollBank + shakeRoll);

    this.camera.getWorldDirection(_forwardVec);
    _camRight.crossVectors(_forwardVec, _upVec).normalize();
    _camUp.crossVectors(_camRight, _forwardVec).normalize();
    this.setOffsetHandheldSpotPos(this.camcorderSpot, this.playerPos, _forwardVec, _camRight, _camUp);
    this.camcorderSpillSpot.position.copy(this.playerPos);
    this.heavyTorchSpot.position.copy(this.camcorderSpot.position);
    this.heavyTorchSpill.position.copy(this.playerPos);
    this.nightVisionSpot.position.copy(this.playerPos);
    this.camcorderTarget.position.copy(this.playerPos).addScaledVector(_forwardVec, 8.0);
    this.camcorderFillLight.position.copy(this.playerPos).addScaledVector(_forwardVec, 0.4);
    this.nightVisionFill.position.copy(this.playerPos).addScaledVector(_forwardVec, 0.35);

    const lowFactor = this.battery < 10 && !this.directorsPass ? 0.55 + Math.random() * 0.45 : 1.0;
    const shadowsOn = this.isRealisticShadowsActive();
    // When shadows are enabled, attenuate unshadowed spill/fill lights so cast silhouettes stay grounded
    this.camcorderSpot.intensity = this.flashlightOn ? (shadowsOn ? 9.4 : 7.8) * lowFactor : 0;
    this.camcorderSpillSpot.intensity = this.flashlightOn ? (shadowsOn ? 0.62 : 2.4) * lowFactor : 0;
    this.camcorderFillLight.intensity = this.flashlightOn
      ? (shadowsOn ? 0.24 : 0.68) * lowFactor
      : this.heavyTorchOn
        ? (shadowsOn ? 0.14 : 0.38) * lowFactor
        : 0;

    this.heavyTorchSpot.intensity = this.heavyTorchOn ? (shadowsOn ? 16.8 : 14.5) * lowFactor : 0;
    this.heavyTorchSpill.intensity = this.heavyTorchOn ? (shadowsOn ? 0.92 : 4.2) * lowFactor : 0;

    // Invisible IR emitter powers realistic NightShot exploration without exposing player stealth
    this.nightVisionSpot.intensity = this.nightVisionOn ? 4.4 : 0;
    this.nightVisionFill.intensity = this.nightVisionOn ? 0.95 : 0;
  }

  private updateWorldAnimations(dt: number): void {
    const zone = this.currentZone;
    if (!zone) return;

    for (const d of zone.swingingDoors) {
      const prevAngle = d.currentAngle;
      const nextAngle = THREE.MathUtils.damp(prevAngle, d.targetAngle, 10, dt);
      const angleDelta = Math.abs(nextAngle - prevAngle);
      d.currentAngle = nextAngle;

      if (angleDelta > 0.0004 && !this.elevatorRide && !this.zoneTransition) {
        const ok = this.resolveSwingingDoorPush(d, prevAngle, nextAngle, zone.colliders, zone.swingingDoors);
        if (!ok) {
          d.currentAngle = prevAngle;
        }
      }

      d.pivot.rotation.y = d.baseRotY + d.currentAngle;
      if (d.secondPivot && d.secondBaseRotY !== undefined) {
        d.secondPivot.rotation.y = d.secondBaseRotY - d.currentAngle;
      }

      if (!d.isDouble && Math.abs(d.currentAngle - prevAngle) > 0.0001) {
        const rotY = d.baseRotY + d.currentAngle;
        d.interactable.hitBox.position.set(
          d.pivot.position.x + Math.cos(rotY) * (d.leafWidth * 0.5),
          d.worldPos.y,
          d.pivot.position.z - Math.sin(rotY) * (d.leafWidth * 0.5)
        );
        d.interactable.hitBox.rotation.y = rotY;
      }
    }

    for (const sd of zone.slidingDoors) {
      sd.currentSlide = THREE.MathUtils.damp(sd.currentSlide, sd.targetSlide, 8, dt);
      if (sd.axis === 'z') {
        sd.leftLeaf.position.z = sd.leftClosedCoord - sd.currentSlide;
        if (sd.rightLeaf && sd.rightClosedCoord !== undefined) {
          sd.rightLeaf.position.z = sd.rightClosedCoord + sd.currentSlide;
        }
      } else {
        sd.leftLeaf.position.x = sd.leftClosedCoord - sd.currentSlide;
        if (sd.rightLeaf && sd.rightClosedCoord !== undefined) {
          sd.rightLeaf.position.x = sd.rightClosedCoord + sd.currentSlide;
        }
      }
    }

    for (const locker of zone.hideLockers) {
      locker.currentAngle = THREE.MathUtils.damp(locker.currentAngle, locker.targetAngle, 9, dt);
      locker.doorPivot.rotation.y = -locker.currentAngle;
      const animatingThisLocker = this.lockerAnim?.locker.id === locker.id;
      locker.doorMesh.visible = !(
        locker.occupied &&
        !animatingThisLocker &&
        Math.abs(locker.currentAngle) < 0.35
      );
    }

    for (const cup of zone.cupboards) {
      cup.currentAngle = THREE.MathUtils.damp(cup.currentAngle, cup.targetAngle, 10, dt);
      cup.leftDoorPivot.rotation.y = -cup.currentAngle;
      cup.rightDoorPivot.rotation.y = cup.currentAngle;
    }
    const showSlits = Boolean(
      this.activeHideLocker &&
        (!this.lockerAnim ||
          (this.lockerAnim.phase === 'entering' &&
            this.lockerAnim.doorCloseTriggered &&
            Math.abs(this.activeHideLocker.currentAngle) < 0.55))
    );
    this.lockerSlitsBlend = THREE.MathUtils.damp(
      this.lockerSlitsBlend,
      showSlits ? 1 : 0,
      10,
      dt
    );

    const raw = this.isRawVisualsActive();
    const powerOnline = this.generatorOn || this.directorsPass;
    let nearbyLit = false;

    for (const fl of zone.flickerLights) {
      const canRunFull = !fl.permanentlyDead && fl.active && (!fl.requiresGenerator || powerOnline);
      const isSwitchedOff = Boolean(fl.circuitId && this.manuallyOffCircuits.has(fl.circuitId));
      const canEmergencyGlow =
        !fl.permanentlyDead &&
        !canRunFull &&
        !isSwitchedOff &&
        (fl.emergencyIntensity ?? 0) > 0;

      if ((fl.buzzCooldown ?? 0) > 0) {
        fl.buzzCooldown = Math.max(0, (fl.buzzCooldown ?? 0) - dt);
      }

      if (!canRunFull && !canEmergencyGlow) {
        fl.currentIntensity = 0;
        if (fl.bulbMat) {
          fl.bulbMat.color.copy(_offBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = 0;
          fl.floorPoolMesh.visible = false;
        }
        continue;
      }

      if (canEmergencyGlow) {
        const w = Math.sin(this.elapsed * (fl.speed * 0.65) + fl.phase);
        const emergMult = 0.9 + w * 0.08;
        fl.currentIntensity = (fl.emergencyIntensity ?? 0.6) * emergMult;
        if (fl.bulbMat) {
          _litBulbColor.setHex(fl.litColorHex ?? 0xf6ebd2).multiplyScalar(0.32 * emergMult);
          fl.bulbMat.color.copy(_litBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = (fl.floorPoolBaseOpacity ?? 0.16) * 0.28 * emergMult;
          fl.floorPoolMesh.visible = fl.floorPoolMat.opacity > 0.005;
        }
        if (fl.currentIntensity > 0.45 && fl.position.distanceTo(this.playerPos) < 11.5) {
          nearbyLit = true;
        }
        continue;
      }

      if ((fl.cutoutTimer ?? 0) > 0) {
        fl.cutoutTimer = Math.max(0, (fl.cutoutTimer ?? 0) - dt);
        fl.currentIntensity = 0;
        if (fl.bulbMat) {
          fl.bulbMat.color.copy(_offBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = 0;
          fl.floorPoolMesh.visible = false;
        }
        if (fl.cutoutTimer === 0 && fl.flickerMode === 'fluorescent') {
          fl.restrikeTimer = 0.3 + Math.random() * 0.45;
        }
        continue;
      }

      if (fl.unstableFlicker && this.isPlaying && !raw) {
        fl.nextCutoutCooldown = (fl.nextCutoutCooldown ?? 16) - dt;
        if (fl.nextCutoutCooldown <= 0) {
          fl.cutoutTimer = 3.2 + Math.random() * 8.3;
          fl.nextCutoutCooldown = 14 + Math.random() * 28;
          if (fl.position.distanceTo(this.playerPos) < 14) {
            this.audio.playSpatialCue('static_pop', fl.position, 0.55);
          }
          fl.currentIntensity = 0;
          if (fl.bulbMat) {
            fl.bulbMat.color.copy(_offBulbColor);
          }
          if (fl.floorPoolMesh && fl.floorPoolMat) {
            fl.floorPoolMat.opacity = 0;
            fl.floorPoolMesh.visible = false;
          }
          continue;
        }

        fl.nextSputterCooldown = (fl.nextSputterCooldown ?? 8) - dt;
        if (fl.nextSputterCooldown <= 0) {
          fl.sputterTimer = 0.28 + Math.random() * 0.58;
          fl.nextSputterCooldown = 4.5 + Math.random() * 13.5 * (fl.ballastHealth ?? 0.7);
        }
      }

      let mult = 1.0;
      const mode = fl.flickerMode ?? (fl.strobePulse ? 'strobe' : fl.steady ? 'steady' : 'fluorescent');

      if (mode === 'strobe' || fl.strobePulse) {
        if (raw) {
          mult = 0.7;
          if (fl.bulbMat) {
            fl.bulbMat.color.setHex(fl.litColorHex ?? 0xff3b30);
          }
        } else {
          const pulse = Math.pow(Math.max(0, Math.sin(this.elapsed * fl.speed)), 6);
          mult = 0.14 + pulse * 0.92;
          if (fl.bulbMat) {
            if (pulse > 0.25) {
              fl.bulbMat.color.setHex(fl.litColorHex ?? 0xff3b30);
            } else {
              fl.bulbMat.color.copy(_strobeOffBulbColor);
            }
          }
        }
      } else if ((fl.restrikeTimer ?? 0) > 0 && !raw) {
        const rem = Math.max(0, (fl.restrikeTimer ?? 0) - dt);
        fl.restrikeTimer = rem;
        const arc =
          Math.sin(this.elapsed * 42 + fl.phase) * 0.45 +
          Math.sin(this.elapsed * 71 + fl.phase * 1.9) * 0.35;
        const warmup = 1.0 - THREE.MathUtils.clamp(rem / 0.8, 0, 1);
        mult = arc > 0.08 ? THREE.MathUtils.clamp(0.45 + warmup * 0.55, 0.2, 1.05) : 0.04;
        if (
          this.isPlaying &&
          (fl.buzzCooldown ?? 0) <= 0 &&
          fl.position.distanceTo(this.playerPos) < 12
        ) {
          this.audio.playSpatialCue('fluorescent_buzz', fl.position, 0.42);
          fl.buzzCooldown = 1.6;
        }
      } else if ((fl.sputterTimer ?? 0) > 0 && !raw) {
        fl.sputterTimer = Math.max(0, (fl.sputterTimer ?? 0) - dt);
        const burst =
          Math.sin(this.elapsed * 37 + fl.phase * 1.4) +
          Math.sin(this.elapsed * 61 + fl.phase * 2.7) * 0.5;
        mult = burst > 0.2 ? 0.84 : burst > -0.35 ? 0.36 : 0.11;
        if (
          mode === 'fluorescent' &&
          this.isPlaying &&
          (fl.buzzCooldown ?? 0) <= 0 &&
          fl.position.distanceTo(this.playerPos) < 12
        ) {
          this.audio.playSpatialCue('fluorescent_buzz', fl.position, 0.36);
          fl.buzzCooldown = 2.2;
        }
      } else if (fl.steady && !fl.unstableFlicker) {
        mult = 1.0;
      } else if (mode === 'incandescent') {
        const sag = Math.sin(this.elapsed * fl.speed * 1.5 + fl.phase) * 0.08;
        const dip = Math.sin(this.elapsed * 7.8 + fl.phase * 1.9) > 0.94 ? 0.72 : 1.0;
        mult = THREE.MathUtils.clamp((0.92 + sag) * dip, 0.55, 1.04);
      } else {
        const health = fl.ballastHealth ?? 0.72;
        const hum =
          Math.sin(this.elapsed * fl.speed * 2.1 + fl.phase) * (0.06 * (1.3 - health)) +
          Math.sin(this.elapsed * 29.5 + fl.phase * 2.3) * (0.035 * (1.4 - health));
        const quickDip = Math.sin(this.elapsed * 13.7 + fl.phase * 3.1) > 0.965 - (1 - health) * 0.06 ? 0.52 : 1.0;
        mult = THREE.MathUtils.clamp((0.96 + hum) * quickDip, 0.32, 1.06);
      }

      if (!raw && this.isPlaying && this.surgeonDirector.isActiveInScene()) {
        const sdx = fl.position.x - this.surgeonDirector.position.x;
        const sdz = fl.position.z - this.surgeonDirector.position.z;
        const sdSq = sdx * sdx + sdz * sdz;
        if (sdSq < 7.8 * 7.8) {
          const prox = 1 - Math.sqrt(sdSq) / 7.8;
          const pulse = Math.sin(this.elapsed * 31 + fl.phase) * Math.cos(this.elapsed * 47 + fl.phase);
          if (pulse > 0.22) {
            mult *= THREE.MathUtils.lerp(1.0, 0.14, prox);
          } else {
            mult *= THREE.MathUtils.lerp(1.0, 0.65, prox * 0.6);
          }
        }
      }

      fl.currentIntensity = fl.baseIntensity * mult;
      if (fl.bulbMat && mode !== 'strobe' && !fl.strobePulse) {
        _litBulbColor.setHex(fl.litColorHex ?? 0xf6ebd2).multiplyScalar(0.84);
        const dimBlend = THREE.MathUtils.clamp(1.0 - mult * 0.94, 0, 0.96);
        _finalBulbColor.copy(_litBulbColor).lerp(_offBulbColor, dimBlend);
        fl.bulbMat.color.copy(_finalBulbColor);
      }
      if (fl.floorPoolMesh && fl.floorPoolMat) {
        const poolOpacity = (fl.floorPoolBaseOpacity ?? 0.16) * THREE.MathUtils.clamp(mult, 0, 1.15);
        fl.floorPoolMat.opacity = poolOpacity;
        fl.floorPoolMesh.visible = poolOpacity > 0.005;
      }

      if (fl.currentIntensity > 2.2 && fl.position.distanceTo(this.playerPos) < 11.5) {
        nearbyLit = true;
      }
    }

    this.applyPooledZoneLights(zone);

    const isThirdFloorZone =
      this.zoneId === 'third_floor' ||
      this.zoneId === 'third_floor_quarters' ||
      this.zoneId === 'third_floor_solarium';
    const ambFloor = isThirdFloorZone ? Math.max(0.018, this.zoneBaseAmbient) : 0.002;
    const envFloor = isThirdFloorZone ? 0.015 : 0.002;
    const targetAmb = raw
      ? 0.38
      : !this.isPlaying
        ? 0.018
        : Math.max(ambFloor, nearbyLit ? Math.max(0.014, this.zoneBaseAmbient) : ambFloor);
    const targetEnv = raw
      ? 0.45
      : !this.isPlaying
        ? 0.01
        : Math.max(envFloor, nearbyLit ? 0.016 : envFloor);
    this.ambientLight.intensity = THREE.MathUtils.damp(this.ambientLight.intensity, targetAmb, 6, dt);
    this.scene.environmentIntensity = THREE.MathUtils.damp(
      this.scene.environmentIntensity,
      targetEnv,
      6,
      dt
    );

    if (this.isPlaying && !this.isPaused && !this.prologueActive) {
      this.hauntCueTimer -= dt;
      if (this.hauntCueTimer <= 0) {
        this.hauntCueTimer = 14 + Math.random() * 14;
        const cues: Array<'drip' | 'pipe_creak' | 'floorboard_creak' | 'metal_scrape'> = [
          'drip',
          'pipe_creak',
          'floorboard_creak',
          'metal_scrape',
        ];
        const cue = cues[Math.floor(Math.random() * cues.length)];
        const ang = Math.random() * Math.PI * 2;
        const dist = 5.5 + Math.random() * 5.5;
        this.audio.playSpatialCue(
          cue,
          {
            x: this.playerPos.x + Math.cos(ang) * dist,
            y: 1.4,
            z: this.playerPos.z + Math.sin(ang) * dist,
          },
          0.48
        );
      }
    }

    if (zone.aquariums.length > 0) {
      const targetPower = powerOnline ? 1 : 0;
      for (const aq of zone.aquariums) {
        aq.powerBlend = THREE.MathUtils.damp(aq.powerBlend, targetPower, 4.5, dt);
        const pb = aq.powerBlend;
        const causticShimmer = 0.94 + Math.sin(this.elapsed * 3.6 + aq.phase) * 0.06;
        aq.light.intensity = pb > 0.004 ? aq.baseLightIntensity * pb * causticShimmer : 0;
        aq.bulbMat.color.copy(_aqOffBulbColor).lerp(_aqOnBulbColor, pb);
        aq.waterMat.color.copy(_aqOffWaterColor).lerp(_aqOnWaterColor, pb);
        aq.waterMat.opacity = THREE.MathUtils.lerp(0.46, 0.19, pb);
        aq.backdropMat.color.copy(_aqOffBackdropColor).lerp(_aqOnBackdropColor, pb);
        for (const cm of aq.coralGlowMats) {
          cm.emissiveIntensity = pb * 0.2;
        }
        aq.waterSurface.position.y = aq.baseSurfaceY + Math.sin(this.elapsed * 2.1 + aq.phase) * 0.004 * pb;
        aq.waterSurface.rotation.z = Math.sin(this.elapsed * 1.6 + aq.phase) * 0.008 * pb;

        if (pb < 0.025) {
          aq.bubbles.visible = false;
        } else {
          aq.bubbles.visible = true;
          const riseHeight = Math.max(0.18, aq.surfaceY - 0.04);
          for (let i = 0; i < aq.bubbleData.length; i++) {
            const b = aq.bubbleData[i];
            const progress = (b.phase + this.elapsed * b.speed) % 1;
            const y = b.baseY + progress * (riseHeight - b.baseY);
            const swayX = Math.sin(this.elapsed * 4.2 + b.wobblePhase + progress * 6.0) * 0.022;
            const swayZ = Math.cos(this.elapsed * 3.7 + b.wobblePhase + progress * 5.0) * 0.018;
            const s = b.scale * (0.72 + progress * 0.48) * pb;
            _aqDummy.position.set(b.baseX + swayX, y, b.baseZ + swayZ);
            _aqDummy.scale.setScalar(s);
            _aqDummy.updateMatrix();
            aq.bubbles.setMatrixAt(i, _aqDummy.matrix);
          }
          aq.bubbles.instanceMatrix.needsUpdate = true;
        }

        if (aq.interactable) {
          aq.interactable.label = powerOnline ? 'Aerated Marine Coral Aquarium' : 'Stagnant Marine Aquarium';
          aq.interactable.subLabel = powerOnline
            ? 'Generator Online — Coral Lighting & Oxygen Aeration Active'
            : 'Dark & Unlit — Requires 1F Generator Power';
        }
      }
    }

    if (zone.particleUniform) {
      zone.particleUniform.value = this.elapsed % 3600;
    }
  }

  private applyPooledZoneLights(zone: BuiltZone): void {
    const refPos = this.camera.position;
    const spotCands = this.spotCandidates;
    const pointCands = this.pointCandidates;
    const shadowedLights = this.shadowedSpotLights;
    spotCands.length = 0;
    pointCands.length = 0;
    shadowedLights.clear();

    const shadowsOn = this.isRealisticShadowsActive();
    const maxSpotDistSq = 24 * 24;
    const maxPointDistSq = 22 * 22;

    for (let i = 0; i < zone.flickerLights.length; i += 1) {
      const fl = zone.flickerLights[i];
      if (fl.currentIntensity <= 0.01) continue;

      if (fl.isSpot) {
        const dSq = fl.position.distanceToSquared(refPos);
        if (dSq <= maxSpotDistSq) {
          const dist = Math.sqrt(dSq);
          const fade = dist <= 18 ? 1 : 1 - (dist - 18) / 6;
          if (fade > 0.01) {
            spotCands.push({ fl, distSq: dSq, fade, shadowScore: dist });
          }
        }
      } else {
        const dSq = fl.position.distanceToSquared(refPos);
        if (dSq <= maxPointDistSq) {
          const dist = Math.sqrt(dSq);
          const fade = dist <= 16 ? 1 : 1 - (dist - 16) / 6;
          const ptInt = fl.currentIntensity * fade;
          if (ptInt > 0.01) {
            pointCands.push({
              pos: fl.position,
              colorHex: fl.colorHex,
              intensity: ptInt,
              distance: fl.distance,
              decay: fl.decay,
              distSq: dSq,
            });
          }
        }
      }
    }

    const slotAssignments: Array<SpotPoolCandidate | null> = new Array(SPOT_POOL_SIZE).fill(null);

    if (shadowsOn && spotCands.length > 0) {
      const shadowMaxDistSq = 16 * 16;
      const eligible: SpotPoolCandidate[] = [];
      const nonShadow: SpotPoolCandidate[] = [];

      for (let i = 0; i < spotCands.length; i += 1) {
        const cand = spotCands[i];
        const fl = cand.fl;
        if (cand.distSq <= shadowMaxDistSq && fl.currentIntensity * cand.fade > 0.22) {
          const dist = Math.sqrt(cand.distSq);
          const inSameRoom = Boolean(
            fl.roomBounds &&
              fl.roomBounds.some(
                (rb) =>
                  refPos.x >= rb.minX &&
                  refPos.x <= rb.maxX &&
                  refPos.z >= rb.minZ &&
                  refPos.z <= rb.maxZ
              )
          );
          const hasLos =
            inSameRoom ||
            this.segmentAabbHitFraction(
              refPos.x,
              refPos.z,
              fl.position.x,
              fl.position.z,
              zone.colliders,
              0
            ) === null;
          const wasShadowSlot =
            this.spotPool[0]?.assignedFl === fl ||
            this.spotPool[1]?.assignedFl === fl ||
            this.spotPool[2]?.assignedFl === fl;

          let score = dist;
          if (inSameRoom) score -= 2.5;
          else if (!hasLos) score += 9.0;
          if (wasShadowSlot) score -= 1.8;
          cand.shadowScore = score;
          eligible.push(cand);
        } else {
          nonShadow.push(cand);
        }
      }

      eligible.sort((a, b) => a.shadowScore - b.shadowScore);
      const chosenShadows = eligible.slice(0, SPOT_SHADOW_COUNT);
      for (let i = SPOT_SHADOW_COUNT; i < eligible.length; i += 1) {
        nonShadow.push(eligible[i]);
      }

      // Preserve existing slot index for continuing shadow casters to prevent shadow-map thrashing
      const remainingChosen: SpotPoolCandidate[] = [];
      for (const cand of chosenShadows) {
        let kept = false;
        for (let slotIdx = 0; slotIdx < SPOT_SHADOW_COUNT; slotIdx += 1) {
          if (!slotAssignments[slotIdx] && this.spotPool[slotIdx]?.assignedFl === cand.fl) {
            slotAssignments[slotIdx] = cand;
            shadowedLights.add(cand.fl);
            kept = true;
            break;
          }
        }
        if (!kept) {
          remainingChosen.push(cand);
        }
      }
      for (const cand of remainingChosen) {
        for (let slotIdx = 0; slotIdx < SPOT_SHADOW_COUNT; slotIdx += 1) {
          if (!slotAssignments[slotIdx]) {
            slotAssignments[slotIdx] = cand;
            shadowedLights.add(cand.fl);
            break;
          }
        }
      }

      nonShadow.sort((a, b) => a.distSq - b.distSq);
      let nsIdx = 0;
      for (let slotIdx = 0; slotIdx < SPOT_POOL_SIZE && nsIdx < nonShadow.length; slotIdx += 1) {
        if (!slotAssignments[slotIdx]) {
          slotAssignments[slotIdx] = nonShadow[nsIdx];
          nsIdx += 1;
        }
      }
    } else {
      if (spotCands.length > SPOT_POOL_SIZE) {
        spotCands.sort((a, b) => a.distSq - b.distSq);
      }
      const activeSpots = Math.min(SPOT_POOL_SIZE, spotCands.length);
      for (let i = 0; i < activeSpots; i += 1) {
        slotAssignments[i] = spotCands[i];
      }
    }

    for (let i = 0; i < SPOT_POOL_SIZE; i += 1) {
      const slot = this.spotPool[i];
      const cand = slotAssignments[i];
      if (cand) {
        const fl = cand.fl;
        const isShadowSlot = shadowsOn && i < SPOT_SHADOW_COUNT && shadowedLights.has(fl);
        slot.assignedFl = fl;
        slot.light.position.copy(fl.position);
        if (fl.targetPos) {
          slot.target.position.copy(fl.targetPos);
        } else {
          slot.target.position.set(fl.position.x, fl.position.y - 3, fl.position.z);
        }
        slot.light.color.setHex(fl.colorHex);
        slot.light.distance = fl.distance;
        slot.light.angle = fl.angle;
        slot.light.penumbra = fl.penumbra;
        slot.light.decay = fl.decay;
        // Compensate gently on shadow-casting fixtures since unshadowed fillPoint & floor pools are attenuated
        slot.light.intensity = fl.currentIntensity * cand.fade * (isShadowSlot ? 1.24 : 1.0);
        slot.light.castShadow = isShadowSlot;
        if (isShadowSlot) {
          const shadowFar = Math.min(11.5, Math.max(4.8, fl.distance * 0.92));
          const targetFocus = THREE.MathUtils.clamp(0.96 / Math.max(0.55, fl.angle), 0.7, 0.96);
          if (
            Math.abs(slot.light.shadow.camera.far - shadowFar) > 0.45 ||
            Math.abs(slot.light.shadow.focus - targetFocus) > 0.03
          ) {
            slot.light.shadow.camera.far = shadowFar;
            slot.light.shadow.focus = targetFocus;
            slot.light.shadow.camera.updateProjectionMatrix();
          }
          if (fl.floorPoolMesh) {
            fl.floorPoolMesh.visible = false;
          }
        }
      } else {
        slot.assignedFl = null;
        slot.light.intensity = 0;
        slot.light.castShadow = false;
      }
    }

    // Add overhead fillPoint bounce lights after shadow assignment so shadowed lamps don't wash out real silhouettes
    for (let i = 0; i < spotCands.length; i += 1) {
      const fl = spotCands[i].fl;
      if (!fl.hasFillPoint || !fl.fillPos) continue;
      const fdSq = fl.fillPos.distanceToSquared(refPos);
      if (fdSq > maxPointDistSq) continue;
      const dist = Math.sqrt(fdSq);
      const fade = dist <= 16 ? 1 : 1 - (dist - 16) / 6;
      const shadowAtten = shadowsOn && shadowedLights.has(fl) ? 0.28 : 1.0;
      const fillInt = fl.currentIntensity * (fl.fillRatio ?? 0.54) * fade * shadowAtten;
      if (fillInt > 0.01) {
        pointCands.push({
          pos: fl.fillPos,
          colorHex: fl.colorHex,
          intensity: fillInt,
          distance: fl.fillDistance ?? 7.5,
          decay: fl.fillDecay ?? 1.5,
          distSq: fdSq,
        });
      }
    }

    if (pointCands.length > POINT_POOL_SIZE) {
      pointCands.sort((a, b) => a.distSq - b.distSq);
    }

    const activePoints = Math.min(POINT_POOL_SIZE, pointCands.length);
    for (let i = 0; i < POINT_POOL_SIZE; i += 1) {
      const pt = this.pointPool[i];
      if (i < activePoints) {
        const cand = pointCands[i];
        pt.position.copy(cand.pos);
        pt.color.setHex(cand.colorHex);
        pt.distance = cand.distance;
        pt.decay = cand.decay;
        pt.intensity = cand.intensity;
      } else {
        pt.intensity = 0;
      }
    }
  }

  private updateInteractionRaycast(): void {
    const zone = this.currentZone;
    if (!zone || this.prologueActive || this.activeHideLocker || this.lockerAnim) {
      this.hoveredInteractable = null;
      return;
    }

    this.raycaster.setFromCamera(_rayCenter, this.camera);
    this.raycaster.layers.set(1);
    const hits = this.raycaster.intersectObjects(zone.interactableHitBoxes, false);
    let found: WorldInteractable | null = null;
    let targetDist = Infinity;
    for (const hit of hits) {
      const obj = hit.object.userData.interactable as WorldInteractable | undefined;
      if (obj && !obj.collected) {
        found = obj;
        targetDist = hit.distance;
        break;
      }
    }

    if (found) {
      let secondaryPivot: THREE.Object3D | undefined;
      if (found.kind === 'swing_door') {
        const door = zone.swingingDoors.find((d) => d.interactable === found);
        secondaryPivot = door?.secondPivot;
      }

      const isSelfOrChild = (obj: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (cur === found!.mesh || (secondaryPivot && cur === secondaryPivot)) {
            return true;
          }
          cur = cur.parent;
        }
        return false;
      };

      try {
        this.raycaster.layers.set(0);
        const occHits = this.raycaster.intersectObjects(zone.occluderMeshes, true);
        for (const occHit of occHits) {
          if (occHit.distance >= targetDist - 0.06) break;
          const obj = occHit.object;
          if (obj instanceof THREE.Points) continue;
          if (obj.userData.interactable) continue;
          if (!obj.visible) continue;
          if (isSelfOrChild(obj)) continue;
          found = null;
          break;
        }
      } finally {
        this.raycaster.layers.set(1);
      }
    }

    if (found !== this.hoveredInteractable) {
      this.hoveredInteractable = found;
      this.emitHud();
    }
  }

  private updateAudioBeds(): void {
    this.camera.getWorldDirection(_forwardVec);
    _rightVec.crossVectors(_forwardVec, _upVec).normalize();
    this.audio.updateListener(this.playerPos, _forwardVec, _upVec);
    this.audio.updateAtmosphere(this.zoneId, 0.08, this.nightVisionOn);
  }

  private updateEnvironmentalHorror(dt: number): void {
    const zone = this.currentZone;
    if (!zone) return;

    for (let i = 0; i < zone.babyReflectionMeshes.length; i += 1) {
      const m = zone.babyReflectionMeshes[i];
      const mat = m.material as THREE.MeshBasicMaterial;
      const pulse = 0.1 + 0.18 * Math.abs(Math.sin(this.elapsed * 1.25 + i * 1.7));
      mat.opacity = this.nightVisionOn ? Math.min(0.45, pulse * 1.45) : pulse;
    }

    if (this.zoneId === 'ward_02' || this.zoneId === 'second_floor' || this.zoneId === 'mental_ward') {
      this.newbornCryTimer -= dt;
      if (this.newbornCryTimer <= 0) {
        this.newbornCryTimer = 20 + Math.random() * 12;
        const cryPos =
          this.zoneId === 'ward_02'
            ? { x: 8.5, y: 1.4, z: 3.5 }
            : this.zoneId === 'second_floor'
              ? { x: 22.0, y: 1.4, z: 10.5 }
              : { x: -4.5, y: 1.4, z: -9.5 };
        this.audio.playSpatialCue('newborn_cry', cryPos, 0.45);
      }
    }
  }

  private getObjectiveWhisper(): string {
    return 'Explore all wings freely · Open your 3D Notebook to view collected logs, maps & photos.';
  }

  private getOnboardingTip(): OnboardingTipData | null {
    if (this.onboardingStep === 0) {
      return {
        stepLabel: 'GUIDE 1/3',
        title: 'Multi-Touch & Camera Optics',
        detail: 'Use left thumbstick to walk, drag right half to look, pinch with 2 fingers to zoom, and toggle Lamp or IR anytime.',
      };
    }
    if (this.onboardingStep === 1) {
      return {
        stepLabel: 'GUIDE 2/3',
        title: '3D Leather Notebook',
        detail: 'Tap Notebook (or press [J]) to open your 3D notebook and turn pages across collected Logs, Maps, Pictures & Items.',
      };
    }
    if (this.onboardingStep === 2) {
      return {
        stepLabel: 'GUIDE 3/3',
        title: 'Open Facility Survey',
        detail: 'All hospital doors, wings, Patient Lifts (1F–3F) & Freight Lifts (B1-E–3F) are unlocked for full architectural exploration.',
      };
    }
    return null;
  }

  private emitHud(): void {
    const meta = ZONE_METADATA[this.zoneId];
    const servicePowerOn = this.solvedPuzzles.has('service_breaker') || this.directorsPass;
    const generatorOn = this.generatorOn || this.directorsPass;
    const autopsyUnlocked = true;
    const diaryCategoryCounts = getDiaryCategoryCounts(this.collectedDiaryIds);

    const nextSnapshot: HudSnapshot = {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      pointerLocked: this.pointerLocked,
      zone: this.zoneId,
      zoneTitle: meta.title,
      areaLabel: this.resolveAreaLabel(this.playerPos.x, this.playerPos.z),
      battery: Math.round(this.battery),
      spareCells: this.spareCells,
      flashlightOn: this.flashlightOn,
      hasHeavyTorch: true,
      heavyTorchOn: this.heavyTorchOn,
      nightVisionOn: this.nightVisionOn,
      lowLightWarning: !this.isPlayerInLitRoom() && !this.flashlightOn && !this.heavyTorchOn,
      directorsPass: this.directorsPass,
      rawVisuals: this.settings.rawVisuals,
      hardwareShadowsSupported: !this.isSoftwareGl,
      zoomLevel: Math.round(this.zoomLevel * 10) / 10,
      stamina: Math.round(this.stamina),
      elapsedTapeSeconds: Math.floor(this.elapsedTapeSeconds),
      targetPrompt: this.activeHideLocker
        ? this.activeHideLocker.label
        : this.hoveredInteractable
          ? this.hoveredInteractable.label
          : null,
      targetSubPrompt: this.activeHideLocker
        ? 'Exit Locker [E]'
        : this.hoveredInteractable?.subLabel ?? null,
      objectiveWhisper: this.getObjectiveWhisper(),
      whisperText: this.activeWhisper,
      collectedDiaryCount: this.collectedDiaryIds.size,
      totalDiaryCount: DIARY_ENTRIES.length,
      diaryCategoryCounts,
      cutBanner: this.cutBanner,
      prologueActive: this.prologueActive,
      prologueCaption: this.prologueCaption,
      chapterCard: this.chapterCard,
      onboardingTip: this.getOnboardingTip(),
      isReloadingBattery: this.batteryReloading,
      batteryReloadProgress: this.batteryReloading
        ? THREE.MathUtils.clamp(this.batteryReloadTimer / this.batteryReloadDuration, 0, 1)
        : 0,
      difficulty: this.settings.difficulty,
      generatorOn,
      servicePowerOn,
      autopsyUnlocked,
      playerHits: this.playerHits,
      maxPlayerHits: this.maxPlayerHits,
      bloodVignette: Math.round(this.bloodVignette * 100) / 100,
      isCrouching: this.isCrouching,
      isHiddenInLocker: Boolean(this.activeHideLocker),
      hauntPhase: this.hauntPhase,
      hauntWarningText: this.hauntWarningText,
      surgeonProximity: Math.round(this.surgeonProximity * 100) / 100,
      hasCrucifix: this.hasCrucifix,
      crucifixHeld: this.crucifixHeld,
      crucifixCooldown: Math.ceil(this.crucifixCooldown),
      crucifixBanishedTimer: Math.ceil(this.crucifixBanishedTimer),
    };

    const prev = this.lastHudSnapshot;
    if (prev) {
      let changed = false;
      for (const k of Object.keys(nextSnapshot) as Array<keyof HudSnapshot>) {
        if (k === 'chapterCard') {
          if ((prev.chapterCard?.number ?? null) !== (nextSnapshot.chapterCard?.number ?? null)) {
            changed = true;
            break;
          }
        } else if (k === 'onboardingTip') {
          if ((prev.onboardingTip?.stepLabel ?? null) !== (nextSnapshot.onboardingTip?.stepLabel ?? null)) {
            changed = true;
            break;
          }
        } else if (k === 'diaryCategoryCounts') {
          const a = prev.diaryCategoryCounts;
          const b = nextSnapshot.diaryCategoryCounts;
          if (a.log !== b.log || a.map !== b.map || a.picture !== b.picture || a.item !== b.item) {
            changed = true;
            break;
          }
        } else if (prev[k] !== nextSnapshot[k]) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
    }

    this.lastHudSnapshot = nextSnapshot;
    this.callbacks.onHudUpdate(nextSnapshot);
  }

  private handleSurgeonAttackHit(): void {
    if (this.damageInvulnTimer > 0 || this.playerHits >= this.maxPlayerHits) return;
    this.playerHits += 1;
    this.bloodVignette = 1.0;
    this.damageInvulnTimer = 2.4;
    this.healRecoveryTimer = 18.0;
    this.manualCutTear = 0.34;
    this.audio.playUiSound('surgeon_hit');
    this.pitch = THREE.MathUtils.clamp(this.pitch + 0.14, -1.32, 1.32);
    this.rollBank = (Math.random() > 0.5 ? 1 : -1) * 0.18;

    if (this.playerHits >= this.maxPlayerHits) {
      this.setPaused(true);
      this.emitHud();
      this.callbacks.onOpenModal({
        type: 'game_over',
        cause: 'Intercepted by the Wandering Surgeon on Floor 1F.',
      });
      return;
    }

    this.showWhisper(
      'WOUNDED — Hide inside a locker, crawl under a desk/bed unseen, or vanish into darkness!',
      5.0
    );
    this.emitHud();
  }

  private handleSurgeonNonLethalScare(): void {
    this.manualCutTear = 0.42;
    this.audio.playUiSound('surgeon_alert');
    this.pitch = THREE.MathUtils.clamp(this.pitch + 0.12, -1.32, 1.32);
    this.rollBank = (Math.random() > 0.5 ? 1 : -1) * 0.14;
    this.showWhisper('The Surgeon dissolved into static — hide in a locker or under cover next time.', 4.4);
    this.emitHud();
  }

  private openDoorBySurgeon(door: SwingingDoor, enemyPos: THREE.Vector3): void {
    if (door.isOpen || door.locked || door.permanentlyLocked) return;
    door.isOpen = true;
    const swingDir = door.swingDir ?? 1;
    door.targetAngle = 1.54 * swingDir;
    door.collider.active = false;
    door.interactable.subLabel = 'Close Door';
    this.audio.playSpatialCue(
      'surgeon_door_open',
      { x: enemyPos.x, y: 1.4, z: enemyPos.z },
      0.92
    );
  }

  private updateCombatRecovery(dt: number): void {
    if (this.damageInvulnTimer > 0) {
      this.damageInvulnTimer = Math.max(0, this.damageInvulnTimer - dt);
    }
    if (this.playerHits === 1) {
      this.healRecoveryTimer = Math.max(0, this.healRecoveryTimer - dt);
      if (this.healRecoveryTimer <= 0) {
        this.playerHits = 0;
        this.showWhisper('Bleeding stabilized.', 3.2);
      } else {
        const pulse = 0.36 + Math.sin(this.elapsed * 3.6) * 0.06;
        this.bloodVignette = THREE.MathUtils.damp(this.bloodVignette, pulse, 2.2, dt);
        return;
      }
    }
    if (this.bloodVignette > 0) {
      this.bloodVignette = THREE.MathUtils.damp(this.bloodVignette, 0, 3.2, dt);
      if (this.bloodVignette < 0.01) {
        this.bloodVignette = 0;
      }
    }
  }

  private scheduleIdleAutosave(): void {
    if (this.playerHits > 0 && this.surgeonDirector.state === 'chase') {
      return;
    }
    const win = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(() => {
        if (!this.disposed && this.isPlaying) {
          this.saveCheckpoint();
        }
      }, { timeout: 2000 });
    } else {
      window.setTimeout(() => {
        if (!this.disposed && this.isPlaying) {
          this.saveCheckpoint();
        }
      }, 0);
    }
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;

      if (this.isDocumentHidden) {
        this.frameId = window.setTimeout(tick, 250);
        return;
      }

      const dt = Math.min(this.clock.getDelta(), 0.08);
      this.elapsed += dt;

      if (!this.isPlaying) {
        // Live Start Screen framing the Goddess Statue (0, 1.5, 11.8) & Wretchwood Banner (-2.35, 1.4, 12.25)
        const aspect = this.camera.aspect || 1;
        const isPortrait = aspect < 0.88;
        const targetFov = isPortrait
          ? THREE.MathUtils.clamp(70 / Math.max(0.76, aspect * 1.1), 70, 86)
          : 62;
        if (Math.abs(this.camera.fov - targetFov) > 0.1) {
          this.camera.fov = targetFov;
          this.camera.updateProjectionMatrix();
        }
        const camZ = isPortrait ? 17.25 : 16.15;
        const cx = -1.08 + Math.sin(this.elapsed * 0.22) * 0.22;
        const cy = isPortrait ? 1.72 : 1.62;
        const tx = -1.06;
        const ty = isPortrait ? 1.52 : 1.46;
        const tz = 11.95;

        this.camera.position.set(cx, cy, camZ);
        const dx = tx - cx;
        const dy = ty - cy;
        const dz = tz - camZ;
        const titleYaw = Math.atan2(-dx, -dz);
        const titlePitch = Math.atan2(dy, Math.hypot(dx, dz));
        this.camera.rotation.set(titlePitch, titleYaw, 0);

        this.camcorderTarget.position.set(tx, ty, tz);
        this.camcorderSpot.position.set(cx + 0.35, cy + 0.45, camZ - 0.55);
        this.camcorderSpillSpot.position.copy(this.camera.position);
        this.camcorderSpot.intensity = 9.8;
        this.camcorderSpillSpot.intensity = 3.2;
        this.camcorderFillLight.position.set(-1.05, 2.35, 14.35);
        this.camcorderFillLight.intensity = 1.75;
        this.heavyTorchSpot.position.set(1.65, 2.75, 13.75);
        this.heavyTorchSpot.intensity = 6.2;
        this.heavyTorchSpill.position.set(-2.45, 2.35, 14.1);
        this.heavyTorchSpill.intensity = 2.8;

        this.updateCrucifixRig(dt);
        this.updateWorldAnimations(dt);
        this.needsPausedRender = true;
      } else if (!this.isPaused) {
        this.needsPausedRender = true;
        if (this.prologueActive) {
          this.prologueTimer += dt;
          const p = THREE.MathUtils.clamp(this.prologueTimer / 3.2, 0, 1);
          this.camera.position.set(2.8, 1.65, 10.8);
          this.camera.rotation.set(THREE.MathUtils.lerp(-0.18, 0, p), 0, 0);
          this.camera.getWorldDirection(_forwardVec);
          _camRight.crossVectors(_forwardVec, _upVec).normalize();
          _camUp.crossVectors(_camRight, _forwardVec).normalize();
          this.setOffsetHandheldSpotPos(
            this.camcorderSpot,
            this.camera.position,
            _forwardVec,
            _camRight,
            _camUp
          );
          this.camcorderSpillSpot.position.copy(this.camera.position);
          this.camcorderTarget.position.copy(this.camera.position).addScaledVector(_forwardVec, 6);
          this.camcorderFillLight.position.copy(this.camera.position).addScaledVector(_forwardVec, 0.4);
          this.camcorderSpot.intensity = 7.8;
          this.camcorderSpillSpot.intensity = 2.4;
          this.camcorderFillLight.intensity = 1.05;
          this.heavyTorchSpot.intensity = 0;
          this.heavyTorchSpill.intensity = 0;
          if (this.prologueTimer >= 3.2) {
            this.skipPrologue(false);
          }
        } else {
          this.elapsedTapeSeconds += dt;
          if (this.elevatorRide) {
            const ride = this.elevatorRide;
            ride.timer += dt;
            if (!ride.humPlayed && ride.timer >= 0.25) {
              ride.humPlayed = true;
              this.audio.playUiSound('elevator_hum');
            }
            if (!this.isRawVisualsActive() && ride.timer >= 0.22 && ride.timer < 1.78) {
              const env = Math.sin(
                THREE.MathUtils.clamp((ride.timer - 0.22) / 1.56, 0, 1) * Math.PI
              );
              ride.shakeY = Math.sin(ride.timer * 32) * 0.015 * env;
              ride.shakeRoll = Math.cos(ride.timer * 21) * 0.005 * env;
            } else {
              ride.shakeY = 0;
              ride.shakeRoll = 0;
            }
            if (!ride.switched && ride.timer >= 1.35) {
              ride.switched = true;
              this.loadZone(ride.targetZone, false);
              this.playerPos.set(ride.destPos[0], ride.destPos[1], ride.destPos[2]);
              this.yaw = ride.destYaw;
              this.pitch = 0;
              if (this.currentZone) {
                this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
              }
              this.camera.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
              this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
              this.manualCutTear = 0.26;
              this.audio.playUiSound('elevator_chime');
              const destDoor = this.currentZone?.slidingDoors.find((d) => d.id === ride.destDoorId);
              if (destDoor) {
                destDoor.isOpen = false;
                destDoor.currentSlide = 0;
                destDoor.targetSlide = 0;
                destDoor.collider.active = true;
              }
              if (ride.triggerChapter) {
                this.triggerChapterCard(ride.targetZone);
              }
              this.cutBanner = ride.bannerText;
              this.cutBannerTimer = 2.0;
              this.saveCheckpoint();
              this.emitHud();
            }
            if (ride.switched && !ride.doorOpened && ride.timer >= 1.62) {
              ride.doorOpened = true;
              const destDoor = this.currentZone?.slidingDoors.find((d) => d.id === ride.destDoorId);
              if (destDoor) {
                destDoor.isOpen = true;
                destDoor.targetSlide = destDoor.slideDist;
                destDoor.collider.active = false;
                destDoor.interactable.subLabel =
                  ride.destDoorId.includes('service_elevator')
                    ? 'Close Freight Gates'
                    : 'Close Elevator Doors';
              }
              this.audio.playUiSound('elevator_gate');
            }
            if (ride.timer >= ride.duration) {
              const whisper = ride.arrivalWhisper;
              this.elevatorRide = null;
              this.showWhisper(whisper);
            }
            this.updateBatteryAndOptics(dt);
            this.updateWorldAnimations(dt);
            this.updateAudioBeds();
          } else if (this.zoneTransition) {
            const tr = this.zoneTransition;
            tr.timer += dt;
            if (tr.phase === 'out' && tr.timer >= tr.durationOut) {
              this.loadZone(tr.targetZone, !tr.targetPos);
              if (tr.targetPos) {
                this.playerPos.copy(tr.targetPos);
                this.yaw = tr.targetYaw ?? 0;
                this.pitch = 0;
                if (this.currentZone) {
                  this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
                }
              }
              this.camera.position.copy(this.playerPos);
              this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
              if (tr.cutBannerText) {
                this.cutBanner = tr.cutBannerText;
                this.cutBannerTimer = 2.0;
              }
              if (tr.triggerChapter) {
                this.triggerChapterCard(tr.targetZone);
              }
              if (tr.whisperText) {
                this.showWhisper(tr.whisperText);
              }
              this.manualCutTear = 0.2;
              this.saveCheckpoint();
              this.emitHud();
              tr.phase = 'in';
              tr.timer = 0;
            } else if (tr.phase === 'in' && tr.timer >= tr.durationIn) {
              this.zoneTransition = null;
              this.emitHud();
            }
            this.updateBatteryAndOptics(dt);
            this.updateWorldAnimations(dt);
            this.updateAudioBeds();
          } else {
            if (this.crucifixCooldown > 0) {
              this.crucifixCooldown = Math.max(0, this.crucifixCooldown - dt);
            }
            if (this.crucifixBanishedTimer > 0) {
              this.crucifixBanishedTimer = Math.max(0, this.crucifixBanishedTimer - dt);
            }
            this.updatePlayer(dt);
            this.updateBatteryAndOptics(dt);
            this.updateCrucifixRig(dt);
            this.updateWorldAnimations(dt);
            this.updateEnvironmentalHorror(dt);
            this.updateCombatRecovery(dt);

            if (this.currentZone && this.playerHits < this.maxPlayerHits) {
              _surgeonLookDir.x = -Math.sin(this.yaw);
              _surgeonLookDir.z = -Math.cos(this.yaw);
              const lockerTarget =
                this.activeHideLocker && !this.lockerAnim
                  ? {
                      id: this.activeHideLocker.id,
                      worldPos: {
                        x: this.activeHideLocker.worldPos.x,
                        z: this.activeHideLocker.worldPos.z,
                      },
                      standPos: {
                        x: this.activeHideLocker.exitPos.x,
                        z: this.activeHideLocker.exitPos.z,
                      },
                      lookPos: {
                        x: this.activeHideLocker.worldPos.x,
                        z: this.activeHideLocker.worldPos.z,
                      },
                    }
                  : null;
              this.surgeonDirector.update({
                dt,
                elapsed: this.elapsed,
                zone: this.currentZone,
                playerPos: this.playerPos,
                playerLookDir: _surgeonLookDir,
                playerSprinting: this.playerSprinting,
                playerCrouching: this.isCrouching,
                playerHidden: Boolean(this.activeHideLocker) || this.isUnderCrawlCover(),
                playerInvisible: this.directorsPass,
                hideCompromised: this.hideSpotCompromised,
                activeLocker: lockerTarget,
                flashlightOn: this.flashlightOn,
                heavyTorchOn: this.heavyTorchOn,
                isSoftwareGl: this.isSoftwareGl,
                allowGhostShadow: this.isRealisticShadowsActive(),
                difficulty: this.settings.difficulty,
                onAttackHit: () => {
                  this.handleSurgeonAttackHit();
                },
                onNonLethalScare: () => {
                  this.handleSurgeonNonLethalScare();
                },
                onAlertSting: () => {
                  this.audio.playUiSound('surgeon_alert');
                },
                onDoorCheckCue: (enemyPos) => {
                  this.audio.playSpatialCue(
                    'surgeon_door_check',
                    { x: enemyPos.x, y: 1.4, z: enemyPos.z },
                    0.85
                  );
                },
                onOpenDoor: (door, enemyPos) => {
                  this.openDoorBySurgeon(door, enemyPos);
                },
                onFootstep: (enemyPos, volume) => {
                  const surf = this.resolveFloorSurface(enemyPos.x, enemyPos.z);
                  this.audio.playSurgeonFootstep(
                    surf,
                    { x: enemyPos.x, y: 0, z: enemyPos.z },
                    volume * 1.15
                  );
                },
                onHauntPhaseChange: (phase) => {
                  if (phase === 'warning') {
                    this.audio.playUiSound('haunt_warning');
                  } else if (phase === 'vanishing') {
                    this.audio.playUiSound('haunt_vanish');
                  }
                  this.emitHud();
                },
                onHumPulse: (enemyPos, intensity) => {
                  this.audio.playSpatialCue(
                    'surgeon_hum',
                    { x: enemyPos.x, y: 1.4, z: enemyPos.z },
                    intensity
                  );
                },
                onPeekGlitch: (enemyPos, intensity) => {
                  this.audio.playSpatialCue(
                    'static_pop',
                    { x: enemyPos.x, y: 1.5, z: enemyPos.z },
                    0.45 + intensity * 0.5
                  );
                },
              });
              this.hauntPhase = this.surgeonDirector.getHauntPhase();
              this.hauntWarningText = this.surgeonDirector.getWarningText();
              this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
              this.surgeonPeekGlitch = this.surgeonDirector.getInspectGlitchIntensity();
            } else {
              this.surgeonPeekGlitch = 0;
            }

            this.updateAudioBeds();

            this.raycastAccum += dt;
            if (this.raycastAccum >= 0.06) {
              this.raycastAccum = 0;
              this.updateInteractionRaycast();
            }
          }

          if (this.activeWhisperTimer > 0) {
            this.activeWhisperTimer -= dt;
            if (this.activeWhisperTimer <= 0) {
              this.activeWhisper = null;
              this.emitHud();
            }
          }
          if (this.cutBannerTimer > 0) {
            this.cutBannerTimer -= dt;
            if (this.cutBannerTimer <= 0) {
              this.cutBanner = null;
              this.emitHud();
            }
          }
          if (this.chapterCardTimer > 0) {
            this.chapterCardTimer -= dt;
            if (this.chapterCardTimer <= 0) {
              this.chapterCard = null;
              this.emitHud();
            }
          }
          if (this.onboardingStep >= 0) {
            this.onboardingStepTimer -= dt;
            if (this.onboardingStepTimer <= 0) {
              this.nextOnboardingTip();
            }
          }

          this.autosaveAccum += dt;
          if (this.autosaveAccum >= 15.0) {
            this.autosaveAccum = 0;
            this.scheduleIdleAutosave();
          }
        }
      }

      const shouldRender = !(this.isPlaying && this.isPaused) || this.needsPausedRender;

      if (shouldRender) {
        this.needsPausedRender = false;
        // Sony Betamovie Analog Shader Uniforms
        this.manualCutTear = Math.max(0, this.manualCutTear - dt * 0.45);
        const raw = this.isRawVisualsActive();
        let blackout = 0;
        if (this.zoneTransition) {
          const maxBlackout = raw ? 0.25 : this.settings.reducedFlash ? 0.55 : 1.0;
          if (this.zoneTransition.phase === 'out') {
            blackout =
              THREE.MathUtils.clamp(this.zoneTransition.timer / this.zoneTransition.durationOut, 0, 1) *
              maxBlackout;
          } else {
            blackout =
              (1 -
                THREE.MathUtils.clamp(
                  this.zoneTransition.timer / this.zoneTransition.durationIn,
                  0,
                  1
                )) *
              maxBlackout;
          }
        }
        const warningTear = this.hauntPhase === 'warning' ? 0.08 : 0;
        const proximityTear = this.surgeonProximity * 0.14;
        this.vhsPipeline.uniforms.uTime.value = this.elapsed % 3600;
        this.vhsPipeline.uniforms.uNightVision.value = this.nightVisionOn ? 1 : 0;
        this.vhsPipeline.uniforms.uZoom.value = this.zoomLevel;
        this.vhsPipeline.uniforms.uTrackingTear.value = raw
          ? 0
          : 0.025 +
            this.manualCutTear +
            warningTear +
            proximityTear +
            this.surgeonPeekGlitch * 0.42;
        this.vhsPipeline.uniforms.uSanityWarp.value = raw ? 0 : this.surgeonPeekGlitch * 0.16;
        this.vhsPipeline.uniforms.uFlash.value = 0;
        this.vhsPipeline.uniforms.uBlackout.value = blackout;
        this.vhsPipeline.uniforms.uLockerSlits.value = this.lockerSlitsBlend;

        this.syncPlayerLightShadows();
        if (raw) {
          this.renderer.setRenderTarget(null);
          this.renderer.render(this.scene, this.camera);
        } else {
          this.vhsPipeline.render(this.renderer, this.scene, this.camera);
        }
      }

      if (this.isPlaying && !this.isPaused) {
        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.16) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();
    this.exitPointerLock();
    this.surgeonDirector.dispose();
    if (this.currentZone) {
      this.currentZone.dispose();
    }
    if (this.envMapTex) {
      this.envMapTex.dispose();
    }
    this.textures.dispose();
    this.vhsPipeline.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
