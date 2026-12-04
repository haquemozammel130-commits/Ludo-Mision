import { collection, getDocs, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/client';
import { clearAllMissionsAndRoomsAdmin, clearAllRoomsDataAdmin } from './missionService';
import { clearAllWalletTransactionsAdmin, stampWalletResetTimestampAdmin } from './walletService';
import {
  clearLocalUserAppData,
  saveLastAppliedRemoteDataResetMs,
  saveLastAppliedRemoteRoomsResetMs,
} from '../utils/appDataReset';

async function deleteCollectionInBatches(collectionName: string): Promise<number> {
  try {
    const snap = await getDocs(collection(db, collectionName));
    const refs = snap.docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    return refs.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, collectionName);
  }
}

export async function resetAllRoomsWithBroadcastAdmin(
  adminUid: string,
): Promise<{ deletedRooms: number }> {
  const res = await clearAllRoomsDataAdmin();
  const ts = await stampWalletResetTimestampAdmin(adminUid, 'rooms');
  saveLastAppliedRemoteRoomsResetMs(ts);
  return res;
}

export async function resetAllMissionsAndRoomsWithBroadcastAdmin(
  adminUid: string,
): Promise<{ deletedMissions: number; deletedRooms: number }> {
  const res = await clearAllMissionsAndRoomsAdmin();
  const ts = await stampWalletResetTimestampAdmin(adminUid, 'rooms');
  saveLastAppliedRemoteRoomsResetMs(ts);
  return res;
}

export interface FullAppResetSummary {
  deletedMissions: number;
  deletedRooms: number;
  deletedTransactions: number;
  deletedPlayers: number;
  deletedReferrals: number;
}

/**
 * Full platform + User App wipe triggered by admin:
 * 1) Deletes rooms, entries, missions, walletTransactions, players, referrals, commissions, referralCodes in Firestore
 * 2) Stamps remote dataResetAtMs in settings/walletConfig so every connected User App device clears its localStorage, sessionStorage & PWA cache
 */
export async function clearAllFullUserAppDataAdmin(
  adminUid: string,
): Promise<FullAppResetSummary> {
  const { deletedMissions, deletedRooms } = await clearAllMissionsAndRoomsAdmin();
  const deletedTransactions = await clearAllWalletTransactionsAdmin();
  const deletedPlayers = await deleteCollectionInBatches('players');
  const deletedRefs = await deleteCollectionInBatches('referrals');
  const deletedComms = await deleteCollectionInBatches('referralCommissions');
  await deleteCollectionInBatches('referralCodes');

  const ts = await stampWalletResetTimestampAdmin(adminUid, 'all');
  await clearLocalUserAppData({
    preserveRemoteMarkers: true,
    remoteDataResetAtMs: ts,
    remoteRoomsResetAtMs: ts,
  });
  saveLastAppliedRemoteDataResetMs(ts);
  saveLastAppliedRemoteRoomsResetMs(ts);

  return {
    deletedMissions,
    deletedRooms,
    deletedTransactions,
    deletedPlayers,
    deletedReferrals: deletedRefs + deletedComms,
  };
}
