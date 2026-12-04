import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/client';
import {
  canRoomStartMatch,
  createInitialGameState,
  serializeGameStateToRoomFields,
} from '../game/ludoEngine';
import {
  findUserActiveRoom,
  isValidRoomCode,
  normalizeRoomCode,
  validateMissionDraft,
  type MissionDraftInput,
} from '../game/missionEvaluator';
import { deriveReferralCodeFromUid } from '../game/referralCalculator';
import type { GameRoomRecord, LudoGameState, Mission, PlayerWallet } from '../types/ludo';

/** No built-in missions: User App strictly shows only active missions added by Admin */
export const STARTER_MISSIONS: Mission[] = [];

const LOCAL_WALLET_KEY = 'ludo_mission_guest_wallet_v1';
const LOCAL_WALLETS_MAP_KEY = 'ludo_mission_guest_wallets_map_v1';
const LOCAL_ROOMS_KEY = 'ludo_mission_local_rooms_v1';
const LOCAL_GUEST_UID_KEY = 'ludo_mission_guest_uid_v1';
const LOCAL_ACTIVE_ROOM_ID_KEY = 'ludo_mission_active_room_id_v1';
const GUEST_TAB_UID_KEY = 'ludo_mission_guest_tab_uid_v1';

export function isLocalAccountUid(uid: string): boolean {
  return uid.startsWith('guest') || uid.startsWith('id_');
}

export function getGuestTabUid(): string {
  try {
    // Allow explicit per-tab test overrides if pre-populated, otherwise persist across app restarts in localStorage
    const sessionOverride = sessionStorage.getItem(GUEST_TAB_UID_KEY);
    if (sessionOverride) {
      return sessionOverride;
    }
    let persistedId = localStorage.getItem(LOCAL_GUEST_UID_KEY);
    if (!persistedId) {
      persistedId = `guest_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(LOCAL_GUEST_UID_KEY, persistedId);
    }
    return persistedId;
  } catch {
    return 'guest_tab';
  }
}

export function getSavedActiveRoomId(): string | null {
  try {
    return localStorage.getItem(LOCAL_ACTIVE_ROOM_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveRoomId(roomId: string | null): void {
  try {
    if (roomId) {
      localStorage.setItem(LOCAL_ACTIVE_ROOM_ID_KEY, roomId);
    } else {
      localStorage.removeItem(LOCAL_ACTIVE_ROOM_ID_KEY);
    }
  } catch {
    // Ignore storage write error
  }
}

function normalizeGuestWalletRecord(uid: string, parsed?: Partial<PlayerWallet>): PlayerWallet {
  return {
    uid,
    serialId: typeof parsed?.serialId === 'number' ? parsed.serialId : undefined,
    displayName: parsed?.displayName || `খেলোয়াড়-${uid.slice(-3).toUpperCase()}`,
    coins: typeof parsed?.coins === 'number' ? Math.max(0, parsed.coins) : 100,
    usdCents: typeof parsed?.usdCents === 'number' ? Math.max(0, parsed.usdCents) : 0,
    freePasses: typeof parsed?.freePasses === 'number' ? Math.max(0, parsed.freePasses) : 0,
    wins: typeof parsed?.wins === 'number' ? Math.max(0, parsed.wins) : 0,
    missionsCompleted:
      typeof parsed?.missionsCompleted === 'number' ? Math.max(0, parsed.missionsCompleted) : 0,
    referralCode: parsed?.referralCode || deriveReferralCodeFromUid(uid),
    referredByUid: parsed?.referredByUid || undefined,
    referredByCode: parsed?.referredByCode || undefined,
    referralCount:
      typeof parsed?.referralCount === 'number' ? Math.max(0, parsed.referralCount) : 0,
    referralEarningsCoins:
      typeof parsed?.referralEarningsCoins === 'number'
        ? Math.max(0, parsed.referralEarningsCoins)
        : 0,
  };
}

function readGuestWalletsMap(): Record<string, PlayerWallet> {
  try {
    const raw = localStorage.getItem(LOCAL_WALLETS_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PlayerWallet>) : {};
  } catch {
    return {};
  }
}

export function getGuestWalletByUid(uid: string): PlayerWallet | null {
  const map = readGuestWalletsMap();
  if (map[uid]) {
    return normalizeGuestWalletRecord(uid, map[uid]);
  }
  try {
    const raw = localStorage.getItem(LOCAL_WALLET_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerWallet>;
      if (!parsed.uid || parsed.uid === uid) {
        return normalizeGuestWalletRecord(uid, parsed);
      }
    }
    if (isLocalAccountUid(uid)) {
      return normalizeGuestWalletRecord(uid);
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

export function getGuestWallet(): PlayerWallet {
  const tabUid = getGuestTabUid();
  let hasSessionOverride = false;
  try {
    hasSessionOverride = Boolean(sessionStorage.getItem(GUEST_TAB_UID_KEY));
  } catch {
    hasSessionOverride = false;
  }

  const map = readGuestWalletsMap();
  if (map[tabUid]) {
    return normalizeGuestWalletRecord(tabUid, map[tabUid]);
  }

  if (!hasSessionOverride) {
    try {
      const raw = localStorage.getItem(LOCAL_WALLET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerWallet>;
        return normalizeGuestWalletRecord(tabUid, parsed);
      }
    } catch {
      // Ignore storage read error
    }
  }
  return normalizeGuestWalletRecord(tabUid);
}

export function saveGuestWallet(wallet: PlayerWallet): void {
  try {
    const normalized = normalizeGuestWalletRecord(wallet.uid, wallet);
    const map = readGuestWalletsMap();
    map[wallet.uid] = normalized;
    localStorage.setItem(LOCAL_WALLETS_MAP_KEY, JSON.stringify(map));

    let hasSessionOverride = false;
    try {
      hasSessionOverride = Boolean(sessionStorage.getItem(GUEST_TAB_UID_KEY));
    } catch {
      hasSessionOverride = false;
    }
    if (!hasSessionOverride || wallet.uid === localStorage.getItem(LOCAL_GUEST_UID_KEY)) {
      localStorage.setItem(LOCAL_WALLET_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage write error
  }
}

function readLocalRooms(): GameRoomRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GameRoomRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalRooms(rooms: GameRoomRecord[]): void {
  try {
    localStorage.setItem(LOCAL_ROOMS_KEY, JSON.stringify(rooms));
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('ludo_mission_rooms_v1');
      bc.postMessage({ type: 'rooms_updated' });
      bc.close();
    }
  } catch {
    // Ignore storage write error
  }
}

function parseFirestoreRoom(id: string, data: Record<string, unknown>): GameRoomRecord {
  const playerCount = Number(data.playerCount) === 4 ? 4 : 2;
  return {
    id,
    roomCode: String(data.roomCode || ''),
    missionId: String(data.missionId || ''),
    missionTitle: String(data.missionTitle || ''),
    entryFee: Number(data.entryFee || 0),
    rewardCoins: Number(data.rewardCoins || 0),
    hostUid: String(data.hostUid || ''),
    hostName: String(data.hostName || ''),
    status: (data.status as GameRoomRecord['status']) || 'waiting',
    playerCount,
    participantUids: Array.isArray(data.participantUids)
      ? data.participantUids.map(String)
      : [],
    participantNames: Array.isArray(data.participantNames)
      ? data.participantNames.map(String)
      : [],
    scheduledStartAtMs: Number(data.scheduledStartAtMs || 0),
    currentTurnIndex: Number(data.currentTurnIndex || 0),
    diceValue: Number(data.diceValue || 0),
    hasRolled: Boolean(data.hasRolled),
    consecutiveSixes: Number(data.consecutiveSixes || 0),
    tokensFlat: Array.isArray(data.tokensFlat)
      ? data.tokensFlat.map(Number)
      : Array(16).fill(-1),
    capturesFlat: Array.isArray(data.capturesFlat)
      ? data.capturesFlat.map(Number)
      : [0, 0, 0, 0],
    stepsFlat: Array.isArray(data.stepsFlat) ? data.stepsFlat.map(Number) : [0, 0, 0, 0],
    lastEventMessage: String(data.lastEventMessage || 'অন্যান্য প্লেয়ারের জন্য অপেক্ষা করা হচ্ছে...'),
    winnerUid: data.winnerUid ? String(data.winnerUid) : undefined,
  };
}

export function subscribeActiveMissions(
  onUpdate: (missions: Mission[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'missions'), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snapshot) => {
      const remote: Mission[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          missionType: data.missionType as Mission['missionType'],
          targetCount: Number(data.targetCount || 1),
          entryFee: Number(data.entryFee || 0),
          rewardCoins: Number(data.rewardCoins || 10),
          playerCount: data.playerCount === 4 ? 4 : 2,
          presetRoomId: data.presetRoomId ? String(data.presetRoomId) : undefined,
          isActive: Boolean(data.isActive),
          isBuiltIn: false,
          createdBy: String(data.createdBy || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });

      onUpdate(remote);
    },
    (error) => {
      console.warn('Active missions subscription warning:', error);
      onUpdate([]);
    },
  );
}

/** Public real-time subscription of all waiting rooms so everyone sees joined player counts per mission */
export function subscribeWaitingRoomsPublic(
  onUpdate: (rooms: GameRoomRecord[]) => void,
): Unsubscribe {
  let remoteWaiting: GameRoomRecord[] = [];

  const emitCombined = () => {
    const localWaiting = readLocalRooms().filter((r) => r.status === 'waiting');
    const byId = new Map<string, GameRoomRecord>();
    remoteWaiting.forEach((r) => byId.set(r.id, r));
    localWaiting.forEach((r) => byId.set(r.id, r));
    onUpdate(Array.from(byId.values()));
  };

  const q = query(collection(db, 'rooms'), where('status', '==', 'waiting'));
  const unsubFirestore = onSnapshot(
    q,
    (snapshot) => {
      remoteWaiting = snapshot.docs.map((d) => parseFirestoreRoom(d.id, d.data()));
      emitCombined();
    },
    () => {
      emitCombined();
    },
  );

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    bc = new BroadcastChannel('ludo_mission_rooms_v1');
    bc.onmessage = () => emitCombined();
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_ROOMS_KEY) emitCombined();
  };
  window.addEventListener('storage', onStorage);
  emitCombined();

  return () => {
    unsubFirestore();
    window.removeEventListener('storage', onStorage);
    bc?.close();
  };
}

export function subscribeAllMissionsAdmin(
  onUpdate: (missions: Mission[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'missions'),
    (snapshot) => {
      const list: Mission[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          missionType: data.missionType as Mission['missionType'],
          targetCount: Number(data.targetCount || 1),
          entryFee: Number(data.entryFee || 0),
          rewardCoins: Number(data.rewardCoins || 10),
          playerCount: data.playerCount === 4 ? 4 : 2,
          presetRoomId: data.presetRoomId ? String(data.presetRoomId) : undefined,
          isActive: Boolean(data.isActive),
          isBuiltIn: false,
          createdBy: String(data.createdBy || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      } else {
        handleFirestoreError(error, OperationType.LIST, 'missions');
      }
    },
  );
}

export async function createMissionAdmin(
  adminUid: string,
  draft: MissionDraftInput,
): Promise<string> {
  const err = validateMissionDraft(draft);
  if (err) {
    throw new Error(err);
  }
  const payload: Record<string, unknown> = {
    title: draft.title.trim(),
    description: draft.description.trim(),
    missionType: draft.missionType,
    targetCount: Math.trunc(draft.targetCount),
    entryFee: Math.trunc(draft.entryFee),
    rewardCoins: Math.trunc(draft.rewardCoins),
    playerCount: draft.playerCount,
    isActive: true,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const cleanRoom = draft.presetRoomId ? normalizeRoomCode(draft.presetRoomId) : '';
  if (cleanRoom.length > 0) {
    payload.presetRoomId = cleanRoom;
  }

  try {
    const ref = await addDoc(collection(db, 'missions'), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'missions');
  }
}

export async function toggleMissionActiveAdmin(
  missionId: string,
  nextActive: boolean,
): Promise<void> {
  const path = `missions/${missionId}`;
  try {
    await updateDoc(doc(db, 'missions', missionId), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMissionAdmin(
  missionId: string,
  draft: MissionDraftInput,
): Promise<void> {
  const err = validateMissionDraft(draft);
  if (err) {
    throw new Error(err);
  }
  const path = `missions/${missionId}`;
  const cleanRoom = draft.presetRoomId ? normalizeRoomCode(draft.presetRoomId) : '';
  const payload: Record<string, unknown> = {
    title: draft.title.trim(),
    description: draft.description.trim(),
    missionType: draft.missionType,
    targetCount: Math.trunc(draft.targetCount),
    entryFee: Math.trunc(draft.entryFee),
    rewardCoins: Math.trunc(draft.rewardCoins),
    playerCount: draft.playerCount,
    presetRoomId: cleanRoom,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'missions', missionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMissionAdmin(missionId: string): Promise<void> {
  const path = `missions/${missionId}`;
  try {
    await deleteDoc(doc(db, 'missions', missionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadOrCreatePlayerWallet(
  uid: string,
  displayName: string,
): Promise<PlayerWallet> {
  const path = `players/${uid}`;
  const defaultRefCode = deriveReferralCodeFromUid(uid);
  try {
    const ref = doc(db, 'players', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid,
        displayName: String(data.displayName || displayName || 'খেলোয়াড়'),
        coins: Number(data.coins ?? 100),
        usdCents: Number(data.usdCents ?? 0),
        freePasses: Number(data.freePasses ?? 0),
        wins: Number(data.wins ?? 0),
        missionsCompleted: Number(data.missionsCompleted ?? 0),
        referralCode: data.referralCode ? String(data.referralCode) : defaultRefCode,
        referredByUid: data.referredByUid ? String(data.referredByUid) : undefined,
        referredByCode: data.referredByCode ? String(data.referredByCode) : undefined,
        referralCount: Number(data.referralCount ?? 0),
        referralEarningsCoins: Number(data.referralEarningsCoins ?? 0),
      };
    }

    const safeName = (displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';
    const initial: PlayerWallet = {
      uid,
      displayName: safeName,
      coins: 100,
      usdCents: 0,
      freePasses: 0,
      wins: 0,
      missionsCompleted: 0,
      referralCode: defaultRefCode,
      referralCount: 0,
      referralEarningsCoins: 0,
    };

    await setDoc(ref, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPlayerWalletToFirestore(wallet: PlayerWallet): Promise<void> {
  if (isLocalAccountUid(wallet.uid)) {
    saveGuestWallet(wallet);
    return;
  }
  const path = `players/${wallet.uid}`;
  try {
    await updateDoc(doc(db, 'players', wallet.uid), {
      displayName: wallet.displayName.slice(0, 50),
      coins: Math.max(0, Math.min(10000000, Math.trunc(wallet.coins))),
      freePasses: Math.max(0, Math.min(100, Math.trunc(wallet.freePasses))),
      wins: Math.max(0, Math.trunc(wallet.wins)),
      missionsCompleted: Math.max(0, Math.trunc(wallet.missionsCompleted)),
      referralCode: wallet.referralCode || deriveReferralCodeFromUid(wallet.uid),
      referralCount: Math.max(0, Math.trunc(wallet.referralCount ?? 0)),
      referralEarningsCoins: Math.max(0, Math.trunc(wallet.referralEarningsCoins ?? 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createOrJoinRoomFirestore(
  roomCode: string,
  mission: Mission,
  player: PlayerWallet,
  entryFeePaid: number,
  usedFreePass: boolean,
): Promise<GameRoomRecord> {
  const safeName = (player.displayName || 'খেলোয়াড়').trim().slice(0, 50) || 'খেলোয়াড়';
  const initialBoard = serializeGameStateToRoomFields(
    createInitialGameState(mission.playerCount, [safeName]),
  );

  // Guest / local ID account multi-tab local room sync fallback
  if (isLocalAccountUid(player.uid)) {
    const rooms = readLocalRooms();
    const existingIdx = rooms.findIndex(
      (r) =>
        r.status === 'waiting' &&
        (r.roomCode === roomCode || (r.missionId === mission.id && !roomCode)),
    );

    if (existingIdx !== -1) {
      const existing = rooms[existingIdx];
      const nextUids = existing.participantUids.includes(player.uid)
        ? existing.participantUids
        : [...existing.participantUids, player.uid].slice(0, existing.playerCount);
      const nextNames = existing.participantUids.includes(player.uid)
        ? existing.participantNames
        : [...existing.participantNames, safeName].slice(0, existing.playerCount);
      const isSeatFull = canRoomStartMatch(nextUids.length, existing.playerCount);

      const updated: GameRoomRecord = {
        ...existing,
        participantUids: nextUids,
        participantNames: nextNames,
        status: isSeatFull ? 'scheduled' : 'waiting',
        lastEventMessage: isSeatFull
          ? `সবাই (${nextUids.length}/${existing.playerCount}) জয়েন করেছে! এডমিন খেলার সময় নির্ধারণ করবেন।`
          : `${nextUids.length}/${existing.playerCount} প্লেয়ার জয়েন করেছে — আরও অপেক্ষা করা হচ্ছে।`,
      };
      rooms[existingIdx] = updated;
      writeLocalRooms(rooms);
      return updated;
    }

    const newRoom: GameRoomRecord = {
      id: `local-${roomCode}-${Date.now()}`,
      roomCode,
      missionId: mission.id,
      missionTitle: mission.title,
      entryFee: mission.entryFee,
      rewardCoins: mission.rewardCoins,
      hostUid: player.uid,
      hostName: safeName,
      status: 'waiting',
      playerCount: mission.playerCount,
      participantUids: [player.uid],
      participantNames: [safeName],
      scheduledStartAtMs: 0,
      ...initialBoard,
      lastEventMessage: `১/${mission.playerCount} প্লেয়ার জয়েন করেছে — পূর্ণ হলে এডমিন সময় নির্ধারণ করবেন।`,
    };
    writeLocalRooms([...rooms, newRoom]);
    return newRoom;
  }

  // Signed-in Firebase Firestore real-time multiplayer room
  try {
    const existingQ = query(
      collection(db, 'rooms'),
      where('missionId', '==', mission.id),
      where('status', '==', 'waiting'),
    );
    const snap = await getDocs(existingQ);

    const matchedDoc =
      snap.docs.find((d) => String(d.data().roomCode || '') === roomCode) || snap.docs[0];

    if (matchedDoc) {
      const existing = parseFirestoreRoom(matchedDoc.id, matchedDoc.data());
      const alreadyIn = existing.participantUids.includes(player.uid);
      const nextParticipants = alreadyIn
        ? existing.participantUids
        : [...existing.participantUids, player.uid].slice(0, existing.playerCount);
      const nextNames = alreadyIn
        ? existing.participantNames
        : [...existing.participantNames, safeName].slice(0, existing.playerCount);

      const isSeatFull = canRoomStartMatch(nextParticipants.length, existing.playerCount);
      const nextStatus: GameRoomRecord['status'] = isSeatFull ? 'scheduled' : 'waiting';
      const nextMessage = isSeatFull
        ? `সবাই (${nextParticipants.length}/${existing.playerCount}) জয়েন করেছে! এডমিন খেলার সময় নির্ধারণ করবেন।`
        : `${nextParticipants.length}/${existing.playerCount} প্লেয়ার জয়েন করেছে — আরও অপেক্ষা করা হচ্ছে।`;

      await updateDoc(doc(db, 'rooms', matchedDoc.id), {
        participantUids: nextParticipants,
        participantNames: nextNames,
        status: nextStatus,
        lastEventMessage: nextMessage,
        updatedAt: serverTimestamp(),
      });

      if (!alreadyIn) {
        await addDoc(collection(db, 'rooms', matchedDoc.id, 'entries'), {
          uid: player.uid,
          playerName: safeName,
          missionId: mission.id,
          entryFeePaid,
          usedFreePass,
          joinedAt: serverTimestamp(),
        });
      }

      return {
        ...existing,
        participantUids: nextParticipants,
        participantNames: nextNames,
        status: nextStatus,
        lastEventMessage: nextMessage,
      };
    }

    const waitMessage = `১/${mission.playerCount} প্লেয়ার জয়েন করেছে — পূর্ণ হলে এডমিন সময় নির্ধারণ করবেন।`;
    const roomPayload = {
      roomCode,
      missionId: mission.id,
      missionTitle: mission.title.slice(0, 80),
      entryFee: mission.entryFee,
      rewardCoins: mission.rewardCoins,
      hostUid: player.uid,
      hostName: safeName,
      status: 'waiting' as const,
      playerCount: mission.playerCount,
      participantUids: [player.uid],
      participantNames: [safeName],
      scheduledStartAtMs: 0,
      ...initialBoard,
      lastEventMessage: waitMessage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const roomRef = await addDoc(collection(db, 'rooms'), roomPayload);

    await addDoc(collection(db, 'rooms', roomRef.id, 'entries'), {
      uid: player.uid,
      playerName: safeName,
      missionId: mission.id,
      entryFeePaid,
      usedFreePass,
      joinedAt: serverTimestamp(),
    });

    return {
      id: roomRef.id,
      roomCode,
      missionId: mission.id,
      missionTitle: mission.title,
      entryFee: mission.entryFee,
      rewardCoins: mission.rewardCoins,
      hostUid: player.uid,
      hostName: safeName,
      status: 'waiting',
      playerCount: mission.playerCount,
      participantUids: [player.uid],
      participantNames: [safeName],
      scheduledStartAtMs: 0,
      ...initialBoard,
      lastEventMessage: waitMessage,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rooms');
  }
}

export function subscribeRoomById(
  roomId: string,
  onUpdate: (room: GameRoomRecord | null) => void,
): Unsubscribe {
  if (roomId.startsWith('local-')) {
    const emitLocal = () => {
      const found = readLocalRooms().find((r) => r.id === roomId) || null;
      onUpdate(found);
    };
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('ludo_mission_rooms_v1');
      bc.onmessage = () => emitLocal();
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_ROOMS_KEY) emitLocal();
    };
    window.addEventListener('storage', onStorage);
    emitLocal();
    return () => {
      window.removeEventListener('storage', onStorage);
      bc?.close();
    };
  }

  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(parseFirestoreRoom(snap.id, snap.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `rooms/${roomId}`);
    },
  );
}

export async function syncBoardStateToRoom(
  roomId: string,
  nextState: LudoGameState,
  winnerUid?: string,
): Promise<void> {
  const serialized = serializeGameStateToRoomFields(nextState);
  const nextStatus: GameRoomRecord['status'] = winnerUid ? 'finished' : 'playing';

  if (roomId.startsWith('local-')) {
    const rooms = readLocalRooms();
    const idx = rooms.findIndex((r) => r.id === roomId);
    if (idx !== -1) {
      rooms[idx] = {
        ...rooms[idx],
        ...serialized,
        status: nextStatus,
        ...(winnerUid ? { winnerUid } : {}),
      };
      writeLocalRooms(rooms);
    }
    return;
  }

  const path = `rooms/${roomId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      ...serialized,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (winnerUid) {
      updatePayload.winnerUid = winnerUid;
    }
    await updateDoc(doc(db, 'rooms', roomId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveWaitingRoom(room: GameRoomRecord): Promise<void> {
  if (room.status !== 'waiting') return;

  if (room.id.startsWith('local-')) {
    const rooms = readLocalRooms().map((r) =>
      r.id === room.id ? { ...r, status: 'finished' as const } : r,
    );
    writeLocalRooms(rooms);
    return;
  }

  const path = `rooms/${room.id}`;
  try {
    await updateDoc(doc(db, 'rooms', room.id), {
      status: 'finished',
      lastEventMessage: 'অপেক্ষমান রুম বাতিল করা হয়েছে।',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserMyRooms(
  uid: string,
  onUpdate: (rooms: GameRoomRecord[]) => void,
): Unsubscribe {
  if (isLocalAccountUid(uid)) {
    const emitLocal = () => {
      const list = readLocalRooms().filter(
        (r) => r.participantUids.includes(uid) && r.status !== 'finished',
      );
      onUpdate(list);
    };
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('ludo_mission_rooms_v1');
      bc.onmessage = () => emitLocal();
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_ROOMS_KEY) emitLocal();
    };
    window.addEventListener('storage', onStorage);
    emitLocal();
    return () => {
      window.removeEventListener('storage', onStorage);
      bc?.close();
    };
  }

  const q = query(collection(db, 'rooms'), where('participantUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => parseFirestoreRoom(d.id, d.data()))
        .filter((r) => r.status !== 'finished');
      onUpdate(list);
    },
    (error) => {
      console.warn('User rooms subscription warning:', error);
    },
  );
}

/** Direct lookup of an already-joined active room to strictly guarantee zero double entry charges */
export async function findActiveRoomForUser(
  uid: string,
  missionId: string,
  roomCode?: string,
): Promise<GameRoomRecord | null> {
  if (!uid) return null;
  if (isLocalAccountUid(uid)) {
    return findUserActiveRoom(readLocalRooms(), uid, missionId, roomCode);
  }
  try {
    const q = query(collection(db, 'rooms'), where('participantUids', 'array-contains', uid));
    const snap = await getDocs(q);
    const rooms = snap.docs.map((d) => parseFirestoreRoom(d.id, d.data()));
    return findUserActiveRoom(rooms, uid, missionId, roomCode);
  } catch {
    return null;
  }
}

export async function scheduleRoomMatchAdmin(
  room: GameRoomRecord,
  scheduledStartAtMs: number,
  customRoomCode?: string,
): Promise<void> {
  const nextCode = customRoomCode ? normalizeRoomCode(customRoomCode) : room.roomCode;
  if (!isValidRoomCode(nextCode)) {
    throw new Error('রুম আইডি ৪ থেকে ২০ অক্ষরের হতে হবে (যেমন: LUDO-4829)।');
  }
  if (!Number.isFinite(scheduledStartAtMs) || scheduledStartAtMs <= 0) {
    throw new Error('অনুগ্রহ করে খেলার সঠিক সময় নির্ধারণ করুন।');
  }

  const timeLabel = new Date(scheduledStartAtMs).toLocaleTimeString('bn-BD', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const msg = `এডমিন ম্যাচের সময় নির্ধারণ করেছেন (${timeLabel})। শুরুর ৫ মিনিট আগে রুম আইডি দেখা যাবে।`;

  if (room.id.startsWith('local-')) {
    const rooms = readLocalRooms().map((r) =>
      r.id === room.id
        ? {
            ...r,
            roomCode: nextCode,
            scheduledStartAtMs: Math.trunc(scheduledStartAtMs),
            status: 'scheduled' as const,
            lastEventMessage: msg,
          }
        : r,
    );
    writeLocalRooms(rooms);
    return;
  }

  const path = `rooms/${room.id}`;
  try {
    await updateDoc(doc(db, 'rooms', room.id), {
      roomCode: nextCode,
      scheduledStartAtMs: Math.trunc(scheduledStartAtMs),
      status: 'scheduled',
      lastEventMessage: msg,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function startScheduledMatchNow(room: GameRoomRecord): Promise<void> {
  if (room.status === 'playing' || room.status === 'finished') return;
  const msg = 'নির্ধারিত সময় শুরু হয়েছে! লুডু ম্যাচ চালু।';

  if (room.id.startsWith('local-')) {
    const rooms = readLocalRooms().map((r) =>
      r.id === room.id ? { ...r, status: 'playing' as const, lastEventMessage: msg } : r,
    );
    writeLocalRooms(rooms);
    return;
  }

  const path = `rooms/${room.id}`;
  try {
    await updateDoc(doc(db, 'rooms', room.id), {
      status: 'playing',
      lastEventMessage: msg,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Scheduled match transition deferred/completed by peer:', error);
  }
}

export function subscribeWaitingRoomsAdmin(
  onUpdate: (rooms: GameRoomRecord[]) => void,
): Unsubscribe {
  let remoteRooms: GameRoomRecord[] = [];
  const emitCombined = () => {
    const byId = new Map<string, GameRoomRecord>();
    remoteRooms.forEach((r) => byId.set(r.id, r));
    readLocalRooms().forEach((r) => byId.set(r.id, r));
    onUpdate(Array.from(byId.values()));
  };

  const unsubFirestore = onSnapshot(
    collection(db, 'rooms'),
    (snapshot) => {
      remoteRooms = snapshot.docs.map((d) => parseFirestoreRoom(d.id, d.data()));
      emitCombined();
    },
    (error) => {
      console.warn('Rooms admin listener error:', error);
      emitCombined();
    },
  );

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    bc = new BroadcastChannel('ludo_mission_rooms_v1');
    bc.onmessage = () => emitCombined();
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_ROOMS_KEY) emitCombined();
  };
  window.addEventListener('storage', onStorage);
  emitCombined();

  return () => {
    unsubFirestore();
    window.removeEventListener('storage', onStorage);
    bc?.close();
  };
}

export async function deleteRoomAdmin(roomId: string): Promise<void> {
  if (roomId.startsWith('local-')) {
    const remaining = readLocalRooms().filter((r) => r.id !== roomId);
    writeLocalRooms(remaining);
    if (getSavedActiveRoomId() === roomId) {
      saveActiveRoomId(null);
    }
    return;
  }

  const path = `rooms/${roomId}`;
  try {
    const entriesSnap = await getDocs(collection(db, 'rooms', roomId, 'entries'));
    const batch = writeBatch(db);
    entriesSnap.docs.forEach((entryDoc) => {
      batch.delete(entryDoc.ref);
    });
    batch.delete(doc(db, 'rooms', roomId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function clearLocalRoomsCache(): void {
  writeLocalRooms([]);
  saveActiveRoomId(null);
}

export async function clearAllRoomsDataAdmin(): Promise<{ deletedRooms: number }> {
  // Always clear local cached rooms and active session pointer
  clearLocalRoomsCache();

  let deletedRooms = 0;
  try {
    const roomsSnap = await getDocs(collection(db, 'rooms'));
    const refsToDelete = [];

    for (const roomDoc of roomsSnap.docs) {
      const entriesSnap = await getDocs(collection(db, 'rooms', roomDoc.id, 'entries'));
      entriesSnap.docs.forEach((entryDoc) => refsToDelete.push(entryDoc.ref));
      refsToDelete.push(roomDoc.ref);
      deletedRooms += 1;
    }

    // Commit in batches of <= 400 to stay comfortably under Firestore's 500-op batch limit
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      refsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    return { deletedRooms };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'rooms');
  }
}

export async function clearAllMissionsAndRoomsAdmin(): Promise<{
  deletedMissions: number;
  deletedRooms: number;
}> {
  const { deletedRooms } = await clearAllRoomsDataAdmin();

  let deletedMissions = 0;
  try {
    const missionsSnap = await getDocs(collection(db, 'missions'));
    const missionRefs = missionsSnap.docs.map((d) => d.ref);
    deletedMissions = missionRefs.length;

    for (let i = 0; i < missionRefs.length; i += 400) {
      const batch = writeBatch(db);
      missionRefs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    return { deletedMissions, deletedRooms };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'missions');
  }
}

