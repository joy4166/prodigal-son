// shared/constants.mjs
// Authoritative v3.1 shared constants, 8-substage topology, 35 entity hitboxes,
// DIR_BIT bitmask helpers, SPLIT_PAD_ORDER adaptive tablet pad helper,
// 12-gimmick & 3-act climax parameters, digit-aware Korean subject particle,
// and deterministic mulberry32 Fisher-Yates 8-stage role schedule.

export const GAME_WIDTH = 320;          // 논리 뷰포트 너비 (20 타일)
export const GAME_HEIGHT = 288;         // 논리 뷰포트 높이 (18 타일)
export const TILE_SIZE = 16;            // 기본 타일 크기 (16x16 px)

export const MAP_TILE_WIDTH = 48;       // 광역 2D 맵 가로 타일 수
export const MAP_TILE_HEIGHT = 48;      // 광역 2D 맵 세로 타일 수
export const MAP_PIXEL_WIDTH = MAP_TILE_WIDTH * TILE_SIZE;   // 768 px
export const MAP_PIXEL_HEIGHT = MAP_TILE_HEIGHT * TILE_SIZE; // 768 px

export const TICK_RATE = 30;            // 서버 물리 시뮬레이션 (30Hz, 33.333ms)
export const SNAPSHOT_RATE = 20;        // 클라이언트 스냅샷 브로드캐스트 (20Hz, 50ms)

export const ROOM_STATES = Object.freeze(['LOBBY', 'PLAYING', 'COMPLETE']);

export const STAGES = Object.freeze([
  'PROLOGUE',
  'STAGE_1_1',
  'STAGE_1_2',
  'STAGE_2_1',
  'STAGE_2_2',
  'STAGE_3_1',
  'STAGE_3_2',
  'STAGE_4_1',
  'STAGE_4_2',
  'EPILOGUE',
  'COMPLETE',
]);

export const ARCADE_STAGES = Object.freeze([
  'STAGE_1_1',
  'STAGE_1_2',
  'STAGE_2_1',
  'STAGE_2_2',
  'STAGE_3_1',
  'STAGE_3_2',
  'STAGE_4_1',
  'STAGE_4_2',
]);

export const STAGE_ALIASES = Object.freeze({
  STAGE_1: 'STAGE_1_1',
  STAGE_2: 'STAGE_2_1',
  STAGE_3: 'STAGE_3_1',
  STAGE_4: 'STAGE_4_1',
});

export const DEBUG_STAGE_ALIASES = STAGE_ALIASES;

export function normalizeStageId(rawStage) {
  if (!rawStage || typeof rawStage !== 'string') return null;
  const upper = rawStage.trim().toUpperCase();
  if (STAGE_ALIASES[upper]) return STAGE_ALIASES[upper];
  return STAGES.includes(upper) ? upper : null;
}

// 태블릿 세로(768x1024) 양손 엄지 분할 패드 정렬용 표준 인체공학 순서 (좌측 엄지 선호 -> 우측 엄지 선호)
export const SPLIT_PAD_ORDER = Object.freeze(['LEFT', 'UP', 'DOWN', 'RIGHT']);

// 실시간 슬롯별 입력 가시화(slotInputs)용 4비트 방향 마스크 (0..15)
export const DIR_BIT = Object.freeze({
  UP: 1,
  DOWN: 2,
  LEFT: 4,
  RIGHT: 8,
});

export function encodeDirsBitmask(dirs = {}) {
  return (
    (dirs.UP ? DIR_BIT.UP : 0) |
    (dirs.DOWN ? DIR_BIT.DOWN : 0) |
    (dirs.LEFT ? DIR_BIT.LEFT : 0) |
    (dirs.RIGHT ? DIR_BIT.RIGHT : 0)
  );
}

export function decodeDirsBitmask(mask = 0) {
  const n = Number(mask) | 0;
  return {
    UP: Boolean(n & DIR_BIT.UP),
    DOWN: Boolean(n & DIR_BIT.DOWN),
    LEFT: Boolean(n & DIR_BIT.LEFT),
    RIGHT: Boolean(n & DIR_BIT.RIGHT),
  };
}

/**
 * 태블릿 세로(768x1024) 적응형 양손 엄지 분할 패드 매핑 (MASTER_PLAN.md v3.1 §3.1)
 */
export function computeSplitPadAssignment(effectiveDirs = []) {
  const set = new Set(Array.isArray(effectiveDirs) ? effectiveDirs : []);
  const ordered = SPLIT_PAD_ORDER.filter((d) => set.has(d));
  if (ordered.length >= 4) {
    return { left: ['LEFT', 'UP'], right: ['DOWN', 'RIGHT'] };
  }
  if (ordered.length === 3) {
    return { left: [ordered[0], ordered[1]], right: [ordered[2]] };
  }
  if (ordered.length === 2) {
    return { left: [ordered[0]], right: [ordered[1]] };
  }
  if (ordered.length === 1) {
    return { left: [ordered[0]], right: [ordered[0]] };
  }
  return { left: [], right: [] };
}

// 200인 20Hz 스냅샷 대역폭 최적화를 위해 1바이트 정수 tagIdx(0..7)로만 전송하는 죄책감 태그 사전
export const SHADOW_GUILT_TAGS = Object.freeze([
  '염치가 없다!',
  '네가 감히 돌아와?',
  '품꾼으로도 안 써줄걸!',
  '더러운 죄인!',
  '다 네 탓이야!',
  '문전박대당할걸!',
  '살림을 다 날린 주제에!',
  '아들 자격도 없어!',
]);

export const SIM_PHASES = Object.freeze([
  'STAGE_BRIEFING',             // 서브스테이지 시작 전 미션 브리핑 (activePlayTimeMs 집계 제외!)
  'PROLOGUE_DEPOSIT_SHOWCASE',  // 프롤로그 Cut 3 유산 수령 직후 2.8s 코인 분수 쇼케이스
  'PLAYING',                    // 유일하게 activePlayTimeMs가 누적되는 실시간 2D 협동 플레이 페이즈!
  'BANKRUPTCY_CLIMAX',          // Stage 1-2 황금 왕좌 앞 9.5s 4박자 환호->냉소->스포트라이트->추락
  'FALLING_TO_STAGE2',          // Stage 1-2 추락 하위 호환 별칭
  'STAGE2_MIRAGE_CLIMAX',       // Stage 2-2 아버지+집 환영 모래 붕괴 및 동시 회개 다짐 대기
  'REPENTANCE_PROMPT',          // Stage 3-2 회개의 마루 도달 (풍압 정지 & 동시 회개 대기)
  'ENCIRCLEMENT_STUN',          // Stage 4-2 96개 정죄의 그림자 전면 암전 포위 (3.2s 집결 + 2.6s 홀드)
  'FATHER_RESCUE',              // Stage 4-2 수직 황금 은혜의 빛길(3.0s 질주) + 0.4s 포옹 프리즈 + 3.7s 새벽 노을 파동
  'RESTORATION_CUTSCENE',       // Stage 4-2 12.0s (대사당 4.0s × 3줄) 회복 예복·가락지·잔칫집 입장 컷신
]);

export const PROMPT_IDS = Object.freeze({
  PROLOGUE_CUT_0: 'prologue_cut_0',
  PROLOGUE_CUT_1: 'prologue_cut_1',
  PROLOGUE_ACCEPT: 'prologue_accept',               // Cut 3(유산 주머니): [ 아버지의 유산 두 손으로 받기 ]
  PROLOGUE_CUT_3: 'prologue_cut_3',                 // 2.8s 쇼케이스 종료 후 Cut 4: [ 먼 나라로 출발하기 ]
  STAGE_BRIEFING_CONFIRM: 'stage_briefing_confirm', // 각 서브스테이지 시작 전: [ 목표 확인 · 출발하기 ]
  STAGE_BRIEFING_ACCEPT: 'stage_briefing_confirm',  // 브리핑 확인 별칭 호환
  STAGE2_REPENT: 'stage2_repent',                   // Stage 2-2 환영 붕괴 후: [ 아버지께 잘못을 빌고 집으로 돌아가자 ]
  STAGE3_REPENT: 'stage3_repent',                   // Stage 3-2 회개의 마루: [ 하늘과 아버지께로 돌아가기 ]
  EPILOGUE_CUT_0: 'epilogue_cut_0',
  EPILOGUE_CUT_1: 'epilogue_cut_1',
  EPILOGUE_CUT_2: 'epilogue_cut_2',
  EPILOGUE_COMPLETE: 'epilogue_complete',           // Epilogue Cut 4 확인 버튼: [ 엔딩으로 ]
});

export const PROMPT_ALIASES = Object.freeze({
  stage_briefing_accept: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
});

export const VALID_PROMPT_IDS = Object.freeze([
  ...new Set([...Object.values(PROMPT_IDS), ...Object.keys(PROMPT_ALIASES)]),
]);

export function normalizePromptId(rawPromptId) {
  if (typeof rawPromptId !== 'string') return null;
  const trimmed = rawPromptId.trim();
  if (PROMPT_ALIASES[trimmed]) return PROMPT_ALIASES[trimmed];
  return VALID_PROMPT_IDS.includes(trimmed) ? trimmed : null;
}

export const FX_EVENTS = Object.freeze({
  WEALTH_DEPOSIT: 'WEALTH_DEPOSIT',
  COIN_LEECH: 'COIN_LEECH',
  DEBT_HIT: 'DEBT_HIT',
  BANKRUPT: 'BANKRUPT',
  SPOTLIGHT_ISOLATE: 'SPOTLIGHT_ISOLATE',
  LIGHTS_OUT: 'SPOTLIGHT_ISOLATE',
  FLOOR_DROP: 'FLOOR_DROP',
  TUG_OF_WAR: 'TUG_OF_WAR',
  PIG_LAUNCH: 'PIG_LAUNCH',
  CAROB_EAT: 'CAROB_EAT',
  CHECKPOINT_RESET: 'CHECKPOINT_RESET',
  SWITCH_OPEN: 'SWITCH_OPEN',
  TIMED_SWITCH_OPEN: 'TIMED_SWITCH_OPEN',
  TIMED_GATE_CLOSE: 'TIMED_GATE_CLOSE',
  SLIP_SLIDE: 'SLIP_SLIDE',
  STEALTH_ALERT: 'STEALTH_ALERT',
  BARREL_HIT: 'BARREL_HIT',
  TRAP_ALERT: 'TRAP_ALERT',
  CACTUS_BOUNCE: 'CACTUS_BOUNCE',
  THORN_PRICK: 'CACTUS_BOUNCE',
  WHIRLWIND_TELEPORT: 'WHIRLWIND_TELEPORT',
  MIRAGE_FADE: 'MIRAGE_FADE',
  SHADOW_HIT: 'SHADOW_HIT',
  GUILT_HIT: 'SHADOW_HIT',
  GUILT_ECHO_HIT: 'GUILT_ECHO_HIT',
  GUILT_OVERWHELM: 'GUILT_OVERWHELM',
  LANTERN_PURIFY: 'LANTERN_PURIFY',
  LANTERN_CLEANSE: 'LANTERN_PURIFY',
  GATE_LIGHT_BURST: 'GATE_LIGHT_BURST',
  GRACE_PATH_CLEAVE: 'GRACE_PATH_CLEAVE',
  FATHER_RESCUE: 'FATHER_RESCUE',
  DAWN_EMBRACE: 'DAWN_EMBRACE',
  TRIPLE_SHOCKWAVE: 'DAWN_EMBRACE',
  RESTORE_ROBE: 'RESTORE_ROBE',
  LEADERBOARD_UPDATE: 'LEADERBOARD_UPDATE',
});

export const VALID_FX_EVENTS = Object.freeze([
  ...new Set([
    ...Object.values(FX_EVENTS),
    'THORN_PRICK',
    'TRIPLE_SHOCKWAVE',
    'GUILT_HIT',
    'LANTERN_CLEANSE',
  ]),
]);

export const DIRS = Object.freeze(['UP', 'DOWN', 'LEFT', 'RIGHT']);
export const CLOCKWISE_DIRS = Object.freeze(['UP', 'RIGHT', 'DOWN', 'LEFT']);

export const DIR_META = Object.freeze({
  UP:    Object.freeze({ arrow: '▲', ko: '위',     shortKo: '상', dx: 0,  dy: -1 }),
  DOWN:  Object.freeze({ arrow: '▼', ko: '아래',   shortKo: '하', dx: 0,  dy: 1 }),
  LEFT:  Object.freeze({ arrow: '◀', ko: '왼쪽',   shortKo: '좌', dx: -1, dy: 0 }),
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

// 월드 (x, y) = 발밑 접지 중심점 기준 상대 히트박스 (MASTER_PLAN.md v3.1 §2.3 & ART_BIBLE.md v3.1 §3.1)
export const PLAYER_HITBOX = Object.freeze({
  offsetX: -6,
  offsetY: -8,
  width: 12,
  height: 10,
});

// 35종 월드 엔티티 히트박스 (sprites-manifest.json v3 바이트 단위 1:1 일치)
export const ENTITY_HITBOXES = Object.freeze({
  // 기존 25종
  temptress:        Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  false_friend:     Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  party_dancer:     Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  wine_table:       Object.freeze({ offsetX: -13, offsetY: -12, width: 26, height: 14 }),
  feast_cart:       Object.freeze({ offsetX: -13, offsetY: -12, width: 26, height: 14 }),
  luxury_chest:     Object.freeze({ offsetX: -9,  offsetY: -12, width: 18, height: 14 }),
  throne:           Object.freeze({ offsetX: -18, offsetY: -22, width: 36, height: 24 }),
  pig:              Object.freeze({ offsetX: -8,  offsetY: -10, width: 16, height: 10 }),
  creditor:         Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  pursuer_creditor: Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  carob_pod:        Object.freeze({ offsetX: -7,  offsetY: -10, width: 14, height: 12 }),
  cactus:           Object.freeze({ offsetX: -7,  offsetY: -10, width: 14, height: 12 }),
  dust_devil:       Object.freeze({ offsetX: -8,  offsetY: -10, width: 16, height: 12 }),
  mirage_house:     Object.freeze({ offsetX: -18, offsetY: -24, width: 36, height: 28 }),
  mirage_room:      Object.freeze({ offsetX: -18, offsetY: -24, width: 36, height: 28 }),
  mirage_food:      Object.freeze({ offsetX: -18, offsetY: -24, width: 36, height: 28 }),
  mirage_smile:     Object.freeze({ offsetX: -18, offsetY: -24, width: 36, height: 28 }),
  accuser_shadow:   Object.freeze({ offsetX: -7,  offsetY: -9,  width: 14, height: 11 }),
  father:           Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  elder_brother:    Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  banquet_table:    Object.freeze({ offsetX: -20, offsetY: -16, width: 40, height: 18 }),
  switch_plate:     Object.freeze({ offsetX: -8,  offsetY: -8,  width: 16, height: 12 }),
  gate_door:        Object.freeze({ offsetX: -16, offsetY: -14, width: 32, height: 16 }),
  crumble_tile:     Object.freeze({ offsetX: -7,  offsetY: -7,  width: 14, height: 14 }),
  trap_ambush:      Object.freeze({ offsetX: -8,  offsetY: -8,  width: 16, height: 16 }),

  // v3.1 신규 10종 (12대 기믹 완전체)
  timed_switch:     Object.freeze({ offsetX: -8,  offsetY: -8,  width: 16, height: 12 }),
  timed_gate:       Object.freeze({ offsetX: -16, offsetY: -14, width: 32, height: 16 }),
  slippery_puddle:  Object.freeze({ offsetX: -8,  offsetY: -8,  width: 16, height: 16 }),
  current_tile:     Object.freeze({ offsetX: -8,  offsetY: -8,  width: 16, height: 16 }),
  bouncer_guard:    Object.freeze({ offsetX: -6,  offsetY: -8,  width: 12, height: 10 }),
  hay_shelter:      Object.freeze({ offsetX: -14, offsetY: -12, width: 28, height: 16 }),
  rolling_barrel:   Object.freeze({ offsetX: -9,  offsetY: -9,  width: 18, height: 14 }),
  sand_whirlwind:   Object.freeze({ offsetX: -10, offsetY: -10, width: 20, height: 16 }),
  guilt_echo:       Object.freeze({ offsetX: -8,  offsetY: -9,  width: 16, height: 12 }),
  memory_lantern:   Object.freeze({ offsetX: -10, offsetY: -10, width: 20, height: 14 }),
});

export const PHYSICS = Object.freeze({
  BASE_SPEED: 84,
  DIAGONAL_FACTOR: Math.SQRT1_2,
  PLAYER_HITBOX,
  IFRAME_SEC: 0.65,
  RESPAWN_INVULN_SEC: 1.0,
  MAX_SUBSTEP_PX: 4,                    // 모든 강제 넉백/비행/회오리/컨베이어 이동 시 <= 4px 서브스텝 클램핑
  TUG_OF_WAR_JITTER_PX: 2.5,            // 반대 입력 동시 경합 시 ±2.5px 고주파 제자리 떨림 진폭
  GAMEPAD_DEADZONE: 0.35,               // 물리 컨트롤러 아날로그 스틱 데드존
});

const GIMMICKS_CONFIG = Object.freeze({
  CRUMBLE_SHAKE_SEC: 0.65,
  CRUMBLE_PIT_SEC: 3.5,
  AMBUSH_TELEGRAPH_SEC: 0.45,           // Stage 1, 2, 4 전용 (Stage 3 배치 금지!)
  AMBUSH_TRIGGER_RADIUS: 72,
  TIMED_GATE_OPEN_SEC: 7.5,             // 기믹 #6: 7.5s 카운트다운 성문 개방
  SLIP_GLIDE_SPEED: 96,                 // 기믹 #7: 미끄러운 바닥 관성 활주 속도 (px/s)
  SLIP_STEER_BLEND: 0.22,               // 기믹 #7: 활주 중 교차로 수직 조향 반영률
  CURRENT_PUSH_SPEED: 44,               // 기믹 #8: 배수로/모래류 컨베이어 밀림 속도 (px/s)
  VISION_CONE_RANGE_PX: 92,             // 기믹 #9: 경비병/횃불 추심원 시야각 사거리
  VISION_CONE_HALF_ANGLE_DEG: 28,       // 기믹 #9: 시야 부채꼴 반각 (±28° = 총 56°)
  VISION_ALERT_SPRINT_SPEED: 92,        // 기믹 #9: 발각 시 경보 질주 속도 (2.2s)
  VISION_ALERT_COOLDOWN_SEC: 3.5,
  BARREL_SPEED: 104,                    // 기믹 #10: 구르는 오크통/바위 속도 (px/s)
  BARREL_SPAWN_INTERVAL_SEC: 3.2,
  BARREL_KNOCKBACK_PX: 44,
  BARREL_STAGGER_SEC: 0.35,
});

export const MAP_REQUIREMENTS_V4 = Object.freeze({
  MIN_CORRIDOR_TILES: 4,                // 일반 복도 폭 4~5타일 (64~80px; 성문 아치 문턱만 2타일 32px)
  MAX_CORRIDOR_TILES: 5,
  MIN_SUBSTAGE_BFS_PX: 1100,            // 서브스테이지당 목표 1,150 ~ 1,650 px (하한 1,100 px)
  TARGET_SUBSTAGE_MAX_BFS_PX: 1750,
  MIN_TOTAL_BFS_PX: 9600,               // 8개 서브스테이지 합산 >= 9,600 px (8~11분 플레이타임)
  MIN_GLOBAL_DIR_SHARE: 0.15,           // 8개 맵 합산 UP/DOWN/LEFT/RIGHT 각 방향 비중 >= 15%
  STAGE2_MIN_CAROB_COUNT: 10,           // Stage 2 맵당 10~12개 carob_pod 배치
  STAGE2_MIN_MAIN_PATH_CAROBS: 8,       // 최소 8개는 본선 주 경로 위에 직접 배치!
});

export const STAGE_CONFIG = Object.freeze({
  INITIAL_WEALTH: 100_000_000,
  PROLOGUE_DEPOSIT_SHOWCASE_SEC: 2.8,

  GIMMICKS: GIMMICKS_CONFIG,
  TRAPS: GIMMICKS_CONFIG,               // v2/v3 하위 호환 별칭

  STAGE_1: Object.freeze({
    BASE_DEBT_HIT: 4_500_000,
    DEBT_GROWTH_BASE: 1.55,
    LEECH_AGGRO_RADIUS: 125,
    LEECH_CHASE_SPEED: 48,              // v4.0 교육용 완화 속도 (48 px/s)
    LEECH_COOLDOWN_SEC: 2.2,
    CLIMAX_TRIGGER_DIST: 76,
    CLIMAX_TARGET_DEBT: -9_999_999,
    CLIMAX_BEAT1_CHEER_SEC: 2.8,
    CLIMAX_BEAT2_SCATTER_SEC: 2.4,
    CLIMAX_BEAT3_SPOTLIGHT_SEC: 2.6,
    CLIMAX_BEAT4_DROP_SEC: 1.7,
  }),

  STAGE_2: Object.freeze({
    INITIAL_HUNGER: 100,
    MAX_HUNGER: 100,
    HUNGER_DRAIN_PER_SEC: 2.6,          // v4.0 완화: 2.6/s (열매 없이도 ~38초 생존)
    MIN_SPEED_FACTOR: 0.72,             // v4.0 완화: 배고파도 최소 72% (60.5 px/s) 보장
    MAX_SPEED_DELTA: 0.28,
    CAROB_RESTORE: 36,                  // v4.0 상향: +36 회복
    CAROB_RESPAWN_SEC: 6.0,             // 6.0초마다 빠른 재생성
    STARVATION_GRACE_SEC: 2.0,
    RESPAWN_INVULN_SEC: 1.5,
    PIG_LAUNCH_DIST_PX: 52,
    PIG_LAUNCH_DURATION_SEC: 0.50,
    PIG_LAUNCH_HUNGER_PENALTY: 6,
    PURSUER_SPAWN_DELAY_SEC: 4.0,
    PURSUER_SPEED: 40,                  // v4.0 완화: 40 px/s (최저 속도 플레이어보다 항상 느림)
    PURSUER_PIG_HIT_PAUSE_SEC: 1.2,
    PURSUER_LEASH_CAP_PX: 240,
    CHECKPOINT1_TARGET_RATIO: 0.32,
    CHECKPOINT2_TARGET_RATIO: 0.60,
    MIN_CP2_TO_MIRAGE_BFS_PX: 240,
    MIRAGE_FATHER_TRIGGER_DIST: 36,
    MIRAGE_CRUMBLE_LEAD_SEC: 1.8,
    MERCY_DRAIN_STEP: 0.4,              // 재시도(stageRetries) 1회당 허기 감소량 -0.4/s (하한 1.4/s)
    MERCY_PURSUER_SPEED_STEP: 5,        // 재시도 1회당 추심원 속도 -5 px/s (하한 26 px/s)
    MERCY_PURSUER_DELAY_STEP_SEC: 1.5,  // 재시도 1회당 추심원 재등장 유예 +1.5s
    MERCY_DISABLE_PURSUER_RETRIES: 3,   // 3회 이상 리셋 시 추심원 비활성화 (100% 완주 보장)
  }),

  STAGE_3: Object.freeze({
    SANDSTORM_PERIOD_SEC: 5.0,
    SANDSTORM_WARN_SEC: 1.2,
    SANDSTORM_PUSH_SPEED: 24,           // v4.0 완화: 24 px/s 부드러운 광야 바람
    CACTUS_KNOCKBACK_PX: 32,
    CACTUS_STAGGER_SEC: 0.24,
    WHIRLWIND_CONDENSE_SEC: 1.2,
    WHIRLWIND_ACTIVE_SEC: 4.5,
    WHIRLWIND_FADE_SEC: 0.8,
    WHIRLWIND_COOLDOWN_SEC: 1.5,
    WHIRLWIND_DRIFT_SPEED: 38,
    WHIRLWIND_TELEPORT_SEC: 0.9,        // 하위 호환 유지
    WHIRLWIND_PEAK_Z_PX: 56,
    WHIRLWIND_LAND_INVULN_SEC: 0.8,
    MIRAGE_DISSOLVE_RADIUS: 40,
    MIRAGE_SLOW_FACTOR: 0.70,
    MIRAGE_SLOW_SEC: 1.2,
    REPENTANCE_TRIGGER_DIST: 44,
  }),

  STAGE_4: Object.freeze({
    SHADOW_STALK_RADIUS: 135,
    SHADOW_STALK_SPEED: 44,
    SHADOW_KNOCKBACK_PX: 48,
    SHADOW_SLIDE_SEC: 0.42,
    SHADOW_INVULN_SEC: 0.85,
    INITIAL_GUILT: 0,
    MAX_GUILT: 100,
    GUILT_PER_HIT: 22,
    GUILT_MIN_SPEED_FACTOR: 0.75,
    GUILT_KNEEL_SEC: 1.3,
    GUILT_TAP_REDUCE_SEC: 0.22,         // 슬롯별 Rising-Edge 탭 1회당 0.22s 단축
    GUILT_POST_KNEEL_RESET: 45,
    GUILT_POST_KNEEL_IMMUNE_SEC: 1.4,   // 기상 직후 1.4s 죄책감·넉백 면역
    LANTERN_CLEANSE_AMOUNT: 60,
    LANTERN_REPEL_RADIUS_PX: 120,
    LANTERN_SAFE_AURA_PX: 44,
    CLIMAX_TRIGGER_DIST: 88,
    CLIMAX_HORDE_TOTAL: 96,             // 96개 정죄의 그림자 전면 암전
    GRACE_PATH_WIDTH_PX: 56,            // 폭 56px 수직 황금 은혜의 빛길
    HORDE_SWARM_BUILD_SEC: 3.2,
    DESPAIR_HOLD_SEC: 2.6,
    FATHER_SPRINT_SEC: 3.0,
    IMPACT_FREEZE_SEC: 0.4,
    DAWN_EMBRACE_SEC: 3.7,
    TRIPLE_SHOCKWAVE_SEC: 3.7,          // 하위 호환 별칭
    RESTORATION_LINE_SEC: 4.0,
    RESTORATION_OUTRO_SEC: 12.0,
  }),

  ENDING: Object.freeze({
    LOGO_PURE_HOLD_SEC: 2.8,
    FADE_IN_UNLOCK_SEC: 3.8,
  }),
});

export const STAGE_2_V4_BALANCE = STAGE_CONFIG.STAGE_2;
export const STAGE_3_V4_BALANCE = STAGE_CONFIG.STAGE_3;

// NARRATIVE_SCRIPT.md v4.0 §2.1 8개 서브스테이지 미션 브리핑 단일 진실 공급원 (전 항목 1줄 <= 18자)
export const STAGE_BRIEFINGS = Object.freeze({
  STAGE_1_1: Object.freeze({
    stageTitle: '1-1장: 먼 나라 연회 골목',
    objective: '노란 발판을 밟아 문을 여세요!',
    warning: '거짓 친구와 술상을 피하세요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_1_2: Object.freeze({
    stageTitle: '1-2장: 황금 왕좌의 전당',
    objective: '문을 열고 북쪽 왕좌로 가세요!',
    warning: '붉은 원에 닿으면 돈이 줄어요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_2_1: Object.freeze({
    stageTitle: '2-1장: 진흙탕 돼지우리',
    objective: '열매를 먹으며 우리를 탈출하세요!',
    warning: '돼지와 빚쟁이를 피해 달리세요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_2_2: Object.freeze({
    stageTitle: '2-2장: 배고픈 메마른 언덕',
    objective: '열매를 먹으며 언덕으로 가세요!',
    warning: '황금 발자국을 따라가면 쉬워요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_3_1: Object.freeze({
    stageTitle: '3-1장: 모래바람 협곡',
    objective: '바람을 이기며 협곡을 건너세요!',
    warning: '바위 뒤에 서면 바람을 막아줘요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_3_2: Object.freeze({
    stageTitle: '3-2장: 신기루 사막 언덕',
    objective: '신기루를 지나 언덕에 오르세요!',
    warning: '황금 발자국만 따라 걸으세요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_4_1: Object.freeze({
    stageTitle: '4-1장: 어두운 골짜기',
    objective: '길가의 등불을 켜며 나아가세요!',
    warning: '등불을 켜면 마음이 밝아져요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_4_2: Object.freeze({
    stageTitle: '4-2장: 아버지의 집 마당',
    objective: '문을 열고 아버지 집으로 가세요!',
    warning: '어둠이 막아도 끝까지 나아가세요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
});

export const STAGE_META = Object.freeze({
  PROLOGUE: Object.freeze({
    title: '프롤로그: 아버지의 집을 떠나',
    subtitle: '유산을 품고 집을 나서는 둘째 아들',
    mapId: null,
  }),
  STAGE_1_1: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_1_1.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_1_1.objective,
    mapId: 'stage1_1',
  }),
  STAGE_1_2: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_1_2.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_1_2.objective,
    mapId: 'stage1_2',
  }),
  STAGE_2_1: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_2_1.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_2_1.objective,
    mapId: 'stage2_1',
  }),
  STAGE_2_2: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_2_2.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_2_2.objective,
    mapId: 'stage2_2',
  }),
  STAGE_3_1: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_3_1.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_3_1.objective,
    mapId: 'stage3_1',
  }),
  STAGE_3_2: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_3_2.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_3_2.objective,
    mapId: 'stage3_2',
  }),
  STAGE_4_1: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_4_1.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_4_1.objective,
    mapId: 'stage4_1',
  }),
  STAGE_4_2: Object.freeze({
    title: STAGE_BRIEFINGS.STAGE_4_2.stageTitle,
    subtitle: STAGE_BRIEFINGS.STAGE_4_2.objective,
    mapId: 'stage4_2',
  }),
  EPILOGUE: Object.freeze({
    title: '에필로그: 문밖에 서 있는 또 한 사람',
    subtitle: '잔칫집 밖, 맏아들의 시선',
    mapId: null,
  }),
  COMPLETE: Object.freeze({
    title: 'Way Back Home — 돌아온 탕자: 함께 집으로',
    subtitle: '아버지는 지금도 당신을 기다리고 계십니다',
    mapId: null,
  }),
});

export const STAGE_ROTATION_INDEX = Object.freeze({
  STAGE_1_1: 0,
  STAGE_1_2: 1,
  STAGE_2_1: 2,
  STAGE_2_2: 3,
  STAGE_3_1: 4,
  STAGE_3_2: 5,
  STAGE_4_1: 6,
  STAGE_4_2: 7,
});

export const DEFAULT_ROLE_SEED = 0x57424833;

/**
 * 결정론적 32비트 PRNG (mulberry32)
 */
export function createMulberry32(seed = DEFAULT_ROLE_SEED) {
  let t = (Number(seed) >>> 0) || 0x6d2b79f5;
  return function nextRandom() {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mulberry32 = createMulberry32;

export function fisherYatesDirs(rng) {
  const arr = [...DIRS];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function sortCanonicalDirs(dirs) {
  return [...dirs].sort((a, b) => DIRS.indexOf(a) - DIRS.indexOf(b));
}

/**
 * 집합 동등성 기반 직전 스테이지 방향 배정 중복 판정 (MASTER_PLAN.md v3.1 §3.4)
 */
export function isSameRoleAssignment(prev, next, playerCount) {
  if (!prev || !next) return false;
  for (let s = 0; s < playerCount; s += 1) {
    const a = (prev[s] || []).slice().sort().join(',');
    const b = (next[s] || []).slice().sort().join(',');
    if (a !== b) return false;
  }
  return true;
}

export function isStrictPerSlotDerangement(prev, next, playerCount) {
  if (!prev || !next) return true;
  if (playerCount <= 1) return true;
  for (let s = 0; s < playerCount; s += 1) {
    const a = (prev[s] || []).slice().sort().join(',');
    const b = (next[s] || []).slice().sort().join(',');
    if (a === b) return false;
  }
  return true;
}

/**
 * 룸 단위 roleSeed 기반 4챕터(1장·2장·3장·4장) 결정론적 Fisher-Yates 방향 스케줄 산출 (MASTER_PLAN.md v4.0 §4.1)
 * - 같은 장 내 세부 스테이지(1-1==1-2, 2-1==2-2, 3-1==3-2, 4-1==4-2)는 동일한 방향키를 유지
 * - 큰 장(Chapter 0->1->2->3) 전환 시에는 모든 슬롯 s의 화살표가 실제로 바뀌는 완전 교란(derangement) 배정
 */
export function computeStageRoleSchedule(playerCount, roleSeed = DEFAULT_ROLE_SEED) {
  const count = Math.max(1, Math.min(PLAYER_LIMITS.MAX_PLAYERS, Number(playerCount) || 1));
  const rng = createMulberry32(roleSeed ?? DEFAULT_ROLE_SEED);
  const schedule = [];
  const chapterCount = Math.ceil(ARCADE_STAGES.length / 2); // 4 chapters

  for (let ch = 0; ch < chapterCount; ch += 1) {
    if (count === 1) {
      const soloRole = Object.freeze({ 0: Object.freeze([...DIRS]) });
      schedule.push(soloRole, soloRole);
      continue;
    }

    const prevChapter = schedule.length > 0 ? schedule[schedule.length - 1] : null;
    let chosen = null;
    let fallbackCandidate = null;

    for (let attempt = 0; attempt < 128; attempt += 1) {
      let candidate = {};
      if (count === 2) {
        const shuffled = fisherYatesDirs(rng);
        candidate = {
          0: Object.freeze(sortCanonicalDirs(shuffled.slice(0, 2))),
          1: Object.freeze(sortCanonicalDirs(shuffled.slice(2, 4))),
        };
      } else if (count === 3) {
        const dualSlot = Math.floor(rng() * 3);
        const shuffled = fisherYatesDirs(rng);
        const dualDirs = Object.freeze(sortCanonicalDirs(shuffled.slice(0, 2)));
        let singleIdx = 2;
        for (let s = 0; s < 3; s += 1) {
          if (s === dualSlot) {
            candidate[s] = dualDirs;
          } else {
            candidate[s] = Object.freeze([shuffled[singleIdx]]);
            singleIdx += 1;
          }
        }
      } else {
        const shuffled = fisherYatesDirs(rng);
        for (let s = 0; s < 4; s += 1) {
          candidate[s] = Object.freeze([shuffled[s]]);
        }
      }

      if (!prevChapter || isStrictPerSlotDerangement(prevChapter, candidate, count)) {
        chosen = Object.freeze(candidate);
        break;
      }
      if (!fallbackCandidate && !isSameRoleAssignment(prevChapter, candidate, count)) {
        fallbackCandidate = Object.freeze(candidate);
      }
    }

    schedule.push(chosen || fallbackCandidate, chosen || fallbackCandidate);
  }

  return Object.freeze(schedule.slice(0, ARCADE_STAGES.length));
}

export function didRoleChangeForStage(stageId = 'STAGE_1_1', playerCount = 1) {
  if ((Number(playerCount) || 1) <= 1) return false;
  const canonical = normalizeStageId(stageId);
  return canonical === 'STAGE_2_1' || canonical === 'STAGE_3_1' || canonical === 'STAGE_4_1';
}

/**
 * 한글 음절 + 아라비아 숫자(0..9) + 영문 완벽 지원 주격 조사 (MASTER_PLAN.md v3.1 §6.1)
 */
export function withSubjectParticle(rawName) {
  const name = String(rawName || '방장').trim() || '방장';
  const lastChar = name[name.length - 1];
  const code = lastChar.charCodeAt(0);

  // 1) 한글 완성형 음절 (가..힣)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const hasBatchim = (code - 0xac00) % 28 !== 0;
    if (!hasBatchim) return `${name}가`;
    const hangulLen = [...name].length;
    if (hangulLen === 2 && lastChar !== '님' && lastChar !== '장' && lastChar !== '팀') {
      return `${name}이가`;
    }
    return `${name}이`;
  }

  // 2) 아라비아 숫자 (0..9): 2(이), 4(사), 5(오), 9(구)는 받침 없음('가'), 0,1,3,6,7,8은 받침 있음('이')
  if (code >= 0x30 && code <= 0x39) {
    return '2459'.includes(lastChar) ? `${name}가` : `${name}이`;
  }

  // 3) 영문 폴백
  const lower = lastChar.toLowerCase();
  return 'aeiouyw'.includes(lower) ? `${name}가` : `${name}이`;
}

/**
 * 월드 (x, y) 발밑 앵커 기준 AABB 사각형 계산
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
 * Stage 4 죄책감(0..100) 비례 이동속도 배율 계산 (1.0x -> 0.68x)
 */
export function calculateStage4GuiltSpeedMultiplier(guilt) {
  const clamped = Math.max(0, Math.min(STAGE_CONFIG.STAGE_4.MAX_GUILT, Number(guilt) || 0));
  const minFactor = STAGE_CONFIG.STAGE_4.GUILT_MIN_SPEED_FACTOR;
  return 1.0 - (1.0 - minFactor) * (clamped / STAGE_CONFIG.STAGE_4.MAX_GUILT);
}

export function getStageRotationIndex(stageId = 'STAGE_1_1') {
  const canonical = normalizeStageId(stageId) || 'STAGE_1_1';
  return STAGE_ROTATION_INDEX[canonical] ?? 0;
}

/**
 * 인원수, 서브스테이지, 슬롯 인덱스, roleSeed에 따른 담당 방향 반환 (MASTER_PLAN.md v3.1 §3.4)
 * - slotIndex가 숫자로 주어지면 해당 슬롯의 방향 배열(string[]) 반환
 * - slotIndex가 생략(undefined/null)되면 { 0: [...], 1: [...] } 전체 슬롯 맵 반환
 */
export function getAssignedDirections(
  playerCount,
  stageId = 'STAGE_1_1',
  slotIndex = undefined,
  roleSeed = DEFAULT_ROLE_SEED
) {
  const count = Math.max(1, Math.min(PLAYER_LIMITS.MAX_PLAYERS, Number(playerCount) || 1));
  const rotIdx = getStageRotationIndex(stageId);
  const schedule = computeStageRoleSchedule(count, roleSeed ?? DEFAULT_ROLE_SEED);
  const stageMap = schedule[rotIdx] || schedule[0];

  if (slotIndex === undefined || slotIndex === null) {
    const bySlot = {};
    for (let s = 0; s < count; s += 1) {
      bySlot[s] = [...(stageMap[s] || [])];
    }
    return bySlot;
  }

  const slot = Number(slotIndex);
  if (!Number.isInteger(slot) || slot < 0 || slot >= count) {
    return [];
  }
  return [...(stageMap[slot] || [])];
}

export const getRoleDirections = getAssignedDirections;

export function getAssignedDirectionsBySlot(
  playerCount,
  stageId = 'STAGE_1_1',
  roleSeed = DEFAULT_ROLE_SEED
) {
  return getAssignedDirections(playerCount, stageId, undefined, roleSeed);
}

/**
 * 연결 단절 슬롯의 방향키를 활성 슬롯에 라운드로빈으로 임시 위임
 */
export function getEffectiveDirections(
  playerCount,
  stageId = 'STAGE_1_1',
  connectedSlots = [],
  roleSeed = DEFAULT_ROLE_SEED
) {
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

  const assignedMap = getAssignedDirections(count, stageId, undefined, roleSeed);
  const effectiveBySlot = {};
  for (let s = 0; s < count; s += 1) {
    effectiveBySlot[s] = activeSet.has(s) ? [...(assignedMap[s] || [])] : [];
  }

  let orphanIdx = 0;
  for (let d = 0; d < count; d += 1) {
    if (activeSet.has(d)) continue;
    const orphanDirs = assignedMap[d] || [];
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
