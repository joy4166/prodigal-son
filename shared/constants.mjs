// shared/constants.mjs
// Authoritative shared constants, hitboxes, stage parameters, and role assignment functions.

export const GAME_WIDTH = 320;          // 논리 캔버스 너비 (20 타일)
export const GAME_HEIGHT = 288;         // 논리 캔버스 높이 (18 타일)
export const TILE_SIZE = 16;            // 기본 타일 크기 (16x16 px)

export const MAP_TILE_WIDTH = 20;
export const MAP_TILE_HEIGHT = 60;
export const MAP_PIXEL_WIDTH = MAP_TILE_WIDTH * TILE_SIZE;   // 320
export const MAP_PIXEL_HEIGHT = MAP_TILE_HEIGHT * TILE_SIZE; // 960

export const TICK_RATE = 30;            // 서버 시뮬레이션 틱 (30Hz, 33.333ms)
export const SNAPSHOT_RATE = 20;        // 클라이언트 상태 브로드캐스트 (20Hz, 50ms)

export const ROOM_STATES = Object.freeze(['LOBBY', 'PLAYING', 'COMPLETE']);

export const STAGES = Object.freeze([
  'PROLOGUE',
  'STAGE_1',
  'STAGE_2',
  'STAGE_3',
  'STAGE_4',
  'EPILOGUE',
  'COMPLETE',
]);

export const ARCADE_STAGES = Object.freeze([
  'STAGE_1',
  'STAGE_2',
  'STAGE_3',
  'STAGE_4',
]);

export const SIM_PHASES = Object.freeze([
  'ROLE_INTRO',            // 스테이지 시작 직후 2.0초 역할/방향 확인 유예 구간
  'PLAYING',               // 일반 실시간 협동 플레이
  'BANKRUPTCY_CLIMAX',     // Stage 1 북단 황금 왕좌 앞 강제 추심/파산 연출
  'REPENTANCE_PROMPT',     // Stage 3 북단 회개 구역 도달 (모래폭풍 외력 정지 & 동시 회개 대기)
  'ENCIRCLEMENT_STUN',     // Stage 4 북단 정죄의 그림자 완전 포위 스턴 (2.2초)
  'FATHER_RESCUE',         // Stage 4 맨발의 아버지 질주 및 은혜의 파동(Shockwave) 확장
  'RESTORATION_CUTSCENE',  // Stage 4 제일 좋은 옷/가락지/신발 회복 연출 후 EPILOGUE 전환
]);

export const PROMPT_IDS = Object.freeze({
  PROLOGUE_CUT_0: 'prologue_cut_0',
  PROLOGUE_CUT_1: 'prologue_cut_1',
  PROLOGUE_CUT_2: 'prologue_cut_2',
  PROLOGUE_CUT_3: 'prologue_cut_3',
  PROLOGUE_ACCEPT: 'prologue_accept',     // [ 유산 수락하기 ] -> ₩ 100,000,000
  STAGE3_REPENT: 'stage3_repent',         // [ 하늘과 아버지께로 돌아가기 ]
  EPILOGUE_CUT_0: 'epilogue_cut_0',
  EPILOGUE_CUT_1: 'epilogue_cut_1',
  EPILOGUE_CUT_2: 'epilogue_cut_2',
  EPILOGUE_CUT_3: 'epilogue_cut_3',
  EPILOGUE_COMPLETE: 'epilogue_complete', // [ 공동체 나눔 카드로 이동 ]
});

export const VALID_PROMPT_IDS = Object.freeze(Object.values(PROMPT_IDS));

export const FX_EVENTS = Object.freeze({
  WEALTH_DEPOSIT: 'WEALTH_DEPOSIT',
  DEBT_HIT: 'DEBT_HIT',
  BANKRUPT: 'BANKRUPT',
  CAROB_EAT: 'CAROB_EAT',
  CHECKPOINT_RESET: 'CHECKPOINT_RESET',
  MIRAGE_FADE: 'MIRAGE_FADE',
  SHADOW_HIT: 'SHADOW_HIT',
  FATHER_RESCUE: 'FATHER_RESCUE',
  RESTORE_ROBE: 'RESTORE_ROBE',
});

export const VALID_FX_EVENTS = Object.freeze(Object.values(FX_EVENTS));

export const DIRS = Object.freeze(['UP', 'DOWN', 'LEFT', 'RIGHT']);
export const CLOCKWISE_DIRS = Object.freeze(['UP', 'RIGHT', 'DOWN', 'LEFT']);

export const DIR_META = Object.freeze({
  UP:    Object.freeze({ arrow: '▲', ko: '위',   shortKo: '상', dx: 0,  dy: -1 }),
  DOWN:  Object.freeze({ arrow: '▼', ko: '아래', shortKo: '하', dx: 0,  dy: 1 }),
  LEFT:  Object.freeze({ arrow: '◀', ko: '왼쪽', shortKo: '좌', dx: -1, dy: 0 }),
  RIGHT: Object.freeze({ arrow: '▶', ko: '오른쪽', shortKo: '우', dx: 1,  dy: 0 }),
});

export const WIND_VECTORS_8 = Object.freeze([
  Object.freeze({ id: 'W',  label: '◀ 서풍',   dx: -1, dy: 0 }),
  Object.freeze({ id: 'E',  label: '▶ 동풍',   dx:  1, dy: 0 }),
  Object.freeze({ id: 'S',  label: '▼ 남풍',   dx:  0, dy: 1 }),
  Object.freeze({ id: 'N',  label: '▲ 북풍',   dx:  0, dy: -1 }),
  Object.freeze({ id: 'SW', label: '↙ 남서풍', dx: -Math.SQRT1_2, dy:  Math.SQRT1_2 }),
  Object.freeze({ id: 'SE', label: '↘ 남동풍', dx:  Math.SQRT1_2, dy:  Math.SQRT1_2 }),
  Object.freeze({ id: 'NW', label: '↖ 북서풍', dx: -Math.SQRT1_2, dy: -Math.SQRT1_2 }),
  Object.freeze({ id: 'NE', label: '↗ 북동풍', dx:  Math.SQRT1_2, dy: -Math.SQRT1_2 }),
]);

export const PLAYER_LIMITS = Object.freeze({
  MIN_COOP_PLAYERS: 2,
  MAX_PLAYERS: 4,
  ALLOW_SOLO_PREVIEW: true,
});

export const ROOM_LIMITS = Object.freeze({
  MAX_ROOMS: 80,
  ROOM_CODE_LENGTH: 4,
  RECONNECT_GRACE_MS: 90_000,
  LOBBY_IDLE_TTL_MS: 15 * 60_000,
  COMPLETE_TTL_MS: 5 * 60_000,
  RATE_LIMIT_WARN_PER_SEC: 60,
  RATE_LIMIT_CLOSE_PER_SEC: 200,
  MAX_BUFFERED_BYTES: 65_536,
});

// 월드 (x, y) = 발밑 접지 중심점 (24x32 기준 로컬 (12, 28)) 상대 오프셋
export const PLAYER_HITBOX = Object.freeze({
  offsetX: -6,
  offsetY: -8,
  width: 12,
  height: 10,
});

export const ENTITY_HITBOXES = Object.freeze({
  temptress:      Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  false_friend:   Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  pig:            Object.freeze({ offsetX: -8,  offsetY: -10, width: 16, height: 10 }),
  creditor:       Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  accuser_shadow: Object.freeze({ offsetX: -7,  offsetY: -9,  width: 14, height: 11 }),
  father:         Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  elder_brother:  Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  carob_pod:      Object.freeze({ offsetX: -7,  offsetY: -10, width: 14, height: 12 }),
  luxury_chest:   Object.freeze({ offsetX: -9,  offsetY: -12, width: 18, height: 14 }),
  banquet_table:  Object.freeze({ offsetX: -20, offsetY: -16, width: 40, height: 18 }),
  throne:         Object.freeze({ offsetX: -18, offsetY: -22, width: 36, height: 24 }),
  mirage_house:   Object.freeze({ offsetX: -18, offsetY: -24, width: 36, height: 28 }),
});

export const PHYSICS = Object.freeze({
  BASE_SPEED: 84,                       // 기본 이동 속도 (px/sec)
  DIAGONAL_FACTOR: Math.SQRT1_2,        // 대각선 이동 시 속도 정규화 (0.7071)
  PLAYER_HITBOX,
  IFRAME_SEC: 0.65,                     // 피격 후 무적 시간 (연속 다단히트 방지)
  ROLE_INTRO_SEC: 2.0,                  // 스테이지 진입 시 방향키 배정 확인 유예 시간
});

export const STAGE_CONFIG = Object.freeze({
  INITIAL_WEALTH: 100_000_000,          // 프롤로그 유산 수령액: ₩ 100,000,000

  STAGE_1: Object.freeze({
    BASE_DEBT_HIT: 4_500_000,
    DEBT_GROWTH_BASE: 1.55,             // Math.round(4_500_000 * Math.pow(1.55, temptationHits))
    MAX_CLIMAX_DEBT: -9_999_999_999,    // 왕좌 앞 강제 파산 시 치솟는 최종 부채 한도
    THRONE_TRAP_Y: 176,                 // 황금 왕좌 앞 강제 파산 트리거 Y좌표 (왕좌 y=96 도달 불가)
    THRONE_BLOCK_Y: 144,                // 왕좌 전면 물리적 북진 차단선 (row 8 벨벳 차단봉)
    THRONE_DRAIN_INTERVAL_SEC: 0.22,    // 왕좌 함정 진입 시 강제 추심 간격
    BANKRUPTCY_OUTRO_SEC: 3.2,          // 파산 확정 후 암전/두 대사(s1_bankrupt_1,2) 연출 시간
  }),

  STAGE_2: Object.freeze({
    INITIAL_HUNGER: 100,
    MAX_HUNGER: 100,
    HUNGER_DRAIN_PER_SEC: 5.5,          // PLAYING 페이즈 중 초당 허기 감소량
    MIN_SPEED_FACTOR: 0.38,             // speedFactor = 0.38 + 0.62 * (hunger / 100)
    MAX_SPEED_DELTA: 0.62,
    CAROB_RESTORE: 28,                  // 쥐엄나무 열매 회복량 (+28)
    CAROB_RESPAWN_SEC: 8.0,             // 소프트락 방지용 열매 재생성 주기
    STARVATION_GRACE_SEC: 1.5,          // 허기 0 지속 시 탈진 리셋 유예 시간
    RESPAWN_HUNGER_FLOOR: 60,           // 체크포인트 복귀 시 최소 보장 허기
    RESPAWN_INVULN_SEC: 1.0,            // 체크포인트 복귀 시 보호 무적 시간
  }),

  STAGE_3: Object.freeze({
    SANDSTORM_PERIOD_SEC: 5.0,          // 5초 주기 전방향 모래폭풍 방향 전환
    SANDSTORM_WARN_SEC: 1.2,            // 전환 1.2초 전 HUD 풍향 사전 경고
    SANDSTORM_PUSH_SPEED: 38,           // 모래폭풍 외력 속도 (px/sec)
    MIRAGE_DISSOLVE_RADIUS: 36,         // 신기루 집 소멸 감지 반경 (px)
    MIRAGE_SLOW_FACTOR: 0.70,           // 신기루 현혹 시 일시 감속 배율
    MIRAGE_SLOW_SEC: 1.2,               // 신기루 현혹 지속 시간
    REPENTANCE_ZONE_Y: 112,             // 북단 동시 회개 프롬프트 활성화 및 풍압 해제 Y좌표
  }),

  STAGE_4: Object.freeze({
    EARLY_ZONE_Y: 640,                  // 남단: 경미한 넉백 구간 (y > 640)
    DENSE_ZONE_Y: 272,                  // 중단: 밀집 추격 구간 (272 < y <= 640)
    ENCIRCLEMENT_TRIGGER_Y: 224,        // 북단: 회피 불가 포위 스턴 발동 Y좌표
    KNOCKBACK_PX: 28,                   // 정죄의 그림자 접촉 시 남쪽 넉백 거리
    STAGGER_SEC: 0.35,                  // 접촉 시 경직 시간
    ENCIRCLEMENT_STUN_SEC: 2.2,         // 포위 절망 연출 시간 -> 이후 맨발의 아버지 등장
    FATHER_RUN_SPEED: 148,              // 맨발로 달려오는 아버지 속도 (px/sec)
    EMBRACE_HOLD_SEC: 1.75,             // 아버지 포옹 및 은혜의 파동 유지 시간
    SHOCKWAVE_MAX_RADIUS: 260,          // 은혜의 파동 반경 (모든 그림자 즉시 소멸)
    RESTORATION_OUTRO_SEC: 5.6,         // 고백(s4_son_confess) -> 예복(s4_restore_robe) -> 잔치 입장(s4_restore_feast) 연출 시간
  }),
});

export const STAGE_META = Object.freeze({
  PROLOGUE: Object.freeze({
    title: '프롤로그: 아버지의 집을 떠나',
    subtitle: '유산을 품고 집을 나서는 둘째 아들',
    mapId: null,
  }),
  STAGE_1: Object.freeze({
    title: '제1장: 먼 나라의 화려한 거리',
    subtitle: '유혹과 아첨을 피해 북쪽 황금 왕좌로 나아가세요!',
    mapId: 'stage1',
  }),
  STAGE_2: Object.freeze({
    title: '제2장: 돼지우리의 기근',
    subtitle: '쥐엄나무 열매로 버티며 돼지와 빚쟁이를 피해 탈출하세요!',
    mapId: 'stage2',
  }),
  STAGE_3: Object.freeze({
    title: '제3장: 광야의 모래폭풍과 신기루',
    subtitle: '5초마다 바뀌는 모래폭풍을 견디고 가짜 신기루에 속지 마세요!',
    mapId: 'stage3',
  }),
  STAGE_4: Object.freeze({
    title: '제4장: 집으로 가는 길, 아버지의 품',
    subtitle: '정죄의 속삭임을 헤치고 아버지의 집 대문을 향해 나아가세요!',
    mapId: 'stage4',
  }),
  EPILOGUE: Object.freeze({
    title: '에필로그: 문밖에 서 있는 또 한 사람',
    subtitle: '잔칫집 밖, 맏아들의 시선',
    mapId: null,
  }),
  COMPLETE: Object.freeze({
    title: '돌아온 탕자: 함께 집으로 — 공동체 나눔',
    subtitle: '함께 걸어온 조원들과 마음을 나누어 보세요',
    mapId: null,
  }),
});

// 3인 협동 스테이지별 순환 방향 매트릭스 (MASTER_PLAN.md §3.1)
const ROLE_MATRIX_3P = Object.freeze({
  STAGE_1: Object.freeze([['UP', 'DOWN'], ['LEFT'], ['RIGHT']]),
  STAGE_2: Object.freeze([['RIGHT'], ['LEFT', 'UP'], ['DOWN']]),
  STAGE_3: Object.freeze([['DOWN'], ['LEFT'], ['UP', 'RIGHT']]),
  STAGE_4: Object.freeze([['UP', 'LEFT'], ['RIGHT'], ['DOWN']]),
});

const STAGE_ROTATION_OFFSET = Object.freeze({
  STAGE_1: 0,
  STAGE_2: 1,
  STAGE_3: 2,
  STAGE_4: 3,
});

/**
 * 월드 (x, y) 발밑 앵커 기준 AABB 사각형 계산 (MASTER_PLAN.md §2.1)
 */
export function getWorldAABB(x, y, hitbox = PLAYER_HITBOX) {
  return {
    left: x + hitbox.offsetX,
    right: x + hitbox.offsetX + hitbox.width,
    top: y + hitbox.offsetY,
    bottom: y + hitbox.offsetY + hitbox.height,
  };
}

/**
 * 두 월드 AABB 사각형 충돌 여부 판정
 */
export function aabbOverlap(a, b) {
  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

/**
 * Stage 1 지수적 부채 차감액 계산
 */
export function calculateStage1DebtDrain(temptationHits) {
  return Math.round(
    STAGE_CONFIG.STAGE_1.BASE_DEBT_HIT *
      Math.pow(STAGE_CONFIG.STAGE_1.DEBT_GROWTH_BASE, Math.max(0, temptationHits))
  );
}

/**
 * Stage 2 허기 비례 이동속도 배율 계산
 */
export function calculateStage2SpeedMultiplier(hunger) {
  const clamped = Math.max(0, Math.min(STAGE_CONFIG.STAGE_2.MAX_HUNGER, hunger));
  return (
    STAGE_CONFIG.STAGE_2.MIN_SPEED_FACTOR +
    STAGE_CONFIG.STAGE_2.MAX_SPEED_DELTA * (clamped / STAGE_CONFIG.STAGE_2.MAX_HUNGER)
  );
}

/**
 * 인원수, 스테이지, 슬롯 인덱스에 따른 기본 담당 방향 반환 (MASTER_PLAN.md §3.1)
 * - slotIndex가 숫자로 주어지면 해당 슬롯의 방향 배열(string[]) 반환
 * - slotIndex가 생략(undefined/null)되면 { 0: [...], 1: [...] } 전체 슬롯 맵 반환
 */
export function getAssignedDirections(playerCount, stageId = 'STAGE_1', slotIndex = undefined) {
  const count = Math.max(1, Math.min(PLAYER_LIMITS.MAX_PLAYERS, Number(playerCount) || 1));
  const normalizedStage = Object.prototype.hasOwnProperty.call(STAGE_ROTATION_OFFSET, stageId)
    ? stageId
    : 'STAGE_1';

  if (slotIndex === undefined || slotIndex === null) {
    const bySlot = {};
    for (let s = 0; s < count; s += 1) {
      bySlot[s] = getAssignedDirections(count, normalizedStage, s);
    }
    return bySlot;
  }

  const slot = Number(slotIndex);
  if (!Number.isInteger(slot) || slot < 0 || slot >= count) {
    return [];
  }

  if (count === 1) {
    return [...DIRS];
  }

  if (count === 2) {
    const isEvenStage = normalizedStage === 'STAGE_2' || normalizedStage === 'STAGE_4';
    if (!isEvenStage) {
      return slot === 0 ? ['UP', 'DOWN'] : ['LEFT', 'RIGHT'];
    }
    return slot === 0 ? ['LEFT', 'RIGHT'] : ['UP', 'DOWN'];
  }

  if (count === 3) {
    const row = ROLE_MATRIX_3P[normalizedStage] || ROLE_MATRIX_3P.STAGE_1;
    return [...(row[slot] || [])];
  }

  // count === 4: 1인 1방향 시계방향 순환 (STAGE_1: UP, RIGHT, DOWN, LEFT)
  const offset = STAGE_ROTATION_OFFSET[normalizedStage] ?? 0;
  return [CLOCKWISE_DIRS[(slot + offset) % 4]];
}

// Coordinator/QA alias 지원
export const getRoleDirections = getAssignedDirections;

export function getAssignedDirectionsBySlot(playerCount, stageId = 'STAGE_1') {
  return getAssignedDirections(playerCount, stageId);
}

/**
 * 연결 단절 슬롯의 방향키를 활성 슬롯에 라운드로빈으로 임시 위임 (MASTER_PLAN.md §3.2)
 * @param {number} playerCount 총 방 참가 슬롯 수 (1..4)
 * @param {string} stageId 현재 스테이지 ID
 * @param {Iterable<number>} connectedSlots 현재 connected === true 인 slotIndex 목록
 * @returns {Record<number, string[]>} 슬롯별 유효 방향 배열 맵 (active.length === 0 이면 {})
 */
export function getEffectiveDirections(playerCount, stageId = 'STAGE_1', connectedSlots = []) {
  const count = Math.max(1, Math.min(PLAYER_LIMITS.MAX_PLAYERS, Number(playerCount) || 1));
  const activeSet = new Set();
  for (const rawSlot of connectedSlots || []) {
    const s = Number(rawSlot);
    if (Number.isInteger(s) && s >= 0 && s < count) {
      activeSet.add(s);
    }
  }

  const active = [...activeSet].sort((a, b) => a - b);
  if (active.length === 0) {
    return {};
  }

  const effectiveBySlot = {};
  for (let s = 0; s < count; s += 1) {
    effectiveBySlot[s] = activeSet.has(s)
      ? [...getAssignedDirections(count, stageId, s)]
      : [];
  }

  let orphanIdx = 0;
  for (let d = 0; d < count; d += 1) {
    if (activeSet.has(d)) continue;
    const orphanDirs = getAssignedDirections(count, stageId, d);
    for (const dir of orphanDirs) {
      const targetSlot = active[orphanIdx % active.length];
      orphanIdx += 1;
      if (!effectiveBySlot[targetSlot].includes(dir)) {
        effectiveBySlot[targetSlot].push(dir);
      }
    }
  }

  return effectiveBySlot;
}
