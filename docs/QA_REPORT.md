# Way Back Home (돌아온 탕자: 함께 집으로) v4.0 — 청소년 수련회 에디션 최종 품질 보증 및 200인 부하 검증 리포트 (`QA_REPORT.md`)

> **검증 일자**: 2026-11-29  
> **버전**: `v4.0.0` (`MASTER_PLAN.md` v4.0 · `ART_BIBLE.md` v4.0 · `NARRATIVE_SCRIPT.md` v4.0 기준)  
> **검증 담당**: `qa-verifier` (Arcade Level Designer, Mobile/Tablet UX & Load Test QA Engineer) 및 4인 청소년 페르소나 플레이테스터 전원(`tester-minjun`, `tester-seoyeon`, `tester-jiho`, `tester-haeun` 4/4 `[APPROVED]`)  
> **검증 대상 환경**: Node.js `v26.13.1` ESM (`.mjs`), Windows PowerShell (`npm.cmd`), Headless Chrome 5종 멀티 뷰포트 (`360×660 @2x`, `390×844 @2x`, `768×1024 @2x` iPad 세로, `1024×768 @2x` iPad 가로, `1280×800` 프로젝터 대시보드)  
> **최종 판정**: **PASS (`[APPROVED]` — 4모드 직관 로비 · 4챕터 완전 교란 역할 순환 · 5타일 광폭 통로 및 황금 발자국 가이드 · 20/20 청소년 조 100% 완주 · 200인 동시 부하 전 항목 합격)**

---

## 1. 검증 총괄 요약 (Executive Summary)

| 검증 영역 | 실행 명령어 | 결과 | 핵심 지표 요약 |
| :--- | :--- | :---: | :--- |
| **단위·프로토콜·4챕터 교란·리더보드 통합** | `npm.cmd test` (`room-and-roles.test.mjs`) | **PASS (7/7)** | 4챕터 단위 완전 교란(`isStrictPerSlotDerangement`, 세부 스테이지 `X_1 → X_2` 동일 유지 + 챕터 전환 시 전 슬롯 변경), `STAGE_BRIEFINGS` `<= 18자` 간결 문구, 아라비아 숫자 `0..9` 포함 `withSubjectParticle`, `LeaderboardStore` 안티치트·원자적 쓰기 검증 |
| **38종 스프라이트 · 5타일 청정 맵 · 핵심 기믹** | `npm.cmd test` (`stage-mechanics.test.mjs`) | **PASS (6/6)** | 불필요한 복잡 기믹 및 `zones` 다이어트(`zones.length === 0`), 8종 `48×48` 맵 실제 타일 Grid-BFS 완주 증명 및 닫힌 `gate_door` 우회 `0건`, Stage 2 `carobLoopVerified` 무갇힘 순환 고리 및 `stageRetries` 구제 보정, Stage 4 `-60` 등불 정화 및 **96개 그림자 → `56px` 황금 빛길 → 새벽 노을 포옹** 검증 |
| **20개 서툰 4인 청소년 조 시뮬레이션** | `npm.cmd run test:kids` (`playtest-4kids-sim.mjs`) | **PASS (20/20, 100%)** | 반응 지연(`180-420ms`)·멈칫거림·오입력 조건의 20개 4인 조 **전원 완주(`20/20 CLEAR`)**, 평균 총 소요 **`9.40분`**(`8.68분-10.29분`, 수련회 목표 `8.0-11.0분` 정확히 부합), 평균 순수 조작 **`6.08분`**, 최소 쥐엄열매 섭취 `5개`, Stage 2 최대 재시도 `2회` |
| **5종 멀티 뷰포트 협동 브라우저 E2E** | `npm.cmd run test:e2e` (`e2e-coop.test.mjs`) | **PASS (1/1, 27.3s)** | `360×660`·`390×844`·`768×1024`·`1024×768`·`1280×800 /?dashboard=1` 전 뷰포트 오버플로 **`0px`**, `data-entry-mode` 4모드(`home`/`create`/`join`/`invite`) 및 `?room=` 원탭 입장, 인게임 `#hud-goal-banner` 단일 목표 배너(`#narrative-dock` 인게임 숨김, 만화 `.is-comic-mode` 전용), 황금 발자국(`footstepCount > 0`), 듀얼 리더보드 등재 및 프로젝터 실시간 WS 푸시 검증 (`console.error` **0건**, `pageerror` **0건**, HTTP `4xx/5xx` **0건**) |
| **60룸 / 200인 + 4 대시보드 동시 부하 테스트** | `npm.cmd run test:load` (`load-test-200p.mjs`) | **PASS (30.0s)** | 60개 활성 룸 / 200명 플레이어 + 4개 프로젝터 대시보드 구독(`20Hz` 입력): 연결 끊김 **0건**, 서버/프로토콜 에러 **0건**, 피크 RSS **`104.2 MB`** (`< 300 MB`), WS RTT **p95 `11.53 ms`** (`< 50 ms`), 30Hz 틱 드리프트 **p99 `39.78 ms`** (`< 50 ms`), 최대 스냅샷 **`2,104 bytes`** (`slotInputs` `121,798` 프레임 검증) |
| **공식 v4.0 마일스톤 스크린샷 아카이브** | `npm.cmd run screenshots` (`capture-screenshots.mjs`) | **PASS (16/16)** | 스마트폰·아이패드 세로/가로·프로젝터 대시보드 16장 전수 오버플로 **`0px`**, OS 이모지 및 `U+26A0` 두부 글리프 **`0건`**, `read_file` 육안 검수 완료 |

---

## 2. 청소년 수련회 UX 개편 핵심 검증 결과 (`v4.0`)

1. **초등·중등 눈높이 4모드 로비 & QR 원탭 합류 (`data-entry-mode`)**:
   - 첫 화면(`home`)에는 거대한 `[방 만들기]` · `[방 입장하기]`와 하단 `[혼자 연습]` · `[랭킹 보기]` 4개 버튼만 노출되어 3초 안에 즉시 선택 가능하며, `/?room=XXXX` QR 링크 접속 시 다른 메뉴가 모두 숨겨지고 이름 입력 + `[방 바로 입장하기]` 원탭 흐름으로 직행함을 검증했습니다.
2. **상단 단일 행동 배너(`#hud-goal-banner`) & 중앙 황금 발자국 길 안내**:
   - 아케이드 조작 구간에서는 하단 중복 해설창(`#narrative-dock`)을 숨기고 상단 `#hud-goal-banner`(`16자` 이내 행동 지침, `360×660` 프롤로그·에필로그·전 스테이지 잘림 `0px`)와 5타일 광폭 통로 바닥의 황금 발자국(`footstepCount > 0`)만으로 초보 플레이어가 길 잃음 없이 진행함을 확인했습니다.
3. **4챕터 단위 완전 교란(`Strict Per-Slot Derangement`) & Stage 2 데스 스파이럴 방지**:
   - 세부 스테이지(`1-1 → 1-2` 등) 사이에는 담당 화살표를 그대로 유지해 혼선을 막고, 큰 장(`1장 → 2장 → 3장 → 4장`) 전환 시에만 전 조원의 방향키가 빠짐없이 새로 바뀌도록 검증했습니다.
   - Stage 2 돼지우리·추격 구간에서는 순환 고리(`carobLoopVerified`) 쥐엄열매 배치와 재시도 누적 시 자동 완화되는 `stageRetries` 자비 시스템으로 20개 서툰 4인 조 시뮬레이션 전원(`20/20`)이 막힘 없이 `8.68-10.29분` 내 완주함을 입증했습니다.

---

## 3. 멀티 뷰포트 반응형 인체공학 검증 매트릭스

| 뷰포트 규격 | 레이아웃 티어 (`layoutTier`) | 검증 항목 및 실측 결과 | 오버플로 | 판정 |
| :--- | :---: | :--- | :---: | :---: |
| **`360×660 @2x`** (소형 인앱 브라우저) | `PHONE_PORTRAIT` | 로비 4모드·대기실·프롤로그·에필로그·8개 전 스테이지 `#hud-goal-banner` 말줄임 잘림 **`0건`**, 만화 구간(`.is-comic-mode`) 불필요한 하단 바 숨김, 4인 `2×2` `#teammate-input-strip`, 명예의 전당 모달 2탭 전환 가로 스크롤 **`0px`**, 죄책감 `100%` 시 `.is-kneel-mash`(`연타!`) 점등 | **`0 px`** | **PASS** |
| **`390×844 @2x`** (표준 스마트폰 세로) | `PHONE_PORTRAIT` | 십자 패드 중앙 허브 터치 후 슬라이드 롤인, 물리 게임패드 `0.35` 데드존 및 `buttons[0]` 동기화 확인, 프롤로그 52개 금화 분수 쇼케이스, 2줄 별밤 엔딩 순위 요약 배지 | **`0 px`** | **PASS** |
| **`768×1024 @2x`** (아이패드 세로) | `TABLET_PORTRAIT` | `computeSplitPadAssignment` 기반 좌·우 양손 엄지 분할 패드(`#dpad-split-left` / `#dpad-split-right`), 1키 담당 시 양손 미러 버튼 동작, `slotInputs` 반대 방향 충돌 배지 표시 | **`0 px`** | **PASS** |
| **`1024×768 @2x`** (아이패드 가로) | `TABLET_LANDSCAPE` | 좌측 픽셀 캔버스 + 우측 실시간 입력 스트립·수직 중앙 정렬 대형 조작 패드 2단 Grid 분할, 물리 게임패드 연결 배지(`패드`) 표시 | **`0 px`** | **PASS** |
| **`1280×800`** (`/?dashboard=1`) | `DASHBOARD` | 무대 프로젝터 전용 `최단 시간 TOP 10` & `최소 장애물 충돌 TOP 10` 듀얼 보드, 룸 오염 **`0건`** (`activeRooms: 0, connectedClients: 0`), 협동 팀 완주 즉시 WebSocket `leaderboard_update` 실시간 하이라이트 | **`0 px`** | **PASS** |

---

## 4. 200인 + 프로젝터 대시보드 동시 부하 시뮬레이션 결과 (`npm.cmd run test:load`)

격리 자식 프로세스로 기동한 `server/index.mjs`(임시 `LEADERBOARD_PATH` 격리)에 **4개의 실시간 프로젝터 대시보드 구독자(`subscribe_dashboard`)** 와 **60개 활성 룸 / 200명 동시 WebSocket 플레이어**(`10× 2P + 20× 3P + 30× 4P`, `STAGE_1_1..STAGE_4_2` 전 구간 분산)를 연결하고 30초간 `20Hz` 실시간 입력을 구동한 실측치입니다:

| 측정 항목 | 합격 기준 (Gate) | v4.0 실측 결과 | 판정 |
| :--- | :---: | :---: | :---: |
| **동시 활성 룸 / 플레이어 / 대시보드 구독자** | `60 룸 / 200 명 / 4 대시보드` | **`60 룸 / 200 명 / 4 대시보드`** | **PASS** |
| **비정상 소켓 연결 끊김 (Dropped Connections)** | `0 건` | **`0 건`** | **PASS** |
| **서버 미처리 예외 / 프로토콜 에러** | `0 건` | **`0 건`** | **PASS** |
| **격리 서버 피크 메모리 (Peak RSS)** | `< 300 MB` | **`104.2 MB`** (여유율 `65.3%`) | **PASS** |
| **WebSocket 브로드캐스트/RTT 지연 (p95)** | `< 50 ms` | **`11.53 ms`** | **PASS** |
| **서버 30Hz 시뮬레이션 틱 드리프트 (p99)** | `< 50 ms` | **`39.78 ms`** | **PASS** |
| **최대 스냅샷 프레임 크기 / `slotInputs` 검증** | 경량 패킷 유지 | 최대 **`2,104 bytes`** / `slotInputs` **`121,798` 프레임** | **PASS** |

---

## 5. v4.0 공식 마일스톤 스크린샷 아카이브 (`docs/screenshots/`)

오버플로 `0px`, 콘솔·네트워크 에러 `0건`, OS 이모지 `0건` 검증 및 `read_file` 육안 검수를 통과한 16장의 v4.0 공식 스크린샷이 `docs/screenshots/`에 수록되어 있습니다:

1. `01-lobby-teamname-halloffame-390x844.png` — 4버튼 직관 홈 로비 (`방 만들기` · `방 입장하기` · `혼자 연습` · `랭킹 보기`, `390×844`)
2. `02-lobby-leaderboard-modal-360x660.png` — 소형 스마트폰(`360×660`) 2탭 전환 명예의 전당 `<dialog>` 모달 (가로 잘림 `0px`)
3. `03-lobby-coop-3p-qr-roles-390x844.png` — 3인 협동 대기실 QR 코드, 단일 행 공유 버튼 및 `1-1장` 방향 배지 (`출발하기! (3인)`)
4. `04-prologue-cut3-coin-fountain-390x844.png` — 프롤로그 제3컷 52개 회전 금화 분수 쇼케이스 (`+ ₩ 100,000,000 유산 수령!!`)
5. `05-ipad-portrait-768x1024-splitpad-tugofwar.png` — 아이패드 세로(`768×1024`) 좌·우 양손 엄지 분할 패드, 상단 목표 배너 및 황금 발자국 가이드
6. `06-ipad-landscape-1024x768-2col-stealth-gate.png` — 아이패드 가로(`1024×768`) 2단 분할 레이아웃 및 물리 게임패드 연결 배지
7. `07-stage1-2-throne-spotlight-390x844.png` — 제1-2장 황금 왕좌 암전(`SPOTLIGHT_ISOLATE`) 단독 스포트라이트 독백 및 컷신 잠금 패드
8. `08-stage2-1-carob-loop-pig-launch-390x844.png` — 제2-1장 5타일 광폭 순환 고리 쥐엄열매 회랑 및 돼지 충돌 피드백
9. `09-stage2-2-waving-father-mirage-390x844.png` — 제2-2장 메마른 언덕 끝 손 흔드는 아버지와 오아시스 집 신기루 클라이맥스
10. `10-stage3-1-whirlwind-dropzones-cacti-390x844.png` — 제3-1장 모래폭풍 가시벽 협곡 및 바위 그늘 방풍 구간
11. `11-stage4-1-guilt-lantern-kneel-360x660.png` — 소형 스마트폰(`360×660`) 4인 `2×2` 배지, 죄책감 시야 협착·기억의 등불 및 `연타!` 회복 패드
12. `12-stage4-2-96shadows-blackout-390x844.png` — 제4-2장 클라이맥스 제1막: 96개 정죄의 그림자 전면 암전 포위 및 고해상도 한글 죄책감 태그
13. `13-stage4-2-golden-path-cleave-390x844.png` — 제4-2장 클라이맥스 제2막: 어둠을 수직으로 가르는 `56px` 은혜의 황금 빛길(`GRACE_PATH_CLEAVE`)과 맨발로 달려오는 아버지
14. `14-stage4-2-dawn-embrace-390x844.png` — 제4-2장 클라이맥스 제3막: 선명한 포옹 실루엣 아래 차오르는 스텝 픽셀 새벽 노을(`DAWN_EMBRACE`)
15. `15-ending-starry-rank-summary-390x844.png` — 유대 별밤 아래 `Way Back Home` 로고, 2줄 완주 순위 요약 배지(`icon_trophy.png`) 및 하단 액션 버튼
16. `16-projector-dashboard-1280x800.png` — 강당 프로젝터용 `1280×800 /?dashboard=1` 실시간 명예의 전당 듀얼 TOP 10 대시보드
