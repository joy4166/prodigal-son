# 돌아온 탕자: 함께 집으로 (Return of the Prodigal: Home Together)

> **누가복음 15장 11~32절** (돌아온 둘째 아들과 문밖에 선 맏아들의 비유) 기반  
> **150~200명 청소년·청년 수련회용 2~4인 실시간 협동 NDS 픽셀 모바일 웹 아케이드 게임**

한 명의 캐릭터(**탕자**)를 조원 2~4명이 방향키를 나누어 맡아 함께 조종합니다. 유산 1억 원이 순식간에 기하급수적 빚으로 변하는 화려한 거리(1장), 허기로 발걸음이 무거워지는 돼지우리(2장), 5초마다 방향이 바뀌는 광야 모래폭풍과 가짜 신기루(3장), 내 힘으로는 결코 뚫을 수 없는 정죄의 그림자 포위망을 단숨에 깨뜨리러 **맨발로 달려오시는 아버지**(4장), 그리고 잔칫집 문밖에 서서 마음의 광야로 걸어가는 **맏아들의 반전 에필로그**와 **공동체 나눔 질문 카드**까지 약 8~12분 동안 수련회 조별 아이스브레이킹과 깊은 말씀 나눔으로 자연스럽게 이어집니다.

---

## 1. 로컬 실행 방법 (Local Quick Start)

**필수 환경**: Node.js `v22.0.0` 이상 (권장: `v26.x`, 별도 DB/빌드 도구 불필요)

### Windows PowerShell
```powershell
cd c:\Antigravity\Development\return-of-the-prodigal
npm.cmd install
npm.cmd start
```

### macOS / Linux
```bash
npm install
npm start
```

서버가 기동되면 기본적으로 **`http://localhost:3000`** 에서 실행됩니다 (`PORT` 환경변수로 포트 변경 가능).

### 주요 접속 URL 및 디버그 단축 경로
| 용도 | 접속 주소 |
| :--- | :--- |
| **수련회 로비 (2~4인 방 생성/참가 & 1인 체험)** | `http://localhost:3000` |
| **1인 솔로 프리뷰 즉시 시작** | `http://localhost:3000/?solo=1` |
| **특정 스테이지 바로가기 (QA / 리허설용)** | `http://localhost:3000/?solo=1&debugStage=STAGE_1` (`STAGE_1`~`STAGE_4`, `EPILOGUE`, `COMPLETE`) |
| **방 초대 링크 / QR 자동 채움** | `http://localhost:3000/?room=ABCD` |
| **실시간 서버 상태 및 부하 지표** | `http://localhost:3000/healthz` |

> **스마트폰 로컬 Wi-Fi 테스트 팁**: PC와 스마트폰을 같은 공유기(Wi-Fi)에 연결한 뒤 PowerShell에서 `ipconfig`로 확인한 PC의 내부 IPv4 주소(예: `http://192.168.0.15:3000`)로 방장이 접속해 방을 만들면, 화면에 표시되는 **QR 코드**도 해당 주소 기준으로 자동 생성되어 옆자리 스마트폰 카메라로 즉시 스캔·합류할 수 있습니다.

---

## 2. 인원별 실시간 협동 방향 배정 규칙

매 스테이지가 바뀔 때마다 담당 방향키가 순환하며, 시작 후 **2.0초(`ROLE_INTRO`)** 동안 새 방향 안내 배너가 표시되고 위험 요소가 일시 정지됩니다. 게임 도중 특정 조원의 스마트폰 화면이 꺼져 연결이 일시 끊기더라도 남은 조원에게 해당 방향키가 **자동 임시 위임(`fallbackDirs`)** 되며, 재접속 시 즉시 원래 슬롯으로 복구됩니다.

- **1인 프리뷰 모드**: 1명이 상·하·좌·우 4방향 십자 D-Pad 전체 조작 (데스크톱 `WASD` / 화살표 키 / `Space`·`Enter` 동시 지원)
- **2인 협동 모드**: 홀수 장(`1·3장`)은 `P1 상·하 / P2 좌·우`, 짝수 장(`2·4장`)은 `P1 좌·우 / P2 상·하` 교대
- **3인 협동 모드**: 매 장마다 2방향을 맡는 길잡이(Dual-Key) 역할이 `P1 → P2 → P3 → P1` 순으로 순환
- **4인 완전체 협동 모드**: 1인당 단 1개의 방향키만 전담하며 매 장 시계방향으로 순환

---

## 3. 자동화 테스트 및 에셋 생성 스크립트

Windows PowerShell 환경에서는 `npm.cmd`를 사용합니다:

```powershell
# 1) 핵심 상수·역할 위임·프로토콜·스테이지 기믹 단위/통합 테스트 (빠른 검증)
npm.cmd test

# 2) 실제 헤드리스 Chrome 기반 모바일(390x844) 멀티탭 협동 E2E 테스트
npm.cmd run test:e2e

# 3) 60개 룸 / 200명 동시 WebSocket 접속 및 20Hz 실시간 입력 부하 테스트
npm.cmd run test:load

# 4) 프로시저럴 NDS 픽셀 스프라이트/UI 및 타일셋/맵 재생성
npm.cmd run gen:sprites
npm.cmd run gen:maps

# 5) 모바일 실기 해상도 마일스톤 스크린샷 일괄 캡처
npm.cmd run screenshots
```

---

## 4. 수련회 실전 배포 가이드 (150~200명 동시 접속 기준)

본 서버는 기동 시 `public/` 및 `shared/`의 모든 정적 에셋을 **인메모리 버퍼(`ETag` 포함)** 로 프리로드하고, **단일 프로세스 고정밀 루프(30Hz 물리 / 20Hz 룸당 1회 JSON 직렬화)** 와 `perMessageDeflate: false` 설정으로 구동되어 **동시 60개 방 / 200명 접속 시에도 메모리 `< 150MB`, CPU `< 10%`** 이내로 가볍게 동작합니다.

### 핵심 배포 원칙 (중요!)
1. **단일 인스턴스(Single Instance = 1) 유지**: 방 목록(`RoomManager`)이 프로세스 메모리에 상주하므로, 클라우드 오토스케일링(다중 인스턴스 분산)을 켜면 방장(`Instance A`)과 조원(`Instance B`)이 서로 다른 서버로 연결되어 `ROOM_NOT_FOUND`가 발생할 수 있습니다. 반드시 **인스턴스 개수 `1개`**로 고정하세요 (200명은 단일 소형 인스턴스 1대로 충분합니다).
2. **WebSocket(WS/WSS) 및 `PORT` 환경변수 지원 플랫폼 사용**: Vercel Serverless Functions 같은 무상태 함수형 호스팅 대신, 상시 프로세스를 지원하는 **Railway**, **Render (Web Service)**, 또는 **Fly.io**를 권장합니다.

### 플랫폼별 빠른 배포 설정

#### A. Railway / Render (가장 간편 — GitHub 연동 3분 배포)
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Health Check Path**: `/healthz`
- **Instance Count**: `1` (512MB RAM 이상 플랜 권장, 수련회 시작 10분 전 미리 접속해 Cold Start 슬립 해제)

#### B. Fly.io
```bash
fly launch --no-deploy
# fly.toml 내 internal_port = 3000, min_machines_running = 1, max_machines_running = 1 확인
fly scale count 1
fly deploy
```

### 수련회 현장 진행자(MC) 운영 체크리스트
1. **시작 전 점검**: 행사 15분 전 `https://<배포도메인>/healthz`에 접속해 `"ok": true` 응답을 확인합니다.
2. **조별 방 만들기**: 각 조에서 **방장 1명**만 대표로 `[방 만들기 (2~4인)]`을 누르고, 나머지 조원 1~3명은 방장 화면의 **QR 코드 스캔** 또는 **4자리 방 코드 입력**으로 합류하도록 안내합니다.
3. **사운드 안내**: 모바일 브라우저 정책상 첫 화면 터치 시 8비트 배경음악이 활성화되며, 우측 상단 `[음향/무음]` 버튼으로 조별 환경에 맞게 조절할 수 있습니다.
4. **엔딩 후 조별 나눔**: 에필로그 종료 후 모든 조원의 화면에 **`공동체 나눔 질문` 3가지**와 **1분 서로 축복 가이드**가 나타납니다. 조원들이 스마트폰 화면을 함께 보며 바로 소그룹 나눔을 이어가도록 인도해 주세요.
