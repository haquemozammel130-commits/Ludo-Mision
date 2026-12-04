import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Trophy,
  DoorOpen,
  ArrowLeft,
  Target,
  Dices,
  Users,
  Clock,
  Lock,
} from 'lucide-react';
import {
  applyDiceRoll,
  applyTokenMove,
  formatCountdownBn,
  getActiveColorsForCount,
  getCurrentColor,
  getMovableTokenIds,
  getRoomScheduleSnapshot,
  hydrateGameStateFromRoom,
} from '../game/ludoEngine';
import {
  evaluateMissionProgress,
  isValidRoomCode,
  normalizeRoomCode,
} from '../game/missionEvaluator';
import {
  playCaptureSound,
  playDiceSound,
  playHomeSound,
  playStepSound,
  playVictorySound,
} from '../utils/soundFx';
import type { GameRoomRecord, LudoColor, Mission } from '../types/ludo';
import { LudoBoard } from './LudoBoard';

interface GamePlayShellProps {
  mission: Mission;
  room: GameRoomRecord;
  currentPlayerUid: string;
  onSyncBoardMove: (roomId: string, nextState: ReturnType<typeof hydrateGameStateFromRoom>, winnerUid?: string) => void;
  onStartScheduledMatch: (room: GameRoomRecord) => void;
  onChangeRoomCode: (newRoomCode: string) => void;
  onMissionComplete: (mission: Mission) => void;
  onLeaveWaitingRoom: (room: GameRoomRecord) => Promise<void>;
  onExitToLobby: () => void;
}

const COLOR_BADGE: Record<LudoColor, { bg: string; label: string }> = {
  red: { bg: 'bg-[#DC2626]', label: 'লাল' },
  green: { bg: 'bg-[#16A34A]', label: 'সবুজ' },
  yellow: { bg: 'bg-[#D97706]', label: 'হলুদ' },
  blue: { bg: 'bg-[#2563EB]', label: 'নীল' },
};

const DiceFace: React.FC<{ value: number | null; rolling: boolean }> = ({ value, rolling }) => {
  const dotsMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const activeDots = value ? dotsMap[value] || [4] : [4];

  return (
    <div
      className={`w-14 h-14 rounded-xl bg-[#FAF6EE] border-2 border-[#D4AF37] shadow-lg p-2 grid grid-cols-3 grid-rows-3 gap-1 transition-transform duration-150 ${
        rolling ? 'scale-95 rotate-12' : 'scale-100 rotate-0'
      }`}
      aria-hidden="true"
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`rounded-full ${
            activeDots.includes(idx) ? 'bg-[#1F140E] scale-100' : 'bg-transparent scale-0'
          }`}
        />
      ))}
    </div>
  );
};

export const GamePlayShell: React.FC<GamePlayShellProps> = ({
  mission,
  room,
  currentPlayerUid,
  onSyncBoardMove,
  onStartScheduledMatch,
  onChangeRoomCode,
  onMissionComplete,
  onLeaveWaitingRoom,
  onExitToLobby,
}) => {
  const activeColors = useMemo(
    () => getActiveColorsForCount(room.playerCount),
    [room.playerCount],
  );
  const mySeatIdx = Math.max(0, room.participantUids.indexOf(currentPlayerUid));
  const myColor: LudoColor = activeColors[mySeatIdx] || 'red';

  const gameState = useMemo(
    () => hydrateGameStateFromRoom(room.playerCount, room.participantNames, room),
    [room],
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (room.status === 'playing' || room.status === 'finished') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [room.status]);

  const scheduleSnap = useMemo(
    () =>
      getRoomScheduleSnapshot({
        status: room.status,
        joinedCount: room.participantUids.length,
        playerCount: room.playerCount,
        scheduledStartAtMs: room.scheduledStartAtMs,
        nowMs,
      }),
    [room.status, room.participantUids.length, room.playerCount, room.scheduledStartAtMs, nowMs],
  );

  const startedTriggeredRef = useRef(false);
  useEffect(() => {
    if (
      room.status === 'scheduled' &&
      scheduleSnap.phase === 'ready_to_start' &&
      !startedTriggeredRef.current
    ) {
      startedTriggeredRef.current = true;
      onStartScheduledMatch(room);
    } else if (room.status !== 'scheduled') {
      startedTriggeredRef.current = false;
    }
  }, [room, scheduleSnap.phase, onStartScheduledMatch]);

  const isMatchReady = room.status === 'playing' || room.status === 'finished';

  const [isPaused, setIsPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isRollingAnim, setIsRollingAnim] = useState(false);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [inGameRoomInput, setInGameRoomInput] = useState(room.roomCode);
  const [roomSwitchError, setRoomSwitchError] = useState<string | null>(null);
  const [missionOutcome, setMissionOutcome] = useState<'won' | 'lost' | null>(null);
  const rewardedRef = useRef(false);

  useEffect(() => {
    setInGameRoomInput(room.roomCode);
  }, [room.roomCode]);

  const currentColor = getCurrentColor(gameState);
  const isMyTurn =
    isMatchReady && currentColor === myColor && !gameState.winnerColor && !missionOutcome;

  const movableTokenIds = useMemo(() => {
    if (!isMatchReady || !gameState.hasRolled || gameState.diceValue === null) return [];
    return getMovableTokenIds(gameState, currentColor, gameState.diceValue);
  }, [isMatchReady, gameState, currentColor]);

  const missionProgress = useMemo(
    () => evaluateMissionProgress(mission, gameState.stats[myColor], gameState.winnerColor),
    [mission, gameState.stats, myColor, gameState.winnerColor],
  );

  // Sync body dataset state for testing & accessibility
  useEffect(() => {
    if (!isMatchReady) {
      document.body.dataset.state = 'waiting';
    } else if (missionOutcome) {
      document.body.dataset.state = 'gameover';
    } else if (isPaused) {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [isMatchReady, isPaused, missionOutcome]);

  // Check mission completion or opponent match victory
  useEffect(() => {
    if (!isMatchReady || missionOutcome) return;

    if (missionProgress.completed) {
      setMissionOutcome('won');
      playVictorySound(muted);
      if (!rewardedRef.current) {
        rewardedRef.current = true;
        onMissionComplete(mission);
      }
      return;
    }

    if (gameState.winnerColor && gameState.winnerColor !== myColor) {
      setMissionOutcome('lost');
    }
  }, [
    isMatchReady,
    missionProgress.completed,
    gameState.winnerColor,
    myColor,
    missionOutcome,
    muted,
    mission,
    onMissionComplete,
  ]);

  const handleRollDice = useCallback(() => {
    if (!isMatchReady || isPaused || missionOutcome || !isMyTurn || gameState.hasRolled || isRollingAnim) {
      return;
    }
    setIsRollingAnim(true);
    playDiceSound(muted);

    setTimeout(() => {
      const rolled = Math.floor(Math.random() * 6) + 1;
      const nextState = applyDiceRoll(gameState, rolled);
      onSyncBoardMove(room.id, nextState);
      setIsRollingAnim(false);
    }, 180);
  }, [
    isMatchReady,
    isPaused,
    missionOutcome,
    isMyTurn,
    gameState,
    isRollingAnim,
    muted,
    onSyncBoardMove,
    room.id,
  ]);

  const handleSelectToken = useCallback(
    (tokenId: number) => {
      if (!isMatchReady || isPaused || missionOutcome || !isMyTurn || !gameState.hasRolled) return;
      const outcome = applyTokenMove(gameState, tokenId);
      if (outcome.captured) {
        playCaptureSound(muted);
      } else if (outcome.reachedHome) {
        playHomeSound(muted);
      } else {
        playStepSound(muted);
      }
      const winnerIdx = outcome.nextState.winnerColor
        ? activeColors.indexOf(outcome.nextState.winnerColor)
        : -1;
      const winnerUid = winnerIdx >= 0 ? room.participantUids[winnerIdx] : undefined;
      onSyncBoardMove(room.id, outcome.nextState, winnerUid);
    },
    [
      isMatchReady,
      isPaused,
      missionOutcome,
      isMyTurn,
      gameState,
      muted,
      activeColors,
      room.participantUids,
      room.id,
      onSyncBoardMove,
    ],
  );

  // Keyboard shortcuts: Space to roll, Esc/P to pause, M to mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (isMatchReady && !missionOutcome) {
          e.preventDefault();
          setIsPaused((p) => !p);
        }
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.key === ' ' && isMyTurn && !gameState.hasRolled && !isPaused) {
        e.preventDefault();
        handleRollDice();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRollDice, isMatchReady, isMyTurn, gameState.hasRolled, isPaused, missionOutcome]);

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopiedRoom(true);
      setTimeout(() => setCopiedRoom(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleApplyInGameRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(inGameRoomInput);
    if (!isValidRoomCode(cleaned)) {
      setRoomSwitchError('রুম আইডি ৪-২০ অক্ষরের হতে হবে।');
      return;
    }
    setRoomSwitchError(null);
    onChangeRoomCode(cleaned);
  };

  // STRICT LOCK: Wait for players -> Wait for Admin schedule -> Reveal Room ID 5 min before -> Start at scheduled time
  if (!isMatchReady) {
    const joined = room.participantUids.length;
    const needed = room.playerCount;
    const remaining = Math.max(0, needed - joined);
    const scheduledTimeLabel =
      room.scheduledStartAtMs > 0
        ? new Date(room.scheduledStartAtMs).toLocaleTimeString('bn-BD', {
            hour: '2-digit',
            minute: '2-digit',
          })
        : '';

    return (
      <div className="min-h-screen bg-[#0C1814] text-[#F4EFE6] flex flex-col">
        <div className="border-b border-[#213B31] bg-[#10201A] px-4 py-3">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onExitToLobby}
              className="min-h-[40px] px-3 rounded-lg border border-[#2A4A3E] text-xs font-medium text-[#D6E2DC] hover:bg-[#1A352A] flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              লবিতে ফিরুন
            </button>
            <div className="text-xs font-mono-num text-[#D4AF37] font-bold">
              {scheduleSnap.isRoomCodeRevealed
                ? `রুম আইডি: ${room.roomCode}`
                : 'রুম আইডি: ৫ মিনিট আগে প্রকাশ হবে'}
            </div>
          </div>
        </div>

        <main
          data-testid="waiting-room-panel"
          className="flex-1 flex items-center justify-center p-4 sm:p-6"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#244236] bg-[#13261F] p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#D4AF37] flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {scheduleSnap.phase === 'waiting_players'
                    ? 'অপেক্ষমান ম্যাচ · প্লেয়ার জয়েন হচ্ছে'
                    : scheduleSnap.phase === 'awaiting_admin_schedule'
                    ? 'সব প্লেয়ার জয়েন করেছে · এডমিন সময় নির্ধারণের অপেক্ষায়'
                    : scheduleSnap.phase === 'countdown_room_hidden'
                    ? `সময় নির্ধারিত (${scheduledTimeLabel}) · রুম আইডি অপেক্ষমান`
                    : 'রুম আইডি প্রকাশিত · ম্যাচ শুরুর কাউন্টডাউন'}
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-[#F4EFE6]">{mission.title}</h1>
                <p className="text-xs text-[#B7C7BE] leading-relaxed">
                  {scheduleSnap.phase === 'waiting_players'
                    ? `আরও ${remaining} জন প্লেয়ার এন্ট্রি দিয়ে জয়েন করলে এডমিন খেলার সময় নির্ধারণ করবেন।`
                    : scheduleSnap.phase === 'awaiting_admin_schedule'
                    ? `${needed}/${needed} জন প্লেয়ার জয়েন সম্পন্ন! এডমিন প্যানেল থেকে ঠিক কয়টার সময় খেলা শুরু হবে তা নির্ধারণ করে দিলেই এখানে সময় ও শুরুর ৫ মিনিট আগে রুম আইডি দেখতে পাবেন।`
                    : scheduleSnap.phase === 'countdown_room_hidden'
                    ? `ম্যাচ শুরু হবে ${scheduledTimeLabel} মিনিটে। খেলা শুরুর ঠিক ৫ মিনিট আগে রুম আইডি এখানে আনলক হবে।`
                    : `রুম আইডি আনলক হয়েছে! কাউন্টডাউন শেষ হওয়া মাত্রই লুডু বোর্ড চালু হবে।`}
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-center shrink-0">
                <div className="text-lg font-bold font-mono-num text-[#34D399]">
                  {joined}/{needed}
                </div>
                <div className="text-[11px] text-[#9BB2A7]">প্লেয়ার</div>
              </div>
            </div>

            {/* Countdown Box when Scheduled */}
            {room.scheduledStartAtMs > 0 && (
              <div
                data-testid="schedule-countdown-box"
                className="rounded-xl bg-[#0C1814] border border-[#2E5B49] p-4 grid grid-cols-2 gap-3 text-center"
              >
                <div>
                  <div className="text-[11px] text-[#9BB2A7]">খেলা শুরু হতে বাকি</div>
                  <div className="text-base font-bold font-mono-num text-[#D4AF37] mt-0.5">
                    {formatCountdownBn(scheduleSnap.msUntilStart)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#9BB2A7]">রুম আইডি প্রকাশ</div>
                  <div className="text-base font-bold font-mono-num text-[#34D399] mt-0.5">
                    {scheduleSnap.isRoomCodeRevealed
                      ? 'প্রকাশিত হয়েছে'
                      : `${formatCountdownBn(scheduleSnap.msUntilReveal)} পর`}
                  </div>
                </div>
              </div>
            )}

            {/* Room ID Reveal Gate (Locked until 5 minutes before match start) */}
            <div
              data-testid="room-id-gate-box"
              className="rounded-xl bg-[#0C1814] border border-[#2A4A3E] p-4 flex items-center justify-between gap-3"
            >
              {scheduleSnap.isRoomCodeRevealed ? (
                <>
                  <div>
                    <div className="text-xs text-[#34D399] font-semibold">
                      রুম আইডি (শুরুর ৫ মিনিট আগে প্রকাশিত)
                    </div>
                    <div
                      data-testid="revealed-room-code"
                      className="text-lg font-mono-num font-bold text-[#D4AF37] tracking-wider"
                    >
                      {room.roomCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyRoomCode}
                    className="min-h-[42px] px-4 rounded-xl bg-[#1F3E32] border border-[#326752] text-xs font-semibold text-[#F4EFE6] hover:bg-[#295142] flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedRoom ? <Check className="w-4 h-4 text-[#34D399]" /> : <Copy className="w-4 h-4" />}
                    {copiedRoom ? 'কপি হয়েছে' : 'আইডি কপি'}
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#1A352A] border border-[#2E5B49] flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5 text-[#D4AF37]" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#F4EFE6]">
                      রুম আইডি গোপন রাখা হয়েছে
                    </div>
                    <div className="text-[11px] text-[#9BB2A7] mt-0.5">
                      গেম চালু হওয়ার ঠিক ৫ মিনিট আগে এখানে রুম আইডি দেখতে পাবেন।
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Seat Roster */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#D6E2DC] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#D4AF37]" />
                জয়েনকৃত প্লেয়ার তালিকা
              </div>
              {activeColors.map((color, idx) => {
                const playerName = room.participantNames[idx];
                const badge = COLOR_BADGE[color];
                return (
                  <div
                    key={color}
                    className={`rounded-xl border px-4 py-3 flex items-center justify-between ${
                      playerName
                        ? 'bg-[#1A352A] border-[#2E5B49]'
                        : 'bg-[#0C1814] border-[#213B31]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className={`w-3.5 h-3.5 rounded-full ${badge.bg}`} />
                      <span className="text-sm font-medium text-[#F4EFE6]">
                        {playerName || `খালি আসন (${badge.label})`}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        playerName ? 'text-[#34D399]' : 'text-[#9BB2A7]'
                      }`}
                    >
                      {playerName ? 'এন্ট্রি সম্পন্ন' : 'অপেক্ষমান...'}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="waiting-exit-lobby-btn"
              onClick={onExitToLobby}
              className="w-full min-h-[44px] rounded-xl border border-[#2A4A3E] text-sm font-medium text-[#D6E2DC] hover:bg-[#1A352A] cursor-pointer"
            >
              লবিতে ফিরুন (আপনার এন্ট্রি ও আসন সংরক্ষিত থাকবে)
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0C1814] text-[#F4EFE6] flex flex-col">
      {/* Compact Game Shell Perimeter Strip */}
      <div className="border-b border-[#213B31] bg-[#10201A] px-3 sm:px-4 py-2">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onExitToLobby}
              aria-label="লবিতে ফিরে যান"
              className="min-h-[38px] px-2.5 rounded-lg border border-[#2A4A3E] text-xs font-medium text-[#D6E2DC] hover:bg-[#1A352A] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              লবি
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#F4EFE6] truncate max-w-[155px] sm:max-w-xs">
                {mission.title}
              </div>
              <div className="text-xs text-[#9BB2A7] flex items-center gap-1.5 font-mono-num">
                <span>{missionProgress.labelBn}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#D4AF37]">+{mission.rewardCoins}</span>
              </div>
            </div>
          </div>

          {/* Utility HUD Buttons */}
          <div className="flex items-center gap-2 shrink-0 lg:order-3">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setMuted((m) => !m);
              }}
              aria-label={muted ? 'শব্দ চালু করুন [M]' : 'শব্দ বন্ধ করুন [M]'}
              className="w-9 h-9 rounded-lg border border-[#2A4A3E] bg-[#13261F] hover:bg-[#1C382E] flex items-center justify-center text-[#D6E2DC] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setIsPaused((p) => !p);
              }}
              aria-label="খেলা বিরতি [P]"
              className="w-9 h-9 rounded-lg border border-[#2A4A3E] bg-[#13261F] hover:bg-[#1C382E] flex items-center justify-center text-[#D6E2DC] cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* In-Game Room ID Display & Input */}
          <form
            onSubmit={handleApplyInGameRoom}
            className="w-full lg:w-auto lg:order-2 flex items-center justify-between gap-2 bg-[#0C1814] border border-[#2A4A3E] rounded-xl px-2.5 py-1.5"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <label htmlFor="ingame-room-id" className="text-xs text-[#9BB2A7] whitespace-nowrap">
                রুম আইডি:
              </label>
              <input
                id="ingame-room-id"
                type="text"
                value={inGameRoomInput}
                onChange={(e) => setInGameRoomInput(normalizeRoomCode(e.target.value))}
                maxLength={20}
                className="w-24 sm:w-28 px-2 py-1 rounded-md bg-[#13261F] border border-[#2A4A3E] text-xs font-mono-num text-[#F4EFE6] uppercase focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="submit"
                className="px-2.5 py-1 rounded-md bg-[#1F3E32] hover:bg-[#295142] text-xs font-medium text-[#F4EFE6] whitespace-nowrap cursor-pointer"
              >
                রুম সেট
              </button>
              <button
                type="button"
                onClick={handleCopyRoomCode}
                aria-label="রুম আইডি কপি করুন"
                className="px-2 py-1 rounded-md text-xs text-[#D4AF37] hover:bg-[#1A352A] flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                {copiedRoom ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRoom ? 'কপি হয়েছে' : 'কপি'}
              </button>
            </div>
          </form>
        </div>
        {roomSwitchError && (
          <p className="max-w-7xl mx-auto text-xs text-[#FCA5A5] mt-1">{roomSwitchError}</p>
        )}
      </div>

      {/* Main Arena Split */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 sm:py-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Board Area */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col items-center justify-center">
          <LudoBoard
            gameState={gameState}
            movableTokenIds={isMyTurn ? movableTokenIds : []}
            currentColor={currentColor}
            onSelectToken={handleSelectToken}
          />
        </div>

        {/* Unified Game Control Dock */}
        <aside className="lg:col-span-5 xl:col-span-4 flex flex-col gap-4">
          {/* Interactive Dice & Turn Dock */}
          <div className="order-1 lg:order-2 rounded-2xl border border-[#244236] bg-[#13261F] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-[#9BB2A7]">
                  বর্তমান চাল · আপনার রং: {COLOR_BADGE[myColor].label}
                </div>
                <div className="text-base font-bold text-[#F4EFE6] mt-0.5">
                  {gameState.stats[currentColor].name}
                </div>
              </div>
              <DiceFace value={gameState.diceValue} rolling={isRollingAnim} />
            </div>

            <div className="rounded-xl bg-[#0C1814] border border-[#213B31] px-3.5 py-2 text-xs text-[#D6E2DC]">
              {gameState.lastEventMessage}
            </div>

            <button
              type="button"
              data-testid="roll-dice-btn"
              disabled={!isMyTurn || gameState.hasRolled || isRollingAnim || isPaused}
              onClick={handleRollDice}
              className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#E2C258] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Dices className="w-4 h-4" />
              {!isMyTurn
                ? `${gameState.stats[currentColor].name}-এর চালের অপেক্ষা...`
                : gameState.hasRolled
                ? 'বোর্ড থেকে একটি গুটি চাপুন'
                : 'ছক্কা চালুন [Space]'}
            </button>
          </div>

          {/* Mission Target Progress */}
          <div className="order-2 lg:order-1 rounded-2xl border border-[#244236] bg-[#13261F] p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#F4EFE6]">
                <Target className="w-4 h-4 text-[#D4AF37]" />
                <span>সক্রিয় মিশন অগ্রগতি</span>
              </div>
              <span className="text-xs font-mono-num font-bold text-[#D4AF37]">
                {missionProgress.percentage}%
              </span>
            </div>
            <p className="text-xs text-[#B7C7BE]">{mission.description}</p>
            <div className="h-2.5 w-full rounded-full bg-[#0C1814] overflow-hidden border border-[#244236]">
              <div
                style={{ width: `${missionProgress.percentage}%` }}
                className="h-full bg-[#D4AF37] transition-all duration-300"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[#9BB2A7] font-mono-num">
              <span>{missionProgress.labelBn}</span>
              <span>রুম: {room.roomCode}</span>
            </div>
          </div>

          {/* Player Seats Summary */}
          <div className="order-3 rounded-2xl border border-[#244236] bg-[#13261F] p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F4EFE6]">
              খেলোয়াড় ও স্কোর ({room.participantUids.length}/{room.playerCount} জন)
            </h2>
            <div className="space-y-2">
              {gameState.activeColors.map((color) => {
                const stat = gameState.stats[color];
                const isTurn = currentColor === color && !missionOutcome;
                const badge = COLOR_BADGE[color];
                return (
                  <div
                    key={color}
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      isTurn
                        ? 'bg-[#1A352A] border-[#D4AF37]'
                        : 'bg-[#0C1814] border-[#213B31]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${badge.bg}`} />
                      <span className="text-xs font-semibold text-[#F4EFE6] truncate">
                        {stat.name} {color === myColor ? '(আপনি)' : ''}
                      </span>
                    </div>
                    <div className="text-xs text-[#9BB2A7] font-mono-num whitespace-nowrap shrink-0">
                      হোম {stat.tokensHome}/4 · কাটা {stat.captures}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </main>

      {/* Pause Modal */}
      {isPaused && !missionOutcome && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-modal-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#2A4A3E] bg-[#13261F] p-6 space-y-5 text-center shadow-2xl">
            <h2 id="pause-modal-title" className="text-xl font-bold text-[#F4EFE6]">
              খেলা বিরতি
            </h2>
            <p className="text-xs text-[#9BB2A7]">রুম আইডি: {room.roomCode}</p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setIsPaused(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#E2C258] cursor-pointer"
              >
                <Play className="w-4 h-4" />
                খেলা চালিয়ে যান
              </button>
              <button
                type="button"
                onClick={onExitToLobby}
                className="w-full min-h-[44px] rounded-xl border border-[#2A4A3E] text-[#D6E2DC] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#1A352A] cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                মিশন লবিতে ফিরুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {missionOutcome && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="outcome-modal-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/50 bg-[#13261F] p-6 space-y-5 text-center shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1A352A] border border-[#D4AF37] flex items-center justify-center">
              <Trophy className="w-7 h-7 text-[#D4AF37]" />
            </div>
            <div>
              <h2 id="outcome-modal-title" className="text-2xl font-bold text-[#F4EFE6]">
                {missionOutcome === 'won' ? 'মিশন সম্পন্ন হয়েছে!' : 'অন্য প্লেয়ার ম্যাচ জিতেছে'}
              </h2>
              <p className="text-sm text-[#B7C7BE] mt-1">
                {missionOutcome === 'won'
                  ? `অভিনন্দন! আপনি +${mission.rewardCoins} কয়েন পুরস্কার জিতেছেন।`
                  : 'আবার নতুন মিশনে যোগ দিয়ে জয়ী হোন!'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-3">
                <div className="text-xs text-[#9BB2A7]">গুটি হোম</div>
                <div className="text-lg font-bold font-mono-num text-[#F4EFE6]">
                  {gameState.stats[myColor].tokensHome}/4
                </div>
              </div>
              <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-3">
                <div className="text-xs text-[#9BB2A7]">গুটি কাটা</div>
                <div className="text-lg font-bold font-mono-num text-[#F4EFE6]">
                  {gameState.stats[myColor].captures}
                </div>
              </div>
              <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-3">
                <div className="text-xs text-[#9BB2A7]">পুরস্কার</div>
                <div className="text-lg font-bold font-mono-num text-[#D4AF37]">
                  {missionOutcome === 'won' ? `+${mission.rewardCoins}` : '0'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onExitToLobby}
              className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] cursor-pointer"
            >
              মিশন লবিতে ফিরুন
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
