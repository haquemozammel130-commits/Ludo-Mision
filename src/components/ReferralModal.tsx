import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Gift,
  Link2,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  REFERRAL_LIMITS,
  buildAutoReferralLink,
  deriveReferralCodeFromUid,
  normalizeReferralCode,
} from '../game/referralCalculator';
import type {
  PlayerWallet,
  ReferralCommissionRecord,
  ReferralRecord,
  WalletConfig,
} from '../types/ludo';

interface ReferralModalProps {
  open: boolean;
  wallet: PlayerWallet;
  walletConfig: WalletConfig;
  referrals: ReferralRecord[];
  commissions: ReferralCommissionRecord[];
  onClaimCode: (code: string) => Promise<{ referrerName: string; bonusCoins: number }>;
  onClose: () => void;
}

export const ReferralModal: React.FC<ReferralModalProps> = ({
  open,
  wallet,
  walletConfig,
  referrals,
  commissions,
  onClaimCode,
  onClose,
}) => {
  const [claimInput, setClaimInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setSuccessMsg(null);
      setClaimInput('');
    }
  }, [open]);

  const ownCode = useMemo(
    () => normalizeReferralCode(wallet.referralCode || deriveReferralCodeFromUid(wallet.uid)),
    [wallet.referralCode, wallet.uid],
  );

  const autoLink = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ludomission.app';
    return buildAutoReferralLink(origin, ownCode);
  }, [ownCode]);

  if (!open) return null;

  const signupBonusCoins =
    walletConfig.referralSignupBonusCoins ?? REFERRAL_LIMITS.DEFAULT_SIGNUP_BONUS_COINS;
  const commissionPercent =
    walletConfig.referralCommissionPercent ?? REFERRAL_LIMITS.DEFAULT_COMMISSION_PERCENT;

  const totalReferrals = Math.max(referrals.length, wallet.referralCount ?? 0);
  const totalCommissionEarned = Math.max(
    commissions
      .filter((c) => c.status === 'credited')
      .reduce((sum, c) => sum + c.commissionCoins, 0),
    wallet.referralEarningsCoins ?? 0,
  );

  const handleCopy = async (value: string, type: 'link' | 'code') => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setErrorMsg('ক্লিপবোর্ডে কপি করা যায়নি।');
    }
  };

  const handleShareLink = async () => {
    const shareText = `লুডু মিশন গেমে জয়েন করুন আমার রেফারেল লিংকে এবং সাথে সাথে +${signupBonusCoins} কয়েন বোনাস পান!`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Ludo Mission — রেফারেল আমন্ত্রণ',
          text: shareText,
          url: autoLink,
        });
        return;
      } catch {
        // User cancelled or share unsupported, fall back to copy
      }
    }
    await handleCopy(autoLink, 'link');
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await onClaimCode(claimInput);
      setSuccessMsg(
        `${res.referrerName}-এর রেফারেল কোড সফলভাবে যুক্ত হয়েছে! +${res.bonusCoins} কয়েন বোনাস পেয়েছেন।`,
      );
      setClaimInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'রেফারেল কোড ব্যবহার করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="referral-modal-title"
      data-testid="referral-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#244236] bg-[#13261F] p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#272013] border border-[#D4AF37]/60 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div>
              <h2 id="referral-modal-title" className="text-lg font-bold text-[#F4EFE6]">
                অটো রেফারেল লিংক ও কমিশন
              </h2>
              <p className="text-xs text-[#9BB2A7]">
                বন্ধুদের শেয়ার করুন — সাইন-আপে +{signupBonusCoins} কয়েন ও প্রতিটি পেইড এন্ট্রিতে {commissionPercent}% কমিশন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 rounded-xl text-[#9BB2A7] hover:bg-[#1A352A] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto Referral Link Panel */}
        <div className="rounded-2xl border border-[#2E5B49] bg-[#0C1814] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#D6E2DC] flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#D4AF37]" />
              আপনার অটো রেফারেল লিংক
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(ownCode, 'code')}
              data-testid="my-referral-code"
              className="text-xs font-mono-num font-bold text-[#D4AF37] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>কোড: {ownCode}</span>
              {copiedType === 'code' ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          </div>

          <div className="rounded-xl bg-[#13261F] border border-[#244236] px-3 py-2.5 text-xs font-mono-num text-[#F4EFE6] break-all select-all">
            {autoLink}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="copy-referral-link-btn"
              onClick={() => void handleCopy(autoLink, 'link')}
              className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-xs hover:bg-[#E2C258] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedType === 'link' ? (
                <>
                  <Check className="w-4 h-4" />
                  লিংক কপি হয়েছে
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  রেফারেল লিংক কপি
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleShareLink()}
              className="min-h-[42px] px-4 rounded-xl bg-[#1A352A] border border-[#34D399]/50 text-[#F4EFE6] font-semibold text-xs hover:bg-[#234537] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#34D399]" />
              বন্ধুদের শেয়ার করুন
            </button>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-[#244236] bg-[#0C1814] p-3">
            <div className="text-[11px] text-[#9BB2A7] flex items-center gap-1">
              <Users className="w-3 h-3 text-[#D4AF37]" />
              মোট রেফার
            </div>
            <div
              data-testid="referral-stat-count"
              className="text-lg font-bold font-mono-num text-[#F4EFE6] mt-0.5"
            >
              {totalReferrals} জন
            </div>
          </div>
          <div className="rounded-xl border border-[#244236] bg-[#0C1814] p-3">
            <div className="text-[11px] text-[#9BB2A7] flex items-center gap-1">
              <Coins className="w-3 h-3 text-[#34D399]" />
              কমিশন আয়
            </div>
            <div
              data-testid="referral-stat-earnings"
              className="text-lg font-bold font-mono-num text-[#34D399] mt-0.5"
            >
              +{totalCommissionEarned}
            </div>
          </div>
          <div className="rounded-xl border border-[#244236] bg-[#0C1814] p-3">
            <div className="text-[11px] text-[#9BB2A7] flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#D4AF37]" />
              কমিশন হার
            </div>
            <div className="text-lg font-bold font-mono-num text-[#D4AF37] mt-0.5">
              {commissionPercent}%
            </div>
          </div>
        </div>

        {/* Claim Friend's Code */}
        <div className="rounded-2xl border border-[#244236] bg-[#0C1814] p-4 space-y-2.5">
          <div className="text-xs font-bold text-[#F4EFE6]">
            বন্ধুর রেফারেল কোড ব্যবহার করুন
          </div>
          {wallet.referredByCode ? (
            <div
              data-testid="already-referred-badge"
              className="rounded-xl bg-[#102E23] border border-[#34D399]/50 px-3 py-2.5 text-xs text-[#A7F3D0] font-semibold"
            >
              ✓ আপনি ইতিমধ্যে কোড <span className="font-mono-num">{wallet.referredByCode}</span> ব্যবহার করে যুক্ত হয়েছেন।
            </div>
          ) : (
            <form onSubmit={handleClaimSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                data-testid="claim-referral-input"
                value={claimInput}
                onChange={(e) => setClaimInput(normalizeReferralCode(e.target.value))}
                placeholder="কোড লিখুন (যেমন: REF-ABC123)"
                maxLength={20}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#13261F] border border-[#2A4A3E] text-sm font-mono-num uppercase text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                data-testid="claim-referral-btn"
                disabled={submitting || claimInput.trim().length < 4}
                className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#0C1814] text-xs font-bold hover:bg-[#E2C258] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {submitting ? 'যাচাই হচ্ছে...' : `বোনাস নিন (+${signupBonusCoins})`}
              </button>
            </form>
          )}
          {errorMsg && (
            <p
              data-testid="referral-claim-error"
              className="text-xs text-[#FCA5A5] bg-[#451A1A] border border-[#991B1B] rounded-xl px-3 py-2"
            >
              {errorMsg}
            </p>
          )}
          {successMsg && (
            <p
              data-testid="referral-claim-success"
              className="text-xs text-[#A7F3D0] bg-[#143326] border border-[#2D5A47] rounded-xl px-3 py-2"
            >
              {successMsg}
            </p>
          )}
        </div>

        {/* Commission & Invited Friends History */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-[#D6E2DC]">
            রেফারেল কমিশন ইতিহাস ({commissions.length})
          </h3>
          {commissions.length === 0 && referrals.length === 0 ? (
            <div className="rounded-xl border border-[#244236] bg-[#0C1814] p-4 text-center text-xs text-[#9BB2A7]">
              এখনো কোনো রেফারেল কমিশন যুক্ত হয়নি। উপরের অটো লিংক শেয়ার করে আয় শুরু করুন।
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {commissions.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[#244236] bg-[#0C1814] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#F4EFE6] truncate">
                      {c.referredName}{' '}
                      <span className="text-[#9BB2A7] font-normal">
                        ({c.sourceType === 'signup' ? 'সাইন-আপ বোনাস' : 'মিশন এন্ট্রি কমিশন'})
                      </span>
                    </div>
                    <div className="text-[11px] text-[#9BB2A7] font-mono-num">
                      {c.sourceType === 'mission_entry'
                        ? `এন্ট্রি ফি: ${c.baseCoins} কয়েন`
                        : 'নতুন যোগদান'}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono-num">
                    <div className="font-bold text-[#34D399]">+{c.commissionCoins} কয়েন</div>
                    <div className="text-[10px] text-[#9BB2A7]">
                      {c.status === 'credited' ? 'ওয়ালেটে যুক্ত' : 'প্রক্রিয়াধীন'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
