# 돌아온 탕자: 함께 집으로 — 최종 품질 보증 및 200인 부하 검증 리포트 (`QA_REPORT.md`)

> **검증 일자**: 2026-11-28  
> **검증 담당**: `qa-verifier` (Arcade Level Designer, Mobile UX & Load Test QA Engineer)  
> **검증 대상 환경**: Node.js v26.13.1 ESM (`.mjs`), Windows PowerShell (`npm.cmd`), Headless Chrome (`390×844 @2x` 모바일 세로 뷰포트 및 `360×660` 소형 인앱 브라우저 뷰포트)  
> **최종 판정**: **PASS (수련회 150~200명 실전 투입 적합 — 전 항목 합격)**

---

## 1. 검증 총괄 요약 (Executive Summary)

| 검증 영역 | 실행 명령어 | 결과 | 핵심 지표 요약 |
| :--- | :--- | :---: | :--- |
| **단위·프로토콜·룸 통합 테스트** | `npm.cmd test` (`room-and-roles.test.mjs`) | **PASS (8/8)** | 1P~4P 방향 매트릭스, 단절 슬롯 라운드로빈 위임(`fallbackDirs`), 방장 자동 승계, 로비 유령 슬롯 압축, 중도 재접속 하이드레이션 검증 완료 |
| **스테이지 1~4 기믹·내러티브 검증** | `npm.cmd test` (`stage-mechanics.test.mjs`) | **PASS (6/6)** | 15종 스프라이트·4종 맵(`1200` 타일) 스키마 일치, 지수 부채·왕좌 강제 파산, 허기 곡선·열매 리스폰, 결정론적 5초 모래폭풍·회개 풍압 잠금, 포위 스턴·맨발의 아버지 구원 파동 검증 완료 |
| **1P·2P·3P·4P 멀티탭 모바일 E2E** | `npm.cmd run test:e2e` (`e2e-coop.test.mjs`) | **PASS (1/1, 총 10탭)** | `390×844` 모바일 터치 환경에서 1P 솔로 멀티터치(`pointerId`), 2P 축 교대, 3P 전 스테이지 순환 여정 완주, 4P 시계방향 순환 검증 (`console.error` **0건**, `pageerror` **0건**, HTTP 4xx/5xx **0건**) |
| **60룸 / 200인 동시 부하 테스트** | `npm.cmd run test:load` (`load-test-200p.mjs`) | **PASS** | 30초간 60개 활성 룸(200 WebSocket, `20Hz` 입력 = 총 `102,600` 입력 전송): 비정상 연결 끊김 **0건**, 서버 에러 **0건**, 피크 RSS **`89.3 MB`** (`< 300 MB`), WS RTT **p95 `5.49 ms`** (`< 50 ms`), 서버 30Hz 틱 드리프트 **p99 `15.83 ms`** (`< 50 ms`) |
| **모바일 인체공학 & 시각 검수** | `npm.cmd run screenshots` (`capture-screenshots.mjs`) | **PASS (10/10)** | `390×844` 및 `360×660` 뷰포트 세로 스크롤 오버플로 `0px`, 캔버스 베젤 밀착비 `0.989`, 전 터치 버튼 `>= 48×48px`, 한글 단어 단위 줄바꿈(`keep-all`) 및 특수기호 깨짐 `0건` |

---

## 2. 단위 및 스테이지 메커니즘 테스트 상세 (`npm.cmd test`)

총 **14개 테스트 케이스** (`~390ms` 내 결정론적 통과):

1. **`tests/room-and-roles.test.mjs` (8 tests)**:
   - 논리 해상도(`320×288`), 타일(`16px`), 틱(`30Hz`)/스냅샷(`20Hz`), 발밑 앵커 기준 `PLAYER_HITBOX` 및 12종 `ENTITY_HITBOXES` AABB 정확도 검증.
   - Stage 1 지수 부채 공식 `Math.round(4_500_000 * Math.pow(1.55, temptationHits))` 및 Stage 2 허기 이동속도 곡선 `0.38 + 0.62 * (hunger / 100)` 수학적 일치 검증.
   - **1P / 2P(홀짝 스테이지 축 교대) / 3P(Dual-Key 길잡이 슬롯 0→1→2→0 순환) / 4P(시계방향 1키 순환)** 매트릭스 전수 검증: 모든 스테이지에서 팀 합집합이 항상 4방향(`UP, DOWN, LEFT, RIGHT`)을 완전히 커버함.
   - `getEffectiveDirections` 이탈자 위임 검증: 2P/3P/4P 중 임의 슬롯 연결 해제 시 남은 활성 슬롯에 누락 없이 방향키가 분배되어 진행 불능(Soft-lock) 원천 차단.
   - C2S/S2C 프로토콜 스키마 검증, XSS 닉네임 정화, `GET /healthz`, 정적 에셋 `ETag` (`304 Not Modified`), `MIN_PLAYERS` / `NOT_HOST` / `ALREADY_STARTED` 방어, 방장 자동 승계(`hostSlot`), 비인가 방향 입력 서버 마스킹, 로비 탭 종료 유령 슬롯 자동 정리(`start_game`), 프롤로그 동의 중 이탈 시 자동 진행 검증.

2. **`tests/stage-mechanics.test.mjs` (6 tests)**:
   - `public/assets/sprites/sprites-manifest.json`(15종 스프라이트)과 `shared/constants.mjs` 히트박스 1:1 일치 및 `stage1..4.json` `20×60`(`1200` 타일) 스키마·스폰/체크포인트 보행 가능 여부 검증.
   - **프롤로그**: 4컷 감상 후 전원 `[유산 수락하기]` 일치 시 `WEALTH_DEPOSIT` (`₩ 100,000,000`) 발생 및 `STAGE_1` 전환.
   - **제1장 (먼 나라의 화려한 거리)**: 체크포인트 사망 없이 지수 부채가 음수 적자까지 누적되며, `luxury_chest` 1회성 개봉 보장, 북단 도달 불가 황금 왕좌 함정(`y <= 176`) 진입 시 `BANKRUPTCY_CLIMAX` 발동 → `-₩ 9,999,999,999` 강제 추심 → 누더기(`prodigal_ragged`) 전환 → `STAGE_2` 진입.
   - **제2장 (돼지우리의 기근)**: `ROLE_INTRO`(`2.0초`) 동안 허기 `100` 보존, 이후 초당 `5.5` 감소 및 속도 감쇠, `carob_pod` 획득 시 `+28` 회복 및 `8.0초` 재생성(기아 소프트락 방지), `pig`/`creditor`/탈진 시 활성 체크포인트 복귀 및 허기 `100` 회복 검증.
   - **제3장 (광야의 모래폭풍과 신기루)**: 동일 `windSeed`에 대한 100% 결정론적 풍향 시퀀스, 전환 `1.2초` 전 `windWarnDir` 사전 경고, `mirage_house` 반경 `36px` 소멸 및 `0.70x` 감속, 북단 회개 언덕(`y <= 112`) 진입 시 `REPENTANCE_PROMPT` 풍압 완전 잠금(`windPush = 0`)으로 남풍에 밀려 프롬프트가 풀리는 현상 차단.
   - **제4장 → 에필로그 → 나눔 카드**: `accuser_shadow` 남쪽 넉백(`+28px`), 북단(`y <= 224`) 10개 그림자 완전 포위 스턴(`2.2초` 입력 무효화) → 맨발의 아버지(`father`) 질주 및 황금 은혜 파동(`shockwave`)으로 모든 정죄의 그림자 소멸 → `prodigal_restored` 예복·가락지 회복 후 대문 입장 → 에필로그 4컷 → `COMPLETE` 여정 통계 요약 검증.

---

## 3. 멀티탭 모바일 브라우저 E2E 및 클린 콘솔/네트워크 검증 (`npm.cmd run test:e2e`)

Headless Chrome 모바일 에뮬레이션(`390×844`, `deviceScaleFactor: 2`, `isMobile: true`, `hasTouch: true`) 위에서 총 **10개의 독립 모바일 브라우저 컨텍스트**를 구동하여 검증하였습니다:

- **1P 솔로 프리뷰 (`/?solo=1`)**: `PointerEvent` 멀티터치(`pointerId=11` `UP` + `pointerId=12` `RIGHT` 동시 터치 후 한쪽 엄지만 해제 시 남은 방향 유지) 정상 작동 확인.
- **2P 협동 모드**: `STAGE_1`(`P1: 상·하`, `P2: 좌·우`) → `STAGE_2`(`P1: 좌·우`, `P2: 상·하`) 축 교대 실시간 반영 확인.
- **3P 협동 전 여정 완주**: 대기실 QR/코드 입장 → 프롤로그 동시 유산 수락 → Stage 1 협동 대각선 이동 → **Stage 1→2→3→4 전 구간 3인 순환 역할 매트릭스 검증** → Stage 3 동시 회개 → Stage 4 맨발의 아버지 구원 및 회복 → 에필로그 맏아들 4컷 → `공동체 나눔 질문` 카드 도달 확인.
- **4P 완전체 협동 모드**: 4개 모바일 탭 동시 접속 후 `STAGE_1`~`STAGE_4` 시계방향 1인 1방향키 순환 배정 전수 확인.
- **브라우저 무결성 결과**:
  - `console.error`: **`0건`**
  - `pageerror` (미처리 예외): **`0건`**
  - 네트워크 요청 실패 / HTTP `4xx·5xx` (404 누락 에셋 포함): **`0건`**

---

## 4. 200인 (60개 룸) 실전 부하 시뮬레이션 결과 (`npm.cmd run test:load`)

수련회 현장의 최대 동시 피크 상황을 재현하기 위해 별도 OS 프로세스로 격리 구동된 `server/index.mjs` 서버에 **60개 활성 룸 / 200명 동시 WebSocket 클라이언트**(`2인방 10개 + 3인방 20개 + 4인방 30개 = 60룸, 200명`, `STAGE_1~4` 균등 분산)를 연결하고 **30초 동안 전 클라이언트가 `20Hz`(`50ms` 주기)로 실시간 방향 입력을 전송**하였습니다.

| 측정 항목 | 합격 기준 (Gate) | 실측 결과 | 판정 |
| :--- | :---: | :---: | :---: |
| **동시 활성 룸 / 동시 접속자 수** | `60 룸 / 200 명` | **`60 룸 / 200 명`** | **PASS** |
| **비정상 소켓 연결 끊김 (Dropped Connections)** | `0 건` | **`0 건`** | **PASS** |
| **서버 미처리 예외 / 프로토콜 에러** | `0 건` | **`0 건`** | **PASS** |
| **격리 서버 피크 메모리 (Peak RSS)** | `< 300 MB` | **`89.3 MB`** | **PASS (여유율 70%)** |
| **WebSocket 브로드캐스트/RTT 지연 (p50 / p95 / p99)** | `p95 < 50 ms` | **`0.78 ms` / `5.49 ms` / `10.51 ms`** | **PASS** |
| **서버 30Hz 시뮬레이션 틱 드리프트 (p99)** | `< 50 ms` | **`15.83 ms`** | **PASS** |
| **클라이언트 스냅샷 수신 주기 / 지터 p95** | `~20 Hz` / `< 50 ms` | **`20.1 Hz` / `15.0 ms`** | **PASS** |
| **30초 총 처리 메시지량 / 송수신 대역폭** | — | 입력 `102,600건`, 수신 `124,778건` (`4.22 MB/s`) | **안정** |

---

## 5. 마일스톤 모바일 스크린샷 아카이브 (`docs/screenshots/`)

`390×844 @2x` 모바일 세로 화면에서 캡처 및 육안 검수(`read_file`)를 완료한 10장의 공식 마일스톤 스크린샷이 `docs/screenshots/`에 수록되어 있습니다:

1. `01-lobby-coop.png` — 3인 협동 대기실, 실시간 초대 QR 코드 및 1장 방향 배정 배지
2. `02-prologue-inheritance-sync.png` — 프롤로그 제4컷(문턱에서 바라보시는 아버지) 및 `[유산 수락하기 (₩ 100,000,000)]` 협동 독
3. `03-stage1-street-temptation.png` — 제1장 먼 나라의 화려한 거리, 사치품 상자·거짓 친구 및 2× 픽셀 방향 패드
4. `04-stage1-throne-bankruptcy.png` — 제1장 도달 불가 황금 왕좌 벨벳 차단선과 `-₩ 9,999,999,999` 강제 파산 클라이맥스
5. `05-stage2-pigsty-carob.png` — 제2장 돼지우리의 기근, 허기·속도 게이지 및 3P 순환 2방향(`◀왼쪽·▲위`) 패드
6. `06-stage3-desert-wind-mirage.png` — 제3장 광야 모래폭풍 `1.2초` 사전 풍향 경고(`[주의]`) 및 오아시스 신기루 집
7. `07-stage4-shadows-encirclement.png` — 제4장 북단 10개 정죄의 그림자 포위 스턴 및 대문 앞에서 기다리시는 아버지
8. `08-stage4-father-barefoot-rescue.png` — 제4장 맨발로 달려오신 아버지의 포옹과 제일 좋은 옷·가락지(`prodigal_restored`) 회복
9. `09-epilogue-elder-brother-wilderness.png` — 에필로그 제4컷 잔칫집 문밖 맏아들과 광야로 걸어가는 내면의 또 다른 탕자
10. `10-complete-reflection-card.png` — 완주 요약 및 수련회 조별 대화를 위한 3대 `공동체 나눔 질문` 카드
