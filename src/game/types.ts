export type ZoneId =
  | 'first_floor'
  | 'inpatient_wing'
  | 'forensic_wing'
  | 'second_floor'
  | 'mental_ward'
  | 'ward_01'
  | 'ward_02'
  | 'prison'
  | 'basement'
  | 'basement_service'
  | 'autopsy'
  | 'mortuary'
  | 'third_floor'
  | 'third_floor_quarters'
  | 'third_floor_solarium';

export type FloorSurface = 'gravel' | 'wood' | 'tile' | 'water' | 'concrete';

export type DifficultyMode = 'easy' | 'normal' | 'hard';

export type TouchControlMode = 'auto' | 'on' | 'off';

export type InteractableKind =
  | 'note'
  | 'diary_item'
  | 'door'
  | 'swing_door'
  | 'cell_gate'
  | 'elevator_door'
  | 'elevator_panel'
  | 'keypad'
  | 'breaker'
  | 'fuse_box'
  | 'lore_inspect'
  | 'light_switch'
  | 'generator'
  | 'hide_locker'
  | 'crucifix_pickup'
  | 'cupboard';

export type DiaryCategory = 'log' | 'map' | 'picture' | 'item';

export interface DiaryEntry {
  id: string;
  code: string;
  category: DiaryCategory;
  title: string;
  subtitle?: string;
  author?: string;
  date?: string;
  zone?: ZoneId;
  body: string[];
  /** Optional image asset path (used by 'map', 'picture', or 'item' entries). */
  imageUrl?: string;
  /** Optional short caption printed under an image or artifact plate. */
  caption?: string;
  clueHighlight?: string;
}

export interface ChapterCardData {
  number: string;
  title: string;
  subtitle: string;
}

export interface GameSettings {
  difficulty: DifficultyMode;
  touchControls: TouchControlMode;
  masterVolume: number;
  mouseSensitivity: number;
  vhsGrain: number;
  reducedFlash: boolean;
  showControlsHint: boolean;
  rawVisuals: boolean;
  realisticShadows: boolean;
}

export interface SaveData {
  zone: ZoneId | string;
  playerPos: [number, number, number];
  yaw: number;
  pitch: number;
  returnPos?: [number, number, number];
  returnYaw?: number;
  battery: number;
  spareCells: number;
  elapsedTapeSeconds: number;
  flashlightOn: boolean;
  heavyTorchOn?: boolean;
  nightVisionOn: boolean;
  collectedDiaryIds: string[];
  unlockedDoors: string[];
  solvedPuzzles: string[];
  visitedChapters: Array<ZoneId | string>;
  breakerState: [boolean, boolean, boolean];
  activeLightSwitches?: string[];
  generatorOn?: boolean;
  directorsPass: boolean;
  difficulty?: DifficultyMode;
  hasCrucifix?: boolean;
  crucifixHeld?: boolean;
  openedCupboards?: string[];
}

export interface OnboardingTipData {
  stepLabel: string;
  title: string;
  detail: string;
}

export interface HudSnapshot {
  isPlaying: boolean;
  isPaused: boolean;
  pointerLocked: boolean;
  zone: ZoneId;
  zoneTitle: string;
  areaLabel: string;
  battery: number;
  spareCells: number;
  flashlightOn: boolean;
  hasHeavyTorch: boolean;
  heavyTorchOn: boolean;
  nightVisionOn: boolean;
  lowLightWarning: boolean;
  directorsPass: boolean;
  rawVisuals: boolean;
  hardwareShadowsSupported: boolean;
  zoomLevel: number;
  stamina: number;
  elapsedTapeSeconds: number;
  targetPrompt: string | null;
  targetSubPrompt: string | null;
  objectiveWhisper: string;
  whisperText: string | null;
  collectedDiaryCount: number;
  totalDiaryCount: number;
  diaryCategoryCounts: Record<DiaryCategory, number>;
  cutBanner: string | null;
  prologueActive: boolean;
  prologueCaption: string | null;
  chapterCard: ChapterCardData | null;
  onboardingTip: OnboardingTipData | null;
  isReloadingBattery: boolean;
  batteryReloadProgress: number;
  difficulty: DifficultyMode;
  generatorOn: boolean;
  servicePowerOn: boolean;
  autopsyUnlocked: boolean;
  playerHits: number;
  maxPlayerHits: number;
  bloodVignette: number;
  isCrouching: boolean;
  isHiddenInLocker: boolean;
  hauntPhase: 'dormant' | 'warning' | 'appearing' | 'active' | 'vanishing';
  hauntWarningText: string | null;
  surgeonProximity: number;
  hasCrucifix: boolean;
  crucifixHeld: boolean;
  crucifixCooldown: number;
  crucifixBanishedTimer: number;
}

export type ActiveModal =
  | { type: 'none' }
  | { type: 'pause' }
  | { type: 'settings' }
  | { type: 'diary'; initialEntryId?: string; initialCategory?: DiaryCategory }
  | { type: 'keypad'; puzzleId: string; label: string; expectedCode: string; hint: string }
  | {
      type: 'breaker';
      puzzleId: string;
      title?: string;
      description?: string;
      solution?: [boolean, boolean, boolean];
      energizedLabel?: string;
      offlineLabel?: string;
    }
  | {
      type: 'elevator';
      elevatorKind: 'patient' | 'freight';
      currentZone: ZoneId;
    }
  | {
      type: 'complete';
      entriesFound: number;
      timeSeconds: number;
      doorsUnlocked: number;
    }
  | {
      type: 'game_over';
      cause: string;
    };
