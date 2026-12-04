export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export type MissionType =
  | 'first_home_token'
  | 'capture_opponents'
  | 'win_match'
  | 'reach_steps';

export const BLUEPRINT_LIMITS = {
  MISSION_TITLE_MIN: 2,
  MISSION_TITLE_MAX: 80,
  MISSION_DESC_MIN: 2,
  MISSION_DESC_MAX: 300,
  TARGET_COUNT_MIN: 1,
  TARGET_COUNT_MAX: 500,
  ENTRY_FEE_MIN: 0,
  ENTRY_FEE_MAX: 10000,
  REWARD_COINS_MIN: 1,
  REWARD_COINS_MAX: 100000,
  ROOM_CODE_MIN: 4,
  ROOM_CODE_MAX: 20,
  ROOM_CODE_PATTERN: /^[A-Z0-9-]+$/,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  PLAYER_NAME_MIN: 1,
  PLAYER_NAME_MAX: 50,
} as const;

export interface Mission {
  id: string;
  title: string;
  description: string;
  missionType: MissionType;
  targetCount: number;
  entryFee: number;
  rewardCoins: number;
  playerCount: 2 | 4;
  presetRoomId?: string;
  isActive: boolean;
  isBuiltIn?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlayerWallet {
  uid: string;
  serialId?: number;
  displayName: string;
  coins: number;
  usdCents: number;
  freePasses: number;
  wins: number;
  missionsCompleted: number;
  referralCode?: string;
  referredByUid?: string;
  referredByCode?: string;
  referralCount?: number;
  referralEarningsCoins?: number;
}

export interface LocalIdAccount {
  uid: string;
  serialId: number;
  displayName: string;
  phoneNormalized: string;
  passwordHash: string;
  passwordSalt: string;
  referralCode: string;
  referredByUid?: string;
  referredByCode?: string;
  createdAtMs: number;
}

export interface GameRoomRecord {
  id: string;
  roomCode: string;
  missionId: string;
  missionTitle: string;
  entryFee: number;
  rewardCoins: number;
  hostUid: string;
  hostName: string;
  status: 'waiting' | 'scheduled' | 'playing' | 'finished';
  playerCount: 2 | 4;
  participantUids: string[];
  participantNames: string[];
  scheduledStartAtMs: number;
  currentTurnIndex: number;
  diceValue: number;
  hasRolled: boolean;
  consecutiveSixes: number;
  tokensFlat: number[];
  capturesFlat: number[];
  stepsFlat: number[];
  lastEventMessage: string;
  winnerUid?: string;
}

export interface TokenState {
  id: number;
  color: LudoColor;
  /** -1 = in yard, 0..50 = outer track progress, 51..55 = home stretch, 56 = reached home */
  step: number;
}

export interface PlayerMatchStats {
  color: LudoColor;
  name: string;
  isBot: boolean;
  captures: number;
  stepsMoved: number;
  tokensHome: number;
}

export interface LudoGameState {
  activeColors: LudoColor[];
  currentTurnIndex: number;
  diceValue: number | null;
  hasRolled: boolean;
  consecutiveSixes: number;
  tokens: Record<LudoColor, TokenState[]>;
  stats: Record<LudoColor, PlayerMatchStats>;
  winnerColor: LudoColor | null;
  lastEventMessage: string;
  turnCount: number;
}

export type AppShellMode = 'title' | 'waiting' | 'playing' | 'paused' | 'gameover';

export type UsdtNetwork = 'BEP20' | 'TRC20' | 'ERC20';

export type WalletTransactionType = 'deposit' | 'withdraw' | 'usd_to_coin';

export type WalletTransactionStatus = 'pending' | 'approved' | 'rejected';

export const WALLET_LIMITS = {
  MIN_DEPOSIT_CENTS: 100, // $1.00
  MAX_DEPOSIT_CENTS: 10000000, // $100,000.00
  MIN_WITHDRAW_CENTS: 500, // $5.00
  MAX_WITHDRAW_CENTS: 10000000,
  MIN_COINS_PER_USD: 1,
  MAX_COINS_PER_USD: 10000,
  DEFAULT_COINS_PER_USD: 100,
  MAX_USD_CENTS: 100000000,
} as const;

export interface WalletConfig {
  bep20Address: string;
  trc20Address: string;
  erc20Address: string;
  coinsPerUsd: number;
  minDepositCents: number;
  minWithdrawCents: number;
  withdrawFeeCents: number;
  referralSignupBonusCoins?: number;
  referralCommissionPercent?: number;
  roomsResetAtMs?: number;
  dataResetAtMs?: number;
  updatedBy?: string;
}

export interface WalletTransaction {
  id: string;
  uid: string;
  playerName: string;
  type: WalletTransactionType;
  network: UsdtNetwork | 'INTERNAL';
  amountUsdCents: number;
  coinsDelta: number;
  walletOrTxRef: string;
  status: WalletTransactionStatus;
  adminNote?: string;
  processedBy?: string;
  createdAtMs: number;
}

export interface ReferralCodeRecord {
  code: string;
  ownerUid: string;
  ownerName: string;
}

export interface ReferralRecord {
  referredUid: string;
  referredName: string;
  referrerUid: string;
  referrerCode: string;
  signupBonusCoins: number;
  totalCommissionCoins: number;
  createdAtMs: number;
}

export type ReferralCommissionSource = 'signup' | 'mission_entry';

export interface ReferralCommissionRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  sourceType: ReferralCommissionSource;
  baseCoins: number;
  commissionCoins: number;
  status: 'pending' | 'credited';
  createdAtMs: number;
}

