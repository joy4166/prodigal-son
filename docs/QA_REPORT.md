# Way Back Home (돌아온 탕자: 함께 집으로) v4.1 — 최종 품질 보증 및 200인 부하 검증 리포트 (`QA_REPORT.md`)

> **검증 일자**: 2026-12-01  
> **버전**: `v4.1` (Node.js `v26.13.1` ESM `.mjs`, 패키지 버전 `4.0.0` 기반 v4.1 게임플레이·클라이맥스·보안 전면 개편, 신규 npm 의존성 `0`건)  
> **검증 환경**: Windows PowerShell (`npm.cmd`), Authoritative 30Hz Server (`GameSim`) + 20Hz Snapshot, Headless Chromium 5종 멀티 뷰포트 (`360x660 @2x`, `390x844 @2x`, `768x1024 @2x`, `1024x768 @2x`, `1280x800`)  
> **최종 판정**: **PASS** (`npm.cmd test` `14/14` · `test:kids` `20/20` · `test:e2e` `1/1` · `test:load` `60룸/200P` · `screenshots` `16/16` · `memory_lantern` `0건` · Tier-5 적대적 검증 `NO_GAPS`)

---

## 1. 검증 총괄 요약 (Executive Summary)

| 검증 영역 | 실행 명령어 | 결과 | 핵심 실측 지표 |
| :--- | :--- | :---: | :--- |
| **단위·프로토콜·맵 증명·하드닝 통합** | `npm.cmd test` | **PASS (`14/14`)** | `room-and-roles.test.mjs` + `stage-mechanics.test.mjs` 14개 전수 통과 (`0 fail`, `1086.86 ms`), 4챕터 완전 교란(`1-1`=`1-2`, `2-1`/`3-1`/`4-1` 전원 교체), `37`종 스프라이트 / `34`종 엔티티 히트박스 / `8`개 맵 총 `18,352 px` BFS·기믹 증명, Tier-5 HTTP 400 및 리더보드 어뷰징 방어 회귀 테스트 포함 |
| **20개 서툰 4인 청소년 조 시뮬레이션** | `npm.cmd run test:kids` | **PASS (`20/20 CLEAR`)** | 반응 지연(`180-420 ms`)·멈칫거림·오입력 조건 20팀 **전원 완주(`20/20`)**, 평균 총 소요 `10.56m`, 평균 순수 조작 `8.13m`(`8.0-11.0분` 목표 부합), 최소 쥐엄열매 `2개`, 최소 사치 아이템 `12개`, 청구서 폭탄 누적 `314회`, `Lantern Events: 0`, Stage 2 최대 재시도 `19회`, 전 팀 Stage 1-2 왕좌 전 `wealth < 0` 및 Stage 4-2 `SELF_COLLAPSE` 달성 |
| **5종 멀티 뷰포트 브라우저 협동 E2E** | `npm.cmd run test:e2e` | **PASS (`1/1`, `29.60s`)** | `360x660`, `390x844`, `768x1024`, `1024x768`, `1280x800` 및 동적 `660x360` 회전 전 구간 위젯·문서 오버플로 `0px`, Prologue Cut 3 `#fx-overlay-layer` 52개 금화 무잘림 이동, `>= 12초` 정체 시에만 조건부 힌트 발자국 점등, Stage 4-2 `SELF_COLLAPSE`(`invuln === false`), 듀얼 리더보드 실시간 갱신 검증 |
| **60룸 / 200인 + 4 대시보드 동시 부하** | `npm.cmd run test:load` | **PASS (`30.0s`)** | 60개 활성 룸(`10x 2P + 20x 3P + 30x 4P`) / 동시 `200명`(`20Hz` 입력) + 대시보드 `4대`: 연결 끊김 `0건`, 서버/프로토콜 에러 `0건`, 피크 RSS `132.7 MB`, WS RTT `p50 3.06 ms` / `p95 7.95 ms` / `p99 13.81 ms`, 30Hz 틱 드리프트 `p99 15.92 ms`, 최대 스냅샷 `15,396 bytes`, `slotInputs` `120,871` 프레임 검증 |
| **공식 v4.1 스크린샷 아카이브** | `npm.cmd run screenshots` | **PASS (`16/16`)** | `docs/screenshots/` 내 16장 PNG 최신화(`memory_lantern` 구버전 파일 제거 완료), 전 장면 콘솔·페이지·HTTP 에러 `0건` 및 오버플로 `0px` 검증 |
| **`memory_lantern` 완전 제거 점검** | `Select-String` / 런타임 | **PASS (`0건`)** | `shared/*.mjs`, `server/*.mjs`, `public/js/*.mjs`, `public/assets/maps/*.json` 내 `memory_lantern`, `LANTERN_PURIFY`, `LANTERN_CLEANSE` 출현 `0건` |

---

## 2. v4.1 핵심 개선 및 메커니즘 검증 내역

### A. R1: `memory_lantern` 완전 제거 (자체 죄책감 정화 삭제)
- Stage 4 맵(`stage4_1.json`, `stage4_2.json`), `shared/constants.mjs`, `server/game-sim.mjs`, `public/js/renderer.mjs`, 스프라이트(`memory_lantern.png` 삭제, 총 `37종` 스프라이트 / `34종` 엔티티 히트박스), 브리핑 문구에서 `memory_lantern`을 완전히 제거했습니다.
- 4장에서 죄책감은 정죄의 그림자와 `guilt_echo`에 의해 누적되며, Stage 4-2 끝에서 아버지가 직접 `GRACE_PATH_CLEAVE`와 `DAWN_EMBRACE`로 아들을 안아 올릴 때 해소됩니다.

### B. R2: Stage 1 황금 보너스 유혹 · 중독 스택 · 왕좌 전 파산 보장
- `luxury_chest`, `wine_table`, `feast_cart`, `party_dancer`, `temptress`에 황금 후광과 폭죽, 이동 속도 `1.28x`(`2.4s`) 버프, 흥분 팝업을 적용해 플레이어가 자발적으로 보너스를 쫓도록 설계했습니다.
- 획득할 때마다 `addictionStacks`가 누적되어 `2.2s` 지연 청구서 폭탄(`BILL_BOMB`, 기본 `8,500,000` × `1.52^stack`)이 터지고 `false_friend` 거머리들의 추격 속도(`48 + 6/stack px/s`)와 인지 범위가 증가합니다.
- Stage 1-2의 연회장 필연 유입 통로(`funnel`)를 거치며 대기 중 청구서 폭탄이 왕좌 앞에서 강제 정산되므로, `test:kids` 20팀 전원이 황금 왕좌 도달 전 `wealth < 0` 상태에 진입함을 검증했습니다.

### C. R3: Stage 2 & Stage 3 실전 아케이드 긴장감
- **Stage 2 (돼지우리 & 빚쟁이 추격)**: 본선 최단 경로 위 무료 `carob_pod`를 `0개`로 제거하고, 돼지가 지키는 2입구 순환 돼지우리 루프 내부에만 맵당 `11개`를 배치했습니다(`carobLoopVerified: true`). 허기 감소율 `4.5/s`, 추격 추심원 `pursuer_creditor`는 `1.7s` 내 등장해 `74 px/s` 속도로 추격하며, 첫 시도 및 1차 재시도에서는 긴장감을 유지하고 `stageRetries >= 2`부터 단계적 자비 보정(감소 완화·추심원 감속, 3회차 추심원 정지)이 적용됩니다.
- **Stage 3 (가시벽 협곡 & 회오리)**: 3-1(`195개`)·3-2(`85개`) 양측 협곡 벽면을 촘촘한 `cactus` 가시벽 벨트로 두르고, 바위 방풍 쉼터와 `sand_whirlwind`(각 3기 + 안전 드롭존)를 배치했습니다. `5.0s` 주기의 `1.2s` 예고 후 `55 px/s` 돌풍이 불며, 가시벽 충돌 시 `36px` 반발과 `0.8s` `THORN_STUN`(반복 충돌 시 `76px` 후방 밀침)이 작동하고, `trap_ambush`는 Stage 3에서 `0건`입니다.

### D. R4: 8개 맵 다양화 지형 기믹 & 12초 조건부 바닥 발자국
- 8개 `48x48` 맵(총 BFS 거리 `18,352 px`)에 장별 특화 기믹을 배치했습니다:
  - Stage 1-1 / 1-2: `slippery_zone` 와인 카펫, `bouncer_guard` 시야각 + `hay_shelter`, `rolling_barrel`, `timed_switch` -> `timed_gate`, `crumble_tile`, `trap_ambush`
  - Stage 2-1 / 2-2: `slippery_zone` 진흙, `current_stream`, `creditor` 시야각 + `hay_shelter`, 2입구 돼지우리 루프(`carob_pod` 각 11개), `timed_switch` -> `timed_gate`, `crumble_tile`, `trap_ambush`
  - Stage 3-1 / 3-2: `current_stream` 모래류, `rolling_barrel`, `sand_whirlwind`, 양측 `cactus` 벨트 + 방풍 바위, `timed_switch` -> `timed_gate`, `crumble_tile`
  - Stage 4-1 / 4-2: `guilt_echo`, `accuser_shadow`, `crumble_tile`, `trap_ambush`, `timed_switch` -> `timed_gate`
- 상시 바닥 황금 발자국을 비활성화하고, 서버의 `updateObjectiveProgressTracker`가 목표 방향 유효 진전이 없는 정체 시간(`noProgressSec`)을 추적해 `>= 12초` 경과 시에만 바닥 힌트 발자국이 서서히 나타납니다.

### E. R5: Stage 4-2 자발적 무릎 꿇림 클라이맥스 & `#fx-overlay-layer` 52금화 분수
- **Stage 4-2 클라이맥스**: 아버지 집 문턱 시야(`CLIMAX_TRIGGER_DIST: 88px`)에 접근하면 `SELF_COLLAPSE`가 발동해 아들이 스스로 무릎을 꿇고(`kneel` 스프라이트, `650ms` 화면 흔들림, 2박자 절망 독백) 그 뒤 3개 동심원 파동으로 `96`개의 `accuser_shadow`가 몰려든 뒤(`ENCIRCLEMENT_STUN`), 아버지가 달려와 `56px` 수직 황금 빛길(`GRACE_PATH_CLEAVE`)을 열고 포옹하며 `DAWN_EMBRACE`로 96그림자를 소멸시킵니다.
- **Cut 3 52금화 오버레이**: `#screen-game` 내부 전체 뷰포트를 덮는 `#fx-overlay-layer`를 도입해 `320x288` `.canvas-bezel` 클리핑 없이 52개 금화가 만화 유산 주머니에서 `#hud-primary-stat`(`₩ 100,000,000`)까지 포물선을 그리며 도달하고 HUD 펄스 플래시를 재생합니다.

---

## 3. Tier-5 적대적 보안·안정성 하드닝 내역

Round 1/2 화이트박스 적대적 검증(`challenger_p2a_1` / `challenger_p2a_2`, 최종 판정 `NO_GAPS`)에서 발굴·수정되고 회귀 테스트로 고정된 항목입니다:

| 대상 파일 | 수정 내용 및 방어 효과 | 검증 방법 |
| :--- | :--- | :--- |
| `server/index.mjs` | `new URL(...)` 및 `decodeURIComponent(parsedUrl.pathname)`를 `try/catch`로 감싸 `/%E0%A4%A`, `/%ZZ`, `/%` 같은 비정상 퍼센트 인코딩 요청 시 프로세스 크래시 대신 `400 Bad Request` 반환 (`/../` 등 경로 이탈은 `404` 차단 유지) | `tests/room-and-roles.test.mjs` + HTTP/WS 생존 프로브 |
| `server/room-manager.mjs` | `handleSocketClose` 및 `handleSimEvent`(`stage_changed`, `comic_state`)에서 `ARCADE_STAGES` 진행 중 및 `STAGE_4_2 -> EPILOGUE` 전환 시점의 `minConnectedPlayersAcrossStages`를 즉시 갱신해 중도 이탈 후 1인 클리어·재입장 리더보드 어뷰징 차단 | `tests/room-and-roles.test.mjs` + 전 구간 이탈 매트릭스 |
| `server/sim-climax.mjs` | `startStage1BankruptcyClimax`, `startStage2MirageClimax`, `enterStage3RepentancePrompt`, `startStage4SelfCollapse`, `startStage4Encirclement` 진입 시 `prodigal.invuln = 0`, `prodigal.staggerSec = 0` 강제 초기화로 `SELF_COLLAPSE` 무릎 꿇림 스프라이트 깜빡임 제거 | `tests/stage-mechanics.test.mjs` + `e2e-coop.test.mjs` |
| `public/js/comic-player.mjs` | `ensureShowcaseSynced(remainingMs)`에서 유한한 `remainingMs <= 0` 전달 시 만료 상태로 처리해 `showcaseTimerMs === 0` 재접속 때 2.8초 52금화 분수가 재시작되지 않도록 수정 (`undefined`/`null` 일반 연출은 유지) | Playwright `PROLOGUE_DEPOSIT_SHOWCASE` 재접속 프로브 |
| `public/css/style.css` | `.world-speech-bubble.is-climax-docked`에 `transition: none;` 적용해 Stage 4-2 `SELF_COLLAPSE` 진입 직후 `left: 50%` 전환 지연(`85ms`)과 `translateX(-50%)` 충돌로 인한 `-82.3px` 가로 오버플로 해소 | `tests/e2e-coop.test.mjs` 5종 뷰포트 + 동적 `660x360` 회전 |
| `shared/protocol.mjs` & `public/js/main.mjs` | stride-4 `hordeShadows` 배열 전 원소(`x`, `y`, `tagIdx`, `stateCode`) `Number.isInteger` 검증, `STAGE_INIT` 시 `worldRenderer.lastRenderedStage` 동기화, 전환 틱 클라이맥스 대사 `durationMs` 보존(`phaseOverride`) | `npm.cmd test` + `test:load` (`protocolErrors: 0`) |

---

## 4. 멀티 뷰포트 반응형 및 200인 부하 실측 결과

### A. 5종 멀티 뷰포트 검증 (`npm.cmd run test:e2e`)

| 뷰포트 규격 | 레이아웃 티어 | 검증 항목 | 오버플로 | 판정 |
| :--- | :---: | :--- | :---: | :---: |
| `360x660 @2x` (소형 폰 + `660x360` 회전) | `PHONE_PORTRAIT` | 4인 `2x2` 입력 스트립, `#fx-overlay-layer` 52금화 궤적, Stage 4-2 `SELF_COLLAPSE`(`invuln === false`), 별밤 엔딩, 가로 회전 상태 위젯 경계 | `0 px` | **PASS** |
| `390x844 @2x` (표준 스마트폰) | `PHONE_PORTRAIT` | 4모드 로비·QR 초대, Cut 3 52금화 무잘림 이동, `>= 12초` 조건부 힌트 발자국, `.is-climax-docked` 대사창 무충돌 | `0 px` | **PASS** |
| `768x1024 @2x` (태블릿 세로) | `TABLET_PORTRAIT` | `computeSplitPadAssignment` 좌·우 양손 엄지 분할 패드 및 `slotInputs` 충돌 배지 | `0 px` | **PASS** |
| `1024x768 @2x` (태블릿 가로) | `TABLET_LANDSCAPE` | 좌측 캔버스 + 우측 세로 확장 패드·입력 스트립 2단 Grid, 물리 게임패드 `0.35` 데드존 동기화 | `0 px` | **PASS** |
| `1280x800` (`/?dashboard=1`) | `DASHBOARD` | 프로젝터 전용 듀얼 TOP 10 리더보드 실시간 WebSocket 푸시 및 룸 카운트 무오염 | `0 px` | **PASS** |

### B. 60룸 / 200인 + 4 대시보드 동시 부하 (`npm.cmd run test:load`)

| 측정 항목 | 합격 기준 | v4.1 실측 결과 | 판정 |
| :--- | :---: | :---: | :---: |
| 동시 활성 룸 / 플레이어 / 대시보드 | `60 룸 / 200 명 / 4 대시보드` | `60 룸 (10x 2P + 20x 3P + 30x 4P) / 200 명 / 4 대시보드` | **PASS** |
| 비정상 연결 끊김 / 서버·프로토콜 에러 | `0 건` | `unexpectedDrops: 0`, `uncaughtServerErrors: 0`, `protocolErrors: 0` | **PASS** |
| 격리 서버 피크 메모리 (Peak RSS) | `< 300 MB` | `132.7 MB` | **PASS** |
| WebSocket RTT 지연 (`p50` / `p95` / `p99`) | `p95 < 50 ms` | `p50: 3.06 ms` / `p95: 7.95 ms` / `p99: 13.81 ms` | **PASS** |
| 서버 30Hz 틱 드리프트 (`p99`) / 스냅샷 지터 (`p95`) | `< 50 ms` | `serverTickDriftP99Ms: 15.92 ms` / `snapshotJitterP95Ms: 8.55 ms` | **PASS** |
| 평균 스냅샷 전송률 / 최대 프레임 / 처리량 | `20Hz` 근접 · 무손실 | `20.1 Hz` / 최대 `15,396 bytes` / `18.63 MB/s` (`slotInputs` `120,871` 프레임 검증) | **PASS** |

---

## 5. v4.1 공식 마일스톤 스크린샷 16종 (`docs/screenshots/`)

`npm.cmd run screenshots` 실행으로 구버전 PNG를 정리하고, `0px` 오버플로와 에러 `0건`을 통과한 최신 16장 PNG를 수록했습니다:

1. `01-lobby-teamname-halloffame-390x844.png` — 4버튼 홈 로비 (`방 만들기` · `방 입장하기` · `혼자 연습` · `랭킹 보기`, `390x844`)
2. `02-lobby-leaderboard-modal-360x660.png` — 소형 스마트폰(`360x660`) 2탭 전환 명예의 전당 모달
3. `03-lobby-coop-3p-qr-roles-390x844.png` — 3인 협동 대기실 QR 코드 및 `1-1장` 방향 배지
4. `04-prologue-cut3-coin-fountain-390x844.png` — 프롤로그 Cut 3 `#fx-overlay-layer` 52개 금화 무잘림 분수 (`+ ₩ 100,000,000`)
5. `05-ipad-portrait-768x1024-splitpad-tugofwar.png` — 아이패드 세로(`768x1024`) 양손 엄지 분할 패드 및 반대 입력 충돌 배지
6. `06-ipad-landscape-1024x768-2col-stealth-gate.png` — 아이패드 가로(`1024x768`) 2단 분할 레이아웃 및 잠입·시야각 기믹
7. `07-stage1-2-throne-spotlight-390x844.png` — 제1-2장 왕좌 전 `wealth < 0` 정산 후 황금 왕좌 스포트라이트 독백
8. `08-stage2-1-carob-loop-pig-launch-390x844.png` — 제2-1장 2입구 순환 돼지우리 쥐엄열매 루프, 돼지 충돌 점프 및 `74 px/s` 추심원 추격
9. `09-stage2-2-waving-father-mirage-390x844.png` — 제2-2장 메마른 언덕 끝 손 흔드는 아버지와 오아시스 집 신기루
10. `10-stage3-1-whirlwind-dropzones-cacti-390x844.png` — 제3-1장 양측 가시벽 벨트 협곡, 모래 회오리(`sand_whirlwind`) 및 안전 드롭존
11. `11-stage4-1-guilt-echoes-kneel-360x660.png` — 소형 스마트폰(`360x660`) `memory_lantern` 없는 4-1장 죄책감 메아리(`guilt_echo`) 및 `연타!` 회복 패드
12. `12-stage4-2-self-collapse-390x844.png` — 제4-2장 클라이맥스 제1막: 죄책감 `100%` 자발적 무릎 꿇림(`SELF_COLLAPSE`) 및 하단 고정 독백
13. `13-stage4-2-96shadows-cleave-390x844.png` — 제4-2장 클라이맥스 제2막: 96개 정죄의 그림자를 수직으로 가르는 `56px` 은혜의 황금 빛길(`GRACE_PATH_CLEAVE`)
14. `14-stage4-2-dawn-embrace-390x844.png` — 제4-2장 클라이맥스 제3막: 포옹 실루엣 아래 차오르는 새벽 노을(`DAWN_EMBRACE`)
15. `15-ending-starry-rank-summary-390x844.png` — 유대 별밤 엔딩 `Way Back Home` 로고 및 2줄 순위 요약 배지
16. `16-projector-dashboard-1280x800.png` — 강당 프로젝터용 `1280x800 /?dashboard=1` 실시간 명예의 전당 듀얼 TOP 10 대시보드
