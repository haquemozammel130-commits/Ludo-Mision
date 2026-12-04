import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/client';
import {
  REFERRAL_LIMITS,
  calculateMissionEntryCommission,
  deriveReferralCodeFromUid,
  extractReferralCodeFromSearch,
  normalizeReferralCode,
  validateReferralClaim,
} from '../game/referralCalculator';
import { getGuestWalletByUid, isLocalAccountUid, saveGuestWallet } from './missionService';
import type {
  PlayerWallet,
  ReferralCodeRecord,
  ReferralCommissionRecord,
  ReferralRecord,
  WalletConfig,
} from '../types/ludo';

const LOCAL_REFERRAL_CODES_KEY = 'ludo_mission_referral_codes_v1';
const LOCAL_REFERRALS_KEY = 'ludo_mission_referrals_v1';
const LOCAL_COMMISSIONS_KEY = 'ludo_mission_referral_commissions_v1';
const LOCAL_PENDING_REF_KEY = 'ludo_mission_pending_ref_v1';
const REFERRAL_BC_NAME = 'ludo_mission_referral_v1';

function broadcastReferralUpdate(): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(REFERRAL_BC_NAME);
      bc.postMessage({ type: 'referral_updated' });
      bc.close();
    }
  } catch {
    // Ignore BroadcastChannel error
  }
}

function readLocalReferralCodes(): Record<string, ReferralCodeRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_REFERRAL_CODES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, ReferralCodeRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeLocalReferralCodes(map: Record<string, ReferralCodeRecord>): void {
  try {
    localStorage.setItem(LOCAL_REFERRAL_CODES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage error
  }
}

export function readLocalReferralCodesMap(): Record<string, ReferralCodeRecord> {
  return readLocalReferralCodes();
}

export function registerLocalReferralAliases(
  ownerUid: string,
  ownerName: string,
  codes: string[],
): void {
  const safeName = (ownerName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';
  const map = readLocalReferralCodes();
  for (const raw of codes) {
    const clean = normalizeReferralCode(raw);
    if (clean.length >= 4) {
      map[clean] = {
        code: clean,
        ownerUid,
        ownerName: safeName,
      };
    }
  }
  writeLocalReferralCodes(map);
}

function readLocalReferrals(): ReferralRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_REFERRALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReferralRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalReferrals(list: ReferralRecord[]): void {
  try {
    localStorage.setItem(LOCAL_REFERRALS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage error
  }
}

function readLocalCommissions(): ReferralCommissionRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_COMMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReferralCommissionRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCommissions(list: ReferralCommissionRecord[]): void {
  try {
    localStorage.setItem(LOCAL_COMMISSIONS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage error
  }
}

export function capturePendingReferralFromUrl(): string | null {
  try {
    const code = extractReferralCodeFromSearch(window.location.search, window.location.hash);
    if (code) {
      sessionStorage.setItem(LOCAL_PENDING_REF_KEY, code);
      localStorage.setItem(LOCAL_PENDING_REF_KEY, code);
      return code;
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

export function getPendingReferralCode(): string | null {
  try {
    const sessionCode = sessionStorage.getItem(LOCAL_PENDING_REF_KEY);
    if (sessionCode) return normalizeReferralCode(sessionCode);
    const localCode = localStorage.getItem(LOCAL_PENDING_REF_KEY);
    return localCode ? normalizeReferralCode(localCode) : null;
  } catch {
    return null;
  }
}

export function clearPendingReferralCode(): void {
  try {
    sessionStorage.removeItem(LOCAL_PENDING_REF_KEY);
    localStorage.removeItem(LOCAL_PENDING_REF_KEY);
  } catch {
    // Ignore storage error
  }
}

export async function ensurePlayerReferralCode(wallet: PlayerWallet): Promise<string> {
  const code = normalizeReferralCode(wallet.referralCode || deriveReferralCodeFromUid(wallet.uid));
  const safeName = (wallet.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';

  const codesMap = readLocalReferralCodes();
  codesMap[code] = {
    code,
    ownerUid: wallet.uid,
    ownerName: safeName,
  };
  writeLocalReferralCodes(codesMap);

  if (isLocalAccountUid(wallet.uid)) {
    const existingStored = getGuestWalletByUid(wallet.uid);
    if (!existingStored || wallet.referralCode !== code) {
      saveGuestWallet({ ...wallet, referralCode: code });
    }
    return code;
  }

  try {
    const codeRef = doc(db, 'referralCodes', code);
    const codeSnap = await getDoc(codeRef);
    if (!codeSnap.exists()) {
      await setDoc(codeRef, {
        code,
        ownerUid: wallet.uid,
        ownerName: safeName,
        createdAt: serverTimestamp(),
      });
    }
    if (wallet.referralCode !== code) {
      await updateDoc(doc(db, 'players', wallet.uid), {
        referralCode: code,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Referral code registration warning:', error);
  }

  return code;
}

export async function resolveReferralCodeRecord(
  code: string,
): Promise<ReferralCodeRecord | null> {
  const cleanCode = normalizeReferralCode(code);
  if (cleanCode.length < REFERRAL_LIMITS.CODE_MIN) return null;
  const localMap = readLocalReferralCodes();
  if (localMap[cleanCode]) {
    return localMap[cleanCode];
  }
  try {
    const snap = await getDoc(doc(db, 'referralCodes', cleanCode));
    if (snap.exists()) {
      const data = snap.data();
      return {
        code: String(data.code || cleanCode),
        ownerUid: String(data.ownerUid || ''),
        ownerName: String(data.ownerName || 'খেলোয়াড়'),
      };
    }
  } catch {
    // Ignore Firestore lookup fallback if offline
  }
  return null;
}

export async function claimReferralCode(
  wallet: PlayerWallet,
  targetCodeRaw: string,
  config: WalletConfig,
): Promise<{
  updatedWallet: PlayerWallet;
  referrerName: string;
  bonusCoins: number;
}> {
  const ownCode = normalizeReferralCode(
    wallet.referralCode || deriveReferralCodeFromUid(wallet.uid),
  );
  const targetCode = normalizeReferralCode(targetCodeRaw);

  const preCheck = validateReferralClaim({
    claimantUid: wallet.uid,
    claimantOwnCode: ownCode,
    targetCodeRaw: targetCode,
    alreadyReferredByUid: wallet.referredByUid,
  });
  if (preCheck) {
    throw new Error(preCheck);
  }

  const resolved = await resolveReferralCodeRecord(targetCode);
  if (!resolved || !resolved.ownerUid) {
    throw new Error('এই রেফারেল কোডটি পাওয়া যায়নি। সঠিক কোড বা লিংক যাচাই করুন।');
  }

  const ownerCheck = validateReferralClaim({
    claimantUid: wallet.uid,
    claimantOwnCode: ownCode,
    targetCodeRaw: targetCode,
    targetOwnerUid: resolved.ownerUid,
    alreadyReferredByUid: wallet.referredByUid,
  });
  if (ownerCheck) {
    throw new Error(ownerCheck);
  }

  const signupBonusCoins = Math.max(
    0,
    Math.min(
      5000,
      Math.trunc(
        config.referralSignupBonusCoins ?? REFERRAL_LIMITS.DEFAULT_SIGNUP_BONUS_COINS,
      ),
    ),
  );
  const safeName = (wallet.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';

  // Full Firestore atomic attribution when both parties are verified signed-in players
  if (!isLocalAccountUid(wallet.uid) && !isLocalAccountUid(resolved.ownerUid)) {
    const path = `referrals/${wallet.uid}`;
    try {
      const updatedWallet = await runTransaction(db, async (tx) => {
        const playerRef = doc(db, 'players', wallet.uid);
        const referralRef = doc(db, 'referrals', wallet.uid);
        const [playerSnap, referralSnap] = await Promise.all([
          tx.get(playerRef),
          tx.get(referralRef),
        ]);

        if (!playerSnap.exists()) {
          throw new Error('প্লেয়ার প্রোফাইল পাওয়া যায়নি।');
        }
        const playerData = playerSnap.data();
        if (referralSnap.exists() || playerData.referredByUid) {
          throw new Error('আপনি ইতিমধ্যে একটি রেফারেল কোড ব্যবহার করেছেন।');
        }

        const currentCoins = Number(playerData.coins ?? 0);
        const nextCoins = currentCoins + signupBonusCoins;

        tx.update(playerRef, {
          coins: nextCoins,
          referredByUid: resolved.ownerUid,
          referredByCode: targetCode,
          updatedAt: serverTimestamp(),
        });

        tx.set(referralRef, {
          referredUid: wallet.uid,
          referredName: safeName,
          referrerUid: resolved.ownerUid,
          referrerCode: targetCode,
          signupBonusCoins,
          totalCommissionCoins: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (signupBonusCoins >= 1) {
          const commRef = doc(db, 'referralCommissions', `signup_${wallet.uid}`);
          tx.set(commRef, {
            referrerUid: resolved.ownerUid,
            referredUid: wallet.uid,
            referredName: safeName,
            sourceType: 'signup',
            baseCoins: signupBonusCoins,
            commissionCoins: signupBonusCoins,
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        return {
          ...wallet,
          coins: nextCoins,
          referredByUid: resolved.ownerUid,
          referredByCode: targetCode,
        };
      });

      clearPendingReferralCode();
      return {
        updatedWallet,
        referrerName: resolved.ownerName,
        bonusCoins: signupBonusCoins,
      };
    } catch (error) {
      if (error instanceof Error && !error.message.includes('Firebase')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Local guest / multi-tab attribution fallback
  const existingReferrals = readLocalReferrals();
  if (existingReferrals.some((r) => r.referredUid === wallet.uid)) {
    clearPendingReferralCode();
    throw new Error('আপনি ইতিমধ্যে একটি রেফারেল কোড ব্যবহার করেছেন।');
  }

  const nextReferrals: ReferralRecord[] = [
    {
      referredUid: wallet.uid,
      referredName: safeName,
      referrerUid: resolved.ownerUid,
      referrerCode: targetCode,
      signupBonusCoins,
      totalCommissionCoins: 0,
      createdAtMs: Date.now(),
    },
    ...existingReferrals,
  ];
  writeLocalReferrals(nextReferrals);

  if (signupBonusCoins >= 1) {
    const existingComms = readLocalCommissions();
    const newComm: ReferralCommissionRecord = {
      id: `local_comm_signup_${wallet.uid}_${Date.now()}`,
      referrerUid: resolved.ownerUid,
      referredUid: wallet.uid,
      referredName: safeName,
      sourceType: 'signup',
      baseCoins: signupBonusCoins,
      commissionCoins: signupBonusCoins,
      status: 'pending',
      createdAtMs: Date.now(),
    };
    writeLocalCommissions([newComm, ...existingComms]);
  }

  const updatedWallet: PlayerWallet = {
    ...wallet,
    coins: wallet.coins + signupBonusCoins,
    referredByUid: resolved.ownerUid,
    referredByCode: targetCode,
  };

  if (isLocalAccountUid(wallet.uid)) {
    saveGuestWallet(updatedWallet);
  }
  broadcastReferralUpdate();
  clearPendingReferralCode();

  return {
    updatedWallet,
    referrerName: resolved.ownerName,
    bonusCoins: signupBonusCoins,
  };
}

export async function recordMissionEntryCommission(
  wallet: PlayerWallet,
  entryFeePaid: number,
  config: WalletConfig,
): Promise<number> {
  if (!wallet.referredByUid || entryFeePaid <= 0) {
    return 0;
  }

  const percent =
    config.referralCommissionPercent ?? REFERRAL_LIMITS.DEFAULT_COMMISSION_PERCENT;
  const commissionCoins = calculateMissionEntryCommission(entryFeePaid, percent);
  if (commissionCoins < 1) {
    return 0;
  }

  const safeName = (wallet.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';

  if (!isLocalAccountUid(wallet.uid) && !isLocalAccountUid(wallet.referredByUid)) {
    try {
      await addDoc(collection(db, 'referralCommissions'), {
        referrerUid: wallet.referredByUid,
        referredUid: wallet.uid,
        referredName: safeName,
        sourceType: 'mission_entry',
        baseCoins: Math.trunc(entryFeePaid),
        commissionCoins,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return commissionCoins;
    } catch (error) {
      console.warn('Mission entry referral commission warning:', error);
      return 0;
    }
  }

  const comms = readLocalCommissions();
  const nextComm: ReferralCommissionRecord = {
    id: `local_comm_entry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    referrerUid: wallet.referredByUid,
    referredUid: wallet.uid,
    referredName: safeName,
    sourceType: 'mission_entry',
    baseCoins: Math.trunc(entryFeePaid),
    commissionCoins,
    status: 'pending',
    createdAtMs: Date.now(),
  };
  writeLocalCommissions([nextComm, ...comms]);
  broadcastReferralUpdate();
  return commissionCoins;
}

export interface UserReferralSnapshot {
  referrals: ReferralRecord[];
  commissions: ReferralCommissionRecord[];
}

export function subscribeUserReferralData(
  uid: string,
  onUpdate: (data: UserReferralSnapshot) => void,
  onCommissionSettled?: (addedCoins: number, updatedWallet?: PlayerWallet) => void,
): Unsubscribe {
  const settlingRemoteIds = new Set<string>();
  let remoteReferrals: ReferralRecord[] = [];
  let remoteCommissions: ReferralCommissionRecord[] = [];

  const settleLocalPendingForReferrer = () => {
    const comms = readLocalCommissions();
    const pendingForMe = comms.filter(
      (c) => c.referrerUid === uid && c.status === 'pending',
    );
    if (pendingForMe.length === 0) return;

    let addedTotal = 0;
    const deltaByReferred = new Map<string, number>();
    const settledIds = new Set<string>();

    for (const comm of pendingForMe) {
      addedTotal += comm.commissionCoins;
      settledIds.add(comm.id);
      deltaByReferred.set(
        comm.referredUid,
        (deltaByReferred.get(comm.referredUid) ?? 0) + comm.commissionCoins,
      );
    }

    const updatedComms = comms.map((c) =>
      settledIds.has(c.id) ? { ...c, status: 'credited' as const } : c,
    );
    writeLocalCommissions(updatedComms);

    const referrals = readLocalReferrals();
    const updatedReferrals = referrals.map((r) => {
      const add = deltaByReferred.get(r.referredUid) ?? 0;
      return add > 0
        ? { ...r, totalCommissionCoins: r.totalCommissionCoins + add }
        : r;
    });
    writeLocalReferrals(updatedReferrals);

    const myReferralsCount = updatedReferrals.filter((r) => r.referrerUid === uid).length;
    const totalEarnedByMe = updatedComms
      .filter((c) => c.referrerUid === uid && c.status === 'credited')
      .reduce((sum, c) => sum + c.commissionCoins, 0);

    let updatedWallet: PlayerWallet | undefined;
    if (isLocalAccountUid(uid)) {
      const current = getGuestWalletByUid(uid);
      if (current) {
        updatedWallet = {
          ...current,
          coins: current.coins + addedTotal,
          referralCount: myReferralsCount,
          referralEarningsCoins: totalEarnedByMe,
        };
        saveGuestWallet(updatedWallet);
      }
    }

    if (addedTotal > 0 && onCommissionSettled) {
      onCommissionSettled(addedTotal, updatedWallet);
    }
  };

  const emitCombined = () => {
    settleLocalPendingForReferrer();

    const localReferrals = readLocalReferrals().filter((r) => r.referrerUid === uid);
    const localComms = readLocalCommissions().filter((c) => c.referrerUid === uid);

    const refByUid = new Map<string, ReferralRecord>();
    remoteReferrals.forEach((r) => refByUid.set(r.referredUid, r));
    localReferrals.forEach((r) => refByUid.set(r.referredUid, r));

    const commById = new Map<string, ReferralCommissionRecord>();
    remoteCommissions.forEach((c) => commById.set(c.id, c));
    localComms.forEach((c) => commById.set(c.id, c));

    onUpdate({
      referrals: Array.from(refByUid.values()).sort((a, b) => b.createdAtMs - a.createdAtMs),
      commissions: Array.from(commById.values()).sort((a, b) => b.createdAtMs - a.createdAtMs),
    });
  };

  let unsubRefs: Unsubscribe = () => {};
  let unsubComms: Unsubscribe = () => {};

  if (!isLocalAccountUid(uid)) {
    const refsQ = query(collection(db, 'referrals'), where('referrerUid', '==', uid));
    unsubRefs = onSnapshot(
      refsQ,
      (snap) => {
        remoteReferrals = snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt as { toMillis?: () => number } | undefined;
          return {
            referredUid: String(data.referredUid || d.id),
            referredName: String(data.referredName || 'খেলোয়াড়'),
            referrerUid: String(data.referrerUid || uid),
            referrerCode: String(data.referrerCode || ''),
            signupBonusCoins: Number(data.signupBonusCoins ?? 0),
            totalCommissionCoins: Number(data.totalCommissionCoins ?? 0),
            createdAtMs: typeof ts?.toMillis === 'function' ? ts.toMillis() : Date.now(),
          };
        });
        emitCombined();
      },
      (err) => {
        console.warn('Referrals subscription warning:', err);
      },
    );

    const commsQ = query(
      collection(db, 'referralCommissions'),
      where('referrerUid', '==', uid),
    );
    unsubComms = onSnapshot(
      commsQ,
      async (snap) => {
        remoteCommissions = snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt as { toMillis?: () => number } | undefined;
          return {
            id: d.id,
            referrerUid: String(data.referrerUid || uid),
            referredUid: String(data.referredUid || ''),
            referredName: String(data.referredName || 'খেলোয়াড়'),
            sourceType: data.sourceType === 'mission_entry' ? 'mission_entry' : 'signup',
            baseCoins: Number(data.baseCoins ?? 0),
            commissionCoins: Number(data.commissionCoins ?? 0),
            status: data.status === 'credited' ? 'credited' : 'pending',
            createdAtMs: typeof ts?.toMillis === 'function' ? ts.toMillis() : Date.now(),
          };
        });
        emitCombined();

        const pendingRemote = remoteCommissions.filter(
          (c) => c.status === 'pending' && !settlingRemoteIds.has(c.id),
        );
        for (const item of pendingRemote) {
          settlingRemoteIds.add(item.id);
          try {
            await runTransaction(db, async (tx) => {
              const commRef = doc(db, 'referralCommissions', item.id);
              const referralRef = doc(db, 'referrals', item.referredUid);
              const playerRef = doc(db, 'players', uid);
              const [commSnap, referralSnap, playerSnap] = await Promise.all([
                tx.get(commRef),
                tx.get(referralRef),
                tx.get(playerRef),
              ]);
              if (!commSnap.exists() || commSnap.data().status !== 'pending') return;
              if (!playerSnap.exists()) return;

              const coinsGain = Number(commSnap.data().commissionCoins ?? 0);
              if (coinsGain <= 0) return;

              const pData = playerSnap.data();
              const nextCoins = Number(pData.coins ?? 0) + coinsGain;
              const nextEarnings = Number(pData.referralEarningsCoins ?? 0) + coinsGain;
              const nextCount = Math.max(
                Number(pData.referralCount ?? 0),
                remoteReferrals.length,
              );

              tx.update(commRef, {
                status: 'credited',
                updatedAt: serverTimestamp(),
              });

              if (referralSnap.exists()) {
                const prevTotal = Number(referralSnap.data().totalCommissionCoins ?? 0);
                tx.update(referralRef, {
                  totalCommissionCoins: prevTotal + coinsGain,
                  updatedAt: serverTimestamp(),
                });
              }

              tx.update(playerRef, {
                coins: nextCoins,
                referralEarningsCoins: nextEarnings,
                referralCount: nextCount,
                updatedAt: serverTimestamp(),
              });
            });
            if (onCommissionSettled) {
              onCommissionSettled(item.commissionCoins);
            }
          } catch (err) {
            console.warn('Referral commission settlement warning:', err);
          } finally {
            settlingRemoteIds.delete(item.id);
          }
        }
      },
      (err) => {
        console.warn('Referral commissions subscription warning:', err);
      },
    );
  }

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    bc = new BroadcastChannel(REFERRAL_BC_NAME);
    bc.onmessage = () => emitCombined();
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_COMMISSIONS_KEY || e.key === LOCAL_REFERRALS_KEY) {
      emitCombined();
    }
  };
  window.addEventListener('storage', onStorage);
  emitCombined();

  return () => {
    unsubRefs();
    unsubComms();
    window.removeEventListener('storage', onStorage);
    bc?.close();
  };
}
