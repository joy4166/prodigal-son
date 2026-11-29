# Way Back Home (돌아온 탕자: 함께 집으로) — ART BIBLE v4.0

> **문서 버전**: Phase V4-1 (v4.0 Youth-Friendly Visual Hierarchy, Floor Golden Footsteps, Clean Wide Maps & Single-Focus HUD/Lobby Art Spec)  
> **레퍼런스 미학**: 닌텐도 DS(NDS) 포켓몬스터 4~5세대 3/4 오블리크 탑다운 도트 감성  
> **v4.0 핵심 확정**: 38종 스프라이트·14종 순수 픽셀 UI 에셋 하위 호환 100% 유지, **바닥 황금 발자국/셰브론(`#FFF099` + `#D48E24` + `#1E1619`) 길 안내 렌더링**, **`4~5타일(64~80px)` 광폭 성경 테마 맵 다이어트**, **3초 무독해 로비 4모드 & 단일 초점 상단 행동 배너(`#hud-goal-banner`) 시각 위계**

---

## 1. v4.0 시각 위계(Visual Hierarchy) 5대 원칙 (초6~중1 3초 직관성)

1. **한 화면 한 초점 (Single-Focus Screen Rule)**:
   - **로비 첫 화면(`data-entry-mode="home"`)**: 로고 아래에 입력칸과 설명문을 늘어놓지 않고, 오직 황금빛 **`[ 방 만들기 ]`** 와 진홍빛 **`[ 방 입장하기 ]`** 초대형 도트 버튼 2개만 시선 정중앙에 배치하여 3초 안에 행동이 결정되게 합니다 (`/?room=XXXX` QR 접속 시에는 `[내 이름]` + 거대한 황금 **`[ [XXXX] 방 바로 입장하기! ]`** 단 1개만 노출).
   - **인게임 화면(`STAGE_1_1..STAGE_4_2`) 엄격한 2줄 상단 HUD**: 하단 `#narrative-dock` 박스를 완전히 숨겨(`TABLET_LANDSCAPE` `1024×768`에서는 `.nds-lower-screen`이 우측 열 `grid-row: 2 / 4` 전체로 확장) 월드 캔버스와 컨트롤 패드의 여백을 넓히고, `.nds-top-hud`를 **정확히 2행(Row 1: 짧은 장 칩 `1-1장`..`4-2장` + `#FFF099` on `#1E1619` 알약 `#hud-goal-banner` `≤ 16자` 무말줄임 + `[음향]`/`[나가기]`; Row 2: `16×16` 아이콘 + 단일 스탯 + 와이드 `#hud-meter-track`)** 으로 고정하여 `360×660` 캔버스 높이를 온전히 보전합니다.
2. **바닥 교차 황금 발자국 & 열매 픽업 링 (In-World Golden Footprints — 컨베이어 오인 방지!)**:
   - 길치·게임 초보 학생(`tester-seoyeon`)이 꺾이는 골목에서 절대 헤매지 않으면서도 구버전 `current_stream`(컨베이어 화살표 타일)처럼 보이지 않도록, `WorldRenderer`는 지면 위(캐릭터·소품 아래 레이어)에 플레이어 앞 **`2번째~14번째 BFS 타일` 구간을 따라 `24px` 간격(`6~8개` 마커)의 좌우 교차 픽셀 발자국(`5×7 px`) 또는 미니 가이드 도트**를 그립니다:
     - **색상 규격 (32색 팔레트 R4 + R1)**: 중심 코어 `#FFF099`(Royal Sparkle) + 몸체 `#F7C844` + 음영 `#D48E24` + 바깥 `1px` `#1E1619` 셀아웃 외곽선 (붉은 카펫 `STAGE_1`과 밝은 모래 `STAGE_3` 모두에서 100% 선명!).
     - **애니메이션**: 플레이어에서 목표 방향으로 `6Hz` 순차 밝기 파동(`alpha: 0.45 → 0.92`)이 부드럽게 흐릅니다.
     - **목표 지점 황금 링 & Stage 2 `carob_pod` 픽업 링**: 활성 `waypoint`(`switch_plate`, `midCheckpoint`, `goal`) 발밑에는 반경 `16~22px` 맥동 황금 이중 링(`#FFF099`/`#F7C844`)을, **Stage 2 활성 `carob_pod` 발밑에는 반경 `r = 10px` 연두·황금 픽업 링(`#B8D474`/`#FFF099`)** 을 그려 어두운 진흙 바닥 위에서도 쥐엄열매가 즉각 눈에 띄게 합니다.
3. **시원하고 막힘 없는 `4~5타일(64~80px)` 광폭 통로 & 노출 경계선 벽면**:
   - 모든 8개 라이브 맵의 일반 주행 통로를 기존 `2~4타일`에서 **`4~5타일(64~80px)`** 로 넓혀 답답한 미로 느낌을 없애고(단, `gate_door` 아치 문턱만 정확히 `2타일 32px` 병목 유지), 보행 타일과 맞닿는 외곽 경계에만 `2px` `#1E1619` 아웃라인 + 북쪽 하이라이트 림을 베이크합니다.
   - 비성경적 오락실 기믹 10종을 라이브 맵에서 걷어내어 바닥 타일이 지저분한 함정 아이콘으로 뒤덮이지 않고 각 장의 성경적 분위기(1장 화려한 연회장, 2장 진흙 돼지우리와 본선 위 풍성한 쥐엄열매, 3장 사암 협곡과 오아시스 신기루, 4장 기억의 등불과 올리브 동산 대문)가 한눈에 들어오게 합니다.
4. **상하 무중복 브리핑 카드 화살표 스포트라이트**:
   - 상단 `.canvas-bezel > #stage-briefing-overlay`는 영문 `"MISSION BRIEFING"` 없이 장 전환 상태 배지(`새 장 시작! 화살표가 바뀌었어요!`는 `#F7C844`/`#F28D85` 강조 테두리, `화살표 그대로! 바로 이어갑니다!`는 `#B8D474` 안정 테두리) + **정중앙 `≥ 44~52px` 초대형 내 담당 화살표 배지** + 1줄 `[목표]`/`[팁]`(`≤ 18자`)만 표시하며, 하단/우측 `#sync-prompt-panel`은 중복 안내 문장을 숨기고 조원 준비 칩 + 대형 황금 **`출발하기!`** 버튼만 표시합니다.
5. **OS 이모지 및 결손 글리프(`U+26A0`) 0건 원칙 유지**: 모든 아이콘은 기존 14종 `public/assets/ui/*.png` 순수 픽셀 에셋만 사용합니다.

---

## 2. 통합 32색 웜 팔레트 (R1~R8 고정 HEX — v3.1 동일 유지)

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

## 3. 38종 스프라이트 & 14종 픽셀 UI 에셋 보존 계약 (하위 호환 100%)

- `public/assets/sprites/sprites-manifest.json` (`version: 3`, 38종 전체: `#1..#28` 핵심 성경 인물·소품·성문 + `#29..#38` 확장 기믹 시트, `#4 father` `3×5` `wave` 포함) 및 `MASTER_PLAN.md` `ENTITY_HITBOXES` 35종 히트박스는 코드/테스트 하위 호환을 위해 **바이트 단위로 그대로 유지**합니다.
- **v4.0 라이브 맵 실제 등장 스프라이트 (성경 핵심 28종 집중)**:
  - 캐릭터/NPC: `prodigal_rich`, `prodigal_ragged`, `prodigal_restored`, `father`(`wave` 포함), `elder_brother`, `temptress`(노출 0%), `false_friend`, `party_dancer`(노출 0%)
  - 1장: `wine_table`, `feast_cart`, `luxury_chest`, `throne`, `switch_plate`, `gate_door`
  - 2장: `pig`, `creditor`, `pursuer_creditor`, **`carob_pod` (맵당 10~12개, 본선 도로 위 황금빛/연두빛 시인성 강조!)**, `mirage_house`
  - 3장: `cactus`(외벽 가시 범퍼, 중앙 `≥ 48px` 보행로 확보), `mirage_room`, `mirage_food`, `mirage_smile`, `mirage_house`
  - 4장: `accuser_shadow`, `guilt_echo`(`demand_*` / `squander_*`), **`memory_lantern`(`unlit` / `lit` `36px` 황금 안식처 오라)**, `banquet_table`
- **14종 순수 픽셀 UI 에셋 (`public/assets/ui/`)**:
  `way_back_home_logo.png`(`240x84`), `icon_waypoint_arrow.png`, `icon_alert_bang.png`, `icon_coin.png`, `icon_carob.png`, `icon_wind_arrow.png`, `icon_grace_ring.png`, `dpad_arrows.png`, `panel_9slice.png`, `icon_trophy.png`, `icon_stopwatch.png`, `icon_shield.png`, `icon_lantern.png`, `icon_gamepad.png` 전수 유지.

---

## 4. Stage 4-2 3단 구원 클라이맥스 & `#world-speech-bubble` 안전 배치 규칙

1. **Stage 4-2 3단 구원 클라이맥스 (v3.1 정수 유지)**:
   - **1단 전면 암전(`ENCIRCLEMENT_STUN`)**: `96개` `hordeShadows` 칠흑 포위 + 외곽 `8개` 교차 점멸 죄책감 알약 태그.
   - **2단 수직 황금 은혜의 빛길(`GRACE_PATH_CLEAVE`)**: 북쪽 대문에서 탕자까지 폭 `56px` 수직 스텝 황금 기둥이 어둠을 좌우로 가르고 맨발의 `father`가 질주.
   - **3단 새벽 노을 포옹(`DAWN_EMBRACE`)**: 하단→상단 `4px` 스텝 장밋빛·황금 여명 밴드가 차오르며, **포옹하는 아버지와 아들은 전경(`foregroundHeroQueue`)에서 100% 선명한 도트 대비**로 빛나고 주변 그림자만 황금·올리브 꽃잎 도트로 승화.
2. **단일 `#world-speech-bubble` 무겹침 3대 배치 규칙 (전 뷰포트 활성화)**:
   - `#narrative-dock`이 아케이드 구간에서 숨겨지므로 `1024×768` 아이패드 가로 모드를 포함한 **모든 뷰포트에서 `#world-speech-bubble`을 활성화**합니다.
   - **일반 `PLAYING` 시**: 선행 황금 발자국 벡터의 **반대쪽 수직 방향**(발자국이 아래로 향하면 캐릭터 위쪽, 위로 향하면 캐릭터 아래쪽)에 배치하여 길 안내 발자국을 절대 가리지 않습니다.
   - **`ENCIRCLEMENT_STUN` 시**: `#world-speech-bubble`은 `.canvas-bezel` 하단(`bottom: 6~8px`)에 고정하고, 8개 외곽 `.guilt-tag-pill`은 **`ny <= 0.72` 상한으로 클램핑**하여 말풍선과 죄책감 알약의 겹침을 원천 차단합니다.
   - **기타 클라이맥스 컷신 시**: `.canvas-bezel` 하단 안전 영역(`bottom: 8px`)에 컴팩트하게 고정하여 중앙의 왕좌 스포트라이트, 손 흔드는 아버지, 황금 빛길 포옹 장면을 단 1px도 가리지 않습니다.

---

## 5. `48x48` 다이어트 맵 JSON & 프리뷰 산출물 규격

- 각 `public/assets/maps/stage1_1.json` .. `stage4_2.json`:
  - `width: 48`, `height: 48`, `tileSize: 16`, 일반 통로 폭 **`4~5타일 (64~80px)`**, `zones: []`, 비성경적 아케이드 기믹 10종 `0개`.
  - `bfsVerification`: `{ totalPx (1150..1650), share: { UP, DOWN, LEFT, RIGHT }, carobLoopVerified? }` (8개 합산 `≥ 9,600 px`, 글로벌 각 방향 `≥ 15%`).
- `public/assets/preview/stage1_1..4_2-map-preview.png` (8장): 광폭 `4~5타일` 통로, 깔끔해진 성경 중심 배치, Stage 2 본선 `10~12개` 쥐엄열매, 황금 BFS 경로선이 한눈에 보이는 프리뷰.
