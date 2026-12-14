import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';

interface DirectorsPassBoxProps {
  active: boolean;
  onRedeemCode: (code: string) => boolean;
  onDisable: () => void;
  compact?: boolean;
}

export const DirectorsPassBox: React.FC<DirectorsPassBoxProps> = ({
  active,
  onRedeemCode,
  onDisable,
  compact = false,
}) => {
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    const ok = onRedeemCode(code);
    if (ok) {
      setCode('');
      setFeedback('All Wings, Keys & Breaker Unlocked · Heavy Torch & Unlimited Power');
    } else {
      setFeedback('Invalid Pass Code');
    }
  };

  return (
    <div
      className={`border border-[#232A33] bg-[#0E1217] ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-2.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono-osd text-xs text-white">
          <KeyRound className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>Director’s Pass</span>
        </div>
        <span className={`font-mono-osd text-[11px] ${active ? 'text-[#10B981]' : 'text-[#9CA3AF]'}`}>
          {active ? 'ACTIVE' : 'LOCKED'}
        </span>
      </div>

      {active ? (
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <span className="text-xs text-[#D1D5DB]">
            All wings, keys &amp; breaker unlocked · All facility logs &amp; torch · Unlimited stamina &amp; battery · Wing fast-travel
          </span>
          <button
            type="button"
            onClick={() => {
              onDisable();
              setFeedback(null);
            }}
            className="border border-[#2C3540] bg-[#14181F] px-2.5 py-1 font-mono-osd text-[11px] text-[#E8E6E1] hover:border-[#E53935] hover:text-white whitespace-nowrap shrink-0"
          >
            Disable
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (feedback) setFeedback(null);
            }}
            placeholder="Enter pass code..."
            aria-label="Director's Pass code"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border border-[#232A33] bg-[#050608] px-3 py-1.5 font-mono-osd text-xs text-white placeholder:text-[#6B7280] focus:border-[#F59E0B] focus:outline-none"
          />
          <button
            type="submit"
            className="border border-[#2C3540] bg-[#14181F] px-3 py-1.5 font-mono-osd text-xs text-white hover:border-[#F59E0B] hover:bg-[#1E242B] whitespace-nowrap shrink-0"
          >
            Apply
          </button>
        </form>
      )}

      {feedback && !active && (
        <p className="font-mono-osd text-[11px] text-[#E53935]">{feedback}</p>
      )}
    </div>
  );
};
