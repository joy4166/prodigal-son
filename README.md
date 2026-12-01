# Way Back Home · 돌아온 탕자: 함께 집으로 (v4.1)

> **누가복음 15장 11-32절** (돌아온 둘째 아들과 문밖에 선 맏아들의 비유) 기반  
> **청소년·청년 수련회 맞춤 2-4인 실시간 협동 2D 픽셀 모바일·태블릿 웹 교육 게임 (`8-11분` 전 구간 완주 설계)**

한 명의 캐릭터(**탕자**)를 조원 2-4명이 방향키를 나누어 맡아 **8개의 `48x48` (`768x768 px`) 2D 스크롤 월드**를 함께 걸으며 말씀의 서사를 체험합니다.  
v4.1에서는 v4.0의 **4모드 직관 로비(`home`/`create`/`join`/`invite`)**, **`?room=` QR 원탭 합류**, **4챕터 엄격 교란 화살표 순환(`1-1`=`1-2`, `2-1`/`3-1`/`4-1` 전환 시 전원 교체)**, **단일 `#hud-goal-banner`**를 유지하면서, 4개 장의 게임플레이 긴장감·다양한 지형 기믹·자발적 무릎 꿇림 클라이맥스·무잘림 52금화 연출·모듈형 아키텍처를 전면 업그레이드했습니다.

---

## 1. 로컬 실행 및 접속 안내 (Local Quick Start)

**필수 환경**: Node.js `v22.0.0` 이상 (검증 환경: `v26.13.1`, 외부 DB·빌드 도구 불필요)

```powershell
cd c:\Antigravity\Development\return-of-the-prodigal
npm.cmd install
npm.cmd start
```

서버가 켜지면 **`http://localhost:3000`** 에서 바로 실행됩니다 (`PORT` 환경변수로 포트 변경 가능).

| 용도 | 접속 주소 |
| :--- | :--- |
| **수련회 로비 (2-4인 방 만들기·입장 / 1인 혼자 연습 / 랭킹)** | `http://localhost:3000` |
| **강당 프로젝터용 실시간 명예의 전당 대시보드** | `http://localhost:3000/?dashboard=1` |
| **QR 1-Tap 방 초대 링크** | `http://localhost:3000/?room=ABCD` |
| **1인 솔로 즉시 체험 / 스테이지 점프** | `http://localhost:3000/?solo=1` 또는 `/?solo=1&debugStage=STAGE_2_1` |
| **실시간 헬스체크 / 리더보드 API** | `http://localhost:3000/healthz`, `http://localhost:3000/api/leaderboard` |

---

## 2. v4.1 게임플레이 및 연출 핵심 특징

### A. 4모드 로비 · QR 합류 · 단일 `#hud-goal-banner` · `#fx-overlay-layer` 52금화 분수
- **4모드 로비 (`home`/`create`/`join`/`invite`) & `?room=` QR 합류**: 첫 화면에서 `방 만들기`, `방 입장하기`, `혼자 연습`, `랭킹 보기`를 즉시 선택할 수 있으며, QR 링크(`?room=XXXX`)로 접속하면 이름 입력 후 원탭으로 합류합니다.
- **4챕터 엄격 교란 화살표 (`computeStageRoleSchedule`)**: 같은 장 내(`1-1`=`1-2`, `2-1`=`2-2`, `3-1`=`3-2`, `4-1`=`4-2`)에서는 담당 방향키를 유지하고, `2-1`, `3-1`, `4-1`로 넘어갈 때만 모든 조원의 화살표가 겹치지 않게 새 방향으로 바뀝니다.
- **단일 상단 `#hud-goal-banner`**: 아케이드 구간(`STAGE_1_1`-`STAGE_4_2`)에서는 `#narrative-dock`을 숨기고 상단 단일 `#hud-goal-banner`로 현재 목표를 안내합니다.
- **프롤로그 Cut 3 `#fx-overlay-layer` 52금화 분수**: `#screen-game` 전체를 덮는 `#fx-overlay-layer`를 통해 52개 픽셀 금화가 `320x288` 캔버스 베젤에 잘리지 않고 유산 주머니에서 `#hud-primary-stat`(`₩ 100,000,000`)까지 포물선을 그리며 날아갑니다.

### B. 장별 핵심 메커니즘 (1장-4장)
- **Stage 1 (황금 보너스 유혹 · 중독 · 왕좌 전 파산)**:
  - `luxury_chest`, `wine_table`, `feast_cart`, `party_dancer`, `temptress`가 황금 후광, 폭죽, `1.28x` 이동 속도 버프와 함께 `addictionStacks`를 쌓습니다.
  - 중독 스택이 쌓일수록 `2.2s` 지연 청구서 폭탄(`BILL_BOMB`) 금액과 `false_friend` 거머리 추격이 거세지며, Stage 1-2의 필연적 연회 통로(`funnel`)를 거쳐 황금 왕좌 도달 전 반드시 적자(`wealth < 0`) 상태가 됩니다.
- **Stage 2 (2입구 순환 돼지우리 & 빚쟁이 추격)**:
  - 본선 최단 경로에는 무료 쥐엄열매가 없고, 돼지가 지키는 2입구 순환 돼지우리 루프 내부에만 `carob_pod`가 배치됩니다.
  - 초당 `4.5/s` 허기 감소와 `1.7s` 내 등장하는 `74 px/s` 속도 `pursuer_creditor` 추격으로 긴장감을 유지하되, 반복 실패 시 `stageRetries >= 2`부터 자비 보정(3회차 추심원 정지)이 작동합니다.
- **Stage 3 (가시벽 협곡 · 사막 돌풍 · 모래 회오리)**:
  - 양측 협곡 벽면을 촘촘한 `cactus` 가시벽 벨트가 감싸고 있으며, `1.2s` 예고 후 `55 px/s` 돌풍이 불어 바위 방풍 쉼터와 역풍 협동 조작이 필요합니다.
  - `sand_whirlwind`에 닿으면 들려 올라간 뒤 이전 드롭존으로 떨어지며, 가시벽 충돌 시 반발과 `0.8s` 가시 스턴(`THORN_STUN`, 반복 충돌 시 후방 밀침)이 적용됩니다.
- **Stage 4 (`memory_lantern` 제거 & 자발적 무릎 꿇림 클라이맥스)**:
  - `memory_lantern`을 완전히 제거해(`0`건) 길 위에서 스스로 죄책감을 지울 수 없도록 구성했습니다.
  - Stage 4-2에서 아버지 집 문턱 시야에 닿으면 죄책감이 `100%`에 차오르며 아들이 스스로 무릎을 꿇고(`SELF_COLLAPSE`, 화면 흔들림 + 2박자 독백), 뒤이어 96개 정죄의 그림자가 3중 파동으로 포위한 뒤(`ENCIRCLEMENT_STUN`), 아버지가 달려와 `56px` 수직 황금 빛길(`GRACE_PATH_CLEAVE`)을 열고 포옹하며 `DAWN_EMBRACE`로 모든 그림자를 녹입니다.

### C. 8개 맵 다양화 지형 기믹 & `>= 12s` 조건부 힌트 발자국
- 8개 `48x48` 맵 전체에 장별 지형 기믹(`slippery_zone`, `current_stream`, `bouncer_guard`/`creditor` 시야각 잠입 + `hay_shelter`, `rolling_barrel`, `timed_switch` -> `timed_gate`, `crumble_tile`)을 조합하고 `scripts/map-proofs.mjs`로 통행 가능성과 공정성을 수학적으로 검증합니다.
- 상시 바닥 발자국은 꺼 두고, 팀이 목표 방향으로 유효 진전 없이 `>= 12초`(`noProgressSec >= 12`) 정체될 때만 바닥에 은은한 힌트 발자국이 서서히 나타납니다.

---

## 3. 모듈형 코드 아키텍처

| 영역 | 주요 파일 | 역할 |
| :--- | :--- | :--- |
| **단일 진실 공급원 (`shared/`)** | `shared/constants.mjs`, `shared/protocol.mjs` | 스테이지 밸런스, `34`종 엔티티 히트박스, 4챕터 교란 화살표 스케줄, WebSocket 프로토콜 검증 |
| **권위 서버 (`server/`)** | `server/index.mjs`, `server/room-manager.mjs`, `server/leaderboard.mjs`, `server/game-sim.mjs`, `server/sim-stage-rules.mjs`, `server/sim-climax.mjs` | HTTP/WS 서버, 룸 생명주기·리더보드 안티치트, 30Hz 물리 시뮬레이션, 1-4장 규칙 및 클라이맥스 상태 머신 분리 |
| **클라이언트 (`public/`)** | `public/index.html`, `public/css/style.css`, `public/js/main.mjs`, `public/js/comic-player.mjs`, `public/js/renderer.mjs`, `public/js/renderer-fx.mjs`, `public/js/renderer-guidance.mjs` | 4모드 로비/HUD/터치패드, `#fx-overlay-layer` 52금화 연출, 픽셀 렌더러·FX·`>= 12s` 조건부 길 안내 분리 |
| **생성·검증 (`scripts/`, `tests/`)** | `scripts/generate-maps.mjs`, `scripts/map-proofs.mjs`, `scripts/generate-sprites.mjs`, `scripts/playtest-4kids-sim.mjs`, `scripts/load-test-200p.mjs`, `scripts/capture-screenshots.mjs`, `tests/*.test.mjs` | `8`맵 및 `37`종 스프라이트 생성, BFS/루프 수학 증명, 4인 조 시뮬레이터, 200인 부하, 5뷰포트 E2E, 16장 스크린샷 캡처 |

---

## 4. 자동화 검증 및 에셋 생성 스크립트 (Windows PowerShell)

Windows PowerShell 환경에서는 `npm.cmd`를 사용합니다:

```powershell
# 1) 단위·프로토콜·4장 교란·8맵 증명·Tier-5 보안 하드닝 테스트 (14/14 PASS)
npm.cmd test

# 2) 서툰 4인 청소년 20팀 전 구간 완주 시뮬레이션 (20/20 CLEAR)
npm.cmd run test:kids

# 3) 5종 멀티 뷰포트(360/390/768/1024/1280) 브라우저 협동 E2E (0px 오버플로)
npm.cmd run test:e2e

# 4) 60개 룸 / 200명 + 4 대시보드 동시 20Hz 부하 테스트
npm.cmd run test:load

# 5) 맵 재생성 및 16장 공식 마일스톤 스크린샷 캡처
npm.cmd run gen:maps
npm.cmd run screenshots
```

---

## 5. 배포 및 문서 링크 (`render.yaml`)

- **운영 가이드**: 방 상태(`RoomManager`)와 리더보드가 단일 Node 프로세스 메모리에서 동작하므로 Render 배포 시 Single Instance 구성을 유지하고 `/healthz` 헬스체크를 연결합니다.
- **문서**: 세부 검증 수치 및 Tier-5 적대적 점검 결과는 `docs/QA_REPORT.md`, 기획·아트·대본 기준서는 `docs/MASTER_PLAN.md`, `docs/ART_BIBLE.md`, `docs/NARRATIVE_SCRIPT.md`에서 확인할 수 있습니다.
