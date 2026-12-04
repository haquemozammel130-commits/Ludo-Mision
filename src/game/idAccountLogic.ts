import type { LocalIdAccount, ReferralCodeRecord } from '../types/ludo';
import { extractReferralCodeFromSearch, normalizeReferralCode } from './referralCalculator';

export const INITIAL_SERIAL_ID = 1001;
const LETTER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function normalizePhoneInput(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly.startsWith('8801') && digitsOnly.length === 13) {
    return digitsOnly.slice(2);
  }
  return digitsOnly;
}

export function isValidPhoneInput(raw: string): boolean {
  const clean = normalizePhoneInput(raw);
  if (clean.startsWith('01')) {
    return /^01[3-9]\d{8}$/.test(clean);
  }
  return clean.length >= 8 && clean.length <= 15;
}

export function parseSerialIdInput(raw: string): number | null {
  const trimmed = raw.trim().replace(/^#/, '');
  if (!/^\d{4,9}$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < INITIAL_SERIAL_ID) return null;
  return parsed;
}

export function formatSerialIdBadge(serialId: number): string {
  return `#${Math.max(INITIAL_SERIAL_ID, Math.trunc(serialId))}`;
}

export function getNextSerialId(accounts: Pick<LocalIdAccount, 'serialId'>[]): number {
  let maxSerial = INITIAL_SERIAL_ID - 1;
  for (const acc of accounts) {
    if (Number.isFinite(acc.serialId) && acc.serialId > maxSerial) {
      maxSerial = Math.trunc(acc.serialId);
    }
  }
  return maxSerial + 1;
}

export function generateRandomLetterCode(existingCodes?: Set<string>): string {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      const idx = Math.floor(Math.random() * LETTER_ALPHABET.length);
      code += LETTER_ALPHABET[idx];
    }
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  return `LM${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export interface RegistrationValidationInput {
  fullName: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export function validateIdRegistrationInput(input: RegistrationValidationInput): string | null {
  const cleanName = input.fullName.trim();
  if (cleanName.length < 2 || cleanName.length > 50) {
    return 'আপনার পূর্ণ নাম কমপক্ষে ২ অক্ষরের হতে হবে।';
  }
  if (!isValidPhoneInput(input.phone)) {
    return 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।';
  }
  if (input.password.length < 4 || input.password.length > 64) {
    return 'পাসওয়ার্ড বা পিন কমপক্ষে ৪ অক্ষরের হতে হবে।';
  }
  if (input.password !== input.confirmPassword) {
    return 'পাসওয়ার্ড ও নিশ্চিতকরণ পাসওয়ার্ড মেলেনি।';
  }
  return null;
}

export interface ResolvedReferrerInfo {
  ownerUid: string;
  ownerName: string;
  serialId?: number;
  resolvedCode: string;
}

export function resolveReferrerLookup(
  queryRaw: string,
  accounts: LocalIdAccount[],
  referralCodeMap: Record<string, ReferralCodeRecord>,
): ResolvedReferrerInfo | null {
  const trimmed = queryRaw.trim();
  if (!trimmed) return null;

  // 1) Try Serial User ID match (#1001 or 1001)
  const serialId = parseSerialIdInput(trimmed);
  if (serialId !== null) {
    const matchedBySerial = accounts.find((acc) => acc.serialId === serialId);
    if (matchedBySerial) {
      return {
        ownerUid: matchedBySerial.uid,
        ownerName: matchedBySerial.displayName,
        serialId: matchedBySerial.serialId,
        resolvedCode: matchedBySerial.referralCode,
      };
    }
  }

  // 2) Try exact Letter / REF-XXXX code match
  const normalizedCode = normalizeReferralCode(trimmed);
  if (normalizedCode.length >= 4) {
    const matchedByCode = accounts.find(
      (acc) => normalizeReferralCode(acc.referralCode) === normalizedCode,
    );
    if (matchedByCode) {
      return {
        ownerUid: matchedByCode.uid,
        ownerName: matchedByCode.displayName,
        serialId: matchedByCode.serialId,
        resolvedCode: matchedByCode.referralCode,
      };
    }

    const mapped = referralCodeMap[normalizedCode];
    if (mapped) {
      return {
        ownerUid: mapped.ownerUid,
        ownerName: mapped.ownerName,
        resolvedCode: mapped.code,
      };
    }
  }

  return null;
}

export function findAccountByLoginIdentifier(
  identifierRaw: string,
  accounts: LocalIdAccount[],
): LocalIdAccount | null {
  const trimmed = identifierRaw.trim();
  if (!trimmed) return null;

  const serialId = parseSerialIdInput(trimmed);
  if (serialId !== null) {
    const bySerial = accounts.find((acc) => acc.serialId === serialId);
    if (bySerial) return bySerial;
  }

  const normalizedPhone = normalizePhoneInput(trimmed);
  if (normalizedPhone.length >= 8) {
    const byPhone = accounts.find((acc) => acc.phoneNormalized === normalizedPhone);
    if (byPhone) return byPhone;
  }

  return null;
}

export interface InitialAuthEntryState {
  open: boolean;
  tab: 'login' | 'register';
  capturedReferralCode: string | null;
}

export function resolveInitialAuthEntry(params: {
  search: string;
  hash: string;
  hasActiveIdSession: boolean;
}): InitialAuthEntryState {
  const query = new URLSearchParams(params.search || '');
  const isAdminEntry = params.hash === '#admin' || query.get('admin') === '1';
  const isInstallEntry = query.get('install') === '1';
  const forceLogin = query.get('login') === '1';
  const forceRegister = query.get('register') === '1';
  const capturedReferralCode = extractReferralCodeFromSearch(params.search || '', params.hash || '');

  const tab: 'login' | 'register' =
    forceRegister || Boolean(capturedReferralCode) ? 'register' : 'login';

  if (isAdminEntry || isInstallEntry) {
    return { open: false, tab, capturedReferralCode };
  }
  if (forceLogin || forceRegister || Boolean(capturedReferralCode)) {
    return { open: true, tab, capturedReferralCode };
  }
  if (params.hasActiveIdSession) {
    return { open: false, tab, capturedReferralCode };
  }
  return { open: true, tab, capturedReferralCode };
}

