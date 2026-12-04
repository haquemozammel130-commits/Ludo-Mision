import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpFromLine,
  BadgeCheck,
  Check,
  Clock,
  Coins,
  Copy,
  DollarSign,
  DoorOpen,
  Download,
  FileDown,
  Gift,
  History,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Shield,
  Smartphone,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { isVerifiedAdminUser } from '../firebase/client';
import { formatSerialIdBadge } from '../game/idAccountLogic';
import { formatCountdownBn, getRoomScheduleSnapshot } from '../game/ludoEngine';
import { isValidRoomCode, normalizeRoomCode } from '../game/missionEvaluator';
import {
  REFERRAL_LIMITS,
  buildAutoReferralLink,
  deriveReferralCodeFromUid,
  normalizeReferralCode,
} from '../game/referralCalculator';
import { formatUsdDisplay } from '../game/walletCalculator';
import { downloadAppLauncherFile } from '../utils/appDownload';
import type {
  GameRoomRecord,
  LocalIdAccount,
  Mission,
  PlayerWallet,
  WalletConfig,
} from '../types/ludo';
import type { WalletTab } from './WalletModal';

interface UserLobbyProps {
  missions: Mission[];
  waitingRooms: GameRoomRecord[];
  myRooms: GameRoomRecord[];
  wallet: PlayerWallet;
  walletConfig: WalletConfig;
  referralCount: number;
  referralEarningsCoins: number;
  user: User | null;
  activeIdAccount?: LocalIdAccount | null;
  isInstalled: boolean;
  isInstallable?: boolean;
  needRefresh?: boolean;
  isCheckingUpdate?: boolean;
  onOpenInstallModal: () => void;
  onQuickInstall?: () => void;
  onCheckForUpdate?: () => Promise<void>;
  onApplyUpdate?: () => Promise<void>;
  onOpenAuthModal: (tab?: 'register' | 'login') => void;
  onOpenWalletModal: (tab?: WalletTab) => void;
  onOpenReferralModal: () => void;
  onSelectMission: (mission: Mission, prefilledRoomCode?: string) => void;
  onOpenExistingRoom: (room: GameRoomRecord) => void;
  onQuickStart: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClearUserAppData?: () => Promise<void>;
  onOpenAdminSecret: () => void;
}

type MissionFilter = 'all' | '2p' | '4p';

export const UserLobby: React.FC<UserLobbyProps> = ({
  missions,
  waitingRooms,
  myRooms,
  wallet,
  walletConfig,
  referralCount,
  referralEarningsCoins,
  user,
  activeIdAccount = null,
  isInstalled,
  isInstallable = false,
  needRefresh = false,
  isCheckingUpdate = false,
  onOpenInstallModal,
  onQuickInstall,
  onCheckForUpdate,
  onApplyUpdate,
  onOpenAuthModal,
  onOpenWalletModal,
  onOpenReferralModal,
  onSelectMission,
  onOpenExistingRoom,
  onQuickStart,
  onSignInGoogle: _onSignInGoogle,
  onSignOut,
  onClearUserAppData,
  onOpenAdminSecret,
}) => {
  const [filter, setFilter] = useState<MissionFilter>('all');
  const [quickRoomInput, setQuickRoomInput] = useState('');
  const [quickRoomError, setQuickRoomError] = useState<string | null>(null);
  const [copiedRefLink, setCopiedRefLink] = useState(false);
  const [downloadedAppFile, setDownloadedAppFile] = useState(false);
  const [confirmClearUserApp, setConfirmClearUserApp] = useState(false);
  const [clearingUserApp, setClearingUserApp] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  const handleDownloadAppFile = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '/';
    if (downloadAppLauncherFile(origin)) {
      setDownloadedAppFile(true);
      window.setTimeout(() => setDownloadedAppFile(false), 2500);
    }
  };

  const ownReferralCode = normalizeReferralCode(
    wallet.referralCode || deriveReferralCodeFromUid(wallet.uid),
  );
  const autoReferralLink = buildAutoReferralLink(
    typeof window !== 'undefined' ? window.location.origin : 'https://ludomission.app',
    ownReferralCode,
  );
  const referralCommissionPercent =
    walletConfig.referralCommissionPercent ?? REFERRAL_LIMITS.DEFAULT_COMMISSION_PERCENT;
  const referralSignupBonusCoins =
    walletConfig.referralSignupBonusCoins ?? REFERRAL_LIMITS.DEFAULT_SIGNUP_BONUS_COINS;

  const handleCopyAutoReferralLink = async () => {
    try {
      await navigator.clipboard?.writeText(autoReferralLink);
      setCopiedRefLink(true);
      window.setTimeout(() => setCopiedRefLink(false), 1800);
    } catch {
      onOpenReferralModal();
    }
  };

  const handleShareAutoReferralLink = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Ludo Mission — রেফারেল আমন্ত্রণ',
          text: `লুডু মিশন গেমে জয়েন করুন এবং +${referralSignupBonusCoins} কয়েন বোনাস পান!`,
          url: autoReferralLink,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    await handleCopyAutoReferralLink();
  };

  React.useEffect(() => {
    if (myRooms.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [myRooms.length]);

  const isAdmin = isVerifiedAdminUser(user);

  const filteredMissions = useMemo(() => {
    return missions.filter((m) => {
      if (filter === '2p') return m.playerCount === 2;
      if (filter === '4p') return m.playerCount === 4;
      return true;
    });
  }, [missions, filter]);

  const getWaitingRoomForMission = (missionId: string): GameRoomRecord | undefined => {
    const matching = waitingRooms.filter(
      (r) => r.missionId === missionId && r.status === 'waiting',
    );
    if (matching.length === 0) return undefined;
    return matching.sort((a, b) => b.participantUids.length - a.participantUids.length)[0];
  };

  const handleLogoClick = () => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      onOpenAdminSecret();
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 1500);
  };

  const handleQuickRoomJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(quickRoomInput);
    if (!isValidRoomCode(cleaned)) {
      setQuickRoomError('সঠিক রুম আইডি দিন (যেমন: QUICK-101)।');
      return;
    }
    setQuickRoomError(null);
    const waitingMatch = waitingRooms.find((r) => r.roomCode === cleaned);
    const matchingMission =
      (waitingMatch && missions.find((m) => m.id === waitingMatch.missionId)) ||
      missions.find((m) => m.presetRoomId === cleaned) ||
      missions[0];
    if (matchingMission) {
      onSelectMission(matchingMission, cleaned);
    } else {
      setQuickRoomError('এখনো এডমিন কোনো সক্রিয় মিশন যোগ করেননি। মিশন যুক্ত হলে যোগ দিন।');
    }
  };

  const totalReferralCount = Math.max(referralCount, wallet.referralCount ?? 0);
  const totalReferralEarnings = Math.max(
    referralEarningsCoins,
    wallet.referralEarningsCoins ?? 0,
  );

  return (
    <div className="min-h-screen bg-[#0C1814] text-[#F4EFE6] flex flex-col">
      {/* Compact Game Shell Top Strip */}
      <header className="border-b border-[#1E362C] bg-[#10201A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleLogoClick}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-[#D4AF37] rounded-lg cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt="Ludo Mission"
              className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37]/50 shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#F4EFE6] whitespace-nowrap shrink-0">
              Ludo Mission
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Live Dollar & Coin Balance Readout */}
            <button
              type="button"
              data-testid="header-wallet-btn"
              onClick={() => onOpenWalletModal('deposit')}
              title="ওয়ালেট ও ব্যালেন্স"
              className="min-h-[40px] flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-[#0C1814] border border-[#244236] hover:border-[#D4AF37] text-xs font-mono-num transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1 text-[#34D399] font-bold">
                <DollarSign className="w-3.5 h-3.5" aria-hidden="true" />
                {formatUsdDisplay(wallet.usdCents).replace('$', '')}
              </span>
              <span className="text-[#2D4F41]" aria-hidden="true">
                |
              </span>
              <span className="flex items-center gap-1 text-[#D4AF37] font-bold">
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                {wallet.coins} কয়েন
              </span>
            </button>

            <button
              type="button"
              data-testid="open-referral-btn"
              onClick={onOpenReferralModal}
              className="min-h-[40px] px-3 rounded-xl bg-[#1A352A] border border-[#D4AF37]/40 text-[#F4EFE6] text-xs font-semibold hover:bg-[#234537] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Gift className="w-3.5 h-3.5 text-[#D4AF37]" />
              রেফার
            </button>

            {!isInstalled ? (
              <button
                type="button"
                data-testid="header-download-app-btn"
                onClick={onQuickInstall || onOpenInstallModal}
                className="min-h-[40px] px-3 rounded-xl bg-[#1A352A] border border-[#2E5B49] text-[#F4EFE6] text-xs font-semibold hover:bg-[#234537] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                অ্যাপ
              </button>
            ) : (
              onCheckForUpdate && (
                <button
                  type="button"
                  data-testid="header-check-update-btn"
                  disabled={isCheckingUpdate}
                  onClick={() =>
                    void (needRefresh && onApplyUpdate ? onApplyUpdate() : onCheckForUpdate())
                  }
                  className="min-h-[40px] px-3 rounded-xl bg-[#1A352A] border border-[#34D399]/50 text-[#F4EFE6] text-xs font-semibold hover:bg-[#234537] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#34D399] ${isCheckingUpdate ? 'animate-spin' : ''}`}
                  />
                  {needRefresh ? 'আপডেট নিন' : 'আপডেট'}
                </button>
              )
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdminSecret}
                className="min-h-[40px] px-3 rounded-xl bg-[#272013] border border-[#D4AF37]/60 text-[#FDE68A] text-xs font-semibold hover:bg-[#362C1A] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                এডমিন
              </button>
            )}

            {user || activeIdAccount ? (
              <div className="flex items-center gap-2">
                <div
                  data-testid="header-logged-in-badge"
                  className="min-h-[40px] px-3 rounded-xl bg-[#0C1814] border border-[#34D399]/50 text-xs font-semibold text-[#A7F3D0] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <BadgeCheck className="w-3.5 h-3.5 text-[#34D399]" />
                  {activeIdAccount ? (
                    <span className="font-mono-num">
                      {formatSerialIdBadge(activeIdAccount.serialId)} ·{' '}
                      {activeIdAccount.displayName.split(' ')[0]}
                    </span>
                  ) : (
                    <span>{wallet.displayName.split(' ')[0]}</span>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="header-logout-btn"
                  onClick={() => void onSignOut()}
                  className="min-h-[40px] px-3 rounded-xl bg-[#2A1519] border border-[#EF4444]/50 text-xs font-bold text-[#FCA5A5] hover:bg-[#3B1D22] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  লগআউট
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="header-id-login-btn"
                  onClick={() => onOpenAuthModal('login')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#10B981] text-[#052E1F] text-xs font-extrabold hover:bg-[#34D399] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  আইডি লগইন
                </button>
                <button
                  type="button"
                  data-testid="header-register-btn"
                  onClick={() => onOpenAuthModal('register')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#D4AF37] text-[#0C1814] text-xs font-bold hover:bg-[#E2C258] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  নতুন একাউন্ট
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-8">
        {/* Atmospheric Tabletop Hero Stage */}
        <section className="relative rounded-3xl overflow-hidden border border-[#244236] bg-[#13261F] min-h-[250px] sm:min-h-[295px] flex items-center">
          <img
            src="/src/assets/images/ludo_arena_banner_1796149132173.jpg"
            alt="লুডু মিশন বোর্ড"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#0C1814] via-[#0C1814]/90 to-[#0C1814]/35"
            aria-hidden="true"
          />

          <div className="relative z-10 p-6 sm:p-9 max-w-2xl space-y-4">
            <h1 className="text-3xl sm:text-4xl font-bold text-[#F4EFE6] leading-tight text-balance">
              লুডু মিশন এরিনা
            </h1>
            <p className="text-sm sm:text-base text-[#D6E2DC] leading-relaxed">
              কয়েন এন্ট্রি দিয়ে মিশনে যোগ দিন। ২/৪ জন প্লেয়ার পূর্ণ হলে এডমিন খেলার সময় নির্ধারণ
              করবেন এবং শুরু হওয়ার ৫ মিনিট আগে রুম আইডি দেওয়া হবে।
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={onQuickStart}
                className="min-h-[48px] px-6 rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-lg"
              >
                <Play className="w-4 h-4 fill-current" />
                দ্রুত মিশন খেলুন
              </button>

              {!isInstalled && (
                <button
                  type="button"
                  data-testid="hero-download-app-btn"
                  onClick={onQuickInstall || onOpenInstallModal}
                  className="min-h-[48px] px-5 rounded-xl bg-[#1A352A] border border-[#2E5B49] text-[#F4EFE6] font-semibold text-sm hover:bg-[#234537] flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#D4AF37]" />
                  অ্যাপ ডাউনলোড
                </button>
              )}

              {!user && !activeIdAccount && (
                <button
                  type="button"
                  data-testid="hero-id-login-btn"
                  onClick={() => onOpenAuthModal('login')}
                  className="min-h-[48px] px-5 rounded-xl bg-[#10B981] text-[#052E1F] font-extrabold text-sm hover:bg-[#34D399] flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  আইডি লগইন / একাউন্ট
                </button>
              )}
            </div>

            <div className="text-xs text-[#9BB2A7] font-mono-num pt-0.5 flex flex-wrap items-center gap-2">
              <span>জয়ী ম্যাচ: {wallet.wins}</span>
              <span aria-hidden="true">·</span>
              <span>সম্পন্ন মিশন: {wallet.missionsCompleted}</span>
              <span aria-hidden="true">·</span>
              <span>বর্তমান কয়েন: {wallet.coins}</span>
            </div>
          </div>
        </section>

        {/* User's Joined & Scheduled Matches Section */}
        {myRooms.length > 0 && (
          <section
            data-testid="my-scheduled-rooms"
            className="rounded-2xl border border-[#2E5B49] bg-[#13261F] p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h2 className="text-base font-bold text-[#F4EFE6] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#D4AF37]" />
                <span>আপনার জয়েনকৃত ও নির্ধারিত ম্যাচসমূহ ({myRooms.length})</span>
              </h2>
              <span className="text-[11px] text-[#34D399]">
                অ্যাপ থেকে বের হলেও আপনার আসন সংরক্ষিত — দ্বিতীয়বার এন্ট্রি ফি লাগবে না
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myRooms.map((rm) => {
                const snap = getRoomScheduleSnapshot({
                  status: rm.status,
                  joinedCount: rm.participantUids.length,
                  playerCount: rm.playerCount,
                  scheduledStartAtMs: rm.scheduledStartAtMs,
                  nowMs,
                });

                return (
                  <div
                    key={rm.id}
                    className="rounded-xl border border-[#244236] bg-[#0C1814] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-bold text-[#F4EFE6] truncate">
                        {rm.missionTitle}
                      </div>
                      <div className="text-xs text-[#9BB2A7] font-mono-num">
                        প্লেয়ার: {rm.participantUids.length}/{rm.playerCount} ·{' '}
                        {rm.participantNames.join(', ')}
                      </div>
                      {snap.phase === 'waiting_players' && (
                        <div className="text-xs text-[#34D399]">
                          অপেক্ষমান — {rm.playerCount - rm.participantUids.length} জন প্লেয়ার বাকি
                        </div>
                      )}
                      {snap.phase === 'awaiting_admin_schedule' && (
                        <div className="text-xs text-[#FBBF24]">
                          সব প্লেয়ার জয়েন করেছে — এডমিন সময় নির্ধারণ করছেন...
                        </div>
                      )}
                      {snap.phase === 'countdown_room_hidden' && (
                        <div className="text-xs text-[#D6E2DC] font-mono-num">
                          শুরু:{' '}
                          {new Date(rm.scheduledStartAtMs).toLocaleTimeString('bn-BD', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          · রুম আইডি খুলবে {formatCountdownBn(snap.msUntilReveal)} পর
                        </div>
                      )}
                      {snap.phase === 'five_min_room_revealed' && (
                        <div className="text-xs text-[#34D399] font-mono-num font-bold">
                          রুম আইডি: {rm.roomCode} · শুরু হতে বাকি{' '}
                          {formatCountdownBn(snap.msUntilStart)}
                        </div>
                      )}
                      {(snap.phase === 'ready_to_start' || snap.phase === 'playing') && (
                        <div className="text-xs text-[#D4AF37] font-bold font-mono-num">
                          খেলা শুরু হয়েছে · রুম আইডি: {rm.roomCode}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenExistingRoom(rm)}
                      className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] text-[#0C1814] text-xs font-bold hover:bg-[#E2C258] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      ম্যাচ রুমে যান
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Active Missions Catalog */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#F4EFE6]">সক্রিয় লুডু মিশনসমূহ</h2>
              <p className="text-xs text-[#9BB2A7]">
                প্রতিটি মিশনে কতজন জয়েন করেছে তা দেখতে পারবেন — পূর্ণ হলে এডমিন সময় ও ৫ মিনিট আগে রুম আইডি দেবেন
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#13261F] border border-[#244236] self-start">
              {(
                [
                  { id: 'all', label: 'সব মিশন' },
                  { id: '2p', label: '২ প্লেয়ার' },
                  { id: '4p', label: '৪ প্লেয়ার' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-[#D4AF37] text-[#0C1814] font-bold'
                      : 'text-[#B7C7BE] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {missions.length === 0 ? (
            <div
              data-testid="empty-missions-state"
              className="rounded-2xl border border-[#244236] bg-[#13261F] p-8 text-center space-y-1.5"
            >
              <p className="text-base font-bold text-[#F4EFE6]">এখনো কোনো সক্রিয় মিশন নেই</p>
              <p className="text-xs text-[#9BB2A7]">
                এডমিন নতুন মিশন যোগ করলে শুধু সেটিই এখানে দেখতে পাবেন।
              </p>
            </div>
          ) : filteredMissions.length === 0 ? (
            <div className="rounded-2xl border border-[#244236] bg-[#13261F] p-8 text-center text-sm text-[#9BB2A7]">
              এই ফিল্টারে কোনো সক্রিয় মিশন পাওয়া যায়নি।
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMissions.map((mission) => {
                const alreadyJoinedRoom = myRooms.find(
                  (r) => r.missionId === mission.id && r.status !== 'finished',
                );
                const activeWaitingRoom =
                  alreadyJoinedRoom || getWaitingRoomForMission(mission.id);
                const joinedCount = activeWaitingRoom
                  ? activeWaitingRoom.participantUids.length
                  : 0;
                const fillPct = Math.min(
                  100,
                  Math.round((joinedCount / mission.playerCount) * 100),
                );
                const remainingCount = Math.max(0, mission.playerCount - joinedCount);
                const entryCoins = Math.max(1, Math.trunc(mission.entryFee));

                return (
                  <article
                    key={mission.id}
                    data-testid={`mission-card-${mission.id}`}
                    className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 flex flex-col justify-between gap-4 hover:border-[#3A6855] transition-colors"
                  >
                    <div className="space-y-2.5">
                      <h3 className="text-base font-bold text-[#F4EFE6]">{mission.title}</h3>
                      <p className="text-xs text-[#B7C7BE] leading-relaxed">{mission.description}</p>
                      <div className="text-xs text-[#9BB2A7] font-mono-num flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[#F4EFE6] font-semibold">
                          এন্ট্রি: {entryCoins} কয়েন
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#D4AF37] font-bold inline-flex items-center gap-1">
                          <Trophy className="w-3 h-3" aria-hidden="true" />
                          +{mission.rewardCoins} কয়েন
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{mission.playerCount} জন</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#9BB2A7]">
                          <Lock className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                          রুম আইডি ৫ মি. আগে
                        </span>
                      </div>

                      {/* Live Joined Players Indicator */}
                      <div className="rounded-xl bg-[#0C1814] border border-[#213B31] p-3 space-y-2 mt-2">
                        <div className="flex items-center justify-between text-xs font-mono-num">
                          <span className="text-[#D6E2DC] flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                            <span>
                              জয়েন করেছে: {joinedCount}/{mission.playerCount} জন
                            </span>
                          </span>
                          <span
                            className={
                              joinedCount > 0 ? 'text-[#34D399] font-semibold' : 'text-[#9BB2A7]'
                            }
                          >
                            {joinedCount > 0 ? `${remainingCount} জন বাকি` : 'নতুন ম্যাচ'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#13261F] overflow-hidden">
                          <div
                            style={{ width: `${fillPct}%` }}
                            className="h-full bg-[#34D399] transition-all duration-300"
                          />
                        </div>
                        {activeWaitingRoom && activeWaitingRoom.participantNames.length > 0 && (
                          <div className="text-[11px] text-[#9BB2A7] truncate">
                            অপেক্ষমান: {activeWaitingRoom.participantNames.join(', ')}
                          </div>
                        )}
                      </div>
                      {alreadyJoinedRoom && (
                        <div className="rounded-xl bg-[#102E23] border border-[#34D399]/50 px-3 py-2 text-[11px] font-semibold text-[#A7F3D0]">
                          ✓ আপনার এন্ট্রি সম্পন্ন হয়েছে — পুনরায় এন্ট্রি ছাড়াই প্রবেশ করুন
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        alreadyJoinedRoom
                          ? onOpenExistingRoom(alreadyJoinedRoom)
                          : onSelectMission(mission)
                      }
                      className={`w-full min-h-[44px] rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                        alreadyJoinedRoom
                          ? 'bg-[#34D399] text-[#0C1814] hover:bg-[#4ADE80]'
                          : 'bg-[#D4AF37] text-[#0C1814] hover:bg-[#E2C258]'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {alreadyJoinedRoom
                        ? 'ম্যাচে পুনরায় প্রবেশ করুন'
                        : activeWaitingRoom
                        ? `ম্যাচে যোগ দিন (${joinedCount}/${mission.playerCount})`
                        : `এন্ট্রি দিয়ে খেলুন (${entryCoins} কয়েন)`}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Room ID Entry Bar */}
        <section className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#F4EFE6]">সরাসরি রুম আইডি দিয়ে যোগ দিন</h2>
            <p className="text-xs text-[#9BB2A7]">
              অন্য প্লেয়ারের রুম আইডি জানা থাকলে এখানে লিখে অপেক্ষমান রুমে যুক্ত হোন।
            </p>
          </div>
          <form onSubmit={handleQuickRoomJoin} className="flex flex-col sm:flex-row gap-2.5 w-full md:w-auto">
            <div className="flex-1 sm:w-64">
              <label htmlFor="lobby-room-id" className="sr-only">
                রুম আইডি দিন
              </label>
              <input
                id="lobby-room-id"
                type="text"
                value={quickRoomInput}
                onChange={(e) => setQuickRoomInput(normalizeRoomCode(e.target.value))}
                placeholder="রুম আইডি: QUICK-101"
                maxLength={20}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num uppercase text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#1F4234] border border-[#326752] text-[#F4EFE6] text-sm font-semibold hover:bg-[#285543] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <DoorOpen className="w-4 h-4 text-[#D4AF37]" />
              রুমে যোগ দিন
            </button>
          </form>
        </section>
        {quickRoomError && (
          <p className="text-xs text-[#FCA5A5] -mt-5 px-1">{quickRoomError}</p>
        )}

        {/* Bottom Finance Section: Deposit, Withdraw, and Balance Transfer */}
        <section
          data-testid="bottom-wallet-actions"
          className="rounded-3xl border border-[#2E5B49] bg-[#13261F] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#213B31] pb-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#F4EFE6]">
                ডিপোজিট, উত্তোলন ও ব্যালেন্স ট্রান্সফার
              </h2>
              <p className="text-xs text-[#9BB2A7] font-mono-num">
                ডলার ব্যালেন্স: {formatUsdDisplay(wallet.usdCents)} · গেম কয়েন: {wallet.coins} ·
                BEP20 · TRC-20 · ERC20
              </p>
            </div>
            <button
              type="button"
              data-testid="bottom-history-btn"
              onClick={() => onOpenWalletModal('history')}
              className="min-h-[40px] px-4 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-xs font-semibold text-[#D6E2DC] hover:border-[#D4AF37] hover:text-white flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#D4AF37]" />
              লেনদেনের ইতিহাস
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Deposit */}
            <div className="rounded-2xl border border-[#244236] bg-[#0C1814] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#F4EFE6]">ডিপোজিট</h3>
                  <ArrowDownToLine className="w-5 h-5 text-[#34D399]" aria-hidden="true" />
                </div>
                <p className="text-xs text-[#9BB2A7] leading-relaxed">
                  BEP20, TRC-20 অথবা ERC20 নেটওয়ার্কে USDT পাঠিয়ে আপনার ডলার ব্যালেন্সে জমা করুন।
                </p>
              </div>
              <button
                type="button"
                data-testid="bottom-deposit-btn"
                onClick={() => onOpenWalletModal('deposit')}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#10B981] text-[#052E1F] font-extrabold text-sm hover:bg-[#34D399] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <ArrowDownToLine className="w-4 h-4" />
                ডিপোজিট করুন
              </button>
            </div>

            {/* 2. Withdraw */}
            <div className="rounded-2xl border border-[#244236] bg-[#0C1814] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#F4EFE6]">উত্তোলন</h3>
                  <ArrowUpFromLine className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                </div>
                <p className="text-xs text-[#9BB2A7] leading-relaxed">
                  জমা থাকা ডলার ব্যালেন্স সরাসরি আপনার BEP20, TRC-20 বা ERC20 ওয়ালেটে উত্তোলন করুন।
                </p>
              </div>
              <button
                type="button"
                data-testid="bottom-withdraw-btn"
                onClick={() => onOpenWalletModal('withdraw')}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <ArrowUpFromLine className="w-4 h-4" />
                উত্তোলন করুন
              </button>
            </div>

            {/* 3. Balance Transfer (Dollar to Coin) */}
            <div className="rounded-2xl border border-[#244236] bg-[#0C1814] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#F4EFE6]">ব্যালেন্স ট্রান্সফার</h3>
                  <ArrowRightLeft className="w-5 h-5 text-[#60A5FA]" aria-hidden="true" />
                </div>
                <p className="text-xs text-[#9BB2A7] leading-relaxed">
                  ডলার ব্যালেন্স থেকে সরাসরি গেম কয়েনে ট্রান্সফার করুন ($1 = {walletConfig.coinsPerUsd}{' '}
                  কয়েন)।
                </p>
              </div>
              <button
                type="button"
                data-testid="bottom-transfer-btn"
                onClick={() => onOpenWalletModal('convert')}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#1A352A] border border-[#34D399]/50 text-[#F4EFE6] font-bold text-sm hover:bg-[#234537] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <ArrowRightLeft className="w-4 h-4 text-[#34D399]" />
                ব্যালেন্স ট্রান্সফার
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Utility Row: Auto Referral Link & App Download */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 pb-2">
          {/* Auto Referral Link & Commission */}
          <div
            data-testid="auto-referral-strip"
            className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#F4EFE6] flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>অটো রেফারেল লিংক ও কমিশন</span>
                </h2>
                <span className="text-xs font-mono-num font-bold text-[#34D399]">
                  +{referralSignupBonusCoins} কয়েন · {referralCommissionPercent}% কমিশন
                </span>
              </div>
              <p className="text-xs text-[#9BB2A7] font-mono-num">
                {(activeIdAccount?.serialId || wallet.serialId) && (
                  <>
                    ইউজার আইডি: {formatSerialIdBadge(activeIdAccount?.serialId ?? wallet.serialId ?? 1001)} ·{' '}
                  </>
                )}
                কোড: {ownReferralCode} · রেফার: {totalReferralCount} জন · আয়: +{totalReferralEarnings}{' '}
                কয়েন
              </p>
              <div
                data-testid="auto-referral-link-text"
                className="text-xs font-mono-num text-[#D6E2DC] bg-[#0C1814] border border-[#244236] rounded-xl px-3 py-2 truncate"
              >
                {autoReferralLink}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="strip-copy-ref-btn"
                onClick={() => void handleCopyAutoReferralLink()}
                className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] text-[#0C1814] text-xs font-bold hover:bg-[#E2C258] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedRefLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedRefLink ? 'কপি হয়েছে' : 'লিংক কপি'}
              </button>
              <button
                type="button"
                onClick={() => void handleShareAutoReferralLink()}
                className="min-h-[40px] px-4 rounded-xl bg-[#1A352A] border border-[#34D399]/50 text-[#F4EFE6] text-xs font-semibold hover:bg-[#234537] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#34D399]" />
                শেয়ার
              </button>
              <button
                type="button"
                data-testid="strip-open-ref-modal-btn"
                onClick={onOpenReferralModal}
                className="min-h-[40px] px-4 rounded-xl border border-[#2A4A3E] text-[#D6E2DC] text-xs font-semibold hover:bg-[#1A352A] whitespace-nowrap cursor-pointer"
              >
                কোড ও হিসাব
              </button>
            </div>
          </div>

          {/* App Download & Mobile Install */}
          <div
            data-testid="app-download-strip"
            className="rounded-2xl border border-[#244236] bg-[#13261F] p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start gap-3.5">
              <img
                src="/pwa-192x192.png"
                alt="Ludo Mission অ্যাপ আইকন"
                className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/50 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#F4EFE6] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                    <span>Ludo Mission অ্যাপ ডাউনলোড</span>
                  </h2>
                  {isInstalled && (
                    <span className="text-xs font-semibold text-[#34D399]">✓ ইনস্টল সম্পন্ন</span>
                  )}
                </div>
                <p className="text-xs text-[#9BB2A7] leading-relaxed">
                  Android, iPhone ও ডেস্কটপে সরাসরি অ্যাপ ইনস্টল করুন বা অফলাইন লঞ্চার ফাইল ডাউনলোড
                  করে দ্রুত খেলুন।
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="lobby-download-app-btn"
                onClick={onQuickInstall || onOpenInstallModal}
                className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] text-[#0C1814] text-xs font-bold hover:bg-[#E2C258] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {isInstallable ? 'এখনই অ্যাপ ইনস্টল করুন' : 'মোবাইল ও পিসি ইনস্টল'}
              </button>
              <button
                type="button"
                data-testid="lobby-download-file-btn"
                onClick={handleDownloadAppFile}
                className="min-h-[40px] px-4 rounded-xl bg-[#1A352A] border border-[#34D399]/50 text-[#F4EFE6] text-xs font-semibold hover:bg-[#234537] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {downloadedAppFile ? (
                  <Check className="w-4 h-4 text-[#34D399]" />
                ) : (
                  <FileDown className="w-4 h-4 text-[#34D399]" />
                )}
                {downloadedAppFile ? 'ডাউনলোড হয়েছে' : 'অ্যাপ ফাইল ডাউনলোড'}
              </button>
              {onCheckForUpdate && (
                <button
                  type="button"
                  data-testid="lobby-check-update-btn"
                  disabled={isCheckingUpdate}
                  onClick={() =>
                    void (needRefresh && onApplyUpdate ? onApplyUpdate() : onCheckForUpdate())
                  }
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-[#D6E2DC] text-xs font-semibold hover:bg-[#1A352A] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#D4AF37] ${isCheckingUpdate ? 'animate-spin' : ''}`}
                  />
                  {needRefresh ? 'আপডেট নিন' : 'আপডেট চেক'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* User App Local Data & Cache Clear Option */}
        {onClearUserAppData && (
          <section
            data-testid="user-clear-data-bar"
            className="rounded-2xl border border-[#244236] bg-[#13261F] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-[#F4EFE6] flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>ইউজার অ্যাপের ডাটা ও ক্যাশ রিসেট</span>
              </h2>
              <p className="text-xs text-[#9BB2A7]">
                একাউন্ট সেশন, লোকাল ওয়ালেট, জয়েন করা রুম ও অফলাইন ক্যাশ ডাটা এক ক্লিকে পরিষ্কার করুন।
              </p>
            </div>

            {confirmClearUserApp ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="confirm-user-clear-data-btn"
                  disabled={clearingUserApp}
                  onClick={async () => {
                    setClearingUserApp(true);
                    try {
                      await onClearUserAppData();
                      setConfirmClearUserApp(false);
                    } finally {
                      setClearingUserApp(false);
                    }
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#DC2626] text-white text-xs font-bold hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                >
                  {clearingUserApp ? 'ক্লিয়ার হচ্ছে...' : 'হ্যাঁ, সব ডাটা ক্লিয়ার করুন'}
                </button>
                <button
                  type="button"
                  disabled={clearingUserApp}
                  onClick={() => setConfirmClearUserApp(false)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-[#2A4A3E] text-[#D6E2DC] text-xs font-semibold hover:bg-[#1A352A] cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="user-clear-app-data-btn"
                onClick={() => setConfirmClearUserApp(true)}
                className="min-h-[40px] px-4 rounded-xl border border-[#7F1D1D] bg-[#2B1919] text-[#FECACA] text-xs font-semibold hover:bg-[#451A1A] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                সব ডাটা ক্লিয়ার করুন
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
