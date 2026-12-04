import type { LudoColor, LudoGameState, PlayerMatchStats, TokenState } from '../types/ludo';

export interface GridCoord {
  row: number;
  col: number;
}

export const OUTER_TRACK: readonly GridCoord[] = [
  // Red arm -> up col 6 (0..12)
  { row: 6, col: 1 },  // 0: Red start (SAFE)
  { row: 6, col: 2 },  // 1
  { row: 6, col: 3 },  // 2
  { row: 6, col: 4 },  // 3
  { row: 6, col: 5 },  // 4
  { row: 5, col: 6 },  // 5
  { row: 4, col: 6 },  // 6
  { row: 3, col: 6 },  // 7
  { row: 2, col: 6 },  // 8: Star (SAFE)
  { row: 1, col: 6 },  // 9
  { row: 0, col: 6 },  // 10
  { row: 0, col: 7 },  // 11
  { row: 0, col: 8 },  // 12
  // Green arm -> right row 6 (13..25)
  { row: 1, col: 8 },  // 13: Green start (SAFE)
  { row: 2, col: 8 },  // 14
  { row: 3, col: 8 },  // 15
  { row: 4, col: 8 },  // 16
  { row: 5, col: 8 },  // 17
  { row: 6, col: 9 },  // 18
  { row: 6, col: 10 }, // 19
  { row: 6, col: 11 }, // 20
  { row: 6, col: 12 }, // 21: Star (SAFE)
  { row: 6, col: 13 }, // 22
  { row: 6, col: 14 }, // 23
  { row: 7, col: 14 }, // 24
  { row: 8, col: 14 }, // 25
  // Yellow arm -> down col 8 (26..38)
  { row: 8, col: 13 }, // 26: Yellow start (SAFE)
  { row: 8, col: 12 }, // 27
  { row: 8, col: 11 }, // 28
  { row: 8, col: 10 }, // 29
  { row: 8, col: 9 },  // 30
  { row: 9, col: 8 },  // 31
  { row: 10, col: 8 }, // 32
  { row: 11, col: 8 }, // 33
  { row: 12, col: 8 }, // 34: Star (SAFE)
  { row: 13, col: 8 }, // 35
  { row: 14, col: 8 }, // 36
  { row: 14, col: 7 }, // 37
  { row: 14, col: 6 }, // 38
  // Blue arm -> left row 8 (39..51)
  { row: 13, col: 6 }, // 39: Blue start (SAFE)
  { row: 12, col: 6 }, // 40
  { row: 11, col: 6 }, // 41
  { row: 10, col: 6 }, // 42
  { row: 9, col: 6 },  // 43
  { row: 8, col: 5 },  // 44
  { row: 8, col: 4 },  // 45
  { row: 8, col: 3 },  // 46
  { row: 8, col: 2 },  // 47: Star (SAFE)
  { row: 8, col: 1 },  // 48
  { row: 8, col: 0 },  // 49
  { row: 7, col: 0 },  // 50
  { row: 6, col: 0 },  // 51
] as const;

export const START_TRACK_INDEX: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set<number>([8, 21, 34, 47]);

export const HOME_STRETCH_COORDS: Record<LudoColor, readonly GridCoord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

export const YARD_SLOTS: Record<LudoColor, readonly GridCoord[]> = {
  red: [
    { row: 1.55, col: 1.55 },
    { row: 1.55, col: 3.45 },
    { row: 3.45, col: 1.55 },
    { row: 3.45, col: 3.45 },
  ],
  green: [
    { row: 1.55, col: 10.55 },
    { row: 1.55, col: 12.45 },
    { row: 3.45, col: 10.55 },
    { row: 3.45, col: 12.45 },
  ],
  yellow: [
    { row: 10.55, col: 10.55 },
    { row: 10.55, col: 12.45 },
    { row: 12.45, col: 10.55 },
    { row: 12.45, col: 12.45 },
  ],
  blue: [
    { row: 10.55, col: 1.55 },
    { row: 10.55, col: 3.45 },
    { row: 12.45, col: 1.55 },
    { row: 12.45, col: 3.45 },
  ],
};

export const HOME_GOAL_COORDS: Record<LudoColor, GridCoord> = {
  red: { row: 7, col: 6.35 },
  green: { row: 6.35, col: 7 },
  yellow: { row: 7, col: 7.65 },
  blue: { row: 7.65, col: 7 },
};

export function getGlobalTrackIndex(color: LudoColor, step: number): number | null {
  if (step < 0 || step > 50) return null;
  return (START_TRACK_INDEX[color] + step) % 52;
}

export function getTokenCoord(token: TokenState): GridCoord {
  if (token.step < 0) {
    return YARD_SLOTS[token.color][token.id];
  }
  if (token.step <= 50) {
    const idx = getGlobalTrackIndex(token.color, token.step)!;
    return OUTER_TRACK[idx];
  }
  if (token.step <= 55) {
    return HOME_STRETCH_COORDS[token.color][token.step - 51];
  }
  return HOME_GOAL_COORDS[token.color];
}

const ALL_COLORS: readonly LudoColor[] = ['red', 'green', 'yellow', 'blue'];

export function getActiveColorsForCount(playerCount: 2 | 4): LudoColor[] {
  return playerCount === 2 ? ['red', 'yellow'] : ['red', 'green', 'yellow', 'blue'];
}

export function canRoomStartMatch(joinedCount: number, requiredPlayers: number): boolean {
  return joinedCount >= requiredPlayers && requiredPlayers > 0;
}

export const ROOM_REVEAL_LEAD_MS = 5 * 60 * 1000;

export type RoomSchedulePhase =
  | 'waiting_players'
  | 'awaiting_admin_schedule'
  | 'countdown_room_hidden'
  | 'five_min_room_revealed'
  | 'ready_to_start'
  | 'playing'
  | 'finished';

export interface RoomScheduleSnapshot {
  phase: RoomSchedulePhase;
  isRoomCodeRevealed: boolean;
  isMatchReadyToStart: boolean;
  msUntilReveal: number;
  msUntilStart: number;
}

export function getRoomScheduleSnapshot(params: {
  status: 'waiting' | 'scheduled' | 'playing' | 'finished';
  joinedCount: number;
  playerCount: number;
  scheduledStartAtMs: number;
  nowMs: number;
}): RoomScheduleSnapshot {
  const { status, joinedCount, playerCount, scheduledStartAtMs, nowMs } = params;

  if (status === 'finished') {
    return {
      phase: 'finished',
      isRoomCodeRevealed: true,
      isMatchReadyToStart: false,
      msUntilReveal: 0,
      msUntilStart: 0,
    };
  }

  if (status === 'playing') {
    return {
      phase: 'playing',
      isRoomCodeRevealed: true,
      isMatchReadyToStart: true,
      msUntilReveal: 0,
      msUntilStart: 0,
    };
  }

  if (!canRoomStartMatch(joinedCount, playerCount)) {
    return {
      phase: 'waiting_players',
      isRoomCodeRevealed: false,
      isMatchReadyToStart: false,
      msUntilReveal: 0,
      msUntilStart: 0,
    };
  }

  if (!scheduledStartAtMs || scheduledStartAtMs <= 0) {
    return {
      phase: 'awaiting_admin_schedule',
      isRoomCodeRevealed: false,
      isMatchReadyToStart: false,
      msUntilReveal: 0,
      msUntilStart: 0,
    };
  }

  const msUntilStart = Math.max(0, scheduledStartAtMs - nowMs);
  const revealAtMs = scheduledStartAtMs - ROOM_REVEAL_LEAD_MS;
  const msUntilReveal = Math.max(0, revealAtMs - nowMs);

  if (nowMs >= scheduledStartAtMs) {
    return {
      phase: 'ready_to_start',
      isRoomCodeRevealed: true,
      isMatchReadyToStart: true,
      msUntilReveal: 0,
      msUntilStart: 0,
    };
  }

  if (nowMs >= revealAtMs) {
    return {
      phase: 'five_min_room_revealed',
      isRoomCodeRevealed: true,
      isMatchReadyToStart: false,
      msUntilReveal: 0,
      msUntilStart,
    };
  }

  return {
    phase: 'countdown_room_hidden',
    isRoomCodeRevealed: false,
    isMatchReadyToStart: false,
    msUntilReveal,
    msUntilStart,
  };
}

export function formatCountdownBn(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours} ঘ. ${pad(mins)} মি. ${pad(secs)} সে.`;
  }
  return `${pad(mins)} মি. ${pad(secs)} সে.`;
}

export function createInitialGameState(
  playerCount: 2 | 4,
  humanNames: string | string[] = 'আপনি',
): LudoGameState {
  const activeColors = getActiveColorsForCount(playerCount);
  const namesList = Array.isArray(humanNames) ? humanNames : [humanNames];

  const colorLabels: Record<LudoColor, string> = {
    red: namesList[0] || 'প্লেয়ার ১',
    green: playerCount === 4 ? namesList[1] || 'প্লেয়ার ২' : 'সবুজ',
    yellow:
      playerCount === 2
        ? namesList[1] || 'প্লেয়ার ২'
        : namesList[2] || 'প্লেয়ার ৩',
    blue: namesList[3] || 'প্লেয়ার ৪',
  };

  const makeTokens = (color: LudoColor): TokenState[] => [
    { id: 0, color, step: -1 },
    { id: 1, color, step: -1 },
    { id: 2, color, step: -1 },
    { id: 3, color, step: -1 },
  ];

  const makeStat = (color: LudoColor): PlayerMatchStats => {
    const activeIdx = activeColors.indexOf(color);
    const hasHuman = activeIdx !== -1 && Boolean(namesList[activeIdx]);
    return {
      color,
      name: colorLabels[color],
      isBot: !hasHuman && activeIdx !== -1 && namesList.length === 1 && color !== 'red',
      captures: 0,
      stepsMoved: 0,
      tokensHome: 0,
    };
  };

  return {
    activeColors,
    currentTurnIndex: 0,
    diceValue: null,
    hasRolled: false,
    consecutiveSixes: 0,
    tokens: {
      red: makeTokens('red'),
      green: makeTokens('green'),
      yellow: makeTokens('yellow'),
      blue: makeTokens('blue'),
    },
    stats: {
      red: makeStat('red'),
      green: makeStat('green'),
      yellow: makeStat('yellow'),
      blue: makeStat('blue'),
    },
    winnerColor: null,
    lastEventMessage: 'সব প্লেয়ার জয়েন করেছে! খেলা শুরু।',
    turnCount: 1,
  };
}

export interface SerializedRoomBoardFields {
  currentTurnIndex: number;
  diceValue: number;
  hasRolled: boolean;
  consecutiveSixes: number;
  tokensFlat: number[];
  capturesFlat: number[];
  stepsFlat: number[];
  lastEventMessage: string;
}

export function serializeGameStateToRoomFields(
  state: LudoGameState,
): SerializedRoomBoardFields {
  const tokensFlat: number[] = [];
  const capturesFlat: number[] = [];
  const stepsFlat: number[] = [];

  for (const color of ALL_COLORS) {
    for (let i = 0; i < 4; i++) {
      tokensFlat.push(state.tokens[color][i]?.step ?? -1);
    }
    capturesFlat.push(state.stats[color]?.captures ?? 0);
    stepsFlat.push(state.stats[color]?.stepsMoved ?? 0);
  }

  return {
    currentTurnIndex: state.currentTurnIndex,
    diceValue: state.diceValue ?? 0,
    hasRolled: state.hasRolled,
    consecutiveSixes: state.consecutiveSixes,
    tokensFlat,
    capturesFlat,
    stepsFlat,
    lastEventMessage: state.lastEventMessage.slice(0, 200),
  };
}

export function hydrateGameStateFromRoom(
  playerCount: 2 | 4,
  participantNames: string[],
  fields: SerializedRoomBoardFields,
): LudoGameState {
  const base = createInitialGameState(playerCount, participantNames);

  ALL_COLORS.forEach((color, colorIdx) => {
    for (let i = 0; i < 4; i++) {
      const step = fields.tokensFlat[colorIdx * 4 + i];
      base.tokens[color][i].step = typeof step === 'number' ? step : -1;
    }
    base.stats[color].captures = fields.capturesFlat[colorIdx] ?? 0;
    base.stats[color].stepsMoved = fields.stepsFlat[colorIdx] ?? 0;
    base.stats[color].tokensHome = base.tokens[color].filter((t) => t.step === 56).length;
  });

  const winner =
    base.activeColors.find((c) => base.tokens[c].every((t) => t.step === 56)) || null;

  return {
    ...base,
    currentTurnIndex: Math.max(0, Math.min(base.activeColors.length - 1, fields.currentTurnIndex)),
    diceValue: fields.diceValue >= 1 && fields.diceValue <= 6 ? fields.diceValue : null,
    hasRolled: Boolean(fields.hasRolled),
    consecutiveSixes: fields.consecutiveSixes ?? 0,
    winnerColor: winner,
    lastEventMessage: fields.lastEventMessage || base.lastEventMessage,
  };
}

export function getCurrentColor(state: LudoGameState): LudoColor {
  return state.activeColors[state.currentTurnIndex];
}

export function getMovableTokenIds(
  state: LudoGameState,
  color: LudoColor,
  diceValue: number,
): number[] {
  if (diceValue < 1 || diceValue > 6) return [];
  return state.tokens[color]
    .filter((token) => {
      if (token.step === 56) return false;
      if (token.step === -1) return diceValue === 6;
      return token.step + diceValue <= 56;
    })
    .map((t) => t.id);
}

export interface MoveOutcome {
  nextState: LudoGameState;
  captured: boolean;
  reachedHome: boolean;
  bonusTurn: boolean;
  deployed: boolean;
}

export function applyDiceRoll(state: LudoGameState, rolledValue: number): LudoGameState {
  if (state.winnerColor || state.hasRolled) return state;

  const color = getCurrentColor(state);
  const nextSixes = rolledValue === 6 ? state.consecutiveSixes + 1 : 0;

  // Triple six forfeits turn
  if (nextSixes >= 3) {
    const nextTurnIndex = (state.currentTurnIndex + 1) % state.activeColors.length;
    return {
      ...state,
      diceValue: rolledValue,
      hasRolled: false,
      consecutiveSixes: 0,
      currentTurnIndex: nextTurnIndex,
      turnCount: state.turnCount + 1,
      lastEventMessage: `${state.stats[color].name} পরপর ৩টি ৬ পেয়েছেন — চাল বাতিল!`,
    };
  }

  const movable = getMovableTokenIds(state, color, rolledValue);
  if (movable.length === 0) {
    const nextTurnIndex = (state.currentTurnIndex + 1) % state.activeColors.length;
    return {
      ...state,
      diceValue: rolledValue,
      hasRolled: false,
      consecutiveSixes: 0,
      currentTurnIndex: nextTurnIndex,
      turnCount: state.turnCount + 1,
      lastEventMessage: `${state.stats[color].name} ${rolledValue} পেয়েছেন, কোনো বৈধ চাল নেই।`,
    };
  }

  return {
    ...state,
    diceValue: rolledValue,
    hasRolled: true,
    consecutiveSixes: nextSixes,
    lastEventMessage: `${state.stats[color].name} ${rolledValue} পেয়েছেন — গুটি নির্বাচন করুন।`,
  };
}

export function applyTokenMove(state: LudoGameState, tokenId: number): MoveOutcome {
  if (!state.hasRolled || state.diceValue === null || state.winnerColor) {
    return { nextState: state, captured: false, reachedHome: false, bonusTurn: false, deployed: false };
  }

  const color = getCurrentColor(state);
  const dice = state.diceValue;
  const movable = getMovableTokenIds(state, color, dice);
  if (!movable.includes(tokenId)) {
    return { nextState: state, captured: false, reachedHome: false, bonusTurn: false, deployed: false };
  }

  const clonedTokens: Record<LudoColor, TokenState[]> = {
    red: state.tokens.red.map((t) => ({ ...t })),
    green: state.tokens.green.map((t) => ({ ...t })),
    yellow: state.tokens.yellow.map((t) => ({ ...t })),
    blue: state.tokens.blue.map((t) => ({ ...t })),
  };

  const clonedStats: Record<LudoColor, PlayerMatchStats> = {
    red: { ...state.stats.red },
    green: { ...state.stats.green },
    yellow: { ...state.stats.yellow },
    blue: { ...state.stats.blue },
  };

  const token = clonedTokens[color][tokenId];
  const wasInYard = token.step === -1;
  const newStep = wasInYard ? 0 : token.step + dice;
  token.step = newStep;

  clonedStats[color].stepsMoved += wasInYard ? 1 : dice;

  let captured = false;
  let capturedNames: string[] = [];

  if (newStep >= 0 && newStep <= 50) {
    const targetTrackIdx = getGlobalTrackIndex(color, newStep)!;
    if (!SAFE_TRACK_INDICES.has(targetTrackIdx)) {
      for (const oppColor of state.activeColors) {
        if (oppColor === color) continue;
        for (const oppToken of clonedTokens[oppColor]) {
          if (oppToken.step >= 0 && oppToken.step <= 50) {
            const oppTrackIdx = getGlobalTrackIndex(oppColor, oppToken.step);
            if (oppTrackIdx === targetTrackIdx) {
              oppToken.step = -1;
              captured = true;
              clonedStats[color].captures += 1;
              capturedNames.push(clonedStats[oppColor].name);
            }
          }
        }
      }
    }
  }

  const reachedHome = newStep === 56;
  if (reachedHome) {
    clonedStats[color].tokensHome = clonedTokens[color].filter((t) => t.step === 56).length;
  }

  const allHome = clonedTokens[color].every((t) => t.step === 56);
  const bonusTurn = !allHome && (dice === 6 || captured || reachedHome);
  const nextTurnIndex = bonusTurn
    ? state.currentTurnIndex
    : (state.currentTurnIndex + 1) % state.activeColors.length;

  let eventMessage = `${clonedStats[color].name} গুটি চালিয়েছেন (${dice})`;
  if (wasInYard) {
    eventMessage = `${clonedStats[color].name} নতুন গুটি বোর্ডে নামিয়েছেন!`;
  }
  if (captured) {
    eventMessage = `${clonedStats[color].name} ${capturedNames[0]}-এর গুটি কেটে বোনাস চাল পেয়েছেন!`;
  } else if (reachedHome) {
    eventMessage = `${clonedStats[color].name}-এর গুটি হোমে পৌঁছেছে!`;
  }
  if (allHome) {
    eventMessage = `${clonedStats[color].name} সব গুটি হোম করে ম্যাচ জিতেছেন!`;
  }

  return {
    nextState: {
      ...state,
      tokens: clonedTokens,
      stats: clonedStats,
      hasRolled: false,
      diceValue: dice,
      consecutiveSixes: bonusTurn ? state.consecutiveSixes : 0,
      currentTurnIndex: nextTurnIndex,
      winnerColor: allHome ? color : null,
      turnCount: state.turnCount + (bonusTurn ? 0 : 1),
      lastEventMessage: eventMessage,
    },
    captured,
    reachedHome,
    bonusTurn,
    deployed: wasInYard,
  };
}

/** Smart heuristic AI move selector for bot seats */
export function chooseBotTokenMove(state: LudoGameState): number | null {
  if (!state.hasRolled || state.diceValue === null) return null;
  const color = getCurrentColor(state);
  const dice = state.diceValue;
  const movable = getMovableTokenIds(state, color, dice);
  if (movable.length === 0) return null;
  if (movable.length === 1) return movable[0];

  let bestId = movable[0];
  let bestScore = -Infinity;

  for (const id of movable) {
    const token = state.tokens[color][id];
    const nextStep = token.step === -1 ? 0 : token.step + dice;
    let score = 0;

    // Prioritize reaching home
    if (nextStep === 56) score += 120;
    // Prioritize capturing an opponent
    if (nextStep >= 0 && nextStep <= 50) {
      const targetIdx = getGlobalTrackIndex(color, nextStep)!;
      if (!SAFE_TRACK_INDICES.has(targetIdx)) {
        for (const oppColor of state.activeColors) {
          if (oppColor === color) continue;
          const hits = state.tokens[oppColor].some(
            (ot) => ot.step >= 0 && ot.step <= 50 && getGlobalTrackIndex(oppColor, ot.step) === targetIdx,
          );
          if (hits) score += 100;
        }
      } else {
        score += 35; // Safe square landing
      }
    }
    // Deploying from yard on 6
    if (token.step === -1) score += 45;
    // Entering home stretch
    if (token.step <= 50 && nextStep >= 51) score += 50;
    // Slight preference to advance leading tokens
    score += Math.max(0, nextStep) * 0.5;

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }

  return bestId;
}
