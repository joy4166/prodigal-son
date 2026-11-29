# Way Back Home (돌아온 탕자: 함께 집으로) — MASTER PLAN v4.0

> **문서 버전**: Phase V4-1 (v4.0 Youth Retreat UX Simplification, 4-Chapter Role Schedule, Educational Map Diet & Stage 2 Mercy)  
> **문서 이력 요약**: v1.0(4스테이지 프로토타입) → v2.1(8개 `48x48` 2D 맵·28종 스프라이트·별밤 엔딩) → v3.1(3단 태블릿 반응형·`slotInputs`·줄다리기·38종 스프라이트·96그림자 황금 빛길·듀얼 리더보드) → **v4.0(초6~중1 눈높이 3초 무독해 로비·단일 초점 인게임 HUD·바닥 황금 발자국·4챕터 역할 순환·성경 중심 맵 다이어트·Stage 2 자비 보정)**  
> **장르**: 2~4인 실시간 협동 2D 스크롤 탑다운 NDS 픽셀 웹 아케이드 (+ 1인 연습 & 프로젝터 실시간 랭킹 대시보드)  
> **목표 플레이타임**: **8~11분** (서툰 초6~중1 4인 협동 조 기준 완주율 **100%**, 8개 서브스테이지 합산 Grid-BFS `≥ 9,600 px`)  
> **대상 환경**: 150~200명 청소년·청년 수련회 (동시 60룸 / 200 세션, 스마트폰 `360x660`~`430x932` · 태블릿 세로 `768x1024` · 태블릿 가로 `1024x768` · 게임패드 · `/?dashboard=1`)  
> **성경 본문**: 누가복음 15장 11~32절 (돌아온 둘째 아들과 문밖에 선 맏아들)

---

## 1. v4.0 4대 핵심 개편 사항 (초6~중1 수련회 실전 최적화)

1. **로비 4모드 점진적 공개 (`#lobby-entry-panel[data-entry-mode]`) — 3초 무독해 직관성**:
   - 설명문을 읽지 않는 초6 남학생(`tester-minjun`)과 QR로 급히 합류하는 지각 조원(`tester-jiho`)이 **3초 안에 누를 버튼 1~2개만 보고 즉시 진입**하도록 첫 화면 입력칸과 설명문을 전면 숨기고 `home` / `create` / `join` / `invite` 4개 모드로 분리합니다.
2. **인게임 단일 초점 UX & 바닥 황금 발자국 길 안내 (`tester-seoyeon`)**:
   - 아케이드 플레이(`STAGE_1_1..STAGE_4_2`) 중 하단 중복 해설창(`#narrative-dock`)을 완전히 숨기고(`PROLOGUE`/`EPILOGUE` 만화에서만 표시), 상단 **1줄 행동 배너(`#hud-goal-banner`, `≤ 16자`)** + 월드 바닥에 그려지는 **황금 발자국/화살표(`2~14타일` 앞 BFS 경로)** + 목표 지점 황금 링으로 길치 초보자도 1초의 망설임 없이 길을 찾게 합니다.
   - 미션 브리핑(`#stage-briefing-overlay`)에서 영어 `"MISSION BRIEFING"`을 삭제하고, **거대한 내 담당 화살표** + **장 전환 상태 배지(`이번 장 내 화살표` / `새 장 시작! 화살표가 바뀌었어요!` / `화살표 그대로! 바로 이어갑니다!`)** + **단문 1줄 목표·팁(`≤ 18자`)** + **`출발하기!`** 버튼으로 압축합니다.
3. **4챕터 단위 Fisher-Yates 역할 스케줄 (`computeStageRoleSchedule`)**:
   - 세부 스테이지(`1-1 → 1-2`)마다 방향키가 바뀌어 아이들이 헷갈리지 않도록, **같은 장 안에서는 방향키를 100% 동일하게 유지(`1-1 == 1-2`, `2-1 == 2-2`, `3-1 == 3-2`, `4-1 == 4-2`)** 하고 **큰 장(1 → 2 → 3 → 4장)이 바뀔 때만 중복 없이 총 4회 결정론적 셔플**합니다 (`schedule.length === 8` 유지).
4. **성경 교육 중심 맵 다이어트 & Stage 2 데스 스파이럴 원천 차단 (`tester-haeun`)**:
   - 코드(`ENTITY_HITBOXES` 35종·38종 스프라이트·시뮬레이션 핸들러)는 하위 호환을 위해 100% 보존하되, 실제 8개 라이브 맵 JSON(`stage1_1..4_2.json`)에서는 성경 비유와 무관한 번잡한 오락실 기믹 10종(`bouncer_guard`, `hay_shelter`, `timed_switch`, `timed_gate`, `rolling_barrel`, `crumble_tile`, `trap_ambush`, `sand_whirlwind`, `slippery_zone`, `current_stream`)을 전면 제거합니다!
   - 모든 복도를 **`4~5타일(64~80px)` 광폭 통로**로 넓히고 맵당 `1,150~1,650px`(합산 `≥ 9,600px`)의 깔끔한 12~16노드 굴곡 길로 다듬어 8~11분 플레이타임을 맞추며, Stage 2 주 경로 위에 **`10~12개`의 `carob_pod`(최소 8개 본선 도로 직접 배치)** + 대폭 완화된 허기·추심원 밸런스 + **재시도 누적 자비 시스템(`stageRetries`)** 을 적용해 서툰 4인 조 20팀 시뮬레이션(`scripts/playtest-4kids-sim.mjs`) **20/20(100%) 무막힘 완주**를 보장합니다.

---

## 2. 로비 4모드 점진적 공개 명세 (`#lobby-entry-panel[data-entry-mode]`)

첫 화면에 입력창 여러 개와 버튼 4개가 한꺼번에 뜨는 구조를 폐기하고, `#lobby-entry-panel`의 `data-entry-mode` 속성에 따라 필요한 요소만 노출합니다:

| `data-entry-mode` | 진입 조건 | 화면에 표시되는 유일한 요소 (나머지 전부 `hidden`) |
| :--- | :--- | :--- |
| **`home`** *(기본)* | 일반 `/` 접속 | 1) 로고(`way_back_home_logo.png`) + 타이틀 `돌아온 탕자: 함께 집으로`<br>2) **초대형 버튼 2개만 중앙 배치**:<br>  • `#btn-mode-create` (황금 대형): **`방 만들기`** (부제: `조장이 방을 열어요`)<br>  • `#btn-mode-join` (진홍 대형): **`방 입장하기`** (부제: `4자리 코드 입력`)<br>3) 하단 작고 깔끔한 보조 줄: `#btn-start-solo`(`혼자 연습`) · `#btn-open-leaderboard`(`랭킹 보기`)<br>*(입력창, 방 코드 칸, 긴 안내 문구 전부 숨김!)* |
| **`create`** | `#btn-mode-create` 클릭 | 1) 상단 제목 `방 만들기` + `#btn-entry-back`(`뒤로`)<br>2) `#nickname-input`(`내 이름`, `placeholder="예: 민준"`)<br>3) `#team-name-input`(`우리 팀 이름`, `placeholder="예: 다윗1조"`)<br>4) 거대한 황금 버튼 `#btn-create-coop`: **`방 열기!`** |
| **`join`** | `#btn-mode-join` 클릭 | 1) 상단 제목 `코드로 입장하기` + `#btn-entry-back`(`뒤로`)<br>2) `#nickname-input`(`내 이름`, `placeholder="예: 지호"`)<br>3) 큼직한 `#room-code-input`(`4자리 방 코드`, `placeholder="ABCD"`)<br>4) 거대한 황금 버튼 `#btn-join-room`: **`입장하기!`** |
| **`invite`** | QR 스캔 `/?room=XXXX` | 1) `#invite-callout`: **`초대받은 방 [XXXX]`** 배지<br>2) `#nickname-input`(`내 이름`, `placeholder="예: 지호"`)<br>3) **단 하나의 초대형 황금 버튼 `#btn-join-room`**: **`[XXXX] 방 바로 입장하기!`**<br>4) 하단 작은 텍스트 버튼 `#btn-entry-back`: **`다른 방 찾기`** (클릭 시 `?room=` 해제 후 `home` 전환)<br>*(방 만들기·팀 이름·코드 입력칸·혼자 연습·랭킹 버튼 100% 숨김!)* |

- **대기실(`#lobby-wait-panel`) 무스크롤 & 화살표 강조**: `360×660` 소형 스마트폰에서도 스크롤(`0px`) 없이 한눈에 들어오도록 장황한 `#lobby-status-hint` 문장을 숨기고, 조원 목록 내 슬롯(`.is-me`)의 담당 화살표 칩을 큼직한 고대비 황금 배지로 강조하며, 하단 버튼 하나에 **`출발하기! (N인)`** (미달 시 `친구 기다리는 중 (1/2명)`)으로 상태와 행동을 통합 표시합니다.

---

## 3. 인게임 단일 초점 UX · 브리핑 압축 & 바닥 황금 발자국 명세

### 3.1 중복 대사창 제거 (`#narrative-dock` vs `#world-speech-bubble`) & 레이아웃 연동
- **`#narrative-dock` 숨김 및 아이패드 가로(`1024×768`) 확장**: `STAGE_1_1` ~ `STAGE_4_2` (`ARCADE_STAGES` 전 서브페이즈) 동안 **`#narrative-dock`은 `hidden = true`로 완전히 숨깁니다!** (`PROLOGUE`/`EPILOGUE` 만화에서만 표시). 이때 `TABLET_LANDSCAPE` (`1024×768`) 우측 열에서 빈 그리드 행이 남지 않도록 `#narrative-dock[hidden]`일 때 `.nds-lower-screen`이 우측 열 전체(`grid-row: 2 / 4`)를 꽉 채우며, **기존 v3.1의 가로 모드 `.world-speech-bubble` 숨김 처리를 해제하여 전 뷰포트에서 단일 `#world-speech-bubble`이 선명하게 표시**됩니다.
- **`#world-speech-bubble` 무겹침 3원칙**:
  1. **일반 `PLAYING` 중 황금 발자국 보호**: 말풍선이 진행 방향 바닥의 황금 발자국을 절대 가리지 않도록 **선행 황금 발자국 벡터의 반대쪽 수직 방향**(발자국이 아래 `DOWN`으로 향하면 캐릭터 위쪽, 위 `UP`으로 향하면 캐릭터 아래쪽)에 배치합니다.
  2. **`ENCIRCLEMENT_STUN` 죄책감 알약 충돌 차단**: 클라이맥스 포위 암전 중 `#world-speech-bubble`은 `.canvas-bezel` 하단(`bottom: 6~8px`)에 고정하고, 8개 외곽 `.guilt-tag-pill`의 수직 정규화 좌표를 **`ny <= 0.72`로 상한 클램핑**하여 말풍선과 죄책감 알약이 `0px`도 겹치지 않게 합니다.
  3. **기타 클라이맥스(`BANKRUPTCY_CLIMAX`, `STAGE2_MIRAGE_CLIMAX`, `FATHER_RESCUE`, `RESTORATION_CUTSCENE`)**: `.canvas-bezel` 하단 안전 슬롯(`bottom: 8px`)에 컴팩트하게 고정하여 중앙의 왕좌 스포트라이트, 손 흔드는 아버지, 황금 빛길 포옹을 가리지 않습니다.

### 3.2 엄격한 2줄 상단 HUD 지오메트리 (`.nds-top-hud` + `#hud-goal-banner`)
`360×660` 소형 화면에서 캔버스 높이를 갉아먹지 않도록 `.nds-top-hud`는 **정확히 컴팩트 2행(2-Row)** 구조로 고정합니다:
- **Row 1 (행동 지시 행)**: 짧은 장 배지(`1-1장`..`4-2장`) + 굵은 황금 다크 알약 **`#hud-goal-banner` (공백 포함 `≤ 16자`, `360px` 폭에서 말줄임표 잘림 `0건` 필수!)** + 우측 `[음향]` / `[나가기]` 버튼.
- **Row 2 (핵심 상태 행)**: `16×16` 픽셀 아이콘 + 핵심 스탯 1개(`₩ 100,000,000` / `허기 84%` / `◀ 서풍` / `죄책감 24%`) + 넓은 `#hud-meter-track` 게이지 바.
- **불필요한 배지 숨김**: 인게임 `#hud-room-badge`, 보조 기술 수치(`속도 %`, `진행 %`), 하단 중복 `#team-online-pill`(`N명 연결`)은 모두 숨깁니다.

### 3.3 상하 2분할 무중복 브리핑 계층 (`#stage-briefing-overlay` + `#sync-prompt-panel`)
NDS 상단 화면(`.canvas-bezel` 내부 `#stage-briefing-overlay`)과 하단/우측 독(`#sync-prompt-panel`)에 안내 문구가 이중으로 쌓이지 않도록 역할을 명확히 분리합니다:
1. **상단 `.canvas-bezel > #stage-briefing-overlay` 표시 요소 (버튼 및 중복 힌트 없음)**:
   - 영문 `"MISSION BRIEFING"` 완전 삭제.
   - 상단 장 전환 상태 배지(`#briefing-role-status`): `이번 장 내 화살표` (`1-1`/1인) / **`새 장 시작! 화살표가 바뀌었어요!`** (`2-1`, `3-1`, `4-1`) / **`화살표 그대로! 바로 이어갑니다!`** (`1-2`, `2-2`, `3-2`, `4-2`).
   - 정중앙 초대형 **`#briefing-my-arrows`** (`≥ 44~52px` 대형 픽셀 화살표 배지).
   - 단문 1줄 `[목표]` (`#briefing-objective`, `≤ 18자`) + 1줄 `[팁]` (`#briefing-warning`, `≤ 18자`).
2. **하단/우측 `.nds-lower-screen > #sync-prompt-panel` 표시 요소 (`STAGE_BRIEFING_CONFIRM` 시)**:
   - 장황한 `#sync-prompt-hint` 설명 문장을 **`hidden` 처리**하고, **컴팩트 조원 준비 칩(`#sync-slot-checks`) + 초대형 황금 버튼 `#btn-sync-confirm` (`출발하기!`, 탭 후 `준비 완료! 친구 대기 중 (1/N)`)** 만 깔끔하게 렌더링합니다.

### 3.4 바닥 교차 황금 발자국 & 목표/열매 하이라이트 (In-World Golden Footprints)
- `WorldRenderer`는 `phase === 'PLAYING'` 동안 현재 플레이어 타일 `(tx, ty)`에서 활성 목표(`waypoint`: 미작동 `switch_plate` → `midCheckpoint` → `midCheckpoint2` → `goal`)까지의 `48x48` 타일 Grid-BFS 경로를 캐시(플레이어 타일 또는 `waypoint` 변경 시에만 재계산, `< 0.15ms`)합니다.
- **컨베이어 벨트 오인 방지 발자국 디자인**: 연속된 모든 타일에 화살표를 빽빽이 찍지 않고, 플레이어 앞 **`2번째~14번째 BFS 타일` 구간에 `24px` 간격(`6~8개` 마커)의 좌우 교차 픽셀 발자국(`5×7 px`) 또는 미니 가이드 도트(`#FFF099` 코어 + `#F7C844` 몸체 + `#D48E24` 음영 + `#1E1619` `1px` 셀아웃 외곽선, `6Hz` 순차 밝기 파동)** 를 바닥 레이어에 그립니다.
- 활성 `waypoint` 바닥에는 **맥동하는 황금 목표 링(`r = 16~22px`)** 을, Stage 2의 활성 `carob_pod` 바닥에는 **맥동하는 연두·황금 픽셀 링(`r = 10px`, `#B8D474` / `#FFF099`)** 을 그려 어두운 진흙 바닥 위에서도 열매가 한눈에 띄게 합니다.

---

## 4. 공유 상수 · 4챕터 역할 스케줄 & 밸런스 명세 (`shared/constants.mjs`)

### 4.1 4챕터 단위 Fisher-Yates 역할 스케줄 (`computeStageRoleSchedule`)
- `ARCADE_STAGES` 8개(`0..7`)를 2개씩 묶어 **4개 챕터(`chapterIdx = Math.floor(rotIdx / 2)`, `0..3`)** 단위로 Fisher-Yates 셔플을 수행합니다:
  - `Chapter 0`: `schedule[0]` (`STAGE_1_1`) === `schedule[1]` (`STAGE_1_2`) — 로비 `previewDirsBySlot`과 `100%` 일치!
  - `Chapter 1`: `schedule[2]` (`STAGE_2_1`) === `schedule[3]` (`STAGE_2_2`) — `Chapter 0`과 동일 집합 배정 거부 후 재추첨!
  - `Chapter 2`: `schedule[4]` (`STAGE_3_1`) === `schedule[5]` (`STAGE_3_2`) — `Chapter 1`과 동일 집합 배정 거부 후 재추첨!
  - `Chapter 3`: `schedule[6]` (`STAGE_4_1`) === `schedule[7]` (`STAGE_4_2`) — `Chapter 2`와 동일 집합 배정 거부 후 재추첨!
- 반환 배열 길이는 기존과 동일하게 `8` (`schedule[0..7]`)이며, 2P(6종 모든 2키 부분집합 균등), 3P(`dualSlot` 무작위 + 2키 무작위), 4P(24종 1인 1키 순열 무작위), 단절 시 `getEffectiveDirections` 임시 위임 규칙은 그대로 유지합니다.

### 4.2 수련회 맞춤 난이도 리밸런스 및 Stage 2 자비 보정 (`STAGE_CONFIG`)
*(35종 `ENTITY_HITBOXES`, `DIR_BIT`, `SPLIT_PAD_ORDER`, `SIM_PHASES`, `FX_EVENTS`, `withSubjectParticle` 숫자 받침 규칙, 3단 태블릿/패드 반응형 레이아웃, `LeaderboardStore` 명세는 v3.1과 100% 동일하게 유지합니다.)*

```javascript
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

// STAGE_CONFIG 핵심 변경 수치 (v3.1 대비 완화)
export const STAGE_2_V4_BALANCE = Object.freeze({
  INITIAL_HUNGER: 100,
  MAX_HUNGER: 100,
  HUNGER_DRAIN_PER_SEC: 2.6,            // [v4 완화] 5.5 -> 2.6/s (열매 없이도 ~38초 생존)
  MIN_SPEED_FACTOR: 0.72,               // [v4 완화] 0.38 -> 0.72 (배고파도 최소 72% = 60.5 px/s 보장!)
  MAX_SPEED_DELTA: 0.28,
  CAROB_RESTORE: 36,                    // [v4 상향] 28 -> +36 회복
  CAROB_RESPAWN_SEC: 6.0,               // 6.0초마다 빠른 재생성
  STARVATION_GRACE_SEC: 2.0,
  RESPAWN_INVULN_SEC: 1.5,
  PIG_LAUNCH_DIST_PX: 52,
  PIG_LAUNCH_DURATION_SEC: 0.50,
  PIG_LAUNCH_HUNGER_PENALTY: 6,         // [v4 완화] 12 -> -6 허기
  PURSUER_SPAWN_DELAY_SEC: 4.0,         // [v4 완화] 출발/리스폰 후 4.0초 여유 뒤 추심원 등장
  PURSUER_SPEED: 40,                    // [v4 완화] 55 -> 40 px/s (최저 속도 플레이어보다 항상 느림!)
  PURSUER_PIG_HIT_PAUSE_SEC: 1.2,
  MERCY_DRAIN_STEP: 0.4,                // 재시도(stageRetries) 1회당 허기 감소량 -0.4/s 완화 (하한 1.4/s)
  MERCY_PURSUER_SPEED_STEP: 5,          // 재시도 1회당 추심원 속도 -5 px/s 감속 (하한 26 px/s)
  MERCY_PURSUER_DELAY_STEP_SEC: 1.5,    // 재시도 1회당 추심원 재등장 유예 +1.5s 추가
  MERCY_DISABLE_PURSUER_RETRIES: 3,     // 동일 서브스테이지 3회 이상 리셋 시 추심원 스폰 중지(100% 완주 보장!)
});

export const STAGE_3_V4_BALANCE = Object.freeze({
  SANDSTORM_PERIOD_SEC: 5.0,
  SANDSTORM_WARN_SEC: 1.2,
  SANDSTORM_PUSH_SPEED: 24,             // [v4 완화] 35 -> 24 px/s 부드러운 광야 바람
  CACTUS_KNOCKBACK_PX: 32,
  CACTUS_STAGGER_SEC: 0.24,
});
```

### 4.3 성경 교육 중심 8개 라이브 맵 구성 및 금지 기믹 목록 (`public/assets/maps/stage1_1..4_2.json`)
- **라이브 맵 배치 전면 금지 기믹 (10종 — 코드 핸들러만 하위 호환 유지, 맵 JSON `placements` 및 `zones`에서 `0개` 강제)**:
  `bouncer_guard`, `hay_shelter`, `timed_switch`, `timed_gate`, `rolling_barrel`, `crumble_tile`, `trap_ambush`, `sand_whirlwind`, `slippery_zone`, `current_stream` (`zones: []`, `whirlwindDropZones` 미사용).
- **라이브 맵 성경 핵심 구성**:
  1. **`STAGE_1_1`, `STAGE_1_2` (먼 나라의 연회와 탕진)**: `4~5타일` 카펫 대로, `switch_plate → gate_door` 1쌍, `false_friend`(`leech_chase`), 단정한 복장의 `temptress`·`party_dancer`, `wine_table`·`feast_cart`·`luxury_chest`, `1-2` 북단 `throne`(`BANKRUPTCY_CLIMAX`).
  2. **`STAGE_2_1`, `STAGE_2_2` (돼지우리의 굶주림과 쥐엄열매)**: `4~5타일` 진흙탕 길 + 양방향 순환 루프, `switch_plate → gate_door` 1쌍, **맵당 `10~12개` `carob_pod`(최소 8개 주 경로 중앙선 배치 + 2~4개 양방향 루프 배치, `carobLoopVerified: true`)**, 완만한 `pig` 순찰, `pursuer_creditor`(`40 px/s` + `stageRetries` 자비 보정), `2-2` 북단 손 흔드는 `father` + `mirage_house`(`STAGE2_MIRAGE_CLIMAX`, `cp2ToGoalPx >= 240px`).
  3. **`STAGE_3_1`, `STAGE_3_2` (광야 바람과 거짓 신기루, 회개)**: `4~5타일` 사암 협곡, `switch_plate → gate_door` 1쌍, `24 px/s` 모래바람 + 바위 그늘, 가장자리 `cactus` 클러스터(중앙 최소 `3타일 48px` 안전 통로 확보!), `3-2` 오아시스 옆길 4종 향수 신기루(`mirage_room`, `mirage_food`, `mirage_smile`, `mirage_house`) + 회개의 제단(`REPENTANCE_PROMPT`).
  4. **`STAGE_4_1`, `STAGE_4_2` (죄책감 어둠을 씻는 기억의 등불과 아버지의 품)**: `4~5타일` 귀향길, `switch_plate → gate_door` 1쌍, `accuser_shadow`, `guilt_echo`(`demand`·`squander`), 주 경로 옆 바로 닿기 쉬운 `memory_lantern` 성소 4곳(`-50` 죄책감 정화), `4-2` 북단 마당 **96그림자 암전 → `56px` 수직 황금 은혜의 빛길(`GRACE_PATH_CLEAVE`) → 새벽 노을 포옹(`DAWN_EMBRACE`) → `12.0s` 회복 컷신**.

---

## 5. 프로토콜 · `window.__GAME_STATE__` v4.0 확장 및 서툰 4인 조 검증 (`playtest-4kids-sim.mjs`)

1. **추가 노출 상태 (`state_snapshot` & `window.__GAME_STATE__`)**:
   - `entryMode`: `'home' | 'create' | 'join' | 'invite'` (로비 모드 검증 훅)
   - `hudGoalText`: 현재 `#hud-goal-banner`에 표시 중인 문자열 (`≤ 16자`)
   - `roleChangedThisStage`: `boolean` (`2-1`, `3-1`, `4-1`에서 `true`; `1-2`, `2-2`, `3-2`, `4-2`에서 `false`)
   - `stageRetries`: 현재 서브스테이지 누적 리셋 횟수 (`Stage 2` 자비 보정 단계 확인용)
   - `footstepCount`: 현재 월드 바닥에 렌더링 중인 황금 발자국 타일 개수
2. **서툰 초6~중1 4인 협동 시뮬레이터 (`scripts/playtest-4kids-sim.mjs`, `npm.cmd run test:kids`)**:
   - 반응 지연(`180~420ms`), 멈칫거림(`35%` 유휴), 반대 방향 실수 탭(`8%` 줄다리기 충돌)을 가진 가상 어린이 4인 파티 **20개 조**가 `PROLOGUE → STAGE_1_1..STAGE_4_2 → EPILOGUE → COMPLETE` 전 구간을 실제 `GameSim`으로 주행할 때 **완주율 `20/20 (100%)`**, 평균 총 소요시간 **`8.0~11.0분`** 대역 안착, Stage 2 영구 고착 **`0건`** 을 강제 검증합니다.
