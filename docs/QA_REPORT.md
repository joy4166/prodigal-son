# Way Back Home (돌아온 탕자: 함께 집으로) v3.0 — 최종 품질 보증 및 200인 부하 검증 리포트 (`QA_REPORT.md`)

> **검증 일자**: 2026-11-29  
> **버전**: v3.0 (`MASTER_PLAN.md` v3.1 · `ART_BIBLE.md` v3.1 · `NARRATIVE_SCRIPT.md` v3.1 기준)  
> **검증 담당**: `qa-verifier` (Arcade Level Designer, Mobile/Tablet UX & Load Test QA Engineer)  
> **검증 대상 환경**: Node.js `v26.13.1` ESM (`.mjs`), Windows PowerShell (`npm.cmd`), Headless Chrome 5종 멀티 뷰포트 (`360×660 @2x`, `390×844 @2x`, `768×1024 @2x` iPad 세로, `1024×768 @2x` iPad 가로, `1280×800` 프로젝터 대시보드)  
> **최종 판정**: **PASS (`[APPROVED]` — 3단계 반응형 조작계 · 12종 협동 기믹 · 명예의 전당 듀얼 리더보드 · 수련회 150~200명 실전 투입 전 항목 합격)**

---

## 1. 검증 총괄 요약 (Executive Summary)

| 검증 영역 | 실행 명령어 | 결과 | 핵심 지표 요약 |
| :--- | :--- | :---: | :--- |
| **단위·프로토콜·Fisher-Yates·리더보드 통합** | `npm.cmd test` (`room-and-roles.test.mjs`) | **PASS (7/7)** | 35종 `ENTITY_HITBOXES`, `DIR_BIT`(`0..15`), `computeSplitPadAssignment`, 아라비아 숫자 `0..9` 포함 `withSubjectParticle`, 시드 기반 `computeStageRoleSchedule`(연속 중복 `0%`), `LeaderboardStore` 안티치트·원자적 쓰기, 로비 프리뷰==`STAGE_1_1` 100% 일치 및 일시 재접속 보호 검증 |
| **38종 스프라이트 · 8개 맵 Grid-BFS · 12종 기믹** | `npm.cmd test` (`stage-mechanics.test.mjs`) | **PASS (6/6)** | 38종 스프라이트 매니페스트 정합성, 8종 `48×48` 맵 실제 타일 Grid-BFS 증명(합산 **`25,360 px`**, 4방향 각 `>= 21.3%`), 닫힌 `gate_door`/`timed_gate` 우회 `0건`, Stage 2 추격자 3타일(`48px`) 봉쇄 시에도 무갇힘 순환 고리 증명(`carobLoopProof`), 12종 기믹 및 Stage 4-2 **96개 그림자 → `56px` 황금 빛길 → 새벽 노을 포옹** 검증 |
| **5종 멀티 뷰포트 협동 브라우저 E2E** | `npm.cmd run test:e2e` (`e2e-coop.test.mjs`) | **PASS (1/1, 22.3s)** | `360×660`·`390×844`·`768×1024`(양손 엄지 분할)·`1024×768`(2단 분할)·`1280×800 /?dashboard=1` 전 뷰포트 오버플로 **`0px`**, 물리 게임패드(`0.35` 데드존 + 상승 에지 확인), `slotInputs` 충돌 배지 & `tugOfWar` 진동, 3인 공식 8스테이지 완주 → 듀얼 리더보드 등재 및 프로젝터 실시간 WS 푸시 확인 (`console.error` **0건**, `pageerror` **0건**, HTTP `4xx/5xx` **0건**) |
| **60룸 / 200인 + 4 대시보드 동시 부하 테스트** | `npm.cmd run test:load` (`load-test-200p.mjs`) | **PASS (30.0s)** | 60개 활성 룸 / 200명 플레이어 + 4개 프로젝터 대시보드 구독(`20Hz` 입력, 30초간 `106,600` 입력): 연결 끊김 **0건**, 서버/프로토콜 에러 **0건**, 피크 RSS **`129.9 MB`** (`< 300 MB`), WS RTT **p95 `8.39 ms`** (`< 50 ms`), 30Hz 틱 드리프트 **p99 `18.05 ms`** (`< 50 ms`) |
| **멀티 뷰포트 마일스톤 스크린샷 아카이브** | `npm.cmd run screenshots` (`capture-screenshots.mjs`) | **PASS (16/16)** | 스마트폰·아이패드 세로/가로·프로젝터 대시보드 16장 전수 오버플로 **`0px`**, OS 이모지 및 `U+26A0` 두부 글리프 **`0건`**, 고해상도 DOM 팝업·태그 가독성 육안 검수 완료 |

---

## 2. 8개 광역 `48×48` (`768×768 px`) 서브스테이지 Grid-BFS & 순환 고리 증명

실제 `layers.collision` `48×48`(`2,304` 타일) 충돌 격자 위에서 닫힌 성문(`gate_door` 및 `timed_gate`) 우회 차단 여부와 경유 체인 최단 경로(Grid-BFS)를 측정한 결과입니다 (`tests/stage-mechanics.test.mjs` 자동 검증):

| 서브스테이지 | 맵 파일 | 닫힌 성문·시한문 우회 | 경유 체인 Grid-BFS 거리 | UP 비중 | DOWN 비중 | LEFT 비중 | RIGHT 비중 | 핵심 지형 검증 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`STAGE_1_1`** | `stage1_1.json` | 차단됨 (`false`) | **`3,472 px`** (`>= 2,000`) | `28.6%` | `20.3%` | `27.6%` | `23.5%` | `timed_switch/gate`, `slippery_zone` 전 상호작용 `4px` 도달 검증 |
| **`STAGE_1_2`** | `stage1_2.json` | 차단됨 (`false`) | **`3,360 px`** (`>= 2,000`) | `28.1%` | `28.6%` | `19.5%` | `23.8%` | `bouncer_guard` 시야각 + `hay_shelter` 은신 동선 확보 |
| **`STAGE_2_1`** | `stage2_1.json` | 차단됨 (`false`) | **`2,560 px`** (`>= 2,000`) | `22.5%` | `28.1%` | `27.5%` | `21.9%` | **3타일(`48px`) 추격자 봉쇄 무갇힘 순환 고리 증명 통과** |
| **`STAGE_2_2`** | `stage2_2.json` | 차단됨 (`false`) | **`2,512 px`** (`>= 2,000`) | `38.2%` | `27.4%` | `17.2%` | `17.2%` | **순환 고리 증명 통과** + 체크포인트 균등 분할(`33% / 67%`) |
| **`STAGE_3_1`** | `stage3_1.json` | 차단됨 (`false`) | **`3,408 px`** (`>= 2,000`) | `23.0%` | `35.7%` | `20.7%` | `20.7%` | 벽면 밀집 선인장 + `whirlwindDropZones` `4개소` 각인 |
| **`STAGE_3_2`** | `stage3_2.json` | 차단됨 (`false`) | **`3,344 px`** (`>= 2,000`) | `29.7%` | `29.7%` | `18.2%` | `22.5%` | `timed_gate` 우회 차단 + `whirlwindDropZones` `4개소` 각인 |
| **`STAGE_4_1`** | `stage4_1.json` | 차단됨 (`false`) | **`3,504 px`** (`>= 2,000`) | `32.0%` | `23.7%` | `24.2%` | `20.1%` | `memory_lantern` 안식처 및 `guilt_echo` 회피 회랑 확보 |
| **`STAGE_4_2`** | `stage4_2.json` | 차단됨 (`false`) | **`3,200 px`** (`>= 2,000`) | `26.5%` | `30.0%` | `24.0%` | `19.5%` | 모든 `memory_lantern` 개방 회랑 도달 가능 + 북단 마당 포위 구역 확보 |
| **8개 합산** | **총 `18,432` 타일** | **우회 지름길 `0건`** | **`25,360 px`** (기준 `>= 17,500 px`) | **`28.5%`** | **`27.9%`** | **`22.4%`** | **`21.3%`** | **전 방향 `>= 20%` 균형 기준 충족** |

---

## 3. 멀티 뷰포트 반응형 인체공학 검증 매트릭스

| 뷰포트 규격 | 레이아웃 티어 (`layoutTier`) | 검증 항목 및 실측 결과 | 오버플로 | 판정 |
| :--- | :---: | :--- | :---: | :---: |
| **`360×660 @2x`** (소형 인앱 브라우저) | `PHONE_PORTRAIT` | 8개 전 스테이지 `#hud-stage-title` 말줄임 잘림 **`0건`** (`scrollWidth === clientWidth === 221px`), 4인 `2×2` `#teammate-input-strip` 6자 닉네임 무손실 표시, 대기실 공유 버튼 단일 행 정렬(`top: 192px`), 16자 팀명 10행 명예의 전당 모달 2탭 전환 및 가로 스크롤 **`0px`** (`268px === 268px`), 죄책감 `100%` 시 `.is-kneel-mash`(`연타!`) 점등 | **`0 px`** | **PASS** |
| **`390×844 @2x`** (표준 스마트폰 세로) | `PHONE_PORTRAIT` | 십자 패드 중앙 허브/여백 터치 후 슬라이드 롤인(`onHub: false → onRollUp: true`), 물리 게임패드 `0.35` 데드존 필터링 및 `buttons[0]` 동기화 확인, 프롤로그 52개 금화 분수 쇼케이스, 2줄 별밤 엔딩 순위 요약 배지 | **`0 px`** | **PASS** |
| **`768×1024 @2x`** (아이패드 세로) | `TABLET_PORTRAIT` | `computeSplitPadAssignment` 기반 좌·우 양손 엄지 분할 패드(`#dpad-split-left` / `#dpad-split-right`, 터치 영역 `>= 296×163 px`), 1키 담당 시 양손 미러 버튼 동작, `slotInputs` 충돌 시 붉은 `.is-conflict` 배지 및 고해상도 `#world-popups-layer` 팝업 표시 | **`0 px`** | **PASS** |
| **`1024×768 @2x`** (아이패드 가로) | `TABLET_LANDSCAPE` | 좌측 정사각 픽셀 캔버스 + 우측 대사창·실시간 입력 스트립·수직 중앙 정렬 대형 패드 2단 Grid 분할, `PLAYING` 중 중복 캔버스 말풍선 자동 억제로 시야 가림 제거 | **`0 px`** | **PASS** |
| **`1280×800`** (`/?dashboard=1`) | `DASHBOARD` | 무대 프로젝터 전용 `최단 시간 TOP 10` & `최소 장애물 충돌 TOP 10` 듀얼 보드, 룸 오염 **`0건`** (`activeRooms: 0, connectedClients: 0, dashboardSubscribers: 1`), 협동 팀 완주 즉시 WebSocket `leaderboard_update` 실시간 하이라이트 | **`0 px`** | **PASS** |

---

## 4. 단위·기믹·프로토콜 검증 상세 (`npm.cmd test` — 13/13 PASS)

1. **`tests/room-and-roles.test.mjs` (7 tests)**:
   - **결정론적 Fisher-Yates 역할 스케줄 (`computeStageRoleSchedule`)**: 120개 시드 전수 검사에서 2P(6가지 모든 2키 조합 출현)·3P(전 슬롯 Dual-Key 순환)·4P(24가지 순열 셔플) 모두 매 스테이지 4방향 합집합 `100%` 보장 및 직전 스테이지 대비 동일 배정 연속 출현 **`0건`** 확인. 로비 대기 중 1/2P 입장 시점부터 `STAGE_1_1` 프리뷰 배지와 실제 게임 진입 배정이 `100%` 일치함 검증.
   - **팀 이름(`teamName`) 조사 처리 & 듀얼 리더보드 무결성**: `은혜2 → 은혜2가`, `청년1 → 청년1이`, `은혜팀 → 은혜팀이` 등 숫자 `0..9` 및 직함 받침 처리 검증. 1인 솔로·`?debugStage=`·`?skipBriefing=1`·중도 이탈 단독 완주 방은 공식 랭킹에서 차단하되, 일시적 Wi-Fi 재접속 깜빡임 후 정상 협동 복귀한 2~4인 팀은 정상 등재되도록 검증.
2. **`tests/stage-mechanics.test.mjs` (6 tests)**:
   - **순수 조작 시간(`activePlayTimeMs`)**: `PROLOGUE`, `STAGE_BRIEFING`, 컷신 및 회개 프롬프트 대기 중에는 `0 ms`로 정지하며 오직 `PLAYING` 상태에서만 누적됨을 증명.
   - **신규·개편 12종 협동 기믹 공정성**:
     - `timed_switch` + `timed_gate`: `7.5초` 카운트다운 개방, 문지방(`y = tg.y - 2`) 끼임 시 오작동 래치 방지 및 안전한 남쪽 밀어내기, 문 통과 후 영구 개방 래치 검증.
     - `slippery_zone`: 벽 접촉 시 즉시 정지, 벽과 나란한 2인 대각 입력 시 끊김 없는 연속 활주, 미끄러지는 도중 `180°` 역방향 유턴 차단 검증.
     - `current_stream`(`44 px/s` 수류), `rolling_barrel`(`104 px/s` 통나무 구름 + `>= 32px` 대피 홈), `vision_cone` + `hay_shelter`(단일 발각 시 `totalHazardHits` 중복 증가 없는 정확히 `+1` 집계 및 `[경비병]` 화자 표기) 검증.
     - Stage 3: `trap_ambush` 완전 배제(`0개`), `35 px/s` 순화된 모래폭풍(역풍 시에도 `67 px/s` 전진 가능), 위상 분산된 `sand_whirlwind`(`16 fps` 회전 에어리프트 중 지상 가시 면역 및 개방 구역 `whirlwindDropZones` 안전 착지) 검증.
     - Stage 4: `guilt`(`0..100`) 시야 협착 및 상승 에지 연타 회복(`탭당 -0.18초` + 기상 직후 `1.0초` 면역), `memory_lantern`(`-50` 정화 + 반경 `100px` 그림자 축출), 그리고 Stage 4-2 **96개 그림자(`hordeShadows`, 패킷 `< 2.4 KB`) 전면 암전 → `56px` 수직 황금 빛길(`GRACE_PATH_CLEAVE`) 개벽 → 하단에서 상단으로 차오르는 스텝 픽셀 새벽 노을(`DAWN_EMBRACE`) → `12.0초` 회복 잔치** 전 과정 검증.

---

## 5. 200인 + 프로젝터 대시보드 동시 부하 시뮬레이션 결과 (`npm.cmd run test:load`)

유휴 CPU 환경에서 격리 자식 프로세스로 기동한 `server/index.mjs`(임시 `LEADERBOARD_PATH` 격리)에 **4개의 실시간 프로젝터 대시보드 구독자(`subscribe_dashboard`)** 와 **60개 활성 룸 / 200명 동시 WebSocket 플레이어**(`10× 2P + 20× 3P + 30× 4P`, `STAGE_1_1..STAGE_4_2` 균등 배치)를 연결하고 30초간 `20Hz` 실시간 입력을 구동한 실측치입니다:

| 측정 항목 | 합격 기준 (Gate) | v3.0 실측 결과 | 판정 |
| :--- | :---: | :---: | :---: |
| **동시 활성 룸 / 플레이어 / 대시보드 구독자** | `60 룸 / 200 명 / 4 대시보드` | **`60 룸 / 200 명 / 4 대시보드`** (`STAGE_1_1..4_2` 전 구간 활성) | **PASS** |
| **비정상 소켓 연결 끊김 (Dropped Connections)** | `0 건` | **`0 건`** | **PASS** |
| **서버 미처리 예외 / 프로토콜 에러** | `0 건` | **`0 건`** | **PASS** |
| **격리 서버 피크 메모리 (Peak RSS)** | `< 300 MB` | **`129.9 MB`** (38종 스프라이트·8종 맵 인메모리 캐시 포함) | **PASS (여유율 56.7%)** |
| **WebSocket 브로드캐스트/RTT 지연 (p50 / p95 / p99)** | `p95 < 50 ms` | **`1.70 ms` / `8.39 ms` / `15.17 ms`** | **PASS** |
| **서버 30Hz 시뮬레이션 틱 드리프트 (p99)** | `< 50 ms` | **`18.05 ms`** | **PASS** |
| **클라이언트 스냅샷 수신 주기 / 최대 프레임 크기** | `~20 Hz` | **`20.1 Hz`** / 최대 **`3,837 bytes`** (`slotInputs` `120,857` 프레임 검증) | **PASS** |
| **30초 총 처리 메시지량 / 대역폭** | — | 입력 **`106,600건`**, 수신 **`133,175건`** (`11.14 MB/s`) | **안정** |

---

## 6. v3.0 공식 마일스톤 스크린샷 아카이브 (`docs/screenshots/`)

오버플로 `0px`, 콘솔·네트워크 에러 `0건`, OS 이모지 `0건` 검증 및 `read_file` 육안 검수를 통과한 16장의 v3.0 공식 스크린샷이 `docs/screenshots/`에 수록되어 있습니다:

1. `01-lobby-teamname-halloffame-390x844.png` — 수제 픽셀 로고, 팀 이름 입력란 및 `[명예의 전당 랭킹]` 버튼이 적용된 스마트폰 로비 (`390×844`)
2. `02-lobby-leaderboard-modal-360x660.png` — 소형 스마트폰(`360×660`) 2탭 전환 명예의 전당 `<dialog>` 모달 (가로 잘림 `0px`)
3. `03-lobby-coop-3p-qr-roles-390x844.png` — 3인 협동 대기실 QR 코드, 단일 행 공유 버튼 및 Fisher-Yates `1-1장` 방향 배지
4. `04-prologue-cut3-coin-fountain-390x844.png` — 프롤로그 제3컷 52개 회전 금화 분수 쇼케이스 (`+ ₩ 100,000,000 유산 수령!!`)
5. `05-ipad-portrait-768x1024-splitpad-tugofwar.png` — 아이패드 세로(`768×1024`) 좌·우 양손 엄지 분할 패드, 실시간 입력 충돌 배지 및 `[반대 방향 충돌!]` 줄다리기 피드백
6. `06-ipad-landscape-1024x768-2col-stealth-gate.png` — 아이패드 가로(`1024×768`) 2단 분할 레이아웃, 게임패드 연결 배지, `[경비병]` 시야각 콘·은신처·시한 성문
7. `07-stage1-2-throne-spotlight-390x844.png` — 제1-2장 황금 왕좌 암전(`SPOTLIGHT_ISOLATE`) 단독 스포트라이트 독백 및 컷신 잠금 패드
8. `08-stage2-1-carob-loop-pig-launch-390x844.png` — 제2-1장 순환 고리 쥐엄열매 회랑, 돼지 포물선 체공(`PIG_LAUNCH`) 및 추심원 횃불 추격
9. `09-stage2-2-waving-father-mirage-390x844.png` — 제2-2장 메마른 언덕 끝 손 흔드는 아버지와 오아시스 집 신기루 클라이맥스
10. `10-stage3-1-whirlwind-dropzones-cacti-390x844.png` — 제3-1장 모래폭풍 가시벽 협곡, 모래 회오리 `16fps` 공중 부양 및 `24×24px` 사암 각인 착지점
11. `11-stage4-1-guilt-lantern-kneel-360x660.png` — 소형 스마트폰(`360×660`) 4인 `2×2` 배지, 죄책감 시야 협착·기억의 등불 및 `연타!` 회복 패드
12. `12-stage4-2-96shadows-blackout-390x844.png` — 제4-2장 클라이맥스 제1막: 96개 정죄의 그림자 전면 암전 포위 및 고해상도 한글 죄책감 태그
13. `13-stage4-2-golden-path-cleave-390x844.png` — 제4-2장 클라이맥스 제2막: 어둠을 수직으로 가르는 `56px` 은혜의 황금 빛길(`GRACE_PATH_CLEAVE`)과 맨발로 달려오는 아버지
14. `14-stage4-2-dawn-embrace-390x844.png` — 제4-2장 클라이맥스 제3막: 선명한 포옹 실루엣 아래 차오르는 스텝 픽셀 새벽 노을(`DAWN_EMBRACE`)
15. `15-ending-starry-rank-summary-390x844.png` — 유대 별밤 아래 `Way Back Home` 로고, 2줄 완주 순위 요약 배지(`icon_trophy.png`) 및 하단 액션 버튼
16. `16-projector-dashboard-1280x800.png` — 강당 프로젝터용 `1280×800 /?dashboard=1` 실시간 명예의 전당 듀얼 TOP 10 대시보드
