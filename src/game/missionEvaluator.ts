import {
  BLUEPRINT_LIMITS,
  type GameRoomRecord,
  type Mission,
  type PlayerMatchStats,
  type PlayerWallet,
} from '../types/ludo';

export interface MissionProgressResult {
  current: number;
  target: number;
  percentage: number;
  completed: boolean;
  labelBn: string;
}

export function evaluateMissionProgress(
  mission: Mission,
  humanStats: PlayerMatchStats,
  winnerColor: string | null,
): MissionProgressResult {
  const target = Math.max(1, mission.targetCount);
  let current = 0;
  let labelBn = '';

  switch (mission.missionType) {
    case 'first_home_token':
      current = Math.min(target, humanStats.tokensHome);
      labelBn = `গুটি হোম (${current}/${target})`;
      break;
    case 'capture_opponents':
      current = Math.min(target, humanStats.captures);
      labelBn = `প্রতিপক্ষের গুটি কাটা (${current}/${target})`;
      break;
    case 'reach_steps':
      current = Math.min(target, humanStats.stepsMoved);
      labelBn = `মোট ধাপ অতিক্রম (${current}/${target})`;
      break;
    case 'win_match':
      current = winnerColor === humanStats.color ? 1 : humanStats.tokensHome;
      labelBn =
        winnerColor === humanStats.color
          ? 'ম্যাচ জয়ী!'
          : `সব গুটি হোম (${humanStats.tokensHome}/4)`;
      return {
        current: winnerColor === humanStats.color ? 1 : 0,
        target: 1,
        percentage: winnerColor === humanStats.color ? 100 : Math.min(90, Math.round((humanStats.tokensHome / 4) * 100)),
        completed: winnerColor === humanStats.color,
        labelBn,
      };
  }

  const completed = current >= target;
  const percentage = Math.min(100, Math.round((current / target) * 100));
  return { current, target, percentage, completed, labelBn };
}

export interface EntryPaymentResult {
  allowed: boolean;
  reason?: string;
  entryFeePaid: number;
  usedFreePass: boolean;
  nextCoins: number;
  nextFreePasses: number;
}

export function resolveEntryPayment(
  wallet: PlayerWallet,
  mission: Mission,
  _preferFreePass = false,
): EntryPaymentResult {
  const requiredCoins = Math.max(1, Math.trunc(mission.entryFee));

  if (wallet.coins >= requiredCoins) {
    return {
      allowed: true,
      entryFeePaid: requiredCoins,
      usedFreePass: false,
      nextCoins: wallet.coins - requiredCoins,
      nextFreePasses: 0,
    };
  }

  return {
    allowed: false,
    reason: `এই মিশনে যোগ দিতে কমপক্ষে ${requiredCoins} কয়েন প্রয়োজন। অনুগ্রহ করে ডিপোজিট বা ব্যালেন্স ট্রান্সফার করুন।`,
    entryFeePaid: 0,
    usedFreePass: false,
    nextCoins: wallet.coins,
    nextFreePasses: 0,
  };
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.ROOM_CODE_MAX);
}

export function isValidRoomCode(raw: string): boolean {
  const normalized = raw.trim().toUpperCase();
  return (
    normalized.length >= BLUEPRINT_LIMITS.ROOM_CODE_MIN &&
    normalized.length <= BLUEPRINT_LIMITS.ROOM_CODE_MAX &&
    BLUEPRINT_LIMITS.ROOM_CODE_PATTERN.test(normalized)
  );
}

export function generateRoomCode(prefix = 'LUDO'): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${digits}`;
}

export interface MissionDraftInput {
  title: string;
  description: string;
  missionType: Mission['missionType'];
  targetCount: number;
  entryFee: number;
  rewardCoins: number;
  playerCount: 2 | 4;
  presetRoomId?: string;
}

export function validateMissionDraft(draft: MissionDraftInput): string | null {
  const title = draft.title.trim();
  const desc = draft.description.trim();
  if (
    title.length < BLUEPRINT_LIMITS.MISSION_TITLE_MIN ||
    title.length > BLUEPRINT_LIMITS.MISSION_TITLE_MAX
  ) {
    return `মিশনের শিরোনাম ২ থেকে ৮০ অক্ষরের মধ্যে হতে হবে।`;
  }
  if (
    desc.length < BLUEPRINT_LIMITS.MISSION_DESC_MIN ||
    desc.length > BLUEPRINT_LIMITS.MISSION_DESC_MAX
  ) {
    return `বিবরণ ২ থেকে ৩০০ অক্ষরের মধ্যে হতে হবে।`;
  }
  if (
    !Number.isInteger(draft.targetCount) ||
    draft.targetCount < BLUEPRINT_LIMITS.TARGET_COUNT_MIN ||
    draft.targetCount > BLUEPRINT_LIMITS.TARGET_COUNT_MAX
  ) {
    return `লক্ষ্যমাত্রা ১ থেকে ৫০০-এর মধ্যে পূর্ণসংখ্যা হতে হবে।`;
  }
  if (
    !Number.isInteger(draft.entryFee) ||
    draft.entryFee < 1 ||
    draft.entryFee > BLUEPRINT_LIMITS.ENTRY_FEE_MAX
  ) {
    return `এন্ট্রি ফি কমপক্ষে ১ থেকে ১০,০০০ কয়েনের মধ্যে হতে হবে।`;
  }
  if (
    !Number.isInteger(draft.rewardCoins) ||
    draft.rewardCoins < BLUEPRINT_LIMITS.REWARD_COINS_MIN ||
    draft.rewardCoins > BLUEPRINT_LIMITS.REWARD_COINS_MAX
  ) {
    return `পুরস্কার ১ থেকে ১,০০,০০০ কয়েনের মধ্যে হতে হবে।`;
  }
  if (draft.presetRoomId && draft.presetRoomId.trim().length > 0) {
    if (!isValidRoomCode(draft.presetRoomId)) {
      return `রুম আইডি ৪-২০ অক্ষরের (A-Z, 0-9, -) হতে হবে।`;
    }
  }
  return null;
}

/**
 * Finds an active (non-finished) room the player has already paid for and joined,
 * matching either a specific roomCode or missionId so they can re-enter without a 2nd entry fee.
 */
export function findUserActiveRoom(
  rooms: readonly GameRoomRecord[],
  uid: string,
  missionId?: string,
  roomCode?: string,
): GameRoomRecord | null {
  if (!uid) return null;
  const normalizedTargetCode = roomCode ? normalizeRoomCode(roomCode) : '';

  const userActiveRooms = rooms.filter(
    (r) => r.status !== 'finished' && r.participantUids.includes(uid),
  );
  if (userActiveRooms.length === 0) return null;

  if (normalizedTargetCode) {
    const byCode = userActiveRooms.find(
      (r) => normalizeRoomCode(r.roomCode) === normalizedTargetCode,
    );
    if (byCode) return byCode;
  }

  if (missionId) {
    const byMission = userActiveRooms.find((r) => r.missionId === missionId);
    if (byMission) return byMission;
  }

  return null;
}

export interface CaptureMissionPreset {
  id: 'capture_1' | 'capture_2' | 'capture_3' | 'capture_4';
  orderBn: string;
  targetCount: 1 | 2 | 3 | 4;
  defaultTitle: string;
  descriptionRule: string;
}

export const CAPTURE_MISSION_PRESETS: readonly CaptureMissionPreset[] = [
  {
    id: 'capture_1',
    orderBn: '১',
    targetCount: 1,
    defaultTitle: '১ গুটি কাটা মিশন',
    descriptionRule: 'প্রতিপক্ষের ১ টি গুটি কাটুন',
  },
  {
    id: 'capture_2',
    orderBn: '২',
    targetCount: 2,
    defaultTitle: '২ গুটি কাটা মিশন',
    descriptionRule: 'প্রতিপক্ষের ২ টি গুটি কাটুন',
  },
  {
    id: 'capture_3',
    orderBn: '৩',
    targetCount: 3,
    defaultTitle: '৩ গুটি কাটা মিশন',
    descriptionRule: 'প্রতিপক্ষের ৩ টি গুটি কাটুন',
  },
  {
    id: 'capture_4',
    orderBn: '৪',
    targetCount: 4,
    defaultTitle: '৪ গুটি কাটা মিশন',
    descriptionRule: 'প্রতিপক্ষের ৪ টি গুটি কাটুন',
  },
];

export function applyCapturePresetToDraft(
  currentTitle: string,
  preset: CaptureMissionPreset,
): {
  title: string;
  description: string;
  missionType: 'capture_opponents';
  targetCount: 1 | 2 | 3 | 4;
} {
  const presetTitles = new Set(CAPTURE_MISSION_PRESETS.map((p) => p.defaultTitle));
  const trimmed = currentTitle.trim();
  const nextTitle = !trimmed || presetTitles.has(trimmed) ? preset.defaultTitle : currentTitle;
  return {
    title: nextTitle,
    description: preset.descriptionRule,
    missionType: 'capture_opponents',
    targetCount: preset.targetCount,
  };
}


