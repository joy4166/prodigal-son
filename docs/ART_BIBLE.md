# Way Back Home (돌아온 탕자: 함께 집으로) — ART BIBLE v3.1

> **문서 버전**: Phase V3-0 Revised v3.1 (Incorporating `@art-director` #103 & `@qa-verifier` #104 Round 1 Critiques)  
> **레퍼런스 미학**: 닌텐도 DS(NDS) 포켓몬스터 4~5세대 3/4 오블리크 탑다운 도트 감성  
> **v3.1 핵심 확정**: 38종 완전체 `sprites-manifest.json` (`father` `3×5` `wave` 복원, `hay_shelter` `2×2` 궁전 장막/건초더미 이원화, `guilt_echo` `3×2` 유산 요구/방탕 탕진 이원화), 14종 순수 픽셀 UI 아이콘, 신규 기믹 캔버스 도트 렌더링 규칙, 적응형 태블릿 분할 패드 및 Stage 4-2 3단 구원 클라이맥스 셰이딩 명세

---

## 1. NDS 탑다운 픽셀 미학 및 v3.1 월드 가독성 규칙

1. **저대비 바닥 vs '노출 경계선(Exposed-Boundary)' 2px 벽면 분리**:
   - 모든 보행 가능 지면 타일(`ground` 1..7)은 채도와 내부 명암 대비를 낮춘 부드러운 픽셀 클러스터로 제작하여 캐릭터·기믹·시야각·경고 원이 즉각 돋보이게 합니다.
   - `bakeStageMap`은 `collision[idx] === 1` 타일이 보행 가능 타일(`collision === 0`)과 맞닿는 **노출 외곽 경계면에만 `2px` `#1E1619` 웜 셀아웃 외곽선 + 북쪽 `#FFF6E3`/`#CFC7BE` 하이라이트 림 + 남쪽 접지 그림자**를 베이크하여 내부 레고 격자 노이즈를 원천 차단합니다.
2. **OS 이모지 및 결손 글리프(`U+26A0`) 원천 금지 규칙 (Galmuri11 Pixel Typography Purity)**:
   - 한글 픽셀 웹폰트(`Galmuri11` / `DungGeunMo`)에서 깨진 두부 박스로 렌더링되는 특수기호(`U+26A0` 등) 및 도트 미학을 해치는 광택 OS 컬러 이모지 사용을 전 화면(로비, 브리핑, HUD, 랭킹 모달, 대시보드)에서 엄격히 금지합니다.
   - 모든 아이콘은 반드시 `public/assets/ui/*.png` 순수 픽셀 아트 에셋(`image-rendering: pixelated`) 또는 깔끔한 한글 대괄호 배지(`[목표]`, `[주의]`)로만 표현합니다.
3. **Stage 4 죄책감 터널 비네팅 & 96그림자 태그 가독성 상한 규칙**:
   - **죄책감 터널 비네팅 (`stats.guilt: 0..100`)**: `guilt > 0`일 때 탕자 중심으로부터 투명 반경이 `180px`(`guilt=0`)에서 `54px`(`guilt=100`)로 조여드는 보랏빛 칠흑(`#120D14` → `#432B4F`) 디더드 비네팅을 월드 위에 합성하며, `guilt >= 50`부터 탕자 상체가 `1px` 아래로 무겁게 움츠러듭니다 (`guiltKneelMs > 0`일 때는 무릎 꿇은 자세 렌더링).
   - **그림자 죄책감 태그 클러터 상한**:
     - 일반 `PLAYING` 중에는 플레이어와 가장 가까운 **최대 `4개`의 `accuser_shadow`** 에만 픽셀 알약 배경(`#120D14` 채움 + `#432B4F` 1px 테두리)의 죄책감 태그를 표시합니다.
     - Stage 4-2 `ENCIRCLEMENT_STUN` (**`92~100개` 그림자 전면 암전**) 중에는 내측/중측 링에서 한 번에 **`8~10개`의 고대비 대표 죄책감 태그만 `1.0s` 주기로 교차 점멸**시키고 나머지 ~88개 그림자는 빼곡한 칠흑 실루엣 물결과 붉은/보랏빛 안광 도트로 숨 막히는 암전 공포를 연출합니다.
4. **무텍스트 원칙 및 유일한 공식 예외**: 스프라이트·타일·만화 8컷 내부에는 문자 삽입을 절대 금지하며, 오직 공식 로고 `public/assets/ui/way_back_home_logo.png`에만 수제 영문 픽셀 레터링을 허용합니다.

---

## 2. 통합 32색 웜 팔레트 (R1~R8 고정 HEX)

| 번호 | 램프 분류 | Color 1 (Highlight) | Color 2 (Light/Mid) | Color 3 (Shade) | Color 4 (Deep/Outline) |
| :---: | :--- | :---: | :---: | :---: | :---: |
| **R1** | **Ink & Warm Outline** | `#4E393B` | `#332429` | `#1E1619` | `#120D14` |
| **R2** | **Linen & Skin** | `#FFF6E3` | `#F5DEC0` | `#DFA882` | `#B57453` |
| **R3** | **Ochre, Sand & Mud** | `#F2D28B` | `#D9A85B` | `#A6723F` | `#6E472B` |
| **R4** | **Royal Gold & Grace** | `#FFF099` | `#F7C844` | `#D48E24` | `#8F5319` |
| **R5** | **Crimson & Silk** | `#F28D85` | `#D14949` | `#962934` | `#5C1926` |
| **R6** | **Olive & Carob** | `#B8D474` | `#78A346` | `#466E36` | `#2A4528` |
| **R7** | **Mirage & Indigo** | `#A8E0E8` | `#5BA3C2` | `#36638A` | `#223854` |
| **R8** | **Stone, Rag & Violet** | `#CFC7BE` | `#998F86` | `#695E63` | `#432B4F` |

---

## 3. 38종 완전체 스프라이트 규격 및 `sprites-manifest.json` 계약

기존 28종(`father` 5행 `wave` 포함)을 100% 보존하고 v3.1 신규 기믹 10종(테마별 다중 행 시트 포함)을 추가한 **총 38종 스프라이트**가 `public/assets/sprites/` 및 `sprites-manifest.json`에 등록됩니다 (`MASTER_PLAN.md` §2.3 `ENTITY_HITBOXES`와 바이트 단위 일치).

### 3.1 38종 스프라이트 전체 스펙 테이블

| # | Sprite Key | 분류 | 프레임 (`cols×rows`) | `anchor` | `hitbox` (`ox, oy, w, h`) | `animations` 및 픽셀 디자인 명세 |
| :-: | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | `prodigal_rich` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 금머리띠, 진홍 케이프 |
| 2 | `prodigal_ragged` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 7` — 찢어진 잿빛 누더기, 맨발 |
| 3 | `prodigal_restored` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 순백·진홍 예복, 금가락지 |
| **4** | **`father`** | `character` | **`24x32` (3×5)**<br>*(`72x160`)* | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `rows 0..3, [1,0,2,0]`, idle `0`, `fps: 10`; **`wave`: `row 4, [0,1,2,1]`, idle `1`, `fps: 6`** (Stage 2-2 손 흔드는 환영 필수!) — 백발 수염, **맨발(`#DFA882`)** |
| 5 | `elder_brother` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 6` — 머리끈, 올리브/남색 일복 |
| 6 | `temptress` | `npc` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 7` — **[노출 0%]** 긴 비단 예복, 황금 잔 |
| 7 | `false_friend` | `npc` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 깃털 모자, 치켜든 술잔 |
| 8 | `party_dancer` | `npc` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 9` — **[노출 0%]** 단정한 축제 의상, 금탬버린 |
| 9 | `wine_table` | `hazard` | `32x32` (2×1) | `(16, 28)` | `(-13, -12, 26, 14)` | `idle`: `row 0, [0,1], idle 0, fps: 3` — 포도주 잔 연회 탁자 |
| 10 | `feast_cart` | `hazard` | `32x32` (2×1) | `(16, 28)` | `(-13, -12, 26, 14)` | `idle`: `[0], fps: 1`; `roll`: `[0,1], fps: 8` — 바퀴 달린 사치 만찬 수레 |
| 11 | `luxury_chest` | `prop` | `24x32` (2×1) | `(12, 28)` | `(-9, -12, 18, 14)` | `closed`: `[0], fps: 1`; `opened`: `[1], fps: 1` — 금장 상자 함정 |
| 12 | `throne` | `prop` | `48x48` (2×1) | `(24, 42)` | `(-18, -22, 36, 24)` | `idle`: `row 0, [0,1], idle 0, fps: 3` — 황금 왕좌 |
| 13 | `pig` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-8, -10, 16, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 9` — 진흙 돼지 |
| 14 | `creditor` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 남색 관모 추심원(횃불 시야각 지원) |
| 15 | `pursuer_creditor` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 10` — 붉은 깃 관모 + 횃불 추격 추심원 |
| 16 | `carob_pod` | `pickup` | `24x32` (2×1) | `(12, 26)` | `(-7, -10, 14, 12)` | `idle`: `row 0, [0,1], idle 0, fps: 4` — 쥐엄나무 열매 |
| 17 | `cactus` | `hazard` | `24x32` (2×1) | `(12, 28)` | `(-7, -10, 14, 12)` | `idle`: `row 0, [0,1], idle 0, fps: 2` — 가시 선인장 (Stage 3 벽면 핀볼 범퍼) |
| 18 | `dust_devil` | `hazard` | `24x32` (3×1) | `(12, 28)` | `(-8, -10, 16, 12)` | `spin`: `row 0, [0,1,2], idle 0, fps: 10` — 하위 호환 모래 바람 시트 |
| 19 | `mirage_house` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], fps: 3`; `dissolving`: `[1,2], fps: 6` — 오아시스 여관 신기루 |
| 20 | `mirage_room` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], fps: 3`; `dissolving`: `[1,2], fps: 6` — 아늑한 침대·등불 방 신기루 |
| 21 | `mirage_food` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], fps: 3`; `dissolving`: `[1,2], fps: 6` — 따뜻한 집밥 식탁 신기루 |
| 22 | `mirage_smile` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], fps: 3`; `dissolving`: `[1,2], fps: 6` — 미소 짓는 가족 환영 |
| 23 | `accuser_shadow` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-7, -9, 14, 11)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 9` — 심연 후드 정죄 그림자 |
| 24 | `banquet_table` | `prop` | `48x32` (2×1) | `(24, 28)` | `(-20, -16, 40, 18)` | `idle`: `row 0, [0,1], idle 0, fps: 4` — 아버지 집 잔칫상 |
| 25 | `switch_plate` | `prop` | `24x24` (2×1) | `(12, 16)` | `(-8, -8, 16, 12)` | `unpressed`: `[0], fps: 1`; `pressed`: `[1], fps: 1` — 영구 개방 석판 스위치 |
| 26 | `gate_door` | `prop` | `32x32` (2×1) | `(16, 28)` | `(-16, -14, 32, 16)` | `closed`: `[0], fps: 1`; `open`: `[1], fps: 1` — 2타일(32px) 폭 철창·목재 성문 |
| 27 | `crumble_tile` | `prop` | `16x16` (3×1) | `(8, 8)` | `(-7, -7, 14, 14)` | `intact`: `[0]`; `shaking`: `[0,1], fps: 12`; `open_pit`: `[2]` — 붕괴 발판 |
| 28 | `trap_ambush` | `prop` | `24x24` (3×1) | `(12, 16)` | `(-8, -8, 16, 16)` | `armed`: `[0]`; `telegraph`: `[0,1], fps: 14`; `triggered`: `[2]` — 매복 위장 더미 |
| **29** | **`timed_switch`** | `prop` | `24x24` (2×1) | `(12, 16)` | `(-8, -8, 16, 12)` | `unpressed`: `[0], fps: 1`; `ticking`: `[0,1], idle 1, fps: 8` — 황금 모래시계 문양 시한 발판 |
| **30** | **`timed_gate`** | `prop` | `32x32` (2×1) | `(16, 28)` | `(-16, -14, 32, 16)` | `closed`: `[0], fps: 1`; `open`: `[1], fps: 1` — 호박색 시계 크레스트 청동 시한 성문 |
| **31** | **`slippery_puddle`** | `prop` | `16x16` (2×2) | `(8, 8)` | `(-8, -8, 16, 16)` | `wine`: `row 0, [0,1], fps: 3` (진홍 포도주 윤기); `mud`: `row 1, [0,1], fps: 2` (진흙 물기) |
| **32** | **`current_tile`** | `prop` | `16x16` (3×4) | `(8, 8)` | `(-8, -8, 16, 16)` | `down/left/right/up`: `rows 0..3, [0,1,2], fps: 8` — 흐르는 배수로·모래류 방향 화살표 물결 |
| **33** | **`bouncer_guard`** | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 황동 등불을 든 연회장 경비병(`vision_cone`) |
| **34** | **`hay_shelter`** | `prop` | **`32x32` (2×2)**<br>*(`64x64`)* | `(16, 26)` | `(-14, -12, 28, 16)` | **스테이지 테마 분리**: `row 0` (Stage 1 대신전): `curtain_idle` `[0]`, `curtain_occupied` `[1]` (진홍·금빛 비단 장막 은폐처); `row 1` (Stage 2 돼지우리): `hay_idle` `[0]`, `hay_occupied` `[1]` (황토 건초더미 은폐처) |
| **35** | **`rolling_barrel`** | `hazard` | `24x24` (4×2) | `(12, 18)` | `(-9, -9, 18, 14)` | `roll_cask`: `row 0, [0,1,2,3], fps: 12` (포도주 오크통); `roll_boulder`: `row 1, [0,1,2,3], fps: 12` (사암 둥근 바위) |
| **36** | **`sand_whirlwind`** | `hazard` | `32x32` (4×1) | `(16, 28)` | `(-10, -10, 20, 16)` | `condensing`: `[0], fps: 6` (바닥 모래 고리); `active`: `[1,2], fps: 12` (대형 회오리 기둥); `fading`: `[3], fps: 4` |
| **37** | **`guilt_echo`** | `hazard` | **`24x32` (3×2)**<br>*(`72x64`)* | `(12, 28)` | `(-8, -9, 16, 12)` | **2대 과거 죄악 분리**: `row 0` (유산 요구): `demand_idle` `[0,1], fps: 5`, `demand_dissolve` `[2], fps: 4` (유산 주머니를 내놓으라 손 뻗는 검보랏빛 거울 환영); `row 1` (방탕 탕진): `squander_idle` `[0,1], fps: 5`, `squander_dissolve` `[2], fps: 4` (술잔과 금화를 흩뿌리는 거울 환영) |
| **38** | **`memory_lantern`** | `prop` | `24x32` (3×1) | `(12, 28)` | `(-10, -10, 20, 14)` | `unlit`: `[0], fps: 1`; `lit`: `[1,2], fps: 6` — 아버지의 사랑이 깃든 따뜻한 황금 석등 성소 |

### 3.2 `gate_door` 및 `timed_gate` 아치 초크포인트 규약 (Zero Side-Gap Rule)
- 모든 `gate_door`와 `timed_gate` (`32x32`, 히트박스 `32x16`)는 반드시 좌우가 고체 벽(`collision === 1`)으로 막힌 **정확히 `2타일(32px)` 폭의 남-북(N–S) 아치형 병목 통로 중앙**에 배치하여 양옆 틈새(`0px`) 우회를 원천 차단합니다.

---

## 4. 14종 픽셀 UI 에셋, 신규 기믹 캔버스 도트 렌더링 & 클라이맥스 셰이딩

### 4.1 전체 UI 에셋 목록 (`public/assets/ui/`, 총 14종 — OS 이모지 완전 대체)
1. `way_back_home_logo.png` (`240x84`) — 수제 세리프 4단계 R4 황금 베벨 + 유대 아치 대문 크레스트 공식 로고
2. `icon_waypoint_arrow.png` (`16x16`) — 엣지 웨이포인트 나침반 화살표
3. `icon_alert_bang.png` (`16x16`) — 매복 `0.45s` 사전 경고 및 시야각 발각 느낌표(`!`) 배지 (`U+26A0` 완전 대체)
4. `icon_coin.png` (`16x16`) — 황금 동전 아이콘
5. `icon_carob.png` (`16x16`) — 쥐엄나무 열매 아이콘
6. `icon_wind_arrow.png` (`16x16`) — 모래폭풍 풍향 화살표
7. `icon_grace_ring.png` (`16x16`) — 은혜의 금가락지 아이콘
8. `dpad_arrows.png` (`64x16`) — 4방향 픽셀 화살표 시트 (태블릿 세로 적응형 좌/우 엄지 분할 패드 공용)
9. `panel_9slice.png` (`24x24`) — NDS 골드/다크우드 9-슬라이스 테두리
10. `icon_trophy.png` (`16x16`) — `[ 명예의 전당 랭킹 ]` 버튼 및 대시보드 헤더용 황금 트로피 도트 아이콘
11. `icon_stopwatch.png` (`16x16`) — `최단 시간 클리어 TOP 10` 보드용 황동 회중시계 도트 아이콘
12. `icon_shield.png` (`16x16`) — `최소 장애물 충돌 TOP 10` 보드용 올리브·황금 방패 도트 아이콘
13. `icon_lantern.png` (`16x16`) — Stage 4 HUD 죄책감/등불 정화 표시용 황금 등불 도트 아이콘
14. `icon_gamepad.png` (`16x16`) — 물리 게임패드 연결 및 담당 조작키 안내용 도트 패드 아이콘

### 4.2 신규 기믹 4종 32색 팔레트 캔버스 픽셀 렌더링 명세
1. **`vision_cone` 픽셀 스텝 부채꼴 (기믹 #9)**:
   - 반경 `92px`, 반각 `±28°`(총 `56°`) 부채꼴을 정수 픽셀 스텝으로 렌더링합니다:
     - **평상시 순찰 (`alerted === 0`, `!prodigal.hidden`)**: 내측 코어 `#FFF099` → 외측 `#F7C844` 불투명도 `0.22` + 호 외곽선 `#D48E24` `1px` 점선.
     - **발각 경보 (`alerted === 1`)**: 즉시 진홍색 `#D14949` 불투명도 `0.34` + `#F28D85` 테두리로 강렬하게 점멸하며 머리 위에 `icon_alert_bang.png` 표시!
     - **은폐 성공 상태 (`prodigal.hidden === true`)**: 시야각 불투명도를 `0.10` 차분한 `#998F86`/`#A8E0E8` 림으로 낮추고 탕자 머리 위에 작은 은신 실루엣 마크를 띄워 안전하게 숨었음을 직관적으로 피드백합니다.
2. **`timed_gate` 상단 픽셀 카운트다운 바 (기믹 #6)**:
   - 열린 `timed_gate` 상단 `6px` 위에 **`28×5 px` 픽셀 게이지 바**(`#1E1619` `1px` 외곽선 + `#120D14` 배경)를 렌더링합니다.
   - `timerRatio`에 따라 내부 채움 색상이 `#B8D474` (`100%..50%` 여유) → `#F7C844` (`50%..34%` 주의) → **`#D14949` `8Hz` 점멸 (`33%` / `2.5s` 이하 긴박)** 로 단계 전환됩니다.
3. **`slippery_zone` & `current_stream` 심리스 존 렌더링 (기믹 #7, #8)**:
   - `slippery_zone`: 존 내부는 `slippery_puddle`을 심리스 타일링하되 존 바깥 경계에만 `1px` 인셋 베벨과 반짝임 도트를 그립니다 (Stage 1 포도주 카펫: `#962934` 바탕 + `#F28D85` 하이라이트 윤기; Stage 2 진흙탕: `#6E472B` 바탕 + `#A6723F` 물기).
   - `current_stream`: `current_tile`의 `8 fps` 애니메이션과 동기화되어 흐름 방향(`dirX, dirY`)으로 스크롤되는 도트 갈매기표(Chevron — Stage 2 배수로 `#A8E0E8`/`#D9A85B`, Stage 3 모래류 `#F2D28B`/`#FFF099`)를 그려 물살/모래 흐름 방향과 세기를 한눈에 읽게 합니다.
4. **`sand_whirlwind` 공중 부양 스핀 & `whirlwindDropZones` 바닥 표식 (기믹 #11)**:
   - `WHIRLWIND_TELEPORT` (`0.9s`) 동안 `prodigal.z`가 `0 → 56px → 0` 포물선으로 떠오르며 캐릭터가 **`16 fps`로 4방향(`down → left → up → right`) 고속 회전**하고 발밑 지면에는 축소되는 타원형 그림자(`#1E1619`)를 유지합니다.
   - 맵에 등록된 모든 `whirlwindDropZones` 지면 타일 중앙에는 **은은한 사암 소용돌이 원형 문양(`24×24 px`, `#D9A85B` / `#A6723F` 동심 나선 도트)** 을 상시 베이크하여, 회오리에 날아가 착지하는 지점이 버그가 아닌 의도된 바람 낙하 지점임을 명확히 전달합니다!

### 4.3 Stage 4-2 3단 구원 클라이맥스 캔버스 셰이딩 명세
1. **1단 — 전면 그림자 암전 (`ENCIRCLEMENT_STUN`)**: `hordeShadows` 배열의 `92~100개` `accuser_shadow`가 Y-정렬로 화면 전체를 메우고 지면 조도가 `#120D14` 불투명도 `0.78`로 가라앉습니다.
2. **2단 — 수직 황금 은혜의 빛길 (`GRACE_PATH_CLEAVE`)**: 대문 중심 `(gateX, topY)`에서 `(prodigal.x, bottomY)`까지 폭 `56px` 수직 기둥을 따라 중심 코어 `#FFF6E3`(폭 `24px`) → 내측 빔 `#FFF099`(폭 `40px`) → 외측 금빛 물결 `#F7C844`(폭 `56px`)을 그리며, 양옆으로 황금 불티(`#FFF099`, `#D48E24`)와 함께 그림자들이 좌우로 갈라집니다!
3. **3단 — 새벽 노을 포옹 파동 (`DAWN_EMBRACE`)**: `dawnWaveProgress` (`0 → 1`)에 맞춰 화면 하단(`y = 288`)에서 상단(`y = 0`)으로 가로 전체를 덮는 새벽 노을 커튼(`#F28D85` 장밋빛 선단 + `#FFF099` 황금 몸체 + `#FFF6E3` 여명 잔광)이 차오르며, 지나간 자리의 모든 어둠을 위로 피어오르는 황금 올리브 꽃잎 도트로 승화시킵니다.

---

## 5. 8종 타일셋(`0..15`) 및 `48x48` 맵 JSON v3.1 스키마

- 기존 타일 슬롯 `0..15` 규약을 그대로 유지합니다.
- 각 `public/assets/maps/stage1_1.json` .. `stage4_2.json` 필수 스키마:
  - `id`, `title`, `width: 48`, `height: 48`, `tileSize: 16`, `tileset`, `layers: { ground, props, collision }` (각 길이 `2304`),
  - `spawn`, `midCheckpoint`, `midCheckpoint2`, `goal: { x, y, radius }`, `waypoints`,
  - `zones: [{ id, kind: 'slippery_zone' | 'current_stream', theme, x, y, width, height, dirX?, dirY?, speed? }]`,
  - `whirlwindDropZones?: [{ id, x, y, sectorGateId?: string | null }]` (`STAGE_3_1`, `STAGE_3_2` 각 3~4개 안전 착지 좌표 + 바닥 소용돌이 마커 베이크),
  - `bfsVerification: { totalPx, share: { UP, DOWN, LEFT, RIGHT }, cp1Ratio?, cp2Ratio?, cp2ToGoalPx?, carobLoopVerified?: boolean }`,
  - `placements: [...]` (12대 기믹 엔티티 배치; `hay_shelter`는 `variant: 'curtain' | 'hay'`, `guilt_echo`는 `variant: 'demand' | 'squander'` 명시).

---

## 6. 아트 검수용 필수 프리뷰 산출물 (`public/assets/preview/`)

1. `public/assets/preview/art-contact-sheet.png`: **38종 전체 스프라이트**(`father` 5행 `wave`, `hay_shelter` `2×2`, `guilt_echo` `3×2` 포함, 3x~4x 정수 확대) + 수제 `way_back_home_logo.png`(`240x84`) + **14종 순수 픽셀 UI 아이콘** 일람표.
2. `public/assets/preview/stage1_1-map-preview.png` ~ `stage4_2-map-preview.png` (8장): 노출 경계 벽면, `zones`(`slippery_zone`, `current_stream`), `timed_gate`, `vision_cone` 반경, Stage 2 양방향 카롭 루프, Stage 3 가시벽 클러스터 및 `whirlwindDropZones` 소용돌이 마커, Stage 4 `guilt_echo`·`memory_lantern`, 그리드 BFS 경로선이 모두 시각화된 풀 맵 프리뷰.
