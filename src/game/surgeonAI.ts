import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { DifficultyMode, ZoneId } from './types';
import { AabbCollider, BuiltZone, FlickerLight, SwingingDoor } from './worldBuilder';

export const SURGEON_MODEL_URL = '/assets/models/characters/Surgeon_Walking.fbx';
export const SURGEON_IDLE_URL = '/assets/models/characters/Surgeon_Idle.fbx';
export const SURGEON_FLOATING_URL = '/assets/models/characters/Surgeon_Floating.fbx';

export const PHASE1_SURGEON_ZONES = new Set<ZoneId>([
  'first_floor',
  'inpatient_wing',
  'ward_01',
  'ward_02',
  'forensic_wing',
]);

export type SurgeonHauntPhase = 'dormant' | 'warning' | 'appearing' | 'active' | 'vanishing';
export type SurgeonPose = 'walk' | 'idle' | 'floating';
export type SurgeonAIState =
  | 'patrol'
  | 'spot_delay'
  | 'investigate'
  | 'chase'
  | 'inspect_locker'
  | 'opening_door'
  | 'door_pause'
  | 'attack_cooldown';

export interface SurgeonLoadedAsset {
  root: THREE.Group;
  ghostLight: THREE.PointLight;
  walkClip: THREE.AnimationClip | null;
  idleClip: THREE.AnimationClip | null;
  floatingClip: THREE.AnimationClip | null;
  materials: THREE.Material[];
  baseOpacities: number[];
}

export interface SurgeonActiveLockerContext {
  id: string;
  worldPos: { x: number; z: number };
  standPos: { x: number; z: number };
  lookPos: { x: number; z: number };
}

export interface SurgeonTickContext {
  dt: number;
  elapsed: number;
  zone: BuiltZone;
  playerPos: THREE.Vector3;
  playerLookDir?: { x: number; z: number };
  playerSprinting: boolean;
  playerCrouching: boolean;
  playerHidden: boolean;
  playerInvisible?: boolean;
  hideCompromised: boolean;
  activeLocker?: SurgeonActiveLockerContext | null;
  flashlightOn: boolean;
  heavyTorchOn: boolean;
  isSoftwareGl?: boolean;
  allowGhostShadow?: boolean;
  difficulty: DifficultyMode;
  onAttackHit: (enemyPos: THREE.Vector3) => void;
  onNonLethalScare: (enemyPos: THREE.Vector3) => void;
  onAlertSting: (enemyPos: THREE.Vector3) => void;
  onDoorCheckCue: (enemyPos: THREE.Vector3) => void;
  onOpenDoor: (door: SwingingDoor, enemyPos: THREE.Vector3) => void;
  onFootstep: (enemyPos: THREE.Vector3, volume: number) => void;
  onHauntPhaseChange?: (phase: SurgeonHauntPhase, countdownSec: number) => void;
  onHumPulse?: (enemyPos: THREE.Vector3, intensity: number) => void;
  onPeekGlitch?: (enemyPos: THREE.Vector3, intensity: number) => void;
}

const CELL_SIZE = 0.4;
const ENEMY_COLLISION_RADIUS = 0.34;
const NAV_WALL_INFLATE = 0.28;
const MAX_ASTAR_EXPANSIONS = 750;
const PATH_RECALC_INTERVAL = 0.34;
const WARNING_DURATION = 10.0;
const FADE_TRANSITION_DURATION = 2.2;

const CURATED_PATROL_ANCHORS: Partial<Record<ZoneId, Array<[number, number]>>> = {
  first_floor: [
    [-5.5, 13.5],
    [5.5, 13.5],
    [-8.0, 7.2],
    [0.0, 7.2],
    [8.0, 7.2],
    [-12.0, -0.5],
    [0.0, -0.5],
    [12.0, -0.5],
    [-4.0, -9.0],
    [4.5, -9.0],
    [-16.5, -4.6],
    [8.7, -4.8],
    [18.2, -0.5],
  ],
  inpatient_wing: [
    [-16.5, -9.5],
    [-29.5, -13.7],
    [-21.0, -13.7],
    [-12.0, -13.7],
    [-12.2, -18.5],
    [-12.2, -26.5],
    [-12.2, -35.5],
    [-29.9, -18.5],
    [-29.9, -29.5],
  ],
  ward_01: [
    [8.0, -2.7],
    [0.0, -3.5],
    [-8.0, -2.5],
    [0.0, 3.5],
    [6.5, 3.5],
  ],
  ward_02: [
    [-8.0, -4.7],
    [0.0, -3.5],
    [8.0, -2.5],
    [0.0, 3.5],
    [-6.5, 3.5],
  ],
  forensic_wing: [
    [0.0, -3.0],
    [0.0, -10.5],
    [0.0, -19.5],
    [0.0, -28.5],
    [0.0, -37.5],
    [0.0, -47.5],
  ],
};

let surgeonAssetPromise: Promise<SurgeonLoadedAsset | null> | null = null;
let cachedSurgeonAsset: SurgeonLoadedAsset | null = null;

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function stripHorizontalRootMotion(clip: THREE.AnimationClip): THREE.AnimationClip {
  const cloned = clip.clone();
  for (const track of cloned.tracks) {
    const lower = track.name.toLowerCase();
    if (lower.endsWith('.position') && (lower.includes('hips') || lower.includes('root'))) {
      const vals = track.values;
      if (vals.length >= 3) {
        const baseX = vals[0];
        const baseZ = vals[2];
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = baseX;
          vals[i + 2] = baseZ;
        }
      }
    }
  }
  return cloned;
}

function disposeTemporaryFbxGroup(group: THREE.Object3D): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.dispose();
      }
    }
  });
}

function convertToLitStandardMaterial(mat: THREE.Material): THREE.Material {
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.roughness = Math.max(0.55, Math.min(0.88, mat.roughness || 0.78));
    mat.metalness = Math.min(0.16, mat.metalness || 0.08);
    mat.envMapIntensity = 0.65;
    mat.emissive = new THREE.Color(0x287864);
    mat.emissiveIntensity = 0.22;
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = Math.min(2, mat.map.anisotropy || 2);
    }
    mat.needsUpdate = true;
    return mat;
  }

  const phong = mat as THREE.MeshPhongMaterial;
  const std = new THREE.MeshStandardMaterial({
    name: mat.name,
    color: phong.color ? phong.color.clone().multiplyScalar(0.86) : new THREE.Color(0xcccccc),
    map: phong.map ?? null,
    normalMap: phong.normalMap ?? null,
    bumpMap: phong.bumpMap ?? null,
    bumpScale: phong.bumpScale ?? 1,
    alphaMap: phong.alphaMap ?? null,
    transparent: phong.transparent,
    opacity: phong.opacity,
    alphaTest: phong.alphaTest,
    side: phong.side,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.65,
    emissive: new THREE.Color(0x287864),
    emissiveIntensity: 0.22,
  });
  if (std.map) {
    std.map.colorSpace = THREE.SRGBColorSpace;
    std.map.anisotropy = 2;
  }
  mat.dispose();
  return std;
}

export function loadSurgeonModelOnce(): Promise<SurgeonLoadedAsset | null> {
  if (cachedSurgeonAsset) return Promise.resolve(cachedSurgeonAsset);
  if (surgeonAssetPromise) return surgeonAssetPromise;

  surgeonAssetPromise = (async (): Promise<SurgeonLoadedAsset | null> => {
    try {
      const loader = new FBXLoader();
      const [walkResult, idleResult, floatingResult] = await Promise.allSettled([
        loader.loadAsync(SURGEON_MODEL_URL),
        loader.loadAsync(SURGEON_IDLE_URL),
        loader.loadAsync(SURGEON_FLOATING_URL),
      ]);

      if (walkResult.status !== 'fulfilled' || !walkResult.value) {
        return null;
      }

      const raw = walkResult.value;
      const wrapper = new THREE.Group();
      wrapper.name = 'SurgeonEnemyRoot';
      wrapper.add(raw);

      raw.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(raw);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const targetHeight = 1.88;
      if (rawSize.y > 0.01) {
        const scale = targetHeight / rawSize.y;
        raw.scale.multiplyScalar(scale);
      }

      raw.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(raw);
      const center = scaledBox.getCenter(new THREE.Vector3());
      raw.position.x -= center.x;
      raw.position.z -= center.z;
      raw.position.y -= scaledBox.min.y;

      const matSet = new Set<THREE.Material>();
      wrapper.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = true;
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((m) => {
              const converted = convertToLitStandardMaterial(m);
              matSet.add(converted);
              return converted;
            });
          } else if (obj.material) {
            const converted = convertToLitStandardMaterial(obj.material);
            matSet.add(converted);
            obj.material = converted;
          }
        }
      });

      const materials = Array.from(matSet);
      const baseOpacities = materials.map((m) => (typeof m.opacity === 'number' && m.opacity > 0 ? m.opacity : 1));

      const walkClip =
        raw.animations && raw.animations.length > 0 ? stripHorizontalRootMotion(raw.animations[0]) : null;

      let idleClip: THREE.AnimationClip | null = null;
      if (idleResult.status === 'fulfilled' && idleResult.value) {
        const idleRaw = idleResult.value;
        if (idleRaw.animations && idleRaw.animations.length > 0) {
          idleClip = stripHorizontalRootMotion(idleRaw.animations[0]);
        }
        disposeTemporaryFbxGroup(idleRaw);
      }

      let floatingClip: THREE.AnimationClip | null = null;
      if (floatingResult.status === 'fulfilled' && floatingResult.value) {
        const floatingRaw = floatingResult.value;
        if (floatingRaw.animations && floatingRaw.animations.length > 0) {
          floatingClip = stripHorizontalRootMotion(floatingRaw.animations[0]);
        }
        disposeTemporaryFbxGroup(floatingRaw);
      }

      const ghostLight = new THREE.PointLight(0x74f7d4, 0, 6.4, 1.85);
      ghostLight.castShadow = false;
      ghostLight.position.set(0, 1.35, 0.04);
      ghostLight.shadow.mapSize.set(256, 256);
      ghostLight.shadow.camera.near = 0.22;
      ghostLight.shadow.camera.far = 6.6;
      ghostLight.shadow.bias = -0.0022;
      ghostLight.shadow.normalBias = 0.032;
      wrapper.add(ghostLight);

      cachedSurgeonAsset = {
        root: wrapper,
        ghostLight,
        walkClip,
        idleClip,
        floatingClip,
        materials,
        baseOpacities,
      };
      return cachedSurgeonAsset;
    } catch {
      return null;
    }
  })();

  return surgeonAssetPromise;
}

// ============================================================================
// Pre-baked 0.4m Zone NavGrid & Zero-Allocation A* Pathfinding
// ============================================================================

export class ZoneNavGrid {
  public readonly minX: number;
  public readonly minZ: number;
  public readonly cols: number;
  public readonly rows: number;
  /** 0 = interior walkable, 1 = static obstacle/wall, 2 = exterior void */
  public readonly cells: Uint8Array;
  public readonly patrolPoints: Array<{ x: number; z: number }>;

  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly parent: Int32Array;
  private readonly closedStamp: Uint32Array;
  private readonly openStamp: Uint32Array;
  private readonly heap: Int32Array;
  private stampId = 1;

  constructor(zone: BuiltZone) {
    let x0 = zone.spawnPos.x - 10;
    let x1 = zone.spawnPos.x + 10;
    let z0 = zone.spawnPos.z - 10;
    let z1 = zone.spawnPos.z + 10;
    for (const c of zone.colliders) {
      if (c.minX < x0) x0 = c.minX;
      if (c.maxX > x1) x1 = c.maxX;
      if (c.minZ < z0) z0 = c.minZ;
      if (c.maxZ > z1) z1 = c.maxZ;
    }
    this.minX = Math.floor(x0 - 1.5);
    this.minZ = Math.floor(z0 - 1.5);
    const maxX = Math.ceil(x1 + 1.5);
    const maxZ = Math.ceil(z1 + 1.5);

    this.cols = Math.max(8, Math.ceil((maxX - this.minX) / CELL_SIZE));
    this.rows = Math.max(8, Math.ceil((maxZ - this.minZ) / CELL_SIZE));
    const total = this.cols * this.rows;

    this.cells = new Uint8Array(total);
    this.cells.fill(2);

    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.parent = new Int32Array(total);
    this.closedStamp = new Uint32Array(total);
    this.openStamp = new Uint32Array(total);
    this.heap = new Int32Array(total);

    for (let r = 0; r < this.rows; r += 1) {
      const wz = this.minZ + (r + 0.5) * CELL_SIZE;
      for (let c = 0; c < this.cols; c += 1) {
        const wx = this.minX + (c + 0.5) * CELL_SIZE;
        this.cells[r * this.cols + c] = 3;
        for (const col of zone.colliders) {
          if (!col.active) continue;
          const pad = col.isWall ? NAV_WALL_INFLATE : ENEMY_COLLISION_RADIUS;
          if (
            wx >= col.minX - pad &&
            wx <= col.maxX + pad &&
            wz >= col.minZ - pad &&
            wz <= col.maxZ + pad
          ) {
            this.cells[r * this.cols + c] = 1;
            break;
          }
        }
      }
    }

    const startIdx = this.findNearestCellWithStates(zone.spawnPos.x, zone.spawnPos.z, 3);
    if (startIdx >= 0) {
      const queue = this.heap;
      let head = 0;
      let tail = 0;
      this.cells[startIdx] = 0;
      queue[tail++] = startIdx;
      while (head < tail) {
        const cur = queue[head++];
        const cr = Math.floor(cur / this.cols);
        const cc = cur - cr * this.cols;
        const neighbors = [
          cr > 0 ? cur - this.cols : -1,
          cr + 1 < this.rows ? cur + this.cols : -1,
          cc > 0 ? cur - 1 : -1,
          cc + 1 < this.cols ? cur + 1 : -1,
        ];
        for (const nb of neighbors) {
          if (nb >= 0 && this.cells[nb] === 3) {
            this.cells[nb] = 0;
            queue[tail++] = nb;
          }
        }
      }
    }

    for (let i = 0; i < total; i += 1) {
      if (this.cells[i] === 3) this.cells[i] = 2;
    }

    const rawAnchors = CURATED_PATROL_ANCHORS[zone.zoneId] ?? [];
    const snapped: Array<{ x: number; z: number }> = [];
    for (const [ax, az] of rawAnchors) {
      const idx = this.findNearestCellWithStates(ax, az, 0);
      if (idx >= 0) {
        const pt = this.cellCenter(idx);
        if (!snapped.some((p) => Math.hypot(p.x - pt.x, p.z - pt.z) < 2.2)) {
          snapped.push(pt);
        }
      }
    }
    if (snapped.length === 0) {
      snapped.push({ x: zone.spawnPos.x, z: zone.spawnPos.z });
    }
    this.patrolPoints = snapped;
  }

  public worldToCell(wx: number, wz: number): { c: number; r: number; idx: number } {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((wx - this.minX) / CELL_SIZE)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((wz - this.minZ) / CELL_SIZE)));
    return { c, r, idx: r * this.cols + c };
  }

  public cellCenter(idx: number): { x: number; z: number } {
    const r = Math.floor(idx / this.cols);
    const c = idx - r * this.cols;
    return {
      x: this.minX + (c + 0.5) * CELL_SIZE,
      z: this.minZ + (r + 0.5) * CELL_SIZE,
    };
  }

  private findNearestCellWithStates(wx: number, wz: number, targetState: number): number {
    const { c: c0, r: r0 } = this.worldToCell(wx, wz);
    const idx0 = r0 * this.cols + c0;
    if (this.cells[idx0] === targetState) return idx0;

    for (let rad = 1; rad <= 10; rad += 1) {
      for (let dr = -rad; dr <= rad; dr += 1) {
        for (let dc = -rad; dc <= rad; dc += 1) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) continue;
          const idx = r * this.cols + c;
          if (this.cells[idx] === targetState) return idx;
        }
      }
    }
    return -1;
  }

  private isDoorBlockingCell(
    wx: number,
    wz: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors: boolean
  ): boolean {
    const pad = 0.24;
    for (const d of doors) {
      if (d.isOpen || Math.abs(d.currentAngle) >= 0.45) continue;
      if (allowUnlockedClosedDoors && !d.locked && !d.permanentlyLocked) continue;
      const col = d.collider;
      if (
        wx >= col.minX - pad &&
        wx <= col.maxX + pad &&
        wz >= col.minZ - pad &&
        wz <= col.maxZ + pad
      ) {
        return true;
      }
    }
    if (!allowUnlockedClosedDoors) {
      for (const c of colliders) {
        if (!c.active || !c.isDoor) continue;
        if (
          wx >= c.minX - pad &&
          wx <= c.maxX + pad &&
          wz >= c.minZ - pad &&
          wz <= c.maxZ + pad
        ) {
          return true;
        }
      }
    }
    return false;
  }

  public isCellPassable(
    idx: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors = false
  ): boolean {
    if (this.cells[idx] !== 0) return false;
    const { x, z } = this.cellCenter(idx);
    return !this.isDoorBlockingCell(x, z, doors, colliders, allowUnlockedClosedDoors);
  }

  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors = false
  ): Array<{ x: number; z: number }> | null {
    const startIdx = this.findNearestCellWithStates(startX, startZ, 0);
    const goalIdx = this.findNearestCellWithStates(goalX, goalZ, 0);
    if (startIdx < 0 || goalIdx < 0) return null;
    if (startIdx === goalIdx) return [{ x: goalX, z: goalZ }];

    this.stampId += 1;
    if (this.stampId >= 0xffffff00) {
      this.closedStamp.fill(0);
      this.openStamp.fill(0);
      this.stampId = 1;
    }
    const stamp = this.stampId;

    const goalR = Math.floor(goalIdx / this.cols);
    const goalC = goalIdx - goalR * this.cols;

    let heapSize = 0;
    const pushHeap = (node: number) => {
      let i = heapSize++;
      this.heap[i] = node;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.fScore[this.heap[p]] <= this.fScore[this.heap[i]]) break;
        const tmp = this.heap[p];
        this.heap[p] = this.heap[i];
        this.heap[i] = tmp;
        i = p;
      }
    };
    const popHeap = (): number => {
      const top = this.heap[0];
      const last = this.heap[--heapSize];
      if (heapSize > 0) {
        this.heap[0] = last;
        let i = 0;
        while (true) {
          const l = i * 2 + 1;
          const r = l + 1;
          let smallest = i;
          if (l < heapSize && this.fScore[this.heap[l]] < this.fScore[this.heap[smallest]]) {
            smallest = l;
          }
          if (r < heapSize && this.fScore[this.heap[r]] < this.fScore[this.heap[smallest]]) {
            smallest = r;
          }
          if (smallest === i) break;
          const tmp = this.heap[i];
          this.heap[i] = this.heap[smallest];
          this.heap[smallest] = tmp;
          i = smallest;
        }
      }
      return top;
    };

    const startR = Math.floor(startIdx / this.cols);
    const startC = startIdx - startR * this.cols;
    this.gScore[startIdx] = 0;
    this.fScore[startIdx] = Math.hypot(goalC - startC, goalR - startR);
    this.parent[startIdx] = -1;
    this.openStamp[startIdx] = stamp;
    pushHeap(startIdx);

    let expansions = 0;
    let found = false;
    let bestNode = startIdx;
    let bestHeur = this.fScore[startIdx];

    const dirs: Array<[number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    while (heapSize > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
      const cur = popHeap();
      if (this.closedStamp[cur] === stamp) continue;
      this.closedStamp[cur] = stamp;
      expansions += 1;

      if (cur === goalIdx) {
        found = true;
        bestNode = cur;
        break;
      }

      const cr = Math.floor(cur / this.cols);
      const cc = cur - cr * this.cols;
      const curH = Math.hypot(goalC - cc, goalR - cr);
      if (curH < bestHeur) {
        bestHeur = curH;
        bestNode = cur;
      }

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const nIdx = nr * this.cols + nc;
        if (this.closedStamp[nIdx] === stamp) continue;
        if (!this.isCellPassable(nIdx, doors, colliders, allowUnlockedClosedDoors)) continue;

        if (dc !== 0 && dr !== 0) {
          const adj1 = cr * this.cols + nc;
          const adj2 = nr * this.cols + cc;
          if (
            !this.isCellPassable(adj1, doors, colliders, allowUnlockedClosedDoors) ||
            !this.isCellPassable(adj2, doors, colliders, allowUnlockedClosedDoors)
          ) {
            continue;
          }
        }

        const tentativeG = this.gScore[cur] + cost;
        if (this.openStamp[nIdx] !== stamp || tentativeG < this.gScore[nIdx]) {
          this.parent[nIdx] = cur;
          this.gScore[nIdx] = tentativeG;
          this.fScore[nIdx] = tentativeG + Math.hypot(goalC - nc, goalR - nr) * 1.05;
          this.openStamp[nIdx] = stamp;
          pushHeap(nIdx);
        }
      }
    }

    if (!found && bestNode === startIdx) {
      return null;
    }
    if (!found && !allowUnlockedClosedDoors) {
      return null;
    }

    const rawPath: Array<{ x: number; z: number }> = [];
    let trace = found ? goalIdx : bestNode;
    while (trace >= 0 && trace !== startIdx) {
      rawPath.push(this.cellCenter(trace));
      trace = this.parent[trace];
    }
    rawPath.reverse();
    if (found && rawPath.length > 0) {
      rawPath[rawPath.length - 1] = { x: goalX, z: goalZ };
    }
    return this.smoothPath(startX, startZ, rawPath, doors, colliders, allowUnlockedClosedDoors);
  }

  private hasWalkClearSegment(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors: boolean
  ): boolean {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(2, Math.ceil(dist / (CELL_SIZE * 0.65)));
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sz = z1 + (z2 - z1) * t;
      const { idx } = this.worldToCell(sx, sz);
      if (!this.isCellPassable(idx, doors, colliders, allowUnlockedClosedDoors)) return false;
    }
    return true;
  }

  private smoothPath(
    startX: number,
    startZ: number,
    raw: Array<{ x: number; z: number }>,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors: boolean
  ): Array<{ x: number; z: number }> {
    if (raw.length <= 2) return raw;
    const out: Array<{ x: number; z: number }> = [];
    let anchorX = startX;
    let anchorZ = startZ;
    let i = 0;
    while (i < raw.length) {
      let furthest = i;
      for (let j = raw.length - 1; j > i; j -= 1) {
        if (
          this.hasWalkClearSegment(
            anchorX,
            anchorZ,
            raw[j].x,
            raw[j].z,
            doors,
            colliders,
            allowUnlockedClosedDoors
          )
        ) {
          furthest = j;
          break;
        }
      }
      out.push(raw[furthest]);
      anchorX = raw[furthest].x;
      anchorZ = raw[furthest].z;
      i = furthest + 1;
    }
    return out;
  }
}

// ============================================================================
// 2D Geometry, Line-of-Sight & Light Stealth Evaluation
// ============================================================================

function segmentIntersectsAabb2D(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (!clip(-dx, x1 - minX)) return false;
  if (!clip(dx, maxX - x1)) return false;
  if (!clip(-dz, z1 - minZ)) return false;
  if (!clip(dz, maxZ - z1)) return false;
  return t0 <= t1;
}

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-8) return false;
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function segmentBlockedByDoorLeaf(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  door: SwingingDoor
): boolean {
  if (door.isOpen || Math.abs(door.currentAngle) >= 0.65) return false;
  const len = Math.max(0.1, door.leafWidth);
  const checkLeaf = (px: number, pz: number, theta: number): boolean => {
    const ex = px + Math.cos(theta) * len;
    const ez = pz - Math.sin(theta) * len;
    return segmentsIntersect2D(x1, z1, x2, z2, px, pz, ex, ez);
  };
  if (checkLeaf(door.pivot.position.x, door.pivot.position.z, door.baseRotY + door.currentAngle)) {
    return true;
  }
  if (door.secondPivot && door.secondBaseRotY !== undefined) {
    if (checkLeaf(door.secondPivot.position.x, door.secondPivot.position.z, door.secondBaseRotY - door.currentAngle)) {
      return true;
    }
  }
  return false;
}

export function findFirstClosedDoorAlongSegment(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  doors: SwingingDoor[]
): SwingingDoor | null {
  let closestDoor: SwingingDoor | null = null;
  let closestDist = Infinity;
  for (const d of doors) {
    if (d.isOpen || Math.abs(d.currentAngle) >= 0.55) continue;
    if (segmentBlockedByDoorLeaf(x1, z1, x2, z2, d)) {
      const dist = Math.hypot(d.worldPos.x - x1, d.worldPos.z - z1);
      if (dist < closestDist) {
        closestDist = dist;
        closestDoor = d;
      }
    }
  }
  return closestDoor;
}

export function hasEnemyLineOfSight(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  colliders: AabbCollider[],
  doors: SwingingDoor[]
): boolean {
  for (const c of colliders) {
    if (!c.active || (!c.isWall && !c.isDoor)) continue;
    if (segmentIntersectsAabb2D(x1, z1, x2, z2, c.minX, c.maxX, c.minZ, c.maxZ)) {
      return false;
    }
  }
  for (const d of doors) {
    if (segmentBlockedByDoorLeaf(x1, z1, x2, z2, d)) {
      return false;
    }
  }
  return true;
}

function isPlayerInLitRoomLight(
  px: number,
  pz: number,
  lights: FlickerLight[]
): boolean {
  for (const fl of lights) {
    if (!fl.active || fl.isExterior || fl.currentIntensity <= 1.35) continue;
    if (fl.roomBounds && fl.roomBounds.length > 0) {
      for (const b of fl.roomBounds) {
        if (px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ) {
          return true;
        }
      }
    } else {
      const dx = px - fl.position.x;
      const dz = pz - fl.position.z;
      const effRange = Math.min(7.5, fl.distance * 0.68);
      if (dx * dx + dz * dz <= effRange * effRange) {
        return true;
      }
    }
  }
  return false;
}

function closestPointOnSegment2D(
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

function findBlockingDoorForEnemy(
  x: number,
  z: number,
  doors: SwingingDoor[]
): SwingingDoor | null {
  const minDist = ENEMY_COLLISION_RADIUS + 0.06;
  for (const d of doors) {
    if (d.isOpen && Math.abs(d.currentAngle) >= 0.75) continue;
    const len = Math.max(0.1, d.leafWidth);
    const check = (px: number, pz: number, theta: number): boolean => {
      const ex = px + Math.cos(theta) * len;
      const ez = pz - Math.sin(theta) * len;
      return closestPointOnSegment2D(x, z, px, pz, ex, ez).dist < minDist;
    };
    if (check(d.pivot.position.x, d.pivot.position.z, d.baseRotY + d.currentAngle)) return d;
    if (d.secondPivot && doorSecondReady(d)) {
      if (check(d.secondPivot.position.x, d.secondPivot.position.z, (d.secondBaseRotY ?? 0) - d.currentAngle)) {
        return d;
      }
    }
  }
  return null;
}

function doorSecondReady(d: SwingingDoor): boolean {
  return Boolean(d.secondPivot && d.secondBaseRotY !== undefined);
}

function isEnemyPosBlocked(
  x: number,
  z: number,
  colliders: AabbCollider[],
  doors: SwingingDoor[]
): { blocked: boolean; door: SwingingDoor | null } {
  const r = ENEMY_COLLISION_RADIUS;
  for (const c of colliders) {
    if (!c.active) continue;
    if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
      return { blocked: true, door: null };
    }
  }
  const hitDoor = findBlockingDoorForEnemy(x, z, doors);
  if (hitDoor) {
    return { blocked: true, door: hitDoor };
  }
  return { blocked: false, door: null };
}

// ============================================================================
// Phase 1 Surgeon Director: Haunt Cycle, 3-Pose Crossfading, Lockers & Doors
// ============================================================================

export class SurgeonDirector {
  private asset: SurgeonLoadedAsset | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private walkAction: THREE.AnimationAction | null = null;
  private idleAction: THREE.AnimationAction | null = null;
  private floatingAction: THREE.AnimationAction | null = null;
  private currentPose: SurgeonPose | null = null;
  private attachedRoot: THREE.Object3D | null = null;

  private activeZoneId: ZoneId | null = null;
  private navCache = new Map<ZoneId, ZoneNavGrid>();
  private navGrid: ZoneNavGrid | null = null;
  private lastDifficulty: DifficultyMode = 'normal';

  public hauntPhase: SurgeonHauntPhase = 'dormant';
  public state: SurgeonAIState = 'patrol';
  public readonly position = new THREE.Vector3(0, 0, 0);
  public yaw = 0;

  private phaseTimer = 140;
  private banishDormantOverride = 0;
  private chaseExtensionUsed = 0;
  private modelOpacity = 0;
  private hoverY = 0;
  private lastWarningSec = -1;
  private humCooldown = 0;

  private waypoints: Array<{ x: number; z: number }> = [];
  private waypointIdx = 0;
  private pathTimer = 0;
  private patrolPauseTimer = 0;
  private spotDelayTimer = 0;
  private doorPauseTimer = 0;
  private attackCooldownTimer = 0;
  private investigateTimer = 0;
  private sightMemoryTimer = 0;
  private stepDistAccum = 0;
  private mixerAccum = 0;
  private alertCooldown = 0;
  private stuckTimer = 0;
  private pendingDoor: SwingingDoor | null = null;
  private postDoorState: 'patrol' | 'investigate' | 'chase' | 'inspect_locker' = 'patrol';
  private lastMovedCheckPos = new THREE.Vector2();
  private targetPos = new THREE.Vector2();
  private lastBlockedDoorPos: { x: number; z: number } | null = null;
  private currentlySpottedFlag = false;
  private lockerInspectCooldown = 0;
  private lockerInspectedInHaunt = false;
  private inspectSubPhase: 'approach' | 'stare' = 'approach';
  private inspectTimer = 0;
  private inspectLockerTarget: SurgeonActiveLockerContext | null = null;
  private peekGlitchIntensity = 0;
  private peekGlitchCueCooldown = 0;
  private lastShadowAllowed = true;
  private lastAppliedMeshShadow: boolean | null = null;
  private lastHasPlayerLos = false;
  private lastDistToPlayer = Infinity;
  private lastElapsed = 0;

  public isLoaded(): boolean {
    return this.asset !== null;
  }

  public getHauntPhase(): SurgeonHauntPhase {
    return this.hauntPhase;
  }

  public getPhaseRemaining(): number {
    return Math.max(0, this.phaseTimer);
  }

  public getInspectGlitchIntensity(): number {
    if (
      this.hauntPhase === 'active' &&
      this.state === 'inspect_locker' &&
      this.inspectSubPhase === 'stare'
    ) {
      return this.peekGlitchIntensity;
    }
    return 0;
  }

  public getWarningText(): string | null {
    if (this.hauntPhase !== 'warning') return null;
    const secs = Math.max(1, Math.ceil(this.phaseTimer));
    return `ANOMALY BREACH IMMINENT — SEEK SHELTER (${secs}s)`;
  }

  public isActiveInScene(): boolean {
    return (
      Boolean(this.activeZoneId) &&
      (this.hauntPhase === 'appearing' || this.hauntPhase === 'active' || this.hauntPhase === 'vanishing')
    );
  }

  public isPlayerCurrentlySpotted(): boolean {
    return (
      this.hauntPhase === 'active' &&
      (this.currentlySpottedFlag || this.state === 'chase' || this.state === 'spot_delay')
    );
  }

  public getProximityTo(pos: THREE.Vector3): number {
    if (!this.isActiveInScene()) return 0;
    const d = Math.hypot(pos.x - this.position.x, pos.z - this.position.z);
    if (d >= 18.0) return 0;
    const raw = Math.max(0, Math.min(1, (18.0 - d) / (18.0 - 2.4)));
    return raw * Math.max(0.25, this.modelOpacity);
  }

  private rollDormantDuration(difficulty: DifficultyMode): number {
    if (difficulty === 'hard') {
      return 95 + Math.random() * 45;
    }
    if (difficulty === 'easy') {
      return 180 + Math.random() * 40;
    }
    return 120 + Math.random() * 60;
  }

  private rollActiveDuration(difficulty: DifficultyMode): number {
    return difficulty === 'easy' ? 30 : 45;
  }

  private setupMixerActions(loaded: SurgeonLoadedAsset): void {
    if (this.mixer) return;
    this.mixer = new THREE.AnimationMixer(loaded.root);
    if (loaded.walkClip) {
      this.walkAction = this.mixer.clipAction(loaded.walkClip);
      this.walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (loaded.idleClip) {
      this.idleAction = this.mixer.clipAction(loaded.idleClip);
      this.idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (loaded.floatingClip) {
      this.floatingAction = this.mixer.clipAction(loaded.floatingClip);
      this.floatingAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    this.currentPose = null;
    this.setPose('floating', 0.01);
  }

  private getActionForPose(pose: SurgeonPose): THREE.AnimationAction | null {
    if (pose === 'idle') return this.idleAction ?? this.walkAction;
    if (pose === 'floating') return this.floatingAction ?? this.idleAction ?? this.walkAction;
    return this.walkAction ?? this.idleAction;
  }

  private setPose(nextPose: SurgeonPose, fadeDur = 0.28): void {
    if (!this.mixer) return;
    const nextAction = this.getActionForPose(nextPose);
    if (!nextAction) return;

    if (this.currentPose === nextPose && nextAction.isRunning()) {
      return;
    }

    const prevAction = this.currentPose ? this.getActionForPose(this.currentPose) : null;
    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, Math.max(0.05, fadeDur), true);
    }
    this.currentPose = nextPose;
  }

  private updateGhostGlow(): void {
    if (!this.asset) return;
    const isFloating = this.hauntPhase === 'appearing' || this.hauntPhase === 'vanishing';
    const isTense =
      this.state === 'chase' || this.state === 'spot_delay' || this.state === 'inspect_locker';
    const activeAlpha = this.isActiveInScene() ? this.modelOpacity : 0;
    const glitch = this.getInspectGlitchIntensity();

    const pulse = isTense
      ? 0.86 + Math.sin(this.lastElapsed * 7.2) * 0.14
      : isFloating
        ? 0.88 + Math.sin(this.lastElapsed * 5.2) * 0.12
        : 0.90 + Math.sin(this.lastElapsed * 2.8) * 0.10;

    // On software WebGL without shadow maps, suppress wall-bleed when separated from player by walls
    const occlusionScale = !this.lastShadowAllowed && !this.lastHasPlayerLos ? 0.08 : 1.0;
    const glitchStrobe =
      glitch > 0.01 ? 0.6 + glitch * 1.15 * (0.5 + 0.5 * Math.sin(this.lastElapsed * 44.0)) : 1.0;

    const baseLight = isFloating ? 3.5 : isTense ? 3.2 : 2.55;
    // Avoid 6-pass PointLight cubemap shadow rendering; Surgeon mesh casts shadows from flashlight & ceiling lights
    this.asset.ghostLight.castShadow = false;
    this.asset.ghostLight.intensity = baseLight * activeAlpha * pulse * occlusionScale * glitchStrobe;
    this.asset.ghostLight.color.setHex(
      glitch > 0.52 ? 0xbafff4 : isFloating ? 0x8cfbe4 : isTense ? 0x62f2c6 : 0x74f7d4
    );

    const emissiveStrength =
      ((isFloating ? 0.42 : isTense ? 0.34 : 0.22) + glitch * 0.48) * activeAlpha * pulse;
    const glitchOpacityScale =
      glitch > 0.52 ? 0.55 + 0.42 * Math.abs(Math.cos(Math.floor(this.lastElapsed * 32) * 17.0)) : 1.0;
    for (let i = 0; i < this.asset.materials.length; i += 1) {
      const mat = this.asset.materials[i];
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.emissiveIntensity = emissiveStrength;
      }
      if (this.hauntPhase === 'active') {
        const base = this.asset.baseOpacities[i] ?? 1;
        mat.opacity = base * this.modelOpacity * glitchOpacityScale;
        const needsTransparent = mat.opacity < 0.995;
        if (mat.transparent !== needsTransparent) {
          mat.transparent = needsTransparent;
          mat.depthWrite = !needsTransparent;
          mat.needsUpdate = true;
        }
      }
    }
  }

  private applyModelOpacity(alpha: number): void {
    if (!this.asset) return;
    const clamped = Math.max(0, Math.min(1, alpha));
    this.modelOpacity = clamped;
    const isTranslucent = clamped < 0.995;
    for (let i = 0; i < this.asset.materials.length; i += 1) {
      const mat = this.asset.materials[i];
      const base = this.asset.baseOpacities[i] ?? 1;
      mat.opacity = base * clamped;
      if (mat.transparent !== isTranslucent) {
        mat.transparent = isTranslucent;
        mat.depthWrite = !isTranslucent;
        mat.needsUpdate = true;
      }
    }
    this.updateGhostGlow();
  }

  public preload(): void {
    void loadSurgeonModelOnce().then((loaded) => {
      if (!loaded) return;
      this.asset = loaded;
      this.setupMixerActions(loaded);
      this.applyModelOpacity(this.modelOpacity);
      if (
        this.activeZoneId &&
        PHASE1_SURGEON_ZONES.has(this.activeZoneId) &&
        this.attachedRoot &&
        this.isActiveInScene()
      ) {
        if (loaded.root.parent !== this.attachedRoot) {
          this.attachedRoot.add(loaded.root);
        }
        loaded.root.visible = true;
        loaded.root.position.set(this.position.x, this.position.y + this.hoverY, this.position.z);
        loaded.root.rotation.y = this.yaw;
      } else {
        loaded.root.visible = false;
      }
    });
  }

  public onZoneLoaded(
    zone: BuiltZone,
    scene: THREE.Scene,
    playerPos: THREE.Vector3,
    difficulty: DifficultyMode = this.lastDifficulty
  ): void {
    this.lastDifficulty = difficulty;
    if (!PHASE1_SURGEON_ZONES.has(zone.zoneId)) {
      this.activeZoneId = null;
      this.navGrid = null;
      this.currentlySpottedFlag = false;
      this.detachFromScene();
      return;
    }

    this.preload();
    this.activeZoneId = zone.zoneId;
    this.attachedRoot = scene;

    let grid = this.navCache.get(zone.zoneId);
    if (!grid) {
      grid = new ZoneNavGrid(zone);
      this.navCache.set(zone.zoneId, grid);
    }
    this.navGrid = grid;

    // Entering or transitioning zones keeps the player in safe dormant exploration first
    this.enterDormant(difficulty, Math.max(40, this.rollDormantDuration(difficulty) * 0.72), playerPos, zone);
  }

  private enterDormant(
    difficulty: DifficultyMode,
    durationSec?: number,
    playerPos?: THREE.Vector3,
    zone?: BuiltZone
  ): void {
    this.hauntPhase = 'dormant';
    this.state = 'patrol';
    this.banishDormantOverride = 0;
    this.phaseTimer = durationSec ?? this.rollDormantDuration(difficulty);
    this.chaseExtensionUsed = 0;
    this.hoverY = 0;
    this.lastWarningSec = -1;
    this.humCooldown = 0;
    this.waypoints = [];
    this.waypointIdx = 0;
    this.pathTimer = 0;
    this.patrolPauseTimer = 0;
    this.spotDelayTimer = 0;
    this.doorPauseTimer = 0;
    this.attackCooldownTimer = 0;
    this.investigateTimer = 0;
    this.sightMemoryTimer = 0;
    this.stuckTimer = 0;
    this.pendingDoor = null;
    this.lastBlockedDoorPos = null;
    this.currentlySpottedFlag = false;
    this.lockerInspectCooldown = 0;
    this.lockerInspectedInHaunt = false;
    this.inspectSubPhase = 'approach';
    this.inspectTimer = 0;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.applyModelOpacity(0);

    if (zone && playerPos && this.navGrid) {
      this.placeAtSafePatrolSpot(zone, playerPos, 18.0);
    }

    if (this.asset) {
      this.asset.root.visible = false;
      if (this.asset.root.parent) {
        this.asset.root.parent.remove(this.asset.root);
      }
    }
  }

  public detachFromScene(): void {
    this.attachedRoot = null;
    this.currentlySpottedFlag = false;
    if (this.asset) {
      this.asset.ghostLight.intensity = 0;
      this.asset.root.visible = false;
      if (this.asset.root.parent) {
        this.asset.root.parent.remove(this.asset.root);
      }
    }
  }

  public resetToSafeDistance(
    zone: BuiltZone,
    playerPos: THREE.Vector3,
    difficulty: DifficultyMode = this.lastDifficulty
  ): void {
    this.lastDifficulty = difficulty;
    if (!this.navGrid || !PHASE1_SURGEON_ZONES.has(zone.zoneId)) return;
    this.enterDormant(difficulty, this.rollDormantDuration(difficulty), playerPos, zone);
  }

  public banishByCrucifix(
    zone: BuiltZone,
    playerPos: THREE.Vector3,
    lookDir: { x: number; z: number },
    minDormantSec = 68
  ): 'banished_active' | 'suppressed_warning' | 'no_target' {
    if (!this.navGrid || !PHASE1_SURGEON_ZONES.has(zone.zoneId)) {
      return 'no_target';
    }
    if (this.hauntPhase === 'warning') {
      this.enterDormant(this.lastDifficulty, minDormantSec, playerPos, zone);
      return 'suppressed_warning';
    }
    if (this.hauntPhase !== 'appearing' && this.hauntPhase !== 'active') {
      return 'no_target';
    }
    const dx = this.position.x - playerPos.x;
    const dz = this.position.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    const lLen = Math.hypot(lookDir.x, lookDir.z) || 1;
    const dot = dist > 0.001 ? (dx * (lookDir.x / lLen) + dz * (lookDir.z / lLen)) / dist : 1;
    const inSight =
      this.hauntPhase === 'appearing'
        ? dist <= 24.0
        : dist <= 4.5 ||
          (dist <= 16.5 &&
            dot >= 0.3 &&
            hasEnemyLineOfSight(
              this.position.x,
              this.position.z,
              playerPos.x,
              playerPos.z,
              zone.colliders,
              zone.swingingDoors
            ));
    if (!inSight) {
      return 'no_target';
    }

    this.banishDormantOverride = minDormantSec;
    this.hauntPhase = 'vanishing';
    this.phaseTimer = 1.45;
    this.currentlySpottedFlag = false;
    this.waypoints = [];
    this.pendingDoor = null;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.setPose('floating', 0.18);
    return 'banished_active';
  }

  private beginAppearing(zone: BuiltZone, playerPos: THREE.Vector3, elapsed: number): void {
    this.placeAtSafePatrolSpot(zone, playerPos, 18.0);
    this.hauntPhase = 'appearing';
    this.phaseTimer = FADE_TRANSITION_DURATION;
    this.chaseExtensionUsed = 0;
    this.state = 'patrol';
    this.waypoints = [];
    this.waypointIdx = 0;
    this.patrolPauseTimer = 0.25;
    this.doorPauseTimer = 0;
    this.spotDelayTimer = 0;
    this.pendingDoor = null;
    this.currentlySpottedFlag = false;
    this.lockerInspectCooldown = 4.0;
    this.lockerInspectedInHaunt = false;
    this.inspectSubPhase = 'approach';
    this.inspectTimer = 0;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.hoverY = 0.42 + Math.sin(elapsed * 2.4) * 0.08;
    this.applyModelOpacity(0);
    this.setPose('floating', 0.15);

    if (this.asset && this.attachedRoot) {
      if (this.asset.root.parent !== this.attachedRoot) {
        this.attachedRoot.add(this.asset.root);
      }
      this.asset.root.visible = true;
      this.asset.root.position.set(this.position.x, this.position.y + this.hoverY, this.position.z);
      this.asset.root.rotation.y = this.yaw;
    }
  }

  private tryStageVisibleVanishSpot(ctx: SurgeonTickContext): void {
    if (!this.navGrid || !ctx.playerLookDir || ctx.activeLocker) return;
    const lx = ctx.playerLookDir.x;
    const lz = ctx.playerLookDir.z;
    const lLen = Math.hypot(lx, lz);
    if (lLen < 0.001) return;
    const fx = lx / lLen;
    const fz = lz / lLen;

    // If already cleanly visible ahead of player within mid-range, fade right where we stand
    const dxCur = this.position.x - ctx.playerPos.x;
    const dzCur = this.position.z - ctx.playerPos.z;
    const curDist = Math.hypot(dxCur, dzCur);
    if (curDist >= 3.0 && curDist <= 11.5) {
      const dot = (dxCur * fx + dzCur * fz) / curDist;
      if (
        dot >= 0.45 &&
        hasEnemyLineOfSight(
          this.position.x,
          this.position.z,
          ctx.playerPos.x,
          ctx.playerPos.z,
          ctx.zone.colliders,
          ctx.zone.swingingDoors
        )
      ) {
        return;
      }
    }

    // Occasionally materialize in front of the player's corridor sightline before dissolving
    if (Math.random() > 0.62) return;

    const perpX = -fz;
    const perpZ = fx;
    const distances = [6.6, 5.4, 8.0, 4.4];
    const laterals = [0, 0.45, -0.45, 0.9, -0.9];

    for (const d of distances) {
      for (const lat of laterals) {
        const cx = ctx.playerPos.x + fx * d + perpX * lat;
        const cz = ctx.playerPos.z + fz * d + perpZ * lat;
        const cell = this.navGrid.worldToCell(cx, cz);
        if (this.navGrid.cells[cell.idx] !== 0) continue;
        if (isEnemyPosBlocked(cx, cz, ctx.zone.colliders, ctx.zone.swingingDoors).blocked) continue;
        if (
          !hasEnemyLineOfSight(
            cx,
            cz,
            ctx.playerPos.x,
            ctx.playerPos.z,
            ctx.zone.colliders,
            ctx.zone.swingingDoors
          )
        ) {
          continue;
        }
        this.position.set(cx, 0, cz);
        this.yaw = Math.atan2(ctx.playerPos.x - cx, ctx.playerPos.z - cz);
        this.hoverY = 0.08;
        this.applyModelOpacity(1);
        if (this.asset) {
          this.asset.root.position.set(cx, this.hoverY, cz);
          this.asset.root.rotation.y = this.yaw;
        }
        return;
      }
    }
  }

  private beginVanishing(ctx: SurgeonTickContext): void {
    if (this.hauntPhase === 'vanishing' || this.hauntPhase === 'dormant') return;
    this.tryStageVisibleVanishSpot(ctx);
    this.hauntPhase = 'vanishing';
    this.phaseTimer = FADE_TRANSITION_DURATION + 0.35;
    this.currentlySpottedFlag = false;
    this.waypoints = [];
    this.pendingDoor = null;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.setPose('floating', 0.25);
    ctx.onHauntPhaseChange?.('vanishing', this.phaseTimer);
  }

  private placeAtSafePatrolSpot(zone: BuiltZone, playerPos: THREE.Vector3, minDist: number): void {
    if (!this.navGrid) return;
    const pts = this.navGrid.patrolPoints;
    let best = pts[0];
    let bestScore = -Infinity;
    for (const pt of pts) {
      const dist = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
      const blocked = isEnemyPosBlocked(pt.x, pt.z, zone.colliders, zone.swingingDoors).blocked;
      if (blocked) continue;
      const score = dist >= minDist ? dist : dist - 100;
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    }
    this.position.set(best.x, 0, best.z);
    this.lastMovedCheckPos.set(best.x, best.z);
    this.targetPos.set(best.x, best.z);
    this.yaw = Math.atan2(playerPos.x - best.x, playerPos.z - best.z);
  }

  private pickNextPatrolTarget(zone: BuiltZone, awayFrom?: { x: number; z: number }): void {
    if (!this.navGrid) return;
    const pts = this.navGrid.patrolPoints;
    const candidates = pts.filter((p) => {
      const d = Math.hypot(p.x - this.position.x, p.z - this.position.z);
      if (d < 4.5) return false;
      if (awayFrom && Math.hypot(p.x - awayFrom.x, p.z - awayFrom.z) < 5.5) {
        return false;
      }
      if (
        this.lastBlockedDoorPos &&
        Math.hypot(p.x - this.lastBlockedDoorPos.x, p.z - this.lastBlockedDoorPos.z) < 5.5
      ) {
        return false;
      }
      return true;
    });
    const pool = candidates.length > 0 ? candidates : pts;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.targetPos.set(chosen.x, chosen.z);

    const openPath = this.navGrid.findPath(
      this.position.x,
      this.position.z,
      chosen.x,
      chosen.z,
      zone.swingingDoors,
      zone.colliders,
      false
    );
    if (openPath && openPath.length > 0) {
      this.waypoints = openPath;
      this.waypointIdx = 0;
      return;
    }

    const doorPath = this.navGrid.findPath(
      this.position.x,
      this.position.z,
      chosen.x,
      chosen.z,
      zone.swingingDoors,
      zone.colliders,
      true
    );
    this.waypoints = doorPath && doorPath.length > 0 ? doorPath : [];
    this.waypointIdx = 0;
  }

  public update(ctx: SurgeonTickContext): void {
    const { zone, dt, elapsed, playerPos } = ctx;
    this.lastElapsed = elapsed;
    this.lastDifficulty = ctx.difficulty;
    this.lastShadowAllowed = ctx.allowGhostShadow ?? !ctx.isSoftwareGl;
    if (this.asset && this.lastAppliedMeshShadow !== this.lastShadowAllowed) {
      this.lastAppliedMeshShadow = this.lastShadowAllowed;
      const enableMeshShadow = this.lastShadowAllowed;
      this.asset.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
          obj.castShadow = enableMeshShadow;
          obj.receiveShadow = enableMeshShadow;
        }
      });
    }
    if (!this.navGrid || !PHASE1_SURGEON_ZONES.has(zone.zoneId)) {
      this.currentlySpottedFlag = false;
      this.peekGlitchIntensity = 0;
      return;
    }

    // 1. Pre-arrival & materialization / vanishing lifecycle
    if (this.hauntPhase === 'dormant') {
      this.currentlySpottedFlag = false;
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.hauntPhase = 'warning';
        this.phaseTimer = WARNING_DURATION;
        this.lastWarningSec = Math.ceil(this.phaseTimer);
        ctx.onHauntPhaseChange?.('warning', this.phaseTimer);
      }
      return;
    }

    if (this.hauntPhase === 'warning') {
      this.currentlySpottedFlag = false;
      this.phaseTimer -= dt;
      const curSec = Math.max(0, Math.ceil(this.phaseTimer));
      if (curSec !== this.lastWarningSec) {
        this.lastWarningSec = curSec;
        ctx.onHauntPhaseChange?.('warning', this.phaseTimer);
      }
      if (this.phaseTimer <= 0) {
        this.beginAppearing(zone, playerPos, elapsed);
        ctx.onHauntPhaseChange?.('appearing', this.phaseTimer);
      }
      return;
    }

    if (this.hauntPhase === 'appearing') {
      this.currentlySpottedFlag = false;
      this.phaseTimer -= dt;
      const t = smoothstep01(1 - this.phaseTimer / FADE_TRANSITION_DURATION);
      this.applyModelOpacity(t);
      this.hoverY = (1 - t) * 0.42 + Math.sin(elapsed * 2.4) * 0.08 * (1 - t * 0.6);
      this.facePoint(playerPos.x, playerPos.z, dt, 2.8);
      this.setPose('floating', 0.2);
      const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.syncModelAndAnimation(dt, 0, dist);

      if (this.phaseTimer <= 0) {
        this.hauntPhase = 'active';
        this.phaseTimer = this.rollActiveDuration(ctx.difficulty);
        this.hoverY = 0;
        this.applyModelOpacity(1);
        this.state = 'patrol';
        this.setPose('walk', 0.35);
        this.pickNextPatrolTarget(zone);
        ctx.onHauntPhaseChange?.('active', this.phaseTimer);
      }
      return;
    }

    if (this.hauntPhase === 'vanishing') {
      this.currentlySpottedFlag = false;
      this.phaseTimer -= dt;
      const totalFade = FADE_TRANSITION_DURATION + 0.35;
      const t = smoothstep01(1 - this.phaseTimer / totalFade);
      this.applyModelOpacity(1 - t);
      this.hoverY = 0.08 + t * 0.52 + Math.sin(elapsed * 2.8) * 0.08;
      this.facePoint(playerPos.x, playerPos.z, dt, 4.2);
      this.setPose('floating', 0.25);
      const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.syncModelAndAnimation(dt, 0, dist);

      if (this.phaseTimer <= 0) {
        const dormantDur =
          this.banishDormantOverride > 0
            ? this.banishDormantOverride
            : this.rollDormantDuration(ctx.difficulty);
        this.banishDormantOverride = 0;
        this.enterDormant(ctx.difficulty, dormantDur, playerPos, zone);
        ctx.onHauntPhaseChange?.('dormant', this.phaseTimer);
      }
      return;
    }

    // 2. Active haunt countdown (extends up to +12s while chasing, or finishes a cabinet check)
    const chasingNow = this.state === 'chase' || this.state === 'spot_delay';
    if (chasingNow && this.phaseTimer < 1.5 && this.chaseExtensionUsed < 12.0) {
      const grant = Math.min(4.0, 12.0 - this.chaseExtensionUsed);
      this.phaseTimer += grant;
      this.chaseExtensionUsed += grant;
    }
    this.phaseTimer -= dt;
    if (
      this.phaseTimer <= 0 &&
      this.state !== 'attack_cooldown' &&
      this.state !== 'inspect_locker'
    ) {
      this.beginVanishing(ctx);
      return;
    }

    this.pathTimer = Math.max(0, this.pathTimer - dt);
    this.alertCooldown = Math.max(0, this.alertCooldown - dt);
    this.humCooldown = Math.max(0, this.humCooldown - dt);
    this.lockerInspectCooldown = Math.max(0, this.lockerInspectCooldown - dt);

    const toPlayerX = playerPos.x - this.position.x;
    const toPlayerZ = playerPos.z - this.position.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    this.lastDistToPlayer = distToPlayer;

    if (this.humCooldown <= 0 && distToPlayer <= 16.5) {
      this.humCooldown = 1.45;
      const humInt = Math.max(0.18, Math.min(1, (16.5 - distToPlayer) / 14.0));
      ctx.onHumPulse?.(this.position, humInt);
    }

    // 3. Evaluate stealth, hiding spots, darkness & line of sight (nightVisionOn ignored)
    const hasPersonalLight = ctx.flashlightOn || ctx.heavyTorchOn;
    const inRoomLight = isPlayerInLitRoomLight(playerPos.x, playerPos.z, zone.flickerLights);
    const hasLos =
      distToPlayer <= 22.0 &&
      hasEnemyLineOfSight(
        this.position.x,
        this.position.z,
        playerPos.x,
        playerPos.z,
        zone.colliders,
        zone.swingingDoors
      );
    this.lastHasPlayerLos = hasLos;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const dirDot = distToPlayer > 0.001 ? (toPlayerX * fwdX + toPlayerZ * fwdZ) / distToPlayer : 1;
    const inVisionCone = dirDot >= 0.42;

    let spotted = false;
    let suspect = false;

    if (ctx.playerInvisible) {
      // Director Mode invisibility: Surgeon cannot detect or suspect the player
      spotted = false;
      suspect = false;
    } else if (ctx.playerHidden) {
      if (ctx.hideCompromised) {
        // Surgeon witnessed the player enter this hiding spot: keeps tracking them!
        if (hasLos && distToPlayer <= 20.0) {
          spotted = true;
        }
      } else {
        // Hidden cleanly unseen: Surgeon cannot detect player
        spotted = false;
        suspect = false;
      }
    } else if (hasLos) {
      const crouchFactor = ctx.playerCrouching ? 0.65 : 1.0;
      if (!hasPersonalLight && !inRoomLight) {
        const touchDist = ctx.playerCrouching ? 1.15 : 1.65;
        if (distToPlayer <= touchDist) {
          spotted = true;
        } else if (ctx.playerSprinting && distToPlayer <= 4.4) {
          suspect = true;
        }
      } else if (hasPersonalLight && !inRoomLight) {
        const coneRange = (ctx.heavyTorchOn ? 16.5 : 13.5) * crouchFactor;
        const closeLightRange = (ctx.heavyTorchOn ? 6.2 : 5.0) * crouchFactor;
        if ((inVisionCone && distToPlayer <= coneRange) || distToPlayer <= closeLightRange) {
          spotted = true;
        } else if (distToPlayer <= coneRange + 2.8) {
          suspect = true;
        }
      } else {
        const litRange = (ctx.heavyTorchOn ? 20.5 : 17.5) * crouchFactor;
        const closeLitRange = ctx.playerCrouching ? 2.4 : 3.6;
        if ((inVisionCone && distToPlayer <= litRange) || distToPlayer <= closeLitRange) {
          spotted = true;
        }
      }
    }

    this.currentlySpottedFlag = spotted;

    // 4. State machine transitions
    if (this.state === 'attack_cooldown') {
      this.attackCooldownTimer -= dt;
      this.facePoint(playerPos.x, playerPos.z, dt, 8);
      this.setPose('idle', 0.18);
      if (this.attackCooldownTimer <= 0) {
        this.state = ctx.playerInvisible ? 'patrol' : spotted ? 'chase' : 'investigate';
        this.pathTimer = 0;
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (this.state === 'opening_door') {
      this.doorPauseTimer -= dt;
      this.setPose('idle', 0.2);
      if (this.pendingDoor) {
        this.facePoint(this.pendingDoor.worldPos.x, this.pendingDoor.worldPos.z, dt, 9.0);
      }
      if (this.doorPauseTimer <= 0) {
        const door = this.pendingDoor;
        this.pendingDoor = null;
        if (door && !door.isOpen && !door.locked && !door.permanentlyLocked) {
          ctx.onOpenDoor(door, this.position);
        }
        this.state = this.postDoorState;
        this.pathTimer = 0;
        this.waypoints = [];
        this.setPose('walk', 0.25);
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (this.state === 'door_pause') {
      this.doorPauseTimer -= dt;
      this.setPose('idle', 0.2);
      if (this.doorPauseTimer <= 0) {
        this.state = 'patrol';
        this.waypoints = [];
        this.pickNextPatrolTarget(zone);
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (this.state === 'spot_delay') {
      if (ctx.playerInvisible) {
        this.state = 'patrol';
        this.waypoints = [];
        this.pickNextPatrolTarget(zone);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      }
      this.spotDelayTimer -= dt;
      this.setPose('idle', 0.18);
      this.facePoint(playerPos.x, playerPos.z, dt, 9.0);
      if (spotted) {
        this.targetPos.set(playerPos.x, playerPos.z);
      }
      if (this.spotDelayTimer <= 0) {
        if (spotted || (hasLos && !ctx.playerHidden && distToPlayer <= 8.5)) {
          this.state = 'chase';
          this.sightMemoryTimer = 3.4;
          this.targetPos.set(playerPos.x, playerPos.z);
          this.pathTimer = 0;
        } else {
          this.state = 'investigate';
          this.investigateTimer = 4.2;
          this.pathTimer = 0;
        }
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (ctx.playerInvisible && (this.state === 'chase' || this.state === 'investigate')) {
      this.state = 'patrol';
      this.waypoints = [];
      this.pickNextPatrolTarget(zone);
    }

    if (spotted) {
      if (ctx.hideCompromised && ctx.playerHidden) {
        // Compromised cover: keep full chase pressure immediately
        this.state = 'chase';
        this.sightMemoryTimer = 4.0;
        this.targetPos.set(playerPos.x, playerPos.z);
      } else if (this.state === 'patrol' || this.state === 'investigate' || this.state === 'inspect_locker') {
        if (this.alertCooldown <= 0) {
          this.alertCooldown = 6.5;
          ctx.onAlertSting(this.position);
        }
        this.state = 'spot_delay';
        this.spotDelayTimer = 1.4;
        this.targetPos.set(playerPos.x, playerPos.z);
        this.inspectLockerTarget = null;
        this.setPose('idle', 0.18);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      } else {
        this.state = 'chase';
        this.sightMemoryTimer = 3.2;
        this.targetPos.set(playerPos.x, playerPos.z);
      }
    } else if (this.state === 'chase') {
      if (ctx.playerHidden && !ctx.hideCompromised) {
        // Player slipped cleanly into a locker or under a bed unseen
        this.state = 'investigate';
        this.investigateTimer = 3.6;
        this.pathTimer = 0;
      } else {
        this.sightMemoryTimer -= dt;
        if (this.sightMemoryTimer <= 0) {
          this.state = 'investigate';
          this.investigateTimer = 4.2;
          this.pathTimer = 0;
        }
      }
    } else if (suspect && this.state === 'patrol') {
      this.state = 'investigate';
      this.investigateTimer = 4.5;
      this.targetPos.set(playerPos.x, playerPos.z);
      this.pathTimer = 0;
    }

    // Occasional tense cabinet check: walk near occupied locker, pause staring at slats, then pass
    if (
      !ctx.playerInvisible &&
      ctx.playerHidden &&
      !ctx.hideCompromised &&
      ctx.activeLocker &&
      !this.lockerInspectedInHaunt &&
      this.lockerInspectCooldown <= 0 &&
      (this.state === 'patrol' || this.state === 'investigate') &&
      distToPlayer <= 15.0
    ) {
      this.lockerInspectCooldown = 7.0;
      if (Math.random() < 0.68) {
        const stand = ctx.activeLocker.standPos;
        const route =
          this.navGrid.findPath(
            this.position.x,
            this.position.z,
            stand.x,
            stand.z,
            zone.swingingDoors,
            zone.colliders,
            false
          ) ??
          this.navGrid.findPath(
            this.position.x,
            this.position.z,
            stand.x,
            stand.z,
            zone.swingingDoors,
            zone.colliders,
            true
          );
        if (route && route.length > 0) {
          this.lockerInspectedInHaunt = true;
          this.state = 'inspect_locker';
          this.inspectSubPhase = 'approach';
          this.inspectLockerTarget = ctx.activeLocker;
          this.targetPos.set(stand.x, stand.z);
          this.waypoints = route;
          this.waypointIdx = 0;
          this.pathTimer = PATH_RECALC_INTERVAL;
        }
      }
    }

    if (this.state === 'inspect_locker') {
      const targetLocker = this.inspectLockerTarget;
      if (!targetLocker || !ctx.playerHidden || !ctx.activeLocker || ctx.activeLocker.id !== targetLocker.id) {
        this.inspectLockerTarget = null;
        this.peekGlitchIntensity = 0;
        this.state = 'investigate';
        this.investigateTimer = 2.6;
        this.pathTimer = 0;
      } else if (this.inspectSubPhase === 'stare') {
        this.inspectTimer -= dt;
        this.peekGlitchCueCooldown = Math.max(0, this.peekGlitchCueCooldown - dt);
        const gate = Math.sin(elapsed * 6.4) + Math.sin(elapsed * 13.7) * 0.65;
        const spike = gate > 0.35 ? Math.min(1, (gate - 0.35) * 1.35) : 0;
        const shimmer = 0.16 + 0.14 * Math.abs(Math.sin(elapsed * 23.0));
        this.peekGlitchIntensity = Math.min(1, Math.max(shimmer, spike));
        if (spike > 0.62 && this.peekGlitchCueCooldown <= 0) {
          this.peekGlitchCueCooldown = 0.42 + Math.random() * 0.28;
          ctx.onPeekGlitch?.(this.position, spike);
        }
        this.setPose('idle', 0.22);
        this.facePoint(targetLocker.lookPos.x, targetLocker.lookPos.z, dt, 8.5);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        if (this.inspectTimer <= 0) {
          this.inspectLockerTarget = null;
          this.peekGlitchIntensity = 0;
          this.state = 'patrol';
          this.patrolPauseTimer = 0.15;
          this.waypoints = [];
          this.pickNextPatrolTarget(zone, targetLocker.standPos);
          this.setPose('walk', 0.28);
        }
        return;
      } else {
        this.peekGlitchIntensity = 0;
        const distToStand = Math.hypot(
          targetLocker.standPos.x - this.position.x,
          targetLocker.standPos.z - this.position.z
        );
        if (distToStand <= 0.52 || (this.waypoints.length > 0 && this.waypointIdx >= this.waypoints.length && distToStand <= 1.25)) {
          this.inspectSubPhase = 'stare';
          this.inspectTimer = 2.2 + Math.random() * 0.9;
          this.peekGlitchIntensity = 0.45;
          this.waypoints = [];
          this.setPose('idle', 0.22);
          ctx.onDoorCheckCue(this.position);
          ctx.onHumPulse?.(this.position, 0.95);
          this.syncModelAndAnimation(dt, 0, distToPlayer);
          return;
        }
      }
    } else {
      this.peekGlitchIntensity = 0;
    }

    // 5. Catch / Attack evaluation (Easy triggers rare non-lethal scare + instant vanish)
    const catchDist = ctx.playerHidden && ctx.hideCompromised ? 1.72 : 1.45;
    if (
      !ctx.playerInvisible &&
      distToPlayer <= catchDist &&
      hasLos &&
      (this.state === 'chase' || spotted) &&
      (!ctx.playerHidden || ctx.hideCompromised)
    ) {
      this.facePoint(playerPos.x, playerPos.z, dt, 16);
      if (ctx.difficulty === 'easy') {
        ctx.onNonLethalScare(this.position);
        this.beginVanishing(ctx);
        return;
      }
      this.state = 'attack_cooldown';
      this.attackCooldownTimer = 2.1;
      ctx.onAttackHit(this.position);
      this.setPose('idle', 0.15);
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    // 6. Path planning (throttled; prefers open doorways, routes through unlocked closed doors when needed)
    if (this.state === 'patrol') {
      if (this.patrolPauseTimer > 0) {
        this.patrolPauseTimer -= dt;
        this.setPose('idle', 0.25);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      }
      if (this.waypoints.length === 0 || this.waypointIdx >= this.waypoints.length) {
        this.pickNextPatrolTarget(zone);
        if (this.waypoints.length === 0) {
          this.patrolPauseTimer = 0.8;
          this.setPose('idle', 0.25);
          this.syncModelAndAnimation(dt, 0, distToPlayer);
          return;
        }
      }
    } else if (this.state === 'chase' || this.state === 'investigate' || this.state === 'inspect_locker') {
      if (this.state === 'investigate') {
        this.investigateTimer -= dt;
        if (this.investigateTimer <= 0) {
          this.state = 'patrol';
          this.waypoints = [];
          this.pickNextPatrolTarget(zone);
        }
      }
      if (this.pathTimer <= 0) {
        this.pathTimer = PATH_RECALC_INTERVAL;
        const openPath = this.navGrid.findPath(
          this.position.x,
          this.position.z,
          this.targetPos.x,
          this.targetPos.y,
          zone.swingingDoors,
          zone.colliders,
          false
        );
        if (openPath && openPath.length > 0) {
          this.waypoints = openPath;
          this.waypointIdx = 0;
        } else {
          const doorRoute = this.navGrid.findPath(
            this.position.x,
            this.position.z,
            this.targetPos.x,
            this.targetPos.y,
            zone.swingingDoors,
            zone.colliders,
            true
          );
          if (doorRoute && doorRoute.length > 0) {
            this.waypoints = doorRoute;
            this.waypointIdx = 0;
          } else {
            this.inspectLockerTarget = null;
            this.state = 'patrol';
            this.waypoints = [];
          }
        }
      }
    }

    // 7. Smooth movement along waypoints + door opening on closed unlocked doors
    const speedTable: Record<DifficultyMode, { patrol: number; inv: number; chase: number }> = {
      easy: { patrol: 1.45, inv: 1.95, chase: 2.75 },
      normal: { patrol: 1.65, inv: 2.25, chase: 3.35 },
      hard: { patrol: 1.85, inv: 2.5, chase: 3.72 },
    };
    const speeds = speedTable[ctx.difficulty] ?? speedTable.normal;
    const moveSpeed =
      this.state === 'chase'
        ? speeds.chase
        : this.state === 'investigate' || this.state === 'inspect_locker'
          ? speeds.inv
          : speeds.patrol;

    let actualSpeed = 0;
    if (this.waypointIdx < this.waypoints.length) {
      const wp = this.waypoints[this.waypointIdx];
      const wx = wp.x - this.position.x;
      const wz = wp.z - this.position.z;
      const distWp = Math.hypot(wx, wz);

      // Proactive door check directly along the path ahead
      const aheadCheck = findFirstClosedDoorAlongSegment(
        this.position.x,
        this.position.z,
        this.position.x + (distWp > 0.01 ? (wx / distWp) * Math.min(1.45, distWp) : 0),
        this.position.z + (distWp > 0.01 ? (wz / distWp) * Math.min(1.45, distWp) : 0),
        zone.swingingDoors
      );
      if (aheadCheck && (!aheadCheck.isOpen || Math.abs(aheadCheck.currentAngle) < 0.72)) {
        if (this.handleEncounteredDoor(aheadCheck, ctx, zone)) {
          this.syncModelAndAnimation(dt, 0, distToPlayer);
          return;
        }
      }

      if (distWp < 0.34) {
        this.waypointIdx += 1;
        if (this.waypointIdx >= this.waypoints.length) {
          if (this.state === 'patrol') {
            this.patrolPauseTimer = 0.7 + Math.random() * 1.1;
          } else if (this.state === 'investigate') {
            this.state = 'patrol';
            this.patrolPauseTimer = 1.3;
          }
        }
      } else {
        const dirX = wx / distWp;
        const dirZ = wz / distWp;
        this.faceDirection(dirX, dirZ, dt, 9.5);

        const step = Math.min(distWp, moveSpeed * dt);
        const nextX = this.position.x + dirX * step;
        const nextZ = this.position.z + dirZ * step;

        const directCheck = isEnemyPosBlocked(nextX, nextZ, zone.colliders, zone.swingingDoors);
        if (!directCheck.blocked) {
          this.position.x = nextX;
          this.position.z = nextZ;
          actualSpeed = step / Math.max(0.0001, dt);
        } else if (directCheck.door) {
          if (this.handleEncounteredDoor(directCheck.door, ctx, zone)) {
            this.syncModelAndAnimation(dt, 0, distToPlayer);
            return;
          }
        } else {
          const slideX = isEnemyPosBlocked(
            this.position.x + dirX * step,
            this.position.z,
            zone.colliders,
            zone.swingingDoors
          );
          const slideZ = isEnemyPosBlocked(
            this.position.x,
            this.position.z + dirZ * step,
            zone.colliders,
            zone.swingingDoors
          );
          if (!slideX.blocked && Math.abs(dirX) > 0.08) {
            this.position.x += dirX * step;
            actualSpeed = Math.abs(dirX) * moveSpeed;
          } else if (!slideZ.blocked && Math.abs(dirZ) > 0.08) {
            this.position.z += dirZ * step;
            actualSpeed = Math.abs(dirZ) * moveSpeed;
          } else {
            this.stuckTimer += dt;
            if (this.stuckTimer > 0.45) {
              this.stuckTimer = 0;
              this.waypoints = [];
              this.pathTimer = 0;
              if (this.state === 'patrol') {
                this.pickNextPatrolTarget(zone);
              } else {
                this.state = 'patrol';
              }
            }
          }
        }
      }
    }

    if (actualSpeed > 0.2) {
      this.setPose('walk', 0.24);
      if (
        Math.hypot(
          this.position.x - this.lastMovedCheckPos.x,
          this.position.z - this.lastMovedCheckPos.y
        ) > 0.05
      ) {
        this.stuckTimer = 0;
        this.lastMovedCheckPos.set(this.position.x, this.position.z);
      }
      this.stepDistAccum += actualSpeed * dt;
      const stride = this.state === 'chase' ? 0.92 : 1.08;
      if (this.stepDistAccum >= stride) {
        this.stepDistAccum = 0;
        if (distToPlayer < 30) {
          ctx.onFootstep(this.position, this.state === 'chase' ? 0.68 : 0.48);
        }
      }
    } else {
      this.setPose('idle', 0.25);
    }

    this.syncModelAndAnimation(dt, actualSpeed, distToPlayer);
  }

  private handleEncounteredDoor(
    door: SwingingDoor,
    ctx: SurgeonTickContext,
    zone: BuiltZone
  ): boolean {
    // If already triggered open and mid-swing, briefly wait without toggling it back shut
    if (door.isOpen) {
      this.postDoorState =
        this.state === 'chase'
          ? 'chase'
          : this.state === 'investigate'
            ? 'investigate'
            : this.state === 'inspect_locker'
              ? 'inspect_locker'
              : 'patrol';
      this.pendingDoor = null;
      this.state = 'opening_door';
      this.doorPauseTimer = 0.28;
      this.setPose('idle', 0.18);
      return true;
    }

    // Never force locked or permanently locked doors; pause and re-route
    if (door.locked || door.permanentlyLocked) {
      this.lastBlockedDoorPos = { x: door.worldPos.x, z: door.worldPos.z };
      if (this.state === 'chase' || this.state === 'investigate') {
        this.enterDoorPause(door, ctx);
        return true;
      }
      this.inspectLockerTarget = null;
      this.waypoints = [];
      this.pickNextPatrolTarget(zone);
      return true;
    }

    // Unlocked closed door: pause briefly in Idle, rattle latch, then swing open and walk through
    this.postDoorState =
      this.state === 'chase'
        ? 'chase'
        : this.state === 'investigate'
          ? 'investigate'
          : this.state === 'inspect_locker'
            ? 'inspect_locker'
            : 'patrol';
    this.pendingDoor = door;
    this.state = 'opening_door';
    this.doorPauseTimer = 1.05;
    this.waypoints = [];
    this.yaw = Math.atan2(door.worldPos.x - this.position.x, door.worldPos.z - this.position.z);
    this.setPose('idle', 0.2);
    ctx.onDoorCheckCue(this.position);
    return true;
  }

  private enterDoorPause(door: SwingingDoor, ctx: SurgeonTickContext): void {
    this.state = 'door_pause';
    this.doorPauseTimer = 1.8;
    this.waypoints = [];
    this.lastBlockedDoorPos = { x: door.worldPos.x, z: door.worldPos.z };
    this.yaw = Math.atan2(door.worldPos.x - this.position.x, door.worldPos.z - this.position.z);
    this.setPose('idle', 0.2);
    ctx.onDoorCheckCue(this.position);
  }

  private facePoint(tx: number, tz: number, dt: number, turnRate: number): void {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    if (dx * dx + dz * dz < 1e-5) return;
    this.faceDirection(dx, dz, dt, turnRate);
  }

  private faceDirection(dx: number, dz: number, dt: number, turnRate: number): void {
    const desired = Math.atan2(dx, dz);
    let diff = desired - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * turnRate);
  }

  private syncModelAndAnimation(dt: number, actualSpeed: number, distToPlayer: number): void {
    if (!this.asset) return;
    const root = this.asset.root;
    const glitch = this.getInspectGlitchIntensity();
    if (glitch > 0.01) {
      const stepT = Math.floor(this.lastElapsed * 32);
      const jx = glitch > 0.35 ? Math.sin(stepT * 19.3) * 0.075 * glitch : Math.sin(this.lastElapsed * 38.0) * 0.014;
      const jy = glitch > 0.35 ? Math.cos(stepT * 27.1) * 0.045 * glitch : 0;
      const jz = glitch > 0.35 ? Math.cos(stepT * 13.7) * 0.055 * glitch : 0;
      const jYaw = glitch > 0.35 ? Math.sin(stepT * 31.7) * 0.24 * glitch : Math.sin(this.lastElapsed * 29.0) * 0.05;
      root.position.set(this.position.x + jx, this.position.y + this.hoverY + jy, this.position.z + jz);
      root.rotation.y = this.yaw + jYaw;
    } else {
      root.position.set(this.position.x, this.position.y + this.hoverY, this.position.z);
      root.rotation.y = this.yaw;
    }
    this.updateGhostGlow();

    if (!this.mixer) return;

    const updateTimeScales = () => {
      if (this.walkAction) {
        this.walkAction.timeScale = actualSpeed > 0.15 ? Math.max(0.65, actualSpeed / 1.65) : 1.0;
      }
      if (this.idleAction) {
        this.idleAction.timeScale = 1.0;
      }
      if (this.floatingAction) {
        this.floatingAction.timeScale = 1.0;
      }
    };

    if (distToPlayer > 24) {
      this.mixerAccum += dt;
      if (this.mixerAccum < 0.05) return;
      const stepDt = this.mixerAccum;
      this.mixerAccum = 0;
      updateTimeScales();
      this.mixer.update(stepDt);
    } else {
      const stepDt = dt + this.mixerAccum;
      this.mixerAccum = 0;
      updateTimeScales();
      this.mixer.update(stepDt);
    }
  }

  public dispose(): void {
    this.detachFromScene();
    this.navCache.clear();
  }
}
