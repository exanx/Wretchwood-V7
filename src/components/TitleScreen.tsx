import React from 'react';
import { Maximize2, Minimize2, Play, RotateCcw, Settings } from 'lucide-react';
import { DIFFICULTY_CONFIG, DIFFICULTY_ORDER } from '../game/storyData';
import { DifficultyMode } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  difficulty: DifficultyMode;
  isFullscreen: boolean;
  canFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSelectDifficulty: (mode: DifficultyMode) => void;
  onStartNew: () => void;
  onResume: () => void;
  onOpenSettings: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  difficulty,
  isFullscreen,
  canFullscreen,
  onToggleFullscreen,
  onSelectDifficulty,
  onStartNew,
  onResume,
  onOpenSettings,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex h-[100dvh] w-[100dvw] flex-col justify-between overflow-hidden text-[#E8E6E1]">
      <div className="pointer-events-none fixed inset-2.5 sm:inset-5">
        <div className="absolute left-0 top-0 h-5 w-5 sm:h-6 sm:w-6 border-l-2 border-t-2 border-[#E8E6E1]/40" />
        <div className="absolute right-0 top-0 h-5 w-5 sm:h-6 sm:w-6 border-r-2 border-t-2 border-[#E8E6E1]/40" />
        <div className="absolute bottom-0 left-0 h-5 w-5 sm:h-6 sm:w-6 border-b-2 border-l-2 border-[#E8E6E1]/40" />
        <div className="absolute bottom-0 right-0 h-5 w-5 sm:h-6 sm:w-6 border-b-2 border-r-2 border-[#E8E6E1]/40" />
      </div>

      <header className="relative flex shrink-0 items-start justify-between gap-3 bg-gradient-to-b from-[#090B0E]/90 via-[#090B0E]/55 to-transparent px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-5 sm:px-8 sm:pt-6">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-mono-osd text-[11px] tracking-widest text-[#D1D5DB]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <span
                className="inline-block h-2 w-2 bg-[#E53935] shadow-[0_0_8px_rgba(229,57,53,0.8)]"
                aria-hidden="true"
              />
              STBY
            </span>
            <span className="text-[#6B7280]" aria-hidden="true">·</span>
            <span className="text-[#F59E0B]">WRETCHWOOD 1984</span>
            <span className="hidden sm:inline text-[#6B7280]" aria-hidden="true">·</span>
            <span className="hidden sm:inline text-[#9CA3AF]">FIELD SURVEY</span>
          </div>
          <h1
            className="font-display text-2xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            Wretchwood State Hospital
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border border-[#2C3540] bg-[#090B0E]/85 px-3 py-2 font-mono-osd text-xs text-[#E8E6E1] transition-colors hover:border-[#F59E0B] hover:bg-[#14181F] whitespace-nowrap shrink-0"
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border border-[#2C3540] bg-[#090B0E]/85 px-3.5 py-2 font-mono-osd text-xs text-[#E8E6E1] transition-colors hover:border-[#F59E0B] hover:bg-[#14181F] whitespace-nowrap shrink-0"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4 text-[#F59E0B]" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      <div className="pointer-events-none min-h-0 flex-1" aria-hidden="true" />

      <footer className="relative shrink-0 bg-gradient-to-t from-[#090B0E]/95 via-[#090B0E]/75 to-transparent px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-7">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onStartNew}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 border border-[#E53935] bg-[#E53935] px-5 py-3 font-mono-osd text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#DC2626] active:scale-[0.99] whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-current" />
              Start Survey
            </button>

            {hasSave && (
              <button
                type="button"
                onClick={onResume}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 border border-[#2C3540] bg-[#090B0E]/90 px-5 py-3 font-mono-osd text-xs sm:text-sm font-medium text-[#E8E6E1] transition-colors hover:border-[#F59E0B] hover:bg-[#14181F] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-4 w-4 text-[#F59E0B]" />
                Resume Survey
              </button>
            )}
          </div>

          <div
            className="grid grid-cols-3 gap-1.5"
            role="radiogroup"
            aria-label="Optics & Pace Preset"
          >
            {DIFFICULTY_ORDER.map((mode) => {
              const cfg = DIFFICULTY_CONFIG[mode];
              const active = difficulty === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSelectDifficulty(mode)}
                  className={`min-h-[44px] border px-2 py-2 font-mono-osd text-[11px] sm:text-xs transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#F59E0B] bg-[#F59E0B] font-semibold text-black'
                      : 'border-[#232A33] bg-[#090B0E]/88 text-[#D1D5DB] hover:border-[#F59E0B]/60 hover:text-white'
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
        </div>
      </footer>
    </div>
  );
};
