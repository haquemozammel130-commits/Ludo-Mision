import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDiceRoll,
  applyTokenMove,
  canRoomStartMatch,
  chooseBotTokenMove,
  createInitialGameState,
  formatCountdownBn,
  getGlobalTrackIndex,
  getMovableTokenIds,
  getRoomScheduleSnapshot,
  getTokenCoord,
  hydrateGameStateFromRoom,
  ROOM_REVEAL_LEAD_MS,
  SAFE_TRACK_INDICES,
  serializeGameStateToRoomFields,
} from './ludoEngine';
import {
  applyCapturePresetToDraft,
  CAPTURE_MISSION_PRESETS,
  evaluateMissionProgress,
  findUserActiveRoom,
  isValidRoomCode,
  normalizeRoomCode,
  resolveEntryPayment,
  validateMissionDraft,
} from './missionEvaluator';
import {
  calculateCoinsFromUsdCents,
  DEFAULT_WALLET_CONFIG,
  parseUsdInputToCents,
  validateDepositRequest,
  validateUsdToCoinTransfer,
  validateUsdtAddress,
  validateWalletConfigDraft,
  validateWithdrawalRequest,
} from './walletCalculator';
import {
  buildAutoReferralLink,
  calculateMissionEntryCommission,
  deriveReferralCodeFromUid,
  extractReferralCodeFromSearch,
  isValidReferralCodeFormat,
  normalizeReferralCode,
  validateReferralClaim,
} from './referralCalculator';
import {
  buildAppLauncherHtml,
  buildDesktopShortcutContent,
  shouldAutoReloadOnControllerChange,
} from '../utils/appDownload';
import {
  clearLocalUserAppData,
  LAST_REMOTE_DATA_RESET_KEY,
  LAST_REMOTE_ROOMS_RESET_KEY,
  shouldApplyRemoteDataReset,
} from '../utils/appDataReset';
import {
  findAccountByLoginIdentifier,
  formatSerialIdBadge,
  generateRandomLetterCode,
  getNextSerialId,
  isValidPhoneInput,
  normalizePhoneInput,
  parseSerialIdInput,
  resolveInitialAuthEntry,
  resolveReferrerLookup,
  validateIdRegistrationInput,
} from './idAccountLogic';
import { hashPassword, verifyPassword } from '../utils/passwordCrypto';
import type { GameRoomRecord, LocalIdAccount, Mission, PlayerWallet, WalletConfig } from '../types/ludo';

test('token deploys from yard only on a roll of 6', () => {
  const initial = createInitialGameState(2, 'রহিম');
  assert.deepEqual(getMovableTokenIds(initial, 'red', 4), []);
  assert.deepEqual(getMovableTokenIds(initial, 'red', 6), [0, 1, 2, 3]);

  const rolled = applyDiceRoll(initial, 6);
  assert.equal(rolled.hasRolled, true);
  const outcome = applyTokenMove(rolled, 0);
  assert.equal(outcome.deployed, true);
  assert.equal(outcome.bonusTurn, true);
  assert.equal(outcome.nextState.tokens.red[0].step, 0);
  assert.deepEqual(getTokenCoord(outcome.nextState.tokens.red[0]), { row: 6, col: 1 });
});

test('non-safe square capture sends opponent back to yard and grants bonus turn', () => {
  const state = createInitialGameState(2, 'রহিম');
  state.tokens.red[0].step = 1; // Red track 1
  state.tokens.yellow[0].step = 30; // Yellow start 26 + 30 = 56 % 52 = track 4 (non-safe)
  const rolled = applyDiceRoll(state, 3); // Red moves 1 -> 4 (captures yellow!)
  const outcome = applyTokenMove(rolled, 0);

  assert.equal(outcome.captured, true);
  assert.equal(outcome.bonusTurn, true);
  assert.equal(outcome.nextState.tokens.yellow[0].step, -1);
  assert.equal(outcome.nextState.stats.red.captures, 1);
});

test('safe square prevents capture', () => {
  const state = createInitialGameState(2, 'রহিম');
  assert.equal(SAFE_TRACK_INDICES.has(8), true);
  state.tokens.red[0].step = 5;
  state.tokens.yellow[0].step = 34; // (26 + 34) % 52 = 8 (safe star)
  assert.equal(getGlobalTrackIndex('yellow', 34), 8);

  const rolled = applyDiceRoll(state, 3); // Red lands on step 8 -> global track 8
  const outcome = applyTokenMove(rolled, 0);
  assert.equal(outcome.captured, false);
  assert.equal(outcome.nextState.tokens.yellow[0].step, 34);
});

test('exact roll reaches home (56) and triggers win when all 4 tokens reach home', () => {
  const state = createInitialGameState(2, 'রহিম');
  state.tokens.red[0].step = 56;
  state.tokens.red[1].step = 56;
  state.tokens.red[2].step = 56;
  state.tokens.red[3].step = 54;

  // Roll 4 is too high (needs 2)
  assert.deepEqual(getMovableTokenIds(state, 'red', 4), []);

  const rolled = applyDiceRoll(state, 2);
  const outcome = applyTokenMove(rolled, 3);
  assert.equal(outcome.reachedHome, true);
  assert.equal(outcome.nextState.winnerColor, 'red');
  assert.equal(outcome.nextState.stats.red.tokensHome, 4);
});

test('bot prioritizes capturing opponent over normal move', () => {
  const state = createInitialGameState(2, 'রহিম');
  state.currentTurnIndex = 1; // yellow bot
  state.tokens.yellow[0].step = 2; // global 28
  state.tokens.yellow[1].step = 10; // global 36
  state.tokens.red[0].step = 31; // global 31 (3 steps ahead of yellow[0]!)

  const rolled = applyDiceRoll(state, 3);
  const choice = chooseBotTokenMove(rolled);
  assert.equal(choice, 0);
});

test('mission progress and entry payment logic work accurately', () => {
  const mission: Mission = {
    id: 'm-1',
    title: 'হান্টার মিশন',
    description: '২টি গুটি কাটুন',
    missionType: 'capture_opponents',
    targetCount: 2,
    entryFee: 20,
    rewardCoins: 60,
    playerCount: 2,
    isActive: true,
    createdBy: 'admin',
  };

  const progress1 = evaluateMissionProgress(
    mission,
    { color: 'red', name: 'রহিম', isBot: false, captures: 1, stepsMoved: 12, tokensHome: 0 },
    null,
  );
  assert.equal(progress1.percentage, 50);
  assert.equal(progress1.completed, false);

  const progress2 = evaluateMissionProgress(
    mission,
    { color: 'red', name: 'রহিম', isBot: false, captures: 2, stepsMoved: 18, tokensHome: 0 },
    null,
  );
  assert.equal(progress2.completed, true);

  const wallet: PlayerWallet = {
    uid: 'u1',
    displayName: 'রহিম',
    coins: 50,
    usdCents: 0,
    freePasses: 1,
    wins: 0,
    missionsCompleted: 0,
  };

  // Even if preferFreePass=true or wallet.freePasses>0, missions never allow free entry
  const payAttemptWithFlag = resolveEntryPayment(wallet, mission, true);
  assert.equal(payAttemptWithFlag.allowed, true);
  assert.equal(payAttemptWithFlag.usedFreePass, false);
  assert.equal(payAttemptWithFlag.nextCoins, 30);
  assert.equal(payAttemptWithFlag.nextFreePasses, 0);

  const lowWallet: PlayerWallet = { ...wallet, coins: 10, freePasses: 3 };
  const payDenied = resolveEntryPayment(lowWallet, mission, true);
  assert.equal(payDenied.allowed, false);
  assert.equal(payDenied.usedFreePass, false);

  const payCoins = resolveEntryPayment(wallet, mission, false);
  assert.equal(payCoins.allowed, true);
  assert.equal(payCoins.usedFreePass, false);
  assert.equal(payCoins.nextCoins, 30);
});

test('room code normalization and mission draft validation enforce blueprint bounds', () => {
  assert.equal(normalizeRoomCode(' ludo-4829! '), 'LUDO-4829');
  assert.equal(isValidRoomCode('LUDO-4829'), true);
  assert.equal(isValidRoomCode('ab'), false);

  assert.equal(
    validateMissionDraft({
      title: 'দ্রুত ওয়ার্মআপ',
      description: '১টি গুটি হোম করুন',
      missionType: 'first_home_token',
      targetCount: 1,
      entryFee: 10,
      rewardCoins: 30,
      playerCount: 2,
      presetRoomId: 'QUICK-101',
    }),
    null,
  );

  // Free entry (0 coins) must be rejected
  assert.notEqual(
    validateMissionDraft({
      title: 'ওয়ার্মআপ',
      description: '১টি গুটি হোম করুন',
      missionType: 'first_home_token',
      targetCount: 1,
      entryFee: 0,
      rewardCoins: 30,
      playerCount: 2,
      presetRoomId: 'QUICK-101',
    }),
    null,
  );
});

test('waiting room strictly locks match start until required playerCount joins', () => {
  assert.equal(canRoomStartMatch(1, 2), false);
  assert.equal(canRoomStartMatch(2, 2), true);
  assert.equal(canRoomStartMatch(1, 4), false);
  assert.equal(canRoomStartMatch(3, 4), false);
  assert.equal(canRoomStartMatch(4, 4), true);

  const initial = createInitialGameState(2, ['আলী', 'করিম']);
  const rolled = applyDiceRoll(initial, 6);
  const moved = applyTokenMove(rolled, 0).nextState;

  const serialized = serializeGameStateToRoomFields(moved);
  const hydrated = hydrateGameStateFromRoom(2, ['আলী', 'করিম'], serialized);

  assert.equal(hydrated.tokens.red[0].step, 0);
  assert.equal(hydrated.stats.red.name, 'আলী');
  assert.equal(hydrated.stats.yellow.name, 'করিম');
  assert.equal(hydrated.stats.red.stepsMoved, 1);
});

test('USDT BEP20, TRC20, ERC20 address validation and deposit/withdraw guards work', () => {
  const validEvm = '0x71C7656EC7ab88b098defB751B7401B5f6d8976F';
  const validTrc = 'TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL';

  assert.equal(validateUsdtAddress('BEP20', validEvm), null);
  assert.equal(validateUsdtAddress('ERC20', validEvm), null);
  assert.equal(validateUsdtAddress('TRC20', validTrc), null);
  assert.notEqual(validateUsdtAddress('BEP20', validTrc), null);
  assert.notEqual(validateUsdtAddress('TRC20', validEvm), null);

  const cfg: WalletConfig = {
    ...DEFAULT_WALLET_CONFIG,
    bep20Address: validEvm,
    trc20Address: validTrc,
    erc20Address: validEvm,
    coinsPerUsd: 100,
    minDepositCents: 100,
    minWithdrawCents: 500,
    withdrawFeeCents: 100,
  };
  assert.equal(validateWalletConfigDraft(cfg), null);

  const okDep = validateDepositRequest('TRC20', '10.50', 'abc123456789xyz', cfg);
  assert.equal(okDep.error, null);
  assert.equal(okDep.amountCents, 1050);

  const badWithLow = validateWithdrawalRequest('BEP20', '3', validEvm, 2000, cfg);
  assert.notEqual(badWithLow.error, null);

  const badWithBal = validateWithdrawalRequest('BEP20', '10', validEvm, 1000, cfg); // needs $10 + $1 fee
  assert.notEqual(badWithBal.error, null);

  const okWith = validateWithdrawalRequest('BEP20', '9', validEvm, 1000, cfg); // $9 + $1 fee = $10
  assert.equal(okWith.error, null);
  assert.equal(okWith.totalDebitCents, 1000);
});

test('Dollar to Coin transfer calculates exact coins and enforces available USD balance', () => {
  assert.equal(parseUsdInputToCents('2.50'), 250);
  assert.equal(parseUsdInputToCents('1.999'), null);
  assert.equal(calculateCoinsFromUsdCents(250, 100), 250);
  assert.equal(calculateCoinsFromUsdCents(150, 200), 300);

  const badOver = validateUsdToCoinTransfer('5.00', 400, 100);
  assert.notEqual(badOver.error, null);

  const okTransfer = validateUsdToCoinTransfer('2.50', 400, 100);
  assert.equal(okTransfer.error, null);
  assert.equal(okTransfer.spentCents, 250);
  assert.equal(okTransfer.coinsAdded, 250);
});

test('room schedule keeps Room ID hidden until 5 minutes before kickoff and starts at scheduled time', () => {
  const baseNow = 1_780_000_000_000;
  const scheduledStart = baseNow + 10 * 60 * 1000; // +10 minutes

  // 1) Waiting for players -> room code hidden, match not ready
  const waiting = getRoomScheduleSnapshot({
    status: 'waiting',
    joinedCount: 1,
    playerCount: 2,
    scheduledStartAtMs: 0,
    nowMs: baseNow,
  });
  assert.equal(waiting.phase, 'waiting_players');
  assert.equal(waiting.isRoomCodeRevealed, false);
  assert.equal(waiting.isMatchReadyToStart, false);

  // 2) Full players (2/2 or 4/4), waiting for Admin to set kickoff time
  const awaitingAdmin = getRoomScheduleSnapshot({
    status: 'scheduled',
    joinedCount: 4,
    playerCount: 4,
    scheduledStartAtMs: 0,
    nowMs: baseNow,
  });
  assert.equal(awaitingAdmin.phase, 'awaiting_admin_schedule');
  assert.equal(awaitingAdmin.isRoomCodeRevealed, false);
  assert.equal(awaitingAdmin.isMatchReadyToStart, false);

  // 3) Admin set +10 min kickoff -> at 8 min prior, Room ID MUST remain hidden
  const eightMinPrior = scheduledStart - 8 * 60 * 1000;
  const hiddenSnap = getRoomScheduleSnapshot({
    status: 'scheduled',
    joinedCount: 2,
    playerCount: 2,
    scheduledStartAtMs: scheduledStart,
    nowMs: eightMinPrior,
  });
  assert.equal(hiddenSnap.phase, 'countdown_room_hidden');
  assert.equal(hiddenSnap.isRoomCodeRevealed, false);
  assert.equal(hiddenSnap.isMatchReadyToStart, false);
  assert.equal(hiddenSnap.msUntilReveal, 3 * 60 * 1000);
  assert.equal(hiddenSnap.msUntilStart, 8 * 60 * 1000);

  // 4) Exactly 5 min before kickoff & 4 min before -> Room ID REVEALED, board still locked
  const exactFiveMin = scheduledStart - ROOM_REVEAL_LEAD_MS;
  const boundaryReveal = getRoomScheduleSnapshot({
    status: 'scheduled',
    joinedCount: 2,
    playerCount: 2,
    scheduledStartAtMs: scheduledStart,
    nowMs: exactFiveMin,
  });
  assert.equal(boundaryReveal.phase, 'five_min_room_revealed');
  assert.equal(boundaryReveal.isRoomCodeRevealed, true);
  assert.equal(boundaryReveal.isMatchReadyToStart, false);
  assert.equal(boundaryReveal.msUntilReveal, 0);

  const fourMinPrior = scheduledStart - 4 * 60 * 1000;
  const revealedSnap = getRoomScheduleSnapshot({
    status: 'scheduled',
    joinedCount: 2,
    playerCount: 2,
    scheduledStartAtMs: scheduledStart,
    nowMs: fourMinPrior,
  });
  assert.equal(revealedSnap.phase, 'five_min_room_revealed');
  assert.equal(revealedSnap.isRoomCodeRevealed, true);
  assert.equal(revealedSnap.isMatchReadyToStart, false);
  assert.equal(revealedSnap.msUntilStart, 4 * 60 * 1000);

  // 5) Scheduled kickoff time reached -> ready_to_start
  const readySnap = getRoomScheduleSnapshot({
    status: 'scheduled',
    joinedCount: 2,
    playerCount: 2,
    scheduledStartAtMs: scheduledStart,
    nowMs: scheduledStart,
  });
  assert.equal(readySnap.phase, 'ready_to_start');
  assert.equal(readySnap.isRoomCodeRevealed, true);
  assert.equal(readySnap.isMatchReadyToStart, true);

  assert.equal(formatCountdownBn(185_000), '03 মি. 05 সে.');
  assert.equal(formatCountdownBn(3_665_000), '1 ঘ. 01 মি. 05 সে.');
});

test('findUserActiveRoom lets joined players re-enter waiting/scheduled/playing rooms without double entry fee', () => {
  const makeRoom = (overrides: Partial<GameRoomRecord>): GameRoomRecord => ({
    id: 'room-1',
    roomCode: 'HUNT-202',
    missionId: 'm-hunter',
    missionTitle: 'গুটি শিকার',
    entryFee: 20,
    rewardCoins: 60,
    hostUid: 'user-a',
    hostName: 'আলী',
    status: 'waiting',
    playerCount: 2,
    participantUids: ['user-a'],
    participantNames: ['আলী'],
    scheduledStartAtMs: 0,
    currentTurnIndex: 0,
    diceValue: 0,
    hasRolled: false,
    consecutiveSixes: 0,
    tokensFlat: Array(16).fill(-1),
    capturesFlat: [0, 0, 0, 0],
    stepsFlat: [0, 0, 0, 0],
    lastEventMessage: 'waiting',
    ...overrides,
  });

  const finishedRoom = makeRoom({ id: 'r-old', status: 'finished', participantUids: ['user-a'] });
  const scheduledRoom = makeRoom({
    id: 'r-sched',
    roomCode: 'WIN-888',
    missionId: 'm-royal',
    status: 'scheduled',
    participantUids: ['user-b', 'user-a'],
  });
  const otherUsersRoom = makeRoom({ id: 'r-other', participantUids: ['user-c'] });

  const rooms = [finishedRoom, otherUsersRoom, scheduledRoom];

  // Finished room & other user's room are ignored
  assert.equal(findUserActiveRoom(rooms, 'user-a', 'm-hunter'), null);
  // Active scheduled room matched by missionId -> returns room for zero-cost re-entry
  assert.equal(findUserActiveRoom(rooms, 'user-a', 'm-royal')?.id, 'r-sched');
  // Active scheduled room matched by normalized roomCode (lowercase/spaces)
  assert.equal(findUserActiveRoom(rooms, 'user-a', undefined, ' win-888 ')?.id, 'r-sched');
  // Unjoined user returns null (must pay entry fee once)
  assert.equal(findUserActiveRoom(rooms, 'user-z', 'm-royal'), null);
});

test('auto referral code, share link, URL extraction, commission math, and anti-self-referral work accurately', () => {
  const codeA = deriveReferralCodeFromUid('guest_alpha01');
  const codeB = deriveReferralCodeFromUid('guest_beta02');
  assert.equal(isValidReferralCodeFormat(codeA), true);
  assert.equal(isValidReferralCodeFormat(codeB), true);
  assert.equal(codeA, deriveReferralCodeFromUid('guest_alpha01'));
  assert.notEqual(codeA, codeB);

  const link = buildAutoReferralLink('https://ludomission.app/', codeA);
  assert.equal(link, `https://ludomission.app/?ref=${codeA}`);
  assert.equal(extractReferralCodeFromSearch(`?ref=${codeA.toLowerCase()}&tab=1`), codeA);
  assert.equal(extractReferralCodeFromSearch('?foo=bar'), null);
  assert.equal(normalizeReferralCode(' ref-ab12! '), 'REF-AB12');

  assert.equal(calculateMissionEntryCommission(100, 10), 10);
  assert.equal(calculateMissionEntryCommission(25, 10), 2);
  assert.equal(calculateMissionEntryCommission(5, 10), 1); // minimum 1 coin for paid entry
  assert.equal(calculateMissionEntryCommission(0, 10), 0);

  // Self-referral blocked by code and by UID
  assert.notEqual(
    validateReferralClaim({
      claimantUid: 'user-a',
      claimantOwnCode: codeA,
      targetCodeRaw: codeA.toLowerCase(),
    }),
    null,
  );
  assert.notEqual(
    validateReferralClaim({
      claimantUid: 'user-a',
      claimantOwnCode: codeA,
      targetCodeRaw: codeB,
      targetOwnerUid: 'user-a',
    }),
    null,
  );
  // Duplicate claim blocked
  assert.notEqual(
    validateReferralClaim({
      claimantUid: 'user-b',
      claimantOwnCode: codeB,
      targetCodeRaw: codeA,
      targetOwnerUid: 'user-a',
      alreadyReferredByUid: 'user-a',
    }),
    null,
  );
  // Valid claim passes
  assert.equal(
    validateReferralClaim({
      claimantUid: 'user-b',
      claimantOwnCode: codeB,
      targetCodeRaw: codeA,
      targetOwnerUid: 'user-a',
    }),
    null,
  );
});

test('app download launcher HTML and desktop shortcut contain valid target URL', () => {
  const html = buildAppLauncherHtml('https://ludomission.app');
  assert.equal(html.includes('https://ludomission.app'), true);
  assert.equal(html.includes('<title>Ludo Mission App</title>'), true);

  const shortcut = buildDesktopShortcutContent('https://ludomission.app');
  assert.equal(shortcut, '[InternetShortcut]\r\nURL=https://ludomission.app\r\n');

  assert.equal(shouldAutoReloadOnControllerChange(true, false), true);
  assert.equal(shouldAutoReloadOnControllerChange(false, false), false);
  assert.equal(shouldAutoReloadOnControllerChange(true, true), false);
});

test('serial ID registration, login identifier lookup, letter referral codes, and PBKDF2 password hashing work securely', async () => {
  assert.equal(getNextSerialId([]), 1001);
  assert.equal(getNextSerialId([{ serialId: 1001 }, { serialId: 1008 }]), 1009);
  assert.equal(formatSerialIdBadge(1009), '#1009');
  assert.equal(parseSerialIdInput('#1009'), 1009);
  assert.equal(parseSerialIdInput('1001'), 1001);
  assert.equal(parseSerialIdInput('999'), null);

  assert.equal(normalizePhoneInput('+8801712345678'), '01712345678');
  assert.equal(isValidPhoneInput('01712345678'), true);
  assert.equal(isValidPhoneInput('01234'), false);

  const letterCode = generateRandomLetterCode();
  assert.equal(/^[A-Z]{6}$/.test(letterCode), true);

  assert.notEqual(
    validateIdRegistrationInput({
      fullName: 'করিম আহমেদ',
      phone: '01712345678',
      password: '123',
      confirmPassword: '123',
    }),
    null,
  );
  assert.equal(
    validateIdRegistrationInput({
      fullName: 'করিম আহমেদ',
      phone: '01712345678',
      password: 'secret',
      confirmPassword: 'secret',
    }),
    null,
  );

  const { hash, salt } = await hashPassword('pass1234');
  assert.equal(await verifyPassword('pass1234', hash, salt), true);
  assert.equal(await verifyPassword('wrongpass', hash, salt), false);

  const mockAcc: LocalIdAccount = {
    uid: 'id_1001',
    serialId: 1001,
    displayName: 'করিম আহমেদ',
    phoneNormalized: '01712345678',
    passwordHash: hash,
    passwordSalt: salt,
    referralCode: 'TUEEBV',
    createdAtMs: Date.now(),
  };

  assert.equal(findAccountByLoginIdentifier('#1001', [mockAcc])?.uid, 'id_1001');
  assert.equal(findAccountByLoginIdentifier('01712345678', [mockAcc])?.uid, 'id_1001');
  assert.equal(findAccountByLoginIdentifier('9999', [mockAcc]), null);

  const bySerialRef = resolveReferrerLookup('1001', [mockAcc], {});
  assert.equal(bySerialRef?.ownerUid, 'id_1001');
  assert.equal(bySerialRef?.resolvedCode, 'TUEEBV');

  const byLetterRef = resolveReferrerLookup('tueebv', [mockAcc], {});
  assert.equal(byLetterRef?.serialId, 1001);
});

test('direct app link click opens login page when logged out and defaults referral links to registration', () => {
  // Normal shared app link while logged out -> opens login tab immediately
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '', hash: '', hasActiveIdSession: false }),
    { open: true, tab: 'login', capturedReferralCode: null },
  );

  // Referral link while logged out -> opens register tab immediately with captured code
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?ref=1001', hash: '', hasActiveIdSession: false }),
    { open: true, tab: 'register', capturedReferralCode: '1001' },
  );
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?ref=tueebv', hash: '', hasActiveIdSession: false }),
    { open: true, tab: 'register', capturedReferralCode: 'TUEEBV' },
  );

  // Returning active ID user clicking normal link -> skips modal straight to lobby
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '', hash: '', hasActiveIdSession: true }),
    { open: false, tab: 'login', capturedReferralCode: null },
  );

  // Referral link even with existing active session -> always opens register tab with captured code
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?ref=TUEEBV', hash: '', hasActiveIdSession: true }),
    { open: true, tab: 'register', capturedReferralCode: 'TUEEBV' },
  );
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?r=1001', hash: '', hasActiveIdSession: true }),
    { open: true, tab: 'register', capturedReferralCode: '1001' },
  );
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '', hash: '#ref=REF-9K4M2B', hasActiveIdSession: false }),
    { open: true, tab: 'register', capturedReferralCode: 'REF-9K4M2B' },
  );

  // Forced ?login=1 or ?register=1 always opens modal even if a session exists
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?login=1', hash: '', hasActiveIdSession: true }),
    { open: true, tab: 'login', capturedReferralCode: null },
  );
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?register=1', hash: '', hasActiveIdSession: true }),
    { open: true, tab: 'register', capturedReferralCode: null },
  );

  // Admin & install deep links bypass login modal
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '', hash: '#admin', hasActiveIdSession: false }),
    { open: false, tab: 'login', capturedReferralCode: null },
  );
  assert.deepEqual(
    resolveInitialAuthEntry({ search: '?install=1', hash: '', hasActiveIdSession: false }),
    { open: false, tab: 'login', capturedReferralCode: null },
  );
});

test('4 opponent capture rule presets apply targetCount, missionType, and rule text accurately', () => {
  assert.equal(CAPTURE_MISSION_PRESETS.length, 4);
  assert.deepEqual(
    CAPTURE_MISSION_PRESETS.map((p) => p.targetCount),
    [1, 2, 3, 4],
  );

  // Selecting preset 3 from blank title auto-populates title, description, missionType, targetCount
  const applied3 = applyCapturePresetToDraft('', CAPTURE_MISSION_PRESETS[2]);
  assert.equal(applied3.missionType, 'capture_opponents');
  assert.equal(applied3.targetCount, 3);
  assert.equal(applied3.description, 'প্রতিপক্ষের ৩ টি গুটি কাটুন');
  assert.equal(applied3.title, '৩ গুটি কাটা মিশন');

  // Switching to preset 4 updates auto-generated title too
  const applied4 = applyCapturePresetToDraft(applied3.title, CAPTURE_MISSION_PRESETS[3]);
  assert.equal(applied4.targetCount, 4);
  assert.equal(applied4.description, 'প্রতিপক্ষের ৪ টি গুটি কাটুন');
  assert.equal(applied4.title, '৪ গুটি কাটা মিশন');

  // Custom admin title is preserved when picking any preset
  const appliedCustom = applyCapturePresetToDraft('রয়্যাল বোনাস ম্যাচ', CAPTURE_MISSION_PRESETS[0]);
  assert.equal(appliedCustom.title, 'রয়্যাল বোনাস ম্যাচ');
  assert.equal(appliedCustom.targetCount, 1);
  assert.equal(appliedCustom.description, 'প্রতিপক্ষের ১ টি গুটি কাটুন');
});

test('remote reset marker comparison and full local user app storage cleanup work accurately', async () => {
  assert.equal(shouldApplyRemoteDataReset(undefined, 0), false);
  assert.equal(shouldApplyRemoteDataReset(0, 0), false);
  assert.equal(shouldApplyRemoteDataReset(1000, 1000), false);
  assert.equal(shouldApplyRemoteDataReset(999, 1000), false);
  assert.equal(shouldApplyRemoteDataReset(1001, 1000), true);
  assert.equal(shouldApplyRemoteDataReset(5000, 0), true);

  const createMemStorage = (seed: Record<string, string>) => {
    const store = new Map<string, string>(Object.entries(seed));
    return {
      get length() {
        return store.size;
      },
      key(idx: number) {
        return Array.from(store.keys())[idx] ?? null;
      },
      getItem(k: string) {
        return store.get(k) ?? null;
      },
      setItem(k: string, v: string) {
        store.set(k, v);
      },
      removeItem(k: string) {
        store.delete(k);
      },
      snapshot() {
        return Object.fromEntries(store.entries());
      },
    };
  };

  const mockLs = createMemStorage({
    ludo_mission_guest_wallet_v1: '{"coins":500}',
    ludo_mission_local_rooms_v1: '[{"id":"r1"}]',
    ludo_mission_id_accounts_v1: '[{"serialId":1001}]',
    ludo_mission_local_wallet_tx_v1: '[{"id":"tx1"}]',
    unrelated_site_key: 'keep-me',
  });
  const mockSs = createMemStorage({
    ludo_mission_guest_tab_uid_v1: 'guest_abc',
    other_session_key: 'keep-ss',
  });

  const prevLs = (globalThis as Record<string, unknown>).localStorage;
  const prevSs = (globalThis as Record<string, unknown>).sessionStorage;
  (globalThis as Record<string, unknown>).localStorage = mockLs;
  (globalThis as Record<string, unknown>).sessionStorage = mockSs;

  try {
    const res = await clearLocalUserAppData({
      preserveRemoteMarkers: true,
      remoteDataResetAtMs: 777777,
      remoteRoomsResetAtMs: 888888,
    });
    assert.equal(res.clearedStorageKeys, 5);
    assert.deepEqual(mockLs.snapshot(), {
      unrelated_site_key: 'keep-me',
      [LAST_REMOTE_DATA_RESET_KEY]: '777777',
      [LAST_REMOTE_ROOMS_RESET_KEY]: '888888',
    });
    assert.deepEqual(mockSs.snapshot(), {
      other_session_key: 'keep-ss',
    });
  } finally {
    (globalThis as Record<string, unknown>).localStorage = prevLs;
    (globalThis as Record<string, unknown>).sessionStorage = prevSs;
  }
});




