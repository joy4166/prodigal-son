# Way Back Home (돌아온 탕자: 함께 집으로) — MASTER PLAN v3.1

> **문서 버전**: Phase V3-0 Revised v3.1 (Incorporating `@art-director` #103 & `@qa-verifier` #104 Round 1 Critiques)  
> **장르**: 2~4인 실시간 협동 2D 스크롤 탑다운 NDS 픽셀 웹 아케이드 (+ 1인 솔로 프리뷰 & 수련회 대형 스크린 실시간 랭킹 대시보드)  
> **목표 플레이타임**: **10~15분** (8개 굴곡진 `48x48` 2D 서브스테이지, 실제 타일 그리드 BFS 최단 경로 `≥ 17,500 px`, 전 방향 균등 협동)  
> **대상 환경**: 150~200명 규모 청년·청소년 수련회 (동시 60개 룸 / 200 웹소켓 세션, 스마트폰 세로 · 아이패드/태블릿 세로·가로 · 물리 게임패드 · 프로젝터 대시보드 지원)  
> **성경 본문**: 누가복음 15장 11~32절 (두 아들의 비유 — 돌아온 둘째 아들과 문밖에 선 맏아들)

---

## 1. 아키텍처 개요 및 v3.1 6대 핵심 개편 사항

실제 베타 플레이테스트 피드백과 아트/QA 검증 피드백을 모두 반영한 **v3.1 메이저 오버홀**은 다음 6대 축을 단일 진실 공급원(SSOT)으로 확정합니다:
1. **조작계 · 아이패드/태블릿 반응형 3단 레이아웃(적응형 양손 엄지 분할 패드) · 실시간 입력 가시화(`slotInputs`) · 줄다리기 지터(`tugOfWar`) · 룸 단위 결정론적 Fisher-Yates 방향 스케줄(`roleSeed`)** (+ `navigator.getGamepads()` 물리 컨트롤러 지원).
2. **기믹 5종 → 12종 전면 확장 및 물리 무결성 보장**: 기존 5종(`patrol`, `trap_ambush`[Stage 1·2·4 전용], `chase_ai`, `switch_plate -> gate_door`, `crumble_tile`) + 신규 7종(`timed_switch + timed_gate`, `slippery_zone`[벽 정지 상태머신], `current_stream`, `vision_cone + hay_shelter`[궁전 장막/건초더미 테마 분리], `rolling_barrel`, `sand_whirlwind`[체공 중 지상 면역 & 개방 구역 검증 낙하], Stage 4 `guilt_burden + guilt_echo + memory_lantern`[Rising-Edge 연타 회복 & 1.0s 기상 면역]).
3. **Stage 2 레벨 디자인 근본 수정**: 모든 `carob_pod`의 **막다른 골목 0개(100% 양방향 루프/섬 배치 및 3타일 추심원 봉쇄 시 탈출 경로 BFS 증명)** + `pursuer_creditor` 속도/리쉬 공정화(`55 px/s`) + `STAGE_2_2` 체크포인트 간격(`~32%`, `~60%`, 아버지 환영과 `≥ 280px` 이격) 교정.
4. **Stage 3 풍압 완화(`35 px/s`) & 가시벽 핀볼 리메이크**: `62 px/s` 강풍을 `35 px/s` 산들 밀림풍으로 완화하고, 통로 외벽·모서리에 촘촘한 `cactus` 핀볼 범퍼 클러스터(`CACTUS_BOUNCE`)를 배치하며, 기습 `trap_ambush`를 전면 폐지하고 **`1.2s` 지면 응집 예고 후 공중 부양 낙하하는 `sand_whirlwind` (`whirlwindDropZones`)** 로 교체.
5. **Stage 4 죄책감 극대화(`stats.guilt: 0..100`) & 3단 구원 클라이맥스 리메이크**: 터널 시야 비네팅·어깨 처짐·심장박동·2종 `guilt_echo`(유산 요구/방탕 탕진)·`memory_lantern` 정화(`-50` 죄책감) 도입, 그리고 단순 원형 충격파 대신 **① `92~100개` 그림자 전면 암전(`ENCIRCLEMENT_STUN`) → ② 대문에서 탕자까지 수직으로 쪼개지는 황금 은혜의 빛길(`GRACE_PATH_CLEAVE`) + 맨발 아버지 질주 → ③ 화면 하단에서 상단으로 차오르는 새벽 노을 포옹 파동(`DAWN_EMBRACE`) + `12.0s` 회복 컷신** 완성.
6. **팀 이름(`teamName`, 숫자 받침 조사 완벽 지원) & 2대 명예의 전당 실시간 랭킹 대시보드**: 로비 방 생성 시 `teamName` 입력, 순수 `PLAYING` 시간만 합산하는 **최단 시간 클리어 TOP 10 (`fastest`)** 과 **최소 장애물 충돌 TOP 10 (`leastHits`)** 직렬화 원자 저장(`server/leaderboard.mjs` + `data/leaderboard.json`), 전용 구독 소켓(`subscribe_dashboard`) 기반 프로젝터용 **`/?dashboard=1`** 실시간 대시보드 제공.

```text
c:\Antigravity\Development\return-of-the-prodigal\
├── docs/
│   ├── MASTER_PLAN.md          # [architect-planner] v3.1 시스템·12기믹·태블릿UX·프로토콜·랭킹 명세
│   ├── ART_BIBLE.md            # [architect-planner] v3.1 38종 스프라이트·14종 UI·기믹 캔버스 셰이딩 명세
│   ├── NARRATIVE_SCRIPT.md     # [architect-planner] v3.1 대본·브리핑·12기믹 대사·숫자 조사·엔딩 스크립트
│   └── QA_REPORT.md            # [qa-verifier] 그리드 BFS·카롭 루프 증명·태블릿 뷰포트·200인 부하 리포트
├── shared/
│   ├── constants.mjs           # [game-dev] 35종 엔티티 히트박스, computeStageRoleSchedule, DIR_BIT, 상수
│   └── protocol.mjs            # [game-dev] v3.1 teamName·slotInputs·subscribe_dashboard·leaderboard 계약
├── server/
│   ├── index.mjs               # [game-dev] 정적 캐시 HTTP + GET /healthz + GET /api/leaderboard + WS 서버
│   ├── leaderboard.mjs         # [game-dev] 직렬화 비동기 쓰기 큐(data/leaderboard.json) 2대 TOP 10 엔진
│   ├── room-manager.mjs        # [game-dev] 최대 80룸, teamName, roleSeed 스케줄, 재접속 하이드레이션, GC
│   └── game-sim.mjs            # [game-dev] 30Hz 2D 물리·12기믹·줄다리기·죄책감·96그림자 빛길 클라이맥스
├── public/
│   ├── index.html              # [game-dev] 3단 반응형 셸, 팀 이름 입력, 랭킹 모달, /?dashboard=1 뷰
│   ├── css/style.css           # [game-dev] 폰 세로·태블릿 세로(적응형 분할 패드)·태블릿 가로(2열)·대시보드 CSS
│   ├── js/                     # [game-dev] 게임패드 폴링·실시간 팀원 입력 배지·터널비전·빛길/노을 렌더러
│   └── assets/                 # [art-maker] sprites/(38종), tiles/(8종), ui/(14종), maps/, comics/, preview/
├── scripts/
│   ├── generate-sprites.mjs    # [art-maker] 38종 스프라이트(father 3x5 등) + 로고 + 14종 픽셀 UI 생성기
│   ├── generate-maps.mjs       # [art-maker] 48x48 8개 맵 + BFS 4방향 + 카롭 2-Way 루프 증명 생성기
│   ├── capture-screenshots.mjs # [qa-verifier] 폰·태블릿·대시보드·클라이맥스 자동 캡처
│   └── load-test-200p.mjs      # [qa-verifier] 60룸 / 200플레이어 20Hz 실시간 부하 테스트
└── tests/                      # [qa-verifier] 단위·Fisher-Yates·12기믹·카롭 루프·태블릿·랭킹 E2E 테스트
```

*(주의: `.gitignore`에 런타임 랭킹 데이터 `data/leaderboard.json` 및 임시 스왑 파일 `data/*.tmp`를 반드시 등록하여 저장소 오염을 방지하며, 테스트에서는 `new LeaderboardStore({ filePath })` 또는 `LEADERBOARD_PATH`로 격리된 임시 경로를 사용합니다.)*

---

## 2. 공유 상수, 입력 비트마스크 & 35종 엔티티 히트박스 (`shared/constants.mjs`)

### 2.1 스테이지, 방향 비트마스크 (`DIR_BIT`), 프롬프트 & 이펙트 (`FX_EVENTS`)

```javascript
export const GAME_WIDTH = 320;          // 논리 뷰포트 너비 (20 타일)
export const GAME_HEIGHT = 288;         // 논리 뷰포트 높이 (18 타일)
export const TILE_SIZE = 16;            // 기본 타일 크기 (16x16 px)

export const MAP_TILE_WIDTH = 48;       // 광역 2D 맵 가로 타일 수
export const MAP_TILE_HEIGHT = 48;      // 광역 2D 맵 세로 타일 수
export const MAP_PIXEL_WIDTH = 768;     // 48 * 16 px
export const MAP_PIXEL_HEIGHT = 768;    // 48 * 16 px

export const TICK_RATE = 30;            // 서버 물리 시뮬레이션 (30Hz, 33.333ms)
export const SNAPSHOT_RATE = 20;        // 클라이언트 스냅샷 브로드캐스트 (20Hz, 50ms)

export const ROOM_STATES = Object.freeze(['LOBBY', 'PLAYING', 'COMPLETE']);

export const STAGES = Object.freeze([
  'PROLOGUE',
  'STAGE_1_1', 'STAGE_1_2',
  'STAGE_2_1', 'STAGE_2_2',
  'STAGE_3_1', 'STAGE_3_2',
  'STAGE_4_1', 'STAGE_4_2',
  'EPILOGUE',
  'COMPLETE',
]);

export const ARCADE_STAGES = Object.freeze([
  'STAGE_1_1', 'STAGE_1_2',
  'STAGE_2_1', 'STAGE_2_2',
  'STAGE_3_1', 'STAGE_3_2',
  'STAGE_4_1', 'STAGE_4_2',
]);

export const STAGE_ALIASES = Object.freeze({
  STAGE_1: 'STAGE_1_1',
  STAGE_2: 'STAGE_2_1',
  STAGE_3: 'STAGE_3_1',
  STAGE_4: 'STAGE_4_1',
});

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
```

### 2.2 시뮬레이션 서브페이즈 (`SIM_PHASES`) 및 `FX_EVENTS` 확장

```javascript
export const SIM_PHASES = Object.freeze([
  'STAGE_BRIEFING',             // 서브스테이지 시작 전 미션 브리핑 (activePlayTimeMs 집계 제외!)
  'PROLOGUE_DEPOSIT_SHOWCASE',  // 프롤로그 Cut 3 유산 수령 직후 2.8s 코인 분수 쇼케이스
  'PLAYING',                    // 유일하게 activePlayTimeMs가 누적되는 실시간 2D 협동 플레이 페이즈!
  'BANKRUPTCY_CLIMAX',          // Stage 1-2 황금 왕좌 앞 9.5s 4박자 환호->냉소->스포트라이트->추락
  'FALLING_TO_STAGE2',          // Stage 1-2 추락 하위 호환 별칭
  'STAGE2_MIRAGE_CLIMAX',       // Stage 2-2 아버지+집 환영 모래 붕괴 및 동시 회개 다짐 대기
  'REPENTANCE_PROMPT',          // Stage 3-2 회개의 마루 도달 (풍압 정지 & 동시 회개 대기)
  'ENCIRCLEMENT_STUN',          // Stage 4-2 92~100개 정죄의 그림자 전면 암전 포위 (3.2s 집결 + 2.6s 홀드)
  'FATHER_RESCUE',              // Stage 4-2 수직 황금 은혜의 빛길(3.0s 질주) + 0.4s 포옹 프리즈 + 3.7s 새벽 노을 파동
  'RESTORATION_CUTSCENE',       // Stage 4-2 12.0s (대사당 4.0s × 3줄) 회복 예복·가락지·잔칫집 입장 컷신
]);

export const FX_EVENTS = Object.freeze({
  WEALTH_DEPOSIT: 'WEALTH_DEPOSIT',
  COIN_LEECH: 'COIN_LEECH',
  DEBT_HIT: 'DEBT_HIT',
  BANKRUPT: 'BANKRUPT',
  SPOTLIGHT_ISOLATE: 'SPOTLIGHT_ISOLATE',
  LIGHTS_OUT: 'SPOTLIGHT_ISOLATE',
  FLOOR_DROP: 'FLOOR_DROP',
  TUG_OF_WAR: 'TUG_OF_WAR',                 // 반대 방향 동시 입력 줄다리기 진동·땀방울·스파크
  PIG_LAUNCH: 'PIG_LAUNCH',
  CAROB_EAT: 'CAROB_EAT',
  CHECKPOINT_RESET: 'CHECKPOINT_RESET',
  SWITCH_OPEN: 'SWITCH_OPEN',
  TIMED_SWITCH_OPEN: 'TIMED_SWITCH_OPEN',   // 7.5s 시한 스위치 개방
  TIMED_GATE_CLOSE: 'TIMED_GATE_CLOSE',     // 7.5s 시한 성문 닫힘
  SLIP_SLIDE: 'SLIP_SLIDE',                 // 포도주 카펫 / 진흙탕 미끄러짐 진입
  STEALTH_ALERT: 'STEALTH_ALERT',           // 시야각(vision_cone) 발각 호루라기 경보
  BARREL_HIT: 'BARREL_HIT',                 // 구르는 오크통 / 낙석 충돌
  TRAP_ALERT: 'TRAP_ALERT',
  CACTUS_BOUNCE: 'CACTUS_BOUNCE',           // Stage 3 가시벽 핀볼 튕김
  THORN_PRICK: 'CACTUS_BOUNCE',             // 하위 호환 별칭
  WHIRLWIND_TELEPORT: 'WHIRLWIND_TELEPORT', // Stage 3 모래 회오리 0.9s 공중 부양 텔레포트
  MIRAGE_FADE: 'MIRAGE_FADE',
  SHADOW_HIT: 'SHADOW_HIT',
  GUILT_ECHO_HIT: 'GUILT_ECHO_HIT',         // 과거 죄의 메아리 환영 접촉 (+24 죄책감)
  GUILT_OVERWHELM: 'GUILT_OVERWHELM',       // 죄책감 100% 도달 1.5s 무릎 꿇음
  LANTERN_PURIFY: 'LANTERN_PURIFY',         // 기억의 등불 점등 (-50 죄책감 정화 & 그림자 퇴치)
  GATE_LIGHT_BURST: 'GATE_LIGHT_BURST',
  GRACE_PATH_CLEAVE: 'GRACE_PATH_CLEAVE',   // Stage 4-2 대문->탕자 수직 황금 은혜의 빛길 개벽
  FATHER_RESCUE: 'FATHER_RESCUE',
  DAWN_EMBRACE: 'DAWN_EMBRACE',             // Stage 4-2 하단->상단 새벽 노을 포옹 정화 파동
  TRIPLE_SHOCKWAVE: 'DAWN_EMBRACE',         // 하위 호환 별칭
  RESTORE_ROBE: 'RESTORE_ROBE',
});
```

### 2.3 월드 히트박스 명세 (`PLAYER_HITBOX` & `ENTITY_HITBOXES` 35종, `ART_BIBLE.md` §3.1 바이트 일치)
월드 `(x, y)` 발밑 접지 앵커 기준 `AABB = [x + offsetX, x + offsetX + width] × [y + offsetY, y + offsetY + height]`:

```javascript
export const PLAYER_HITBOX = Object.freeze({ offsetX: -6, offsetY: -8, width: 12, height: 10 });

export const ENTITY_HITBOXES = Object.freeze({
  // 기존 25종 (v2.1 완전 호환)
  temptress:        { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  false_friend:     { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  party_dancer:     { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  wine_table:       { offsetX: -13, offsetY: -12, width: 26, height: 14 },
  feast_cart:       { offsetX: -13, offsetY: -12, width: 26, height: 14 },
  luxury_chest:     { offsetX: -9,  offsetY: -12, width: 18, height: 14 },
  throne:           { offsetX: -18, offsetY: -22, width: 36, height: 24 },
  pig:              { offsetX: -8,  offsetY: -10, width: 16, height: 10 },
  creditor:         { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  pursuer_creditor: { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  carob_pod:        { offsetX: -7,  offsetY: -10, width: 14, height: 12 },
  cactus:           { offsetX: -7,  offsetY: -10, width: 14, height: 12 },
  dust_devil:       { offsetX: -8,  offsetY: -10, width: 16, height: 12 },
  mirage_house:     { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  mirage_room:      { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  mirage_food:      { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  mirage_smile:     { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  accuser_shadow:   { offsetX: -7,  offsetY: -9,  width: 14, height: 11 },
  father:           { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  elder_brother:    { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  banquet_table:    { offsetX: -20, offsetY: -16, width: 40, height: 18 },
  switch_plate:     { offsetX: -8,  offsetY: -8,  width: 16, height: 12 },
  gate_door:        { offsetX: -16, offsetY: -14, width: 32, height: 16 },
  crumble_tile:     { offsetX: -7,  offsetY: -7,  width: 14, height: 14 },
  trap_ambush:      { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },

  // v3.1 신규 10종 (12대 기믹 완전체)
  timed_switch:     { offsetX: -8,  offsetY: -8,  width: 16, height: 12 },
  timed_gate:       { offsetX: -16, offsetY: -14, width: 32, height: 16 },
  slippery_puddle:  { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },
  current_tile:     { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },
  bouncer_guard:    { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  hay_shelter:      { offsetX: -14, offsetY: -12, width: 28, height: 16 },
  rolling_barrel:   { offsetX: -9,  offsetY: -9,  width: 18, height: 14 },
  sand_whirlwind:   { offsetX: -10, offsetY: -10, width: 20, height: 16 },
  guilt_echo:       { offsetX: -8,  offsetY: -9,  width: 16, height: 12 },
  memory_lantern:   { offsetX: -10, offsetY: -10, width: 20, height: 14 },
});
```

### 2.4 스테이지 밸런스 및 12대 기믹 상수 (`STAGE_CONFIG`)

```javascript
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

export const STAGE_CONFIG = Object.freeze({
  INITIAL_WEALTH: 100_000_000,
  PROLOGUE_DEPOSIT_SHOWCASE_SEC: 2.8,

  GIMMICKS: Object.freeze({
    CRUMBLE_SHAKE_SEC: 0.65,
    CRUMBLE_PIT_SEC: 3.5,
    AMBUSH_TELEGRAPH_SEC: 0.45,         // Stage 1, 2, 4 전용 (Stage 3 배치 금지!)
    AMBUSH_TRIGGER_RADIUS: 72,
    TIMED_GATE_OPEN_SEC: 7.5,           // 기믹 #6: 7.5s 카운트다운 성문 개방
    SLIP_GLIDE_SPEED: 96,               // 기믹 #7: 미끄러운 바닥 관성 활주 속도 (px/s)
    SLIP_STEER_BLEND: 0.22,             // 기믹 #7: 활주 중 교차로 수직 조향 반영률
    CURRENT_PUSH_SPEED: 44,             // 기믹 #8: 배수로/모래류 컨베이어 밀림 속도 (px/s)
    VISION_CONE_RANGE_PX: 92,           // 기믹 #9: 경비병/횃불 추심원 시야각 사거리
    VISION_CONE_HALF_ANGLE_DEG: 28,     // 기믹 #9: 시야 부채꼴 반각 (±28° = 총 56°)
    VISION_ALERT_SPRINT_SPEED: 92,      // 기믹 #9: 발각 시 경보 질주 속도 (2.2s)
    VISION_ALERT_COOLDOWN_SEC: 3.5,
    BARREL_SPEED: 104,                  // 기믹 #10: 구르는 오크통/바위 속도 (px/s)
    BARREL_SPAWN_INTERVAL_SEC: 3.2,
    BARREL_KNOCKBACK_PX: 44,
    BARREL_STAGGER_SEC: 0.35,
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
    PIG_LAUNCH_DIST_PX: 64,
    PIG_LAUNCH_DURATION_SEC: 0.55,
    PIG_LAUNCH_HUNGER_PENALTY: 12,
    PURSUER_SPAWN_DELAY_SEC: 2.5,
    PURSUER_SPEED: 55,                  // 공정 추격 속도 (55 px/s)
    PURSUER_PIG_HIT_PAUSE_SEC: 0.85,    // 돼지에 치인 직후 추심원 0.85s 주춤
    PURSUER_LEASH_CAP_PX: 240,
    CHECKPOINT1_TARGET_RATIO: 0.32,     // 경로의 ~32% (허용 대역 26%~38%)
    CHECKPOINT2_TARGET_RATIO: 0.60,     // 경로의 ~60% (허용 대역 54%~66%)
    MIN_CP2_TO_MIRAGE_BFS_PX: 280,      // midCheckpoint2 <-> 아버지 환영 최소 BFS 거리 >= 280px
    MIRAGE_FATHER_TRIGGER_DIST: 36,
    MIRAGE_CRUMBLE_LEAD_SEC: 1.8,
  }),

  STAGE_3: Object.freeze({
    SANDSTORM_PERIOD_SEC: 5.0,
    SANDSTORM_WARN_SEC: 1.2,
    SANDSTORM_PUSH_SPEED: 35,           // 35 px/s 쾌적한 산들 밀림풍
    CACTUS_KNOCKBACK_PX: 36,            // 외벽 가시 선인장 클러스터 핀볼 반동 거리
    CACTUS_STAGGER_SEC: 0.28,           // 경쾌한 0.28s 핀볼 튕김
    WHIRLWIND_CONDENSE_SEC: 1.2,        // 바닥 모래 고리 응집 예고 (무해)
    WHIRLWIND_ACTIVE_SEC: 4.5,          // 모래 언덕 순항 활성 구간 (38 px/s)
    WHIRLWIND_FADE_SEC: 0.8,            // 소멸 구간 (무해)
    WHIRLWIND_COOLDOWN_SEC: 1.5,
    WHIRLWIND_DRIFT_SPEED: 38,
    WHIRLWIND_TELEPORT_SEC: 0.9,        // 공중 회전 부양(z: 0->56->0) -> 안전 낙하존 이동 시간
    WHIRLWIND_PEAK_Z_PX: 56,
    WHIRLWIND_LAND_INVULN_SEC: 0.8,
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
    INITIAL_GUILT: 0,
    MAX_GUILT: 100,
    GUILT_PER_HIT: 24,
    GUILT_MIN_SPEED_FACTOR: 0.68,
    GUILT_KNEEL_SEC: 1.5,               // 죄책감 100 도달 시 1.5s 무릎 꿇음
    GUILT_TAP_REDUCE_SEC: 0.18,         // 슬롯별 Rising-Edge(false->true) 탭 1회당 0.18s 단축!
    GUILT_POST_KNEEL_RESET: 55,         // 일어난 직후 죄책감 55로 완화
    GUILT_POST_KNEEL_IMMUNE_SEC: 1.0,   // 일어난 직후 1.0s 동안 죄책감 상승·넉백 면역 보장!
    LANTERN_CLEANSE_AMOUNT: 50,
    LANTERN_REPEL_RADIUS_PX: 104,
    LANTERN_SAFE_AURA_PX: 36,
    CLIMAX_TRIGGER_DIST: 88,
    CLIMAX_HORDE_TOTAL: 96,
    HORDE_SWARM_BUILD_SEC: 3.2,
    DESPAIR_HOLD_SEC: 2.6,
    GRACE_PATH_WIDTH_PX: 56,
    FATHER_SPRINT_SEC: 3.0,
    IMPACT_FREEZE_SEC: 0.4,
    DAWN_EMBRACE_SEC: 3.7,
    RESTORATION_LINE_SEC: 4.0,
    RESTORATION_OUTRO_SEC: 12.0,
  }),

  ENDING: Object.freeze({
    LOGO_PURE_HOLD_SEC: 2.8,            // 0.0~2.8s: 로고만 단독 표시 (문구·요약·버튼 opacity: 0)
    FADE_IN_UNLOCK_SEC: 3.8,            // 2.8~3.8s: 복음 문구만 단독 침묵 페이드인 -> 3.8s에 요약·버튼 표시/활성화!
  }),
});
```

---

## 3. 조작계 · 태블릿 반응형 UX · 줄다리기 지터 & 결정론적 Fisher-Yates 방향 스케줄

### 3.1 3단 반응형 뷰포트 아키텍처 (`0px` 스크롤 오버플로) & 적응형 엄지 분할 패드
모든 뷰포트에서 가로·세로 스크롤 오버플로 **`0px`** 를 강제하며, 특히 **태블릿 세로(`768×1024`)에서는 Fisher-Yates 임의 방향 조합에서도 양손 엄지가 항상 균등하게 버튼을 맡도록 적응형 분할 매핑(`computeSplitPadAssignment`)** 을 적용합니다:

| 뷰포트 티어 (`layoutTier`) | 대표 검증 해상도 | 레이아웃 구조 및 적응형 인체공학 패드 규칙 |
| :--- | :--- | :--- |
| **`PHONE_PORTRAIT`** | `360x660`, `390x844`, `430x932` | 수직 적층 NDS 셸(`max-width: 480px`): 상단 HUD → `.canvas-bezel` → 내러티브/실시간 팀원 입력 배지 → 하단 중앙 십자패드 / 동시 확인 독. |
| **`TABLET_PORTRAIT`** | **`768x1024`** (`min-width: 600px`, 세로) | 확장 태블릿 세로 셸(`max-width: 820px`): 상단 대형 `.canvas-bezel`(`max-width: 640px`) + 실시간 팀원 입력 스트립 + **적응형 좌/우 엄지 분할 패드(`#dpad-split-left`, `#dpad-split-right`)**.<br>**적응형 분배 규칙 (`ordered` = 플레이어의 `effectiveDirs`를 `['LEFT', 'UP', 'DOWN', 'RIGHT']` 순으로 정렬)**:<br>• **2키 배정 (`ordered.length === 2`, 모든 Fisher-Yates 쌍)**: **좌측 패드에 `[ordered[0]]`, 우측 패드에 `[ordered[1]]`** 배치! (`{LEFT,UP}` → 좌`◀`/우`▲`, `{RIGHT,DOWN}` → 좌`▼`/우`▶`, `{UP,DOWN}` → 좌`▲`/우`▼` 등 6가지 조합 모두 양손 엄지에 1개씩 완벽 분배!)<br>• **4키 배정 (`1P`/전체 위임)**: 좌측 패드 `['LEFT', 'UP']`, 우측 패드 `['DOWN', 'RIGHT']`.<br>• **3키 배정 (단절 위임)**: 좌측 패드 `[ordered[0], ordered[1]]`, 우측 패드 `[ordered[2]]`.<br>• **1키 배정 (`4P`/`3P` 1키 슬롯)**: 좌측 패드 `[ordered[0]]` + 우측 패드 `[ordered[0]]` **양손 미러 버튼**을 제공하여 어느 손 엄지로든 편하게 조작 가능! |
| **`TABLET_LANDSCAPE`** | **`1024x768`**, `1180x820`, `1280x800` (`min-width: 900px`, 가로) | **2열 분할 아케이드 셸(`max-width: 1200px`, CSS Grid 2-Column)**:<br>• **좌측 열(`~58%`)**: 상단 HUD 바 + 꽉 찬 대형 `.canvas-bezel` 월드 화면 (`aspect-ratio: 320 / 288`).<br>• **우측 열(`~42%`)**: 스테이지/팀 헤더 + 내러티브 대화 카드 + **실시간 팀원 입력 배지 스트립(`#teammate-input-strip`)** + 우측 엄지 친화형 대형 D-Pad / 동기화 확인 독. |
| **`DASHBOARD` (`/?dashboard=1`)** | `1024x768`, `1920x1080` | 수련회 본당 프로젝터 전용 풀스크린 2열 실시간 랭킹 보드 (`최단 시간 TOP 10` + `최소 충돌 TOP 10`, 전용 `subscribe_dashboard` WS 실시간 갱신). |

### 3.2 물리 게임패드 (`navigator.getGamepads()`) 완벽 지원
- 클라이언트는 매 `requestAnimationFrame`마다 `navigator.getGamepads?.()`를 폴링하여 연결된 표준 컨트롤러 입력을 터치/키보드 입력과 `OR` 병합합니다 (`window.__GAME_STATE__.gamepadConnected` 반영):
  - **방향 입력**: 표준 D-Pad(`buttons[12..15]`) + 좌측 스틱(`axes[0], axes[1]`, 데드존 `0.35`) → 서버 `effectiveDirs` 권한 필터 동일 적용.
  - **동기화 확인 액션**: `buttons[0]`(`A`/Cross) 또는 `buttons[9]`(`Start`) **Rising-Edge** 시 활성 프롬프트 버튼 트리거 (`PROLOGUE_DEPOSIT_SHOWCASE` 및 엔딩 비활성 구간 보호 동일 적용).

### 3.3 실시간 팀원 입력 가시화 (`slotInputs`) & 줄다리기 지터 (`tugOfWar`)
1. **실시간 슬롯별 입력 표시 (`slotInputs: number[]`)**: `state_snapshot.slotInputs` (`0..15` `DIR_BIT` 마스크 배열)로 `#teammate-input-strip`에 `[요한: ▲위]`, `[베드로: ▼아래]` 실시간 점등 배지를 렌더링합니다.
2. **반대 방향 동시 입력 줄다리기 (`prodigal.tugOfWar: { x: boolean, y: boolean }`)**:
   - 연결된 슬롯들의 유효 입력 합산 시 `LEFT && RIGHT` 동시 입력이면 `tugOfWar.x = true`(`vx = 0`), `UP && DOWN` 동시 입력이면 `tugOfWar.y = true`(`vy = 0`)로 설정하고 `1.2s` 쿨타임마다 `FX_EVENTS.TUG_OF_WAR`를 발행합니다.
   - 경합 중 탕자는 경합 축으로 **`±2.5px` 고주파 제자리 떨림** + 땀방울·발밑 마찰 스파크를 표시하며, 대립 중인 두 팀원의 입력 배지가 진홍색(`#D14949`)으로 점멸합니다.

### 3.4 룸 단위 결정론적 `roleSeed` 8단계 Fisher-Yates 스케줄 & 집합 동등성 중복 차단
방 생성 시 32비트 정수 `roleSeed`를 부여(테스트에서는 `create_room` / `start_game`에 고정 `roleSeed` 주입 가능)하고, **순수 함수 `computeStageRoleSchedule(playerCount, roleSeed)`로 8개 서브스테이지(`0..7`)의 방향 배정표 전체를 결정론적으로 산출**합니다:
1. **로비 대기실 프리뷰 100% 일치 보장**: 로비 대기실(`room_joined`, `room_roster`)에서 인원수가 바뀔 때마다 `computeStageRoleSchedule(playerCount, room.roleSeed)[0]`을 `previewDirsBySlot`으로 내려주므로, **로비에서 미리 확인한 `1-1장 방향 배정`과 실제 게임 시작 후 `STAGE_1_1`의 배정이 100% 일치**하며 재접속 시에도 흔들리지 않습니다!
2. **집합 동등성 기반 연속 중복 완전 차단 (`isSameRoleAssignment`)**:
   - `['UP', 'RIGHT']`와 `['RIGHT', 'UP']`이 다른 배정으로 오판되지 않도록, 각 슬롯 `s = 0..playerCount - 1`의 방향 배열을 **정렬한 문자열(`prev[s].slice().sort().join(',') === next[s].slice().sort().join(',')`)로 비교하여 모든 슬롯이 일치하면 직전 스테이지와 동일한 배정으로 간주하고 즉시 재추첨**합니다!
3. **인원별 Fisher-Yates 배정 규칙**:
   - **1P 솔로**: `{ 0: ['UP', 'DOWN', 'LEFT', 'RIGHT'] }`.
   - **2P 협동**: `shuffled = fisherYatesDirs(rng)` → `0: sort(shuffled.slice(0, 2))`, `1: sort(shuffled.slice(2, 4))` (6가지 모든 2방향 부분집합 균등 `1/6` 확률, 직전 스테이지와 동일 집합 배정 거부).
   - **3P 협동**: `dualSlot = Math.floor(rng() * 3)` 무작위 선택 + `shuffled = fisherYatesDirs(rng)` → `dualSlot`에 `sort(shuffled.slice(0, 2))`, 나머지 두 슬롯에 `[shuffled[2]]`, `[shuffled[3]]` 배정 (직전 스테이지와 동일 매핑 거부).
   - **4P 협동**: `shuffled = fisherYatesDirs(rng)` → 슬롯별 `[shuffled[s]]` 1키 배정 (직전 스테이지와 동일 순열 거부).

---

## 4. 12대 협동 기믹 상세 명세 및 물리·소프트락 안전 규칙

| # | 기믹 식별자 | 등장 스테이지 | 핵심 물리·상태머신·소프트락 방지 설계 |
| :-: | :--- | :---: | :--- |
| **1** | `patrol` | S1~S4 | `patrol_x`, `patrol_y`, `wander_box`, `orbit` 궤적 순찰 (`collision === 0` 보장). |
| **2** | `trap_ambush` | **S1, S2, S4**<br>*(S3 금지!)* | 반경 `72px` 접근 시 `0.45s` `icon_alert_bang.png` 진동 예고 후 돌진 (`feast_cart`, 건초 `pig`, 매복 `accuser_shadow`). |
| **3** | `chase_ai` | S1, S2, S4 | S1 `leech_chase`(`62 px/s`), S2 브레드크럼 `pursuer_creditor`(`55 px/s`), S4 `stalk_shadow`(`56 px/s`). |
| **4** | `switch_plate` → `gate_door` | S1~S4 | 밟으면 연결된 `2타일(32px)` N–S 병목 `gate_door` **영구 개방 래치**. |
| **5** | `crumble_tile` | S1~S4 | 밟은 후 `0.65s` 진동 → `3.5s` 구멍 함몰 후 복구 (S1~S3 추락 시 체크포인트 리셋, S4는 무리셋 `0.45s` 비틀거림). |
| **6** | **`timed_switch` + `timed_gate`** | S1-2, S2-2, S3-2, S4-1 | `timed_switch` 작동 시 연결된 `timed_gate`가 **`7.5s` 개방**(`timerRatio: 0..100` 전송).<br>• **무갇힘 보장**: ① 닫히는 순간 플레이어 AABB가 겹치면 안전 좌표로 밀어내 끼임 `0건` 보장, ② 플레이어가 성문 너머 `24px` 통과 또는 다음 체크포인트 도달 시 `latched: true`로 영구 개방 고정! |
| **7** | **`slippery_zone`** | S1(포도주 카펫)<br>S2(진흙탕) | **벽 정지 상태머신(Wall-Stop Rule)**: 마른 바닥에서 진입하거나 정지 상태에서 **첫 `4px` 서브스텝이 막히지 않은 열린 방향 입력**이 들어오면 `prodigal.sliding = true`로 `96 px/s` 관성 활주 시작(교차로 수직 조향 `0.22` 블렌드). **벽/닫힌 성문에 부딪히거나 마른 바닥에 닿는 즉시 `prodigal.sliding = false, vx = 0, vy = 0`으로 정지하며, 이미 막힌 벽 방향 키를 계속 누르고 있어도 벽을 향해 재활주하지 않습니다!** |
| **8** | **`current_stream`** | S2(배수로)<br>S3(모래류 통로) | 맵 `zones[]`(`kind: 'current_stream', dirX, dirY, speed: 44`) + `current_tile`. 존 위에서 `(dirX, dirY)` 방향으로 `44 px/s` 컨베이어 밀림 상시 가산 (최초 진입 쿨타임 대사 `s2_current_push` / `s3_current_drift` 발행). |
| **9** | **`vision_cone` + `hay_shelter`** | S1(`bouncer_guard`)<br>S2(횃불 `creditor`) | 회전/왕복 시야각(`range: 92px`, 반각 `±28°`). `hay_shelter`(S1 궁전 붉은 비단 장막 `curtain_*` / S2 돼지우리 건초더미 `hay_*`) 위에 숨어 있지 않은 상태(`!prodigal.hidden`)로 시야각 진입 시 `STEALTH_ALERT` + `92 px/s` 질주 발동! `hay_shelter` 내부에서는 `prodigal.hidden = true`로 완전 은신. |
| **10** | **`rolling_barrel`** | S1(`roll_cask`)<br>S3(`roll_boulder`) | `3.2s` 주기로 오크통(S1)/둥근 바위(S3)가 `104 px/s`로 굴러 내려오며, 통로 옆 **깊이 `≥ 32px` 대피 홈(Safety Alcove) 1~2곳 필수 배치**. 충돌 시 `44px` 서브스텝 넉백 + `0.35s` 비틀거림(`BARREL_HIT`). |
| **11** | **`sand_whirlwind`** | **S3-1, S3-2**<br>*(리메이크)* | `1.2s` 바닥 모래 고리 응집(`condensing`, 무해) → `4.5s` 사구 순항(`active`, `38 px/s`) → `0.8s` 소멸(`fading`). 접촉 시 **`0.9s` 회전 공중 부양(`WHIRLWIND_TELEPORT`, `prodigal.z: 0 -> 56 -> 0`)**:<br>• **체공 중 지상 면역**: `prodigal.z > 0` 동안 모든 지상 위험물(`cactus`, `crumble_tile`, `rolling_barrel`, `current_stream`, `mirage_*`, 타 회오리) 및 `REPENTANCE_PROMPT` 트리거를 **100% 무시**!<br>• **개방 구역 검증 낙하**: `whirlwindDropZones` 후보 중 **현재 열려 있지 않은 `gate_door`나 미통과 `timed_gate` 너머의 잠긴 구역은 제외**하고, 현재 개방된 구역 내에서 플레이어로부터 `≥ 112px` 떨어진 안전 지점으로만 착지(`0.8s` 착지 무적)! |
| **12** | **`guilt_burden` + `guilt_echo` + `memory_lantern`** | **S4-1, S4-2**<br>*(신규 핵심)* | `accuser_shadow` 또는 2종 `guilt_echo`(유산 요구 `demand_*` / 방탕 탕진 `squander_*`) 접촉 시 `stats.guilt` `+24` 상승(`0..100`) → 터널 시야 수축 + 어깨 처짐 + 심장박동 + 속도 `1.0x -> 0.68x` 감소.<br>• **Rising-Edge 연타 회복 & 기상 면역**: `guilt >= 100` 도달 시 `1.5s` 무릎 꿇음(`guiltKneelMs = 1500`); 각 슬롯의 허용 `effectiveDirs`에서 **신규 눌림(`false -> true` Rising-Edge)** 이 발생할 때마다 `180ms`(`0.18s`)씩 단축(키 홀드 무효)! 일어난 직후 `guilt = 55`로 리셋함과 동시에 **`1.0s` 죄책감 상승·넉백 면역(`guiltImmuneMs = 1000`)** 을 부여하여 겹친 그림자에 의한 즉시 재기절을 원천 차단합니다! `memory_lantern` 점등 시 죄책감 `-50` 정화 + 반경 `104px` 그림자 퇴치! |

---

## 5. 스테이지별 토폴로지 증명 & 클라이맥스 사양

### 5.1 그리드 BFS 증명 + Stage 2 무막다른길 카롭 루프 증명 (`scripts/generate-maps.mjs` & QA)
1. **기본 4방향 그리드 BFS 무지름길 증명**: 8개 `48x48` 맵 모두 실제 `layers.collision` 위 Grid-BFS 최단 경로가 서브스테이지당 **`≥ 2,000 px`** (8개 합산 **`≥ 17,500 px`**), 개별 서브스테이지 4방향 각 **`≥ 15%`**, 전체 합산 각 **`≥ 20%`** 필수.
2. **Stage 2 (`STAGE_2_1`, `STAGE_2_2`) 막다른 골목 카롭 0개 수학적 증명 (`carobLoopVerified`)**:
   - 모든 `carob_pod` 좌표 $C$는 2-Way 순환 루프(Open Island Ring) 위에 배치하며, $C$로부터 거리 `[56px, 160px]` 내의 임의 보행 타일 $P$ 주변 **반경 `3타일(48px)`을 임시 벽으로 봉쇄하더라도 $C \to \text{goal}$ 보행 가능 Grid-BFS 탈출 경로가 100% 존재**함을 빌드 타임 및 테스트에서 강제 검증합니다.
3. **`STAGE_2_2` 체크포인트 간격**: `midCheckpoint` `~32%`(`26%~38%`), `midCheckpoint2` `~60%`(`54%~66%`), 그리고 **`midCheckpoint2` ↔ 아버지 환영(`goal`) 최소 Grid-BFS 거리 `≥ 280 px`**.

### 5.2 Stage 4-2 3단 구원 클라이맥스 (`96` 그림자 패킹 & 빛길/새벽 노을)
1. **1단 — 전면 그림자 암전 (`ENCIRCLEMENT_STUN`, `5.8s`)**: `92~100개` 그림자가 화면을 빽빽이 메우며 4-정수 스트라이드 평탄 배열 `hordeShadows: [x0, y0, tagIdx0, state0, ...]` (`< 1.3 KB`)로 전송됩니다.
2. **2단 — 수직 황금 은혜의 빛길 (`GRACE_PATH_CLEAVE`, `3.0s`)**: 북쪽 대문에서 탕자까지 폭 `56px` 수직 황금 빛길(`gracePath`)이 어둠을 좌우로 쪼개고 맨발의 `father`가 질주해 내려옵니다.
3. **3단 — 새벽 노을 포옹 파동 (`DAWN_EMBRACE`, `0.4s` 프리즈 + `3.7s` 상승 파동)**: 화면 하단에서 상단으로 황금-장밋빛 새벽 노을 커튼(`dawnWaveProgress: 0..1`)이 차오르며 남은 모든 그림자를 황금 올리브 꽃잎 빛무리로 승화시킨 뒤 `12.0s` `RESTORATION_CUTSCENE`으로 이어집니다.

---

## 6. WebSocket 프로토콜 v3.1, 한글 숫자 조사 & 명예의 전당 명세

### 6.1 프로토콜 확장 및 대시보드 전용 구독 (`shared/protocol.mjs`)
1. **C2S 메시지 추가 및 확장**:
   - `create_room`: `{ type: 'create_room', nickname?: string, teamName?: string, solo?: boolean, debugStage?: string, skipBriefing?: boolean, windSeed?: number, roleSeed?: number }`
   - **`subscribe_dashboard` (`C2S_TYPES.SUBSCRIBE_DASHBOARD = 'subscribe_dashboard'`)**:
     - `{ type: 'subscribe_dashboard', subscribe?: boolean }` (기본값 `true`).
     - 프로젝터용 `/?dashboard=1` 화면(및 필요 시 랭킹 모달)은 방을 생성/입장하지 않고 `subscribe_dashboard`만 전송합니다. 서버는 `RoomManager` 외부의 경량 `dashboardSubscribers: Set<WebSocket>`에만 등록하여 **활성 플레이어/룸 카운트를 1도 오염시키지 않으며**, 구독 즉시 최신 `leaderboard_update` 1회 응답 후 신규 공식 기록 등재 시에만 구독 소켓(및 `COMPLETE`/로비 랭킹 열람 소켓)에 푸시합니다. Wi-Fi 순단 후 WS 재연결 시 `/?dashboard=1`은 자동으로 `subscribe_dashboard` 재전송 및 `GET /api/leaderboard` 재조회를 수행합니다.
2. **S2C 메시지 확장 (`validateServerMessage` 완벽 검증)**:
   - `room_joined` / `room_roster`: `teamName: string`, `roleSeed: number`, `previewDirsBySlot: Record<number, string[]>` (`computeStageRoleSchedule(playerCount, roleSeed)[0]`).
   - `stage_init`: `teamName: string`, `roleSeed: number`.
   - `state_snapshot`: `prodigal.{ ..., sliding, hidden, guiltKneelMs?, tugOfWar: { x, y } }`, `stats.{ ..., guilt, hazardHits, activePlayTimeMs }`, `slotInputs: number[]`, `hordeShadows?: number[]`, `gracePath?`, `dawnWaveProgress?`.
   - `leaderboard_update`: `{ type: 'leaderboard_update', fastest: LeaderboardEntry[], leastHits: LeaderboardEntry[], latestEntry?: LeaderboardEntry, totalClears: number, updatedAt: string }`.
3. **한글 음절 + 아라비아 숫자(`0..9`) 완벽 지원 주격 조사 (`withSubjectParticle`)**:
   - 수련회 팀 이름에 흔히 쓰이는 숫자 끝자리(`'청년1'`, `'은혜2'`, `'고등3'`, `'302'`)가 자연스럽게 읽히도록 아라비아 숫자 한국어 발음 받침 규칙을 명시합니다:
     - **숫자 받침 있음 (`0` 영/공, `1` 일, `3` 삼, `6` 육, `7` 칠, `8` 팔)** → **`'이'`** (`'청년1이 쏜다!!'`, `'고등3이 쏜다!!'`, `'108이 쏜다!!'`)
     - **숫자 받침 없음 (`2` 이, `4` 사, `5` 오, `9` 구)** → **`'가'`** (`'은혜2가 쏜다!!'`, `'사랑4가 쏜다!!'`, `'302가 쏜다!!'`)

```javascript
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
```

### 6.2 명예의 전당 부정행위 방지 가드 & Windows 직렬화 쓰기 큐 (`server/leaderboard.mjs`)
1. **엄격한 공식 협동 랭킹 등재 조건 (`eligibleForLeaderboard`)**:
   - 다음 조건을 **모두** 만족한 완주만 공식 TOP 10(`fastest`, `leastHits`)에 기록됩니다:
     - `solo === false` (협동 모드),
     - `initialPlayerCount >= 2 && minConnectedPlayersAcrossStages >= 2` (시작 및 진행 중 최소 2인 이상 실제 협동 유지 — 2인 방 생성 후 1명이 나가 혼자 클리어하는 편법 차단),
     - `!usedDebugStage && !usedSkipBriefing` (디버그 스테이지 점프 및 브리핑 스킵 미사용),
     - `stagesCleared === 8` (`STAGE_1_1`부터 `STAGE_4_2`까지 8개 서브스테이지 정규 완주).
2. **Windows NTFS 안전 직렬화 비동기 쓰기 큐 (`LeaderboardStore`)**:
   - 생성자 `new LeaderboardStore({ filePath })`를 지원하여 단위/E2E 테스트에서 임시 파일을 완벽히 격리합니다.
   - 여러 룸이 동시에 클리어할 때 Windows NTFS `fs.promises.rename`에서 `EPERM`/`EBUSY` 경합이 절대 발생하지 않도록, 내부 **직렬화 Promise 체인(`this._writeQueue = this._writeQueue.then(...)`)** 위에서 고유 임시 파일(`${filePath}.${process.pid}.${++seq}.tmp`) 기록 후 원자적 교체(경합 시 짧은 백오프 재시도 포함)를 수행합니다.

### 6.3 별밤 엔딩 침묵 여운 보호 & `window.__GAME_STATE__` v3.1 QA 검증 훅
1. **별밤 엔딩 3단 여운 시퀀스 (`#screen-complete`)**:
   - `0.0s ~ 2.8s` (`endingPhase: 'LOGO_HOLD'`): 별밤 위 `way_back_home_logo.png`만 단독 홀드 (복음 문구·완주 요약 배지·하단 버튼 모두 `opacity: 0`, `pointer-events: none`).
   - `2.8s ~ 3.8s` (`endingPhase: 'CLOSING_LINES'`): **오직 2줄의 복음 클로징 질문만 조용히 페이드인**되며, 완주 요약 배지와 `[ 명예의 전당 랭킹 ]` / `[ 타이틀로 돌아가기 ]` 버튼은 계속 숨김(`opacity: 0, disabled = true`) 상태를 유지해 고요한 묵상을 지킵니다.
   - `3.8s~` (`endingPhase: 'READY'`): 완주 요약 배지(`팀명 · 순수 플레이 시간 · 총 충돌 · 달성 순위`)와 두 버튼이 부드럽게 페이드인되며 클릭 활성화됩니다.
2. **`window.__GAME_STATE__` 필수 노출 필드**:
   - `{ screen, roomCode, teamName, slotIndex, playerCount, roleSeed, stage, phase, layoutTier, splitPadAssignment: { left: string[], right: string[] }, gamepadConnected, slotInputs, tugOfWar, guilt, activePlayTimeMs, totalHazardHits, climaxShadowCount, endingPhase, waypoint }`.
