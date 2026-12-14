import {
  ChapterCardData,
  DiaryCategory,
  DiaryEntry,
  DifficultyMode,
  GameSettings,
  TouchControlMode,
  ZoneId,
} from './types';

export const TOUCH_MODE_ORDER: TouchControlMode[] = ['auto', 'on', 'off'];

export function normalizeTouchControls(value: unknown): TouchControlMode {
  return value === 'on' || value === 'off' ? value : 'auto';
}

export const DIFFICULTY_ORDER: DifficultyMode[] = ['easy', 'normal', 'hard'];

export const DIFFICULTY_CONFIG: Record<
  DifficultyMode,
  {
    label: string;
    shortDesc: string;
    batteryDrainMult: number;
  }
> = {
  easy: {
    label: 'Relaxed',
    shortDesc: '0.6x battery drain · non-lethal scares, no game over',
    batteryDrainMult: 0.6,
  },
  normal: {
    label: 'Standard',
    shortDesc: '1.0x realistic Betamovie battery drain',
    batteryDrainMult: 1.0,
  },
  hard: {
    label: 'Extended',
    shortDesc: '1.5x brisk battery drain',
    batteryDrainMult: 1.5,
  },
};

export function normalizeDifficulty(value: unknown): DifficultyMode {
  return value === 'normal' || value === 'hard' ? value : 'easy';
}

export const STARTING_DIARY_IDS: readonly string[] = [];

export const ZONE_METADATA: Record<
  ZoneId,
  { title: string; subtitle: string; tapeMarker: string }
> = {
  first_floor: {
    title: 'Wretchwood State Hospital — First Floor (1F)',
    subtitle: 'Grand Lobby, Enclosed SE ER, Triage & Admissions, Outpatient Clinics & Utility Plant',
    tapeMarker: 'WSH-1984 // FLOOR 1F',
  },
  inpatient_wing: {
    title: 'Wretchwood State Hospital — Inpatient & Nursing Wing',
    subtitle: 'Standalone NW Wing · Rooms 1–12, Private Suites, Rehab, Family Lounge & Isolation',
    tapeMarker: 'WSH-1984 // INPATIENT',
  },
  forensic_wing: {
    title: 'Wretchwood State Hospital — Diagnostic & Forensic Spine',
    subtitle: 'Standalone Pavilion · Blood Bank/Stat Lab, Radiology, 8-Bed ICU, B1-East Freight Lift, Coroner & Detention',
    tapeMarker: 'WSH-1984 // DIAGNOSTIC',
  },
  second_floor: {
    title: 'Wretchwood State Hospital — Second Floor (2F)',
    subtitle: 'Hospital Chapel 208 & Office, Admin Archive, Freight Lift, Sleep/Neuro Suite 204, OB & Nursery, Surgical Vestibule & Nursing Admin 203',
    tapeMarker: 'WSH-1984 // FLOOR 2F',
  },
  mental_ward: {
    title: 'Wretchwood State Hospital — Mental & Maternity Psych Wing (2A/2B)',
    subtitle: 'Dayroom, ECT Suite, Ward 2A, Padded Seclusion 2B & Hydrotherapy',
    tapeMarker: 'WSH-1984 // PSYCH 2A/2B',
  },
  ward_01: {
    title: 'Wretchwood State Hospital — Ward 01 Male',
    subtitle: 'South-West Wing · 8-Bed Patient Bay & Tiled Washroom',
    tapeMarker: 'WSH-1984 // WARD 01',
  },
  ward_02: {
    title: 'Wretchwood State Hospital — Ward 02 Female & Bay 7',
    subtitle: 'South-East Wing · Female Inpatient Bay & Clinical Washroom',
    tapeMarker: 'WSH-1984 // WARD 02',
  },
  prison: {
    title: 'Wretchwood State Hospital — Detention Block',
    subtitle: 'North-West Wing · Cells 1–8, Control Booth & Sanatory Wing',
    tapeMarker: 'WSH-1984 // DETENTION',
  },
  autopsy: {
    title: 'Wretchwood State Hospital — 2F Surgery Suite (OR-1 & Room Z)',
    subtitle: 'Floor 2F Operating Room 1 · Anesthesia Prep & Observation Gallery',
    tapeMarker: 'WSH-1984 // 2F OR & ROOM Z',
  },
  mortuary: {
    title: 'Wretchwood State Hospital — Sub-Level Post-Mortem Annex',
    subtitle: 'Body Intake, Autopsy & Prepare, Mortuary 01 & Cold Storage',
    tapeMarker: 'WSH-1984 // POST-MORTEM',
  },
  basement: {
    title: 'Wretchwood State Hospital — Sub-Level B1-West Boiler & Lab',
    subtitle: 'Boiler Plant, Clinical Incinerator, Central Laundry & Basement Suite',
    tapeMarker: 'WSH-1984 // BASEMENT B1-W',
  },
  basement_service: {
    title: 'Wretchwood State Hospital — Sub-Level B1-East Supply & Freight',
    subtitle: 'Staff Freight Elevator · Central Supply, Microfilm Vault & Bulkhead Doors',
    tapeMarker: 'WSH-1984 // B1-EAST',
  },
  third_floor: {
    title: 'Wretchwood State Hospital — Third Floor (3F) Executive Penthouse',
    subtitle: 'Crimson Damask Rotunda, Executive Office & Quarters, Boardroom, Locked Storage 305, Medical Library & Machine Room',
    tapeMarker: 'WSH-1984 // FLOOR 3F',
  },
  third_floor_quarters: {
    title: 'Wretchwood State Hospital — 3F Resident Staff Quarters & Canteen',
    subtitle: 'Standalone West Wing · On-Call Bunk Rooms 301–304, Shared Bath, Physicians’ Lounge & Mess Hall',
    tapeMarker: 'WSH-1984 // 3F QUARTERS',
  },
  third_floor_solarium: {
    title: 'Wretchwood State Hospital — 3F Medical Auditorium, OT & Osteology Hall',
    subtitle: 'Standalone East Wing · Tiered Lecture Amphitheater, Occupational Therapy Studio, Osteology & Skeleton Hall & Roof Stair',
    tapeMarker: 'WSH-1984 // 3F AUDITORIUM',
  },
};

export const CHAPTER_CARDS: Record<ZoneId, ChapterCardData> = {
  first_floor: {
    number: '1984 // FLOOR 1F',
    title: 'Grand Lobby, Enclosed ER & Clinical Core',
    subtitle: 'Wretchwood State Hospital · Main Atrium, Outpatient Clinics & Utility Plant',
  },
  inpatient_wing: {
    number: '1984 // INPATIENT',
    title: 'Inpatient & Private Nursing Wing',
    subtitle: 'Rooms 1–12, Private Suites, Rehab Therapy, Family Lounge & Isolation',
  },
  forensic_wing: {
    number: '1984 // DIAGNOSTIC',
    title: 'Diagnostic, 8-Bed ICU & Forensic Spine',
    subtitle: 'Blood Bank/Stat Lab, Radiology, 8-Bed ICU, B1-East Freight Lift, Coroner & Detention',
  },
  second_floor: {
    number: 'Floor 2F',
    title: 'Hospital Chapel, Surgery & Admin',
    subtitle: 'Hospital Chapel 208 & Office, 2F Surgical Vestibule, Nursing Admin 203, Freight Lift, Suite 204 & OB/Nursery',
  },
  mental_ward: {
    number: 'Psych 2A/2B',
    title: 'Maternity & Seclusion Wing',
    subtitle: 'Dayroom, ECT Suite, Ward 2A, Padded Seclusion 2B & Hydrotherapy',
  },
  ward_01: {
    number: 'Ward 01',
    title: 'Ward 01 Male',
    subtitle: '8-Bed Clinical Bay & South-West Washroom',
  },
  ward_02: {
    number: 'Ward 02',
    title: 'Ward 02 Female',
    subtitle: 'Female Inpatient Bay & Clinical Washroom',
  },
  prison: {
    number: 'Detention',
    title: 'Detention Block',
    subtitle: 'Cells 1–8, Guard Control Booth & Sanatory Wing',
  },
  autopsy: {
    number: '2F Surgery',
    title: '2F Surgery Suite (OR-1 & Room Z)',
    subtitle: 'Floor 2F Operating Room 1 · Anesthesia Prep & Observation Gallery',
  },
  mortuary: {
    number: 'Post-Mortem Annex',
    title: 'Sub-Level Pathology & Mortuary',
    subtitle: 'Body Intake, Autopsy & Prepare, Mortuary 01 & Cold Storage',
  },
  basement: {
    number: 'Sub-Level B1-W',
    title: 'Boiler Plant & Sub-Level Lab',
    subtitle: 'Boiler Hall, Incinerator Alcove, Central Laundry & Basement Suite',
  },
  basement_service: {
    number: 'Sub-Level B1-E',
    title: 'Central Supply & Freight Annex',
    subtitle: 'Staff Freight Lift · Microfilm Vault & Sealed Bulkhead Corridor',
  },
  third_floor: {
    number: 'Floor 3F',
    title: 'Executive Penthouse & Institutional Wing',
    subtitle: 'Boardroom, Medical Library, Locked Storage 305, Executive Office & Machine Room',
  },
  third_floor_quarters: {
    number: '3F West Wing',
    title: 'Resident Staff Quarters & Canteen',
    subtitle: 'On-Call Bunk Rooms 301–304, Shared Bath, Physicians’ Lounge & Mess Hall',
  },
  third_floor_solarium: {
    number: '3F East Wing',
    title: 'Medical Auditorium, OT & Osteology Hall',
    subtitle: 'Tiered Lecture Amphitheater, Occupational Therapy Studio & Comparative Skeleton Hall',
  },
};

/**
 * Extensible 3D Diary Registry
 * ----------------------------
 * Add future collectible logs, maps, photographs, or physical artifacts here, then
 * spawn them anywhere in `worldBuilder.ts` via `addNoteProp(entry.id, ...)` or
 * `addDiaryCollectibleProp(entry.id, entry.category, entry.title, x, y, z, rotY)`.
 *
 * Categories supported automatically by `Diary3DModal`:
 *  - 'log'     : Written documents, case files, clinical charts, letters
 *  - 'map'     : Floor blueprints, route schematics, site plans (supports `imageUrl`)
 *  - 'picture' : Crime-scene or archival photographs (supports `imageUrl` + `caption`)
 *  - 'item'    : Keys, badges, artifacts, keepsakes inspected in the diary
 */
export const DIARY_ENTRIES: DiaryEntry[] = [];

export function findDiaryEntry(entryId: string): DiaryEntry | undefined {
  return DIARY_ENTRIES.find((entry) => entry.id === entryId);
}

export function getDiaryEntriesByCategory(
  collectedIds: ReadonlySet<string> | string[],
  category: DiaryCategory
): DiaryEntry[] {
  const idSet = collectedIds instanceof Set ? collectedIds : new Set(collectedIds);
  return DIARY_ENTRIES.filter((entry) => entry.category === category && idSet.has(entry.id));
}

export function getDiaryCategoryCounts(
  collectedIds: ReadonlySet<string> | string[]
): Record<DiaryCategory, number> {
  const idSet = collectedIds instanceof Set ? collectedIds : new Set(collectedIds);
  const counts: Record<DiaryCategory, number> = {
    log: 0,
    map: 0,
    picture: 0,
    item: 0,
  };
  for (const entry of DIARY_ENTRIES) {
    if (idSet.has(entry.id)) {
      counts[entry.category] += 1;
    }
  }
  return counts;
}

export const SAVE_STORAGE_KEY = 'wretchwood_state_hospital_save_v2';
export const SETTINGS_STORAGE_KEY = 'wretchwood_state_hospital_settings_v1';
export const DIRECTORS_PASS_STORAGE_KEY = 'wretchwood_directors_pass_v1';
export const DIRECTORS_PASS_CODE = 'paranormal';

export const DEFAULT_SETTINGS: GameSettings = {
  difficulty: 'easy',
  touchControls: 'auto',
  masterVolume: 0.85,
  mouseSensitivity: 1.0,
  vhsGrain: 0.55,
  reducedFlash: false,
  showControlsHint: true,
  rawVisuals: false,
  realisticShadows: false,
};
