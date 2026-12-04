import React from 'react';
import { Star, Crown } from 'lucide-react';
import {
  getTokenCoord,
  HOME_STRETCH_COORDS,
  OUTER_TRACK,
  STAR_TRACK_INDICES,
  START_TRACK_INDEX,
  YARD_SLOTS,
} from '../game/ludoEngine';
import type { LudoColor, LudoGameState, TokenState } from '../types/ludo';

interface LudoBoardProps {
  gameState: LudoGameState;
  movableTokenIds: number[];
  currentColor: LudoColor;
  onSelectToken: (tokenId: number) => void;
}

const COLOR_HEX: Record<LudoColor, { fill: string; ring: string; light: string; label: string }> = {
  red: { fill: '#DC2626', ring: '#FCA5A5', light: '#FEE2E2', label: 'লাল' },
  green: { fill: '#16A34A', ring: '#86EFAC', light: '#DCFCE7', label: 'সবুজ' },
  yellow: { fill: '#D97706', ring: '#FDE68A', light: '#FEF3C7', label: 'হলুদ' },
  blue: { fill: '#2563EB', ring: '#93C5FD', light: '#DBEAFE', label: 'নীল' },
};

function cellColorClass(row: number, col: number): string {
  // Home stretches
  if (row === 7 && col >= 1 && col <= 5) return 'bg-[#FEE2E2]';
  if (col === 7 && row >= 1 && row <= 5) return 'bg-[#DCFCE7]';
  if (row === 7 && col >= 9 && col <= 13) return 'bg-[#FEF3C7]';
  if (col === 7 && row >= 9 && row <= 13) return 'bg-[#DBEAFE]';

  // Starting squares
  const trackIdx = OUTER_TRACK.findIndex((c) => c.row === row && c.col === col);
  if (trackIdx === START_TRACK_INDEX.red) return 'bg-[#DC2626] text-white';
  if (trackIdx === START_TRACK_INDEX.green) return 'bg-[#16A34A] text-white';
  if (trackIdx === START_TRACK_INDEX.yellow) return 'bg-[#D97706] text-white';
  if (trackIdx === START_TRACK_INDEX.blue) return 'bg-[#2563EB] text-white';

  return 'bg-[#FAF6EE]';
}

export const LudoBoard: React.FC<LudoBoardProps> = ({
  gameState,
  movableTokenIds,
  currentColor,
  onSelectToken,
}) => {
  // Collect all tokens for active colors with collision offsets when multiple share a cell
  const allTokens: TokenState[] = gameState.activeColors.flatMap((c) => gameState.tokens[c]);

  const cellBuckets = new Map<string, TokenState[]>();
  allTokens.forEach((token) => {
    const coord = getTokenCoord(token);
    const key = `${coord.row.toFixed(2)},${coord.col.toFixed(2)}`;
    const list = cellBuckets.get(key) || [];
    list.push(token);
    cellBuckets.set(key, list);
  });

  // Render track cells (skipping 6x6 corner yards and 3x3 center home)
  const trackCells: React.ReactNode[] = [];
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 15; col++) {
      const inTopLeft = row < 6 && col < 6;
      const inTopRight = row < 6 && col > 8;
      const inBottomLeft = row > 8 && col < 6;
      const inBottomRight = row > 8 && col > 8;
      const inCenter = row >= 6 && row <= 8 && col >= 6 && col <= 8;
      if (inTopLeft || inTopRight || inBottomLeft || inBottomRight || inCenter) continue;

      const trackIdx = OUTER_TRACK.findIndex((c) => c.row === row && c.col === col);
      const isStar = trackIdx !== -1 && STAR_TRACK_INDICES.has(trackIdx);
      const isStart =
        trackIdx === START_TRACK_INDEX.red ||
        trackIdx === START_TRACK_INDEX.green ||
        trackIdx === START_TRACK_INDEX.yellow ||
        trackIdx === START_TRACK_INDEX.blue;

      const isHomeStretch = (Object.keys(HOME_STRETCH_COORDS) as LudoColor[]).some((c) =>
        HOME_STRETCH_COORDS[c].some((p) => p.row === row && p.col === col),
      );

      trackCells.push(
        <div
          key={`cell-${row}-${col}`}
          style={{
            gridRowStart: row + 1,
            gridColumnStart: col + 1,
          }}
          className={`border-[0.5px] border-[#C9BEA8] flex items-center justify-center relative ${cellColorClass(
            row,
            col,
          )}`}
        >
          {isStar && (
            <Star className="w-3.5 h-3.5 text-[#B45309] fill-[#F59E0B]" aria-hidden="true" />
          )}
          {isStart && !isStar && (
            <Star className="w-3.5 h-3.5 text-white/90 fill-white/40" aria-hidden="true" />
          )}
          {isHomeStretch && (
            <span className="w-1.5 h-1.5 rounded-full bg-black/10" aria-hidden="true" />
          )}
        </div>,
      );
    }
  }

  return (
    <div
      data-testid="ludo-board"
      className="relative w-full max-w-[540px] aspect-square mx-auto rounded-2xl p-2.5 bg-[#3A2218] border-2 border-[#D4AF37]/60 shadow-2xl select-none"
    >
      <div className="relative w-full h-full rounded-xl overflow-hidden bg-[#FAF6EE] border border-[#24160F] grid grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))]">
        {/* Top-Left Yard: Red */}
        <div
          style={{ gridRow: '1 / 7', gridColumn: '1 / 7' }}
          className="bg-[#DC2626] p-3 sm:p-4 border border-[#991B1B]"
        >
          <div className="w-full h-full rounded-xl bg-[#FAF6EE] border-2 border-[#991B1B]/30" />
        </div>

        {/* Top-Right Yard: Green */}
        <div
          style={{ gridRow: '1 / 7', gridColumn: '10 / 16' }}
          className="bg-[#16A34A] p-3 sm:p-4 border border-[#166534]"
        >
          <div className="w-full h-full rounded-xl bg-[#FAF6EE] border-2 border-[#166534]/30" />
        </div>

        {/* Bottom-Left Yard: Blue */}
        <div
          style={{ gridRow: '10 / 16', gridColumn: '1 / 7' }}
          className="bg-[#2563EB] p-3 sm:p-4 border border-[#1E40AF]"
        >
          <div className="w-full h-full rounded-xl bg-[#FAF6EE] border-2 border-[#1E40AF]/30" />
        </div>

        {/* Bottom-Right Yard: Yellow */}
        <div
          style={{ gridRow: '10 / 16', gridColumn: '10 / 16' }}
          className="bg-[#D97706] p-3 sm:p-4 border border-[#92400E]"
        >
          <div className="w-full h-full rounded-xl bg-[#FAF6EE] border-2 border-[#92400E]/30" />
        </div>

        {/* Coordinate-Matched Yard Token Sockets */}
        <div className="absolute inset-0 pointer-events-none">
          {(Object.keys(YARD_SLOTS) as LudoColor[]).map((color) =>
            YARD_SLOTS[color].map((coord, idx) => (
              <div
                key={`socket-${color}-${idx}`}
                style={{
                  left: `${((coord.col + 0.5) / 15) * 100}%`,
                  top: `${((coord.row + 0.5) / 15) * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  borderColor: COLOR_HEX[color].ring,
                  backgroundColor: COLOR_HEX[color].light,
                }}
                className="absolute w-[9.2%] h-[9.2%] rounded-full border-2"
              />
            )),
          )}
        </div>

        {/* Center 3x3 Home Goal */}
        <div
          style={{ gridRow: '7 / 10', gridColumn: '7 / 10' }}
          className="relative border border-[#92400E]/50 overflow-hidden"
        >
          <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
            {/* Left triangle: Red */}
            <polygon points="0,0 50,50 0,100" fill="#DC2626" />
            {/* Top triangle: Green */}
            <polygon points="0,0 100,0 50,50" fill="#16A34A" />
            {/* Right triangle: Yellow */}
            <polygon points="100,0 100,100 50,50" fill="#D97706" />
            {/* Bottom triangle: Blue */}
            <polygon points="0,100 100,100 50,50" fill="#2563EB" />
            <line x1="0" y1="0" x2="100" y2="100" stroke="#FAF6EE" strokeWidth="1.5" />
            <line x1="100" y1="0" x2="0" y2="100" stroke="#FAF6EE" strokeWidth="1.5" />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-7 h-7 rounded-full bg-[#FAF6EE] border border-[#D4AF37] flex items-center justify-center shadow">
              <Crown className="w-4 h-4 text-[#B45309]" />
            </div>
          </div>
        </div>

        {/* 52 outer cells + 20 home stretch cells */}
        {trackCells}

        {/* Interactive Tokens Layer */}
        <div className="absolute inset-0 pointer-events-none">
          {allTokens.map((token) => {
            const coord = getTokenCoord(token);
            const key = `${coord.row.toFixed(2)},${coord.col.toFixed(2)}`;
            const bucket = cellBuckets.get(key) || [token];
            const indexInBucket = bucket.findIndex(
              (b) => b.color === token.color && b.id === token.id,
            );
            const count = bucket.length;

            let offsetX = 0;
            let offsetY = 0;
            if (count > 1) {
              const angle = (indexInBucket / count) * Math.PI * 2;
              offsetX = Math.cos(angle) * 1.15;
              offsetY = Math.sin(angle) * 1.15;
            }

            const leftPct = ((coord.col + 0.5) / 15) * 100 + offsetX;
            const topPct = ((coord.row + 0.5) / 15) * 100 + offsetY;

            const isHumanMovable =
              currentColor === 'red' &&
              token.color === 'red' &&
              movableTokenIds.includes(token.id);

            const palette = COLOR_HEX[token.color];
            const scale = count > 1 ? 0.82 : 1;

            return (
              <button
                key={`${token.color}-${token.id}`}
                type="button"
                disabled={!isHumanMovable}
                onClick={() => isHumanMovable && onSelectToken(token.id)}
                aria-label={`${palette.label} গুটি ${token.id + 1}${
                  isHumanMovable ? ' — চালার জন্য প্রস্তুত' : ''
                }`}
                data-token={`${token.color}-${token.id}`}
                data-movable={isHumanMovable ? 'true' : 'false'}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  transform: `translate(-50%, -50%) scale(${isHumanMovable ? 1.12 : scale})`,
                }}
                className={`absolute pointer-events-auto w-[6.1%] h-[6.1%] min-w-[20px] min-h-[20px] rounded-full transition-transform duration-200 flex items-center justify-center focus-visible:outline-2 focus-visible:outline-white ${
                  isHumanMovable
                    ? 'z-30 cursor-pointer ring-3 ring-[#FDE047] shadow-lg'
                    : 'z-20 cursor-default'
                }`}
              >
                <span
                  style={{ backgroundColor: palette.fill }}
                  className="w-full h-full rounded-full border-2 border-[#FAF6EE] shadow-md flex items-center justify-center"
                >
                  <span className="w-[45%] h-[45%] rounded-full bg-white/35" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
