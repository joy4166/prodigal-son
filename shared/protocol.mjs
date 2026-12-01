// shared/protocol.mjs
// v3.1 WebSocket JSON protocol types, sanitizers (nickname & teamName),
// subscribe_dashboard & leaderboard_update schemas, and message validators.

import {
  DIRS,
  ROOM_STATES,
  SHADOW_GUILT_TAGS,
  SIM_PHASES,
  STAGES,
  VALID_FX_EVENTS,
  VALID_PROMPT_IDS,
  normalizePromptId,
  normalizeStageId,
} from './constants.mjs';

export const C2S_TYPES = Object.freeze({
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  LEAVE_ROOM: 'leave_room',
  START_GAME: 'start_game',
  INPUT_STATE: 'input_state',
  SYNC_CONFIRM: 'sync_confirm',
  SUBSCRIBE_DASHBOARD: 'subscribe_dashboard',
  PING: 'ping',
});

export const S2C_TYPES = Object.freeze({
  ROOM_JOINED: 'room_joined',
  ROOM_ROSTER: 'room_roster',
  STAGE_INIT: 'stage_init',
  STATE_SNAPSHOT: 'state_snapshot',
  NARRATIVE_EVENT: 'narrative_event',
  FX_EVENT: 'fx_event',
  COMIC_STATE: 'comic_state',
  GAME_COMPLETE: 'game_complete',
  LEADERBOARD_UPDATE: 'leaderboard_update',
  ERROR: 'error',
  PONG: 'pong',
});

export const ERROR_CODES = Object.freeze({
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  ALREADY_STARTED: 'ALREADY_STARTED',
  NOT_HOST: 'NOT_HOST',
  MIN_PLAYERS: 'MIN_PLAYERS',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
});

export const SPEAKERS = Object.freeze([
  'NARRATOR',
  'PRODIGAL',
  'TEMPTRESS',
  'FALSE_FRIEND',
  'CREDITOR',
  'ACCUSER',
  'FATHER',
  'ELDER_BROTHER',
  'SYSTEM',
]);

export const WAYPOINT_KINDS = Object.freeze(['switch', 'timed_switch', 'checkpoint', 'goal']);

// 혼동되기 쉬운 문자(0/O, 1/I)를 제외한 4자리 영숫자 알파벳 (입장 시에는 모든 영숫자 4자리 허용)
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function sanitizeNickname(raw, fallbackSlot = 0) {
  if (typeof raw !== 'string') {
    return `순례자${fallbackSlot + 1}`;
  }
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 12);
  return cleaned.length > 0 ? cleaned : `순례자${fallbackSlot + 1}`;
}

export function sanitizeTeamName(raw, fallbackNickname = '순례자1') {
  if (typeof raw === 'string') {
    const cleaned = raw
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, 16);
    if (cleaned.length > 0) {
      return cleaned;
    }
  }
  const hostClean = sanitizeNickname(fallbackNickname, 0).slice(0, 13);
  return `${hostClean} 팀`.slice(0, 16);
}

export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function isValidRoomCode(code) {
  return typeof code === 'string' && /^[A-Z0-9]{4}$/.test(code);
}

export function normalizeDirs(rawDirs) {
  const src = rawDirs && typeof rawDirs === 'object' ? rawDirs : {};
  return {
    UP: Boolean(src.UP),
    DOWN: Boolean(src.DOWN),
    LEFT: Boolean(src.LEFT),
    RIGHT: Boolean(src.RIGHT),
  };
}

export function isValidStage(stage) {
  return typeof stage === 'string' && normalizeStageId(stage) !== null;
}

export function isCanonicalStage(stage) {
  return typeof stage === 'string' && STAGES.includes(stage);
}

function isValidWaypoint(wp) {
  if (wp === null || wp === undefined) return true;
  if (typeof wp !== 'object' || Array.isArray(wp)) return false;
  return (
    typeof wp.x === 'number' &&
    Number.isFinite(wp.x) &&
    typeof wp.y === 'number' &&
    Number.isFinite(wp.y) &&
    WAYPOINT_KINDS.includes(wp.kind)
  );
}

function isValidLeaderboardEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  return (
    typeof entry.teamName === 'string' &&
    entry.teamName.length > 0 &&
    entry.teamName.length <= 16 &&
    Number.isFinite(entry.activePlayTimeMs) &&
    Number.isFinite(entry.totalHazardHits) &&
    Number.isInteger(entry.playerCount)
  );
}

/**
 * 클라이언트 -> 서버(C2S) 메시지 스키마 검증 및 정규화
 */
export function validateClientMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_PAYLOAD,
      error: '메시지 형식이 올바르지 않습니다.',
    };
  }

  const { type } = msg;
  if (typeof type !== 'string') {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_PAYLOAD,
      error: '메시지 type 필드가 누락되었습니다.',
    };
  }

  switch (type) {
    case C2S_TYPES.CREATE_ROOM: {
      if (msg.nickname !== undefined && typeof msg.nickname !== 'string') {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '닉네임 형식이 올바르지 않습니다.',
        };
      }
      if (msg.teamName !== undefined && msg.teamName !== null && typeof msg.teamName !== 'string') {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '팀 이름 형식이 올바르지 않습니다.',
        };
      }
      let debugStage;
      if (msg.debugStage !== undefined && msg.debugStage !== null) {
        debugStage = normalizeStageId(msg.debugStage);
        if (!debugStage) {
          return {
            ok: false,
            code: ERROR_CODES.INVALID_PAYLOAD,
            error: '유효하지 않은 debugStage 값입니다.',
          };
        }
      }
      if (msg.windSeed !== undefined && msg.windSeed !== null && !Number.isFinite(Number(msg.windSeed))) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '유효하지 않은 windSeed 값입니다.',
        };
      }
      if (msg.roleSeed !== undefined && msg.roleSeed !== null && !Number.isFinite(Number(msg.roleSeed))) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '유효하지 않은 roleSeed 값입니다.',
        };
      }
      const nickname = sanitizeNickname(msg.nickname ?? '', 0);
      return {
        ok: true,
        value: {
          type,
          nickname,
          teamName: sanitizeTeamName(msg.teamName, nickname),
          solo: Boolean(msg.solo),
          debugStage,
          skipBriefing: Boolean(msg.skipBriefing),
          windSeed: msg.windSeed !== undefined && msg.windSeed !== null ? Number(msg.windSeed) : undefined,
          roleSeed: msg.roleSeed !== undefined && msg.roleSeed !== null ? (Number(msg.roleSeed) >>> 0) : undefined,
        },
      };
    }

    case C2S_TYPES.JOIN_ROOM: {
      const roomCode = normalizeRoomCode(msg.roomCode);
      if (!isValidRoomCode(roomCode)) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '4자리 방 코드를 정확히 입력해 주세요.',
        };
      }
      if (msg.reconnectToken !== undefined && msg.reconnectToken !== null && typeof msg.reconnectToken !== 'string') {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '재접속 토큰 형식이 올바르지 않습니다.',
        };
      }
      return {
        ok: true,
        value: {
          type,
          roomCode,
          nickname: sanitizeNickname(msg.nickname ?? '', 0),
          reconnectToken:
            typeof msg.reconnectToken === 'string' && msg.reconnectToken.trim()
              ? msg.reconnectToken.trim()
              : undefined,
        },
      };
    }

    case C2S_TYPES.LEAVE_ROOM: {
      return { ok: true, value: { type } };
    }

    case C2S_TYPES.START_GAME: {
      let debugStage;
      if (msg.debugStage !== undefined && msg.debugStage !== null) {
        debugStage = normalizeStageId(msg.debugStage);
        if (!debugStage) {
          return {
            ok: false,
            code: ERROR_CODES.INVALID_PAYLOAD,
            error: '유효하지 않은 debugStage 값입니다.',
          };
        }
      }
      if (msg.windSeed !== undefined && msg.windSeed !== null && !Number.isFinite(Number(msg.windSeed))) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '유효하지 않은 windSeed 값입니다.',
        };
      }
      if (msg.roleSeed !== undefined && msg.roleSeed !== null && !Number.isFinite(Number(msg.roleSeed))) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '유효하지 않은 roleSeed 값입니다.',
        };
      }
      return {
        ok: true,
        value: {
          type,
          debugStage,
          skipBriefing: msg.skipBriefing !== undefined ? Boolean(msg.skipBriefing) : undefined,
          windSeed: msg.windSeed !== undefined && msg.windSeed !== null ? Number(msg.windSeed) : undefined,
          roleSeed: msg.roleSeed !== undefined && msg.roleSeed !== null ? (Number(msg.roleSeed) >>> 0) : undefined,
        },
      };
    }

    case C2S_TYPES.INPUT_STATE: {
      if (!msg.dirs || typeof msg.dirs !== 'object' || Array.isArray(msg.dirs)) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '입력 방향(dirs) 객체가 필요합니다.',
        };
      }
      const seq = Number.isFinite(Number(msg.seq)) ? Math.max(0, Math.trunc(Number(msg.seq))) : 0;
      return {
        ok: true,
        value: {
          type,
          seq,
          dirs: normalizeDirs(msg.dirs),
        },
      };
    }

    case C2S_TYPES.SYNC_CONFIRM: {
      const normalizedPrompt = normalizePromptId(msg.promptId);
      if (!normalizedPrompt) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: '유효하지 않은 협동 확인 ID(promptId)입니다.',
        };
      }
      return {
        ok: true,
        value: {
          type,
          promptId: normalizedPrompt,
        },
      };
    }

    case C2S_TYPES.SUBSCRIBE_DASHBOARD: {
      if (msg.subscribe !== undefined && typeof msg.subscribe !== 'boolean') {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_PAYLOAD,
          error: 'subscribe 필드는 불리언이어야 합니다.',
        };
      }
      return {
        ok: true,
        value: {
          type,
          subscribe: msg.subscribe === undefined ? true : Boolean(msg.subscribe),
        },
      };
    }

    case C2S_TYPES.PING: {
      const clientTs = Number.isFinite(Number(msg.clientTs)) ? Number(msg.clientTs) : Date.now();
      return {
        ok: true,
        value: {
          type,
          clientTs,
        },
      };
    }

    default:
      return {
        ok: false,
        code: ERROR_CODES.INVALID_PAYLOAD,
        error: `지원하지 않는 메시지 타입입니다: ${type}`,
      };
  }
}

/**
 * 원시 JSON 문자열/버퍼 파싱 + C2S 스키마 검증
 */
export function parseClientMessage(raw) {
  let parsed;
  try {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    if (text.length > 4096) {
      return {
        ok: false,
        code: ERROR_CODES.INVALID_PAYLOAD,
        error: '메시지 크기가 허용 한도를 초과했습니다.',
      };
    }
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_PAYLOAD,
      error: '유효한 JSON 메시지가 아닙니다.',
    };
  }
  return validateClientMessage(parsed);
}

/**
 * 서버 -> 클라이언트(S2C) 메시지 스키마 검증 (단위/통합 테스트용)
 */
export function validateServerMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { ok: false, error: 'Message must be an object' };
  }
  switch (msg.type) {
    case S2C_TYPES.ROOM_JOINED:
      if (!isValidRoomCode(msg.roomCode)) return { ok: false, error: 'Invalid roomCode' };
      if (!ROOM_STATES.includes(msg.roomState)) return { ok: false, error: 'Invalid roomState' };
      if (!Number.isInteger(msg.slotIndex)) return { ok: false, error: 'Invalid slotIndex' };
      if (!Number.isInteger(msg.hostSlot)) return { ok: false, error: 'Invalid hostSlot' };
      if (typeof msg.reconnectToken !== 'string' || !msg.reconnectToken) {
        return { ok: false, error: 'Missing reconnectToken' };
      }
      if (typeof msg.teamName !== 'string' || msg.teamName.length === 0 || msg.teamName.length > 16) {
        return { ok: false, error: 'Invalid teamName on room_joined' };
      }
      if (!Number.isInteger(msg.roleSeed)) return { ok: false, error: 'Invalid roleSeed on room_joined' };
      if (!msg.previewDirsBySlot || typeof msg.previewDirsBySlot !== 'object') {
        return { ok: false, error: 'Missing previewDirsBySlot on room_joined' };
      }
      if (!isCanonicalStage(msg.stage)) return { ok: false, error: 'Invalid stage' };
      if (!Array.isArray(msg.players)) return { ok: false, error: 'Invalid players array' };
      return { ok: true };

    case S2C_TYPES.ROOM_ROSTER:
      if (!isValidRoomCode(msg.roomCode)) return { ok: false, error: 'Invalid roomCode' };
      if (!ROOM_STATES.includes(msg.roomState)) return { ok: false, error: 'Invalid roomState' };
      if (!Number.isInteger(msg.hostSlot)) return { ok: false, error: 'Invalid hostSlot' };
      if (typeof msg.teamName !== 'string' || msg.teamName.length === 0 || msg.teamName.length > 16) {
        return { ok: false, error: 'Invalid teamName on room_roster' };
      }
      if (!Number.isInteger(msg.roleSeed)) return { ok: false, error: 'Invalid roleSeed on room_roster' };
      if (!msg.previewDirsBySlot || typeof msg.previewDirsBySlot !== 'object') {
        return { ok: false, error: 'Missing previewDirsBySlot on room_roster' };
      }
      if (!isCanonicalStage(msg.stage)) return { ok: false, error: 'Invalid stage' };
      if (!Array.isArray(msg.players)) return { ok: false, error: 'Invalid players array' };
      return { ok: true };

    case S2C_TYPES.STAGE_INIT:
      if (!isCanonicalStage(msg.stage)) return { ok: false, error: 'Invalid stage' };
      if (!SIM_PHASES.includes(msg.phase)) return { ok: false, error: 'Invalid phase' };
      if (typeof msg.stageTitle !== 'string') return { ok: false, error: 'Missing stageTitle' };
      if (msg.teamName !== undefined && typeof msg.teamName !== 'string') {
        return { ok: false, error: 'Invalid stage_init.teamName' };
      }
      if (msg.roleSeed !== undefined && !Number.isInteger(msg.roleSeed)) {
        return { ok: false, error: 'Invalid stage_init.roleSeed' };
      }
      if (msg.briefing !== undefined && msg.briefing !== null) {
        if (
          typeof msg.briefing !== 'object' ||
          typeof msg.briefing.objective !== 'string' ||
          typeof msg.briefing.warning !== 'string' ||
          !VALID_PROMPT_IDS.includes(msg.briefing.promptId)
        ) {
          return { ok: false, error: 'Invalid stage_init.briefing' };
        }
      }
      if (msg.confirmedSlots !== undefined && !Array.isArray(msg.confirmedSlots)) {
        return { ok: false, error: 'Invalid stage_init.confirmedSlots' };
      }
      if (msg.requiredCount !== undefined && !Number.isInteger(msg.requiredCount)) {
        return { ok: false, error: 'Invalid stage_init.requiredCount' };
      }
      return { ok: true };

    case S2C_TYPES.STATE_SNAPSHOT:
      if (!Number.isInteger(msg.tick)) return { ok: false, error: 'Invalid tick' };
      if (!isCanonicalStage(msg.stage)) return { ok: false, error: 'Invalid stage' };
      if (!SIM_PHASES.includes(msg.phase)) return { ok: false, error: 'Invalid phase' };
      if (
        !msg.prodigal ||
        typeof msg.prodigal.x !== 'number' ||
        !Number.isFinite(msg.prodigal.x) ||
        typeof msg.prodigal.y !== 'number' ||
        !Number.isFinite(msg.prodigal.y)
      ) {
        return { ok: false, error: 'Invalid prodigal state' };
      }
      if (msg.prodigal.z !== undefined && (typeof msg.prodigal.z !== 'number' || !Number.isFinite(msg.prodigal.z))) {
        return { ok: false, error: 'Invalid prodigal.z' };
      }
      if (msg.prodigal.hidden !== undefined && typeof msg.prodigal.hidden !== 'boolean') {
        return { ok: false, error: 'Invalid prodigal.hidden' };
      }
      if (msg.prodigal.sliding !== undefined && typeof msg.prodigal.sliding !== 'boolean') {
        return { ok: false, error: 'Invalid prodigal.sliding' };
      }
      if (msg.prodigal.kneeling !== undefined && typeof msg.prodigal.kneeling !== 'boolean') {
        return { ok: false, error: 'Invalid prodigal.kneeling' };
      }
      if (
        msg.prodigal.guiltKneelMs !== undefined &&
        (typeof msg.prodigal.guiltKneelMs !== 'number' ||
          !Number.isFinite(msg.prodigal.guiltKneelMs) ||
          msg.prodigal.guiltKneelMs < 0)
      ) {
        return { ok: false, error: 'Invalid prodigal.guiltKneelMs' };
      }
      if (
        !msg.prodigal.tugOfWar ||
        typeof msg.prodigal.tugOfWar.x !== 'boolean' ||
        typeof msg.prodigal.tugOfWar.y !== 'boolean'
      ) {
        return { ok: false, error: 'Invalid prodigal.tugOfWar' };
      }
      if (!Array.isArray(msg.slotInputs)) {
        return { ok: false, error: 'Missing slotInputs array' };
      }
      for (const mask of msg.slotInputs) {
        if (!Number.isInteger(mask) || mask < 0 || mask > 15) {
          return { ok: false, error: `Invalid slotInputs mask: ${mask}` };
        }
      }
      if (!isValidWaypoint(msg.waypoint)) return { ok: false, error: 'Invalid waypoint' };
      if (!isValidWaypoint(msg.objectiveWaypoint)) return { ok: false, error: 'Invalid objectiveWaypoint' };
      if (!Array.isArray(msg.entities)) return { ok: false, error: 'Invalid entities array' };
      for (const ent of msg.entities) {
        if (ent.tagIdx !== undefined) {
          if (!Number.isInteger(ent.tagIdx) || ent.tagIdx < 0 || ent.tagIdx >= SHADOW_GUILT_TAGS.length) {
            return { ok: false, error: `Invalid entity.tagIdx: ${ent.tagIdx}` };
          }
        }
        if (ent.guiltTag !== undefined || ent.tagText !== undefined) {
          return { ok: false, error: 'Snapshots must transmit 1-byte tagIdx, never raw guilt strings' };
        }
      }
      if (msg.hordeShadows !== undefined) {
        if (!Array.isArray(msg.hordeShadows) || msg.hordeShadows.length % 4 !== 0) {
          return { ok: false, error: 'hordeShadows must be a stride-4 integer array' };
        }
        for (let i = 0; i < msg.hordeShadows.length; i += 4) {
          const hx = msg.hordeShadows[i];
          const hy = msg.hordeShadows[i + 1];
          const tagIdx = msg.hordeShadows[i + 2];
          const stateCode = msg.hordeShadows[i + 3];
          if (!Number.isInteger(hx) || !Number.isInteger(hy) || !Number.isInteger(stateCode)) {
            return { ok: false, error: 'hordeShadows coordinates and stateCode must be integers' };
          }
          if (!Number.isInteger(tagIdx) || tagIdx < 0 || tagIdx >= SHADOW_GUILT_TAGS.length) {
            return { ok: false, error: `Invalid hordeShadows tagIdx: ${tagIdx}` };
          }
        }
      }
      if (msg.gracePath !== undefined && msg.gracePath !== null) {
        if (
          typeof msg.gracePath !== 'object' ||
          Array.isArray(msg.gracePath) ||
          typeof msg.gracePath.topX !== 'number' ||
          !Number.isFinite(msg.gracePath.topX) ||
          typeof msg.gracePath.bottomY !== 'number' ||
          !Number.isFinite(msg.gracePath.bottomY) ||
          typeof msg.gracePath.width !== 'number' ||
          !Number.isFinite(msg.gracePath.width)
        ) {
          return { ok: false, error: 'Invalid gracePath object' };
        }
      }
      if (
        msg.dawnWaveProgress !== undefined &&
        (typeof msg.dawnWaveProgress !== 'number' ||
          !Number.isFinite(msg.dawnWaveProgress) ||
          msg.dawnWaveProgress < 0 ||
          msg.dawnWaveProgress > 1)
      ) {
        return { ok: false, error: 'Invalid dawnWaveProgress' };
      }
      if (msg.climaxBeat !== undefined && ![0, 1, 2, 3, 4].includes(msg.climaxBeat)) {
        return { ok: false, error: `Invalid climaxBeat: ${msg.climaxBeat}` };
      }
      if (
        msg.screenShakeMs !== undefined &&
        (typeof msg.screenShakeMs !== 'number' || !Number.isFinite(msg.screenShakeMs) || msg.screenShakeMs < 0)
      ) {
        return { ok: false, error: 'Invalid screenShakeMs' };
      }
      if (msg.stats !== undefined) {
        if (!msg.stats || typeof msg.stats !== 'object' || Array.isArray(msg.stats)) {
          return { ok: false, error: 'Invalid stats object' };
        }
        if (
          msg.stats.noProgressSec !== undefined &&
          (typeof msg.stats.noProgressSec !== 'number' ||
            !Number.isFinite(msg.stats.noProgressSec) ||
            msg.stats.noProgressSec < 0)
        ) {
          return { ok: false, error: 'Invalid stats.noProgressSec' };
        }
        if (
          msg.stats.addictionStacks !== undefined &&
          (!Number.isInteger(msg.stats.addictionStacks) || msg.stats.addictionStacks < 0)
        ) {
          return { ok: false, error: 'Invalid stats.addictionStacks' };
        }
        if (
          msg.stats.pendingBillBombs !== undefined &&
          (!Number.isInteger(msg.stats.pendingBillBombs) || msg.stats.pendingBillBombs < 0)
        ) {
          return { ok: false, error: 'Invalid stats.pendingBillBombs' };
        }
        if (msg.stats.selfCollapse !== undefined && typeof msg.stats.selfCollapse !== 'boolean') {
          return { ok: false, error: 'Invalid stats.selfCollapse' };
        }
        if (
          msg.stats.screenShakeMs !== undefined &&
          (typeof msg.stats.screenShakeMs !== 'number' ||
            !Number.isFinite(msg.stats.screenShakeMs) ||
            msg.stats.screenShakeMs < 0)
        ) {
          return { ok: false, error: 'Invalid stats.screenShakeMs' };
        }
        if (
          msg.stats.climaxBeat !== undefined &&
          ![0, 1, 2, 3, 4].includes(msg.stats.climaxBeat)
        ) {
          return { ok: false, error: `Invalid stats.climaxBeat: ${msg.stats.climaxBeat}` };
        }
      }
      for (const dir of DIRS) {
        if (typeof msg.activeDirs?.[dir] !== 'boolean') {
          return { ok: false, error: `Missing activeDirs.${dir}` };
        }
      }
      return { ok: true };

    case S2C_TYPES.NARRATIVE_EVENT:
      if (typeof msg.eventKey !== 'string') return { ok: false, error: 'Missing eventKey' };
      if (!SPEAKERS.includes(msg.speaker)) return { ok: false, error: 'Invalid speaker' };
      if (typeof msg.text !== 'string') return { ok: false, error: 'Missing text' };
      return { ok: true };

    case S2C_TYPES.FX_EVENT:
      if (typeof msg.fx !== 'string' || !VALID_FX_EVENTS.includes(msg.fx)) {
        return { ok: false, error: `Invalid fx event: ${msg.fx}` };
      }
      return { ok: true };

    case S2C_TYPES.COMIC_STATE:
      if (msg.sequence !== 'PROLOGUE' && msg.sequence !== 'EPILOGUE') {
        return { ok: false, error: 'Invalid comic sequence' };
      }
      if (![0, 1, 2, 3].includes(msg.cutIndex)) return { ok: false, error: 'Invalid cutIndex' };
      if (typeof msg.promptActive !== 'boolean') return { ok: false, error: 'Missing promptActive boolean' };
      if (msg.promptActive === false || msg.phase === 'PROLOGUE_DEPOSIT_SHOWCASE') {
        if (msg.promptId !== null) {
          return { ok: false, error: 'Showcase comic_state must have promptId: null' };
        }
      } else if (!VALID_PROMPT_IDS.includes(msg.promptId)) {
        return { ok: false, error: `Invalid promptId: ${msg.promptId}` };
      }
      if (
        msg.showcaseTimerMs !== undefined &&
        (typeof msg.showcaseTimerMs !== 'number' || !Number.isFinite(msg.showcaseTimerMs))
      ) {
        return { ok: false, error: 'Invalid showcaseTimerMs' };
      }
      if (msg.wealth !== undefined && (typeof msg.wealth !== 'number' || !Number.isFinite(msg.wealth))) {
        return { ok: false, error: 'Invalid wealth' };
      }
      if (!Array.isArray(msg.confirmedSlots)) return { ok: false, error: 'Invalid confirmedSlots' };
      if (!Number.isInteger(msg.requiredCount)) return { ok: false, error: 'Invalid requiredCount' };
      return { ok: true };

    case S2C_TYPES.GAME_COMPLETE:
      if (!msg.summary || typeof msg.summary !== 'object') return { ok: false, error: 'Missing summary' };
      return { ok: true };

    case S2C_TYPES.LEADERBOARD_UPDATE:
      if (!Array.isArray(msg.fastest) || !msg.fastest.every(isValidLeaderboardEntry)) {
        return { ok: false, error: 'Invalid leaderboard_update.fastest' };
      }
      if (!Array.isArray(msg.leastHits) || !msg.leastHits.every(isValidLeaderboardEntry)) {
        return { ok: false, error: 'Invalid leaderboard_update.leastHits' };
      }
      if (!Number.isInteger(msg.totalClears) || msg.totalClears < 0) {
        return { ok: false, error: 'Invalid leaderboard_update.totalClears' };
      }
      if (typeof msg.updatedAt !== 'string') {
        return { ok: false, error: 'Missing leaderboard_update.updatedAt' };
      }
      return { ok: true };

    case S2C_TYPES.ERROR:
      if (!Object.values(ERROR_CODES).includes(msg.code)) return { ok: false, error: 'Invalid error code' };
      if (typeof msg.message !== 'string') return { ok: false, error: 'Missing error message' };
      return { ok: true };

    case S2C_TYPES.PONG:
      if (
        typeof msg.clientTs !== 'number' ||
        !Number.isFinite(msg.clientTs) ||
        typeof msg.serverTs !== 'number' ||
        !Number.isFinite(msg.serverTs)
      ) {
        return { ok: false, error: 'Invalid pong timestamps' };
      }
      return { ok: true };

    default:
      return { ok: false, error: `Unknown S2C message type: ${msg.type}` };
  }
}

export function encodeMessage(type, payload = {}) {
  return JSON.stringify({ type, ...payload });
}

export function buildErrorMessage(code, message) {
  return { type: S2C_TYPES.ERROR, code, message };
}
