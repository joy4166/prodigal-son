# Way Back Home (돌아온 탕자: 함께 집으로) v2.0 — 최종 품질 보증 및 200인 부하 검증 리포트 (`QA_REPORT.md`)

> **검증 일자**: 2026-11-28  
> **버전**: v2.0 (`MASTER_PLAN.md` v2.1 · `ART_BIBLE.md` v2.1 · `NARRATIVE_SCRIPT.md` v2.1 기준)  
> **검증 담당**: `qa-verifier` (Arcade Level Designer, Mobile UX & Load Test QA Engineer)  
> **검증 대상 환경**: Node.js ESM (`.mjs`), Windows PowerShell (`npm.cmd`), Headless Chrome (`390×844 @2x` 모바일 세로 뷰포트 및 `360×660 @2x` 소형 인앱 브라우저 뷰포트)  
> **최종 판정**: **PASS (`[APPROVED]` — 10~15분 협동 볼륨 및 수련회 150~200명 실전 투입 전 항목 합격)**

---

## 1. 검증 총괄 요약 (Executive Summary)

| 검증 영역 | 실행 명령어 | 결과 | 핵심 지표 요약 |
| :--- | :--- | :---: | :--- |
| **단위·프로토콜·룸 통합 테스트** | `npm.cmd test` (`room-and-roles.test.mjs`) | **PASS (8/8)** | `48×48`(`768×768px`) 광역 규격, 11개 `STAGES` & `STAGE_ALIASES`, 25종 `ENTITY_HITBOXES`, `withSubjectParticle` 한국어 조사, 8단계 1P~4P 순환 매트릭스, `STAGE_BRIEFING` 동기화 및 순서 보장 재접속 하이드레이션(`room_joined` #1) 검증 완료 |
| **8개 서브스테이지 Grid-BFS & 기믹 검증** | `npm.cmd test` (`stage-mechanics.test.mjs`) | **PASS (7/7)** | 28종 스프라이트 바이트 일치, 8종 `48×48` 맵 실제 타일 Grid-BFS 증명(합산 **`26,704 px`** 체인 / **`27,344 px`** 풀 루트, 전 방향 `>= 17.9%`), `<= 4px` 벽·닫힌 성문 관통 차단, 영구 성문 래치, Stage 1~4 클라이맥스·회복 전수 검증 |
| **1P·2P·3P·4P 멀티탭 모바일 E2E** | `npm.cmd run test:e2e` (`e2e-coop.test.mjs`) | **PASS (1/1, 총 10탭)** | `390×844` 및 `360×660` 뷰포트에서 1P 멀티터치(`pointerId`), 2P 축 교대, 3P 8개 서브스테이지 전 여정 완주 + 별밤 엔딩(`LOGO_HOLD` → `READY` → 로비 복귀), 4P 시계방향 순환 검증 (`console.error` **0건**, `pageerror` **0건**, HTTP `4xx/5xx` **0건**) |
| **60룸 / 200인 동시 부하 테스트** | `npm.cmd run test:load` (`load-test-200p.mjs`) | **PASS** | 8개 서브스테이지(`STAGE_1_1..STAGE_4_2`)에 분산된 60개 활성 룸 / 200 WebSocket(`20Hz` 입력, 30초간 `113,600` 입력): 비정상 연결 끊김 **0건**, 서버 에러 **0건**, 피크 RSS **`94.6 MB`** (`< 300 MB`), WS RTT **p95 `12.43 ms`** (`< 50 ms`), 30Hz 틱 드리프트 **p99 `17.91 ms`** (`< 50 ms`) |
| **모바일 인체공학 & 마일스톤 스크린샷** | `npm.cmd run screenshots` (`capture-screenshots.mjs`) | **PASS (14/14)** | `390×844` 및 `360×660` 4P 장문 한글 닉네임 환경 세로/가로 스크롤 오버플로 **`0px`**, 스테이지 제목 말줄임(`…`) 잘림 **`0건`**, 컷신 중 터치 패드 잠금·디밍 정상 작동 |

---

## 2. 8개 광역 `48×48` (`768×768px`) 서브스테이지 실제 타일 Grid-BFS 증명

단순 `waypoints[]` 직선거리 합산이 아닌, 실제 `layers.collision` `48×48`(`2,304` 타일) 충돌 격자 위에서 수학적 최단 경로(Grid-BFS)로 검증한 결과입니다 (`tests/stage-mechanics.test.mjs` 자동 강제 검증):

| 서브스테이지 | 맵 파일 | 닫힌 성문 우회 여부 | 경유 체인 Grid-BFS 최단 거리 | UP 비중 | DOWN 비중 | LEFT 비중 | RIGHT 비중 | 판정 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`STAGE_1_1`** | `stage1_1.json` | 차단됨 (`null`) | **`3,472 px`** (`>= 2,000`) | `28.6%` | `20.3%` | `27.6%` | `23.5%` | **PASS** |
| **`STAGE_1_2`** | `stage1_2.json` | 차단됨 (`null`) | **`3,328 px`** (`>= 2,000`) | `28.4%` | `28.8%` | `19.2%` | `23.6%` | **PASS** |
| **`STAGE_2_1`** | `stage2_1.json` | 차단됨 (`null`) | **`3,344 px`** (`>= 2,000`) | `23.9%` | `19.6%` | `28.2%` | `28.2%` | **PASS** |
| **`STAGE_2_2`** | `stage2_2.json` | 차단됨 (`null`) | **`3,360 px`** (`>= 2,000`) | `28.1%` | `28.6%` | `23.8%` | `19.5%` | **PASS** |
| **`STAGE_3_1`** | `stage3_1.json` | 차단됨 (`null`) | **`3,312 px`** (`>= 2,000`) | `23.2%` | `36.2%` | `20.3%` | `20.3%` | **PASS** |
| **`STAGE_3_2`** | `stage3_2.json` | 차단됨 (`null`) | **`3,216 px`** (`>= 2,000`) | `29.9%` | `29.9%` | `17.9%` | `22.4%` | **PASS** |
| **`STAGE_4_1`** | `stage4_1.json` | 차단됨 (`null`) | **`3,472 px`** (`>= 2,000`) | `32.3%` | `24.0%` | `24.0%` | `19.8%` | **PASS** |
| **`STAGE_4_2`** | `stage4_2.json` | 차단됨 (`null`) | **`3,200 px`** (`>= 2,000`) | `26.5%` | `30.0%` | `24.0%` | `19.5%` | **PASS** |
| **8개 합산** | **총 `18,432` 타일** | **우회 지름길 `0건`** | **`26,704 px`** (설계 루트 `27,344 px`, 기준 `>= 17,500 px`) | **`27.6%`** | **`27.1%`** | **`23.2%`** | **`22.1%`** | **PASS (`>= 20%`)** |

- **추가 물리·배치 검증**:
  - 8개 전 맵의 모든 순찰 엔티티(`patrol_x`, `patrol_y`, `wander_box`, `orbit`) 600틱(`20초`) 시뮬레이션 중 벽(`collision === 1`) 침범 **`0건`**.
  - 모든 고정 위험물(`wine_table`, `luxury_chest`, `cactus`) 및 `STAGE_3_2` 4종 향수 신기루(`mirage_room`, `mirage_food`, `mirage_smile`, `mirage_house`)가 주 통로 측면에 배치되어 100% 회피 가능함 확인.

---

## 3. 단위·기믹·프로토콜 검증 상세 (`npm.cmd test` — 15/15 PASS)

1. **`tests/room-and-roles.test.mjs` (8 tests)**:
   - `48×48`(`768×768px`) 규격, `PHYSICS.MAX_SUBSTEP_PX = 4`, 25종 `ENTITY_HITBOXES`, `SHADOW_GUILT_TAGS`(8종, `1-byte tagIdx: 0..7` 전송 전용; 원시 문자열 전송 시 프로토콜 검증 즉시 거부) 확인.
   - `withSubjectParticle(name)` 한국어 주격 조사 검증: `'요한' -> '요한이가'`, `'마리아' -> '마리아가'`, `'방장님' -> '방장님이'`, `'방장' -> '방장이'`, `'다니엘' -> '다니엘이'`, 영문 폴백(`'Anna가'`, `'Paul이'`) 완비.
   - 8개 서브스테이지(`STAGE_1_1..STAGE_4_2`) 전반에 걸친 **1P / 2P(짝·홀 축 교대) / 3P(전원 최소 2회 이상 Dual-Key 경험) / 4P(전원 4방향 각 2회씩 시계방향 순환)** 역할 매트릭스 및 단절 슬롯 `getEffectiveDirections` 무결성 검증.
   - 중도 재접속(`reconnectToken`) 시 첫 번째 수신 프레임이 항상 `room_joined`임을 보장하여 프롬프트/브리핑 진행 중 재접속 시의 순서 역전 레이스 원천 차단.

2. **`tests/stage-mechanics.test.mjs` (7 tests)**:
   - **프롤로그 Cut 3 양손 유산 수령 쇼케이스**: `[ 아버지의 유산 두 손으로 받기 ]`(`prologue_accept`) 전원 완료 즉시 `2.8초` `PROLOGUE_DEPOSIT_SHOWCASE`(`promptActive: false, promptId: null`, 52개 회전 `icon_coin.png` 분수 + `+ ₩ 100,000,000 유산 수령!!`) 진입 후 Cut 4(`prologue_cut_3`) → `STAGE_1_1` `STAGE_BRIEFING`(모든 이동·허기·풍압·추격 타이머 일시정지) 진입 검증.
   - **`<= 4px` 서브스텝 충돌 클램핑 & 영구 성문 래치 & 매복 함정**: `64px` 강제 변위 시에도 `16px` 벽 및 닫힌 `gate_door` 관통 불가, `switch_plate` 작동 시 체크포인트 리셋 후에도 `gate_door` 영구 개방 유지, `trap_ambush`(`0.45초` `!` 경고 후 돌진) 생성 해저드의 감쇠 없는 일정 속도 왕복 순찰 및 체크포인트 리셋 시 동적 스폰 엔티티 정리 검증.
   - **제1-1·1-2장**: `false_friend`(`leech_chase` `125px` 추격 + `COIN_LEECH`), `STAGE_1_1 -> STAGE_1_2` 자산·유혹 횟수 승계, 황금 왕좌 `9.5초` 4박자 파산 추락(Beat 1 방장 닉네임 환호 및 `-₩ 9,999,999` 적자 → Beat 2 냉소·산개 → Beat 3 `SPOTLIGHT_ISOLATE` 암전 단독 스포트라이트 `prodigal_ragged` → Beat 4 `FLOOR_DROP` `z < 0` 추락 → `STAGE_2_1`).
   - **제2-1·2-2장**: `pig` 접촉 시 체크포인트 리셋 없는 `64px` 포물선 `PIG_LAUNCH`(`z > 0` 체공 + `-12` 허기), `pursuer_creditor` `2.5초` 지연 등장 및 얇은 격벽 U턴 우회 AI(`hasLineOfSight` + `48×48` 타일 BFS 폴백) + 리셋 시 스폰 캠핑 방지(`2.5초` 디스폰 + 브레드크럼 초기화 + `1.0초` 무적), `STAGE_2_2` 손 흔드는 `father`(`wave` 애니메이션) + `mirage_house` 모래 붕괴(`1.8초`) → `stage2_repent` → `STAGE_3_1`.
   - **제3-1·3-2장**: `62 px/s` 결정론적 모래폭풍(`1.2초` 사전 경고), 바위(`tile 10`) 및 돌담(`tile 11`) 방풍 그늘(`0.2x`), `cactus` `36px` 넉백, `crumble_tile`(`0.65초` 진동 → `3.5초` 함몰), 4종 향수 신기루 소멸 및 회개의 마루 풍압 잠금(`stage3_repent` → `STAGE_4_1`).
   - **제4-1·4-2장 → 에필로그 → 별밤 엔딩**: 체크포인트 리셋 `0회`(`accuser_shadow` `64px` 슬라이드 넉백, `crumble_tile` 안전 휘청거림), `STAGE_4_2` 마당 중앙 360° 40개 정죄의 그림자 3웨이브 포위(`5.8초`, `1-byte tagIdx`) → 대문 빛 폭발 + 맨발 아버지 질주(`3.0초`) + 포옹 임팩트 프리즈(`0.4초`) + **3중 황금 파동(`3.7초`, 40개 그림자 전원 소멸)** → 여유 있는 회복 컷신(`4.0초 × 3줄 = 12.0초`, `prodigal_restored` 변신 및 잔칫상 입장) → 에필로그 4컷 → `COMPLETE`.

---

## 4. 멀티탭 모바일 E2E 및 인체공학 검증 (`npm.cmd run test:e2e`)

Headless Chrome 모바일 에뮬레이션(`390×844 @2x` 및 `360×660 @2x`, `isMobile: true`, `hasTouch: true`)에서 총 **10개 모바일 탭**을 동시 구동하여 검증 완료(`20.8초` 소요):

- **1P 솔로 프리뷰 (`/?solo=1&debugStage=STAGE_1`)**: 레거시 별칭(`STAGE_1 -> STAGE_1_1`) 정규화, `STAGE_BRIEFING` 오버레이 확인, 2D 카메라(`[0..448]×[0..480]`) 및 웨이포인트 나침반 노출, 멀티터치 `pointerId` 독립 대각선 조작 검증.
- **2P 협동 모드**: 타이틀 `way_back_home_logo.png`(`240×84`) 픽셀 무결성 및 `STAGE_1_1`↔`STAGE_1_2` 직교 축 교대 확인.
- **3P 협동 전 여정 완주**: 로비 → 프롤로그 Cut 3 유산 쇼케이스(`2.8초` 버튼 잠금 후 Cut 4 자동 전환) → 8개 서브스테이지 전 구간 역할 순환 확인 → Stage 1-2 스포트라이트 및 비조작 컷신 중 터치 패드 잠금(`.is-cutscene-locked`) → Stage 2-2 아버지 신기루 회개 → Stage 3-2 회개의 마루 → Stage 4-2 고해상도 DOM 죄책감 태그(`#guilt-tags-layer`) 및 3중 황금 파동 → 에필로그 → 미니멀 별밤 엔딩(`2.8초` `LOGO_HOLD` 더블탭 스킵 방지 잠금 → `3.8초` `READY` 해제 → `[ 타이틀로 돌아가기 ]` 클릭 시 로비 초기화 및 `sessionStorage` 정리) 완주 확인.
- **4P 완전체 협동 & 소형 `360×660` 뷰포트 검증**: 8개 서브스테이지 시계방향 순환 확인, 4인 장문 한글 닉네임 및 최장 제목(`제4-2장: 집 앞의 포위망과 아버지의 품`)에서도 가로·세로 오버플로 `0px` 및 제목 잘림 `0건` 확인.
- **클린 콘솔/네트워크 게이트**: `console.error` **`0건`**, `pageerror` **`0건`**, 요청 실패/HTTP `4xx·5xx` **`0건`**.

---

## 5. 200인 (60개 룸 · 8개 `48×48` 서브스테이지) 부하 시뮬레이션 결과 (`npm.cmd run test:load`)

별도 OS 자식 프로세스로 격리 구동된 `server/index.mjs`에 **60개 활성 룸 / 200명 동시 WebSocket 클라이언트**(`10× 2P + 20× 3P + 30× 4P = 200명`, `STAGE_1_1..STAGE_4_2` 각 7~8개 룸 균등 배치)를 연결하고, 전원 `STAGE_BRIEFING` 동기화 통과 후 **30초간 `20Hz` 실시간 입력**을 전송하여 측정하였습니다:

| 측정 항목 | 합격 기준 (Gate) | v2.1 실측 결과 | 판정 |
| :--- | :---: | :---: | :---: |
| **동시 활성 룸 / 동시 접속자 수** | `60 룸 / 200 명` | **`60 룸 / 200 명`** (`STAGE_1_1..4_2` 전 구간 활성) | **PASS** |
| **비정상 소켓 연결 끊김 (Dropped Connections)** | `0 건` | **`0 건`** | **PASS** |
| **서버 미처리 예외 / 프로토콜 에러** | `0 건` | **`0 건`** | **PASS** |
| **격리 서버 피크 메모리 (Peak RSS)** | `< 300 MB` | **`94.6 MB`** (`STAGE_MAP_CACHE` 읽기 전용 공유) | **PASS (여유율 68.5%)** |
| **WebSocket 브로드캐스트/RTT 지연 (p50 / p95 / p99)** | `p95 < 50 ms` | **`2.41 ms` / `12.43 ms` / `15.45 ms`** | **PASS** |
| **서버 30Hz 시뮬레이션 틱 드리프트 (p99)** | `< 50 ms` | **`17.91 ms`** | **PASS** |
| **클라이언트 스냅샷 수신 주기 / 최대 프레임 크기** | `~20 Hz` | **`20.1 Hz`** / 최대 **`3,407 bytes`** (`1-byte tagIdx` 경량화) | **PASS** |
| **30초 총 처리 메시지량 / 대역폭** | — | 입력 **`113,600건`**, 수신 **`127,445건`** (`11.25 MB/s`) | **안정** |

---

## 6. v2.0 공식 모바일 마일스톤 스크린샷 아카이브 (`docs/screenshots/`)

`390×844 @2x` 모바일 세로 뷰포트에서 오버플로 `0px` 및 에러 `0건` 검증과 함께 캡처·육안 검수(`read_file`)를 마친 14장의 v2.0 공식 스크린샷이 `docs/screenshots/`에 수록되어 있습니다:

1. `01-lobby-way-back-home-logo.png` — 수제 픽셀 세리프 로고(`way_back_home_logo.png`, `240×84`)가 적용된 타이틀 입장 화면
2. `02-lobby-coop-3p-qr.png` — 3인 협동 대기실 초대 QR 코드 및 제1-1장 방향 배정 배지
3. `03-prologue-cut3-pouch-aura.png` — 프롤로그 제3컷 황금 유산 주머니 맥동 광채 및 `[ 아버지의 유산 두 손으로 받기 ]`
4. `04-prologue-cut3-coin-fountain.png` — 프롤로그 제3컷 52개 회전 금화(`icon_coin.png`) 분수 쇼케이스 및 `+ ₩ 100,000,000 유산 수령!!`
5. `05-stage1-1-mission-briefing.png` — 제1-1장 출발 전 미션 브리핑 오버레이(픽셀 아이콘, 역할 순환 안내, 실시간 준비 배지)
6. `06-stage1-1-leech-rings-compass.png` — 제1-1장 2D 연회 골목, 유혹 경고 원형 링 및 `18px` 인셋 웨이포인트 나침반
7. `07-stage1-2-throne-spotlight.png` — 제1-2장 황금 왕좌 암전(`SPOTLIGHT_ISOLATE`) 단독 스포트라이트 독백 및 컷신 잠금 패드
8. `08-stage2-1-pig-launch-pursuer.png` — 제2-1장 진흙탕 돼지 `64px` 포물선 비행(`PIG_LAUNCH`) 및 추격 추심원 횃불 광원
9. `09-stage2-2-waving-father-mirage.png` — 제2-2장 메마른 언덕 끝 손 흔드는 아버지(`wave`)와 오아시스 집 신기루 클라이맥스
10. `10-stage3-2-sandstorm-cactus-mirage.png` — 제3-2장 `62 px/s` 모래폭풍 사전 경고, 선인장 및 측면 오아시스 향수 신기루
11. `11-stage4-2-40shadow-guilt-tags.png` — 제4-2장 마당 360° 40개 정죄의 그림자 군집 포위 및 고해상도 한글 죄책감 태그
12. `12-stage4-2-father-triple-shockwave.png` — 제4-2장 맨발로 달려온 아버지의 포옹과 어둠을 흩어버리는 3중 황금 은혜 파동
13. `13-epilogue-cut4-elder-brother.png` — 에필로그 제4컷 잔칫집 문밖 맏아들과 광야로 걸어가는 내면의 그림자 (`[ 엔딩으로 ]`)
14. `14-ending-way-back-home-starry.png` — 유대 별밤 아래 `Way Back Home` 로고와 두 줄의 여운 메시지 및 `[ 타이틀로 돌아가기 ]`
