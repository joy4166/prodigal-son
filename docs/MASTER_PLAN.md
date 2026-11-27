# 돌아온 탕자: 함께 집으로 (Return of the Prodigal: Home Together) — MASTER PLAN

> **문서 버전**: Phase 0 Revised v1.1  
> **장르**: 2~4인 실시간 협동 탑다운 NDS 스타일 픽셀 모바일 웹 아케이드 (+ 1인 솔로 프리뷰 모드)  
> **대상 환경**: 150~200명 규모 청년·청소년 수련회 (동시 60개 룸 / 200 웹소켓 세션, 스마트폰 세로 인앱/모바일 브라우저 중심)  
> **성경 본문**: 누가복음 15장 11~32절 (두 아들의 비유 — 돌아온 탕자와 집 안의 맏아들)

---

## 1. 아키텍처 개요 및 디렉터리 소유권

본 프로젝트는 단일 Node.js (v26.13.1 ESM, `.mjs`) 프로세스 위에서 인메모리 정적 에셋 서빙과 권위 있는(Authoritative) 30Hz 멀티플레이어 시뮬레이션 서버를 구동하며, 클라이언트는 바닐라 HTML5 Canvas + WebSocket으로 동작합니다.

```text
c:\Antigravity\Development\return-of-the-prodigal\
├── docs/
│   ├── MASTER_PLAN.md          # [architect-planner] 게임 시스템·프로토콜·밸런스·인프라 명세
│   ├── ART_BIBLE.md            # [architect-planner] NDS 픽셀 아트 규칙·32색 팔레트·스프라이트/맵 스키마
│   ├── NARRATIVE_SCRIPT.md     # [architect-planner] 프롤로그/스테이지1~4/에필로그 대본 및 나눔 카드
│   └── QA_REPORT.md            # [qa-verifier] E2E 모바일 검증 및 200인 부하 테스트 리포트
├── shared/
│   ├── constants.mjs           # [game-dev] 서버·클라이언트 공유 상수, 히트박스, 방향 배정/위임 순수 함수
│   └── protocol.mjs            # [game-dev] WebSocket 메시지 타입, 직렬화/검증 헬퍼
├── server/
│   ├── index.mjs               # [game-dev] HTTP 정적 서버 + GET /healthz + WebSocket 엔트리포인트
│   ├── room-manager.mjs        # [game-dev] 최대 80룸 관리, 방장 승계, 재접속 하이드레이션, GC
│   └── game-sim.mjs            # [game-dev] 30Hz 권위 서버 물리·충돌·스테이지 서브페이즈 상태머신
├── public/
│   ├── index.html              # [game-dev] 모바일 세로 뷰포트 마크업 (100dvh 반응형)
│   ├── css/style.css           # [game-dev] NDS 픽셀 UI, 터치 패드, 인앱 브라우저 대응 레이아웃
│   ├── js/                     # [game-dev] 클라이언트 렌더러, 멀티터치 입력기, WebAudio, 컷신 오버레이
│   └── assets/                 # [art-maker] sprites/, tiles/, ui/, maps/, comics/, preview/
├── scripts/
│   ├── generate-sprites.mjs    # [art-maker] pngjs 기반 캐릭터·오브젝트 스프라이트 생성기
│   ├── generate-maps.mjs       # [art-maker] pngjs 타일셋 + stage1..4.json 맵 생성기
│   ├── capture-screenshots.mjs # [qa-verifier] Playwright 모바일 스크린샷 캡처
│   └── load-test-200p.mjs      # [qa-verifier] 60룸 / 200플레이어 동시 WebSocket 부하 검증
└── tests/                      # [qa-verifier] node --test 단위/통합/멀티탭 E2E 테스트
```

---

## 2. 핵심 공유 상수 및 히트박스 명세 (`shared/constants.mjs`)

서버(`server/game-sim.mjs`)가 Phase 2 에셋(`sprites-manifest.json`) 생성 이전인 Phase 1에서도 단독 실행 및 단위 테스트가 가능하도록, 월드 좌표 기준 히트박스와 서브페이즈/프롬프트 ID 전체를 `shared/constants.mjs`에 정의합니다.

### 2.1 월드 좌표계 및 AABB 공식 (`ART_BIBLE.md` §3.1/§3.3 100% 일치)
- 모든 엔티티의 월드 좌표 `(x, y)`는 스프라이트 **발밑 접지 중심점(`24x32` 기준 로컬 `(12, 28)`)** 을 가리킵니다.
- 임의 엔티티 `(x, y)`와 히트박스 `{ offsetX, offsetY, width, height }`에 대한 월드 AABB 구간은 다음과 같이 계산합니다:
  - `left   = x + offsetX`
  - `right  = x + offsetX + width`
  - `top    = y + offsetY`
  - `bottom = y + offsetY + height`
- 두 AABB `A`, `B`의 충돌 판정은 `A.left < B.right && A.right > B.left && A.top < B.bottom && A.bottom > B.top`입니다.

### 2.2 `shared/constants.mjs` 정식 상수 정의

```javascript
export const GAME_WIDTH = 320;          // 논리 캔버스 너비 (20 타일)
export const GAME_HEIGHT = 288;         // 논리 캔버스 높이 (18 타일)
export const TILE_SIZE = 16;            // 기본 타일 크기 (16x16 px)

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

export const SIM_PHASES = Object.freeze([
  'ROLE_INTRO',            // 스테이지 시작 직후 2.0초 역할/방향 확인 유예 구간 (위험/감소 일시정지)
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
  PROLOGUE_ACCEPT: 'prologue_accept',   // [ 유산 수락하기 ] -> ₩ 100,000,000
  STAGE3_REPENT: 'stage3_repent',       // [ 하늘과 아버지께로 돌아가기 ]
  EPILOGUE_CUT_0: 'epilogue_cut_0',
  EPILOGUE_CUT_1: 'epilogue_cut_1',
  EPILOGUE_CUT_2: 'epilogue_cut_2',
  EPILOGUE_CUT_3: 'epilogue_cut_3',
  EPILOGUE_COMPLETE: 'epilogue_complete', // [ 공동체 나눔 카드로 이동 ]
});

export const DIRS = Object.freeze(['UP', 'DOWN', 'LEFT', 'RIGHT']);

export const WIND_VECTORS_8 = Object.freeze([
  { id: 'W',  label: '◀ 서풍',   dx: -1, dy: 0 },
  { id: 'E',  label: '▶ 동풍',   dx:  1, dy: 0 },
  { id: 'S',  label: '▼ 남풍',   dx:  0, dy: 1 },
  { id: 'N',  label: '▲ 북풍',   dx:  0, dy: -1 },
  { id: 'SW', label: '↙ 남서풍', dx: -Math.SQRT1_2, dy:  Math.SQRT1_2 },
  { id: 'SE', label: '↘ 남동풍', dx:  Math.SQRT1_2, dy:  Math.SQRT1_2 },
  { id: 'NW', label: '↖ 북서풍', dx: -Math.SQRT1_2, dy: -Math.SQRT1_2 },
  { id: 'NE', label: '↗ 북동풍', dx:  Math.SQRT1_2, dy: -Math.SQRT1_2 },
]);

export const PLAYER_LIMITS = Object.freeze({
  MIN_COOP_PLAYERS: 2,
  MAX_PLAYERS: 4,
  ALLOW_SOLO_PREVIEW: true,
});

// 월드 (x, y) = 발밑 앵커 기준 상대 오프셋 (ART_BIBLE.md §3.3과 완전 동일)
export const PLAYER_HITBOX = Object.freeze({
  offsetX: -6,
  offsetY: -8,
  width: 12,
  height: 10,
});

export const ENTITY_HITBOXES = Object.freeze({
  temptress:      { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  false_friend:   { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  pig:            { offsetX: -8,  offsetY: -10, width: 16, height: 10 },
  creditor:       { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  accuser_shadow: { offsetX: -7,  offsetY: -9,  width: 14, height: 11 },
  father:         { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  elder_brother:  { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  carob_pod:      { offsetX: -7,  offsetY: -10, width: 14, height: 12 },
  luxury_chest:   { offsetX: -9,  offsetY: -12, width: 18, height: 14 },
  banquet_table:  { offsetX: -20, offsetY: -16, width: 40, height: 18 },
  throne:         { offsetX: -18, offsetY: -22, width: 36, height: 24 },
  mirage_house:   { offsetX: -18, offsetY: -24, width: 36, height: 28 },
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

  STAGE_1: {
    BASE_DEBT_HIT: 4_500_000,
    DEBT_GROWTH_BASE: 1.55,             // Math.round(4_500_000 * Math.pow(1.55, temptationHits))
    THRONE_TRAP_Y: 176,                 // 황금 왕좌 앞 강제 파산 트리거 Y좌표 (왕좌 y=96 도달 불가)
    THRONE_BLOCK_Y: 144,                // 왕좌 전면 물리적 북진 차단선
    THRONE_DRAIN_INTERVAL_SEC: 0.35,    // 왕좌 함정 진입 시 강제 추심 간격
    BANKRUPTCY_OUTRO_SEC: 2.4,          // 파산 확정 후 암전/대사 연출 시간
  },

  STAGE_2: {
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
  },

  STAGE_3: {
    SANDSTORM_PERIOD_SEC: 5.0,          // 5초 주기 전방향 모래폭풍 방향 전환
    SANDSTORM_WARN_SEC: 1.2,            // 전환 1.2초 전 HUD 풍향 사전 경고
    SANDSTORM_PUSH_SPEED: 38,           // 모래폭풍 외력 속도 (px/sec)
    MIRAGE_DISSOLVE_RADIUS: 36,         // 신기루 집 소멸 감지 반경 (px, 중심 거리 기준)
    MIRAGE_SLOW_FACTOR: 0.70,           // 신기루 현혹 시 일시 감속 배율
    MIRAGE_SLOW_SEC: 1.2,               // 신기루 현혹 지속 시간
    REPENTANCE_ZONE_Y: 112,             // 북단 동시 회개 프롬프트 활성화 및 풍압 해제 Y좌표
  },

  STAGE_4: {
    EARLY_ZONE_Y: 640,                  // 남단: 경미한 넉백 구간 (y > 640)
    DENSE_ZONE_Y: 272,                  // 중단: 밀집 추격 구간 (272 < y <= 640)
    ENCIRCLEMENT_TRIGGER_Y: 224,        // 북단: 회피 불가 포위 스턴 발동 Y좌표
    KNOCKBACK_PX: 28,                   // 정죄의 그림자 접촉 시 남쪽 넉백 거리
    STAGGER_SEC: 0.35,                  // 접촉 시 경직 시간
    ENCIRCLEMENT_STUN_SEC: 2.2,         // 포위 절망 연출 시간 -> 이후 맨발의 아버지 등장
    FATHER_RUN_SPEED: 148,              // 맨발로 달려오는 아버지 속도 (px/sec)
    SHOCKWAVE_MAX_RADIUS: 260,          // 은혜의 파동 반경 (모든 그림자 즉시 소멸)
    RESTORATION_OUTRO_SEC: 3.2,         // 회복 예복 변신 및 대문 입장 연출 시간
  },
});
```

---

## 3. 협동 조작 체계, 스테이지 순환 배정 및 이탈자 자동 위임

한 명의 캐릭터(**탕자**)를 방에 참가한 모든 플레이어가 함께 조종합니다.

### 3.1 기본 방향 배정 순수 함수 (`getAssignedDirections(playerCount, stageId, slotIndex)`)

1. **1P 솔로 프리뷰 모드 (`playerCount === 1`)**:
   - 슬롯 0이 `['UP', 'DOWN', 'LEFT', 'RIGHT']` 4방향 전체를 소유합니다.
   - 모바일 하단 4방향 십자 D-Pad + 데스크톱 키보드(`WASD` / `ArrowKeys` / `Space`·`Enter`)가 동시 작동합니다.

2. **2P 협동 모드 (`playerCount === 2`)**:
   - 홀수 스테이지(`STAGE_1`, `STAGE_3`): `Slot 0` = `['UP', 'DOWN']`, `Slot 1` = `['LEFT', 'RIGHT']`
   - 짝수 스테이지(`STAGE_2`, `STAGE_4`): `Slot 0` = `['LEFT', 'RIGHT']`, `Slot 1` = `['UP', 'DOWN']`

3. **3P 협동 모드 (`playerCount === 3`, 스테이지별 순환 배정)**:
   - 매 스테이지마다 2방향을 담당하는 '길잡이(Dual-Key)' 슬롯이 순환하고 나머지 2명의 단일 방향키도 바뀝니다:

   | 스테이지 | Slot 0 (P1) | Slot 1 (P2) | Slot 2 (P3) |
   | :--- | :--- | :--- | :--- |
   | `STAGE_1` | `['UP', 'DOWN']` | `['LEFT']` | `['RIGHT']` |
   | `STAGE_2` | `['RIGHT']` | `['LEFT', 'UP']` | `['DOWN']` |
   | `STAGE_3` | `['DOWN']` | `['LEFT']` | `['UP', 'RIGHT']` |
   | `STAGE_4` | `['UP', 'LEFT']` | `['RIGHT']` | `['DOWN']` |

4. **4P 완전체 협동 모드 (`playerCount === 4`)**:
   - 1인 1방향 전담, 매 스테이지 시계방향 순환 (`DIRS[(slotIndex + stageIndexOffset) % 4]`):

   | 스테이지 | Slot 0 (P1) | Slot 1 (P2) | Slot 2 (P3) | Slot 3 (P4) |
   | :--- | :--- | :--- | :--- | :--- |
   | `STAGE_1` | `['UP']` | `['RIGHT']` | `['DOWN']` | `['LEFT']` |
   | `STAGE_2` | `['RIGHT']` | `['DOWN']` | `['LEFT']` | `['UP']` |
   | `STAGE_3` | `['DOWN']` | `['LEFT']` | `['UP']` | `['RIGHT']` |
   | `STAGE_4` | `['LEFT']` | `['UP']` | `['RIGHT']` | `['DOWN']` |

*(프롤로그/에필로그 등 비이동 스테이지에서는 `STAGE_1` 기준 기본 배정을 반환합니다.)*

### 3.2 연결 단절 슬롯 임시 위임 및 복귀 함수 (`getEffectiveDirections(playerCount, stageId, connectedSlots)`)
- 수련회 중 특정 조원의 스마트폰 화면이 잠겨 일시 연결 해제(`connected === false`)되더라도 나머지 조원이 게임을 멈추지 않고 진행할 수 있도록, `shared/constants.mjs`에 결정론적 위임 함수 `getEffectiveDirections(playerCount, stageId, connectedSlots)`를 제공합니다:
  1. 오름차순 정렬된 활성 슬롯 배열 `active = [...connectedSlots].sort((a, b) => a - b)`를 구합니다 (`active.length === 0`이면 빈 맵 반환).
  2. 먼저 각 슬롯 `s ∈ [0..playerCount-1]`의 기본 `getAssignedDirections(playerCount, stageId, s)`를 조회합니다.
  3. 연결된 슬롯은 자기 기본 방향을 그대로 보유하고, **연결이 끊긴 슬롯 `d`의 각 방향키는 오름차순 순서대로 `active[orphanIdx % active.length]`에게 라운드로빈 임시 위임(`fallbackDirs`)** 합니다.
  4. 끊겼던 플레이어가 `reconnectToken`으로 재접속하는 즉시 `getEffectiveDirections`가 재계산되어 원래 주인 슬롯으로 방향키가 자동 복구되며 `room_roster`가 브로드캐스트됩니다.

### 3.3 스테이지 진입 유예 서브페이즈 (`phase === 'ROLE_INTRO'`, `2.0초`)
- `STAGE_1` ~ `STAGE_4` 진입 직후 첫 **`2.0초`(`PHYSICS.ROLE_INTRO_SEC`)** 동안 시뮬레이션은 `phase = 'ROLE_INTRO'` 상태를 유지합니다.
- 이 `2.0초` 동안 플레이어들은 새로 바뀐 자신의 방향 화살표 배너(`"이번 장 나의 방향: [ ▲ 위 ]"`)를 확인하고 제자리 연습 입력만 확인하며, **Stage 2의 허기 감소(`5.5/sec`), Stage 3의 모래폭풍 타이머 및 풍압 밀림, 모든 적 순찰/충돌 판정이 일시 정지**됩니다. `2.0초` 경과 즉시 `phase = 'PLAYING'`으로 전환됩니다.

---

## 4. 스테이지별 상세 게임플레이 메커니즘 및 전환 규칙

모든 아케이드 스테이지(`STAGE_1` ~ `STAGE_4`)는 `width = 20` 타일(`320px`), `height = 60` 타일(`960px`) 수직 스크롤 탑다운 맵에서 남쪽 `spawn`(`y = 912`)에서 출발해 북쪽 `goalY`(`y = 96`)로 전진합니다.

### 4.1 PROLOGUE — 아버지의 집을 떠나다
- 4컷의 픽셀 만화(`prologue_1.png` ~ `prologue_4.png`)가 순차 표시됩니다 (`promptId: 'prologue_cut_0'..'prologue_cut_3'`). 각 컷은 방장 확인 또는 전원 동의로 다음 컷으로 넘어갑니다.
- Cut 4 직후 동시 협동 프롬프트 **`promptId: 'prologue_accept'` (`[ 유산 수락하기 ]`)** 가 활성화됩니다.
- 현재 연결된 모든 플레이어가 동의(`confirmedSlots.length >= requiredCount`)하면 자산이 **`₩ 100,000,000`** 으로 세팅되며 `STAGE_1`로 진입합니다.

### 4.2 STAGE_1 — 먼 나라의 화려한 거리 (지수 부채 공식 & 황금 왕좌 강제 파산)
- **외형**: `prodigal_rich`.
- **지수적 자산 차감 공식 (`phase === 'PLAYING'`)**:
  - `temptress`, `false_friend`, `luxury_chest`와 AABB 충돌 시(무적시간 `0.65s` 적용):
    ```javascript
    const drain = Math.round(4_500_000 * Math.pow(1.55, temptationHits));
    wealth = Math.max(0, wealth - drain);
    temptationHits += 1;
    ```
  - 6회 피격 누적 시 합계 차감액이 1억 원을 초과하여 즉시 `wealth = 0`에 도달합니다. (`luxury_chest`는 획득 즉시 `opened` 상태가 되어 재충돌하지 않으며 동일 공식 1회 발동)
- **북단 도달 불가 '황금 왕좌(`throne`)' 강제 파산 클라이맥스 (`phase === 'BANKRUPTCY_CLIMAX'`)**:
  - 플레이어가 장애물을 모두 피해 북단 레드카펫 함정선(`prodigal.y <= 176`, `THRONE_TRAP_Y`)에 진입하면 즉시 `phase = 'BANKRUPTCY_CLIMAX'`로 전환됩니다:
    1. `prodigal.y = Math.max(prodigal.y, 144)`로 왕좌(`y = 96`) 접근이 물리적으로 봉쇄됩니다.
    2. `0.35초` 간격으로 강제 추심 틱이 발생하며 위 지수 공식(`Math.round(4_500_000 * Math.pow(1.55, temptationHits))`)이 연속 적용되어 남은 자산이 `₩ 0`까지 빠르게 소진됩니다.
  - 일반 구간이든 왕좌 앞이든 `wealth === 0` 도달 시 `phase = 'BANKRUPTCY_CLIMAX'` 암전 연출(`2.4초`, 거짓 친구들의 배신 대사)이 재생된 후 자동으로 `STAGE_2`로 전환됩니다.

### 4.3 STAGE_2 — 돼지우리의 기근 (허기 속도 곡선 & 체크포인트 리셋)
- **외형**: `prodigal_ragged`.
- **허기(`hunger`) 및 속도 곡선 (`phase === 'PLAYING'`)**:
  - `ROLE_INTRO` 종료 후 `hunger`(`100` 시작)가 초당 **`5.5`**씩 감소합니다 (`hunger = Math.max(0, hunger - 5.5 * dt)`).
  - 이동 속도 배율: **`speedMultiplier = 0.38 + 0.62 * (hunger / 100)`** (`hunger = 100` → `1.00x`, `hunger = 0` → `0.38x`).
  - `hunger === 0` 상태가 `1.5초`(`STARVATION_GRACE_SEC`) 지속되면 기아 탈진으로 체크포인트 리셋이 발동합니다.
- **쥐엄나무 열매 (`carob_pod`)**: 충돌 시 **`hunger = Math.min(100, hunger + 28)`** 회복 후 비활성화되며, `8.0초` 뒤 재생성됩니다.
- **돼지(`pig`)·빚쟁이(`creditor`) 충돌 및 체크포인트 복귀**:
  - `prodigal.y <= midCheckpoint.y` 통과 시 활성 체크포인트가 `midCheckpoint`로 갱신됩니다.
  - `pig` 또는 `creditor` 충돌(또는 기아 탈진) 시 활성 체크포인트로 즉시 이동하며 `1.0초` 무적과 함께 `hunger = Math.max(hunger, 60)`이 보장됩니다.
- **클리어**: `prodigal.y <= goalY` (`96`) 도달 시 `STAGE_3`로 전환됩니다.

### 4.4 STAGE_3 — 광야의 모래폭풍과 신기루 (5초 풍향 전환 & 북단 풍압 잠금 회개)
- **외형**: `prodigal_ragged`.
- **5초 주기 전방향 모래폭풍 (`1.2s` 사전 경고)**:
  - `phase === 'PLAYING'` 동안 `5.0초` 주기로 `WIND_VECTORS_8`에서 풍향이 전환됩니다. (단위 테스트 재현성을 위해 `GameSim` 생성자는 선택적 `windSeed` / 결정론적 인덱스 시퀀스를 지원합니다.)
  - 전환 **`1.2초` 전**(`cycleElapsed >= 3.8s`)부터 스냅샷의 `stats.windWarnDir`와 `stats.windWarnSec`이 채워져 HUD에 다음 풍향 경고가 점멸합니다.
  - 매 틱 `windDir * 38 px/s`의 외력이 가해지며 지형 충돌(`collision === 1`)을 준수합니다.
- **사라지는 신기루 집 (`mirage_house`)**:
  - 플레이어와의 중심 거리가 `36px` 이하가 되면 해당 `mirage_house`가 `dissolving` 후 비활성화되고, `1.2초`간 이동 속도가 `0.70x`로 감속되며 탄식 말풍선이 출력됩니다.
- **북단 동시 회개 구역 풍압 잠금 (`phase === 'REPENTANCE_PROMPT'`)**:
  - 플레이어가 `prodigal.y <= 112`(`REPENTANCE_ZONE_Y`)에 진입하는 즉시 **`phase = 'REPENTANCE_PROMPT'`** 로 전환됩니다.
  - **중요 소프트락 방지 규칙**: `REPENTANCE_PROMPT` 진입 즉시 **모래폭풍 외력(`windPush`)이 `0`으로 정지**되고 `prodigal.y = Math.min(prodigal.y, 112)`로 위치가 고정되어, 플레이어들이 방향키에서 엄지를 떼어 확인 버튼을 누르는 동안 남풍에 밀려 프롬프트가 깜빡이거나 해제되는 현상을 원천 차단합니다.
  - 전 연결 플레이어가 `sync_confirm` (`promptId: 'stage3_repent'`, `[ 하늘과 아버지께로 돌아가기 ]`)을 완료하면 `STAGE_4`로 진입합니다.

### 4.5 STAGE_4 — 집으로 가는 길: 정죄의 그림자와 아버지의 품
- **외형**: `prodigal_ragged` → 회복 컷신에서 **`prodigal_restored`**.
- **구간별 진행**:
  1. **남단 초입 (`y > 640`)**: 성긴 `accuser_shadow` 순찰. 접촉 시 남쪽으로 `+28px` 넉백(벽 충돌 준수) + `0.35s` 경직 + 정죄 말풍선 출력.
  2. **중단 밀집로 (`272 < y <= 640`)**: 촘촘한 좌우·원형(`orbit`) 그림자 순찰 (`midCheckpoint` 통과 시 체크포인트 저장).
  3. **북단 회피 불가 포위 스턴 (`y <= 224` → `phase = 'ENCIRCLEMENT_STUN'`)**:
     - `prodigal.y <= 224` 도달 즉시 사방에 `10개`의 `accuser_shadow`가 원형 포위망을 형성하며 `prodigal.stunned = true`가 되어 `2.2초`간 이동이 완전히 봉쇄됩니다.
  4. **맨발의 아버지 질주 및 은혜의 파동 (`phase = 'FATHER_RESCUE'`)**:
     - `2.2초` 경과 즉시 북단 대문(`x = 160, y = 88`)에서 맨발의 `father` 엔티티가 스폰되어 `148 px/s` 속도로 탕자에게 달려 내려옵니다.
     - 아버지가 탕자에게 닿는 즉시 황금빛 `shockwave` 반경 `r`이 `0`에서 `260px`까지 빠르게 퍼져 나가며 반경 내 모든 `accuser_shadow`를 영구 소멸시킵니다.
  5. **회복 컷신 (`phase = 'RESTORATION_CUTSCENE'`, `3.2초`)**:
     - 탕자 스프라이트가 `prodigal_restored`로 교체되고 아버지의 회복 선언 대사가 출력된 뒤 대문 안 잔칫상(`banquet_table`) 앞으로 함께 걸어 들어가며 `EPILOGUE`로 전환됩니다.

### 4.6 EPILOGUE & COMPLETE
- **EPILOGUE**: 4컷 만화(`epilogue_1..4.png`, `promptId: 'epilogue_cut_0'..'epilogue_cut_3'`) 감상 후 마지막 확인(`promptId: 'epilogue_complete'`, `[ 공동체 나눔 카드로 이동 ]`) 시 `COMPLETE` 단계 및 `roomState = 'COMPLETE'`로 전환되며 `game_complete` 메시지가 전송됩니다.

---

## 5. WebSocket 실시간 프로토콜 및 재접속 하이드레이션 (`shared/protocol.mjs`)

### 5.1 클라이언트 → 서버 (`C2S`) 메시지 계약

| `type` | 페이로드 스키마 | 설명 |
| :--- | :--- | :--- |
| `create_room` | `{ nickname: string, solo?: boolean, debugStage?: string, windSeed?: number }` | 새 방 생성 (`roomState: 'LOBBY'`). `solo: true`면 1P 모드; `debugStage` 지정 시 시작 스테이지 오버라이드 |
| `join_room` | `{ roomCode: string, nickname: string, reconnectToken?: string }` | 대기실 입장 또는 진행 중/완료 방 재접속 (`reconnectToken` 일치 시 `ALREADY_STARTED` 예외 허용) |
| `leave_room` | `{}` | 명시적 방 퇴장 (`[ 새 방으로 다시 플레이 ]` 클릭 시 호출 후 클라이언트 `sessionStorage` 토큰 삭제) |
| `start_game` | `{ debugStage?: string, windSeed?: number }` | 방장(`hostSlot`)이 게임 시작 요청 (`solo`는 1인, 협동은 2~4인; QA용 `debugStage`·`windSeed` 지원) |
| `input_state` | `{ seq: number, dirs: { UP?: boolean, DOWN?: boolean, LEFT?: boolean, RIGHT?: boolean } }` | 멀티터치/키 입력 상태 전송 (서버는 `getEffectiveDirections`로 허용된 방향만 반영) |
| `sync_confirm` | `{ promptId: string }` | `PROMPT_IDS`에 정의된 협동 확인/컷 넘김 동의 |
| `ping` | `{ clientTs: number }` | 5초 주기 하트비트 |

### 5.2 서버 → 클라이언트 (`S2C`) 메시지 계약

| `type` | 페이로드 스키마 | 설명 |
| :--- | :--- | :--- |
| `room_joined` | `{ roomCode, roomState, playerId, slotIndex, hostSlot, reconnectToken, solo, stage, players }` | 입장/재접속 완료 응답 (`roomState: 'LOBBY' \| 'PLAYING' \| 'COMPLETE'`) |
| `room_roster` | `{ roomCode, roomState, hostSlot, solo, stage, players: [{ slotIndex, nickname, connected, assignedDirs, effectiveDirs }] }` | 참가자 입퇴장, 연결 끊김/복귀, 방장 승계, 방향 위임 변경 시 전체 브로드캐스트 |
| `stage_init` | `{ stage, phase, stageTitle, mapId, assignedDirsBySlot, effectiveDirsBySlot, initialStats }` | `STAGE_1..4` 진입 시(및 중도 재접속 클라이언트에게 개별 전송) 맵 및 역할 초기화 |
| `state_snapshot` | `{ tick, stage, phase, prodigal: { x, y, vx, vy, facing, anim, spriteKey, invuln, stunned }, activeDirs, stats: { wealth?, temptationHits?, hunger?, speedMul?, windDir?, windWarnDir?, windWarnSec? }, entities: [{ id, type, x, y, facing?, state? }], shockwave?: { x, y, r } }` | `STAGE_1..4` 진행 중 **20Hz(`50ms`)** 브로드캐스트 (`phase`는 `SIM_PHASES` 값 중 하나) |
| `narrative_event` | `{ eventKey, speaker, text, durationMs, promptId?, confirmedSlots?: number[], requiredCount?: number }` | 말풍선, 강제 파산 알림, `stage3_repent` 프롬프트 및 실시간 동의 현황 |
| `comic_state` | `{ sequence: 'PROLOGUE' \| 'EPILOGUE', cutIndex: 0\|1\|2\|3, promptId, promptActive: boolean, confirmedSlots: number[], requiredCount: number }` | 프롤로그/에필로그 만화 컷 및 버튼 동의 현황 |
| `game_complete` | `{ summary: { roomCode, durationSec, totalTemptations, carobsEaten, shadowHits, playerNicknames } }` | `COMPLETE` 화면 및 공동체 나눔 카드 데이터 |
| `error` | `{ code: 'ROOM_NOT_FOUND' \| 'ROOM_FULL' \| 'ALREADY_STARTED' \| 'NOT_HOST' \| 'MIN_PLAYERS' \| 'RATE_LIMITED' \| 'INVALID_PAYLOAD', message: string }` | 한국어 안내 메시지 포함 에러 |
| `pong` | `{ clientTs: number, serverTs: number }` | 하트비트 응답 |

### 5.3 중도 재접속 하이드레이션, 방장 승계, 퇴장 규칙
1. **`ALREADY_STARTED` 판정과 재접속 하이드레이션**:
   - `roomState !== 'LOBBY'`인 방에 유효한 `reconnectToken` **없이** 신규 참가자가 `join_room`을 보내면 `error: { code: 'ALREADY_STARTED' }`로 거절합니다.
   - 반면 기존 슬롯의 `reconnectToken`과 일치하는 `join_room`은 언제든 수락하며, 해당 소켓에 즉시 순서대로 상태를 하이드레이션합니다:
     - 공통: `room_joined` → 전체 `room_roster` 브로드캐스트
     - 현재 `stage`가 `PROLOGUE` / `EPILOGUE`인 경우: 현재 `comic_state` 즉시 전송
     - 현재 `stage`가 `STAGE_1..STAGE_4`인 경우: 현재 `stage_init` + 최신 `state_snapshot` + 활성 프롬프트(`REPENTANCE_PROMPT` 등)가 있으면 해당 `narrative_event` 즉시 전송
     - 현재 `stage`가 `COMPLETE`인 경우: `game_complete` 즉시 전송
2. **자동 방장 승계 (`hostSlot` Migration)**:
   - 현재 `hostSlot` 플레이어의 연결이 끊기면(`connected = false`), 서버는 즉시 연결 중인 슬롯 중 가장 작은 `slotIndex`(`Math.min(...connectedSlots)`)로 `hostSlot`을 자동 승계하고 `room_roster`를 브로드캐스트하여 로비 시작이나 컷 진행이 막히지 않게 합니다.
3. **명시적 방 나가기 (`leave_room`)**:
   - `COMPLETE` 화면에서 `[ 새 방으로 다시 플레이 ]` 또는 `[ 1인 프리뷰로 다시 보기 ]`를 누르면 클라이언트는 `leave_room` 전송 후 `sessionStorage.removeItem(...)`을 수행하여 이전 방으로 자동 재접속되는 현상을 방지합니다.

---

## 6. 모바일 실브라우저(`100dvh`) 세로 화면 UX 및 멀티터치 명세

모바일 Safari, Chrome, 카카오톡 인앱 브라우저 등 주소창/하단 툴바가 차지하는 실제 가용 뷰포트(`360x660` ~ `390x844` CSS px)에서도 **세로 스크롤이나 잘림(`clipping`)이 절대 발생하지 않도록** `100dvh` 기반 탄력적 플렉스 레이아웃을 적용합니다.

### 6.1 `100dvh` 무스크롤 반응형 레이아웃 규칙
- 최상위 컨테이너 `#app`:
  ```css
  height: 100dvh;
  max-height: 100dvh;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  ```
- **영역별 탄력 높이 배분 (`360x660` 소형 인앱 뷰포트 ~ `390x844` 풀 뷰포트 모두 수용)**:
  1. **상단 헤더 & 게이지 바** (`flex: 0 0 auto`, `clamp(52px, 8.5dvh, 76px)`): 방 코드, 스테이지명, 자산/허기/모래폭풍 사전 경고 표시.
  2. **중앙 픽셀 캔버스 래퍼** (`flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center;`): 내부 `<canvas width="320" height="288">`가 `max-width: 100%; max-height: 100%; aspect-ratio: 10 / 9; image-rendering: pixelated;`로 비율 손실 및 깨짐 없이 자동 스케일링됩니다.
  3. **내러티브 말풍선 스트립** (`flex: 0 0 auto`, `clamp(40px, 6.5dvh, 54px)`): 캔버스를 가리지 않는 고정 대사 창.
  4. **하단 컨트롤러 & 협동 프롬프트 독(Dock)** (`flex: 0 0 auto`, `clamp(168px, 28dvh, 240px)`):
     - 팀원 실시간 입력 나침반 LED `[▲][◀][▼][▶]` 표시줄 포함.
     - 일반 주행 시: 인원/배정 키 수에 맞춘 대형 아케이드 방향 패드 (`1키: 최대 156x140px`, `2키: 좌우 분할 각 144x128px`, `4키 솔로: 십자 D-Pad`).
     - **협동 확인 프롬프트 활성화 시 (`prologue_accept`, `stage3_repent`, 만화 다음 컷)**: 방향 패드와 겹치지 않도록 컨트롤러 독 전면에 고대비 협동 확인 패널이 전환 표시되며, 실시간 동의 인원 배지(예: **`[ 하늘과 아버지께로 돌아가기 (2 / 3명 준비됨) ]`**)와 슬롯별 체크 표시가 렌더링됩니다.

### 6.2 `pointerId` 기반 멀티터치 입력 추적 (두 엄지 동시 입력 보장)
- 1P 솔로 모드(대각선 이동) 및 2P/3P 2방향 담당 슬롯(`['LEFT', 'UP']`, `['UP', 'RIGHT']` 등), 그리고 위임받은 다중 키 슬롯에서 **두 엄지로 두 방향 버튼을 동시에 누르다 한쪽 엄지만 떼었을 때 다른 쪽 입력이 끊기지 않도록** `MouseEvent`/`TouchEvent` 혼용 대신 통합 `PointerEvent` 맵으로 구현합니다:
  - `activePointers = new Map()` (`pointerId -> direction | null`) 유지.
  - 각 버튼 또는 패드 컨테이너의 `pointerdown`, `pointermove`에서 해당 포인터 좌표의 `data-dir`을 판별해 `activePointers.set(e.pointerId, dir)` 갱신.
  - `pointerup`, `pointercancel`, `lostpointercapture`에서는 **오직 해당 `e.pointerId`만 `activePointers.delete(e.pointerId)`** 수행 후, 남아 있는 모든 활성 포인터들의 방향 합집합으로 `{ UP, DOWN, LEFT, RIGHT }` 상태를 재계산하여 변경 시에만 `input_state`를 송신합니다.
  - `visibilitychange`(`document.hidden`) 및 `window.blur` 시에는 `activePointers.clear()` 후 전체 `false` 상태를 즉시 전송합니다.

---

## 7. 200인(60룸) 확장성 설계 및 QA 관측 훅 (Observability Hooks)

### 7.1 고성능 단일 프로세스 서버 아키텍처
1. **인메모리 정적 에셋 프리로드**: 기동 시 `public/` 에셋을 메모리에 캐싱(`ETag`, `Cache-Control: public, max-age=3600`)하여 200명 동시 QR 접속 시 디스크 I/O 병목을 원천 제거합니다.
2. **단일 글로벌 30Hz 루프 & 룸당 1회 JSON 직렬화**:
   - 단일 마스터 타이머가 활성 룸을 순회하며 시뮬레이션 틱 지연을 상시 계측(`tickDriftP99Ms`)합니다.
   - `20Hz` 브로드캐스트 시 룸당 `JSON.stringify`를 **단 1회** 호출하고 `ws.bufferedAmount < 65536`인 열린 소켓들에 공유 문자열을 전송합니다 (`perMessageDeflate: false`).
3. **룸 수명주기 및 보호 제한**: `MAX_ROOMS = 80`, 소켓당 초당 `60` 메시지 속도 제한, 미시작 대기실 `15분` 만료, 전원 이탈 방 `90초` 재접속 유예 후 회수, 완료 방 `5분` 후 회수.

### 7.2 QA 자동화 및 부하 테스트 전용 관측 훅
1. **서버 헬스 및 부하 지표 엔드포인트 (`GET /healthz`)**:
   - `200 OK` (`application/json`)로 아래 실시간 지표를 반환하여 `scripts/load-test-200p.mjs`가 서버 건전성을 검증할 수 있게 합니다:
     ```json
     {
       "ok": true,
       "activeRooms": 60,
       "connectedClients": 200,
       "tickDriftP99Ms": 2.4,
       "rssMB": 94.2,
       "uptimeSec": 128
     }
     ```
2. **클라이언트 읽기 전용 디버그 상태 (`window.__GAME_STATE__`)**:
   - Playwright E2E 테스트 및 스크린샷 캡처 스크립트가 DOM 텍스트 파싱에 의존하지 않고 정확한 시점을 대기할 수 있도록 클라이언트 전역에 읽기 전용 스냅샷 객체를 매 프레임/이벤트마다 갱신합니다:
     ```javascript
     window.__GAME_STATE__ = {
       roomCode, roomState, stage, phase,
       slotIndex, hostSlot, assignedDirs, effectiveDirs,
       prodigal, stats, activePromptId, confirmedSlots, requiredCount,
       lastTick, connectedCount
     };
     ```
3. **스테이지 점프 및 결정론적 시드 (`debugStage`, `windSeed`)**:
   - 1P 솔로(`create_room`)뿐 아니라 2~4P 멀티탭 협동 방(`start_game`)에서도 `{ debugStage: 'STAGE_3', windSeed: 42 }`를 전달하면 즉시 해당 스테이지부터 시작하며, URL 쿼리(`?solo=1&debugStage=STAGE_4`)로 진입 시 원클릭 프리뷰가 가능하도록 지원합니다.
