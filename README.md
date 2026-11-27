# 돌아온 탕자: 함께 집으로 (Return of the Prodigal: Home Together)

누가복음 15장 11~32절(두 아들의 비유)을 바탕으로 제작된 **2~4인 실시간 협동 탑다운 NDS 스타일 픽셀 모바일 웹 아케이드 게임**입니다. 150~200명 규모 청소년·청년 수련회에서 조원들이 스마트폰으로 QR/방 코드를 통해 접속하여, 한 명의 탕자를 방향키를 나누어 조종하며 아버지의 집으로 함께 돌아가는 여정을 경험합니다.

## 실행 방법 (Windows PowerShell)

```powershell
npm.cmd install
npm.cmd start
```

- 기본 접속 주소: `http://localhost:3000`
- 서버 헬스체크: `http://localhost:3000/healthz`
- 1인 솔로 프리뷰 바로가기: `http://localhost:3000/?solo=1`
- 특정 스테이지 QA 점프: `http://localhost:3000/?solo=1&debugStage=STAGE_3&windSeed=42`

## 디렉터리 구조

- `docs/` — 마스터 플랜(`MASTER_PLAN.md`), 아트 바이블(`ART_BIBLE.md`), 한국어 대본 및 나눔지(`NARRATIVE_SCRIPT.md`)
- `shared/` — 서버·클라이언트 공유 상수(`constants.mjs`) 및 WebSocket 프로토콜 스키마(`protocol.mjs`)
- `server/` — 단일 프로세스 인메모리 정적 서버 + WebSocket(`index.mjs`), 룸 매니저(`room-manager.mjs`), 30Hz 권위 시뮬레이션(`game-sim.mjs`)
- `public/` — 모바일 `100dvh` NDS 듀얼스크린 셸(`index.html`, `css/style.css`, `js/*.mjs`) 및 픽셀 에셋(`assets/`)
- `tests/` — `node --test` 단위/통합/멀티탭 E2E 검증 스위트
