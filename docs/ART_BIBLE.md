# Way Back Home (돌아온 탕자: 함께 집으로) — ART BIBLE v2.1

> **문서 버전**: Phase V2-0 Revised v2.1  
> **레퍼런스 미학**: 닌텐도 DS(NDS) 포켓몬스터 4~5세대 3/4 오블리크 탑다운 도트 감성  
> **v2.1 핵심 확정**: 노출 경계선(Exposed-Boundary) 벽면 아웃라인, `0..15` 타일셋 슬롯 규약 복원, 28종 완전체 `sprites-manifest.json`, 40그림자 죄책감 태그 상한 규칙, 수제 캘리그라피 `way_back_home_logo.png`

---

## 1. NDS 탑다운 픽셀 미학 및 v2.1 월드 가독성 규칙

1. **저대비 바닥 vs '노출 경계선(Exposed-Boundary)' 2px 벽면 분리 (레고 격자 현상 방지!)**:
   - **차분한 바닥**: 모든 보행 가능 지면 타일(`ground` 1..7)은 채도와 내부 명암 대비를 낮춘 부드러운 픽셀 클러스터로 제작하여 캐릭터·위협·경고 원이 즉각 돋보이게 합니다.
   - **노출 경계선 전용 2px 아웃라인 (Exposed-Boundary Wall Outlining)**: `48x48` 2D 미로에서 두꺼운 벽 내부의 모든 `16x16` 셀마다 검은 테두리를 두르면 지저분한 바둑판('레고 격자') 노이즈가 발생합니다. 따라서 벽 타일 자체의 내부 이음새는 자연스러운 석재/흙벽/숲 매스로 매끄럽게 연결하고, **오직 보행 가능 타일(`collision === 0`)과 맞닿는 '노출된 외곽 경계면(Exposed Edge)'에만 `2px` 두께의 `#1E1619` 웜 셀아웃 외곽선 + 북쪽 상단 `#FFF6E3`/`#CFC7BE` 하이라이트 림 + 남쪽 바닥 접지 그림자**를 베이크(오토타일링)합니다.
2. **유혹 바닥 링 & 매복 `!` 경고 & 죄책감 태그 가독성 상한 규칙**:
   - Stage 1 유혹 요소(`wine_table`, `feast_cart`, `party_dancer`, `temptress`, `luxury_chest`) 발밑에는 반투명 `#D14949`/`#F7C844` 맥동 경고 원을 그립니다.
   - **40그림자 죄책감 태그 클러터 방지 규칙 (Guilt-Tag Visibility Cap)**:
     - 일반 `PLAYING` 중에는 화면 내 플레이어와 **가장 가까운 최대 `4개`의 `accuser_shadow`** 에만 어두운 픽셀 알약 배경(`#120D14` 채움 + `#432B4F` 1px 테두리)의 죄책감 태그를 표시하며, 인접 그림자끼리 Y좌표가 가까우면 `±10px` 수직 오프셋을 주어 겹침을 방지합니다.
     - Stage 4-2 `ENCIRCLEMENT_STUN` (~40개 그림자 우글우글 포위) 중에는 40개 텍스트 박스가 화면을 가리지 않도록, **외곽 링에서 한 번에 `6~8개`의 대표 죄책감 태그만 `1.1s` 주기로 교차 점멸**시키고 나머지 ~32개 군집 그림자는 빠른 부유 애니메이션(`fps: 12`)과 보랏빛 오라 일렁임으로 압도적인 '우글우글' 군집 공포를 연출합니다.
3. **1px 보행 바운스 & 고유 상반신 실루엣**: 모든 4방향 캐릭터(`72x128`)는 `walk1`/`walk2`에서 `1px` 상체 바운스와 반대 팔·자락 스윙을 필수 적용합니다.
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

## 3. 28종 완전체 스프라이트 규격 및 `sprites-manifest.json` 계약

`trap_ambush` 위장/발동 시트를 포함한 **총 28종 전체 스프라이트**가 `public/assets/sprites/` 및 `sprites-manifest.json`에 빠짐없이 등록됩니다.

### 3.1 28종 스프라이트 전체 스펙 테이블 (`MASTER_PLAN.md` §2.3 `ENTITY_HITBOXES` 바이트 일치)

| # | Sprite Key | 분류 | 프레임 (`cols×rows`) | `anchor` | `hitbox` (`ox, oy, w, h`) | `animations` (키: `frames`, `idleFrame`, `fps`) 및 디자인 |
| :-: | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | `prodigal_rich` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 금머리띠, 진홍 케이프 |
| 2 | `prodigal_ragged` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 7` — 찢어진 잿빛 누더기, 맨발 |
| 3 | `prodigal_restored` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 순백·진홍 예복, 금가락지 |
| 4 | `father` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 10` — 백발 수염, **맨발(`#DFA882`)** |
| 5 | `elder_brother` | `character` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 6` — 머리끈, 올리브/남색 일복 |
| 6 | `temptress` | `npc` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 7` — **[노출 0%]** 긴 비단 예복, 황금 잔 |
| 7 | `false_friend` | `npc` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 깃털 모자, 치켜든 술잔 |
| 8 | `party_dancer` | `npc` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 9` — **[노출 0%]** 단정한 축제 의상, 금탬버린·붉은 리본 |
| 9 | `wine_table` | `hazard` | `32x32` (2×1) | `(16, 28)` | `(-13, -12, 26, 14)` | `idle`: `row 0, [0,1], idle 0, fps: 3` — 황금 주전자·포도주 잔 연회 탁자 |
| 10 | `feast_cart` | `hazard` | `32x32` (2×1) | `(16, 28)` | `(-13, -12, 26, 14)` | `idle`: `row 0, [0], idle 0, fps: 1`; `roll`: `row 0, [0,1], idle 0, fps: 8` — 바퀴 달린 사치 만찬 수레 |
| 11 | `luxury_chest` | `prop` | `24x32` (2×1) | `(12, 28)` | `(-9, -12, 18, 14)` | `closed`: `[0], idle 0, fps: 1`; `opened`: `[1], idle 1, fps: 1` — 금장 상자 함정 |
| 12 | `throne` | `prop` | `48x48` (2×1) | `(24, 42)` | `(-18, -22, 36, 24)` | `idle`: `row 0, [0,1], idle 0, fps: 3` — 황금 왕좌 |
| 13 | `pig` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-8, -10, 16, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 9` — 진흙 돼지 |
| 14 | `creditor` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 8` — 남색 관모 일반 추심원 |
| 15 | `pursuer_creditor` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-6, -8, 12, 10)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 10` — 붉은 깃 관모 + 붉은 영장·횃불 추격 추심원 |
| 16 | `carob_pod` | `pickup` | `24x32` (2×1) | `(12, 26)` | `(-7, -10, 14, 12)` | `idle`: `row 0, [0,1], idle 0, fps: 4` — 쥐엄나무 열매 |
| 17 | `cactus` | `hazard` | `24x32` (2×1) | `(12, 28)` | `(-7, -10, 14, 12)` | `idle`: `row 0, [0,1], idle 0, fps: 2` — 가시 선인장 |
| 18 | `dust_devil` | `hazard` | `24x32` (3×1) | `(12, 28)` | `(-8, -10, 16, 12)` | `spin`: `row 0, [0,1,2], idle 0, fps: 10` — 사막 모래 회오리 |
| 19 | `mirage_house` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], idle 0, fps: 3`; `dissolving`: `[1,2], idle 2, fps: 6` — 오아시스 여관 신기루 |
| 20 | `mirage_room` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], idle 0, fps: 3`; `dissolving`: `[1,2], idle 2, fps: 6` — 아늑한 침대와 등불 내 방 신기루 |
| 21 | `mirage_food` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], idle 0, fps: 3`; `dissolving`: `[1,2], idle 2, fps: 6` — 따뜻한 만찬 식탁 신기루 |
| 22 | `mirage_smile` | `prop` | `48x48` (3×1) | `(24, 42)` | `(-18, -24, 36, 28)` | `intact`: `[0,1], idle 0, fps: 3`; `dissolving`: `[1,2], idle 2, fps: 6` — 두 팔 벌려 미소 짓는 가족 환영 |
| 23 | `accuser_shadow` | `hazard` | `24x32` (3×4) | `(12, 28)` | `(-7, -9, 14, 11)` | `down/left/right/up`: `[1,0,2,0]`, idle `0`, `fps: 9` — 심연 후드 정죄 그림자 |
| 24 | `banquet_table` | `prop` | `48x32` (2×1) | `(24, 28)` | `(-20, -16, 40, 18)` | `idle`: `row 0, [0,1], idle 0, fps: 4` — 아버지 집 잔칫상 |
| 25 | `switch_plate` | `prop` | `24x24` (2×1) | `(12, 16)` | `(-8, -8, 16, 12)` | `unpressed`: `[0], idle 0, fps: 1`; `pressed`: `[1], idle 1, fps: 1` — 황동·올리브 석판 스위치 |
| 26 | `gate_door` | `prop` | `32x32` (2×1) | `(16, 28)` | `(-16, -14, 32, 16)` | `closed`: `[0], idle 0, fps: 1`; `open`: `[1], idle 1, fps: 1` — 2타일(32px) 폭 철창·목재 아치 성문 |
| 27 | `crumble_tile` | `prop` | `16x16` (3×1) | `(8, 8)` | `(-7, -7, 14, 14)` | `intact`: `[0], idle 0, fps: 1`; `shaking`: `[0,1], idle 1, fps: 12`; `open_pit`: `[2], idle 2, fps: 1` — 균열/붕괴 발판 |
| 28 | `trap_ambush` | `prop` | `24x24` (3×1) | `(12, 16)` | `(-8, -8, 16, 16)` | `armed`: `[0], idle 0, fps: 1` (짚더미/모래더미 위장); `telegraph`: `[0,1], idle 1, fps: 14` (흔들림); `triggered`: `[2], idle 2, fps: 1` (헤집어진 흔적) |

### 3.2 `gate_door` 초크포인트 방향 및 배치 규약 (Zero Side-Gap Rule)
- `gate_door` (`32x32`, 히트박스 `32x16`)가 3/4 탑다운 원근감을 해치지 않고 빈틈없이 통로를 완벽히 차단하도록, `scripts/generate-maps.mjs`는 **모든 `gate_door`를 반드시 좌우가 고체 벽(`collision === 1`)으로 막힌 정확히 `2타일(32px)` 폭의 남-북(N–S) 아치형 병목(Choke Point) 통로 중앙**에 배치합니다. (동-서로 진행하는 구간에서도 성문 앞뒤로 짧은 2타일 폭 수직 문턱을 형성하여 성문 정면이 항상 카메라를 향하고 양옆으로 새어 나가는 틈이 `0px`이 되게 설계합니다.)

---

## 4. UI 픽셀 에셋 및 수제 `way_back_home_logo.png` 표준 (`public/assets/ui/`)

### 4.1 `way_back_home_logo.png` (`240 x 84` px) 수제 픽셀 타이포그래피 필수 규격
- **단순 디버그 비트맵 폰트 확대 절대 금지**: `3x5`나 `5x7` 사각 블록 글자를 정수 확대해 찍어내는 조악한 방식을 엄격히 금지합니다.
- **수제 세리프/캘리그라피 도트 설계**:
  1. `240x84` 캔버스 위에서 대문자 높이(`Cap Height`) `18~24px`, 소문자 `12~15px`, 획 굵기 변화와 부드러운 곡선 안티클러스터링이 살아있는 **클래식 JRPG 타이틀 급 수제 픽셀 세리프 레터링(`Way Back Home`)** 으로 제작합니다.
  2. **4단계 R4 황금 베벨 그라데이션**: 글자 상단 림 `#FFF099` → 상중단 `#F7C844` → 하중단 `#D48E24` → 하단 입체 음영 `#8F5319` + 외곽 `2px` `#1E1619` 셀아웃 및 우하단 드롭섀도.
  3. **성서적 상징 크레스트(Crest)**: 로고 상단/배경 중앙에 등불 켜진 유대 아치 대문과 집으로 구불구불 이어지는 황금빛 귀향길 실루엣, 그리고 미세한 별빛 반짝임(`#FFF6E3`) 도트를 조화롭게 배치합니다.

### 4.2 전체 UI 에셋 목록 (`9종`)
1. `way_back_home_logo.png` (`240x84`) — 타이틀 & 별밤 엔딩 공식 로고
2. `icon_waypoint_arrow.png` (`16x16`) — 2D 엣지 웨이포인트 나침반 화살표
3. `icon_alert_bang.png` (`16x16`) — `trap_ambush` `0.45s` 사전 경고 느낌표(`!`) 배지
4. `icon_coin.png` (`16x16`), 5. `icon_carob.png` (`16x16`), 6. `icon_wind_arrow.png` (`16x16`), 7. `icon_grace_ring.png` (`16x16`), 8. `dpad_arrows.png` (`64x16`), 9. `panel_9slice.png` (`24x24`).

---

## 5. 8종 서브스테이지 타일셋(`0..15` 복원) 및 `48x48` 맵 스키마

### 5.1 서브스테이지별 전용 타일셋 (`public/assets/tiles/stage1_1_tiles.png` .. `stage4_2_tiles.png`)
각 서브스테이지의 고유 분위기(특히 `STAGE_2_1` 진흙탕 vs `STAGE_2_2` 메마른 황토 언덕 + 북단 모래 신기루 능선, `STAGE_1_1` 밤거리 vs `STAGE_1_2` 대신전, `STAGE_4_1` 어두운 골짜기 vs `STAGE_4_2` 올리브 동산과 아버지 집 마당)를 정교하게 표현하기 위해 **8종 타일셋(`128x32` px, `8열 × 2행 = 16슬롯`, `16x16` 타일)** 을 생성합니다 (하위 호환용 `stage1..4_tiles.png` 별칭 사본 포함).

#### 표준 타일 슬롯 인덱스 규약 (`0..15` 복원)
- `0`: 투명 빈 타일 (`props` 레이어 빈 칸용; `ground` 레이어는 반드시 `1..15` 사용)
- `1`: 차분한 기본 보행 바닥 A (저대비 평면 클러스터)
- `2`: 차분한 기본 보행 바닥 B (미세 변주)
- `3`: 주 경로 도로 / 카펫 / 돌길 바닥 타일
- `4`: 도로 가장자리 경계 연석 타일
- `5`: 보조 테마 지면 (잔디 / 오아시스 물결 / `STAGE_2_2` 북단 모래 능선 바닥 / 마당 돌판)
- `6`: 체크포인트(`midCheckpoint`, `midCheckpoint2`) 표식 바닥 타일
- `7`: 최종 목표(`goal`) 구역 바닥 타일 (왕좌 단상 / 환영 언덕 / 회개 제단 / 아버지 집 대문 앞)
- `8`: 주 외벽 / 절벽 / 건물 매스 타일 (`collision: 1`)
- `9`: 울타리 / 난간 / 기둥 매스 타일 (`collision: 1`)
- `10`: 자연 장애물 A — 나무 / 큰 바위 / 조각상 (`collision: 1`)
- `11`: 자연 장애물 B — 벨벳 차단봉 / 여물통 / 돌담 (`collision: 1`)
- `12`: 비충돌 바닥 장식 A (등불 빛무리 / 잔꽃 / 자갈)
- `13`: 비충돌 바닥 장식 B (짚푸라기 / 모래 물결 / 낙엽)
- `14`: 아치 대문 좌측 기둥 (`collision: 1`)
- `15`: 아치 대문 우측 기둥 (`collision: 1`)

*(렌더러 `bakeStageMap`은 `collision[idx] === 1` 타일이 상·하·좌·우 중 어느 방향에서 `collision === 0`과 인접하는지 검사하여, **노출된 외곽 변에만 `2px` `#1E1619` 외곽선 + 북쪽 하이라이트 림 + 남쪽 접지 그림자를 자동 합성**함으로써 내부 격자선 없는 매끄러운 NDS 벽면을 완성합니다!)*

### 5.2 `48x48` 맵 JSON 스키마 (`public/assets/maps/stage1_1.json` .. `stage4_2.json`)
- `width: 48`, `height: 48`, `tileSize: 16`, `layers.{ground, props, collision}` 길이 각 **`2304`**.
- 필수 필드: `id`, `title`, `width`, `height`, `tileSize`, `tileset`, `layers`, `spawn`, `midCheckpoint`, `midCheckpoint2`, `goal: { x, y, radius }`, `waypoints`, `bfsVerification: { totalPx, share: { UP, DOWN, LEFT, RIGHT } }`, `placements`.

---

## 6. 아트 검수용 필수 프리뷰 산출물 (`public/assets/preview/`)

1. `public/assets/preview/art-contact-sheet.png`: 28종 전체 스프라이트(3x~4x 정수 확대) + 수제 `way_back_home_logo.png`(`240x84`) + 신규 UI 아이콘 일람표.
2. `public/assets/preview/stage1_1-map-preview.png` ~ `stage4_2-map-preview.png` (8장): 각 `768x768` 서브스테이지의 노출 경계 벽면, 스위치-성문 아치 병목, 체크포인트 2곳, 그리드 BFS 경로선, 엔티티 배치가 합성된 풀 맵 프리뷰.
