import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  ArrowLeft,
  Edit3,
  Check,
  LogIn,
  LogOut,
  Users,
  Wallet,
  CheckCircle2,
  XCircle,
  Copy,
  Clock,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { ADMIN_EMAIL, isVerifiedAdminUser } from '../firebase/client';
import {
  createMissionAdmin,
  deleteMissionAdmin,
  deleteRoomAdmin,
  scheduleRoomMatchAdmin,
  startScheduledMatchNow,
  subscribeAllMissionsAdmin,
  subscribeWaitingRoomsAdmin,
  toggleMissionActiveAdmin,
  updateMissionAdmin,
} from '../services/missionService';
import {
  clearAllFullUserAppDataAdmin,
  resetAllMissionsAndRoomsWithBroadcastAdmin,
  resetAllRoomsWithBroadcastAdmin,
} from '../services/adminResetService';
import {
  processWalletTransactionAdmin,
  saveWalletConfigAdmin,
  subscribeAllWalletTransactionsAdmin,
  subscribeWalletConfig,
} from '../services/walletService';
import {
  applyCapturePresetToDraft,
  CAPTURE_MISSION_PRESETS,
  normalizeRoomCode,
  type CaptureMissionPreset,
} from '../game/missionEvaluator';
import { DEFAULT_WALLET_CONFIG, formatUsdCents, formatUsdDisplay } from '../game/walletCalculator';
import type {
  GameRoomRecord,
  Mission,
  MissionType,
  WalletConfig,
  WalletTransaction,
} from '../types/ludo';

interface AdminControlPanelProps {
  user: User | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCloseAdminPanel: () => void;
}

const MISSION_TYPE_OPTIONS: { value: MissionType; label: string }[] = [
  { value: 'first_home_token', label: 'নির্দিষ্ট গুটি হোমে পৌঁছানো' },
  { value: 'capture_opponents', label: 'প্রতিপক্ষের গুটি কাটা' },
  { value: 'reach_steps', label: 'নির্দিষ্ট ধাপ অতিক্রম' },
  { value: 'win_match', label: 'সম্পূর্ণ ম্যাচ জয়' },
];

export const AdminControlPanel: React.FC<AdminControlPanelProps> = ({
  user,
  onSignInGoogle,
  onSignOut,
  onCloseAdminPanel,
}) => {
  const isAdmin = isVerifiedAdminUser(user);

  const [adminTab, setAdminTab] = useState<'missions' | 'schedule' | 'usdt'>('missions');
  const [missions, setMissions] = useState<Mission[]>([]);
  const [rooms, setRooms] = useState<GameRoomRecord[]>([]);
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, { datetime: string; roomCode: string }>>({});
  const [scheduleBusyId, setScheduleBusyId] = useState<string | null>(null);
  const [scheduleStatusMsg, setScheduleStatusMsg] = useState<string | null>(null);
  const [scheduleErrorMsg, setScheduleErrorMsg] = useState<string | null>(null);
  const [walletConfigDraft, setWalletConfigDraft] = useState<WalletConfig>(DEFAULT_WALLET_CONFIG);
  const [minDepositUsdInput, setMinDepositUsdInput] = useState('1.00');
  const [minWithdrawUsdInput, setMinWithdrawUsdInput] = useState('5.00');
  const [withdrawFeeUsdInput, setWithdrawFeeUsdInput] = useState('0.00');
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [walletStatusMsg, setWalletStatusMsg] = useState<string | null>(null);
  const [walletErrorMsg, setWalletErrorMsg] = useState<string | null>(null);
  const [savingWalletCfg, setSavingWalletCfg] = useState(false);
  const [processingTxId, setProcessingTxId] = useState<string | null>(null);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [missionType, setMissionType] = useState<MissionType>('first_home_token');
  const [targetCount, setTargetCount] = useState(1);
  const [entryFee, setEntryFee] = useState(10);
  const [rewardCoins, setRewardCoins] = useState(50);
  const [playerCount, setPlayerCount] = useState<2 | 4>(2);
  const [presetRoomId, setPresetRoomId] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmClearMode, setConfirmClearMode] = useState<'rooms' | 'all' | 'full_app' | null>(null);
  const [clearingData, setClearingData] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    const unsubMissions = subscribeAllMissionsAdmin(setMissions, (err) => {
      setFormError(err.message);
    });
    const unsubRooms = subscribeWaitingRoomsAdmin(setRooms);
    const unsubCfg = subscribeWalletConfig((cfg) => {
      setWalletConfigDraft(cfg);
      setMinDepositUsdInput(formatUsdCents(cfg.minDepositCents));
      setMinWithdrawUsdInput(formatUsdCents(cfg.minWithdrawCents));
      setWithdrawFeeUsdInput(formatUsdCents(cfg.withdrawFeeCents));
    });
    const unsubTxs = subscribeAllWalletTransactionsAdmin(setWalletTxs, (err) => {
      setWalletErrorMsg(err.message);
    });
    return () => {
      unsubMissions();
      unsubRooms();
      unsubCfg();
      unsubTxs();
    };
  }, [isAdmin]);

  const handleSaveWalletConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setSavingWalletCfg(true);
    setWalletErrorMsg(null);
    setWalletStatusMsg(null);
    try {
      const minDepCents = Math.round(Number(minDepositUsdInput || 1) * 100);
      const minWithCents = Math.round(Number(minWithdrawUsdInput || 5) * 100);
      const feeCents = Math.round(Number(withdrawFeeUsdInput || 0) * 100);
      await saveWalletConfigAdmin(user.uid, {
        ...walletConfigDraft,
        coinsPerUsd: Number(walletConfigDraft.coinsPerUsd || 100),
        minDepositCents: Number.isFinite(minDepCents) ? minDepCents : 100,
        minWithdrawCents: Number.isFinite(minWithCents) ? minWithCents : 500,
        withdrawFeeCents: Number.isFinite(feeCents) ? feeCents : 0,
        referralSignupBonusCoins: Math.trunc(Number(walletConfigDraft.referralSignupBonusCoins ?? 25)),
        referralCommissionPercent: Math.trunc(Number(walletConfigDraft.referralCommissionPercent ?? 10)),
      });
      setWalletStatusMsg('USDT ও রেফারেল সেটিংস সফলভাবে সেভ হয়েছে।');
    } catch (err) {
      setWalletErrorMsg(err instanceof Error ? err.message : 'ওয়ালেট সেটিংস সেভ করা যায়নি।');
    } finally {
      setSavingWalletCfg(false);
    }
  };

  const handleProcessTx = async (
    txRecord: WalletTransaction,
    decision: 'approved' | 'rejected',
  ) => {
    if (!user || !isAdmin) return;
    setProcessingTxId(txRecord.id);
    setWalletErrorMsg(null);
    setWalletStatusMsg(null);
    try {
      await processWalletTransactionAdmin(user.uid, txRecord, decision);
      setWalletStatusMsg(
        decision === 'approved'
          ? `${txRecord.playerName}-এর ${formatUsdDisplay(txRecord.amountUsdCents)} অনুরোধ অনুমোদিত হয়েছে।`
          : `${txRecord.playerName}-এর অনুরোধ বাতিল করা হয়েছে।`,
      );
    } catch (err) {
      setWalletErrorMsg(err instanceof Error ? err.message : 'অনুরোধ প্রক্রিয়াকরণ করা যায়নি।');
    } finally {
      setProcessingTxId(null);
    }
  };

  const pendingUsdtCount = walletTxs.filter(
    (t) => t.status === 'pending' && (t.type === 'deposit' || t.type === 'withdraw'),
  ).length;

  const roomsNeedingScheduleCount = rooms.filter(
    (r) => r.status === 'scheduled' && r.scheduledStartAtMs === 0,
  ).length;

  const toLocalDateTimeValue = (ms: number): string => {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const getRoomScheduleDraft = (r: GameRoomRecord) => {
    if (scheduleInputs[r.id]) return scheduleInputs[r.id];
    const defaultMs = r.scheduledStartAtMs > 0 ? r.scheduledStartAtMs : Date.now() + 10 * 60 * 1000;
    return {
      datetime: toLocalDateTimeValue(defaultMs),
      roomCode: r.roomCode,
    };
  };

  const setRoomDraftField = (r: GameRoomRecord, patch: Partial<{ datetime: string; roomCode: string }>) => {
    const cur = getRoomScheduleDraft(r);
    setScheduleInputs((prev) => ({
      ...prev,
      [r.id]: { ...cur, ...patch },
    }));
  };

  const handleSaveRoomSchedule = async (room: GameRoomRecord, overrideMs?: number) => {
    setScheduleBusyId(room.id);
    setScheduleErrorMsg(null);
    setScheduleStatusMsg(null);
    try {
      const draft = getRoomScheduleDraft(room);
      const targetMs = overrideMs ?? new Date(draft.datetime).getTime();
      if (!Number.isFinite(targetMs) || targetMs <= 0) {
        throw new Error('সঠিক তারিখ ও সময় নির্বাচন করুন।');
      }
      if (overrideMs) {
        setRoomDraftField(room, { datetime: toLocalDateTimeValue(overrideMs) });
      }
      await scheduleRoomMatchAdmin(room, targetMs, draft.roomCode);
      const timeStr = new Date(targetMs).toLocaleTimeString('bn-BD', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setScheduleStatusMsg(
        `${room.missionTitle} ম্যাচের সময় ${timeStr} নির্ধারণ হয়েছে। শুরুর ৫ মিনিট আগে রুম আইডি (${draft.roomCode}) প্লেয়ারদের দেখা যাবে।`,
      );
    } catch (err) {
      setScheduleErrorMsg(err instanceof Error ? err.message : 'সময় নির্ধারণ করা যায়নি।');
    } finally {
      setScheduleBusyId(null);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setMissionType('first_home_token');
    setTargetCount(1);
    setEntryFee(10);
    setRewardCoins(50);
    setPlayerCount(2);
    setPresetRoomId('');
  };

  const handleSelectCapturePreset = (preset: CaptureMissionPreset) => {
    const applied = applyCapturePresetToDraft(title, preset);
    setTitle(applied.title);
    setDescription(applied.description);
    setMissionType(applied.missionType);
    setTargetCount(applied.targetCount);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleSaveMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;

    setSaving(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const draft = {
        title,
        description,
        missionType,
        targetCount: Number(targetCount),
        entryFee: Number(entryFee),
        rewardCoins: Number(rewardCoins),
        playerCount,
        presetRoomId: presetRoomId.trim() ? normalizeRoomCode(presetRoomId) : undefined,
      };
      if (editingId) {
        await updateMissionAdmin(editingId, draft);
        setFormSuccess('মিশনটি সফলভাবে আপডেট এবং স্থায়ীভাবে সংরক্ষিত হয়েছে।');
      } else {
        await createMissionAdmin(user.uid, draft);
        setFormSuccess('নতুন মিশন স্থায়ীভাবে সংরক্ষিত হয়েছে এবং সব ইউজার এখন দেখতে পাবেন।');
      }
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'মিশন সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (m: Mission) => {
    setEditingId(m.id);
    setTitle(m.title);
    setDescription(m.description);
    setMissionType(m.missionType);
    setTargetCount(m.targetCount);
    setEntryFee(m.entryFee);
    setRewardCoins(m.rewardCoins);
    setPlayerCount(m.playerCount);
    setPresetRoomId(m.presetRoomId || '');
    setFormError(null);
    setFormSuccess(null);
  };

  const handleConfirmClearData = async (mode: 'rooms' | 'all' | 'full_app') => {
    if (!user || !isAdmin) return;
    setClearingData(true);
    setFormError(null);
    setFormSuccess(null);
    setScheduleErrorMsg(null);
    setScheduleStatusMsg(null);
    try {
      if (mode === 'rooms') {
        const { deletedRooms } = await resetAllRoomsWithBroadcastAdmin(user.uid);
        const msg = `সব রুম ও ম্যাচ ডাটা (${deletedRooms}টি রুম) এবং ইউজার অ্যাপ রুম ক্যাশ সফলভাবে ক্লিয়ার করা হয়েছে।`;
        setFormSuccess(msg);
        setScheduleStatusMsg(msg);
      } else if (mode === 'all') {
        const { deletedMissions, deletedRooms } = await resetAllMissionsAndRoomsWithBroadcastAdmin(
          user.uid,
        );
        resetForm();
        const msg = `সব মিশনের ডাটা (${deletedMissions}টি মিশন ও ${deletedRooms}টি রুম) সফলভাবে ক্লিয়ার করা হয়েছে।`;
        setFormSuccess(msg);
        setScheduleStatusMsg(msg);
      } else {
        const summary = await clearAllFullUserAppDataAdmin(user.uid);
        resetForm();
        const msg = `সব ইউজার ও অ্যাপ ডাটা (${summary.deletedMissions} মিশন, ${summary.deletedRooms} রুম, ${summary.deletedTransactions} লেনদেন, ${summary.deletedPlayers} প্রোফাইল) সম্পূর্ণ ক্লিয়ার করা হয়েছে।`;
        setFormSuccess(msg);
        setScheduleStatusMsg(msg);
      }
      setConfirmClearMode(null);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'মিশনের ডাটা ক্লিয়ার করা যায়নি।';
      setFormError(errMsg);
      setScheduleErrorMsg(errMsg);
    } finally {
      setClearingData(false);
    }
  };

  // Security Gate when user is not the verified Admin
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#0C1814] text-[#F4EFE6] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#2A4A3E] bg-[#13261F] p-6 space-y-5 shadow-2xl">
          <div className="w-12 h-12 rounded-xl bg-[#2B1919] border border-[#991B1B] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-[#FCA5A5]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#F4EFE6]">এডমিন কন্ট্রোল প্যানেল সুরক্ষিত</h1>
            <p className="text-sm text-[#B7C7BE] mt-1.5 leading-relaxed">
              এই কন্ট্রোল প্যানেলটি সাধারণ ইউজারদের জন্য সম্পূর্ণ লুকানো ও সুরক্ষিত। নতুন মিশন
              যোগ বা নিয়ন্ত্রণ করতে অনুমোদিত এডমিন Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।
            </p>
          </div>

          {user && (
            <div className="rounded-xl bg-[#451A1A] border border-[#991B1B] p-3.5 text-xs text-[#FECACA] space-y-2">
              <div>
                বর্তমান অ্যাকাউন্ট ({user.email}) এডমিন হিসেবে অনুমোদিত নয়। অনুমোদিত এডমিন:{' '}
                <span className="font-mono-num">{ADMIN_EMAIL}</span>
              </div>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7F1D1D] text-white font-medium cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                লগ-আউট করুন
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={onCloseAdminPanel}
              className="flex-1 min-h-[44px] rounded-xl border border-[#2A4A3E] text-[#D6E2DC] text-sm font-medium hover:bg-[#1A352A] flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              ইউজার অ্যাপে ফিরুন
            </button>
            <button
              type="button"
              onClick={() => void onSignInGoogle()}
              className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              এডমিন সাইন-ইন
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0C1814] text-[#F4EFE6]">
      <header className="border-b border-[#213B31] bg-[#10201A] px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCloseAdminPanel}
              className="min-h-[40px] px-3 rounded-lg border border-[#2A4A3E] text-xs font-medium text-[#D6E2DC] hover:bg-[#1A352A] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              ইউজার অ্যাপ দেখুন
            </button>
            <h1 className="text-lg font-bold text-[#F4EFE6] whitespace-nowrap">
              এডমিন কন্ট্রোল প্যানেল
            </h1>
          </div>
          <div className="flex items-center gap-3 text-xs text-[#9BB2A7]">
            <span className="hidden sm:inline">{user?.email}</span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[38px] px-3 rounded-lg border border-[#2A4A3E] text-[#D6E2DC] hover:bg-[#1A352A] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              লগ-আউট
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setAdminTab('missions')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            adminTab === 'missions'
              ? 'bg-[#D4AF37] text-[#0C1814]'
              : 'bg-[#13261F] border border-[#244236] text-[#D6E2DC] hover:border-[#3A6855]'
          }`}
        >
          মিশন ব্যবস্থাপনা
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('schedule')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
            adminTab === 'schedule'
              ? 'bg-[#D4AF37] text-[#0C1814]'
              : 'bg-[#13261F] border border-[#244236] text-[#D6E2DC] hover:border-[#3A6855]'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>ম্যাচ সময় ও রুম আইডি ({roomsNeedingScheduleCount} অপেক্ষমান)</span>
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('usdt')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
            adminTab === 'usdt'
              ? 'bg-[#D4AF37] text-[#0C1814]'
              : 'bg-[#13261F] border border-[#244236] text-[#D6E2DC] hover:border-[#3A6855]'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>USDT ও রেফারেল সেটিংস ({pendingUsdtCount} পেন্ডিং)</span>
        </button>
      </div>

      {adminTab === 'schedule' ? (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
          <div className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#F4EFE6]">
                  ম্যাচের সময় নির্ধারণ ও রুম আইডি নিয়ন্ত্রণ ({rooms.length})
                </h2>
                <p className="text-xs text-[#9BB2A7]">
                  ২/৪ প্লেয়ার এন্ট্রি দিয়ে জয়েন সম্পন্ন হলে এখান থেকে ম্যাচ শুরুর সময় দিন — ঠিক ৫ মিনিট আগে প্লেয়াররা রুম আইডি দেখতে পাবেন।
                </p>
              </div>
              {rooms.length > 0 && (
                <button
                  type="button"
                  data-testid="schedule-clear-rooms-btn"
                  disabled={clearingData}
                  onClick={() => setConfirmClearMode('rooms')}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#7F1D1D] bg-[#2B1919] text-[#FCA5A5] text-xs font-semibold hover:bg-[#451A1A] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  সব রুম ডাটা ক্লিয়ার
                </button>
              )}
            </div>

            {confirmClearMode === 'rooms' && (
              <div className="rounded-xl bg-[#2B1919] border border-[#991B1B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#FECACA]">
                  সব গেম রুম, প্লেয়ার এন্ট্রি ও নির্ধারিত ম্যাচের সময় স্থায়ীভাবে মুছে ফেলতে চান?
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={clearingData}
                    onClick={() => setConfirmClearMode(null)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#7F1D1D] text-xs text-[#FECACA] hover:bg-[#451A1A] cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-clear-rooms-btn"
                    disabled={clearingData}
                    onClick={() => void handleConfirmClearData('rooms')}
                    className="min-h-[36px] px-3.5 rounded-lg bg-[#DC2626] text-white text-xs font-bold hover:bg-[#B91C1C] cursor-pointer"
                  >
                    {clearingData ? 'ক্লিয়ার হচ্ছে...' : 'হ্যাঁ, সব রুম মুছুন'}
                  </button>
                </div>
              </div>
            )}

            {scheduleErrorMsg && (
              <p className="text-xs text-[#FCA5A5] bg-[#451A1A] border border-[#991B1B] rounded-xl px-3.5 py-2.5">
                {scheduleErrorMsg}
              </p>
            )}
            {scheduleStatusMsg && (
              <p className="text-xs text-[#A7F3D0] bg-[#143326] border border-[#2D5A47] rounded-xl px-3.5 py-2.5 flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{scheduleStatusMsg}</span>
              </p>
            )}

            {rooms.length === 0 ? (
              <p className="text-sm text-[#9BB2A7] py-8 text-center">
                এখনো কোনো প্লেয়ার মিশন রুমে জয়েন করেনি।
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {rooms
                  .slice()
                  .sort((a, b) => {
                    const score = (r: GameRoomRecord) =>
                      r.status === 'scheduled' && r.scheduledStartAtMs === 0
                        ? 0
                        : r.status === 'scheduled'
                        ? 1
                        : r.status === 'waiting'
                        ? 2
                        : 3;
                    return score(a) - score(b);
                  })
                  .map((room) => {
                    const draft = getRoomScheduleDraft(room);
                    const isFull = room.participantUids.length >= room.playerCount;
                    const needsSchedule = room.status === 'scheduled' && room.scheduledStartAtMs === 0;
                    const revealMs = room.scheduledStartAtMs > 0 ? room.scheduledStartAtMs - 5 * 60 * 1000 : 0;

                    return (
                      <div
                        key={room.id}
                        className="rounded-xl border border-[#244236] bg-[#0C1814] p-4 space-y-3.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-sm font-bold text-[#F4EFE6]">{room.missionTitle}</div>
                            <div className="text-xs text-[#9BB2A7] font-mono-num">
                              প্লেয়ার: {room.participantUids.length}/{room.playerCount} ({room.participantNames.join(', ')})
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold shrink-0 ${
                              needsSchedule
                                ? 'text-[#FBBF24]'
                                : room.status === 'scheduled'
                                ? 'text-[#34D399]'
                                : room.status === 'playing'
                                ? 'text-[#60A5FA]'
                                : 'text-[#9BB2A7]'
                            }`}
                          >
                            {needsSchedule
                              ? 'সময় নির্ধারণ প্রয়োজন'
                              : room.status === 'scheduled'
                              ? 'সময় নির্ধারিত'
                              : room.status === 'playing'
                              ? 'খেলা চলছে'
                              : room.status === 'waiting'
                              ? 'প্লেয়ার জয়েন হচ্ছে'
                              : 'সম্পন্ন'}
                          </span>
                        </div>

                        {room.scheduledStartAtMs > 0 && (
                          <div className="rounded-lg bg-[#13261F] border border-[#213B31] px-3 py-2 text-xs font-mono-num text-[#D6E2DC] space-y-0.5">
                            <div>
                              খেলা শুরু:{' '}
                              <span className="text-[#D4AF37] font-bold">
                                {new Date(room.scheduledStartAtMs).toLocaleString('bn-BD')}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#9BB2A7]">
                              রুম আইডি প্রকাশ (৫ মিনিট আগে):{' '}
                              {new Date(revealMs).toLocaleTimeString('bn-BD', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              · আইডি: {room.roomCode}
                            </div>
                          </div>
                        )}

                        {room.status !== 'playing' && room.status !== 'finished' && (
                          <div className="space-y-2.5 pt-1">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] text-[#9BB2A7] mb-1">
                                  ম্যাচ শুরুর সময়
                                </label>
                                <input
                                  type="datetime-local"
                                  value={draft.datetime}
                                  onChange={(e) =>
                                    setRoomDraftField(room, { datetime: e.target.value })
                                  }
                                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#13261F] border border-[#2A4A3E] text-xs font-mono-num text-[#F4EFE6]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-[#9BB2A7] mb-1">
                                  রুম আইডি (৫ মি. আগে খুলবে)
                                </label>
                                <input
                                  type="text"
                                  value={draft.roomCode}
                                  onChange={(e) =>
                                    setRoomDraftField(room, {
                                      roomCode: normalizeRoomCode(e.target.value),
                                    })
                                  }
                                  maxLength={20}
                                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#13261F] border border-[#2A4A3E] text-xs font-mono-num uppercase text-[#F4EFE6]"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {[6, 10, 30].map((mins) => (
                                <button
                                  key={mins}
                                  type="button"
                                  disabled={scheduleBusyId === room.id || !isFull}
                                  onClick={() =>
                                    void handleSaveRoomSchedule(room, Date.now() + mins * 60 * 1000)
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-[#1A352A] border border-[#2E5B49] text-[11px] font-mono-num text-[#D6E2DC] hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer"
                                >
                                  +{mins} মিনিট পর
                                </button>
                              ))}
                              <button
                                type="button"
                                disabled={scheduleBusyId === room.id || !isFull}
                                onClick={() => void handleSaveRoomSchedule(room)}
                                className="ml-auto min-h-[36px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0C1814] text-xs font-bold hover:bg-[#E2C258] disabled:opacity-50 cursor-pointer"
                              >
                                {isFull ? 'সময় নির্ধারণ করুন' : 'আগে প্লেয়ার পূর্ণ হোক'}
                              </button>
                              {isFull && (
                                <button
                                  type="button"
                                  disabled={scheduleBusyId === room.id}
                                  onClick={() => void startScheduledMatchNow(room)}
                                  className="min-h-[36px] px-3 rounded-lg border border-[#34D399]/50 text-[#34D399] text-xs font-semibold hover:bg-[#143326] flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  এখনই শুরু
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={scheduleBusyId === room.id}
                                onClick={() => void deleteRoomAdmin(room.id)}
                                aria-label="রুম মুছে ফেলুন"
                                title="রুম মুছে ফেলুন"
                                className="min-h-[36px] px-2.5 rounded-lg border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#451A1A] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </main>
      ) : adminTab === 'usdt' ? (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* USDT Wallet Config Form */}
          <section className="lg:col-span-5 rounded-2xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#F4EFE6]">
              USDT রিসিভিং অ্যাড্রেস ও কয়েন রেট
            </h2>
            <form onSubmit={handleSaveWalletConfig} className="space-y-3.5">
              <div>
                <label htmlFor="cfg-bep20" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  BEP20 (BNB Smart Chain) অ্যাড্রেস
                </label>
                <input
                  id="cfg-bep20"
                  type="text"
                  value={walletConfigDraft.bep20Address}
                  onChange={(e) =>
                    setWalletConfigDraft((p) => ({ ...p, bep20Address: e.target.value }))
                  }
                  placeholder="0x..."
                  maxLength={64}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-xs font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label htmlFor="cfg-trc20" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  TRC-20 (TRON) অ্যাড্রেস
                </label>
                <input
                  id="cfg-trc20"
                  type="text"
                  value={walletConfigDraft.trc20Address}
                  onChange={(e) =>
                    setWalletConfigDraft((p) => ({ ...p, trc20Address: e.target.value }))
                  }
                  placeholder="T..."
                  maxLength={64}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-xs font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label htmlFor="cfg-erc20" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  ERC20 (Ethereum) অ্যাড্রেস
                </label>
                <input
                  id="cfg-erc20"
                  type="text"
                  value={walletConfigDraft.erc20Address}
                  onChange={(e) =>
                    setWalletConfigDraft((p) => ({ ...p, erc20Address: e.target.value }))
                  }
                  placeholder="0x..."
                  maxLength={64}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-xs font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cfg-rate" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                    $1.00 USDT = কত কয়েন
                  </label>
                  <input
                    id="cfg-rate"
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={walletConfigDraft.coinsPerUsd}
                    onChange={(e) =>
                      setWalletConfigDraft((p) => ({ ...p, coinsPerUsd: Number(e.target.value) }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-mindep" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                    সর্বনিম্ন ডিপোজিট ($)
                  </label>
                  <input
                    id="cfg-mindep"
                    type="text"
                    value={minDepositUsdInput}
                    onChange={(e) => setMinDepositUsdInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cfg-minwith" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                    সর্বনিম্ন উত্তোলন ($)
                  </label>
                  <input
                    id="cfg-minwith"
                    type="text"
                    value={minWithdrawUsdInput}
                    onChange={(e) => setMinWithdrawUsdInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-fee" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                    উত্তোলন ফি ($)
                  </label>
                  <input
                    id="cfg-fee"
                    type="text"
                    value={withdrawFeeUsdInput}
                    onChange={(e) => setWithdrawFeeUsdInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[#213B31]">
                <div>
                  <label htmlFor="cfg-ref-bonus" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                    রেফারেল সাইন-আপ বোনাস (কয়েন)
                  </label>
                  <input
                    id="cfg-ref-bonus"
                    type="number"
                    min={0}
                    max={5000}
                    value={walletConfigDraft.referralSignupBonusCoins ?? 25}
                    onChange={(e) =>
                      setWalletConfigDraft((p) => ({
                        ...p,
                        referralSignupBonusCoins: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-ref-percent" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                    রেফারেল এন্ট্রি কমিশন (%)
                  </label>
                  <input
                    id="cfg-ref-percent"
                    type="number"
                    min={1}
                    max={50}
                    value={walletConfigDraft.referralCommissionPercent ?? 10}
                    onChange={(e) =>
                      setWalletConfigDraft((p) => ({
                        ...p,
                        referralCommissionPercent: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6]"
                  />
                </div>
              </div>

              {walletErrorMsg && (
                <p className="text-xs text-[#FCA5A5] bg-[#451A1A] border border-[#991B1B] rounded-xl px-3 py-2">
                  {walletErrorMsg}
                </p>
              )}
              {walletStatusMsg && (
                <p className="text-xs text-[#A7F3D0] bg-[#143326] border border-[#2D5A47] rounded-xl px-3 py-2 flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{walletStatusMsg}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={savingWalletCfg}
                className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] disabled:opacity-50 cursor-pointer"
              >
                {savingWalletCfg ? 'সংরক্ষণ হচ্ছে...' : 'USDT ও রেফারেল সেটিংস সেভ করুন'}
              </button>
            </form>
          </section>

          {/* Deposit & Withdraw Requests */}
          <section className="lg:col-span-7 rounded-2xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#F4EFE6]">
              ইউজার ডিপোজিট ও উত্তোলন অনুরোধসমূহ ({walletTxs.length})
            </h2>
            {walletTxs.length === 0 ? (
              <p className="text-sm text-[#9BB2A7] py-6 text-center">
                এখনো কোনো USDT লেনদেন বা অনুরোধ আসেনি।
              </p>
            ) : (
              <div className="space-y-3">
                {walletTxs.map((tx) => {
                  const typeLabel =
                    tx.type === 'deposit'
                      ? 'USDT ডিপোজিট'
                      : tx.type === 'withdraw'
                      ? 'USDT উত্তোলন'
                      : 'ডলার → কয়েন';
                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-[#244236] bg-[#0C1814] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[#F4EFE6]">{tx.playerName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#D4AF37] font-semibold">{typeLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-[#34D399] font-bold">
                            {formatUsdDisplay(tx.amountUsdCents)} ({tx.network})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono-num text-[#9BB2A7]">
                          <span className="truncate max-w-xs sm:max-w-sm">
                            {tx.type === 'usd_to_coin'
                              ? `+${tx.coinsDelta} কয়েন`
                              : tx.walletOrTxRef}
                          </span>
                          {tx.type !== 'usd_to_coin' && (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(tx.walletOrTxRef);
                                setCopiedTxId(tx.id);
                                setTimeout(() => setCopiedTxId(null), 1500);
                              }}
                              className="text-[#D4AF37] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              {copiedTxId === tx.id ? 'কপি' : 'কপি'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {tx.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={processingTxId === tx.id}
                              onClick={() => void handleProcessTx(tx, 'approved')}
                              className="min-h-[38px] px-3 rounded-lg bg-[#16A34A] text-white text-xs font-bold hover:bg-[#15803D] disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              অনুমোদন
                            </button>
                            <button
                              type="button"
                              disabled={processingTxId === tx.id}
                              onClick={() => void handleProcessTx(tx, 'rejected')}
                              className="min-h-[38px] px-3 rounded-lg border border-[#7F1D1D] text-[#FCA5A5] text-xs font-semibold hover:bg-[#451A1A] disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              বাতিল
                            </button>
                          </>
                        ) : (
                          <span
                            className={`text-xs font-semibold ${
                              tx.status === 'approved' ? 'text-[#34D399]' : 'text-[#FCA5A5]'
                            }`}
                          >
                            {tx.status === 'approved' ? 'অনুমোদিত' : 'বাতিল'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      ) : (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Add / Edit Mission Form */}
          <section className="lg:col-span-5 rounded-2xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#F4EFE6]">
              {editingId ? 'মিশন সম্পাদনা করুন' : 'নতুন লুডু মিশন যোগ করুন'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[#D4AF37] hover:underline cursor-pointer"
              >
                বাতিল করুন
              </button>
            )}
          </div>

          <form onSubmit={handleSaveMission} className="space-y-3.5">
            <div>
              <label htmlFor="admin-mission-title" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                মিশনের শিরোনাম
              </label>
              <input
                id="admin-mission-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="যেমন: ২ গুটি শিকার চ্যাম্পিয়ন মিশন"
                maxLength={80}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="admin-mission-desc" className="block text-xs font-medium text-[#B7C7BE]">
                  মিশনের বিবরণ ও নিয়ম
                </label>
                <span className="text-[11px] text-[#9BB2A7]">যেকোনো ১টি নিয়ম সিলেক্ট করুন</span>
              </div>

              <div
                role="group"
                aria-label="মিশনের নিয়ম সিলেক্ট করুন"
                data-testid="capture-rule-presets"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                {CAPTURE_MISSION_PRESETS.map((preset) => {
                  const isSelected =
                    missionType === 'capture_opponents' && targetCount === preset.targetCount;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`capture-preset-${preset.targetCount}`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectCapturePreset(preset)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#272013] border-[#D4AF37] text-[#F4EFE6]'
                          : 'bg-[#0C1814] border-[#2A4A3E] text-[#C8D6CE] hover:border-[#4B7E68] hover:text-white'
                      }`}
                    >
                      <span>
                        {preset.orderBn}. {preset.descriptionRule}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <textarea
                id="admin-mission-desc"
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="উপরে থেকে যেকোনো একটি নিয়ম সিলেক্ট করুন অথবা নিজের বিবরণ লিখুন"
                maxLength={300}
                className="w-full px-3 py-2 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="admin-mission-type" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  মিশনের ধরন
                </label>
                <select
                  id="admin-mission-type"
                  value={missionType}
                  onChange={(e) => setMissionType(e.target.value as MissionType)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-xs text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                >
                  {MISSION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="admin-target-count" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  লক্ষ্যমাত্রা (সংখ্যা)
                </label>
                <input
                  id="admin-target-count"
                  type="number"
                  min={1}
                  max={500}
                  required
                  value={targetCount}
                  onChange={(e) => setTargetCount(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="admin-entry-fee" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  এন্ট্রি ফি (কয়েন)
                </label>
                <input
                  id="admin-entry-fee"
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={entryFee}
                  onChange={(e) => setEntryFee(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label htmlFor="admin-reward-coins" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  পুরস্কার কয়েন
                </label>
                <input
                  id="admin-reward-coins"
                  type="number"
                  min={1}
                  max={100000}
                  required
                  value={rewardCoins}
                  onChange={(e) => setRewardCoins(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label htmlFor="admin-player-count" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                  প্লেয়ার সংখ্যা
                </label>
                <select
                  id="admin-player-count"
                  value={playerCount}
                  onChange={(e) => setPlayerCount(Number(e.target.value) === 4 ? 4 : 2)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value={2}>২ জন</option>
                  <option value={4}>৪ জন</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="admin-room-id" className="block text-xs font-medium text-[#B7C7BE] mb-1">
                নির্ধারিত রুম আইডি (ঐচ্ছিক, যেমন: TOUR-101)
              </label>
              <input
                id="admin-room-id"
                type="text"
                value={presetRoomId}
                onChange={(e) => setPresetRoomId(normalizeRoomCode(e.target.value))}
                placeholder="খালি রাখলে ইউজার নিজের রুম আইডি বানাবে"
                maxLength={20}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num uppercase text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {formError && (
              <p className="text-xs text-[#FCA5A5] bg-[#451A1A] border border-[#991B1B] rounded-xl px-3 py-2">
                {formError}
              </p>
            )}
            {formSuccess && (
              <p className="text-xs text-[#A7F3D0] bg-[#143326] border border-[#2D5A47] rounded-xl px-3 py-2 flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{formSuccess}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'সংরক্ষণ হচ্ছে...' : editingId ? 'আপডেট সেভ করুন' : 'স্থায়ীভাবে মিশন যোগ করুন'}
            </button>
          </form>
        </section>

        {/* Saved Missions & Live Rooms List */}
        <section className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#F4EFE6]">
                সংরক্ষিত মিশন তালিকা ({missions.length})
              </h2>
              <span className="text-xs text-[#9BB2A7]">ক্লাউড ডেটাবেসে স্থায়ীভাবে সেভ</span>
            </div>

            {missions.length === 0 ? (
              <p className="text-sm text-[#9BB2A7] py-6 text-center">
                এখনো কোনো কাস্টম মিশন যোগ করা হয়নি। বাম পাশের ফর্ম দিয়ে নতুন মিশন যোগ করুন।
              </p>
            ) : (
              <div className="space-y-3">
                {missions.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[#244236] bg-[#0C1814] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-[#F4EFE6] truncate">{m.title}</h3>
                        <span
                          className={`text-xs font-medium ${
                            m.isActive ? 'text-[#34D399]' : 'text-[#FBBF24]'
                          }`}
                        >
                          · {m.isActive ? 'সক্রিয়' : 'বিরতিতে'}
                        </span>
                      </div>
                      <p className="text-xs text-[#9BB2A7] line-clamp-2">{m.description}</p>
                      <div className="text-xs text-[#B7C7BE] font-mono-num flex flex-wrap gap-2">
                        <span>ফি: {Math.max(1, m.entryFee)} কয়েন</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#D4AF37]">পুরস্কার: +{m.rewardCoins}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.playerCount} প্লেয়ার</span>
                        {m.presetRoomId && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>রুম: {m.presetRoomId}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleMissionActiveAdmin(m.id, !m.isActive)}
                        aria-label={m.isActive ? 'মিশন লুকান' : 'মিশন চালু করুন'}
                        className="min-h-[38px] px-3 rounded-lg border border-[#2A4A3E] text-xs text-[#D6E2DC] hover:bg-[#1A352A] flex items-center gap-1 cursor-pointer"
                      >
                        {m.isActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {m.isActive ? 'বন্ধ' : 'চালু'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(m)}
                        aria-label="সম্পাদনা করুন"
                        className="min-h-[38px] px-2.5 rounded-lg border border-[#2A4A3E] text-xs text-[#D6E2DC] hover:bg-[#1A352A] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMissionAdmin(m.id)}
                        aria-label="মুছে ফেলুন"
                        className="min-h-[38px] px-2.5 rounded-lg border border-[#7F1D1D] text-xs text-[#FCA5A5] hover:bg-[#451A1A] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#F4EFE6] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#D4AF37]" />
                <span>সাম্প্রতিক গেম রুম ({rooms.length})</span>
              </h2>
              {rooms.length > 0 && (
                <button
                  type="button"
                  disabled={clearingData}
                  onClick={() => setConfirmClearMode('rooms')}
                  className="min-h-[34px] px-3 rounded-lg border border-[#7F1D1D] text-xs font-semibold text-[#FCA5A5] hover:bg-[#451A1A] flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  সব রুম ক্লিয়ার
                </button>
              )}
            </div>
            {rooms.length === 0 ? (
              <p className="text-xs text-[#9BB2A7]">এখনো কোনো ইউজার রুম তৈরি করেনি।</p>
            ) : (
              <div className="space-y-2">
                {rooms.slice(0, 8).map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl bg-[#0C1814] border border-[#213B31] px-3.5 py-2.5 flex items-center justify-between text-xs gap-2"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono-num font-bold text-[#D4AF37]">{r.roomCode}</span>
                      <span className="text-[#9BB2A7] mx-2">·</span>
                      <span className="text-[#F4EFE6]">{r.missionTitle}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[#B7C7BE] font-mono-num">
                        {r.participantUids.length}/{r.playerCount} · {r.hostName}
                      </span>
                      <button
                        type="button"
                        onClick={() => void deleteRoomAdmin(r.id)}
                        aria-label="রুম মুছুন"
                        className="p-1.5 rounded-lg border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#451A1A] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bulk Clear All Mission Data & Rooms Reset Card */}
          <div
            data-testid="admin-clear-data-card"
            className="rounded-2xl border border-[#7F1D1D]/70 bg-[#1B1214] p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#FECACA] flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[#FCA5A5]" />
                <span>সব মিশন ও ইউজার অ্যাপ ডাটা ক্লিয়ার / রিসেট</span>
              </h2>
              <p className="text-xs text-[#E2B4B4] leading-relaxed">
                মিশন, গেম রুম, প্লেয়ার ওয়ালেট, লেনদেন, রেফারেল ও সব ইউজার ফোনের ক্যাশ ডাটা এক ক্লিকেই ক্লিয়ার করুন।
              </p>
            </div>

            {confirmClearMode ? (
              <div className="rounded-xl bg-[#2B1919] border border-[#991B1B] p-4 space-y-3">
                <p className="text-xs font-semibold text-[#FECACA]">
                  {confirmClearMode === 'full_app'
                    ? 'সতর্কতা: এটি সব ইউজার প্রোফাইল, কয়েন/ডলার লেনদেন, রেফারেল, কাস্টম মিশন, গেম রুম এবং সব ইউজার অ্যাপের লোকাল ডাটা স্থায়ীভাবে মুছে ফেলবে!'
                    : confirmClearMode === 'all'
                    ? 'আপনি কি নিশ্চিত? এটি সব কাস্টম মিশন, সব গেম রুম এবং সব ইউজার অ্যাপের রুম ক্যাশ স্থায়ীভাবে মুছে ফেলবে।'
                    : 'আপনি কি নিশ্চিত? এটি সব গেম রুম ও ইউজার অ্যাপের রুম ডাটা মুছে ফেলবে (মিশন তালিকা অপরিবর্তিত থাকবে)।'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="confirm-clear-data-btn"
                    disabled={clearingData}
                    onClick={() => void handleConfirmClearData(confirmClearMode)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#DC2626] text-white text-xs font-bold hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                  >
                    {clearingData ? 'ডাটা ক্লিয়ার হচ্ছে...' : 'হ্যাঁ, স্থায়ীভাবে ক্লিয়ার করুন'}
                  </button>
                  <button
                    type="button"
                    disabled={clearingData}
                    onClick={() => setConfirmClearMode(null)}
                    className="min-h-[40px] px-4 rounded-xl border border-[#7F1D1D] text-xs font-medium text-[#FECACA] hover:bg-[#451A1A] cursor-pointer"
                  >
                    বাতিল
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  data-testid="clear-all-rooms-btn"
                  disabled={clearingData}
                  onClick={() => setConfirmClearMode('rooms')}
                  className="min-h-[42px] px-4 rounded-xl border border-[#7F1D1D] bg-[#2B1919] text-[#FECACA] text-xs font-semibold hover:bg-[#451A1A] flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  শুধু সব রুম ও ম্যাচ ডাটা ক্লিয়ার
                </button>
                <button
                  type="button"
                  data-testid="clear-all-missions-btn"
                  disabled={clearingData}
                  onClick={() => setConfirmClearMode('all')}
                  className="min-h-[42px] px-4 rounded-xl bg-[#991B1B] text-white text-xs font-bold hover:bg-[#B91C1C] flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  সব মিশন ও রুম ডাটা ক্লিয়ার করুন
                </button>
                <button
                  type="button"
                  data-testid="clear-full-app-data-btn"
                  disabled={clearingData}
                  onClick={() => setConfirmClearMode('full_app')}
                  className="min-h-[42px] px-4 rounded-xl bg-[#DC2626] text-white text-xs font-bold hover:bg-[#B91C1C] flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  সব ইউজার, ওয়ালেট ও অ্যাপ ডাটা ক্লিয়ার করুন
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
      )}
    </div>
  );
};
