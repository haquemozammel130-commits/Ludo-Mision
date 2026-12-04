import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Hash,
  Lock,
  LogIn,
  RefreshCw,
  Smartphone,
  Sparkles,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { formatSerialIdBadge } from '../game/idAccountLogic';
import {
  generateUniqueLetterReferralCode,
  getNextPreviewSerialId,
  loginWithIdOrPhone,
  previewReferrerMatch,
  registerIdAccount,
} from '../services/idAccountService';
import {
  capturePendingReferralFromUrl,
  getPendingReferralCode,
  resolveReferralCodeRecord,
} from '../services/referralService';
import type { LocalIdAccount, PlayerWallet, WalletConfig } from '../types/ludo';

export type AuthIdTab = 'register' | 'login';

interface AuthIdModalProps {
  open: boolean;
  initialTab?: AuthIdTab;
  walletConfig: WalletConfig;
  onSuccess: (result: {
    account: LocalIdAccount;
    wallet: PlayerWallet;
    isNewRegistration: boolean;
    referralBonusCoins?: number;
    referrerName?: string;
  }) => void;
  onSignInGoogle: () => Promise<void>;
  onOpenInstallModal: () => void;
  onClose: () => void;
}

export const AuthIdModal: React.FC<AuthIdModalProps> = ({
  open,
  initialTab = 'register',
  walletConfig,
  onSuccess,
  onSignInGoogle,
  onOpenInstallModal,
  onClose,
}) => {
  const [tab, setTab] = useState<AuthIdTab>(initialTab);
  const [nextSerialId, setNextSerialId] = useState<number>(() => getNextPreviewSerialId());

  // Register state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [referralInput, setReferralInput] = useState('');
  const [autoAttachedRef, setAutoAttachedRef] = useState(false);
  const [ownLetterCode, setOwnLetterCode] = useState<string>(() =>
    generateUniqueLetterReferralCode(),
  );

  // Login state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setNextSerialId(getNextPreviewSerialId());
    setOwnLetterCode(generateUniqueLetterReferralCode());
    setErrorMsg(null);
    setSubmitting(false);

    const pendingRef = capturePendingReferralFromUrl() || getPendingReferralCode();
    if (pendingRef) {
      setReferralInput(pendingRef);
      setAutoAttachedRef(true);
    } else {
      setReferralInput('');
      setAutoAttachedRef(false);
    }
  }, [open, initialTab]);

  const localReferrerPreview = useMemo(() => {
    if (!referralInput.trim()) return null;
    return previewReferrerMatch(referralInput);
  }, [referralInput]);

  const [remoteReferrerPreview, setRemoteReferrerPreview] = useState<{
    ownerUid: string;
    ownerName: string;
    resolvedCode: string;
    serialId?: number;
  } | null>(null);

  useEffect(() => {
    if (!open || !referralInput.trim() || localReferrerPreview) {
      setRemoteReferrerPreview(null);
      return;
    }
    let cancelled = false;
    const clean = referralInput.trim().replace(/^#/, '');
    if (clean.length < 4) {
      setRemoteReferrerPreview(null);
      return;
    }
    void resolveReferralCodeRecord(clean).then((rec) => {
      if (cancelled) return;
      if (rec && rec.ownerUid) {
        setRemoteReferrerPreview({
          ownerUid: rec.ownerUid,
          ownerName: rec.ownerName,
          resolvedCode: rec.code,
        });
      } else {
        setRemoteReferrerPreview(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, referralInput, localReferrerPreview]);

  const referrerPreview = localReferrerPreview || remoteReferrerPreview;

  if (!open) return null;

  const handleGenerateNewLetterCode = () => {
    setOwnLetterCode(generateUniqueLetterReferralCode());
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await registerIdAccount(
        {
          fullName,
          phone,
          password,
          confirmPassword,
          referralCodeOrId: referralInput,
          ownReferralCode: ownLetterCode,
        },
        walletConfig,
      );
      setPassword('');
      setConfirmPassword('');
      onSuccess({
        account: res.account,
        wallet: res.wallet,
        isNewRegistration: true,
        referralBonusCoins: res.referralBonusCoins,
        referrerName: res.referrerName,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'একাউন্ট তৈরি করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await loginWithIdOrPhone({
        identifier: loginIdentifier,
        password: loginPassword,
      });
      setLoginPassword('');
      onSuccess({
        account: res.account,
        wallet: res.wallet,
        isNewRegistration: false,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'লগইন সম্পন্ন করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-id-modal-title"
      data-testid="auth-id-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl border border-[#244236] bg-[#0B1713] shadow-2xl">
        {/* Top Brand + Quick Download + Close */}
        <div className="px-5 pt-4 pb-3 border-b border-[#1E362C] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Ludo Mission"
              className="w-9 h-9 rounded-xl object-cover border border-[#34D399]/50 shrink-0"
            />
            <div>
              <h2 id="auth-id-modal-title" className="text-base font-bold text-[#F4EFE6]">
                Ludo Mission
              </h2>
              <p className="text-[11px] text-[#8FA89B]">সিরিয়াল আইডি ও মোবাইল একাউন্ট</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenInstallModal}
              title="অ্যাপ ডাউনলোড"
              aria-label="অ্যাপ ডাউনলোড"
              className="w-9 h-9 rounded-xl bg-[#059669] text-white flex items-center justify-center hover:bg-[#10B981] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="w-9 h-9 rounded-xl border border-[#244236] text-[#9BB2A7] hover:text-white hover:bg-[#142921] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Segmented Toggle: নতুন একাউন্ট | আইডি লগইন */}
          <div className="rounded-2xl bg-[#10201A] border border-[#1E362C] p-1 grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="auth-tab-register"
              onClick={() => {
                setTab('register');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'register'
                  ? 'bg-[#059669] text-white shadow'
                  : 'text-[#9BB2A7] hover:text-[#F4EFE6]'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              নতুন একাউন্ট
            </button>
            <button
              type="button"
              data-testid="auth-tab-login"
              onClick={() => {
                setTab('login');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'login'
                  ? 'bg-[#059669] text-white shadow'
                  : 'text-[#9BB2A7] hover:text-[#F4EFE6]'
              }`}
            >
              <LogIn className="w-4 h-4" />
              আইডি লগইন
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="auth-id-error"
              className="rounded-xl bg-[#3B1219] border border-[#EF4444]/60 px-3.5 py-2 text-xs font-medium text-[#FCA5A5]"
            >
              {errorMsg}
            </div>
          )}

          {tab === 'register' ? (
            <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-2.5">
              {/* Serial User ID Preview */}
              <div className="rounded-2xl bg-[#0F2A20] border border-[#1E4D3B] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-[#A7F3D0]">
                  আপনার সিরিয়াল ইউজার আইডি হবে:
                </span>
                <span
                  data-testid="auth-next-serial-badge"
                  className="px-3 py-0.5 rounded-lg bg-[#081510] border border-[#34D399]/50 font-mono-num text-sm font-bold text-[#34D399]"
                >
                  {formatSerialIdBadge(nextSerialId)}
                </span>
              </div>

              {/* Full Name */}
              <div className="space-y-1">
                <label htmlFor="auth-reg-name" className="block text-xs font-semibold text-[#D6E2DC]">
                  আপনার পূর্ণ নাম
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-reg-name"
                    data-testid="auth-reg-name"
                    type="text"
                    required
                    maxLength={50}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="যেমন: করিম আহমেদ"
                    className="w-full min-h-[40px] pl-10 pr-3.5 rounded-xl bg-[#10201A] border border-[#244236] text-sm text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
              </div>

              {/* Mobile Number */}
              <div className="space-y-1">
                <label htmlFor="auth-reg-phone" className="block text-xs font-semibold text-[#D6E2DC]">
                  মোবাইল নম্বর
                </label>
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-reg-phone"
                    data-testid="auth-reg-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={15}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full min-h-[40px] pl-10 pr-3.5 rounded-xl bg-[#10201A] border border-[#244236] text-sm font-mono-num text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
              </div>

              {/* Login Password */}
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-reg-password"
                  className="block text-xs font-semibold text-[#D6E2DC]"
                >
                  লগইন পাসওয়ার্ড (অবশ্যই দিতে হবে)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-reg-password"
                    data-testid="auth-reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={64}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="কমপক্ষে ৪ অক্ষর বা পিন দিন"
                    className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[#10201A] border border-[#244236] text-sm text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((p) => !p)}
                    aria-label="পাসওয়ার্ড দেখুন বা লুকান"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7E988C] hover:text-[#F4EFE6] cursor-pointer"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm Password */}
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-reg-confirm"
                  className="block text-xs font-semibold text-[#D6E2DC]"
                >
                  পাসওয়ার্ড নিশ্চিত করুন
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-reg-confirm"
                    data-testid="auth-reg-confirm"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={64}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="একই পাসওয়ার্ড পুনরায় লিখুন"
                    className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[#10201A] border border-[#244236] text-sm text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((p) => !p)}
                    aria-label="নিশ্চিত পাসওয়ার্ড দেখুন বা লুকান"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7E988C] hover:text-[#F4EFE6] cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Optional Referral Code or Serial ID */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-reg-referral"
                    className="block text-xs font-semibold text-[#D6E2DC]"
                  >
                    রেফারেল কোড বা আইডি (ঐচ্ছিক)
                  </label>
                  {(autoAttachedRef || referrerPreview) && (
                    <span className="text-[11px] font-semibold text-[#34D399] flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      {autoAttachedRef ? 'অটো-যুক্ত হয়েছে' : 'যাচাইকৃত'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Hash className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-reg-referral"
                    data-testid="auth-reg-referral"
                    type="text"
                    maxLength={20}
                    value={referralInput}
                    onChange={(e) => {
                      setReferralInput(e.target.value.toUpperCase());
                      setAutoAttachedRef(false);
                    }}
                    placeholder="যেমন: 1001 অথবা TUEEBV"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#10201A] border border-[#244236] text-sm font-mono-num uppercase text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
                {referrerPreview && (
                  <p className="text-[11px] font-medium text-[#34D399]">
                    রেফারার:{' '}
                    {referrerPreview.serialId
                      ? `${formatSerialIdBadge(referrerPreview.serialId)} (${referrerPreview.ownerName})`
                      : referrerPreview.ownerName}
                  </p>
                )}
              </div>

              {/* Own Letter Referral Code Generator Card */}
              <div className="rounded-2xl bg-[#10201A] border border-[#244236] p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] text-[#9BB2A7] leading-snug">
                    আপনার নিজস্ব রেফারেল কোড (বন্ধুদের শেয়ারের জন্য)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      data-testid="auth-own-letter-code"
                      className="font-mono-num text-base font-extrabold tracking-wider text-[#F4EFE6]"
                    >
                      {ownLetterCode}
                    </span>
                    <span className="text-[11px] font-medium text-[#34D399]">
                      (লেটার কোড সক্রিয়)
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="auth-rotate-letter-code-btn"
                  onClick={handleGenerateNewLetterCode}
                  className="min-h-[38px] px-3 rounded-xl bg-[#4F46E5] text-white text-xs font-bold hover:bg-[#6366F1] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  নতুন লেটার কোড
                </button>
              </div>

              <button
                type="submit"
                data-testid="auth-register-submit-btn"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-2xl bg-[#10B981] text-[#052E1F] font-extrabold text-sm hover:bg-[#34D399] disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {submitting ? 'তৈরি হচ্ছে...' : 'একাউন্ট তৈরি করুন'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
              <div className="rounded-2xl bg-[#0F2A20] border border-[#1E4D3B] px-4 py-3 text-xs text-[#A7F3D0]">
                আপনার নিবন্ধিত সিরিয়াল ইউজার আইডি (যেমন: <strong>#1001</strong> বা{' '}
                <strong>1001</strong>) অথবা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন।
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-login-identifier"
                  className="block text-xs font-semibold text-[#D6E2DC]"
                >
                  সিরিয়াল আইডি বা মোবাইল নম্বর
                </label>
                <div className="relative">
                  <Hash className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-login-identifier"
                    data-testid="auth-login-identifier"
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="যেমন: 1001 অথবা 01XXXXXXXXX"
                    className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl bg-[#10201A] border border-[#244236] text-sm font-mono-num text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-login-password"
                  className="block text-xs font-semibold text-[#D6E2DC]"
                >
                  লগইন পাসওয়ার্ড / পিন
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7E988C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-login-password"
                    data-testid="auth-login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="আপনার পাসওয়ার্ড বা পিন দিন"
                    className="w-full min-h-[46px] pl-10 pr-10 rounded-xl bg-[#10201A] border border-[#244236] text-sm text-[#F4EFE6] placeholder-[#6B8579] focus:outline-none focus:border-[#34D399]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((p) => !p)}
                    aria-label="পাসওয়ার্ড দেখুন বা লুকান"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7E988C] hover:text-[#F4EFE6] cursor-pointer"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                data-testid="auth-login-submit-btn"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-2xl bg-[#10B981] text-[#052E1F] font-extrabold text-sm hover:bg-[#34D399] disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'যাচাই হচ্ছে...' : 'আইডি লগইন করুন'}
              </button>
            </form>
          )}

          {/* Optional Google Sign-In Divider */}
          <div className="pt-1 space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[#1E362C]" />
              <span className="text-[11px] text-[#7E988C]">অথবা</span>
              <div className="h-px flex-1 bg-[#1E362C]" />
            </div>

            <button
              type="button"
              data-testid="auth-google-signin-btn"
              onClick={() => void onSignInGoogle().then(onClose).catch(() => {})}
              className="w-full min-h-[42px] rounded-xl border border-[#2A4A3E] bg-[#10201A] text-xs font-semibold text-[#D6E2DC] hover:bg-[#1A352A] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-[#D4AF37]" />
              Google অ্যাকাউন্ট দিয়ে সাইন-ইন
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
