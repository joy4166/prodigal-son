# Way Back Home (돌아온 탕자: 함께 집으로) — MASTER PLAN v2.1

> **문서 버전**: Phase V2-0 Revised v2.1 (Major Gameplay, Topology & Cinematic Overhaul)  
> **장르**: 2~4인 실시간 협동 2D 스크롤 탑다운 NDS 픽셀 모바일 웹 아케이드 (+ 1인 솔로 프리뷰 모드)  
> **목표 플레이타임**: **10~15분** (8개 굴곡진 2D 서브스테이지, 실제 타일 BFS 최단 경로 `≥ 17,500 px`, 전 방향 균등 협동)  
> **대상 환경**: 150~200명 규모 청년·청소년 수련회 (동시 60개 룸 / 200 웹소켓 세션, 스마트폰 `100dvh` 세로 인앱 브라우저 중심)  
> **성경 본문**: 누가복음 15장 11~32절 (두 아들의 비유 — 돌아온 둘째 아들과 문밖에 선 맏아들)

---

## 1. 아키텍처 개요 및 v2.1 핵심 개편 방향

v2.1은 1D 수직 직선 복도를 폐기하고, **4방향(`UP`, `DOWN`, `LEFT`, `RIGHT`) 모두가 필수 요구되는 8개의 `48x48` 타일(`768x768 px`) 광역 2D 굴곡 맵**, **서브스테이지 사전 미션 브리핑(`STAGE_BRIEFING`)**, **스위치·영구 개방 성문·붕괴 발판·매복 함정(`0.45s` `!` 예고)**, **추격자 AI(`leech_chase`, `pursuer_creditor`, `stalk_shadow`)**, 그리고 **장엄한 클라이맥스 및 여백 있는 별밤 엔딩(`Way Back Home`)** 으로 전면 확장합니다.

```text
c:\Antigravity\Development\return-of-the-prodigal\
├── docs/
│   ├── MASTER_PLAN.md          # [architect-planner] v2.1 게임 시스템·8서브스테이지·프로토콜·물리 안전 명세
│   ├── ART_BIBLE.md            # [architect-planner] v2.1 28종 스프라이트·노출 경계 벽·48x48 맵·로고 명세
│   ├── NARRATIVE_SCRIPT.md     # [architect-planner] v2.1 대본·미션 브리핑·죄책감 태그·미니멀 엔딩 스크립트
│   └── QA_REPORT.md            # [qa-verifier] 타일 BFS 4방향 비중 검증, 1~4인 E2E, 200인 부하 리포트
├── shared/
│   ├── constants.mjs           # [game-dev] 11단계 STAGES, 28종 히트박스, SHADOW_GUILT_TAGS, 조사 헬퍼
│   └── protocol.mjs            # [game-dev] v2.1 WebSocket 메시지 계약 및 스키마 검증기
├── server/
│   ├── index.mjs               # [game-dev] 인메모리 정적 캐시 HTTP 서버 + GET /healthz + WS 서버
│   ├── room-manager.mjs        # [game-dev] 최대 80룸, 방장 승계, 전 페이즈 재접속 하이드레이션, GC
│   └── game-sim.mjs            # [game-dev] 30Hz 2D 물리(4px 서브스텝 충돌)·스위치·추격 AI·클라이맥스 엔진
├── public/
│   ├── index.html              # [game-dev] Way Back Home 타이틀, .canvas-bezel 브리핑 카드, 별밤 엔딩
│   ├── css/style.css           # [game-dev] 100dvh 무스크롤 레이아웃, 미션 카드, 별밤 페이드인 연출
│   ├── js/                     # [game-dev] 2D 카메라·엣지 나침반·죄책감 태그 상한 렌더러·칩튠 오디오
│   └── assets/                 # [art-maker] sprites/, tiles/, ui/, maps/stage1_1..4_2.json, comics/, preview/
├── scripts/
│   ├── generate-sprites.mjs    # [art-maker] 28종 스프라이트 + 수제 Way Back Home 로고 및 UI 생성기
│   ├── generate-maps.mjs       # [art-maker] 48x48 8개 맵 + 실제 그리드 BFS 4방향 비중/우회 검증기
│   ├── capture-screenshots.mjs # [qa-verifier] v2 마일스톤 모바일 스크린샷 자동 캡처
│   └── load-test-200p.mjs      # [qa-verifier] 60룸 / 200플레이어 20Hz 실시간 부하 테스트
└── tests/                      # [qa-verifier] 단위·기믹·그리드 BFS 토폴로지·멀티탭 E2E 테스트
```

---

## 2. 공유 상수 및 히트박스 명세 (`shared/constants.mjs`)

### 2.1 스테이지 목록 및 하위 호환 별칭 (`STAGE_ALIASES`)

```javascript
export const GAME_WIDTH = 320;          // 논리 뷰포트 너비 (20 타일)
export const GAME_HEIGHT = 288;         // 논리 뷰포트 높이 (18 타일)
export const TILE_SIZE = 16;            // 기본 타일 크기 (16x16 px)

export const MAP_TILE_WIDTH = 48;       // v2 광역 2D 맵 가로 타일 수
export const MAP_TILE_HEIGHT = 48;      // v2 광역 2D 맵 세로 타일 수
export const MAP_PIXEL_WIDTH = 768;     // 48 * 16 px
export const MAP_PIXEL_HEIGHT = 768;    // 48 * 16 px

export const TICK_RATE = 30;            // 서버 물리 시뮬레이션 (30Hz)
export const SNAPSHOT_RATE = 20;        // 클라이언트 스냅샷 브로드캐스트 (20Hz)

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
```

### 2.2 시뮬레이션 서브페이즈 (`SIM_PHASES`), 프롬프트(`PROMPT_IDS`), 이펙트(`FX_EVENTS`)

```javascript
export const SIM_PHASES = Object.freeze([
  'STAGE_BRIEFING',             // 전 서브스테이지 시작 전 미션 브리핑 카드 & 전원 출발 확인 대기 (위험/타이머 정지)
  'PROLOGUE_DEPOSIT_SHOWCASE',  // 프롤로그 Cut 3 유산 수령 직후 2.8초 45+ 코인 폭발 쇼케이스 (버튼 비활성)
  'PLAYING',                    // 일반 실시간 2D 협동 플레이
  'BANKRUPTCY_CLIMAX',          // Stage 1-2 황금 왕좌 앞 9.5초 4박자 군중 환호->냉소->스포트라이트->바닥 추락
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
  STAGE2_REPENT: 'stage2_repent',                   // Stage 2-2 환영 붕괴 후: [ 아버지께 잘못을 빌고 집으로 돌아가자 ]
  STAGE3_REPENT: 'stage3_repent',                   // Stage 3-2 회개의 마루: [ 하늘과 아버지께로 돌아가기 ]
  EPILOGUE_CUT_0: 'epilogue_cut_0',
  EPILOGUE_CUT_1: 'epilogue_cut_1',
  EPILOGUE_CUT_2: 'epilogue_cut_2',
  EPILOGUE_COMPLETE: 'epilogue_complete',           // Epilogue Cut 4 확인 버튼: [ 엔딩으로 ]
});

export const FX_EVENTS = Object.freeze({
  WEALTH_DEPOSIT: 'WEALTH_DEPOSIT',
  COIN_LEECH: 'COIN_LEECH',
  DEBT_HIT: 'DEBT_HIT',
  BANKRUPT: 'BANKRUPT',
  SPOTLIGHT_ISOLATE: 'SPOTLIGHT_ISOLATE',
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
```

### 2.3 엔티티 월드 히트박스 (`PLAYER_HITBOX` & `ENTITY_HITBOXES`, `ART_BIBLE.md` §3.1 바이트 일치)
월드 `(x, y)` 발밑 접지 앵커 기준 `AABB = [x + offsetX, x + offsetX + width] × [y + offsetY, y + offsetY + height]`:

```javascript
export const PLAYER_HITBOX = Object.freeze({ offsetX: -6, offsetY: -8, width: 12, height: 10 });

export const ENTITY_HITBOXES = Object.freeze({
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
});
```

### 2.4 스테이지 밸런스 및 물리 안전 상수 (`STAGE_CONFIG`)

```javascript
export const PHYSICS = Object.freeze({
  BASE_SPEED: 84,
  DIAGONAL_FACTOR: Math.SQRT1_2,
  PLAYER_HITBOX,
  IFRAME_SEC: 0.65,
  RESPAWN_INVULN_SEC: 1.0,
  MAX_SUBSTEP_PX: 4,                    // 모든 강제 넉백/비행 시 벽·성문 관통 방지용 최대 서브스텝 (<= 4px)
});

export const STAGE_CONFIG = Object.freeze({
  INITIAL_WEALTH: 100_000_000,
  PROLOGUE_DEPOSIT_SHOWCASE_SEC: 2.8,

  TRAPS: {
    CRUMBLE_SHAKE_SEC: 0.65,            // 밟은 후 0.65s 진동 뒤 함몰
    CRUMBLE_PIT_SEC: 3.5,               // 3.5s 낭떠러지 구멍 유지 후 복구
    AMBUSH_TELEGRAPH_SEC: 0.45,         // 매복 함정 발동 0.45s 전 '!' 머리 위 경고
    AMBUSH_TRIGGER_RADIUS: 72,
  },

  STAGE_1: {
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
  },

  STAGE_2: {
    INITIAL_HUNGER: 100,
    MAX_HUNGER: 100,
    HUNGER_DRAIN_PER_SEC: 5.5,
    MIN_SPEED_FACTOR: 0.38,
    MAX_SPEED_DELTA: 0.62,
    CAROB_RESTORE: 28,
    CAROB_RESPAWN_SEC: 8.0,
    STARVATION_GRACE_SEC: 1.5,
    PIG_LAUNCH_DIST_PX: 64,             // 돼지 충돌 시 64px 포물선 비행 (리셋 없음!)
    PIG_LAUNCH_DURATION_SEC: 0.55,
    PIG_LAUNCH_HUNGER_PENALTY: 12,
    PURSUER_SPAWN_DELAY_SEC: 2.5,       // 출발 및 체크포인트 리스폰 시 브레드크럼 초기화 후 2.5s 재유예
    PURSUER_SPEED: 62,
    MIRAGE_FATHER_TRIGGER_DIST: 36,
    MIRAGE_CRUMBLE_LEAD_SEC: 1.8,
  },

  STAGE_3: {
    SANDSTORM_PERIOD_SEC: 5.0,
    SANDSTORM_WARN_SEC: 1.2,
    SANDSTORM_PUSH_SPEED: 62,
    CACTUS_KNOCKBACK_PX: 36,
    CACTUS_STAGGER_SEC: 0.40,
    MIRAGE_DISSOLVE_RADIUS: 40,
    MIRAGE_SLOW_FACTOR: 0.70,
    MIRAGE_SLOW_SEC: 1.2,
    REPENTANCE_TRIGGER_DIST: 44,
  },

  STAGE_4: {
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
  },

  ENDING: {
    LOGO_PURE_HOLD_SEC: 2.8,            // 2.8s 순수 로고 홀드 (버튼 클릭 비활성 보호)
    FADE_IN_UNLOCK_SEC: 3.8,            // 문구 페이드인 후 3.8s 시점에 [ 타이틀로 돌아가기 ] 활성화
  },
});
```

---

## 3. 8개 광역 2D 서브스테이지 토폴로지, 그리드 BFS 증명 & 역할 순환

### 3.1 실제 타일 그리드 BFS 기반 4방향 균형 및 무지름길(No-Shortcut) 증명 규칙
단순히 맵 JSON의 `waypoints[]` 배열 수치만 합산하는 것을 금지하고, **`48 × 48` 실제 충돌 타일 그리드(`layers.collision`) 위에서 수학적 BFS 검증**을 의무화합니다 (`scripts/generate-maps.mjs` 및 단위 테스트 강제 검증):
1. **경유 구간 보행 보장**: 성문 개방 시 모든 `waypoints[i] -> waypoints[i+1]` 구간 및 플레이어 히트박스(`12x10` + 여유폭 최소 `32px`)가 `collision === 0` 타일 위로 100% 통과 가능해야 합니다.
2. **실제 그리드 BFS 지름길 차단 증명**:
   - `spawn → (필수 switch_plate 우회점) → midCheckpoint → midCheckpoint2 → goal`을 잇는 **실제 `48x48` 타일 그리드 최단 경로(Grid-BFS Shortest Path)** 에 벽 빈틈을 통한 의도치 않은 지름길이 없어야 하며,
   - **그리드 BFS 최단 경로 자체**가 서브스테이지당 **`≥ 2,000 px`** (8개 합산 **`≥ 17,500 px`**)를 충족하고,
   - **그리드 BFS 스텝 방향 분해** 시 개별 서브스테이지마다 `UP`, `DOWN`, `LEFT`, `RIGHT` **각 방향 비중 `≥ 15%`**, 8개 합산 **각 방향 비중 `≥ 20%`** 를 반드시 통과해야 합니다.
3. **엔티티 경로 무결성**: 모든 `patrol_x`, `patrol_y`, `wander_box`, `orbit` 엔티티의 전체 궤적은 `collision === 0` 타일 위에만 놓여야 합니다.

### 3.2 2D 물리 안전 및 소프트락 방지 3대 규칙
1. **`<= 4px` 서브스텝 충돌 클램핑 (벽 및 닫힌 성문 관통 원천 차단)**:
   - 일반 이동뿐 아니라 **모든 강제 변위** — Stage 2 `PIG_LAUNCH` (`64px` 포물선 아크), Stage 3 `cactus` (`36px` 넉백) 및 강풍 밀림, Stage 4 `accuser_shadow` (`64px` 슬라이드 넉백) — 는 반드시 `PHYSICS.MAX_SUBSTEP_PX` (`<= 4px`) 단위로 쪼개어 매 스텝 `canOccupy(nextX, nextY)`(벽 `collision === 1` **및 `state === 'closed'`인 모든 `gate_door` AABB를 고체 장애물로 포함**)를 검사합니다. 벽이나 닫힌 성문에 닿으면 그 앞 안전 좌표에서 즉시 멈추어 벽 속 갇힘이나 미개방 성문 강제 통과가 절대 발생하지 않습니다.
2. **성문 영구 개방 래치 (Permanent Gate Latch)**:
   - 한 번 `switch_plate`를 밟아 `pressed`가 되면 연결된 `gate_door`는 해당 서브스테이지가 끝날 때까지 **체크포인트 리셋 후에도 영구히 `open` 상태를 유지**합니다 (`midCheckpoint`가 성문 너머에 있을 때 역방향 갇힘 방지).
3. **추격 추심원 스폰 캠핑 방지 (Pursuer Spawn-Camp Guard)**:
   - Stage 2에서 체크포인트 리셋(`pursuer_creditor` 체포, 기아 탈진, `crumble_tile` 추락) 발생 시: 즉시 **브레드크럼 링버퍼를 비우고 기존 `pursuer_creditor`를 디스폰**하며, 플레이어에게 `1.0s` 무적을 부여한 뒤 **`2.5s` 유예 시간이 지난 뒤에야** 해당 체크포인트 뒤편에서 추심원을 재스폰합니다.

### 3.3 8단계 역할 순환 매트릭스 (`stageRotationIndex = 0..7`)
- **1P 솔로**: `['UP', 'DOWN', 'LEFT', 'RIGHT']`
- **2P 협동**: 짝수 인덱스(`0,2,4,6`) `P1:['UP','DOWN'], P2:['LEFT','RIGHT']` / 홀수 인덱스(`1,3,5,7`) `P1:['LEFT','RIGHT'], P2:['UP','DOWN']`
- **3P 협동**:
  - `0 (STAGE_1_1)`: `P1:['UP','DOWN'], P2:['LEFT'], P3:['RIGHT']`
  - `1 (STAGE_1_2)`: `P1:['RIGHT'], P2:['LEFT','UP'], P3:['DOWN']`
  - `2 (STAGE_2_1)`: `P1:['DOWN'], P2:['LEFT'], P3:['UP','RIGHT']`
  - `3 (STAGE_2_2)`: `P1:['UP','LEFT'], P2:['RIGHT'], P3:['DOWN']`
  - `4 (STAGE_3_1)`: `P1:['LEFT'], P2:['DOWN','RIGHT'], P3:['UP']`
  - `5 (STAGE_3_2)`: `P1:['UP'], P2:['DOWN'], P3:['LEFT','RIGHT']`
  - `6 (STAGE_4_1)`: `P1:['DOWN','RIGHT'], P2:['UP'], P3:['LEFT']`
  - `7 (STAGE_4_2)`: `P1:['LEFT'], P2:['UP','DOWN'], P3:['RIGHT']`
- **4P 협동**: `CLOCKWISE_DIRS[(slotIndex + stageRotationIndex) % 4]` (`['UP', 'RIGHT', 'DOWN', 'LEFT']`).

---

## 4. 스테이지별 상세 시나리오 및 기믹 사양

### 4.1 PROLOGUE — Cut 3 양손 유산 수령 & `2.8s` 코인 쇼케이스
1. `Cut 1`(`prologue_cut_0`) → `Cut 2`(`prologue_cut_1`) 진행 후 **`Cut 3`(`prologue_3.png`)** 에서 **`PROMPT_IDS.PROLOGUE_ACCEPT` (`[ 아버지의 유산 두 손으로 받기 ]`)** 가 활성화되며 주머니에 황금 광채가 맥동합니다.
2. 전원 수락 즉시 `phase = 'PROLOGUE_DEPOSIT_SHOWCASE'`(`2.8s`) 진입:
   - 이 `2.8s` 동안 `activePromptId = null`, `promptActive = false`로 설정되어 중복 클릭 없이 **45개 이상의 금화 분수(`WEALTH_DEPOSIT`) + `+ ₩ 100,000,000 유산 수령!!` 배너 + 상단 HUD `₩ 0 → ₩ 100,000,000` 롤링 상승**을 온전히 감상합니다.
3. `2.8s` 경과 시 자동으로 **`Cut 4`(`prologue_4.png`, `promptId: 'prologue_cut_3'`, `promptActive: true`)** 로 전환되며, 전원 `[ 먼 나라로 출발하기 ]` 확인 시 `STAGE_1_1` (`STAGE_BRIEFING`)로 진입합니다.

### 4.2 STAGE 1 (`STAGE_1_1`, `STAGE_1_2`) — 거머리 친구 AI & 9.5초 4박자 파산 추락
- `false_friend` (`leech_chase` AI): `125px` 내 감지 시 `62 px/s` 추격 → 접촉 시 `"고마워~! 오늘 술값은 네가 내는 거지?"` + `COIN_LEECH` 금화 비산 + 지수 부채 차감(`Math.round(4_500_000 * Math.pow(1.55, temptationHits))`, `1.8s` 쿨타임). `STAGE_1_1` 자산·유혹 횟수는 `STAGE_1_2`로 승계됩니다.
- **Stage 1-2 황금 왕좌 클라이맥스 (`BANKRUPTCY_CLIMAX`, `9.5초` 4박자)**:
  - `Beat 1 (0.0~2.8s)`: 군중이 몰려와 `"오늘도 <withSubjectParticle(hostName)> 쏜다!!"` 환호하며 `-₩ 9,999,999` 이하 적자로 강탈.
  - `Beat 2 (2.8~5.2s)`: `"뭐야? 빈털터리잖아? 돈 없으면 당장 꺼져!"` 냉소 후 모든 NPC 화면 밖 사방 도주.
  - `Beat 3 (5.2~7.8s)`: 전체 조명 암전(`SPOTLIGHT_ISOLATE`) + `prodigal_ragged` 단독 원형 스포트라이트 독백.
  - `Beat 4 (7.8~9.5s)`: 바닥 붕괴 추락(`FLOOR_DROP`) → `STAGE_2_1` 진입.

### 4.3 STAGE 2 (`STAGE_2_1`, `STAGE_2_2`) — 포물선 돼지 튕김, 추심원 & 아버지 신기루
- `pig` 충돌 시 체크포인트 리셋 없이 **`64px` 포물선 `PIG_LAUNCH`(`0.55s` 체공·구르기 + `-12` 허기, `<= 4px` 서브스텝 벽 충돌 준수)** 발동.
- `pursuer_creditor`: 출발/리스폰 `2.5s` 후 등장해 브레드크럼 경로를 `62 px/s`로 추격(`"거기 서라! 빚 갚기 전엔 절대 못 간다!"`); 접촉 시 활성 체크포인트 리셋.
- **Stage 2-2 클라이맥스 (`STAGE2_MIRAGE_CLIMAX`)**: 모래 언덕 끝 `mirage_house` + 손 흔드는 `father` 반경 `36px` 도달 시 `1.8s`간 아버지와 집이 함께 모래로 붕괴(`MIRAGE_FADE`) → 주저앉은 탕자 앞 **`PROMPT_IDS.STAGE2_REPENT` (`[ 아버지께 잘못을 빌고 집으로 돌아가자 ]`)** 전원 확인 시 `STAGE_3_1` 진입.

### 4.4 STAGE 3 (`STAGE_3_1`, `STAGE_3_2`) — 강풍 `62 px/s`, 선인장·붕괴 발판 & 4종 향수 신기루
- 5초 주기 모래폭풍(`62 px/s`, 바위 그늘 `0.2x`), `cactus`(`36px` 넉백), `crumble_tile`(`0.65s` 진동 → `3.5s` 구멍), `dust_devil` 매복, 4종 향수 신기루(`mirage_room`, `mirage_food`, `mirage_smile`, `mirage_house`) 배치 → `STAGE_3_2` 회개의 마루에서 풍압 정지(`REPENTANCE_PROMPT`) + **`[ 하늘과 아버지께로 돌아가기 ]` (`stage3_repent`)** 완료 시 `STAGE_4_1` 진입.

### 4.5 STAGE 4 (`STAGE_4_1`, `STAGE_4_2`) — 무리셋 `64px` 넉백, 40그림자 군집 & `12.0s` 회복
- 체크포인트 리셋 `0회`. `accuser_shadow`(`tagIdx: 0..7` 보유, `155px` 내 `56 px/s` 추격) 접촉 시 `64px` 슬라이드 넉백(`<= 4px` 서브스텝 충돌 클램핑).
- **Stage 4-2 클라이맥스**: Wave 1(`10개` 링) + Wave 2~3(`30개` 우글우글 군집 = 총 `40개` 그림자, `3.2s`) → 절망 홀드(`2.6s`) → 대문 빛 폭발 + 맨발 아버지 질주(`3.0s`) → 포옹 임팩트 프리즈(`0.4s`) + **3중 황금 파동(`3.7s`, 40개 그림자 전원 빛 입자 승화)** → **회복 컷신(`4.0s × 3줄 = 12.0s`)** → `EPILOGUE`.

---

## 5. WebSocket 프로토콜, 재접속 하이드레이션 & 한글 조사 명세 (`shared/protocol.mjs`)

### 5.1 업데이트된 `comic_state`, `stage_init`, `state_snapshot` 스키마
1. **`comic_state` (`S2C` — `promptId: string | null` 허용)**:
   ```json
   {
     "type": "comic_state",
     "sequence": "PROLOGUE",
     "cutIndex": 2,
     "phase": "PROLOGUE_DEPOSIT_SHOWCASE",
     "promptId": null,
     "promptActive": false,
     "wealth": 100000000,
     "confirmedSlots": [],
     "requiredCount": 3
   }
   ```
   - 일반 만화 컷 및 `prologue_accept`/`epilogue_complete`에서는 `promptId`가 유효한 `PROMPT_IDS` 문자열이고 `promptActive: true`이며, `PROLOGUE_DEPOSIT_SHOWCASE`(`2.8s`) 동안에는 `promptId: null, promptActive: false`가 전송되어 `validateServerMessage`가 이를 정상 허용합니다.
2. **`stage_init` (`S2C` — `NARRATIVE_SCRIPT.md` §2 단일 진실 공급원 브리핑 포함)**:
   - `{ stage, phase, stageTitle, mapId, briefing: { objective, warning, promptId }, assignedDirsBySlot, effectiveDirsBySlot, confirmedSlots, requiredCount, initialStats }`
3. **`state_snapshot` (`S2C` — `tagIdx` 1바이트 경량화)**:
   - `prodigal`: `{ x, y, z?, vx, vy, facing, anim, spriteKey, invuln, stunned }`
   - `waypoint`: `{ x, y, kind: 'switch' | 'checkpoint' | 'goal' } | null`
   - `entities`: `[{ id, type, x, y, facing?, anim?, state?, tagIdx? }]` (`tagIdx`는 `0..7` 정수 인덱스; 문자열 미전송!)
   - `shockwaves`: `[{ x, y, r }]`
   - `climaxBeat`: `0 | 1 | 2 | 3 | 4`
4. **전 서브페이즈 재접속 하이드레이션 보장**:
   - 중도 재접속(`reconnectToken`) 시 서버는 현재 `stage`와 `phase`에 맞춰 빠짐없이 복원합니다:
     - `PROLOGUE` (`PROLOGUE_DEPOSIT_SHOWCASE` 포함) / `EPILOGUE`: 최신 `comic_state` 전송 (`PROLOGUE_DEPOSIT_SHOWCASE` 중이면 남은 시간 동안 코인 연출 동기화).
     - `STAGE_1_1..STAGE_4_2`: 최신 `stage_init` + 최신 `state_snapshot` + 활성 프롬프트(`STAGE_BRIEFING`이면 브리핑 동의 상태, `STAGE2_MIRAGE_CLIMAX` / `REPENTANCE_PROMPT`이면 최신 `lastPromptNarrative`) 즉시 전송.
     - `COMPLETE`: `game_complete` 즉시 전송.

### 5.2 정교한 한글 주격 조사 순수 함수 (`withSubjectParticle(name)`)
존칭(`'방장님'`), 3음절 이상 이름(`'다니엘'`, `'순례자'`), 영문 닉네임에서도 어색함 없는 한국어를 생성합니다:
```javascript
export function withSubjectParticle(rawName) {
  const name = String(rawName || '방장').trim() || '방장';
  const lastChar = name[name.length - 1];
  const code = lastChar.charCodeAt(0);

  // 1) 한글 완성형 음절 (가..힣)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const hasBatchim = (code - 0xac00) % 28 !== 0;
    if (!hasBatchim) return `${name}가`;
    // 2음절 일반 이름('요한', '민준' 등, 단 '님'으로 끝나는 호칭 제외)만 친근한 '이가' 부착
    const hangulLen = [...name].length;
    if (hangulLen === 2 && lastChar !== '님') {
      return `${name}이가`;
    }
    return `${name}이`; // '방장님이', '다니엘이', '순례자이'->받침없음은 위에서 '순례자가', 1음절 '찬이'
  }

  // 2) 영문/숫자 폴백
  const lower = lastChar.toLowerCase();
  const isVowelOrSoft = 'aeiouyw2459'.includes(lower);
  return `${name}${isVowelOrSoft ? '가' : '이'}`;
}
```

---

## 6. 모바일 `100dvh` 인체공학 레이아웃 (`STAGE_BRIEFING`, 나침반, 엔딩 보호)

1. **`STAGE_BRIEFING` 무스크롤 배치 (`360x660` ~ `390x844`)**:
   - 브리핑 카드는 상단 `.canvas-bezel` 내부 중앙 오버레이로 깔끔하게 렌더링(`stageTitle`, `🎯 목표`, `⚠ 주의`, `🎮 내 담당 화살표`)하고, 하단 독(`#sync-prompt-panel`)에는 **`[ 목표 확인 · 출발하기 ]`** 대형 버튼과 실시간 `confirmedSlots` 체크 배지가 표시되어 소형 인앱 브라우저에서도 스크롤이나 겹침이 `0px`입니다.
2. **엣지 웨이포인트 나침반 표시 규칙**:
   - 오직 `phase === 'PLAYING'`이면서 현재 목표(`waypoint`)까지의 거리가 **`> 48px`** 일 때만 `.canvas-bezel` 안쪽 **`18px` 여백(inset)** 궤도 위에 표시합니다 (`STAGE_BRIEFING` 및 모든 클라이맥스 페이즈에서는 즉시 숨김 처리하여 말풍선/컷신과 절대 겹치지 않음).
3. **별밤 미니멀 엔딩 더블탭 스킵 방지 및 QA 훅**:
   - Epilogue Cut 4에서 `[ 엔딩으로 ]`를 연타하던 손가락이 `#screen-complete` 첫 프레임의 복귀 버튼을 잘못 누르지 않도록, `COMPLETE` 진입 후 **`LOGO_PURE_HOLD_SEC` (`2.8s`) + 문구 페이드인 (`1.0s`) = 총 `3.8s` 동안 `[ 타이틀로 돌아가기 ]` 버튼은 `disabled` 및 `pointer-events: none` (투명 숨김)** 상태로 보호한 뒤 활성화합니다.
   - `window.__GAME_STATE__`에 `endingPhase: 'LOGO_HOLD' | 'CLOSING_LINES' | null` 및 `waypoint`를 노출하여 Playwright E2E 검증을 지원합니다.
