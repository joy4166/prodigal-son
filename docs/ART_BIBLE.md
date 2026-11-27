# 돌아온 탕자: 함께 집으로 — ART BIBLE (NDS Pixel Art & Asset Specification)

> **문서 버전**: Phase 0 Revised v1.1  
> **레퍼런스 미학**: 닌텐도 DS(NDS) 포켓몬스터 4~5세대 (하트골드·소울실버 / 블랙·화이트) 3/4 탑다운 도트 감성  
> **핵심 원칙**: 따뜻한 선택적 외곽선(Warm Sel-Out), 통일된 32색 성서적 웜 팔레트, 생동감 있는 보행 바운스·실루엣 차별화, 이미지 내 텍스트/기호 절대 금지

---

## 1. NDS 포켓몬 4~5세대 탑다운 픽셀 미학 및 프로시저럴 제작 규칙

1. **3/4 오블리크 탑다운 시점 (Oblique Top-Down Camera)**:
   - 건축물, 잔칫상, 보물상자, 왕좌는 윗면(지붕/상판)과 정면(입면)이 동시에 보이는 클래식 NDS JRPG 각도로 제작합니다.
   - 캐릭터는 **`24x32` 픽셀 프레임** 안에서 머리 대 몸통 비율이 약 `1 : 1.15`인 친근하고 표정이 살아있는 **2등신 치비(Chibi)** 비례를 유지합니다.
2. **막대 인형(Peg-Doll) 방지 필수 애니메이션·실루엣 규칙**:
   - **보행 수직 바운스 (1px Vertical Walk Bob)**: 모든 4방향 캐릭터 시트에서 `walk1`(`col 1`)과 `walk2`(`col 2`) 프레임은 `idle`(`col 0`) 대비 **머리·상체가 `1px` 위(`y - 1`)로 들썩이는 수직 바운스**와 **좌우 반대 팔·옷자락 스윙**을 반드시 포함해야 합니다. 발만 까딱이고 상체가 고정된 평면적 슬라이딩 도트는 불합격입니다.
   - **상반신 실루엣 즉각 식별성 (`320x288` 해상도 기준)**: 색상을 흑백으로 바꾸더라도 머리·어깨·소품 실루엣만으로 캐릭터가 즉시 구분되어야 합니다 (§3.2 상세 규정 준수).
3. **따뜻한 선택적 외곽선 (Warm Sel-Out — 순수 검정 외곽선 금지)**:
   - 캐릭터와 사물 외곽선에 `#000000` 단색 실선을 두르지 않습니다.
   - 어두운 외곽선에는 에스프레소 차콜(`#1E1619`)과 딥 엄버(`#332429`)를 사용하고, 빛을 받는 머리 윗부분·어깨선에는 색조에 맞춘 어두운 갈색/자주색(`#4E393B`, `#5C1926`, `#6E472B`)을 배치합니다. (`#120D14`는 눈동자 코어 및 `accuser_shadow` 심연 본체에만 제한 사용)
4. **광원 및 클러스터 셰이딩 (Cluster Shading)**:
   - 주 광원은 **좌상단(북서쪽, 10시 방향)** 에서 비추는 따뜻한 근동(Near-East) 햇살입니다.
   - 캐릭터 도트에는 노이즈 디더링을 금지하고 2~3단계의 또렷한 픽셀 클러스터 명암을 사용합니다. (모래밭·돌길 타일 바닥에만 절제된 2x2 정돈 패턴 허용)
   - 부유 망령(`accuser_shadow`)을 제외한 모든 캐릭터와 지상 프롭 발밑에는 지면 접지감을 주는 타원형 그림자 픽셀을 반드시 포함합니다.
5. **이미지 내부 텍스트·유사 문자 0% 절대 규칙 (Zero Embedded Text & Anti-Glyph)**:
   - 모든 스프라이트, 타일셋, UI 아이콘, 그리고 **`prologue_1..4.png` 및 `epilogue_1..4.png` 만화 컷 내부에는 한글·영문·숫자·가짜 외계어 낙서(pseudo-scribbles)·간판 현판·말풍선 도형·워터마크를 단 하나도 그려 넣지 않습니다.** 모든 텍스트는 HTML/Canvas 픽셀 웹폰트(`DungGeunMo` / `Galmuri11`) 레이어에서 렌더링합니다.

---

## 2. 통합 32색 웜 팔레트 및 스테이지별 색온도 아크

### 2.1 고정 32색 팔레트 (8 Ramps × 4 Colors)

전 에셋은 아래 **32개 고정 HEX 색상**(+ 투명 `#00000000`)만 사용하여 일관된 색채 조화를 유지합니다.

| 번호 | 램프 분류 | Color 1 (Highlight) | Color 2 (Light/Mid) | Color 3 (Shade) | Color 4 (Deep/Outline) | 주요 사용처 |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **R1** | **Ink & Warm Outline** | `#4E393B` (Bark Umber) | `#332429` (Deep Espresso) | `#1E1619` (Sel-Out Ink) | `#120D14` (Abyss Core) | 캐릭터 외곽선, 눈동자, 정죄의 그림자 코어 |
| **R2** | **Linen & Skin** | `#FFF6E3` (Sunlit Cream) | `#F5DEC0` (Warm Skin Light) | `#DFA882` (Tan Skin Mid) | `#B57453` (Terracotta Skin) | 피부톤, 아버지의 흰 수염/속옷, 회복 예복 밝은면 |
| **R3** | **Ochre, Sand & Mud** | `#F2D28B` (Desert Sand) | `#D9A85B` (Golden Ochre) | `#A6723F` (Dry Clay/Wood) | `#6E472B` (Pigpen Mud) | 광야 모래, 황톳길, 나무 울타리, 돼지우리 진흙 |
| **R4** | **Royal Gold & Grace** | `#FFF099` (Grace Sparkle) | `#F7C844` (Royal Gold) | `#D48E24` (Burnished Gold) | `#8F5319` (Bronze Shade) | 황금 왕좌, 보물상자, 가락지, 아버지의 구원 파동 |
| **R5** | **Crimson & Silk** | `#F28D85` (Coral Rose) | `#D14949` (Festive Crimson) | `#962934` (Velvet Wine) | `#5C1926` (Mulberry Dark) | 부자 시절 비단옷, 아버지 겉옷, 유혹자 예복, 레드카펫 |
| **R6** | **Olive & Carob** | `#B8D474` (Young Sprout) | `#78A346` (Olive Green) | `#466E36` (Cypress Mid) | `#2A4528` (Deep Foliage) | 고향 집 올리브 나무, 맏아들 의복 포인트, 쥐엄나무 잎 |
| **R7** | **Mirage & Indigo** | `#A8E0E8` (Mirage Cyan) | `#5BA3C2` (Oasis Azure) | `#36638A` (Slate Indigo) | `#223854` (Night Tunic) | 신기루 집 일렁임, 거짓 친구/추심원 의복, 밤하늘 |
| **R8** | **Stone, Rag & Violet** | `#CFC7BE` (Warm Limestone) | `#998F86` (Dusty Rag) | `#695E63` (Ashen Cobble) | `#432B4F` (Accuser Violet) | 돌길, 누더기 옷, 정죄의 그림자 보랏빛 오라 |

### 2.2 스테이지별 색온도 및 감정 아크 (Stage Palette Temperature Arc)

| 스테이지 | 지배 램프 (Dominant) | 포인트 램프 (Accent) | 시각적 감정선 연출 |
| :--- | :--- | :--- | :--- |
| **STAGE 1 (먼 나라의 거리)** | **R4** (Royal Gold), **R5** (Crimson), **R8** (`#CFC7BE` 밝은 석재) | **R7** (`#5BA3C2` 연회 망토) | 과장되고 들뜬 인공적 화려함 → 파산 순간 **R7/R8 어두운 잿빛(`#223854`, `#695E63`)** 암전으로 급전환 |
| **STAGE 2 (돼지우리의 기근)** | **R3** (`#6E472B` 진흙, `#A6723F`), **R8** (`#998F86` 잿빛) | **R6** (`#78A346` 쥐엄나무 열매) | 채도가 빠진 칙칙하고 무거운 진흙탕 속 생존을 위한 초록빛 열매의 처절한 대비 |
| **STAGE 3 (광야와 신기루)** | **R3** (`#F2D28B`, `#D9A85B` 열사 모래) | **R7** (`#A8E0E8`, `#5BA3C2` 신기루) | 눈부시고 메마른 황금빛 열풍 속에 달콤하게 아른거리다 부서지는 차가운 청록빛 신기루 |
| **STAGE 4 (집으로 가는 길)** | 남·중단: **R8/R1** (`#432B4F`, `#120D14` 어둠) + **R7** 황혼<br>북단 회복: **R4/R2/R5/R6** | **R4** (`#FFF099` 은혜의 파동), **R5** (`#D14949` 아버지 품) | 숨 막히는 보랏빛 정죄의 어둠을 단숨에 걷어내는 맨발 아버지의 황금빛 은혜와 고향 올리브빛 안식 |

---

## 3. 스프라이트·UI 규격 및 `sprites-manifest.json` 전체 계약

### 3.1 월드 좌표 앵커 및 AABB 히트박스 통일 규약 (`MASTER_PLAN.md` §2.1 동일)
- 모든 스프라이트의 `anchor: { x, y }`는 프레임 내부의 **발밑 접지 중심점**을 의미하며, 이 지점이 서버/클라이언트 월드 좌표 `(worldX, worldY)`에 정확히 놓입니다 (렌더링 좌상단 = `(worldX - anchor.x, worldY - anchor.y)`).
- 모든 `hitbox: { offsetX, offsetY, width, height }`는 **월드 `(worldX, worldY)`(= `anchor` 지점) 기준 상대 오프셋**입니다:
  - `AABB = [worldX + offsetX, worldX + offsetX + width] × [worldY + offsetY, worldY + offsetY + height]`
  - 예: 캐릭터 `anchor: { x: 12, y: 28 }`, `hitbox: { offsetX: -6, offsetY: -8, width: 12, height: 10 }` → 스프라이트 로컬 픽셀 `(6..18, 20..30)` 발목~무릎 영역과 정확히 일치합니다.
- 4방향 캐릭터 시트(`72x128` px, `3 cols × 4 rows`): `row 0: down`, `row 1: left`, `row 2: right`, `row 3: up` / `col 0: idle`, `col 1: walk1 (1px bob + 왼발)`, `col 2: walk2 (1px bob + 오른발)`. 보행 프레임 배열은 `[1, 0, 2, 0]`입니다.

### 3.2 15종 스프라이트 고유 실루엣 및 디자인 명세

1. `prodigal_rich` (`24x32`, 3×4): 이마의 금빛 머리띠(`#F7C844`) + 어깨에 걸친 짧은 진홍색 케이프(`#D14949`)로 상반신이 넓고 당당한 실루엣, 고급 가죽 부츠.
2. `prodigal_ragged` (`24x32`, 3×4): `prodigal_rich`보다 머리·어깨 높이가 `1~2px` 낮게 움츠러든 구부정한 자세, 삐죽 튀어나온 헝클어진 머리카락, 비대칭으로 찢어진 잿빛 누더기 밑단(`#998F86`), 진흙 묻은 맨발.
3. `prodigal_restored` (`24x32`, 3×4): 반듯하게 펴진 상체, 순백 크림(`#FFF6E3`) 속옷 위에 둘러진 축제 진홍색(`#D14949`) 겉옷 숄, 오른손에 반짝이는 금가락지(`#FFF099` 하이라이트 픽셀), 새 가죽 샌들.
4. `father` (`24x32`, 3×4): 풍성하고 인자한 백발과 넓은 흰 수염(`#FFF6E3`) 실루엣, 바람에 나부끼는 진홍·아이보리 겉옷 소매, **보행(`walk1`, `walk2`) 시 옷자락 아래로 선명하게 드러나는 맨발(`#DFA882`)**.
5. `elder_brother` (`24x32`, 3×4): 이마의 작업용 머리끈, 팔짱을 낀 각진 어깨 실루엣, 올리브/슬레이트(`#466E36`, `#36638A`) 단정한 일복, 등/어깨 옆으로 살짝 보이는 밭일 지팡이(괭이 자루) 실루엣.
6. `temptress` (`24x32`, 3×4): **[엄격한 수련회 전체관람가 단정함 규칙]** 피부 노출이 전혀 없는 바닥까지 내려오는 화려한 진홍·자주·금박 궁중 비단 예복, 머리 베일과 금장 비녀 실루엣, 넓은 비단 소매, 한 손에 든 황금 잔/비파 소품 (**노출·클리비지·배꼽 노출 절대 금지**).
7. `false_friend` (`24x32`, 3×4): 비스듬히 쓴 청금색(`#5BA3C2`) 연회 모자(깃털 장식) + 한 손에 높이 치켜든 황금 술잔으로 일반 행인과 즉시 구분되는 실루엣.
8. `pig` (`24x32`, 3×4): 프레임 하단 `20x16` 영역을 꽉 채우는 낮고 통통한 4족 보행 실루엣(`hitbox: 16x10`), 앞으로 내민 납작한 코와 접힌 귀, 진흙 얼룩(`#6E472B`).
9. `creditor` (`24x32`, 3×4): 위로 `3~4px` 솟은 각진 추심원 관모(`#223854`) + 앞으로 내민 빚 문서 두루마리(`#FFF6E3`)로 위압적이고 날카로운 세로 실루엣.
10. `accuser_shadow` (`24x32`, 3×4): 뾰족하게 숙인 검은 후드(`#120D14`), 어깨 주변에 일렁이는 보랏빛(`#432B4F`) 연기 돌기, 어둠 속에서 빛나는 두 눈(`#F28D85`), 발이 없이 갈라지며 떠다니는 망령 하단부.
11. `carob_pod` (`24x32`, 2×1): 초승달처럼 휘어진 갈색·올리브빛 쥐엄나무 열매 꼬투리 2송이와 은은한 반짝임 (`idle` 2프레임 상하 1px 부유).
12. `luxury_chest` (`24x32`, 2×1): 금장 테두리 붉은 보물상자 (`closed`: 뚜껑 닫히고 금빛 반짝임 / `opened`: 뚜껑이 젖혀지며 어두운 연기만 피어오르는 빈 상자).
13. `banquet_table` (`48x32`, 2×1): 구운 살진 송아지 요리, 포도주 단지, 무교병, 양옆 황금 촛대가 놓인 풍성한 축제 식탁 (`idle`: 촛불 불꽃 2프레임 흔들림).
14. `throne` (`48x48`, 2×1): 3단 계단식 단상 위에 솟은 거대한 황금 등받이 왕좌와 붉은 벨벳 방석 (`idle`: 금빛 광택이 흐르는 2프레임 애니메이션).
15. `mirage_house` (`48x48`, 3×1): 아치형 문과 돔 지붕, 따뜻한 등불 창문, 작은 야자수가 달린 오아시스 안식처 (`intact`: `col 0, 1` 은은한 물결 아지랑이 / `dissolving`: `col 1, 2` 수평 픽셀이 어긋나며 모래알로 흩어져 사라짐).

### 3.3 `public/assets/sprites/sprites-manifest.json` 15종 완전체 스키마

```json
{
  "version": 1,
  "palette": [
    "#4E393B", "#332429", "#1E1619", "#120D14",
    "#FFF6E3", "#F5DEC0", "#DFA882", "#B57453",
    "#F2D28B", "#D9A85B", "#A6723F", "#6E472B",
    "#FFF099", "#F7C844", "#D48E24", "#8F5319",
    "#F28D85", "#D14949", "#962934", "#5C1926",
    "#B8D474", "#78A346", "#466E36", "#2A4528",
    "#A8E0E8", "#5BA3C2", "#36638A", "#223854",
    "#CFC7BE", "#998F86", "#695E63", "#432B4F"
  ],
  "sprites": {
    "prodigal_rich": {
      "file": "/assets/sprites/prodigal_rich.png",
      "category": "character",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 }
      }
    },
    "prodigal_ragged": {
      "file": "/assets/sprites/prodigal_ragged.png",
      "category": "character",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 }
      }
    },
    "prodigal_restored": {
      "file": "/assets/sprites/prodigal_restored.png",
      "category": "character",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 }
      }
    },
    "father": {
      "file": "/assets/sprites/father.png",
      "category": "character",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 10 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 10 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 10 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 10 }
      }
    },
    "elder_brother": {
      "file": "/assets/sprites/elder_brother.png",
      "category": "character",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 6 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 6 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 6 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 6 }
      }
    },
    "temptress": {
      "file": "/assets/sprites/temptress.png",
      "category": "npc",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 7 }
      }
    },
    "false_friend": {
      "file": "/assets/sprites/false_friend.png",
      "category": "npc",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 }
      }
    },
    "pig": {
      "file": "/assets/sprites/pig.png",
      "category": "hazard",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -8, "offsetY": -10, "width": 16, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 9 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 9 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 9 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 9 }
      }
    },
    "creditor": {
      "file": "/assets/sprites/creditor.png",
      "category": "hazard",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -6, "offsetY": -8, "width": 12, "height": 10 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 }
      }
    },
    "accuser_shadow": {
      "file": "/assets/sprites/accuser_shadow.png",
      "category": "hazard",
      "frameWidth": 24, "frameHeight": 32, "columns": 3, "rows": 4,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -7, "offsetY": -9, "width": 14, "height": 11 },
      "animations": {
        "down":  { "row": 0, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "left":  { "row": 1, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "right": { "row": 2, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 },
        "up":    { "row": 3, "frames": [1, 0, 2, 0], "idleFrame": 0, "fps": 8 }
      }
    },
    "carob_pod": {
      "file": "/assets/sprites/carob_pod.png",
      "category": "pickup",
      "frameWidth": 24, "frameHeight": 32, "columns": 2, "rows": 1,
      "anchor": { "x": 12, "y": 26 },
      "hitbox": { "offsetX": -7, "offsetY": -10, "width": 14, "height": 12 },
      "animations": {
        "idle": { "row": 0, "frames": [0, 1], "idleFrame": 0, "fps": 4 }
      }
    },
    "luxury_chest": {
      "file": "/assets/sprites/luxury_chest.png",
      "category": "prop",
      "frameWidth": 24, "frameHeight": 32, "columns": 2, "rows": 1,
      "anchor": { "x": 12, "y": 28 },
      "hitbox": { "offsetX": -9, "offsetY": -12, "width": 18, "height": 14 },
      "animations": {
        "closed": { "row": 0, "frames": [0], "idleFrame": 0, "fps": 1 },
        "opened": { "row": 0, "frames": [1], "idleFrame": 1, "fps": 1 }
      }
    },
    "banquet_table": {
      "file": "/assets/sprites/banquet_table.png",
      "category": "prop",
      "frameWidth": 48, "frameHeight": 32, "columns": 2, "rows": 1,
      "anchor": { "x": 24, "y": 28 },
      "hitbox": { "offsetX": -20, "offsetY": -16, "width": 40, "height": 18 },
      "animations": {
        "idle": { "row": 0, "frames": [0, 1], "idleFrame": 0, "fps": 4 }
      }
    },
    "throne": {
      "file": "/assets/sprites/throne.png",
      "category": "prop",
      "frameWidth": 48, "frameHeight": 48, "columns": 2, "rows": 1,
      "anchor": { "x": 24, "y": 42 },
      "hitbox": { "offsetX": -18, "offsetY": -22, "width": 36, "height": 24 },
      "animations": {
        "idle": { "row": 0, "frames": [0, 1], "idleFrame": 0, "fps": 3 }
      }
    },
    "mirage_house": {
      "file": "/assets/sprites/mirage_house.png",
      "category": "prop",
      "frameWidth": 48, "frameHeight": 48, "columns": 3, "rows": 1,
      "anchor": { "x": 24, "y": 42 },
      "hitbox": { "offsetX": -18, "offsetY": -24, "width": 36, "height": 28 },
      "animations": {
        "intact":     { "row": 0, "frames": [0, 1], "idleFrame": 0, "fps": 3 },
        "dissolving": { "row": 0, "frames": [1, 2], "idleFrame": 2, "fps": 6 }
      }
    }
  }
}
```

### 3.4 UI 픽셀 에셋 명세 (`public/assets/ui/`)

`@art-maker`는 `scripts/generate-sprites.mjs`에서 아래 6종의 NDS 스타일 UI 픽셀 에셋도 동일한 32색 팔레트와 무텍스트 원칙으로 생성합니다:

| 파일 경로 | 해상도 | 구성 및 용도 |
| :--- | :---: | :--- |
| `public/assets/ui/icon_coin.png` | `16x16` | Stage 1 자산 HUD용 금화 아이콘 (`#FFF099`, `#F7C844`, `#D48E24`, 외곽 `#332429`, **숫자/글자 각인 금지 — 순수 별/마름모 광택 문양**) |
| `public/assets/ui/icon_carob.png` | `16x16` | Stage 2 허기 게이지용 쥐엄나무 열매 아이콘 (`#B8D474`, `#78A346`, `#6E472B`) |
| `public/assets/ui/icon_wind_arrow.png` | `16x16` | Stage 3 모래폭풍 풍향계용 위쪽(`UP`) 기준 픽셀 화살표 (`#FFF099`, `#A8E0E8`, 외곽 `#1E1619` — 클라이언트에서 45° 단위 회전 사용) |
| `public/assets/ui/icon_grace_ring.png` | `16x16` | Stage 4 및 완료 화면용 아버지의 금가락지 & 보석 아이콘 (`#FFF099`, `#F7C844`, `#D14949`) |
| `public/assets/ui/dpad_arrows.png` | `64x16` | 가로 4열(`16x16` × 4: `col 0=UP`, `col 1=DOWN`, `col 2=LEFT`, `col 3=RIGHT`) 터치 패드 및 팀원 실시간 입력 나침반 아이콘 |
| `public/assets/ui/panel_9slice.png` | `24x24` | `8x8` 코너/엣지/센터 9-Slice용 NDS 대화창 프레임 (외곽 `#1E1619`, 금장 테두리 `#D48E24`, 내부 양피지 `#FFF6E3`) |

---

## 4. `16x16` 타일셋 및 `stage1..4.json` 맵 데이터 스키마

### 4.1 타일셋 이미지 규격 (`public/assets/tiles/stage1_tiles.png` ~ `stage4_tiles.png`)
- **타일 크기**: `16 x 16` px / **시트 크기**: 가로 `8열` × 세로 `2행` = **`128 x 32` px PNG** (`tileId = row * 8 + col`, 총 16슬롯 `0..15`).
- **타일 인덱스 표준 규약**:
  - `0`: 투명 빈 타일 (`props` 레이어의 빈 공간용; `ground` 레이어는 반드시 `1..15`만 사용)
  - `1`: 기본 보행 바닥 A / `2`: 기본 보행 바닥 B (자연스러운 변주)
  - `3`: 중앙 주 도로 / 카펫 타일 (Stage 1 레드카펫, Stage 2 진흙 수로, Stage 3 바위 오솔길, Stage 4 고향 돌담길)
  - `4`: 도로 가장자리 경계석 타일 / `5`: 보조 지면 (잔디 / 오아시스 모래 / 마당)
  - `6`: 체크포인트 표식 바닥 타일 / `7`: 북단 목표 구역 바닥 타일
  - `8`: 좌/우 외벽 또는 건물 벽면 (충돌 `1`) / `9`: 울타리·난간·기둥 (충돌 `1`)
  - `10`: 자연 장애물 A (가로수 / 바위 / 올리브 나무 하단, 충돌 `1`) / `11`: 자연 장애물 B (모래언덕 바위 그늘 / 여물통 / 돌담, 충돌 `1`)
  - `12`: 비충돌 장식 프롭 A (꽃 / 풀포기 / 등불 받침) / `13`: 비충돌 장식 프롭 B (자갈 / 깨진 토기 조각 / 빛무리)
  - `14`: 북단 대문 좌측 아치 기둥 / `15`: 북단 대문 우측 아치 기둥

### 4.2 맵 JSON 정확 스키마 (`public/assets/maps/stage1.json` ~ `stage4.json`)

모든 맵은 `width: 20`, `height: 60`, `tileSize: 16` 규격을 따르며, `ground`, `props`, `collision` 배열은 길이 **`1200` (`20 * 60`)** 인 1차원 정수 배열(`index = tileY * width + tileX`)입니다.

```json
{
  "id": "STAGE_1",
  "title": "제1장: 먼 나라의 화려한 거리",
  "width": 20,
  "height": 60,
  "tileSize": 16,
  "tileset": "/assets/tiles/stage1_tiles.png",
  "layers": {
    "ground": [1, 1, 3, "... 정확히 1200개 정수 (1..15) ..."],
    "props": [8, 0, 0, "... 정확히 1200개 정수 (0..15) ..."],
    "collision": [1, 0, 0, "... 정확히 1200개 정수 (0=이동가능, 1=벽) ..."]
  },
  "spawn": { "x": 160, "y": 912 },
  "midCheckpoint": { "x": 160, "y": 480 },
  "goalY": 96,
  "placements": [
    { "id": "throne_1", "type": "throne", "x": 160, "y": 96, "behavior": "static" },
    { "id": "temptress_1", "type": "temptress", "x": 96, "y": 784, "behavior": "patrol_x", "minX": 64, "maxX": 256, "speed": 46 },
    { "id": "chest_1", "type": "luxury_chest", "x": 224, "y": 688, "behavior": "static" }
  ]
}
```

- `placements[].behavior` 허용 타입: `"static"`, `"patrol_x"` (`minX, maxX, speed`), `"patrol_y"` (`minY, maxY, speed`), `"wander_box"` (`minX, maxX, minY, maxY, speed`), `"orbit"` (`centerX, centerY, radius, angularSpeed, phase`).

---

## 5. 프롤로그·에필로그 픽셀 만화 패널 명세 (8 Cuts, `640x480`)

### 5.1 캐릭터 & 건축 외형 연속성 잠금표 (Continuity Lock across all 8 Panels)
AI 서브에이전트(`image-generator`) 호출 시 컷마다 인물 생김새나 집 모양이 달라지는 현상을 막기 위해 모든 프롬프트에 아래 고정 외형 묘사를 동일하게 삽입해야 합니다:

| 대상 | 8컷 전체 고정 시각 특징 (Continuity Lock) |
| :--- | :--- |
| **둘째 아들 (탕자)** | 짙은 갈색 곱슬 단발머리(`#332429`), 젊은 근동 청년 피부톤(`#DFA882`), 프롤로그에서는 금장 테두리가 달린 진홍색 튜닉(`#D14949` + `#F7C844`)과 어깨 숄 착용 |
| **아버지** | 어깨까지 내려오는 풍성한 은백색 머리카락과 둥근 백발 수염(`#FFF6E3`), 따뜻한 아이보리 속옷(`#F5DEC0`) 위에 걸친 깊은 진홍색 겉옷(`#962934` / `#D14949`), 에필로그 마당 장면에서는 **맨발** 노출 |
| **맏아들** | 짧고 단정하게 넘긴 흑갈색 머리(`#1E1619`), 이마의 천 머리끈, 올리브 그린(`#466E36`)과 슬레이트 남색(`#36638A`)이 배색된 소박한 일복 튜닉, 각진 눈썹 |
| **아버지의 집과 대문** | 1세기 유대(Judean) 양식의 따뜻한 석회암 돌담(`#CFC7BE`), 아치형 돌대문, 마당의 고목 올리브 나무(`#78A346`)와 따뜻한 호박색 걸이 등불(`#F7C844`) |

### 5.2 강력한 텍스트·유사 기호 차단 가드레일 (Anti-Glyph Prompt Rules)
- 모든 `image-generator` 프롬프트에 아래 금지 조항을 반드시 포함합니다:
  > **"STRICTLY ZERO TEXT: Do NOT include any letters, words, Hangul, English, Hebrew, numbers, pseudo-writing scribbles, open written scrolls, shop signboards, plaques, banners, speech bubbles, comic panel borders/gutters, or UI frames. Pure full-bleed 640x480 16-bit/NDS pixel art illustration only."**
- 돈주머니(`prologue_3`)는 매듭 묶인 가죽 주머니로만 묘사하고 동전 숫자나 장부 문서를 그리지 않으며, 건물 외벽에도 간판이나 현판을 절대 배치하지 않습니다.

### 5.3 8개 컷별 구도 및 조명 디렉션 (`public/assets/comics/`)

| 파일명 | 장면 구도 및 조명 디렉션 (`640x480`, 4:3 Full-Bleed) |
| :--- | :--- |
| `prologue_1.png` | **평화로운 아버지의 집과 먼 동경**: 황금빛 오후의 유대 석회암 정원 테라스와 올리브 과수원. 배경 왼편에서 백발의 아버지와 올리브 일복의 맏아들이 평화롭게 거닐고, 전경 오른편 돌난간에 기댄 진홍 튜닉의 둘째 아들이 지평선 너머 아득히 반짝이는 도시 불빛을 바라봄. |
| `prologue_2.png` | **분깃을 요구하는 둘째 아들**: 등불 켜진 석조 실내. 당돌하게 한 손을 내미는 둘째 아들과, 맞은편에서 가슴이 무너지는 듯 깊은 슬픔이 어린 눈빛으로 아들을 바라보는 백발의 아버지. |
| `prologue_3.png` | **눈물로 내어주시는 유산 주머니**: 두 사람의 손 클로즈업. 아버지의 주름진 두 손이 매듭 묶인 묵직한 황토색 가죽 주머니를 둘째 아들의 두 손 위에 조용히 내려놓음 (문서·글자 없음, 따뜻한 등불 역광). |
| `prologue_4.png` | **아버지를 등지고 떠나는 발걸음**: 아치형 석회암 돌대문 밖 황톳길로 둘째 아들이 아버지를 등진 채 걸어 나가고, 대문 문턱 그늘에 홀로 서 있는 아버지가 멀어지는 아들의 뒷모습을 끝까지 바라보고 있음 (Stage 4에서 아버지가 여전히 이 길을 바라보다 맨발로 달려 나오게 되는 시각적 복선). |
| `epilogue_1.png` | **잔칫집 밖에서 분노하는 맏아들**: 짙은 푸른 황혼(`#223854`). 환한 호박색 등불이 새어 나오는 아치형 돌대문 밖 마당에서 나무 괭이를 쥔 올리브 일복의 맏아들이 주먹을 쥔 채 잔칫집을 노려보며 들어가기를 거부함. |
| `epilogue_2.png` | **다시 맨발로 나와 간청하시는 아버지**: 어두운 밤 마당까지 맨발로 걸어 나온 백발의 아버지가 팔짱을 낀 채 고개를 돌린 맏아들의 두 어깨를 따뜻하게 감싸 쥐며 간곡히 바라보는 투샷 (차가운 밤공기 `#36638A` vs 대문 등불 `#F7C844`). |
| `epilogue_3.png` | **굳게 닫힌 맏아들의 눈동자 줌인**: 익스트림 클로즈업(Extreme Close-up). 따뜻한 잔치 등불 불빛이 눈동자 속에 일렁이지만, 끝내 눈물을 삼키며 차갑게 굳어버린 맏아들의 두 눈과 팽팽히 찌푸린 미간. |
| `epilogue_4.png` | **마음속 광야로 걸어가는 또 다른 탕자**: 상징적 이중 연출. 등불 켜진 아치형 돌대문 앞에 육신은 멈춰 서 있는 맏아들에게서 반투명한 청회색(`#5BA3C2`/`#695E63`) 내면의 실루엣이 분리되어 반대편 어둡고 메마른 밤의 광야 언덕으로 홀로 걸어 나가는 뒷모습. |

---

## 6. 아트 검수용 필수 프리뷰 산출물 (`public/assets/preview/`)

`@art-maker`는 Phase 2 완료 시 `@art-director`가 시각 검수를 수행할 수 있도록 아래 프리뷰 이미지를 반드시 생성합니다:
1. `public/assets/preview/art-contact-sheet.png`: 32색 팔레트 스와치 + 15종 스프라이트 전 프레임(`idle`, `walk1`, `walk2` 바운스 비교 가능하도록 3x 정수 배율 확대) + 6종 UI 에셋 일람표.
2. `public/assets/preview/stage1-map-preview.png` ~ `stage4-map-preview.png`: 각 스테이지 전체 맵(`320x960`)에 `ground`, `props`, `placements`가 합성된 풀 맵 프리뷰.
