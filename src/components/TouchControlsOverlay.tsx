import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Eye, Flashlight, Hand, PersonStanding, Shield, Sun, ZoomIn } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface TouchControlsOverlayProps {
  hud: HudSnapshot;
  onMove: (moveRight: number, moveForward: number, sprinting: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onPinchZoom: (scaleRatio: number) => void;
  onInteract: () => void;
  onOpenDiary: () => void;
  onToggleLamp: () => void;
  onToggleHeavyTorch: () => void;
  onToggleNightVision: () => void;
  onToggleZoom: () => void;
  onToggleCrouch: () => void;
  onToggleCrucifix: () => void;
  onCastCrucifix: () => void;
}

const TouchControlsOverlayComponent: React.FC<TouchControlsOverlayProps> = ({
  hud,
  onMove,
  onLookDelta,
  onPinchZoom,
  onInteract,
  onOpenDiary,
  onToggleLamp,
  onToggleHeavyTorch,
  onToggleNightVision,
  onToggleZoom,
  onToggleCrouch,
  onToggleCrucifix,
  onCastCrucifix,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickTouchIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const moveVecRef = useRef<{ right: number; forward: number }>({ right: 0, forward: 0 });

  const [stickActive, setStickActive] = useState(false);
  const [sprintLocked, setSprintLocked] = useState(false);
  const stickRadiusRef = useRef<number>(40);

  useEffect(() => {
    if (hud.stamina <= 1 || hud.isCrouching || hud.isHiddenInLocker) {
      setSprintLocked(false);
    }
  }, [hud.stamina, hud.isCrouching, hud.isHiddenInLocker]);

  useEffect(() => {
    onMove(moveVecRef.current.right, moveVecRef.current.forward, sprintLocked);
  }, [sprintLocked, onMove]);

  useEffect(() => {
    const lookTouches = lookTouchesRef.current;
    return () => {
      stickTouchIdRef.current = null;
      lookTouches.clear();
      pinchDistRef.current = null;
      moveVecRef.current = { right: 0, forward: 0 };
      onMove(0, 0, false);
    };
  }, [onMove]);

  const setKnobTransform = (x: number, y: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  const updateStickFromTouch = (clientX: number, clientY: number) => {
    const maxRadius = stickRadiusRef.current;
    const dx = clientX - stickCenterRef.current.x;
    const dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxRadius, dist);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = dist > maxRadius ? Math.cos(angle) * clampedDist : dx;
    const ky = dist > maxRadius ? Math.sin(angle) * clampedDist : dy;

    setKnobTransform(kx, ky);
    const normR = Math.abs(kx) < 4 ? 0 : kx / maxRadius;
    const normF = Math.abs(ky) < 4 ? 0 : -ky / maxRadius;
    if (
      Math.abs(normR - moveVecRef.current.right) > 0.004 ||
      Math.abs(normF - moveVecRef.current.forward) > 0.004
    ) {
      moveVecRef.current = { right: normR, forward: normF };
      onMove(normR, normF, sprintLocked);
    }
  };

  const resetStick = () => {
    stickTouchIdRef.current = null;
    setStickActive(false);
    setKnobTransform(0, 0);
    if (moveVecRef.current.right !== 0 || moveVecRef.current.forward !== 0) {
      moveVecRef.current = { right: 0, forward: 0 };
      onMove(0, 0, sprintLocked);
    }
  };

  const handleStickTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickTouchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    if (!touch || !stickRef.current) return;
    const rect = stickRef.current.getBoundingClientRect();
    stickRadiusRef.current = Math.max(28, rect.width * 0.36);
    stickCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    stickTouchIdRef.current = touch.identifier;
    setStickActive(true);
    updateStickFromTouch(touch.clientX, touch.clientY);
  };

  const handleStickTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      if (t.identifier === stickTouchIdRef.current) {
        updateStickFromTouch(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleStickTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      if (e.changedTouches[i].identifier === stickTouchIdRef.current) {
        resetStick();
        break;
      }
    }
  };

  const getPinchDistance = (): number | null => {
    const pts = Array.from(lookTouchesRef.current.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  const handleLookTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      if (t.identifier === stickTouchIdRef.current) continue;
      lookTouchesRef.current.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    if (lookTouchesRef.current.size >= 2) {
      pinchDistRef.current = getPinchDistance();
    } else {
      pinchDistRef.current = null;
    }
  };

  const handleLookTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    let singleDeltaX = 0;
    let singleDeltaY = 0;
    const isSingle = lookTouchesRef.current.size === 1;

    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      const prev = lookTouchesRef.current.get(t.identifier);
      if (!prev) continue;
      if (isSingle) {
        singleDeltaX += t.clientX - prev.x;
        singleDeltaY += t.clientY - prev.y;
      }
      prev.x = t.clientX;
      prev.y = t.clientY;
    }

    if (lookTouchesRef.current.size >= 2) {
      const nextDist = getPinchDistance();
      if (nextDist && pinchDistRef.current && pinchDistRef.current > 10) {
        onPinchZoom(nextDist / pinchDistRef.current);
      }
      pinchDistRef.current = nextDist;
    } else if (isSingle && (singleDeltaX !== 0 || singleDeltaY !== 0)) {
      onLookDelta(singleDeltaX, singleDeltaY);
    }
  };

  const handleLookTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      lookTouchesRef.current.delete(e.changedTouches[i].identifier);
    }
    if (lookTouchesRef.current.size >= 2) {
      pinchDistRef.current = getPinchDistance();
    } else {
      pinchDistRef.current = null;
    }
  };

  const canInteract = hud.isHiddenInLocker || Boolean(hud.targetPrompt);
  const interactText = hud.isHiddenInLocker ? 'Exit Locker' : hud.targetPrompt ?? 'Interact';

  return (
    <div className="pointer-events-none fixed inset-0 z-15">
      <div
        onTouchStart={handleLookTouchStart}
        onTouchMove={handleLookTouchMove}
        onTouchEnd={handleLookTouchEnd}
        onTouchCancel={handleLookTouchEnd}
        className="pointer-events-auto fixed inset-0 top-14 touch-none"
        aria-label="Multi-touch drag to look and pinch to zoom"
      />

      <div className="pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 flex flex-col items-start gap-2 sm:bottom-6 sm:left-6">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={hud.isCrouching || hud.isHiddenInLocker}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={() => setSprintLocked((prev) => !prev)}
            className={`inline-flex min-h-[44px] min-w-[78px] items-center justify-center gap-1.5 border px-3 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 touch-none ${
              hud.isCrouching || hud.isHiddenInLocker
                ? 'border-[#1F252D] bg-[#090B0E]/60 text-[#4B5563]'
                : sprintLocked
                  ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                  : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
            }`}
          >
            <PersonStanding className="h-4 w-4" />
            {sprintLocked ? 'Sprint ON' : 'Sprint'}
          </button>

          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={onToggleCrouch}
            className={`inline-flex min-h-[44px] min-w-[78px] items-center justify-center gap-1.5 border px-3 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 touch-none ${
              hud.isCrouching
                ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
            }`}
          >
            <ChevronDown className="h-4 w-4" />
            {hud.isHiddenInLocker ? 'Exit' : hud.isCrouching ? 'Stand' : 'Crouch'}
          </button>
        </div>

        <div
          ref={stickRef}
          onTouchStart={handleStickTouchStart}
          onTouchMove={handleStickTouchMove}
          onTouchEnd={handleStickTouchEnd}
          onTouchCancel={handleStickTouchEnd}
          className={`relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border touch-none transition-colors ${
            stickActive
              ? 'border-[#F59E0B]/80 bg-[#090B0E]/80'
              : 'border-[#2C3540] bg-[#090B0E]/60'
          }`}
          aria-label="Movement thumbstick"
        >
          <div className="pointer-events-none h-20 w-20 sm:h-22 sm:w-22 rounded-full border border-white/15" />
          <div
            ref={knobRef}
            className={`pointer-events-none absolute h-11 w-11 sm:h-12 sm:w-12 rounded-full border transition-colors ${
              stickActive
                ? 'border-[#F59E0B] bg-[#F59E0B]/90'
                : 'border-[#E8E6E1]/60 bg-[#E8E6E1]/30'
            }`}
            style={{ transform: 'translate3d(0px, 0px, 0)' }}
          />
        </div>
      </div>

      <div className="pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-3 flex flex-col items-end gap-1.5 sm:bottom-6 sm:right-6 sm:gap-2">
        <button
          type="button"
          onTouchStart={(e) => e.stopPropagation()}
          onClick={onInteract}
          disabled={!canInteract}
          className={`inline-flex min-h-[48px] min-w-[132px] max-w-[196px] items-center justify-center gap-2 border px-3.5 py-2 font-mono-osd text-xs transition-colors touch-none ${
            canInteract
              ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black active:bg-[#FBBF24]'
              : 'border-[#232A33] bg-[#090B0E]/75 text-[#6B7280]'
          }`}
        >
          <Hand className="h-4 w-4 shrink-0" />
          <span className="truncate">{interactText}</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={onOpenDiary}
            className="inline-flex min-h-[44px] min-w-[74px] items-center justify-center gap-1.5 border border-[#2C3540] bg-[#090B0E]/85 px-2.5 py-2 font-mono-osd text-xs text-[#E8E6E1] active:border-[#F59E0B] whitespace-nowrap shrink-0 touch-none"
          >
            <BookOpen className="h-4 w-4 text-[#F59E0B]" />
            <span>Notebook</span>
          </button>

          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={onToggleLamp}
            className={`inline-flex min-h-[44px] min-w-[74px] items-center justify-center gap-1.5 border px-2.5 py-2 font-mono-osd text-xs whitespace-nowrap shrink-0 touch-none ${
              hud.flashlightOn
                ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
            }`}
          >
            <Flashlight className="h-4 w-4" />
            <span>Lamp</span>
          </button>

          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={onToggleNightVision}
            className={`inline-flex min-h-[44px] min-w-[74px] items-center justify-center gap-1.5 border px-2.5 py-2 font-mono-osd text-xs whitespace-nowrap shrink-0 touch-none ${
              hud.nightVisionOn
                ? 'border-[#10B981] bg-[#10B981] font-semibold text-black'
                : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
            }`}
          >
            <Eye className="h-4 w-4" />
            <span>IR</span>
          </button>

          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={onToggleZoom}
            className={`inline-flex min-h-[44px] min-w-[74px] items-center justify-center gap-1.5 border px-2.5 py-2 font-mono-osd text-xs whitespace-nowrap shrink-0 touch-none ${
              hud.zoomLevel > 1.2
                ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
            }`}
          >
            <ZoomIn className="h-4 w-4" />
            <span className="tabular-nums">
              {hud.zoomLevel > 1.1 ? `${hud.zoomLevel.toFixed(1)}x` : 'Zoom'}
            </span>
          </button>

          {hud.hasHeavyTorch && (
            <button
              type="button"
              onTouchStart={(e) => e.stopPropagation()}
              onClick={onToggleHeavyTorch}
              className={`col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 border px-2.5 py-2 font-mono-osd text-xs whitespace-nowrap shrink-0 touch-none ${
                hud.heavyTorchOn
                  ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                  : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
              }`}
            >
              <Sun className="h-4 w-4" />
              <span>Torch</span>
            </button>
          )}

          {hud.hasCrucifix && (
            <>
              <button
                type="button"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={onToggleCrucifix}
                className={`inline-flex min-h-[44px] min-w-[74px] items-center justify-center gap-1.5 border px-2.5 py-2 font-mono-osd text-xs whitespace-nowrap shrink-0 touch-none ${
                  hud.crucifixHeld
                    ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                    : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
                }`}
              >
                <svg viewBox="0 0 16 16" className="h-4 w-4 fill-current" aria-hidden="true">
                  <path d="M7 1.5h2V5h3.5v2H9v7.5H7V7H3.5V5H7V1.5z" />
                </svg>
                <span>Cross</span>
              </button>

              <button
                type="button"
                disabled={hud.crucifixCooldown > 0}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={onCastCrucifix}
                className={`inline-flex min-h-[44px] min-w-[74px] items-center justify-center gap-1.5 border px-2.5 py-2 font-mono-osd text-xs whitespace-nowrap shrink-0 touch-none ${
                  hud.crucifixCooldown > 0
                    ? 'border-[#1F252D] bg-[#090B0E]/65 text-[#6B7280]'
                    : hud.crucifixHeld
                      ? 'border-[#F59E0B] bg-[#1C1408] text-[#FBBF24] active:bg-[#F59E0B] active:text-black'
                      : 'border-[#2C3540] bg-[#090B0E]/85 text-[#E8E6E1]'
                }`}
              >
                <Shield className="h-4 w-4" />
                <span className="tabular-nums">
                  {hud.crucifixCooldown > 0 ? `${hud.crucifixCooldown}s` : 'Cast'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const TouchControlsOverlay = React.memo(TouchControlsOverlayComponent);
