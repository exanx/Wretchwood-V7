import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ChevronLeft, ChevronRight, Compass, MapPin, X, ZoomIn, ZoomOut } from 'lucide-react';
import { FloorWingWarpId } from '../game/GameEngine';
import { UiSoundKind } from '../game/binauralAudio';
import {
  DIARY_ENTRIES,
  getDiaryCategoryCounts,
  getDiaryEntriesByCategory,
  ZONE_METADATA,
} from '../game/storyData';
import { DiaryCategory, DiaryEntry, ZoneId } from '../game/types';

interface Diary3DModalProps {
  collectedEntryIds: string[];
  currentZone: ZoneId;
  areaLabel: string;
  initialEntryId?: string;
  initialCategory?: DiaryCategory;
  directorsPass?: boolean;
  onWarpWing?: (wingId: FloorWingWarpId) => void;
  onPlaySound: (kind: UiSoundKind) => void;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: DiaryCategory; label: string }> = [
  { id: 'log', label: 'Logs' },
  { id: 'map', label: 'Maps' },
  { id: 'picture', label: 'Pictures' },
  { id: 'item', label: 'Items' },
];

const WING_WARPS: Array<{ id: FloorWingWarpId; label: string }> = [
  { id: 'entrance', label: 'Grand Lobby' },
  { id: 'er_dept', label: '1F ER Dept' },
  { id: 'doctor_rooms', label: 'Clinical Hub' },
  { id: 'patient_wing', label: 'Patients 1-12' },
  { id: 'private_nursing', label: 'Priv Suites' },
  { id: 'forensic_spine', label: 'Rad/Blood/ICU' },
  { id: 'ward1', label: 'Ward 01' },
  { id: 'ward2', label: 'Ward 02' },
  { id: 'prison', label: 'Detention' },
  { id: 'medicine', label: 'Med Stor' },
  { id: 'basement', label: 'Basement B1-W' },
  { id: 'basement_service', label: 'Service B1-E' },
  { id: 'body_intake', label: 'PM Corridor' },
  { id: 'cold_storage', label: 'Mortuary/Cold' },
  { id: 'second_floor', label: '2F Admin' },
  { id: 'autopsy', label: '2F OR & Rm Z' },
  { id: 'second_floor_psych', label: '2F Suite 204' },
  { id: 'second_floor_ob', label: '2F OB/Nursery' },
  { id: 'second_floor_wards', label: 'Psych Wing' },
  { id: 'mental_ward_cells', label: 'Ward 2B' },
  { id: 'third_floor', label: '3F Core' },
  { id: 'third_floor_supt', label: '3F Supt.' },
  { id: 'third_floor_quarters', label: '3F Quarters' },
  { id: 'third_floor_solarium', label: '3F Auditorium' },
  { id: 'third_floor_pharmacy', label: '3F Osteology' },
];

type PageSideContent =
  | { kind: 'entry'; entry: DiaryEntry; pageNum: number }
  | { kind: 'empty_cover'; categoryLabel: string; pageNum: number }
  | { kind: 'empty_index'; counts: Record<DiaryCategory, number>; pageNum: number }
  | { kind: 'blank'; pageNum: number };

const PAGE_CANVAS_W = 768;
const PAGE_CANVAS_H = 1024;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.35;

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function createLeatherTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2c130f';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4200; i += 1) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 0.6 + Math.random() * 2.2;
      ctx.fillStyle =
        Math.random() > 0.5 ? 'rgba(68, 30, 22, 0.35)' : 'rgba(18, 7, 5, 0.4)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(180, 138, 62, 0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, 476, 476);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawPaperBase(ctx: CanvasRenderingContext2D, pageNum: number, isLeft: boolean): void {
  const grad = ctx.createLinearGradient(
    isLeft ? PAGE_CANVAS_W : 0,
    0,
    isLeft ? 0 : PAGE_CANVAS_W,
    0
  );
  grad.addColorStop(0, '#cfc2a7');
  grad.addColorStop(0.08, '#e8dec9');
  grad.addColorStop(0.55, '#efe7d4');
  grad.addColorStop(0.95, '#e7dcc5');
  grad.addColorStop(1, '#d4c6aa');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PAGE_CANVAS_W, PAGE_CANVAS_H);

  // Subtle aging speckles
  for (let i = 0; i < 900; i += 1) {
    const x = ((i * 73) % 751) + (i % 17);
    const y = ((i * 197) % 1009) + (i % 13);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(92, 72, 48, 0.05)' : 'rgba(120, 94, 62, 0.035)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Ruled ledger lines
  ctx.strokeStyle = 'rgba(104, 86, 66, 0.14)';
  ctx.lineWidth = 1;
  for (let y = 176; y <= PAGE_CANVAS_H - 96; y += 34) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(PAGE_CANVAS_W - 64, y);
    ctx.stroke();
  }

  // Vertical margin rule
  const marginX = isLeft ? PAGE_CANVAS_W - 76 : 76;
  ctx.strokeStyle = 'rgba(148, 52, 42, 0.18)';
  ctx.beginPath();
  ctx.moveTo(marginX, 72);
  ctx.lineTo(marginX, PAGE_CANVAS_H - 72);
  ctx.stroke();

  // Outer border frame
  ctx.strokeStyle = 'rgba(72, 58, 44, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 44, PAGE_CANVAS_W - 84, PAGE_CANVAS_H - 88);

  // Folio page number
  ctx.fillStyle = '#5c4b3b';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`— ${String(pageNum).padStart(2, '0')} —`, PAGE_CANVAS_W / 2, PAGE_CANVAS_H - 56);
  ctx.textAlign = 'left';
}

function renderPageCanvas(
  canvas: HTMLCanvasElement,
  content: PageSideContent,
  isLeft: boolean,
  imageCache: Map<string, HTMLImageElement>,
  onAsyncImageReady: () => void
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  drawPaperBase(ctx, content.pageNum, isLeft);

  const leftPad = 76;
  const rightPad = 76;
  const maxW = PAGE_CANVAS_W - leftPad - rightPad;

  if (content.kind === 'blank') {
    ctx.fillStyle = 'rgba(92, 75, 59, 0.35)';
    ctx.font = 'italic 22px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('— End of Bound Section —', PAGE_CANVAS_W / 2, PAGE_CANVAS_H / 2);
    ctx.textAlign = 'left';
    return;
  }

  if (content.kind === 'empty_cover') {
    ctx.fillStyle = '#6b241c';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText('WRETCHWOOD STATE HOSPITAL · 1984', leftPad, 114);

    ctx.fillStyle = '#1b1712';
    ctx.font = '700 44px "Cormorant Garamond", Georgia, serif';
    const titleLines = wrapTextLines(ctx, 'Investigator Notebook', maxW);
    let y = 188;
    for (const line of titleLines) {
      ctx.fillText(line, leftPad, y);
      y += 48;
    }

    ctx.strokeStyle = 'rgba(107, 36, 28, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftPad, y + 6);
    ctx.lineTo(PAGE_CANVAS_W - rightPad, y + 6);
    ctx.stroke();

    y += 56;
    ctx.fillStyle = '#2e271f';
    ctx.font = '600 22px "IBM Plex Mono", monospace';
    ctx.fillText(`SECTION: ${content.categoryLabel.toUpperCase()}`, leftPad, y);

    y += 52;
    ctx.fillStyle = '#3d342a';
    ctx.font = '400 24px "Cormorant Garamond", Georgia, serif';
    const body =
      'No entries have been recorded in this section yet. Documents, blueprints, photographs, and artifacts recovered across the hospital will bind automatically into these pages.';
    for (const line of wrapTextLines(ctx, body, maxW)) {
      ctx.fillText(line, leftPad, y);
      y += 34;
    }
    return;
  }

  if (content.kind === 'empty_index') {
    ctx.fillStyle = '#6b241c';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText('VOLUME INVENTORY · 0 ENTRIES', leftPad, 114);

    ctx.fillStyle = '#1b1712';
    ctx.font = '700 36px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Bound Sections', leftPad, 176);

    let y = 248;
    const rows: Array<{ label: string; count: number; desc: string }> = [
      { label: 'Logs & Case Files', count: content.counts.log, desc: 'Clinical charts, notes & memos' },
      { label: 'Floor Maps', count: content.counts.map, desc: 'Architectural plans & schematics' },
      { label: 'Photographs', count: content.counts.picture, desc: 'Evidence & archival prints' },
      { label: 'Collected Items', count: content.counts.item, desc: 'Keys, keepsakes & artifacts' },
    ];
    for (const row of rows) {
      ctx.fillStyle = '#201a14';
      ctx.font = '700 24px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(row.label, leftPad, y);
      ctx.textAlign = 'right';
      ctx.font = '600 22px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#6b241c';
      ctx.fillText(String(row.count).padStart(2, '0'), PAGE_CANVAS_W - rightPad, y);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#5a4e40';
      ctx.font = '400 17px "IBM Plex Mono", monospace';
      ctx.fillText(row.desc, leftPad, y + 26);

      ctx.strokeStyle = 'rgba(72, 58, 44, 0.2)';
      ctx.beginPath();
      ctx.moveTo(leftPad, y + 44);
      ctx.lineTo(PAGE_CANVAS_W - rightPad, y + 44);
      ctx.stroke();
      y += 96;
    }

    ctx.fillStyle = '#4e4234';
    ctx.font = 'italic 22px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Swipe or pinch to zoom & turn pages.', leftPad, PAGE_CANVAS_H - 130);
    return;
  }

  // Populated DiaryEntry
  const { entry } = content;
  ctx.fillStyle = '#6b241c';
  ctx.font = '600 17px "IBM Plex Mono", monospace';
  const kickerParts = [entry.code.toUpperCase(), entry.date ?? entry.category.toUpperCase()].filter(
    Boolean
  );
  ctx.fillText(kickerParts.join(' · '), leftPad, 108);

  ctx.fillStyle = '#191510';
  ctx.font = '700 36px "Cormorant Garamond", Georgia, serif';
  let y = 160;
  for (const line of wrapTextLines(ctx, entry.title, maxW)) {
    ctx.fillText(line, leftPad, y);
    y += 42;
  }

  if (entry.author || entry.subtitle) {
    ctx.fillStyle = '#534536';
    ctx.font = 'italic 21px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(entry.author ?? entry.subtitle ?? '', leftPad, y + 2);
    y += 30;
  }

  ctx.strokeStyle = 'rgba(107, 36, 28, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftPad, y + 6);
  ctx.lineTo(PAGE_CANVAS_W - rightPad, y + 6);
  ctx.stroke();
  y += 34;

  // Optional Image Frame for maps, pictures, or item plates
  if (entry.imageUrl) {
    const frameW = maxW;
    const frameH = 310;
    ctx.fillStyle = '#d8ccb4';
    ctx.fillRect(leftPad, y, frameW, frameH);
    ctx.strokeStyle = 'rgba(42, 34, 26, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(leftPad, y, frameW, frameH);

    let img = imageCache.get(entry.imageUrl);
    if (!img) {
      img = new Image();
      img.crossOrigin = 'anonymous';
      imageCache.set(entry.imageUrl, img);
      img.onload = () => onAsyncImageReady();
      img.src = entry.imageUrl;
    }

    if (img.complete && img.naturalWidth > 0) {
      const scale = Math.min(
        (frameW - 16) / img.naturalWidth,
        (frameH - 16) / img.naturalHeight
      );
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = leftPad + (frameW - dw) / 2;
      const dy = y + (frameH - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = '#5a4e40';
      ctx.font = '600 16px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ARCHIVAL PLATE', PAGE_CANVAS_W / 2, y + frameH / 2);
      ctx.textAlign = 'left';
    }

    y += frameH + 22;
    if (entry.caption) {
      ctx.fillStyle = '#4c4034';
      ctx.font = 'italic 20px "Cormorant Garamond", Georgia, serif';
      for (const line of wrapTextLines(ctx, entry.caption, maxW)) {
        ctx.fillText(line, leftPad, y);
        y += 24;
      }
      y += 10;
    }
  }

  ctx.fillStyle = '#251f18';
  ctx.font = '400 23px "Cormorant Garamond", Georgia, serif';
  for (const para of entry.body) {
    const lines = wrapTextLines(ctx, para, maxW);
    for (const line of lines) {
      if (y > PAGE_CANVAS_H - 170) break;
      ctx.fillText(line, leftPad, y);
      y += 31;
    }
    y += 14;
    if (y > PAGE_CANVAS_H - 170) break;
  }

  if (entry.clueHighlight) {
    const boxY = Math.min(Math.max(y + 6, PAGE_CANVAS_H - 196), PAGE_CANVAS_H - 176);
    ctx.fillStyle = 'rgba(180, 110, 32, 0.14)';
    ctx.fillRect(leftPad, boxY, maxW, 74);
    ctx.strokeStyle = 'rgba(148, 86, 20, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(leftPad, boxY, maxW, 74);
    ctx.fillStyle = '#5a2d10';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    let cy = boxY + 26;
    for (const line of wrapTextLines(ctx, entry.clueHighlight, maxW - 24).slice(0, 2)) {
      ctx.fillText(line, leftPad + 12, cy);
      cy += 22;
    }
  }
}

function buildStaticPageGeometry(
  width: number,
  height: number,
  isLeft: boolean
): THREE.PlaneGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 18, 4);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    // u runs 0 at spine edge -> 1 at outer page edge
    const u = isLeft ? (width * 0.5 - x) / width : (x + width * 0.5) / width;
    const arch = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * 0.055;
    const spineDip = -Math.exp(-u * 6) * 0.025;
    pos.setZ(i, arch + spineDip);
  }
  geom.computeVertexNormals();
  return geom;
}

export const Diary3DModal: React.FC<Diary3DModalProps> = ({
  collectedEntryIds,
  currentZone,
  areaLabel,
  initialEntryId,
  initialCategory,
  directorsPass = false,
  onWarpWing,
  onPlaySound,
  onClose,
}) => {
  const initialSelection = useMemo(() => {
    if (initialEntryId) {
      const target = DIARY_ENTRIES.find((e) => e.id === initialEntryId);
      if (target) {
        const list = getDiaryEntriesByCategory(collectedEntryIds, target.category);
        const idx = list.findIndex((e) => e.id === target.id);
        return {
          category: target.category,
          spread: idx >= 0 ? Math.floor(idx / 2) : 0,
        };
      }
    }
    return {
      category: initialCategory ?? ('log' as DiaryCategory),
      spread: 0,
    };
  }, [collectedEntryIds, initialCategory, initialEntryId]);

  const [category, setCategory] = useState<DiaryCategory>(initialSelection.category);
  const [spreadIndex, setSpreadIndex] = useState<number>(initialSelection.spread);
  const [warpOpen, setWarpOpen] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);

  const counts = useMemo(() => getDiaryCategoryCounts(collectedEntryIds), [collectedEntryIds]);
  const entries = useMemo(
    () => getDiaryEntriesByCategory(collectedEntryIds, category),
    [collectedEntryIds, category]
  );
  const totalSpreads = Math.max(1, Math.ceil(entries.length / 2));
  const safeSpread = Math.min(spreadIndex, totalSpreads - 1);

  const getSpreadContent = useCallback(
    (cat: DiaryCategory, idx: number): { left: PageSideContent; right: PageSideContent } => {
      const catEntries = getDiaryEntriesByCategory(collectedEntryIds, cat);
      const catLabel = CATEGORIES.find((c) => c.id === cat)?.label ?? 'Logs';
      if (catEntries.length === 0) {
        return {
          left: { kind: 'empty_cover', categoryLabel: catLabel, pageNum: 1 },
          right: { kind: 'empty_index', counts, pageNum: 2 },
        };
      }
      const leftEntry = catEntries[idx * 2];
      const rightEntry = catEntries[idx * 2 + 1];
      return {
        left: leftEntry
          ? { kind: 'entry', entry: leftEntry, pageNum: idx * 2 + 1 }
          : { kind: 'blank', pageNum: idx * 2 + 1 },
        right: rightEntry
          ? { kind: 'entry', entry: rightEntry, pageNum: idx * 2 + 2 }
          : { kind: 'blank', pageNum: idx * 2 + 2 },
      };
    },
    [collectedEntryIds, counts]
  );

  // Refs for WebGL scene, page-turn & zoom/pan engine
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const zoomRef = useRef(1);
  const textureUpdateRef = useRef<{
    drawSpread: (cat: DiaryCategory, idx: number) => void;
    triggerTurn: (
      dir: 'next' | 'prev',
      fromSpread: { left: PageSideContent; right: PageSideContent },
      toSpread: { left: PageSideContent; right: PageSideContent }
    ) => void;
    setTilt: (nx: number, ny: number) => void;
    setZoom: (nextZoom: number, panHintX?: number, panHintY?: number) => void;
    panByScreenDelta: (dx: number, dy: number) => void;
    getZoom: () => number;
  } | null>(null);

  const activeSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const touchPanRef = useRef<{ x: number; y: number } | null>(null);
  const pinchRef = useRef<{ dist: number; zoom: number; midX: number; midY: number } | null>(null);
  const pointerDragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const pendingTapTimerRef = useRef<number | null>(null);

  const applyZoom = useCallback((nextZoom: number, panHintX?: number, panHintY?: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    zoomRef.current = clamped;
    setZoomPct(Math.round(clamped * 100));
    textureUpdateRef.current?.setZoom(clamped, panHintX, panHintY);
  }, []);

  const stepZoom = useCallback(
    (delta: number) => {
      const current = textureUpdateRef.current?.getZoom() ?? zoomRef.current;
      applyZoom(current + delta);
    },
    [applyZoom]
  );

  const resetZoom = useCallback(() => {
    applyZoom(1, 0, 0);
  }, [applyZoom]);

  const handleSelectCategory = (nextCat: DiaryCategory) => {
    if (nextCat === category) return;
    onPlaySound('page_turn');
    setCategory(nextCat);
    setSpreadIndex(0);
  };

  const turnSpread = useCallback(
    (dir: 'next' | 'prev') => {
      const nextIdx = dir === 'next' ? safeSpread + 1 : safeSpread - 1;
      if (nextIdx < 0 || nextIdx >= totalSpreads) return;
      onPlaySound('page_turn');
      const fromSpread = getSpreadContent(category, safeSpread);
      const toSpread = getSpreadContent(category, nextIdx);
      textureUpdateRef.current?.triggerTurn(dir, fromSpread, toSpread);
      setSpreadIndex(nextIdx);
    },
    [category, getSpreadContent, onPlaySound, safeSpread, totalSpreads]
  );

  useEffect(() => {
    return () => {
      if (pendingTapTimerRef.current !== null) {
        window.clearTimeout(pendingTapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.code === 'KeyJ' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        turnSpread('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        turnSpread('prev');
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        stepZoom(ZOOM_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        stepZoom(-ZOOM_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, resetZoom, stepZoom, turnSpread]);

  // Sync static spread whenever category/entries change without an animated turn
  useEffect(() => {
    textureUpdateRef.current?.drawSpread(category, safeSpread);
  }, [category, safeSpread, collectedEntryIds]);

  // Initialize Three.js 3D Leather Diary WebGL stage
  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFallback(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    const onContextRestored = () => {
      setWebglFallback(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);

    // Three-point warm reading lamp lighting
    const ambientLight = new THREE.HemisphereLight(0xf6ecd9, 0x161210, 0.95);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffe7c2, 1.65);
    keyLight.position.set(1.4, 3.6, 2.8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9fb8d8, 0.55);
    rimLight.position.set(-2.4, 1.8, -2.5);
    scene.add(rimLight);

    const bookGroup = new THREE.Group();
    bookGroup.rotation.x = 0.24;
    scene.add(bookGroup);

    const pageW = 1.32;
    const pageH = 1.76;
    const coverW = pageW + 0.08;
    const coverH = pageH + 0.1;

    const leatherTex = createLeatherTexture();
    const leatherMat = new THREE.MeshStandardMaterial({
      map: leatherTex,
      roughness: 0.78,
      metalness: 0.06,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb68b3e,
      roughness: 0.32,
      metalness: 0.85,
    });
    const pageBlockMat = new THREE.MeshStandardMaterial({
      color: 0xd3c7ae,
      roughness: 0.92,
      metalness: 0.0,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0x6b181c,
      roughness: 0.72,
      metalness: 0.04,
    });

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [leatherMat, brassMat, pageBlockMat, ribbonMat];
    const textures: THREE.Texture[] = [leatherTex];

    // Back leather covers (left & right wings)
    const coverGeom = new THREE.BoxGeometry(coverW, coverH, 0.045);
    geometries.push(coverGeom);

    const leftCover = new THREE.Mesh(coverGeom, leatherMat);
    leftCover.position.set(-coverW * 0.5 - 0.04, 0, -0.075);
    leftCover.rotation.y = 0.035;
    bookGroup.add(leftCover);

    const rightCover = new THREE.Mesh(coverGeom, leatherMat);
    rightCover.position.set(coverW * 0.5 + 0.04, 0, -0.075);
    rightCover.rotation.y = -0.035;
    bookGroup.add(rightCover);

    // Arched leather spine + raised ribs
    const spineGeom = new THREE.CylinderGeometry(0.065, 0.065, coverH, 16, 1, false, 0, Math.PI);
    geometries.push(spineGeom);
    const spineMesh = new THREE.Mesh(spineGeom, leatherMat);
    spineMesh.rotation.z = 0;
    spineMesh.rotation.y = Math.PI * 0.5;
    spineMesh.position.set(0, 0, -0.095);
    bookGroup.add(spineMesh);

    const ribGeom = new THREE.TorusGeometry(0.068, 0.008, 8, 16, Math.PI);
    geometries.push(ribGeom);
    for (const ry of [-0.62, -0.31, 0, 0.31, 0.62]) {
      const rib = new THREE.Mesh(ribGeom, leatherMat);
      rib.position.set(0, ry, -0.095);
      rib.rotation.x = Math.PI * 0.5;
      rib.rotation.z = Math.PI;
      bookGroup.add(rib);
    }

    // Embossed brass corner hardware on outer cover corners
    const cornerGeom = new THREE.BoxGeometry(0.11, 0.11, 0.054);
    geometries.push(cornerGeom);
    const corners: Array<[number, number, number]> = [
      [-coverW - 0.01, coverH * 0.5 - 0.04, -0.075],
      [-coverW - 0.01, -coverH * 0.5 + 0.04, -0.075],
      [coverW + 0.01, coverH * 0.5 - 0.04, -0.075],
      [coverW + 0.01, -coverH * 0.5 + 0.04, -0.075],
    ];
    for (const [cx, cy, cz] of corners) {
      const cMesh = new THREE.Mesh(cornerGeom, brassMat);
      cMesh.position.set(cx, cy, cz);
      bookGroup.add(cMesh);
    }

    // Stacked page blocks
    const blockGeom = new THREE.BoxGeometry(pageW, pageH, 0.068);
    geometries.push(blockGeom);
    const leftBlock = new THREE.Mesh(blockGeom, pageBlockMat);
    leftBlock.position.set(-pageW * 0.5 - 0.015, 0, -0.032);
    bookGroup.add(leftBlock);

    const rightBlock = new THREE.Mesh(blockGeom, pageBlockMat);
    rightBlock.position.set(pageW * 0.5 + 0.015, 0, -0.032);
    bookGroup.add(rightBlock);

    // Burgundy silk bookmark ribbon descending from bottom spine
    const ribbonGeom = new THREE.PlaneGeometry(0.055, 0.34);
    geometries.push(ribbonGeom);
    const ribbonMesh = new THREE.Mesh(ribbonGeom, ribbonMat);
    ribbonMesh.position.set(0.02, -pageH * 0.5 - 0.14, -0.03);
    ribbonMesh.rotation.z = 0.09;
    bookGroup.add(ribbonMesh);

    // Dynamic page canvas & texture slots: Left static, Right static, Turning Front, Turning Back
    const makeCanvasSlot = () => {
      const c = document.createElement('canvas');
      c.width = PAGE_CANVAS_W;
      c.height = PAGE_CANVAS_H;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      textures.push(t);
      const m = new THREE.MeshStandardMaterial({
        map: t,
        roughness: 0.88,
        metalness: 0.0,
      });
      materials.push(m);
      return { canvas: c, tex: t, mat: m };
    };

    const leftSlot = makeCanvasSlot();
    const rightSlot = makeCanvasSlot();
    const turnFrontSlot = makeCanvasSlot();
    const turnBackSlot = makeCanvasSlot();

    const leftGeom = buildStaticPageGeometry(pageW, pageH, true);
    const rightGeom = buildStaticPageGeometry(pageW, pageH, false);
    geometries.push(leftGeom, rightGeom);

    const leftPageMesh = new THREE.Mesh(leftGeom, leftSlot.mat);
    leftPageMesh.position.set(-pageW * 0.5 - 0.008, 0, 0.008);
    bookGroup.add(leftPageMesh);

    const rightPageMesh = new THREE.Mesh(rightGeom, rightSlot.mat);
    rightPageMesh.position.set(pageW * 0.5 + 0.008, 0, 0.008);
    bookGroup.add(rightPageMesh);

    // Curling turning leaf group pivoted at x = 0 spine hinge
    const turnPivot = new THREE.Group();
    turnPivot.position.set(0, 0, 0.015);
    turnPivot.visible = false;
    bookGroup.add(turnPivot);

    const segsX = 24;
    const segsY = 8;
    const turnFrontGeom = new THREE.PlaneGeometry(pageW, pageH, segsX, segsY);
    turnFrontGeom.translate(pageW * 0.5 + 0.008, 0, 0);
    const turnBackGeom = new THREE.PlaneGeometry(pageW, pageH, segsX, segsY);
    turnBackGeom.translate(pageW * 0.5 + 0.008, 0, 0);
    // Flip back-face UVs & normals by rotating geometry around Y? No: mirror front & back separately!
    geometries.push(turnFrontGeom, turnBackGeom);

    const baseTurnPositions = new Float32Array(
      (turnFrontGeom.attributes.position as THREE.BufferAttribute).array as Float32Array
    );

    const turnFrontMesh = new THREE.Mesh(turnFrontGeom, turnFrontSlot.mat);
    turnPivot.add(turnFrontMesh);

    const turnBackMat = new THREE.MeshStandardMaterial({
      map: turnBackSlot.tex,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    materials.push(turnBackMat);

    // Flip horizontal UVs on back face so text reads left-to-right when folded to the left side
    const backUv = turnBackGeom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < backUv.count; i += 1) {
      backUv.setX(i, 1 - backUv.getX(i));
    }
    backUv.needsUpdate = true;

    const turnBackMesh = new THREE.Mesh(turnBackGeom, turnBackMat);
    turnBackMesh.position.z = -0.002;
    turnPivot.add(turnBackMesh);

    const animState = {
      active: false,
      dir: 'next' as 'next' | 'prev',
      progress: 0,
      duration: 0.58,
      pendingLeft: null as PageSideContent | null,
      pendingRight: null as PageSideContent | null,
    };

    const targetTilt = { x: 0, y: 0 };
    const currentTilt = { x: 0, y: 0 };
    const zoomState = { target: zoomRef.current, current: zoomRef.current };
    const panState = { targetX: 0, targetY: 0, currentX: 0, currentY: 0 };
    let baseCamDist = 3.6;

    const clampPan = (px: number, py: number, z: number) => {
      if (z <= 1.02) return { x: 0, y: 0 };
      const factor = 1 - 1 / z;
      const maxX = 1.42 * factor;
      const maxY = 0.96 * factor;
      return {
        x: Math.min(maxX, Math.max(-maxX, px)),
        y: Math.min(maxY, Math.max(-maxY, py)),
      };
    };

    const applyPageCurl = (p: number) => {
      const fPos = turnFrontGeom.attributes.position as THREE.BufferAttribute;
      const bPos = turnBackGeom.attributes.position as THREE.BufferAttribute;
      const curlWave = Math.sin(p * Math.PI);
      const lift = curlWave * 0.24;

      for (let i = 0; i < fPos.count; i += 1) {
        const bx = baseTurnPositions[i * 3];
        const by = baseTurnPositions[i * 3 + 1];
        const u = Math.min(1, Math.max(0, (bx - 0.008) / pageW));
        const bowZ = Math.sin(u * Math.PI) * lift + Math.sin(u * Math.PI * 0.5) * 0.04;
        const bendX = bx - Math.pow(u, 2) * curlWave * 0.08;
        fPos.setXYZ(i, bendX, by, bowZ);
        bPos.setXYZ(i, bendX, by, bowZ - 0.0015);
      }
      fPos.needsUpdate = true;
      bPos.needsUpdate = true;
      turnFrontGeom.computeVertexNormals();
      turnBackGeom.computeVertexNormals();
    };

    let lastDrawnCat: DiaryCategory = category;
    let lastDrawnSpread = safeSpread;

    const redrawCurrentSpread = () => {
      const spread = getSpreadContent(lastDrawnCat, lastDrawnSpread);
      renderPageCanvas(
        leftSlot.canvas,
        spread.left,
        true,
        imageCacheRef.current,
        redrawCurrentSpread
      );
      leftSlot.tex.needsUpdate = true;
      renderPageCanvas(
        rightSlot.canvas,
        spread.right,
        false,
        imageCacheRef.current,
        redrawCurrentSpread
      );
      rightSlot.tex.needsUpdate = true;
    };

    textureUpdateRef.current = {
      drawSpread: (cat, idx) => {
        lastDrawnCat = cat;
        lastDrawnSpread = idx;
        if (animState.active) return;
        redrawCurrentSpread();
      },
      triggerTurn: (dir, fromSpread, toSpread) => {
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        animState.duration = reducedMotion ? 0.04 : 0.56;
        animState.dir = dir;
        animState.progress = 0;
        animState.active = true;

        if (dir === 'next') {
          // Turning right page over to left:
          // Left base remains fromSpread.left until turn finishes; Right base immediately shows toSpread.right
          renderPageCanvas(
            leftSlot.canvas,
            fromSpread.left,
            true,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          leftSlot.tex.needsUpdate = true;
          renderPageCanvas(
            rightSlot.canvas,
            toSpread.right,
            false,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          rightSlot.tex.needsUpdate = true;

          // Turning leaf front = old right page, back = new left page
          renderPageCanvas(
            turnFrontSlot.canvas,
            fromSpread.right,
            false,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          turnFrontSlot.tex.needsUpdate = true;
          renderPageCanvas(
            turnBackSlot.canvas,
            toSpread.left,
            true,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          turnBackSlot.tex.needsUpdate = true;
          turnPivot.rotation.y = 0;
        } else {
          // Turning left page back to right:
          // Right base remains fromSpread.right until turn finishes; Left base immediately shows toSpread.left
          renderPageCanvas(
            leftSlot.canvas,
            toSpread.left,
            true,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          leftSlot.tex.needsUpdate = true;
          renderPageCanvas(
            rightSlot.canvas,
            fromSpread.right,
            false,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          rightSlot.tex.needsUpdate = true;

          // Turning leaf front = new right page, back = old left page
          renderPageCanvas(
            turnFrontSlot.canvas,
            toSpread.right,
            false,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          turnFrontSlot.tex.needsUpdate = true;
          renderPageCanvas(
            turnBackSlot.canvas,
            fromSpread.left,
            true,
            imageCacheRef.current,
            redrawCurrentSpread
          );
          turnBackSlot.tex.needsUpdate = true;
          turnPivot.rotation.y = -Math.PI;
        }

        animState.pendingLeft = toSpread.left;
        animState.pendingRight = toSpread.right;
        applyPageCurl(0);
        turnPivot.visible = true;
      },
      setTilt: (nx, ny) => {
        targetTilt.x = ny * 0.06;
        targetTilt.y = nx * 0.08;
      },
      setZoom: (nextZoom, panHintX, panHintY) => {
        const clampedZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
        zoomState.target = clampedZ;
        if (clampedZ <= 1.02) {
          panState.targetX = 0;
          panState.targetY = 0;
        } else {
          const rawX = panHintX !== undefined ? panHintX : panState.targetX;
          const rawY = panHintY !== undefined ? panHintY : panState.targetY;
          const clamped = clampPan(rawX, rawY, clampedZ);
          panState.targetX = clamped.x;
          panState.targetY = clamped.y;
        }
      },
      panByScreenDelta: (dx, dy) => {
        const h = Math.max(1, container.clientHeight);
        const effDist = baseCamDist / Math.max(1, zoomState.current);
        const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * effDist;
        const ratio = visH / h;
        const next = clampPan(
          panState.targetX - dx * ratio,
          panState.targetY + dy * ratio,
          zoomState.target
        );
        panState.targetX = next.x;
        panState.targetY = next.y;
      },
      getZoom: () => zoomState.target,
    };

    // Draw initial spread
    redrawCurrentSpread();

    const fitCameraToViewport = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Fit the ~2.85 wide open spread cleanly inside portrait mobile as well as desktop
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const hFovHalf = Math.atan(Math.tan(vFovRad * 0.5) * camera.aspect);
      const distForWidth = 1.56 / Math.max(0.24, Math.tan(hFovHalf));
      const distForHeight = 1.12 / Math.tan(vFovRad * 0.5);
      baseCamDist = Math.max(3.3, distForWidth, distForHeight);
      const effDist = baseCamDist / Math.max(1, zoomState.current);
      camera.position.set(panState.currentX, -0.34 / zoomState.current + panState.currentY, effDist);
      camera.lookAt(panState.currentX, 0.02 + panState.currentY, 0);
      camera.updateProjectionMatrix();
    };

    fitCameraToViewport();
    const ro = new ResizeObserver(fitCameraToViewport);
    ro.observe(container);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = -Math.sign(e.deltaY) * 0.22;
      const nextZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoomState.target + delta));
      let hintX = panState.targetX;
      let hintY = panState.targetY;
      if (nextZ > zoomState.target && zoomState.target <= 1.05) {
        const rect = container.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        hintX = nx * 0.72;
        hintY = -ny * 0.45;
      }
      zoomRef.current = nextZ;
      setZoomPct(Math.round(nextZ * 100));
      textureUpdateRef.current?.setZoom(nextZ, hintX, hintY);
    };
    container.addEventListener('wheel', onWheel, { passive: false });

    let rafId = 0;
    let prevTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      const lerpAlpha = Math.min(1, dt * 10);
      zoomState.current += (zoomState.target - zoomState.current) * lerpAlpha;
      panState.currentX += (panState.targetX - panState.currentX) * lerpAlpha;
      panState.currentY += (panState.targetY - panState.currentY) * lerpAlpha;

      const tiltWeight = Math.max(0, 1 - (zoomState.current - 1) * 1.4);
      currentTilt.x += (targetTilt.x * tiltWeight - currentTilt.x) * Math.min(1, dt * 8);
      currentTilt.y += (targetTilt.y * tiltWeight - currentTilt.y) * Math.min(1, dt * 8);
      bookGroup.rotation.x = 0.22 * (0.35 + 0.65 * tiltWeight) + currentTilt.x;
      bookGroup.rotation.y = currentTilt.y;

      const effDist = baseCamDist / Math.max(1, zoomState.current);
      camera.position.set(
        panState.currentX,
        (-0.34 * tiltWeight) / zoomState.current + panState.currentY,
        effDist
      );
      camera.lookAt(panState.currentX, 0.02 + panState.currentY, 0);

      if (animState.active) {
        animState.progress = Math.min(1, animState.progress + dt / animState.duration);
        const t = animState.progress;
        // Smoothstep ease
        const eased = t * t * (3 - 2 * t);
        const angle =
          animState.dir === 'next' ? -eased * Math.PI : -(1 - eased) * Math.PI;
        turnPivot.rotation.y = angle;
        applyPageCurl(eased);

        if (animState.progress >= 1) {
          animState.active = false;
          turnPivot.visible = false;
          if (animState.pendingLeft && animState.pendingRight) {
            renderPageCanvas(
              leftSlot.canvas,
              animState.pendingLeft,
              true,
              imageCacheRef.current,
              redrawCurrentSpread
            );
            leftSlot.tex.needsUpdate = true;
            renderPageCanvas(
              rightSlot.canvas,
              animState.pendingRight,
              false,
              imageCacheRef.current,
              redrawCurrentSpread
            );
            rightSlot.tex.needsUpdate = true;
          }
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      renderer.dispose();
      textureUpdateRef.current = null;
    };
    // Mount WebGL stage once per modal open; updates run via refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentSpread = useMemo(
    () => getSpreadContent(category, safeSpread),
    [category, getSpreadContent, safeSpread]
  );

  const toggleDoubleTapZoom = (clientX: number, clientY: number, rect: DOMRect) => {
    const cur = textureUpdateRef.current?.getZoom() ?? zoomRef.current;
    if (cur > 1.1) {
      applyZoom(1, 0, 0);
      return;
    }
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    applyZoom(2.05, nx * 0.72, -ny * 0.48);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    pointerDragRef.current = {
      active: e.button === 0,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' && pointerDragRef.current.active) {
      const dx = e.clientX - pointerDragRef.current.x;
      const dy = e.clientY - pointerDragRef.current.y;
      if (Math.hypot(dx, dy) > 3) {
        pointerDragRef.current.moved = true;
      }
      if ((textureUpdateRef.current?.getZoom() ?? zoomRef.current) > 1.03) {
        textureUpdateRef.current?.panByScreenDelta(dx, dy);
      }
      pointerDragRef.current.x = e.clientX;
      pointerDragRef.current.y = e.clientY;
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    textureUpdateRef.current?.setTilt(nx, ny);
  };

  const handleStagePointerUp = () => {
    pointerDragRef.current.active = false;
  };

  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length >= 2) {
      if (pendingTapTimerRef.current !== null) {
        window.clearTimeout(pendingTapTimerRef.current);
        pendingTapTimerRef.current = null;
      }
      activeSwipeRef.current = null;
      touchPanRef.current = null;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      pinchRef.current = {
        dist: Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
        zoom: textureUpdateRef.current?.getZoom() ?? zoomRef.current,
        midX: (t0.clientX + t1.clientX) * 0.5,
        midY: (t0.clientY + t1.clientY) * 0.5,
      };
      return;
    }
    const t = e.changedTouches[0];
    if (!t) return;
    pinchRef.current = null;
    activeSwipeRef.current = { x: t.clientX, y: t.clientY, time: performance.now() };
    touchPanRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length >= 2 && pinchRef.current) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const midX = (t0.clientX + t1.clientX) * 0.5;
      const midY = (t0.clientY + t1.clientY) * 0.5;
      const nextZ = pinchRef.current.zoom * (dist / pinchRef.current.dist);
      applyZoom(nextZ);
      textureUpdateRef.current?.panByScreenDelta(midX - pinchRef.current.midX, midY - pinchRef.current.midY);
      pinchRef.current.midX = midX;
      pinchRef.current.midY = midY;
      return;
    }
    if (e.touches.length === 1 && touchPanRef.current && (textureUpdateRef.current?.getZoom() ?? zoomRef.current) > 1.03) {
      const t = e.touches[0];
      textureUpdateRef.current?.panByScreenDelta(t.clientX - touchPanRef.current.x, t.clientY - touchPanRef.current.y);
      touchPanRef.current.x = t.clientX;
      touchPanRef.current.y = t.clientY;
    }
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
    touchPanRef.current = null;
    const start = activeSwipeRef.current;
    activeSwipeRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const zoomed = (textureUpdateRef.current?.getZoom() ?? zoomRef.current) > 1.04;

    if (!zoomed && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        turnSpread('next');
      } else {
        turnSpread('prev');
      }
      return;
    }

    if (Math.hypot(dx, dy) < 14) {
      const now = performance.now();
      const prevTap = lastTapRef.current;
      const rect = e.currentTarget.getBoundingClientRect();
      if (now - prevTap.time < 280 && Math.hypot(t.clientX - prevTap.x, t.clientY - prevTap.y) < 36) {
        if (pendingTapTimerRef.current !== null) {
          window.clearTimeout(pendingTapTimerRef.current);
          pendingTapTimerRef.current = null;
        }
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        toggleDoubleTapZoom(t.clientX, t.clientY, rect);
        return;
      }

      lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };
      if (!zoomed) {
        const relX = (t.clientX - rect.left) / Math.max(1, rect.width);
        if (relX < 0.34 || relX > 0.66) {
          if (pendingTapTimerRef.current !== null) {
            window.clearTimeout(pendingTapTimerRef.current);
          }
          pendingTapTimerRef.current = window.setTimeout(() => {
            pendingTapTimerRef.current = null;
            if (relX < 0.34) turnSpread('prev');
            else turnSpread('next');
          }, 210);
        }
      }
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ('ontouchstart' in window && navigator.maxTouchPoints > 0) return;
    if (pointerDragRef.current.moved) {
      pointerDragRef.current.moved = false;
      return;
    }
    if ((textureUpdateRef.current?.getZoom() ?? zoomRef.current) > 1.04) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.34 || relX > 0.66) {
      if (pendingTapTimerRef.current !== null) {
        window.clearTimeout(pendingTapTimerRef.current);
      }
      pendingTapTimerRef.current = window.setTimeout(() => {
        pendingTapTimerRef.current = null;
        if (relX < 0.34) turnSpread('prev');
        else turnSpread('next');
      }, 210);
    }
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (pendingTapTimerRef.current !== null) {
      window.clearTimeout(pendingTapTimerRef.current);
      pendingTapTimerRef.current = null;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    toggleDoubleTapZoom(e.clientX, e.clientY, rect);
  };

  const fallbackScaleClass =
    zoomPct >= 220
      ? 'origin-top scale-150'
      : zoomPct >= 150
        ? 'origin-top scale-125'
        : zoomPct >= 118
          ? 'origin-top scale-110'
          : 'scale-100';

  return (
    <div className="fixed inset-0 z-30 flex h-[100dvh] w-[100dvw] flex-col bg-[#050608]/92 backdrop-blur-sm text-[#E8E6E1]">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1E242B] bg-[#090B0E]/90 px-3 py-2 sm:px-5 sm:py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 shrink-0 text-[#F59E0B]" />
            <h2 className="font-display text-lg sm:text-xl font-semibold text-white truncate">
              Notebook
            </h2>
            <span className="hidden sm:inline font-mono-osd text-xs text-[#6B7280]">·</span>
            <span className="hidden sm:inline font-mono-osd text-xs text-[#9CA3AF] truncate">
              <MapPin className="mr-1 inline h-3 w-3 text-[#F59E0B]" />
              {ZONE_METADATA[currentZone].tapeMarker} · {areaLabel}
            </span>
          </div>
          <div className="sm:hidden truncate font-mono-osd text-[10px] text-[#9CA3AF]">
            {ZONE_METADATA[currentZone].tapeMarker} · {areaLabel}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center border border-[#2C3540] bg-[#14181F]">
            <button
              type="button"
              onClick={() => stepZoom(-ZOOM_STEP)}
              disabled={zoomPct <= 100}
              className="inline-flex min-h-[40px] min-w-[38px] items-center justify-center px-2 text-[#E8E6E1] hover:text-[#F59E0B] disabled:opacity-35"
              aria-label="Zoom out notebook"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={resetZoom}
              disabled={zoomPct <= 100}
              className="min-h-[40px] border-x border-[#232A33] px-2 font-mono-osd text-[11px] text-[#F59E0B] tabular-nums disabled:text-[#9CA3AF]"
              aria-label="Reset notebook zoom"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              onClick={() => stepZoom(ZOOM_STEP)}
              disabled={zoomPct >= Math.round(MAX_ZOOM * 100)}
              className="inline-flex min-h-[40px] min-w-[38px] items-center justify-center px-2 text-[#E8E6E1] hover:text-[#F59E0B] disabled:opacity-35"
              aria-label="Zoom in notebook"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          {directorsPass && onWarpWing && (
            <button
              type="button"
              onClick={() => setWarpOpen((v) => !v)}
              className={`min-h-[40px] sm:min-h-[44px] border px-2.5 sm:px-3 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 ${
                warpOpen
                  ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                  : 'border-[#2C3540] bg-[#14181F] text-[#E8E6E1] hover:border-[#F59E0B]'
              }`}
            >
              Warp
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] items-center justify-center gap-1.5 border border-[#2C3540] bg-[#14181F] px-2.5 sm:px-3 py-2 font-mono-osd text-xs text-[#E8E6E1] hover:border-[#F59E0B] hover:text-white whitespace-nowrap shrink-0"
            aria-label="Close Notebook"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      {directorsPass && onWarpWing && warpOpen && (
        <div className="shrink-0 border-b border-[#1E242B] bg-[#0E1217] px-3 py-2 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5 max-h-28 overflow-y-auto vhs-scroll">
            {WING_WARPS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  setWarpOpen(false);
                  onWarpWing(w.id);
                }}
                className="min-h-[36px] border border-[#2C3540] bg-[#14181F] px-2.5 py-1 font-mono-osd text-[11px] text-[#E8E6E1] hover:border-[#F59E0B] hover:text-white whitespace-nowrap shrink-0"
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {!webglFallback ? (
          <div
            ref={stageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            onTouchStart={handleStageTouchStart}
            onTouchMove={handleStageTouchMove}
            onTouchEnd={handleStageTouchEnd}
            onClick={handleStageClick}
            onDoubleClick={handleStageDoubleClick}
            className={`h-full w-full touch-none select-none ${
              zoomPct > 104 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
            }`}
            aria-label="Interactive 3D leather notebook"
          />
        ) : (
          <div className="vhs-scroll h-full w-full overflow-auto p-4 md:p-8">
            <div className={`grid grid-cols-1 gap-3 md:grid-cols-2 transition-transform ${fallbackScaleClass}`}>
              {[currentSpread.left, currentSpread.right].map((side, idx) => (
                <div
                  key={idx}
                  className="border border-[#4a3e30] bg-[#efe7d4] p-5 text-[#1f1b16] shadow-md"
                >
                  {side.kind === 'entry' ? (
                    <div className="space-y-3">
                      <div className="font-mono-osd text-xs text-[#6b241c]">{side.entry.code}</div>
                      <h3 className="font-display text-2xl font-bold">{side.entry.title}</h3>
                      {side.entry.imageUrl && (
                        <img
                          src={side.entry.imageUrl}
                          alt={side.entry.title}
                          referrerPolicy="no-referrer"
                          className="max-h-56 w-full border border-[#2a221a]/30 object-contain bg-[#d8ccb4]"
                        />
                      )}
                      {side.entry.body.map((p, pi) => (
                        <p key={pi} className="font-display text-lg leading-relaxed">
                          {p}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-full flex-col justify-center space-y-2 py-8">
                      <div className="font-mono-osd text-xs text-[#6b241c]">
                        WRETCHWOOD NOTEBOOK
                      </div>
                      <h3 className="font-display text-2xl font-bold">
                        {side.kind === 'empty_cover' ? `${side.categoryLabel} · Empty` : 'Bound Volume'}
                      </h3>
                      <p className="text-sm text-[#4a3e30]">
                        Discovered logs, maps, photographs, and items appear here automatically.
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-[#1E242B] bg-[#090B0E]/95 px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`min-h-[44px] border px-2 sm:px-3.5 py-2 font-mono-osd text-[11px] sm:text-xs transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                      : 'border-[#232A33] bg-[#14181F] text-[#D1D5DB] hover:border-[#F59E0B]/60 hover:text-white'
                  }`}
                >
                  {cat.label} · {counts[cat.id]}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => turnSpread('prev')}
              disabled={safeSpread <= 0}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 border border-[#2C3540] bg-[#14181F] px-3 py-2 font-mono-osd text-xs text-[#E8E6E1] hover:border-[#F59E0B] disabled:opacity-35 whitespace-nowrap shrink-0"
              aria-label="Previous spread"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Prev</span>
            </button>

            <span className="font-mono-osd text-xs text-[#9CA3AF] tabular-nums whitespace-nowrap">
              Spread {safeSpread + 1} / {totalSpreads}
            </span>

            <button
              type="button"
              onClick={() => turnSpread('next')}
              disabled={safeSpread >= totalSpreads - 1}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 border border-[#2C3540] bg-[#14181F] px-3 py-2 font-mono-osd text-xs text-[#E8E6E1] hover:border-[#F59E0B] disabled:opacity-35 whitespace-nowrap shrink-0"
              aria-label="Next spread"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
