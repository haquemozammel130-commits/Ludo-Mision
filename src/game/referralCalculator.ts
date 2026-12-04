export const REFERRAL_LIMITS = {
  CODE_MIN: 4,
  CODE_MAX: 20,
  CODE_PATTERN: /^[A-Z0-9-]+$/,
  DEFAULT_SIGNUP_BONUS_COINS: 25,
  DEFAULT_COMMISSION_PERCENT: 10,
  MAX_COMMISSION_COINS_PER_TX: 1000,
} as const;

export function normalizeReferralCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, REFERRAL_LIMITS.CODE_MAX);
}

export function isValidReferralCodeFormat(raw: string): boolean {
  const clean = raw.trim().toUpperCase();
  return (
    clean.length >= REFERRAL_LIMITS.CODE_MIN &&
    clean.length <= REFERRAL_LIMITS.CODE_MAX &&
    REFERRAL_LIMITS.CODE_PATTERN.test(clean)
  );
}

/**
 * Deterministically generates a clean shareable referral code (e.g. REF-9K4M2B)
 * from any user UID so every player automatically receives a permanent referral link.
 */
export function deriveReferralCodeFromUid(uid: string): string {
  const cleanUid = uid.trim() || 'guest';
  let hash = 2166136261;
  for (let i = 0; i < cleanUid.length; i += 1) {
    hash ^= cleanUid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  let value = hash >>> 0;
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[value % alphabet.length];
    value = Math.floor(value / alphabet.length) || ((hash >>> (i + 3)) + i * 7);
  }
  return `REF-${suffix}`;
}

export function buildAutoReferralLink(origin: string, code: string): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  const cleanCode = normalizeReferralCode(code);
  return `${safeOrigin}/?ref=${encodeURIComponent(cleanCode)}`;
}

export function extractReferralCodeFromSearch(search: string, hash = ''): string | null {
  try {
    const params = new URLSearchParams(search);
    let raw = params.get('ref') || params.get('referral') || params.get('r');
    if (!raw && hash) {
      const hashClean = hash.replace(/^#/, '');
      if (hashClean.includes('ref=') || hashClean.includes('referral=') || hashClean.includes('r=')) {
        const hashParams = new URLSearchParams(
          hashClean.startsWith('?') ? hashClean : `?${hashClean}`,
        );
        raw = hashParams.get('ref') || hashParams.get('referral') || hashParams.get('r');
      }
    }
    if (!raw) return null;
    const normalized = normalizeReferralCode(raw);
    return isValidReferralCodeFormat(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function calculateMissionEntryCommission(
  entryFeeCoins: number,
  commissionPercent: number,
): number {
  if (!Number.isFinite(entryFeeCoins) || entryFeeCoins <= 0) return 0;
  if (!Number.isFinite(commissionPercent) || commissionPercent <= 0) return 0;
  const pct = Math.min(50, Math.max(1, Math.trunc(commissionPercent)));
  const raw = Math.floor((entryFeeCoins * pct) / 100);
  const clamped = Math.max(1, raw);
  return Math.min(REFERRAL_LIMITS.MAX_COMMISSION_COINS_PER_TX, clamped);
}

export function validateReferralClaim(params: {
  claimantUid: string;
  claimantOwnCode: string;
  targetCodeRaw: string;
  targetOwnerUid?: string;
  alreadyReferredByUid?: string;
}): string | null {
  const { claimantUid, claimantOwnCode, targetCodeRaw, targetOwnerUid, alreadyReferredByUid } =
    params;

  if (alreadyReferredByUid) {
    return 'আপনি ইতিমধ্যে একটি রেফারেল কোড ব্যবহার করেছেন।';
  }

  const normalized = normalizeReferralCode(targetCodeRaw);
  if (!isValidReferralCodeFormat(normalized)) {
    return 'সঠিক রেফারেল কোড দিন (যেমন: REF-ABC123)।';
  }

  if (normalizeReferralCode(claimantOwnCode) === normalized) {
    return 'আপনি নিজের রেফারেল কোড নিজে ব্যবহার করতে পারবেন না।';
  }

  if (targetOwnerUid && targetOwnerUid === claimantUid) {
    return 'নিজের অ্যাকাউন্টে নিজের রেফারেল কমিশন নেওয়া যাবে না।';
  }

  return null;
}
