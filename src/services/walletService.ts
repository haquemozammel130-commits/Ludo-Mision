import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/client';
import {
  DEFAULT_WALLET_CONFIG,
  validateDepositRequest,
  validateUsdToCoinTransfer,
  validateWalletConfigDraft,
  validateWithdrawalRequest,
} from '../game/walletCalculator';
import { isLocalAccountUid, saveGuestWallet } from './missionService';
import type {
  PlayerWallet,
  UsdtNetwork,
  WalletConfig,
  WalletTransaction,
} from '../types/ludo';

const LOCAL_WALLET_TX_KEY = 'ludo_mission_local_wallet_tx_v1';
const LOCAL_WALLET_CONFIG_KEY = 'ludo_mission_local_wallet_config_v1';
const WALLET_BC_NAME = 'ludo_mission_wallet_v1';

function broadcastWalletUpdate(): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(WALLET_BC_NAME);
      bc.postMessage({ type: 'wallet_updated' });
      bc.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }
}

function readLocalWalletConfig(): WalletConfig {
  try {
    const raw = localStorage.getItem(LOCAL_WALLET_CONFIG_KEY);
    if (!raw) return DEFAULT_WALLET_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WalletConfig>;
    return {
      bep20Address: String(parsed.bep20Address || ''),
      trc20Address: String(parsed.trc20Address || ''),
      erc20Address: String(parsed.erc20Address || ''),
      coinsPerUsd: Number(parsed.coinsPerUsd || DEFAULT_WALLET_CONFIG.coinsPerUsd),
      minDepositCents: Number(parsed.minDepositCents || DEFAULT_WALLET_CONFIG.minDepositCents),
      minWithdrawCents: Number(parsed.minWithdrawCents || DEFAULT_WALLET_CONFIG.minWithdrawCents),
      withdrawFeeCents: Number(parsed.withdrawFeeCents ?? 0),
      referralSignupBonusCoins: Number(
        parsed.referralSignupBonusCoins ?? DEFAULT_WALLET_CONFIG.referralSignupBonusCoins,
      ),
      referralCommissionPercent: Number(
        parsed.referralCommissionPercent ?? DEFAULT_WALLET_CONFIG.referralCommissionPercent,
      ),
      roomsResetAtMs:
        typeof parsed.roomsResetAtMs === 'number' ? parsed.roomsResetAtMs : undefined,
      dataResetAtMs:
        typeof parsed.dataResetAtMs === 'number' ? parsed.dataResetAtMs : undefined,
    };
  } catch {
    return DEFAULT_WALLET_CONFIG;
  }
}

function readLocalWalletTx(): WalletTransaction[] {
  try {
    const raw = localStorage.getItem(LOCAL_WALLET_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WalletTransaction[]) : [];
  } catch {
    return [];
  }
}

function writeLocalWalletTx(list: WalletTransaction[]): void {
  try {
    localStorage.setItem(LOCAL_WALLET_TX_KEY, JSON.stringify(list));
    broadcastWalletUpdate();
  } catch {
    // Ignore storage error
  }
}

function parseFirestoreWalletConfig(data: Record<string, unknown> | undefined): WalletConfig {
  if (!data) return DEFAULT_WALLET_CONFIG;
  return {
    bep20Address: String(data.bep20Address || ''),
    trc20Address: String(data.trc20Address || ''),
    erc20Address: String(data.erc20Address || ''),
    coinsPerUsd: Number(data.coinsPerUsd || DEFAULT_WALLET_CONFIG.coinsPerUsd),
    minDepositCents: Number(data.minDepositCents || DEFAULT_WALLET_CONFIG.minDepositCents),
    minWithdrawCents: Number(data.minWithdrawCents || DEFAULT_WALLET_CONFIG.minWithdrawCents),
    withdrawFeeCents: Number(data.withdrawFeeCents ?? 0),
    referralSignupBonusCoins: Number(
      data.referralSignupBonusCoins ?? DEFAULT_WALLET_CONFIG.referralSignupBonusCoins,
    ),
    referralCommissionPercent: Number(
      data.referralCommissionPercent ?? DEFAULT_WALLET_CONFIG.referralCommissionPercent,
    ),
    roomsResetAtMs: typeof data.roomsResetAtMs === 'number' ? data.roomsResetAtMs : undefined,
    dataResetAtMs: typeof data.dataResetAtMs === 'number' ? data.dataResetAtMs : undefined,
    updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
  };
}

function parseFirestoreTx(id: string, data: Record<string, unknown>): WalletTransaction {
  const createdAt = data.createdAt as { toMillis?: () => number } | undefined;
  return {
    id,
    uid: String(data.uid || ''),
    playerName: String(data.playerName || 'খেলোয়াড়'),
    type: (data.type as WalletTransaction['type']) || 'deposit',
    network: (data.network as WalletTransaction['network']) || 'BEP20',
    amountUsdCents: Number(data.amountUsdCents || 0),
    coinsDelta: Number(data.coinsDelta || 0),
    walletOrTxRef: String(data.walletOrTxRef || ''),
    status: (data.status as WalletTransaction['status']) || 'pending',
    adminNote: data.adminNote ? String(data.adminNote) : undefined,
    processedBy: data.processedBy ? String(data.processedBy) : undefined,
    createdAtMs: typeof createdAt?.toMillis === 'function' ? createdAt.toMillis() : Date.now(),
  };
}

export function subscribeWalletConfig(onUpdate: (config: WalletConfig) => void): Unsubscribe {
  const emitLocalFallback = () => onUpdate(readLocalWalletConfig());

  const unsubFirestore = onSnapshot(
    doc(db, 'settings', 'walletConfig'),
    (snap) => {
      if (snap.exists()) {
        const parsed = parseFirestoreWalletConfig(snap.data());
        try {
          localStorage.setItem(LOCAL_WALLET_CONFIG_KEY, JSON.stringify(parsed));
        } catch {
          // Ignore cache write
        }
        onUpdate(parsed);
      } else {
        emitLocalFallback();
      }
    },
    () => {
      emitLocalFallback();
    },
  );

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    bc = new BroadcastChannel(WALLET_BC_NAME);
    bc.onmessage = () => emitLocalFallback();
  }

  return () => {
    unsubFirestore();
    bc?.close();
  };
}

export async function saveWalletConfigAdmin(
  adminUid: string,
  draft: WalletConfig,
): Promise<void> {
  const clean: WalletConfig = {
    bep20Address: draft.bep20Address.trim(),
    trc20Address: draft.trc20Address.trim(),
    erc20Address: draft.erc20Address.trim(),
    coinsPerUsd: Math.trunc(draft.coinsPerUsd),
    minDepositCents: Math.trunc(draft.minDepositCents),
    minWithdrawCents: Math.trunc(draft.minWithdrawCents),
    withdrawFeeCents: Math.trunc(draft.withdrawFeeCents),
    referralSignupBonusCoins: Math.trunc(
      draft.referralSignupBonusCoins ?? DEFAULT_WALLET_CONFIG.referralSignupBonusCoins ?? 25,
    ),
    referralCommissionPercent: Math.trunc(
      draft.referralCommissionPercent ?? DEFAULT_WALLET_CONFIG.referralCommissionPercent ?? 10,
    ),
  };
  const err = validateWalletConfigDraft(clean);
  if (err) {
    throw new Error(err);
  }

  try {
    const existingSnap = await getDoc(doc(db, 'settings', 'walletConfig'));
    const existingData = existingSnap.exists() ? existingSnap.data() : undefined;
    const payloadWithMarkers = {
      ...clean,
      ...(typeof existingData?.roomsResetAtMs === 'number'
        ? { roomsResetAtMs: existingData.roomsResetAtMs }
        : {}),
      ...(typeof existingData?.dataResetAtMs === 'number'
        ? { dataResetAtMs: existingData.dataResetAtMs }
        : {}),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'settings', 'walletConfig'), payloadWithMarkers);
    try {
      localStorage.setItem(LOCAL_WALLET_CONFIG_KEY, JSON.stringify(clean));
      broadcastWalletUpdate();
    } catch {
      // Ignore cache write
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/walletConfig');
  }
}

export async function stampWalletResetTimestampAdmin(
  adminUid: string,
  mode: 'rooms' | 'all',
): Promise<number> {
  const now = Date.now();
  try {
    const cfgRef = doc(db, 'settings', 'walletConfig');
    const existingSnap = await getDoc(cfgRef);
    const existing = existingSnap.exists()
      ? parseFirestoreWalletConfig(existingSnap.data())
      : readLocalWalletConfig();

    const payload: Record<string, unknown> = {
      bep20Address: existing.bep20Address || '',
      trc20Address: existing.trc20Address || '',
      erc20Address: existing.erc20Address || '',
      coinsPerUsd: Math.trunc(existing.coinsPerUsd || DEFAULT_WALLET_CONFIG.coinsPerUsd),
      minDepositCents: Math.trunc(
        existing.minDepositCents || DEFAULT_WALLET_CONFIG.minDepositCents,
      ),
      minWithdrawCents: Math.trunc(
        existing.minWithdrawCents || DEFAULT_WALLET_CONFIG.minWithdrawCents,
      ),
      withdrawFeeCents: Math.trunc(existing.withdrawFeeCents ?? 0),
      referralSignupBonusCoins: Math.trunc(
        existing.referralSignupBonusCoins ?? DEFAULT_WALLET_CONFIG.referralSignupBonusCoins ?? 25,
      ),
      referralCommissionPercent: Math.trunc(
        existing.referralCommissionPercent ??
          DEFAULT_WALLET_CONFIG.referralCommissionPercent ??
          10,
      ),
      roomsResetAtMs:
        mode === 'rooms' || mode === 'all' ? now : existing.roomsResetAtMs ?? 0,
      dataResetAtMs: mode === 'all' ? now : existing.dataResetAtMs ?? 0,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };

    await setDoc(cfgRef, payload);
    try {
      localStorage.setItem(
        LOCAL_WALLET_CONFIG_KEY,
        JSON.stringify({
          ...existing,
          roomsResetAtMs: payload.roomsResetAtMs,
          dataResetAtMs: payload.dataResetAtMs,
        }),
      );
      broadcastWalletUpdate();
    } catch {
      // Ignore cache error
    }
    return now;
  } catch (error) {
    console.warn('Could not stamp remote reset timestamp:', error);
    return now;
  }
}

export async function clearAllWalletTransactionsAdmin(): Promise<number> {
  writeLocalWalletTx([]);
  try {
    const snap = await getDocs(collection(db, 'walletTransactions'));
    const refs = snap.docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    return refs.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'walletTransactions');
  }
}

export function subscribeSignedInPlayerWallet(
  uid: string,
  onUpdate: (wallet: PlayerWallet) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'players', uid),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onUpdate({
        uid,
        displayName: String(data.displayName || 'খেলোয়াড়'),
        coins: Number(data.coins ?? 100),
        usdCents: Number(data.usdCents ?? 0),
        freePasses: Number(data.freePasses ?? 0),
        wins: Number(data.wins ?? 0),
        missionsCompleted: Number(data.missionsCompleted ?? 0),
        referralCode: data.referralCode ? String(data.referralCode) : undefined,
        referredByUid: data.referredByUid ? String(data.referredByUid) : undefined,
        referredByCode: data.referredByCode ? String(data.referredByCode) : undefined,
        referralCount: Number(data.referralCount ?? 0),
        referralEarningsCoins: Number(data.referralEarningsCoins ?? 0),
      });
    },
    (error) => {
      console.warn('Player wallet subscription warning:', error);
    },
  );
}

export function subscribeUserWalletTransactions(
  uid: string,
  onUpdate: (txs: WalletTransaction[]) => void,
): Unsubscribe {
  if (isLocalAccountUid(uid)) {
    const emitLocal = () => {
      const list = readLocalWalletTx()
        .filter((t) => t.uid === uid)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    };
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(WALLET_BC_NAME);
      bc.onmessage = () => emitLocal();
    }
    emitLocal();
    return () => bc?.close();
  }

  const q = query(collection(db, 'walletTransactions'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => parseFirestoreTx(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (error) => {
      console.warn('User walletTransactions listener warning:', error);
    },
  );
}

export function subscribeAllWalletTransactionsAdmin(
  onUpdate: (txs: WalletTransaction[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'walletTransactions'),
    (snap) => {
      const list = snap.docs
        .map((d) => parseFirestoreTx(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      } else {
        handleFirestoreError(error, OperationType.LIST, 'walletTransactions');
      }
    },
  );
}

export async function submitUsdtDeposit(
  wallet: PlayerWallet,
  network: UsdtNetwork,
  amountRaw: string,
  txHashRaw: string,
  config: WalletConfig,
): Promise<WalletTransaction> {
  const checked = validateDepositRequest(network, amountRaw, txHashRaw, config);
  if (checked.error) {
    throw new Error(checked.error);
  }

  if (isLocalAccountUid(wallet.uid)) {
    throw new Error('USDT ডিপোজিট জমা দিতে অনুগ্রহ করে প্রথমে Google সাইন-ইন করুন।');
  }

  try {
    const safeName = (wallet.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';
    const ref = await addDoc(collection(db, 'walletTransactions'), {
      uid: wallet.uid,
      playerName: safeName,
      type: 'deposit',
      network,
      amountUsdCents: checked.amountCents,
      coinsDelta: 0,
      walletOrTxRef: checked.txHash,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      uid: wallet.uid,
      playerName: safeName,
      type: 'deposit',
      network,
      amountUsdCents: checked.amountCents,
      coinsDelta: 0,
      walletOrTxRef: checked.txHash,
      status: 'pending',
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'walletTransactions');
  }
}

export async function submitUsdtWithdrawal(
  wallet: PlayerWallet,
  network: UsdtNetwork,
  amountRaw: string,
  destinationAddressRaw: string,
  config: WalletConfig,
): Promise<PlayerWallet> {
  const checked = validateWithdrawalRequest(
    network,
    amountRaw,
    destinationAddressRaw,
    wallet.usdCents,
    config,
  );
  if (checked.error) {
    throw new Error(checked.error);
  }

  if (isLocalAccountUid(wallet.uid)) {
    throw new Error('USDT উত্তোলন করতে অনুগ্রহ করে প্রথমে Google সাইন-ইন করুন।');
  }

  const playerPath = `players/${wallet.uid}`;
  try {
    const safeName = (wallet.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';
    const nextWallet = await runTransaction(db, async (tx) => {
      const playerRef = doc(db, 'players', wallet.uid);
      const playerSnap = await tx.get(playerRef);
      if (!playerSnap.exists()) {
        throw new Error('প্লেয়ার প্রোফাইল পাওয়া যায়নি।');
      }
      const data = playerSnap.data();
      const currentUsd = Number(data.usdCents ?? 0);
      if (currentUsd < checked.totalDebitCents) {
        throw new Error('অপর্যাপ্ত ডলার ব্যালেন্স।');
      }
      const updatedUsd = currentUsd - checked.totalDebitCents;

      tx.update(playerRef, {
        usdCents: updatedUsd,
        updatedAt: serverTimestamp(),
      });

      const txRef = doc(collection(db, 'walletTransactions'));
      tx.set(txRef, {
        uid: wallet.uid,
        playerName: safeName,
        type: 'withdraw',
        network,
        amountUsdCents: checked.amountCents,
        coinsDelta: 0,
        walletOrTxRef: checked.address,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        ...wallet,
        usdCents: updatedUsd,
      };
    });
    return nextWallet;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Firebase')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, playerPath);
  }
}

export async function transferUsdToCoins(
  wallet: PlayerWallet,
  amountRaw: string,
  config: WalletConfig,
): Promise<PlayerWallet> {
  const checked = validateUsdToCoinTransfer(amountRaw, wallet.usdCents, config.coinsPerUsd);
  if (checked.error) {
    throw new Error(checked.error);
  }

  if (isLocalAccountUid(wallet.uid)) {
    const nextWallet: PlayerWallet = {
      ...wallet,
      usdCents: wallet.usdCents - checked.spentCents,
      coins: wallet.coins + checked.coinsAdded,
    };
    saveGuestWallet(nextWallet);
    const localTx: WalletTransaction = {
      id: `local-tx-${Date.now()}`,
      uid: wallet.uid,
      playerName: wallet.displayName,
      type: 'usd_to_coin',
      network: 'INTERNAL',
      amountUsdCents: checked.spentCents,
      coinsDelta: checked.coinsAdded,
      walletOrTxRef: 'USD_TO_COIN',
      status: 'approved',
      createdAtMs: Date.now(),
    };
    writeLocalWalletTx([localTx, ...readLocalWalletTx()]);
    return nextWallet;
  }

  const playerPath = `players/${wallet.uid}`;
  try {
    const safeName = (wallet.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';
    const nextWallet = await runTransaction(db, async (tx) => {
      const playerRef = doc(db, 'players', wallet.uid);
      const playerSnap = await tx.get(playerRef);
      if (!playerSnap.exists()) {
        throw new Error('প্লেয়ার প্রোফাইল পাওয়া যায়নি।');
      }
      const data = playerSnap.data();
      const currentUsd = Number(data.usdCents ?? 0);
      const currentCoins = Number(data.coins ?? 0);
      if (currentUsd < checked.spentCents) {
        throw new Error('অপর্যাপ্ত ডলার ব্যালেন্স।');
      }
      const updatedUsd = currentUsd - checked.spentCents;
      const updatedCoins = currentCoins + checked.coinsAdded;

      tx.update(playerRef, {
        usdCents: updatedUsd,
        coins: updatedCoins,
        updatedAt: serverTimestamp(),
      });

      const txRef = doc(collection(db, 'walletTransactions'));
      tx.set(txRef, {
        uid: wallet.uid,
        playerName: safeName,
        type: 'usd_to_coin',
        network: 'INTERNAL',
        amountUsdCents: checked.spentCents,
        coinsDelta: checked.coinsAdded,
        walletOrTxRef: 'USD_TO_COIN',
        status: 'approved',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        ...wallet,
        usdCents: updatedUsd,
        coins: updatedCoins,
      };
    });
    return nextWallet;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Firebase')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, playerPath);
  }
}

export async function processWalletTransactionAdmin(
  adminUid: string,
  record: WalletTransaction,
  decision: 'approved' | 'rejected',
  adminNote?: string,
): Promise<void> {
  const txPath = `walletTransactions/${record.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'walletTransactions', record.id);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('লেনদেনটি পাওয়া যায়নি।');
      }
      const txData = txSnap.data();
      if (txData.status !== 'pending') {
        throw new Error('এই অনুরোধটি ইতিমধ্যে প্রক্রিয়াকরণ করা হয়েছে।');
      }

      const playerRef = doc(db, 'players', record.uid);
      const needsBalanceAdjust =
        (decision === 'approved' && record.type === 'deposit') ||
        (decision === 'rejected' && record.type === 'withdraw');

      let nextUsdCents: number | null = null;
      if (needsBalanceAdjust) {
        const playerSnap = await tx.get(playerRef);
        if (!playerSnap.exists()) {
          throw new Error('প্লেয়ার প্রোফাইল পাওয়া যায়নি।');
        }
        let refundExtraFee = 0;
        if (decision === 'rejected' && record.type === 'withdraw') {
          const cfgSnap = await tx.get(doc(db, 'settings', 'walletConfig'));
          if (cfgSnap.exists()) {
            refundExtraFee = Number(cfgSnap.data().withdrawFeeCents ?? 0);
          }
        }
        const currentUsd = Number(playerSnap.data().usdCents ?? 0);
        nextUsdCents = currentUsd + record.amountUsdCents + refundExtraFee;
      }

      const updateTxPayload: Record<string, unknown> = {
        status: decision,
        processedBy: adminUid,
        updatedAt: serverTimestamp(),
      };
      const trimmedNote = adminNote?.trim().slice(0, 200);
      if (trimmedNote) {
        updateTxPayload.adminNote = trimmedNote;
      }

      tx.update(txRef, updateTxPayload);

      if (nextUsdCents !== null) {
        tx.update(playerRef, {
          usdCents: nextUsdCents,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Firebase')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, txPath);
  }
}
