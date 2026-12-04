import React, { useEffect, useState } from 'react';
import { Coins, DoorOpen, X, AlertCircle, Users, Clock, Lock, Wallet } from 'lucide-react';
import {
  findUserActiveRoom,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  resolveEntryPayment,
} from '../game/missionEvaluator';
import type { GameRoomRecord, Mission, PlayerWallet } from '../types/ludo';
import type { WalletTab } from './WalletModal';

interface RoomJoinModalProps {
  mission: Mission | null;
  wallet: PlayerWallet;
  waitingRooms: GameRoomRecord[];
  myRooms?: GameRoomRecord[];
  initialRoomCode?: string;
  onConfirmJoin: (payload: {
    mission: Mission;
    roomCode: string;
    preferFreePass: boolean;
  }) => Promise<void>;
  onOpenWalletModal?: (tab?: WalletTab) => void;
  onClose: () => void;
}

export const RoomJoinModal: React.FC<RoomJoinModalProps> = ({
  mission,
  wallet,
  waitingRooms,
  myRooms = [],
  initialRoomCode,
  onConfirmJoin,
  onOpenWalletModal,
  onClose,
}) => {
  const [roomCode, setRoomCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hasExplicitRoomCode = Boolean(initialRoomCode && initialRoomCode.trim().length > 0);

  useEffect(() => {
    if (!mission) return;
    const openWaiting = waitingRooms.find(
      (r) => r.missionId === mission.id && r.status === 'waiting',
    );
    const defaultCode =
      initialRoomCode && initialRoomCode.trim().length > 0
        ? normalizeRoomCode(initialRoomCode)
        : openWaiting?.roomCode
        ? normalizeRoomCode(openWaiting.roomCode)
        : mission.presetRoomId && mission.presetRoomId.trim().length > 0
        ? normalizeRoomCode(mission.presetRoomId)
        : generateRoomCode();
    setRoomCode(defaultCode);
    setErrorMsg(null);
  }, [mission, initialRoomCode, waitingRooms]);

  if (!mission) return null;

  const alreadyJoinedRoom = findUserActiveRoom(
    myRooms,
    wallet.uid,
    mission.id,
    initialRoomCode || roomCode,
  );
  const matchingRoom =
    alreadyJoinedRoom ||
    waitingRooms.find(
      (r) =>
        r.status === 'waiting' &&
        (r.missionId === mission.id || r.roomCode === normalizeRoomCode(roomCode)),
    ) ||
    null;
  const requiredEntryCoins = Math.max(1, Math.trunc(mission.entryFee));
  const paymentPreview = resolveEntryPayment(wallet, mission, false);
  const canSubmitJoin = Boolean(alreadyJoinedRoom) || paymentPreview.allowed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRoomCode(roomCode);
    if (!isValidRoomCode(normalized)) {
      setErrorMsg('সঠিক রুম কোড ফরম্যাট প্রয়োজন।');
      return;
    }
    if (!alreadyJoinedRoom && !paymentPreview.allowed) {
      setErrorMsg(paymentPreview.reason || 'অপর্যাপ্ত কয়েন ব্যালেন্স।');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onConfirmJoin({ mission, roomCode: normalized, preferFreePass: false });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'মিশনে যোগ দেওয়া যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-join-title"
      data-testid="room-join-modal"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-[#2A4A3E] bg-[#13261F] p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="room-join-title" className="text-lg font-bold text-[#F4EFE6]">
              এন্ট্রি নিশ্চিত করে মিশনে জয়েন করুন
            </h2>
            <p className="text-xs text-[#9BB2A7] mt-0.5">
              {mission.title} · {mission.playerCount} জন প্লেয়ার · পুরস্কার +{mission.rewardCoins} কয়েন
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#9BB2A7] hover:text-white hover:bg-[#1C382E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Joined Status & Scheduling Rule */}
        <div className="rounded-xl bg-[#0C1814] border border-[#233F34] p-3.5 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-[#F4EFE6]">
            <Users className="w-4 h-4 text-[#D4AF37]" />
            {matchingRoom ? (
              <span className="text-[#34D399]">
                ইতিমধ্যে {matchingRoom.participantUids.length}/{matchingRoom.playerCount} জন জয়েন করেছে
              </span>
            ) : (
              <span>
                প্রথমে এন্ট্রি দিয়ে জয়েন করুন (মোট {mission.playerCount} জন প্রয়োজন)
              </span>
            )}
          </div>
          {matchingRoom && (
            <p className="text-[#9BB2A7]">
              জয়েনকৃত প্লেয়ার: {matchingRoom.participantNames.join(', ')}
            </p>
          )}
          <div className="text-[11px] text-[#B7C7BE] flex items-start gap-1.5 pt-1 border-t border-[#1D332B]">
            <Clock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
            <span>
              {mission.playerCount} জন প্লেয়ার জয়েন সম্পন্ন হলে এডমিন খেলার সময় নির্ধারণ করবেন এবং শুরু হওয়ার ৫ মিনিট আগে রুম আইডি প্রদান করা হবে।
            </span>
          </div>
        </div>

        {/* Show Room Code field only when user explicitly entered one in the Lobby quick-join bar */}
        {hasExplicitRoomCode ? (
          <div className="space-y-1.5">
            <label htmlFor="join-room-code-input" className="block text-xs font-medium text-[#D6E2DC]">
              প্রবেশকৃত রুম আইডি
            </label>
            <input
              id="join-room-code-input"
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
              placeholder="LUDO-4829"
              maxLength={20}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-[#F4EFE6] font-mono-num text-sm tracking-wider uppercase focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        ) : (
          <div className="rounded-xl bg-[#0C1814] border border-[#213B31] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#9BB2A7]">
            <Lock className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span>রুম আইডি খেলার ৫ মিনিট আগে ওয়েটিং রুমে দেখা যাবে।</span>
          </div>
        )}

        {/* Paid Coin Entry Summary */}
        {alreadyJoinedRoom ? (
          <div className="rounded-xl bg-[#102E23] border border-[#34D399]/50 p-4 text-xs text-[#A7F3D0] font-semibold">
            ✓ আপনি ইতিমধ্যে এন্ট্রি দিয়ে এই ম্যাচে জয়েন করেছেন। দ্বিতীয়বার কোনো এন্ট্রি ফি ছাড়াই সরাসরি প্রবেশ করতে পারবেন।
          </div>
        ) : (
          <div className="rounded-xl bg-[#0C1814] border border-[#233F34] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#9BB2A7]">মিশন এন্ট্রি ফি:</span>
              <span className="font-bold text-[#D4AF37] font-mono-num flex items-center gap-1.5">
                <Coins className="w-4 h-4" />
                {requiredEntryCoins} কয়েন
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9BB2A7]">আপনার কয়েন ব্যালেন্স:</span>
              <span
                className={`font-bold font-mono-num ${
                  paymentPreview.allowed ? 'text-[#34D399]' : 'text-[#FCA5A5]'
                }`}
              >
                {wallet.coins} কয়েন
              </span>
            </div>
            {!paymentPreview.allowed && (
              <div className="pt-2 border-t border-[#1E362C] flex flex-col gap-2">
                <p className="text-[11px] text-[#FCA5A5]">
                  পর্যাপ্ত কয়েন নেই। মিশনে যোগ দিতে প্রথমে ডিপোজিট বা ব্যালেন্স ট্রান্সফার করুন।
                </p>
                {onOpenWalletModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWalletModal('convert');
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-[#1A352A] border border-[#34D399]/50 text-xs font-semibold text-[#F4EFE6] hover:bg-[#234537] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[#34D399]" />
                    ডিপোজিট / ব্যালেন্স ট্রান্সফার করুন
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl bg-[#451A1A] border border-[#991B1B] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl border border-[#2A4A3E] text-sm font-medium text-[#D6E2DC] hover:bg-[#1B352A] transition-colors cursor-pointer"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={submitting || !canSubmitJoin}
            className="flex-1 min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <DoorOpen className="w-4 h-4" />
            {submitting
              ? 'জয়েন হচ্ছে...'
              : alreadyJoinedRoom
              ? 'ম্যাচে পুনরায় প্রবেশ করুন'
              : 'এন্ট্রি দিয়ে জয়েন করুন'}
          </button>
        </div>
      </form>
    </div>
  );
};
