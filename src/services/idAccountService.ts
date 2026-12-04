import {
  findAccountByLoginIdentifier,
  generateRandomLetterCode,
  getNextSerialId,
  normalizePhoneInput,
  resolveReferrerLookup,
  validateIdRegistrationInput,
  type ResolvedReferrerInfo,
} from '../game/idAccountLogic';
import { normalizeReferralCode } from '../game/referralCalculator';
import { hashPassword, verifyPassword } from '../utils/passwordCrypto';
import { getGuestWalletByUid, saveGuestWallet } from './missionService';
import {
  claimReferralCode,
  clearPendingReferralCode,
  readLocalReferralCodesMap,
  registerLocalReferralAliases,
} from './referralService';
import type { LocalIdAccount, PlayerWallet, WalletConfig } from '../types/ludo';

const ID_ACCOUNTS_STORAGE_KEY = 'ludo_mission_id_accounts_v1';
const ACTIVE_ID_UID_KEY = 'ludo_mission_active_account_uid_v1';
const ACCOUNTS_BC_NAME = 'ludo_mission_accounts_v1';

function broadcastAccountsChange(): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(ACCOUNTS_BC_NAME);
      bc.postMessage({ type: 'accounts_updated' });
      bc.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }
}

export function readStoredIdAccounts(): LocalIdAccount[] {
  try {
    const raw = localStorage.getItem(ID_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalIdAccount[]) : [];
  } catch {
    return [];
  }
}

function writeStoredIdAccounts(accounts: LocalIdAccount[]): void {
  try {
    localStorage.setItem(ID_ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    broadcastAccountsChange();
  } catch {
    // Ignore storage write errors
  }
}

export function getActiveIdAccountUid(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ID_UID_KEY);
  } catch {
    return null;
  }
}

export function setActiveIdAccountUid(uid: string | null): void {
  try {
    if (uid) {
      localStorage.setItem(ACTIVE_ID_UID_KEY, uid);
    } else {
      localStorage.removeItem(ACTIVE_ID_UID_KEY);
    }
    broadcastAccountsChange();
  } catch {
    // Ignore storage write errors
  }
}

export function getActiveIdAccount(): LocalIdAccount | null {
  const activeUid = getActiveIdAccountUid();
  if (!activeUid) return null;
  return readStoredIdAccounts().find((acc) => acc.uid === activeUid) || null;
}

export function getNextPreviewSerialId(): number {
  return getNextSerialId(readStoredIdAccounts());
}

export function generateUniqueLetterReferralCode(): string {
  const accounts = readStoredIdAccounts();
  const map = readLocalReferralCodesMap();
  const existing = new Set<string>([
    ...accounts.map((a) => normalizeReferralCode(a.referralCode)),
    ...Object.keys(map),
  ]);
  return generateRandomLetterCode(existing);
}

export function previewReferrerMatch(queryRaw: string): ResolvedReferrerInfo | null {
  return resolveReferrerLookup(queryRaw, readStoredIdAccounts(), readLocalReferralCodesMap());
}

export interface RegisterIdAccountParams {
  fullName: string;
  phone: string;
  password: string;
  confirmPassword: string;
  referralCodeOrId?: string;
  ownReferralCode: string;
}

export async function registerIdAccount(
  params: RegisterIdAccountParams,
  walletConfig: WalletConfig,
): Promise<{
  account: LocalIdAccount;
  wallet: PlayerWallet;
  referralBonusCoins: number;
  referrerName?: string;
}> {
  const validationError = validateIdRegistrationInput({
    fullName: params.fullName,
    phone: params.phone,
    password: params.password,
    confirmPassword: params.confirmPassword,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const accounts = readStoredIdAccounts();
  const phoneNormalized = normalizePhoneInput(params.phone);
  if (accounts.some((acc) => acc.phoneNormalized === phoneNormalized)) {
    throw new Error('এই মোবাইল নম্বর দিয়ে ইতিমধ্যেই একটি একাউন্ট খোলা আছে। অনুগ্রহ করে আইডি লগইন করুন।');
  }

  const serialId = getNextSerialId(accounts);
  const uid = `id_${serialId}`;
  const safeName = params.fullName.trim().slice(0, 50);
  const cleanOwnCode =
    normalizeReferralCode(params.ownReferralCode) || generateUniqueLetterReferralCode();

  const { hash, salt } = await hashPassword(params.password);

  const newAccount: LocalIdAccount = {
    uid,
    serialId,
    displayName: safeName,
    phoneNormalized,
    passwordHash: hash,
    passwordSalt: salt,
    referralCode: cleanOwnCode,
    createdAtMs: Date.now(),
  };

  let initialWallet: PlayerWallet = {
    uid,
    serialId,
    displayName: safeName,
    coins: 100,
    usdCents: 0,
    freePasses: 0,
    wins: 0,
    missionsCompleted: 0,
    referralCode: cleanOwnCode,
    referralCount: 0,
    referralEarningsCoins: 0,
  };

  saveGuestWallet(initialWallet);
  registerLocalReferralAliases(uid, safeName, [cleanOwnCode, String(serialId)]);

  let referralBonusCoins = 0;
  let referrerName: string | undefined;

  const refInput = (params.referralCodeOrId || '').trim();
  if (refInput) {
    const resolved = previewReferrerMatch(refInput);
    const codeToClaim = resolved?.resolvedCode || normalizeReferralCode(refInput.replace(/^#/, ''));
    if (codeToClaim) {
      try {
        const claimRes = await claimReferralCode(initialWallet, codeToClaim, walletConfig);
        initialWallet = claimRes.updatedWallet;
        referralBonusCoins = claimRes.bonusCoins;
        referrerName = claimRes.referrerName;
        newAccount.referredByUid = initialWallet.referredByUid;
        newAccount.referredByCode = initialWallet.referredByCode;
      } catch {
        // If optional referral code didn't match, still finish account creation cleanly
        clearPendingReferralCode();
      }
    }
  }

  writeStoredIdAccounts([...accounts, newAccount]);
  setActiveIdAccountUid(uid);
  saveGuestWallet(initialWallet);

  return {
    account: newAccount,
    wallet: initialWallet,
    referralBonusCoins,
    referrerName,
  };
}

export async function loginWithIdOrPhone(params: {
  identifier: string;
  password: string;
}): Promise<{
  account: LocalIdAccount;
  wallet: PlayerWallet;
}> {
  const identifier = params.identifier.trim();
  if (!identifier) {
    throw new Error('আপনার সিরিয়াল ইউজার আইডি বা মোবাইল নম্বর দিন।');
  }
  if (!params.password) {
    throw new Error('লগইন পাসওয়ার্ড বা পিন দিন।');
  }

  const accounts = readStoredIdAccounts();
  const account = findAccountByLoginIdentifier(identifier, accounts);
  if (!account) {
    throw new Error('এই সিরিয়াল আইডি বা মোবাইল নম্বরে কোনো একাউন্ট পাওয়া যায়নি।');
  }

  const valid = await verifyPassword(params.password, account.passwordHash, account.passwordSalt);
  if (!valid) {
    throw new Error('পাসওয়ার্ড বা পিন সঠিক নয়। আবার চেষ্টা করুন।');
  }

  setActiveIdAccountUid(account.uid);
  const existingWallet = getGuestWalletByUid(account.uid);
  const wallet: PlayerWallet = existingWallet
    ? {
        ...existingWallet,
        serialId: account.serialId,
        displayName: existingWallet.displayName || account.displayName,
        referralCode: existingWallet.referralCode || account.referralCode,
      }
    : {
        uid: account.uid,
        serialId: account.serialId,
        displayName: account.displayName,
        coins: 100,
        usdCents: 0,
        freePasses: 0,
        wins: 0,
        missionsCompleted: 0,
        referralCode: account.referralCode,
        referredByUid: account.referredByUid,
        referredByCode: account.referredByCode,
        referralCount: 0,
        referralEarningsCoins: 0,
      };
  saveGuestWallet(wallet);
  registerLocalReferralAliases(account.uid, account.displayName, [
    wallet.referralCode || account.referralCode,
    String(account.serialId),
  ]);

  return { account, wallet };
}

export function logoutIdAccount(): void {
  setActiveIdAccountUid(null);
}
