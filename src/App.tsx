import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase/client';
import { ErrorBoundary } from './firebase/ErrorBoundary';
import { useOnlineStatus, usePWAInstall, usePWAUpdate } from './hooks/usePWAInstall';
import {
  clearLocalRoomsCache,
  createOrJoinRoomFirestore,
  findActiveRoomForUser,
  getGuestWallet,
  getGuestWalletByUid,
  getSavedActiveRoomId,
  isLocalAccountUid,
  leaveWaitingRoom,
  loadOrCreatePlayerWallet,
  saveActiveRoomId,
  saveGuestWallet,
  startScheduledMatchNow,
  subscribeActiveMissions,
  subscribeRoomById,
  subscribeUserMyRooms,
  subscribeWaitingRoomsPublic,
  syncBoardStateToRoom,
  syncPlayerWalletToFirestore,
} from './services/missionService';
import { getActiveIdAccount, logoutIdAccount } from './services/idAccountService';
import { formatSerialIdBadge, resolveInitialAuthEntry } from './game/idAccountLogic';
import {
  subscribeSignedInPlayerWallet,
  subscribeUserWalletTransactions,
  subscribeWalletConfig,
  submitUsdtDeposit,
  submitUsdtWithdrawal,
  transferUsdToCoins,
} from './services/walletService';
import {
  capturePendingReferralFromUrl,
  claimReferralCode,
  clearPendingReferralCode,
  ensurePlayerReferralCode,
  getPendingReferralCode,
  recordMissionEntryCommission,
  subscribeUserReferralData,
  type UserReferralSnapshot,
} from './services/referralService';
import { DEFAULT_WALLET_CONFIG } from './game/walletCalculator';
import {
  findUserActiveRoom,
  generateRoomCode,
  resolveEntryPayment,
} from './game/missionEvaluator';
import {
  clearLocalUserAppData,
  getLastAppliedRemoteDataResetMs,
  getLastAppliedRemoteRoomsResetMs,
  saveLastAppliedRemoteDataResetMs,
  saveLastAppliedRemoteRoomsResetMs,
  shouldApplyRemoteDataReset,
} from './utils/appDataReset';
import { UserLobby } from './components/UserLobby';
import { GamePlayShell } from './components/GamePlayShell';
import { RoomJoinModal } from './components/RoomJoinModal';
import { PWAInstallModal } from './components/PWAInstallModal';
import { AdminControlPanel } from './components/AdminControlPanel';
import { WalletModal, type WalletTab } from './components/WalletModal';
import { ReferralModal } from './components/ReferralModal';
import { AuthIdModal, type AuthIdTab } from './components/AuthIdModal';
import type {
  GameRoomRecord,
  LocalIdAccount,
  LudoGameState,
  Mission,
  PlayerWallet,
  UsdtNetwork,
  WalletConfig,
  WalletTransaction,
} from './types/ludo';

function checkInitialAdminHash(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return window.location.hash === '#admin' || params.get('admin') === '1';
}

function cleanAuthParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['ref', 'referral', 'r', 'login', 'register']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    const hashClean = url.hash.replace(/^#/, '');
    if (hashClean && (hashClean.includes('ref=') || hashClean.includes('referral=') || hashClean.includes('r='))) {
      url.hash = '';
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // Ignore history API errors
  }
}

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [activeIdAccount, setActiveIdAccount] = useState<LocalIdAccount | null>(() =>
    getActiveIdAccount(),
  );
  const [missions, setMissions] = useState<Mission[]>([]);
  const [waitingRooms, setWaitingRooms] = useState<GameRoomRecord[]>([]);
  const [myRooms, setMyRooms] = useState<GameRoomRecord[]>([]);
  const [wallet, setWallet] = useState<PlayerWallet>(() => {
    const idAcc = getActiveIdAccount();
    if (idAcc) {
      const stored = getGuestWalletByUid(idAcc.uid);
      if (stored) {
        return { ...stored, serialId: idAcc.serialId, displayName: stored.displayName || idAcc.displayName };
      }
    }
    return getGuestWallet();
  });
  const [walletConfig, setWalletConfig] = useState<WalletConfig>(DEFAULT_WALLET_CONFIG);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);

  const [pendingJoin, setPendingJoin] = useState<{
    mission: Mission;
    roomCode?: string;
  } | null>(null);

  const [activeSession, setActiveSession] = useState<{
    mission: Mission;
    room: GameRoomRecord;
  } | null>(null);

  const [showAdminPanel, setShowAdminPanel] = useState<boolean>(checkInitialAdminHash);
  const [showInstallModal, setShowInstallModal] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('install') === '1';
  });
  const [initialAuthEntry] = useState(() => {
    if (typeof window === 'undefined') {
      return { open: false, tab: 'login' as AuthIdTab, capturedReferralCode: null };
    }
    const resolved = resolveInitialAuthEntry({
      search: window.location.search,
      hash: window.location.hash,
      hasActiveIdSession: Boolean(getActiveIdAccount()),
    });
    if (resolved.capturedReferralCode) {
      capturePendingReferralFromUrl();
    }
    return resolved;
  });
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(initialAuthEntry.open);
  const [authModalTab, setAuthModalTab] = useState<AuthIdTab>(initialAuthEntry.tab);
  const keepAuthOpenForExplicitLinkRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      Boolean(
        initialAuthEntry.capturedReferralCode ||
          new URLSearchParams(window.location.search).get('login') === '1' ||
          new URLSearchParams(window.location.search).get('register') === '1',
      ),
  );
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletModalTab, setWalletModalTab] = useState<WalletTab>('deposit');
  const [referralModalOpen, setReferralModalOpen] = useState(false);
  const [referralData, setReferralData] = useState<UserReferralSnapshot>({
    referrals: [],
    commissions: [],
  });
  const [referralToast, setReferralToast] = useState<string | null>(null);

  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const {
    needRefresh,
    isChecking: isCheckingUpdate,
    checkForUpdate,
    applyUpdate,
  } = usePWAUpdate();
  const isOnline = useOnlineStatus();

  // Sync body state for title vs admin
  useEffect(() => {
    if (!activeSession && !showAdminPanel) {
      document.body.dataset.state = 'title';
    } else if (showAdminPanel) {
      document.body.dataset.state = 'admin';
    }
  }, [activeSession, showAdminPanel]);

  // Listen to URL hash / Ctrl+Shift+A for hidden Admin Control Panel
  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        setShowAdminPanel(true);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setShowAdminPanel((prev) => !prev);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Subscribe to active missions, public waiting rooms, and USDT wallet config
  useEffect(() => {
    const unsubMissions = subscribeActiveMissions(setMissions);
    const unsubWaiting = subscribeWaitingRoomsPublic(setWaitingRooms);
    const unsubCfg = subscribeWalletConfig(setWalletConfig);
    return () => {
      unsubMissions();
      unsubWaiting();
      unsubCfg();
    };
  }, []);

  const handleClearUserAppData = useCallback(
    async (options?: {
      remoteDataResetAtMs?: number;
      remoteRoomsResetAtMs?: number;
      reasonToast?: string;
    }) => {
      await clearLocalUserAppData({
        preserveRemoteMarkers: true,
        remoteDataResetAtMs: options?.remoteDataResetAtMs,
        remoteRoomsResetAtMs: options?.remoteRoomsResetAtMs,
      });
      if (auth.currentUser) {
        try {
          await signOut(auth);
        } catch {
          // Ignore sign-out errors during reset
        }
      }
      setUser(null);
      setActiveIdAccount(null);
      setActiveSession(null);
      setPendingJoin(null);
      setMyRooms([]);
      setWalletTransactions([]);
      setReferralData({ referrals: [], commissions: [] });
      setWallet(getGuestWallet());
      cleanAuthParamsFromUrl();
      setReferralToast(
        options?.reasonToast ||
          'ইউজার অ্যাপের সব ডাটা, সেভ করা একাউন্ট, রুম ও ক্যাশ সফলভাবে ক্লিয়ার করা হয়েছে।',
      );
    },
    [],
  );

  // Sync Admin remote reset markers so every User App clears stale localStorage/rooms/caches
  useEffect(() => {
    const remoteDataResetAtMs = walletConfig.dataResetAtMs;
    const remoteRoomsResetAtMs = walletConfig.roomsResetAtMs;

    if (shouldApplyRemoteDataReset(remoteDataResetAtMs, getLastAppliedRemoteDataResetMs())) {
      const ts = Number(remoteDataResetAtMs);
      saveLastAppliedRemoteDataResetMs(ts);
      if (remoteRoomsResetAtMs) {
        saveLastAppliedRemoteRoomsResetMs(remoteRoomsResetAtMs);
      }
      void handleClearUserAppData({
        remoteDataResetAtMs: ts,
        remoteRoomsResetAtMs: remoteRoomsResetAtMs || ts,
        reasonToast: 'এডমিন কর্তৃক অ্যাপের সব ডাটা রিসেট করা হয়েছে।',
      });
      return;
    }

    if (shouldApplyRemoteDataReset(remoteRoomsResetAtMs, getLastAppliedRemoteRoomsResetMs())) {
      const ts = Number(remoteRoomsResetAtMs);
      saveLastAppliedRemoteRoomsResetMs(ts);
      clearLocalRoomsCache();
      setActiveSession(null);
      setMyRooms([]);
    }
  }, [walletConfig.dataResetAtMs, walletConfig.roomsResetAtMs, handleClearUserAppData]);

  // Subscribe to live active room document when inside waiting room or match
  useEffect(() => {
    if (!activeSession) return;
    const roomId = activeSession.room.id;
    const unsub = subscribeRoomById(roomId, (updatedRoom) => {
      if (!updatedRoom) {
        saveActiveRoomId(null);
        setActiveSession(null);
        return;
      }
      setActiveSession((prev) => {
        if (!prev || prev.room.id !== updatedRoom.id) return prev;
        return { ...prev, room: updatedRoom };
      });
    });
    return () => unsub();
  }, [activeSession?.room.id]);

  // Subscribe to Firebase Auth & live player wallet + transaction history
  useEffect(() => {
    let unsubPlayerWallet: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (unsubPlayerWallet) {
        unsubPlayerWallet();
        unsubPlayerWallet = null;
      }
      if (firebaseUser) {
        if (keepAuthOpenForExplicitLinkRef.current) {
          keepAuthOpenForExplicitLinkRef.current = false;
        } else {
          setAuthModalOpen(false);
        }
        void loadOrCreatePlayerWallet(
          firebaseUser.uid,
          firebaseUser.displayName || 'খেলোয়াড়',
        ).then((loaded) => {
          setWallet(loaded);
          unsubPlayerWallet = subscribeSignedInPlayerWallet(firebaseUser.uid, setWallet);
        });
      } else {
        const idAcc = getActiveIdAccount();
        setActiveIdAccount(idAcc);
        if (idAcc) {
          const idWallet = getGuestWalletByUid(idAcc.uid);
          if (idWallet) {
            setWallet({
              ...idWallet,
              serialId: idAcc.serialId,
              displayName: idWallet.displayName || idAcc.displayName,
            });
            return;
          }
        }
        setWallet(getGuestWallet());
      }
    });
    return () => {
      unsubAuth();
      unsubPlayerWallet?.();
    };
  }, []);

  // Capture ?ref=CODE from URL immediately on initial load
  useEffect(() => {
    capturePendingReferralFromUrl();
  }, []);

  useEffect(() => {
    const unsubTx = subscribeUserWalletTransactions(wallet.uid, setWalletTransactions);
    const unsubRooms = subscribeUserMyRooms(wallet.uid, setMyRooms);
    const unsubRefs = subscribeUserReferralData(
      wallet.uid,
      setReferralData,
      (addedCoins, updatedLocalWallet) => {
        if (updatedLocalWallet) {
          setWallet(updatedLocalWallet);
        }
        if (addedCoins > 0) {
          setReferralToast(`নতুন রেফারেল কমিশন! +${addedCoins} কয়েন আপনার ওয়ালেটে যুক্ত হয়েছে।`);
        }
      },
    );
    return () => {
      unsubTx();
      unsubRooms();
      unsubRefs();
    };
  }, [wallet.uid]);

  // Register player's own referral code and auto-apply any captured ?ref= link once active in lobby
  useEffect(() => {
    if (!wallet.uid || authModalOpen) return;
    let cancelled = false;
    void ensurePlayerReferralCode(wallet).then((code) => {
      if (cancelled) return;
      if (wallet.referralCode !== code) {
        setWallet((prev) => (prev.uid === wallet.uid ? { ...prev, referralCode: code } : prev));
      }

      const pendingCode = getPendingReferralCode();
      if (!pendingCode || wallet.referredByUid) {
        if (wallet.referredByUid && pendingCode) {
          clearPendingReferralCode();
        }
        return;
      }

      void claimReferralCode(
        { ...wallet, referralCode: code },
        pendingCode,
        walletConfig,
      )
        .then(({ updatedWallet, referrerName, bonusCoins }) => {
          if (cancelled) return;
          setWallet(updatedWallet);
          setReferralToast(
            `${referrerName}-এর রেফারেল লিংকে যুক্ত হওয়ায় +${bonusCoins} কয়েন বোনাস পেয়েছেন!`,
          );
        })
        .catch(() => {
          clearPendingReferralCode();
        });
    });
    return () => {
      cancelled = true;
    };
  }, [wallet.uid, wallet.referredByUid, walletConfig, authModalOpen]);

  useEffect(() => {
    if (!referralToast) return;
    const t = window.setTimeout(() => setReferralToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [referralToast]);

  const handleSignInGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const handleOpenAuthModal = useCallback((tab: AuthIdTab = 'login') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const handleIdAuthSuccess = useCallback(
    (result: {
      account: LocalIdAccount;
      wallet: PlayerWallet;
      isNewRegistration: boolean;
      referralBonusCoins?: number;
      referrerName?: string;
    }) => {
      saveActiveRoomId(null);
      setActiveSession(null);
      setActiveIdAccount(result.account);
      setWallet(result.wallet);
      keepAuthOpenForExplicitLinkRef.current = false;
      cleanAuthParamsFromUrl();
      setAuthModalOpen(false);
      const badge = formatSerialIdBadge(result.account.serialId);
      if (result.isNewRegistration) {
        const bonusNote =
          result.referralBonusCoins && result.referralBonusCoins > 0
            ? ` ও +${result.referralBonusCoins} রেফারেল বোনাস কয়েন`
            : '';
        setReferralToast(
          `নতুন একাউন্ট তৈরি হয়েছে! আপনার সিরিয়াল আইডি: ${badge}${bonusNote}।`,
        );
      } else {
        setReferralToast(`স্বাগতম ${result.account.displayName} (${badge}) — আইডি লগইন সম্পন্ন।`);
      }
    },
    [],
  );

  const handleSignOut = useCallback(async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    logoutIdAccount();
    setActiveIdAccount(null);
    saveActiveRoomId(null);
    setActiveSession(null);
    setWallet(getGuestWallet());
    setAuthModalTab('login');
    setAuthModalOpen(true);
    setReferralToast('সফলভাবে লগআউট সম্পন্ন হয়েছে।');
  }, []);

  const handleOpenExistingRoom = useCallback(
    (room: GameRoomRecord) => {
      const matchedMission =
        missions.find((m) => m.id === room.missionId) || {
          id: room.missionId,
          title: room.missionTitle,
          description: `${room.playerCount} প্লেয়ার লুডু মিশন · পুরস্কার +${room.rewardCoins} কয়েন`,
          missionType: 'first_home_token' as const,
          targetCount: 1,
          entryFee: room.entryFee,
          rewardCoins: room.rewardCoins,
          playerCount: room.playerCount,
          isActive: true,
          createdBy: 'system',
        };
      saveActiveRoomId(room.id);
      setActiveSession({ mission: matchedMission, room });
    },
    [missions],
  );

  // Auto-restore active room session if the user closed & reopened the app while joined in a match
  useEffect(() => {
    if (activeSession || myRooms.length === 0) return;
    const savedRoomId = getSavedActiveRoomId();
    if (!savedRoomId) return;
    const matchingRoom = myRooms.find((r) => r.id === savedRoomId && r.status !== 'finished');
    if (matchingRoom) {
      handleOpenExistingRoom(matchingRoom);
    } else {
      saveActiveRoomId(null);
    }
  }, [activeSession, myRooms, handleOpenExistingRoom]);

  const handleExitToLobby = useCallback(() => {
    saveActiveRoomId(null);
    setActiveSession(null);
  }, []);

  const handleSelectMissionOrReenter = useCallback(
    (mission: Mission, roomCode?: string) => {
      const existingJoined = findUserActiveRoom(myRooms, wallet.uid, mission.id, roomCode);
      if (existingJoined) {
        handleOpenExistingRoom(existingJoined);
        return;
      }
      setPendingJoin({ mission, roomCode });
    },
    [myRooms, wallet.uid, handleOpenExistingRoom],
  );

  const handleConfirmJoin = useCallback(
    async ({
      mission,
      roomCode,
      preferFreePass,
    }: {
      mission: Mission;
      roomCode: string;
      preferFreePass: boolean;
    }) => {
      // Zero-second-entry guard: if player already joined this mission/room, reopen directly without charging again
      const alreadyJoined =
        findUserActiveRoom(myRooms, wallet.uid, mission.id, roomCode) ||
        (await findActiveRoomForUser(wallet.uid, mission.id, roomCode));
      if (alreadyJoined) {
        setPendingJoin(null);
        handleOpenExistingRoom(alreadyJoined);
        return;
      }

      const payment = resolveEntryPayment(wallet, mission, preferFreePass);
      if (!payment.allowed) {
        throw new Error(payment.reason || 'অপর্যাপ্ত কয়েন। অনুগ্রহ করে ডিপোজিট বা ব্যালেন্স ট্রান্সফার করুন।');
      }

      const updatedWallet: PlayerWallet = {
        ...wallet,
        coins: payment.nextCoins,
        freePasses: payment.nextFreePasses,
      };
      setWallet(updatedWallet);
      await syncPlayerWalletToFirestore(updatedWallet);
      const room = await createOrJoinRoomFirestore(
        roomCode,
        mission,
        updatedWallet,
        payment.entryFeePaid,
        payment.usedFreePass,
      );

      if (payment.entryFeePaid > 0 && updatedWallet.referredByUid) {
        void recordMissionEntryCommission(updatedWallet, payment.entryFeePaid, walletConfig);
      }

      setPendingJoin(null);
      saveActiveRoomId(room.id);
      setActiveSession({ mission, room });
    },
    [wallet, walletConfig, myRooms, handleOpenExistingRoom],
  );

  const handleQuickStart = useCallback(() => {
    if (myRooms.length > 0) {
      const activeRoom = myRooms.find((r) => r.status !== 'finished');
      if (activeRoom) {
        handleOpenExistingRoom(activeRoom);
        return;
      }
    }
    const starter = missions[0];
    if (!starter) {
      setReferralToast('এখনো এডমিন কোনো সক্রিয় মিশন যোগ করেননি। নতুন মিশন এলে এখানে দেখতে পাবেন।');
      return;
    }
    const existingWaiting = waitingRooms.find(
      (r) => r.missionId === starter.id && r.status === 'waiting',
    );
    setPendingJoin({
      mission: starter,
      roomCode: existingWaiting?.roomCode || starter.presetRoomId || generateRoomCode(),
    });
  }, [missions, waitingRooms, myRooms, handleOpenExistingRoom]);

  const handleMissionComplete = useCallback((mission: Mission) => {
    setWallet((prev) => {
      const next: PlayerWallet = {
        ...prev,
        coins: prev.coins + mission.rewardCoins,
        wins: prev.wins + 1,
        missionsCompleted: prev.missionsCompleted + 1,
      };
      if (isLocalAccountUid(next.uid)) {
        saveGuestWallet(next);
      } else {
        void syncPlayerWalletToFirestore(next);
      }
      return next;
    });
  }, []);

  const handleSyncBoardMove = useCallback(
    (roomId: string, nextState: LudoGameState, winnerUid?: string) => {
      void syncBoardStateToRoom(roomId, nextState, winnerUid);
    },
    [],
  );

  const handleChangeInGameRoomCode = useCallback(
    (newRoomCode: string) => {
      if (!activeSession) return;
      void createOrJoinRoomFirestore(
        newRoomCode,
        activeSession.mission,
        wallet,
        0,
        false,
      ).then((joinedRoom) => {
        setActiveSession((prev) => (prev ? { ...prev, room: joinedRoom } : prev));
      });
    },
    [activeSession, wallet],
  );

  const handleLeaveWaitingRoom = useCallback(async (room: GameRoomRecord) => {
    await leaveWaitingRoom(room);
    saveActiveRoomId(null);
    setActiveSession(null);
  }, []);

  const handleOpenWalletModal = useCallback((tab: WalletTab = 'deposit') => {
    setWalletModalTab(tab);
    setWalletModalOpen(true);
  }, []);

  const handleSubmitUsdtDeposit = useCallback(
    async (network: UsdtNetwork, amount: string, txHash: string) => {
      await submitUsdtDeposit(wallet, network, amount, txHash, walletConfig);
    },
    [wallet, walletConfig],
  );

  const handleSubmitUsdtWithdraw = useCallback(
    async (network: UsdtNetwork, amount: string, address: string) => {
      const updated = await submitUsdtWithdrawal(wallet, network, amount, address, walletConfig);
      setWallet(updated);
    },
    [wallet, walletConfig],
  );

  const handleStartScheduledMatch = useCallback((room: GameRoomRecord) => {
    void startScheduledMatchNow(room);
  }, []);

  const handleTransferUsdToCoins = useCallback(
    async (amount: string) => {
      const updated = await transferUsdToCoins(wallet, amount, walletConfig);
      setWallet(updated);
    },
    [wallet, walletConfig],
  );

  const handleClaimReferralCode = useCallback(
    async (code: string) => {
      const res = await claimReferralCode(wallet, code, walletConfig);
      setWallet(res.updatedWallet);
      setReferralToast(
        `${res.referrerName}-এর রেফারেল কোড যুক্ত হয়েছে! +${res.bonusCoins} কয়েন বোনাস পেয়েছেন।`,
      );
      return { referrerName: res.referrerName, bonusCoins: res.bonusCoins };
    },
    [wallet, walletConfig],
  );

  const handleQuickInstall = useCallback(() => {
    if (isInstallable) {
      void install().then((accepted) => {
        if (!accepted) setShowInstallModal(true);
      });
      return;
    }
    setShowInstallModal(true);
  }, [isInstallable, install]);

  if (showAdminPanel) {
    return (
      <AdminControlPanel
        user={user}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onCloseAdminPanel={() => {
          setShowAdminPanel(false);
          if (window.location.hash === '#admin') {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }}
      />
    );
  }

  const resolvedActiveMission = activeSession
    ? missions.find((m) => m.id === activeSession.room.missionId) || activeSession.mission
    : null;

  return (
    <>
      {activeSession && resolvedActiveMission ? (
        <GamePlayShell
          mission={resolvedActiveMission}
          room={activeSession.room}
          currentPlayerUid={wallet.uid}
          onSyncBoardMove={handleSyncBoardMove}
          onStartScheduledMatch={handleStartScheduledMatch}
          onChangeRoomCode={handleChangeInGameRoomCode}
          onMissionComplete={handleMissionComplete}
          onLeaveWaitingRoom={handleLeaveWaitingRoom}
          onExitToLobby={handleExitToLobby}
        />
      ) : (
        <UserLobby
          missions={missions}
          waitingRooms={waitingRooms}
          myRooms={myRooms}
          wallet={wallet}
          walletConfig={walletConfig}
          referralCount={referralData.referrals.length}
          referralEarningsCoins={referralData.commissions
            .filter((c) => c.status === 'credited')
            .reduce((sum, c) => sum + c.commissionCoins, 0)}
          user={user}
          activeIdAccount={activeIdAccount}
          isInstalled={isInstalled}
          isInstallable={isInstallable}
          needRefresh={needRefresh}
          isCheckingUpdate={isCheckingUpdate}
          onOpenInstallModal={() => setShowInstallModal(true)}
          onQuickInstall={handleQuickInstall}
          onCheckForUpdate={checkForUpdate}
          onApplyUpdate={applyUpdate}
          onOpenAuthModal={handleOpenAuthModal}
          onOpenWalletModal={handleOpenWalletModal}
          onOpenReferralModal={() => setReferralModalOpen(true)}
          onSelectMission={handleSelectMissionOrReenter}
          onOpenExistingRoom={handleOpenExistingRoom}
          onQuickStart={handleQuickStart}
          onSignInGoogle={handleSignInGoogle}
          onSignOut={handleSignOut}
          onClearUserAppData={() => handleClearUserAppData()}
          onOpenAdminSecret={() => setShowAdminPanel(true)}
        />
      )}

      <RoomJoinModal
        mission={pendingJoin?.mission || null}
        wallet={wallet}
        waitingRooms={waitingRooms}
        myRooms={myRooms}
        initialRoomCode={pendingJoin?.roomCode}
        onConfirmJoin={handleConfirmJoin}
        onOpenWalletModal={(tab = 'convert') => {
          setWalletModalTab(tab);
          setWalletModalOpen(true);
        }}
        onClose={() => setPendingJoin(null)}
      />

      <WalletModal
        open={walletModalOpen}
        initialTab={walletModalTab}
        wallet={wallet}
        walletConfig={walletConfig}
        transactions={walletTransactions}
        user={user}
        onSignInGoogle={handleSignInGoogle}
        onSubmitDeposit={handleSubmitUsdtDeposit}
        onSubmitWithdrawal={handleSubmitUsdtWithdraw}
        onTransferUsdToCoins={handleTransferUsdToCoins}
        onClose={() => setWalletModalOpen(false)}
      />

      <ReferralModal
        open={referralModalOpen}
        wallet={wallet}
        walletConfig={walletConfig}
        referrals={referralData.referrals}
        commissions={referralData.commissions}
        onClaimCode={handleClaimReferralCode}
        onClose={() => setReferralModalOpen(false)}
      />

      <AuthIdModal
        open={authModalOpen}
        initialTab={authModalTab}
        walletConfig={walletConfig}
        onSuccess={handleIdAuthSuccess}
        onSignInGoogle={handleSignInGoogle}
        onOpenInstallModal={() => setShowInstallModal(true)}
        onClose={() => {
          keepAuthOpenForExplicitLinkRef.current = false;
          cleanAuthParamsFromUrl();
          setAuthModalOpen(false);
        }}
      />

      <PWAInstallModal
        open={showInstallModal}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        isAndroid={isAndroid}
        needRefresh={needRefresh}
        isCheckingUpdate={isCheckingUpdate}
        onInstallClick={install}
        onCheckForUpdate={checkForUpdate}
        onApplyUpdate={applyUpdate}
        onClose={() => setShowInstallModal(false)}
      />

      {needRefresh && (
        <div
          role="status"
          data-testid="pwa-update-banner"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl bg-[#13261F] border border-[#D4AF37] px-4 py-3 text-xs font-semibold text-[#F4EFE6] shadow-2xl flex items-center justify-between gap-3"
        >
          <span>অ্যাপের নতুন ভার্সন পাওয়া গেছে!</span>
          <button
            type="button"
            data-testid="pwa-apply-update-btn"
            onClick={() => void applyUpdate()}
            className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0C1814] font-bold hover:bg-[#E2C258] whitespace-nowrap cursor-pointer"
          >
            আপডেট নিন
          </button>
        </div>
      )}

      {referralToast && (
        <div
          role="status"
          data-testid="referral-toast"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl bg-[#102E23] border border-[#34D399] px-4 py-3 text-xs font-semibold text-[#A7F3D0] shadow-xl flex items-center justify-between gap-3"
        >
          <span>{referralToast}</span>
          <button
            type="button"
            onClick={() => setReferralToast(null)}
            className="text-[#34D399] hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 rounded-xl bg-[#92400E] border border-[#F59E0B] px-3.5 py-2 text-xs font-medium text-[#FEF3C7] shadow-lg"
        >
          অফলাইন মোড — সংরক্ষিত ডেটা ব্যবহার হচ্ছে
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
