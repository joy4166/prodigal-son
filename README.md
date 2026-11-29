# Way Back Home · 돌아온 탕자: 함께 집으로 (v4.0)

> **누가복음 15장 11-32절** (돌아온 둘째 아들과 문밖에 선 맏아들의 비유) 기반  
> **청소년·청년 수련회 맞춤 2-4인 실시간 협동 2D 픽셀 모바일·태블릿 웹 교육 게임 (`8-11분` 전 구간 `100%` 완주 설계)**

한 명의 캐릭터(**탕자**)를 조원 2-4명이 방향키를 나누어 맡아 **8개의 `48x48` (`768x768 px`) 광폭 2D 스크롤 월드**를 함께 걸으며 말씀의 흐름을 체감합니다.  
v4.0에서는 설명문을 읽느라 멈추지 않도록 **3초 4모드 로비(`방 만들기` / `방 입장하기` / `혼자 연습` / `랭킹 보기`)**, **QR 1-Tap 합류**, **인게임 중복 해설창 숨김 & `<= 16자` 상단 행동 배너**, **통로 정중앙 바닥 황금 발자국**, **4개 큰 장(`1장`-`4장`) 완전 교란 화살표**, 그리고 **Stage 2 누적 자비 보정**을 전면 도입했습니다.

---

## 1. 로컬 실행 및 접속 안내 (Local Quick Start)

**필수 환경**: Node.js `v22.0.0` 이상 (권장: `v26.x`, 외부 DB·빌드 불필요)

```powershell
cd c:\Antigravity\Development\return-of-the-prodigal
npm.cmd install
npm.cmd start
```

서버가 켜지면 **`http://localhost:3000`** 에서 바로 실행됩니다 (`PORT` 환경변수 변경 가능).

| 용도 | 접속 주소 |
| :--- | :--- |
| **수련회 로비 (2-4인 방 만들기·입장 / 1인 혼자 연습 / 랭킹)** | `http://localhost:3000` |
| **강당 프로젝터용 실시간 명예의 전당 대시보드** | `http://localhost:3000/?dashboard=1` |
| **QR 1-Tap 방 초대 링크** | `http://localhost:3000/?room=ABCD` |
| **1인 솔로 즉시 체험 / 스테이지 점프** | `http://localhost:3000/?solo=1` 또는 `/?solo=1&debugStage=STAGE_2_1` |
| **실시간 헬스체크 / 리더보드 API** | `http://localhost:3000/healthz`, `http://localhost:3000/api/leaderboard` |

---

## 2. v4.0 핵심 개편 내역 (청소년 실플레이 검증 완료)

### A. 3초 무독해 로비 & QR 1-Tap 바로 입장 (`data-entry-mode`)
- **홈(`home`)**: 로고와 제목 아래 거대한 **`방 만들기`** · **`방 입장하기`** 두 버튼과 보조 **`혼자 연습`** · **`랭킹 보기`** 만 노출해 첫 화면에서 고민 시간을 없앴습니다.
- **QR 초대(`invite`, `/?room=XXXX`)**: 방 코드 입력칸·방 만들기 버튼·설명글을 모두 감추고 **`초대받은 방 [XXXX]` + `내 이름` + `[XXXX] 방 바로 입장하기!`** 버튼 1개만 띄워 지각 조원도 2초 만에 합류합니다.
- **무스크롤 4인 대기실**: `360x660` 소형 폰에서도 스크롤 `0px`로 4명 배지와 내 황금 화살표 칩(`.is-me`), **`출발하기!`** 버튼이 한눈에 들어옵니다.

### B. 단일 초점 인게임 UX & 통로 중앙 바닥 황금 발자국
- **만화·아케이드 대사창 분리**: `#narrative-dock`은 `PROLOGUE`/`EPILOGUE` 만화에서만 표시하고 `STAGE_1_1`-`STAGE_4_2`에서는 숨기며, `1024x768` 아이패드 가로 화면에서는 우측 조작 영역이 세로 전체(`grid-row: 2 / 4`)로 자동 확장됩니다.
- **2줄 상단 HUD (`#hud-goal-banner <= 16자`)**: `360x660`에서도 글자 잘림 없이 현재 우선 행동(연타 회복·허기/등불 위기·노란 발판·황금 발자국 안내)을 1줄 황금 배너로 즉시 알려줍니다.
- **통로 정중앙 바닥 황금 발자국**: `WorldRenderer`가 벽 인접 페널티가 반영된 `48x48` 경로(`computeGuidancePathTiles`)로 통로와 열린 성문 한가운데에 `24px` 간격 교차 황금 픽셀 발자국(`5x7 px`, `6Hz` 파동)을 깔고, `moveProdigalSubstepped()`의 `<= 6px` 코너 슬라이드 보정으로 분담 조작 시 문턱 걸림을 없앴습니다.
- **단일 말풍선 무겹침**: `#world-speech-bubble`은 일반 주행 중 진행 방향 발자국의 반대쪽에 붙고, 클라이맥스 때는 하단에 고정(`.is-climax-docked`)되어 `ny <= 0.72` 죄책감 알약과 겹치지 않습니다.

### C. 4개 큰 장 완전 교란 배정 & 성경 서사 중심 밸런스
- **4장 완전 교란(`isStrictPerSlotDerangement`)**: 같은 장 내(`1-1`=`1-2`, `2-1`=`2-2`, `3-1`=`3-2`, `4-1`=`4-2`)에서는 담당 화살표가 유지되어 혼란을 줄이고, 다음 큰 장(`2-1`, `3-1`, `4-1`)으로 넘어갈 때만 **모든 조원이 예외 없이 새로운 방향키**로 교체됩니다.
- **억지 오락실 기믹 10종 제거 & 광폭 복도(`4-5타일`)**: `timed_gate`, `slippery_zone`, `crumble_tile`, `trap_ambush`, `sand_whirlwind` 등 복잡했던 10종 함정을 8개 라이브 맵에서 걷어내고, 누가복음 15장 메시지(허랑방탕한 1장 -> 돼지우리와 쥐엄열매 2장 -> 광야 바람과 4종 신기루·회개 3장 -> 기억의 등불과 96그림자를 가르는 아버지의 황금 빛길 4장)에만 집중하도록 재설계했습니다.
- **Stage 2 100% 완주 자비 보정**: 본선 최단 경로(`trueShortest`) 위에 `carob_pod` 8개 이상(총 12개, 연두·황금 후광 + 3타일 봉쇄 탈출 루프 증명)을 배치하고, 허기 감소 완화(`2.6/s`, 최저 속도 `72%`)와 추심원 감속(`40 px/s`), 리셋 시 열매 즉시 재생성 및 **3회 이상 리셋 시 추심원 정지(`stageRetries >= 3`)** 를 적용해 서툰 4인 조도 `20/20 (100%)` 평균 `9.40분` 안에 완주합니다.

---

## 3. 자동화 검증 및 에셋 생성 스크립트

Windows PowerShell 환경에서는 `npm.cmd`를 사용합니다:

```powershell
# 1) 단위·프로토콜·4장 완전 교란·8맵 BFS/자비·12종 엔진 기믹 테스트 (13/13 PASS)
npm.cmd test

# 2) 서툰 초6-중1 4인 협동 20팀 전 구간 완주 시뮬레이션 (20/20 CLEAR, 평균 9.40분)
npm.cmd run test:kids

# 3) 5종 멀티 뷰포트(360/390/768/1024/1280) 브라우저 협동 E2E (0px 오버플로)
npm.cmd run test:e2e

# 4) 60개 룸 / 200명 + 4 대시보드 동시 20Hz 부하 테스트
npm.cmd run test:load

# 5) 맵/타일 재생성 및 16장 마일스톤 스크린샷 일괄 캡처
npm.cmd run gen:maps
npm.cmd run screenshots
```

---

## 4. 배포 및 수련회 현장 운영 가이드 (`render.yaml`)

- **라이브 배포 URL**: `https://way-back-home.onrender.com` · **강당 대시보드**: `https://way-back-home.onrender.com/?dashboard=1`
- 방 상태(`RoomManager`)와 실시간 랭킹이 단일 Node 프로세스 메모리에서 동작하므로 Render 배포 시 **Single Instance(`1대`)** 구성을 유지하고 `/healthz`에 UptimeRobot(5분 주기)을 연결해 무료 플랜에서도 슬립 없이 사용할 수 있습니다.
- 세부 품질 검증 수치는 [QA_REPORT.md](file:///c:/Antigravity/Development/return-of-the-prodigal/docs/QA_REPORT.md), 기획·아트·대본 기준서는 [MASTER_PLAN.md](file:///c:/Antigravity/Development/return-of-the-prodigal/docs/MASTER_PLAN.md), [ART_BIBLE.md](file:///c:/Antigravity/Development/return-of-the-prodigal/docs/ART_BIBLE.md), [NARRATIVE_SCRIPT.md](file:///c:/Antigravity/Development/return-of-the-prodigal/docs/NARRATIVE_SCRIPT.md)에서 확인할 수 있습니다.
