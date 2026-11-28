// shared/constants.mjs
// Authoritative v2.1 shared constants, 8-substage topology, 25 entity hitboxes,
// stage balance parameters, Korean particle helper, and 8-step role rotation matrices.

export const GAME_WIDTH = 320;          // 논리 뷰포트 너비 (20 타일)
export const GAME_HEIGHT = 288;         // 논리 뷰포트 높이 (18 타일)
export const TILE_SIZE = 16;            // 기본 타일 크기 (16x16 px)

export const MAP_TILE_WIDTH = 48;       // v2 광역 2D 맵 가로 타일 수
export const MAP_TILE_HEIGHT = 48;      // v2 광역 2D 맵 세로 타일 수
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
  'STAGE_BRIEFING',             // 전 서브스테이지 시작 전 미션 브리핑 카드 & 전원 출발 확인 대기 (위험/타이머 정지)
  'PROLOGUE_DEPOSIT_SHOWCASE',  // 프롤로그 Cut 3 유산 수령 직후 2.8초 45+ 코인 폭발 쇼케이스 (버튼 비활성)
  'PLAYING',                    // 일반 실시간 2D 협동 플레이
  'BANKRUPTCY_CLIMAX',          // Stage 1-2 황금 왕좌 앞 9.5초 4박자 군중 환호->냉소->스포트라이트->바닥 추락
  'FALLING_TO_STAGE2',          // Stage 1-2 바닥 붕괴 추락 호환 별칭 페이즈
  'STAGE2_MIRAGE_CLIMAX',       // Stage 2-2 아버지 환영+집 모래 붕괴 및 동시 회개 다짐 프롬프트
  'REPENTANCE_PROMPT',          // Stage 3-2 회개의 마루 도달 (풍압 정지 & 동시 회개 대기)
  'ENCIRCLEMENT_STUN',          // Stage 4-2 ~40개 정죄의 그림자 3웨이브 포위 (3.2s 집결 + 2.6s 절망 홀드)
  'FATHER_RESCUE',              // Stage 4-2 대문 빛 폭발 + 맨발 아버지 3.0s 질주 + 0.4s 프리즈 + 3.7s 3중 파동
  'RESTORATION_CUTSCENE',       // Stage 4-2 12.0초 (대사당 4.0초 × 3단) 여유 있는 회복 및 잔칫집 입장 컷신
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
  PIG_LAUNCH: 'PIG_LAUNCH',
  CAROB_EAT: 'CAROB_EAT',
  CHECKPOINT_RESET: 'CHECKPOINT_RESET',
  SWITCH_OPEN: 'SWITCH_OPEN',
  TRAP_ALERT: 'TRAP_ALERT',
  THORN_PRICK: 'THORN_PRICK',
  MIRAGE_FADE: 'MIRAGE_FADE',
  SHADOW_HIT: 'SHADOW_HIT',
  GATE_LIGHT_BURST: 'GATE_LIGHT_BURST',
  FATHER_RESCUE: 'FATHER_RESCUE',
  TRIPLE_SHOCKWAVE: 'TRIPLE_SHOCKWAVE',
  RESTORE_ROBE: 'RESTORE_ROBE',
});

export const VALID_FX_EVENTS = Object.freeze([...new Set(Object.values(FX_EVENTS))]);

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

// 월드 (x, y) = 발밑 접지 중심점 기준 상대 히트박스 (MASTER_PLAN.md v2.1 §2.3 & ART_BIBLE.md v2.1 §3.1)
export const PLAYER_HITBOX = Object.freeze({
  offsetX: -6,
  offsetY: -8,
  width: 12,
  height: 10,
});

export const ENTITY_HITBOXES = Object.freeze({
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
});

export const PHYSICS = Object.freeze({
  BASE_SPEED: 84,
  DIAGONAL_FACTOR: Math.SQRT1_2,
  PLAYER_HITBOX,
  IFRAME_SEC: 0.65,
  RESPAWN_INVULN_SEC: 1.0,
  MAX_SUBSTEP_PX: 4,                    // 모든 강제 넉백/비행 시 벽·닫힌 성문 관통 방지용 최대 서브스텝 (<= 4px)
});

export const STAGE_CONFIG = Object.freeze({
  INITIAL_WEALTH: 100_000_000,
  PROLOGUE_DEPOSIT_SHOWCASE_SEC: 2.8,

  TRAPS: Object.freeze({
    CRUMBLE_SHAKE_SEC: 0.65,            // 밟은 후 0.65s 진동 뒤 함몰
    CRUMBLE_PIT_SEC: 3.5,               // 3.5s 낭떠러지 구멍 유지 후 복구
    AMBUSH_TELEGRAPH_SEC: 0.45,         // 매복 함정 발동 0.45s 전 '!' 머리 위 경고
    AMBUSH_TRIGGER_RADIUS: 72,
  }),

  STAGE_1: Object.freeze({
    BASE_DEBT_HIT: 4_500_000,
    DEBT_GROWTH_BASE: 1.55,
    LEECH_AGGRO_RADIUS: 125,
    LEECH_CHASE_SPEED: 62,
    LEECH_COOLDOWN_SEC: 1.8,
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
    HUNGER_DRAIN_PER_SEC: 5.5,
    MIN_SPEED_FACTOR: 0.38,
    MAX_SPEED_DELTA: 0.62,
    CAROB_RESTORE: 28,
    CAROB_RESPAWN_SEC: 8.0,
    STARVATION_GRACE_SEC: 1.5,
    RESPAWN_INVULN_SEC: 1.0,
    PIG_LAUNCH_DIST_PX: 64,             // 돼지 충돌 시 64px 포물선 비행 (리셋 없음!)
    PIG_LAUNCH_DURATION_SEC: 0.55,
    PIG_LAUNCH_HUNGER_PENALTY: 12,
    PURSUER_SPAWN_DELAY_SEC: 2.5,       // 출발 및 체크포인트 리스폰 시 브레드크럼 초기화 후 2.5s 재유예
    PURSUER_SPEED: 62,
    MIRAGE_FATHER_TRIGGER_DIST: 36,
    MIRAGE_CRUMBLE_LEAD_SEC: 1.8,
  }),

  STAGE_3: Object.freeze({
    SANDSTORM_PERIOD_SEC: 5.0,
    SANDSTORM_WARN_SEC: 1.2,
    SANDSTORM_PUSH_SPEED: 62,
    CACTUS_KNOCKBACK_PX: 36,
    CACTUS_STAGGER_SEC: 0.40,
    MIRAGE_DISSOLVE_RADIUS: 40,
    MIRAGE_SLOW_FACTOR: 0.70,
    MIRAGE_SLOW_SEC: 1.2,
    REPENTANCE_TRIGGER_DIST: 44,
  }),

  STAGE_4: Object.freeze({
    SHADOW_STALK_RADIUS: 155,
    SHADOW_STALK_SPEED: 56,
    SHADOW_KNOCKBACK_PX: 64,
    SHADOW_SLIDE_SEC: 0.42,
    SHADOW_INVULN_SEC: 0.85,
    CLIMAX_TRIGGER_DIST: 88,
    WAVE1_RING_COUNT: 10,
    HORDE_EXTRA_COUNT: 30,              // 총 40개 정죄의 그림자 군집
    HORDE_SWARM_BUILD_SEC: 3.2,
    DESPAIR_HOLD_SEC: 2.6,
    FATHER_SPRINT_SEC: 3.0,
    IMPACT_FREEZE_SEC: 0.4,
    TRIPLE_SHOCKWAVE_SEC: 3.7,
    RESTORATION_LINE_SEC: 4.0,          // 회복 대사 1줄당 4.0초 × 3줄 = 12.0초
    RESTORATION_OUTRO_SEC: 12.0,
  }),

  ENDING: Object.freeze({
    LOGO_PURE_HOLD_SEC: 2.8,            // 2.8s 순수 로고 홀드 (버튼 클릭 비활성 보호)
    FADE_IN_UNLOCK_SEC: 3.8,            // 문구 페이드인 후 3.8s 시점에 [ 타이틀로 돌아가기 ] 활성화
  }),
});

// NARRATIVE_SCRIPT.md v2.1 §2 8개 서브스테이지 미션 브리핑 단일 진실 공급원
export const STAGE_BRIEFINGS = Object.freeze({
  STAGE_1_1: Object.freeze({
    stageTitle: '제1-1장: 먼 나라의 연회 골목',
    objective: '골목 아래 스위치를 밟아 문을 열고\n대신전 입구로 나아가세요!',
    warning: '거짓 친구가 가까이 오면 달려들어\n술값으로 금화를 뜯어갑니다!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_1_2: Object.freeze({
    stageTitle: '제1-2장: 황금 왕좌의 대신전',
    objective: '성문 퍼즐과 유혹 회랑을 지나\n북쪽 황금 왕좌로 나아가세요!',
    warning: '붉은 원 위의 연회상·수레·상자는\n모두 무서운 빚 함정입니다!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_2_1: Object.freeze({
    stageTitle: '제2-1장: 진흙탕 돼지우리',
    objective: '쥐엄나무 열매로 기력을 챙기며\n스위치를 밟아 우리를 탈출하세요!',
    warning: '2.5초 뒤 추심원이 끝까지 쫓아옵니다!\n잡히면 체크포인트로 끌려갑니다!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_2_2: Object.freeze({
    stageTitle: '제2-2장: 굶주림의 메마른 언덕',
    objective: '건초 매복 돼지와 붕괴 발판을 넘어\n저 모래 언덕 끝으로 가세요!',
    warning: '돼지에 치이면 멀리 튕겨 나가며\n허기가 크게 줄어듭니다!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_3_1: Object.freeze({
    stageTitle: '제3-1장: 모래폭풍 협곡',
    objective: '5초마다 바뀌는 강풍을 바위 뒤에\n몸을 숨기며 협곡을 돌파하세요!',
    warning: '강풍에 밀려 가시 선인장이나\n무너지는 절벽에 닿지 마세요!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_3_2: Object.freeze({
    stageTitle: '제3-2장: 신기루 사막과 회개의 마루',
    objective: '달콤한 향수 신기루를 지나쳐\n회개의 마루 제단으로 오르세요!',
    warning: '따뜻한 방·식탁·미소 환영에 닿으면\n모래 늪에 발이 느려집니다!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_4_1: Object.freeze({
    stageTitle: '제4-1장: 정죄의 어두운 골짜기',
    objective: '끈질기게 따라오는 정죄의 그림자를\n헤치고 골짜기 성문을 여세요!',
    warning: '그림자에 닿으면 크게 밀려나지만\n절대 처음으로 되돌아가진 않습니다!',
    promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
  }),
  STAGE_4_2: Object.freeze({
    stageTitle: '제4-2장: 집 앞의 포위망과 아버지의 품',
    objective: '마지막 성문을 열고 저 멀리\n등불 켜진 아버지 집으로 가세요!',
    warning: '수많은 정죄의 그림자가 에워싸도\n끝까지 대문을 바라보세요!',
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

// 3인 협동 8단계 서브스테이지별 순환 방향 매트릭스 (MASTER_PLAN.md v2.1 §3.3)
const ROLE_MATRIX_3P = Object.freeze([
  Object.freeze([['UP', 'DOWN'], ['LEFT'], ['RIGHT']]),     // 0: STAGE_1_1
  Object.freeze([['RIGHT'], ['LEFT', 'UP'], ['DOWN']]),     // 1: STAGE_1_2
  Object.freeze([['DOWN'], ['LEFT'], ['UP', 'RIGHT']]),     // 2: STAGE_2_1
  Object.freeze([['UP', 'LEFT'], ['RIGHT'], ['DOWN']]),     // 3: STAGE_2_2
  Object.freeze([['LEFT'], ['DOWN', 'RIGHT'], ['UP']]),     // 4: STAGE_3_1
  Object.freeze([['UP'], ['DOWN'], ['LEFT', 'RIGHT']]),     // 5: STAGE_3_2
  Object.freeze([['DOWN', 'RIGHT'], ['UP'], ['LEFT']]),     // 6: STAGE_4_1
  Object.freeze([['LEFT'], ['UP', 'DOWN'], ['RIGHT']]),     // 7: STAGE_4_2
]);

/**
 * 정교한 한글 주격 조사 순수 함수 (MASTER_PLAN.md v2.1 §5.2)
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
    if (hangulLen === 2 && lastChar !== '님' && lastChar !== '장') {
      return `${name}이가`;
    }
    return `${name}이`;
  }

  // 2) 영문/숫자 폴백
  const lower = lastChar.toLowerCase();
  const isVowelOrSoft = 'aeiouyw2459'.includes(lower);
  return `${name}${isVowelOrSoft ? '가' : '이'}`;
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

export function getStageRotationIndex(stageId = 'STAGE_1_1') {
  const canonical = normalizeStageId(stageId) || 'STAGE_1_1';
  return STAGE_ROTATION_INDEX[canonical] ?? 0;
}

/**
 * 인원수, 서브스테이지, 슬롯 인덱스에 따른 기본 담당 방향 반환 (MASTER_PLAN.md v2.1 §3.3)
 * - slotIndex가 숫자로 주어지면 해당 슬롯의 방향 배열(string[]) 반환
 * - slotIndex가 생략(undefined/null)되면 { 0: [...], 1: [...] } 전체 슬롯 맵 반환
 */
export function getAssignedDirections(playerCount, stageId = 'STAGE_1_1', slotIndex = undefined) {
  const count = Math.max(1, Math.min(PLAYER_LIMITS.MAX_PLAYERS, Number(playerCount) || 1));
  const rotIdx = getStageRotationIndex(stageId);

  if (slotIndex === undefined || slotIndex === null) {
    const bySlot = {};
    for (let s = 0; s < count; s += 1) {
      bySlot[s] = getAssignedDirections(count, stageId, s);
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
    const isOddRotation = rotIdx % 2 === 1;
    if (!isOddRotation) {
      return slot === 0 ? ['UP', 'DOWN'] : ['LEFT', 'RIGHT'];
    }
    return slot === 0 ? ['LEFT', 'RIGHT'] : ['UP', 'DOWN'];
  }

  if (count === 3) {
    const row = ROLE_MATRIX_3P[rotIdx % ROLE_MATRIX_3P.length];
    return [...(row[slot] || [])];
  }

  // count === 4: 1인 1방향 시계방향 순환 (0..7)
  return [CLOCKWISE_DIRS[(slot + rotIdx) % 4]];
}

export const getRoleDirections = getAssignedDirections;

export function getAssignedDirectionsBySlot(playerCount, stageId = 'STAGE_1_1') {
  return getAssignedDirections(playerCount, stageId);
}

/**
 * 연결 단절 슬롯의 방향키를 활성 슬롯에 라운드로빈으로 임시 위임
 */
export function getEffectiveDirections(playerCount, stageId = 'STAGE_1_1', connectedSlots = []) {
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
