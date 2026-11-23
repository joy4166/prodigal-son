# 〈돌아온 탕자: Way Back Home〉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 청소년 수련회용 2~4인 각자 스마트폰 실시간 협동 2D 픽셀 탑다운 웹 아케이드 게임(프롤로그·4월드 16맵·인터미션 3회·에필로그 도트 컷 만화 포함)을 클라우드 및 오프라인 로컬 Wi-Fi 서버 겸용 단일 코드베이스로 구현한다.

**Architecture:** Node.js HTTP + `ws` 중앙 서버가 `30Hz` 고정 틱으로 방(2~4인), 방향키 배분/순환/위임, 물리, 충돌, 골드/배고픔, 컷 만화 상태를 단일 권위로 연산해 브로드캐스트한다. 모바일 세로형 Vite + TypeScript 클라이언트는 `320×320` 논리 해상도의 정수 배율 픽셀 Canvas(`imageSmoothingEnabled = false`)와 Web Audio 레트로 사운드로 렌더링하고, 포인터 입력만 서버로 전송한다.

**Tech Stack:** Node.js `>=22`, TypeScript `5.x`, Vite `6.x`, `ws`, `qrcode`, HTML5 2D Canvas, Web Audio API, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-23-prodigal-son-game-design.md`

---

## Global Constraints

- 방 인원: 최소 `2`인 ~ 최대 `4`인 (`ROOM_MIN_PLAYERS = 2`, `ROOM_MAX_PLAYERS = 4`), 4자리 영문 대문자/숫자 방 코드.
- 서버 시뮬레이션 틱: `TICK_HZ = 30` (`33.33ms`), 논리 맵 해상도 `320×320` (`20×20` 타일, 타일당 `16px`).
- 방향키 배분: 월드(`1..4`) 시작 시 전체 랜덤 재배정 + `KEY_INTRO_MS = 2500` 안내 잠금; 3인 모드의 남는 1방향은 `ROTATION_INTERVAL_MS = 10_000` 주기 순환 및 `ROTATION_WARN_MS = 2000` 사전 깜빡임 예고.
- 반대 방향(`up+down` 또는 `left+right`) 동시 입력 시 이동 상쇄 + `isJittering = true` 분열(덜덜 떨림) 상태 브로드캐스트.
- Stage 1 초기 골드 `INITIAL_GOLD = 1_000_000`; `1-1~1-3` 도중이라도 `gold <= 0` 도달 시 즉시 파산 시퀀스(`phase = 'bankrupting'`) 발동; `1-4` 황금 왕좌는 도달 불가하며 레드카펫 진입 시 남은 골드 강제 `0` 차감 후 추락.
- Stage 2 스폰/재소환 초기 배고픔 `STAGE2_START_HUNGER = 65`, 쥐엄열매 회복 상한 `STAGE2_MAX_HUNGER = 65` (100% 만복 절대 불가), `hunger <= 0` 시 스폰 회귀.
- Stage 3 밟고 지나간 모래 발판 붕괴 지연 `SAND_COLLAPSE_MS = 700`.
- Stage 4 `4-4` 진행도 `>= 0.35` 도달 시 아버지 마중 시퀀스(`phase = 'father_rescue'`) 발동, 모든 수치심 그림자 제거 후 에필로그 진입.
- 컷 만화 동기화: 방장 `[다음 컷]` 진행 기본 + `CUTSCENE_FALLBACK_MS = 8000` 경과 또는 방장 오프라인 시 전원 진행 허용.
- 이탈 보호: 세션 토큰 재접속 복구 + `OFFLINE_DELEGATE_MS = 10_000` 이상 연결 끊김 시 남은 온라인 팀원에게 해당 방향키 임시 위임.
- 오프라인 자립성 및 아트: 외부 이미지/폰트/오디오 CDN 사용 금지; 모든 인게임·컷 만화 그래픽은 `imageSmoothingEnabled = false` 픽셀 아트로 통일하며, 노출(나체) 없는 청소년 아케이드 수위 준수.

## Review Focus

1. **방장/팀원의 `[다음 컷]` 연타(더블탭) 레이스**: `50ms` 간격으로 중복 전송된 `ADVANCE_CUTSCENE` 메시지가 깨달음·에필로그 핵심 컷을 통째로 건너뛰지 않도록 `expectedCutIndex` 일치를 검증해야 함 (Task 5 테스트).
2. **방향키를 누른 채(`pointerdown`) 화면 잠금/연결 끊김 발생**: 소켓 종료 즉시 해당 플레이어의 눌린 입력 상태를 해제하지 않으면 캐릭터가 끝없이 벽이나 장애물로 돌진함 (Task 5 테스트).
3. **3인 모드 10초 순환 순간 기존 담당자가 순환 키를 누르고 있던 경우**: 순환 키 소유권이 A→B로 넘어가는 틱에 A의 이전 입력으로 해당 방향이 계속 눌린 채 남지 않아야 함 (Task 1 & Task 3 테스트).
4. **Stage 1 파산 연출(`bankrupting`) 또는 Stage 4 아버지 마중(`father_rescue`) 도중 잔여 장애물 충돌**: 연출 시퀀스 진입 후에는 추가 장애물 충돌이나 스폰 회귀가 절대 발생하지 않아야 함 (Task 3 & Task 4 테스트).
5. **방 정원 초과(5번째 접속)·2인 미만 시작 시도·특수문자/장문 닉네임 입력**: 유효 세션 토큰 없는 5번째 접속은 `ROOM_FULL` 거부, 온라인 인원 `< 2` 상태에서 `START_GAME` 거부, 닉네임은 공백 제거 후 `1..12`자로 정규화하고 DOM에 텍스트(`textContent`)로만 렌더링해야 함 (Task 5 & Task 8 테스트).

---

## File Structure

- `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts` — 프로젝트 빌드, TypeScript, Vitest, Vite 개발/프로덕션 프록시 설정.
- `src/shared/types.ts` — 클라이언트·서버 공통 프로토콜, 상태 타입, 글로벌 상수 정의.
- `src/shared/controls.ts` — 2~4인 방향키 배정, 3인 10초 순환, 오프라인 위임, 대각선 정규화 및 반대 방향 분열 상쇄 순수 엔진.
- `src/shared/cutscenes.ts` — 프롤로그(3)·인터미션①(2)·깨달음②(3)·망설임③(2)·에필로그(5) 총 15컷 도트 컷 만화 대사 및 전환 테이블.
- `src/shared/maps/types.ts`, `src/shared/maps/stages.ts` — `1-1`~`4-4` 16개 서브맵 타일·장애물·트리거·독백 정의.
- `src/server/simulation.ts` — 30Hz 단일 권위 게임 물리, Stage 1~4 기믹, 파산/마중 연출 시퀀스, 이벤트 큐 생성기.
- `src/server/roomManager.ts`, `src/server/index.ts` — 다중 방 관리, 세션 복구, 컷 만화/이탈 타이머, `ws` 소켓 서버, LAN IP + 오프라인 QR API 및 정적 파일 서빙.
- `src/client/pixel/palette.ts`, `src/client/pixel/sprites.ts`, `src/client/pixel/cutscenePainter.ts` — 〈산나비〉·〈포켓몬스터 NDS〉·〈데이브 더 다이브〉 감성 픽셀 스프라이트 아틀라스 및 15개 도트 컷신 페인터.
- `src/client/audio.ts` — 레트로/칩튠 Web Audio API 합성 효과음 및 BGM(파티 급정지 스크래치 포함).
- `src/client/renderer.ts` — `320×320` 정수 배율 2D 픽셀 Canvas 렌더러, 금화 비산/화면 흔들림/암전/분열 떨림/독백 말풍선/시야 마스킹.
- `index.html`, `src/client/styles.css`, `src/client/controller.ts`, `src/client/ui.ts`, `src/client/main.ts` — 모바일 세로형 UI, 포인터 캡처 방향키 패드, 도트 타이핑 대사창, WebSocket 클라이언트 부트스트랩.
- `Dockerfile`, `README.md` — 서울/도쿄 클라우드 컨테이너 배포 및 오프라인 현장 노트북+공유기 실행 안내.
- `tests/*.test.ts` — Task 1~8 각 단위·통합 검증 테스트 스위트.

---

### Task 1: Project Setup, Shared Protocol Types & Co-op Control Engine

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`
- Create: `src/shared/types.ts`
- Create: `src/shared/controls.ts`
- Test: `tests/controls.test.ts`

**Interfaces:**
- Produces (`src/shared/types.ts`):
  - Constants: `ROOM_MIN_PLAYERS = 2`, `ROOM_MAX_PLAYERS = 4`, `TICK_HZ = 30`, `MAP_SIZE_PX = 320`, `TILE_SIZE_PX = 16`, `GRID_TILES = 20`, `KEY_INTRO_MS = 2500`, `ROTATION_INTERVAL_MS = 10_000`, `ROTATION_WARN_MS = 2000`, `OFFLINE_DELEGATE_MS = 10_000`, `CUTSCENE_FALLBACK_MS = 8000`, `INITIAL_GOLD = 1_000_000`, `STAGE2_START_HUNGER = 65`, `STAGE2_MAX_HUNGER = 65`, `SAND_COLLAPSE_MS = 700`, `FATHER_RESCUE_PROGRESS = 0.35`.
  - Types: `Direction = 'up' | 'down' | 'left' | 'right'`, `WorldNumber = 1 | 2 | 3 | 4`, `SubStageId = '1-1' | ... | '4-4'`, `CutsceneId = 'prologue' | 'intermission_1' | 'intermission_2' | 'intermission_3' | 'epilogue'`, `GamePhase = 'lobby' | 'cutscene' | 'key_intro' | 'playing' | 'bankrupting' | 'father_rescue' | 'completed'`, `ObstacleKind = 'cup' | 'dancer' | 'luxury' | 'feast' | 'fake_friend' | 'bill' | 'pig' | 'debtor' | 'rock' | 'shame_shadow'`, `KeyAssignmentMap = Record<Direction, string>`, `PlayerInputState = Partial<Record<Direction, boolean>>`, `SimEvent`, `RoomSnapshot`, `ClientMessage`, `ServerMessage`.
- Produces (`src/shared/controls.ts`):
  - `assignDirectionsForWorld(playerIds: string[], prev?: KeyAssignmentMap, rng?: () => number): { assignments: KeyAssignmentMap; fixedByPlayer: Record<string, Direction[]>; bonusDirection: Direction | null; nextBonusHolderId: string | null }`
  - `rotateBonusDirection(playerIds: string[], current: KeyAssignmentMap, bonusDirection: Direction, rng?: () => number): { assignments: KeyAssignmentMap; nextHolderId: string }`
  - `delegateDisconnectedDirections(base: KeyAssignmentMap, onlineIds: string[], disconnectedIds: string[]): KeyAssignmentMap`
  - `resolveMovementInput(assignments: KeyAssignmentMap, inputsByPlayer: Record<string, PlayerInputState>): { vx: number; vy: number; isJittering: boolean; conflictAxes: ('vertical' | 'horizontal')[] }`

- [ ] **Step 1: Initialize repository and scaffold `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`**

`git init`을 실행한 뒤, `tsx`(서버 실행), `ws`, `qrcode`, `typescript`, `vite`, `vitest`, `@types/ws`, `@types/qrcode`, `@types/node`를 의존성으로 선언한 설정 파일들을 생성하고 `npm install`로 패키지를 설치한다. `package.json` 스크립트에 `"dev"`, `"build"`, `"start"`, `"test"`를 포함한다.

- [ ] **Step 2: Write the failing test in `tests/controls.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import {
  assignDirectionsForWorld,
  rotateBonusDirection,
  delegateDisconnectedDirections,
  resolveMovementInput,
} from '../src/shared/controls';

describe('Co-op Controls Engine', () => {
  it('assigns 1 direction per player for 4 players and 2 per player for 2 players', () => {
    const four = assignDirectionsForWorld(['p1', 'p2', 'p3', 'p4'], undefined, () => 0.25);
    expect(new Set(Object.values(four.assignments)).size).toBe(4);
    expect(four.bonusDirection).toBeNull();

    const two = assignDirectionsForWorld(['p1', 'p2'], undefined, () => 0.5);
    expect(two.fixedByPlayer.p1).toHaveLength(2);
    expect(two.fixedByPlayer.p2).toHaveLength(2);
    expect(two.bonusDirection).toBeNull();
  });

  it('gives 3 players 1 fixed direction each plus 1 rotating bonus direction and clears stale hold on rotation', () => {
    const three = assignDirectionsForWorld(['p1', 'p2', 'p3'], undefined, () => 0.1);
    expect(three.bonusDirection).not.toBeNull();
    const bonusDir = three.bonusDirection!;
    const oldHolder = three.assignments[bonusDir];
    const rotated = rotateBonusDirection(['p1', 'p2', 'p3'], three.assignments, bonusDir, () => 0.7);
    expect(rotated.nextHolderId).not.toBe(oldHolder);

    // Review Focus #3: old holder still holding the stale bonus key must NOT move the character
    const res = resolveMovementInput(rotated.assignments, {
      [oldHolder]: { [bonusDir]: true },
    });
    expect(res).toEqual({ vx: 0, vy: 0, isJittering: false, conflictAxes: [] });
  });

  it('normalizes diagonal movement and triggers jitter on opposing directions', () => {
    const map = { up: 'p1', down: 'p2', left: 'p3', right: 'p4' } as const;
    const diag = resolveMovementInput(map, { p1: { up: true }, p4: { right: true } });
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(1, 5);
    expect(diag.isJittering).toBe(false);

    const clash = resolveMovementInput(map, { p1: { up: true }, p2: { down: true } });
    expect(clash.vx).toBe(0);
    expect(clash.vy).toBe(0);
    expect(clash.isJittering).toBe(true);
    expect(clash.conflictAxes).toContain('vertical');
  });

  it('temporarily delegates disconnected players keys to online teammates', () => {
    const base = { up: 'p1', down: 'p2', left: 'p3', right: 'p4' } as const;
    const delegated = delegateDisconnectedDirections(base, ['p1', 'p2', 'p3'], ['p4']);
    expect(['p1', 'p2', 'p3']).toContain(delegated.right);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/controls.test.ts`
Expected: FAIL with "Cannot find module '../src/shared/controls'"

- [ ] **Step 4: Implement `src/shared/types.ts` and `src/shared/controls.ts`**

`src/shared/types.ts`에 Global Constraints의 모든 상수·프로토콜 타입을 선언한다. `src/shared/controls.ts`에서는 월드 전환 시 이전 배정(`prev`)과 완전히 동일하지 않도록 재셔플(최대 시도)하고, `resolveMovementInput`은 오직 현재 `assignments[dir]` 소유자의 입력만 읽어 축별 상쇄·정규화·`isJittering`을 계산한다.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/controls.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 6: Commit**

```bash
git add .gitignore package.json tsconfig.json vite.config.ts src/shared/types.ts src/shared/controls.ts tests/controls.test.ts
git commit -m "feat: initialize project and implement co-op control engine"
```

---

### Task 2: Cutscene Scripts & 16 Sub-Stage Map Definitions

**Files:**
- Create: `src/shared/cutscenes.ts`
- Create: `src/shared/maps/types.ts`
- Create: `src/shared/maps/stages.ts`
- Test: `tests/cutscenes-and-maps.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts` (`CutsceneId`, `SubStageId`, `WorldNumber`, `ObstacleKind`, `MAP_SIZE_PX`, `TILE_SIZE_PX`, `FATHER_RESCUE_PROGRESS`)
- Produces (`src/shared/cutscenes.ts`):
  - `CutscenePanelSpec`: `{ id: string; speaker: string; text: string; mood: 'warm' | 'neon' | 'cold' | 'dark' | 'dawn' | 'feast'; sceneTag: string }`
  - `CutsceneDefinition`: `{ id: CutsceneId; title: string; panels: CutscenePanelSpec[]; nextAction: { type: 'stage'; stageId: SubStageId } | { type: 'completed' } }`
  - `CUTSCENES: Record<CutsceneId, CutsceneDefinition>`
  - `getNextTransitionAfterCutscene(cutsceneId: CutsceneId)`
- Produces (`src/shared/maps/types.ts`, `src/shared/maps/stages.ts`):
  - `StageMapDefinition`: `{ id: SubStageId; world: WorldNumber; name: string; spawn: { x: number; y: number }; exitRect: { x: number; y: number; w: number; h: number } | null; walls: Rect[]; obstacles: ObstacleBlueprint[]; carobPods: { id: string; x: number; y: number }[]; sandTiles: { col: number; row: number }[]; windPattern: { vx: number; vy: number; cycleMs: number; activeMs: number } | null; visionRadius: number | null; goldPenalty: number; redCarpetTriggerY: number | null; throneRect: Rect | null; fatherRescueTriggerProgress: number | null; monologues: { trigger: 'hungry' | 'carob' | 'chase'; lines: string[] } }`
  - `STAGE_ORDER: readonly SubStageId[]`, `STAGES: Record<SubStageId, StageMapDefinition>`, `getNextTransitionAfterStage(stageId: SubStageId): { type: 'stage'; stageId: SubStageId } | { type: 'cutscene'; cutsceneId: CutsceneId }`

- [ ] **Step 1: Write the failing test in `tests/cutscenes-and-maps.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { CUTSCENES, getNextTransitionAfterCutscene } from '../src/shared/cutscenes';
import { STAGES, STAGE_ORDER, getNextTransitionAfterStage } from '../src/shared/maps/stages';
import { FATHER_RESCUE_PROGRESS } from '../src/shared/types';

describe('Cutscenes & 16 Sub-Stages', () => {
  it('defines exact panel counts and core narrative beats across all 5 cutscenes', () => {
    expect(CUTSCENES.prologue.panels).toHaveLength(3);
    expect(CUTSCENES.intermission_1.panels).toHaveLength(2);
    expect(CUTSCENES.intermission_2.panels).toHaveLength(3);
    expect(CUTSCENES.intermission_3.panels).toHaveLength(2);
    expect(CUTSCENES.epilogue.panels).toHaveLength(5);

    const epiText = CUTSCENES.epilogue.panels.map((p) => p.text).join(' ');
    expect(epiText).toContain('송아지');
    expect(epiText).toContain('둘째도');
    expect(getNextTransitionAfterCutscene('intermission_2')).toEqual({ type: 'stage', stageId: '3-1' });
    expect(getNextTransitionAfterCutscene('epilogue')).toEqual({ type: 'completed' });
  });

  it('defines all 16 sub-stages with required world gimmicks and transitions', () => {
    expect(STAGE_ORDER).toHaveLength(16);
    for (const id of STAGE_ORDER) {
      expect(STAGES[id].spawn.x).toBeGreaterThanOrEqual(16);
      expect(STAGES[id].spawn.y).toBeLessThanOrEqual(304);
    }
    expect(STAGES['1-4'].throneRect).not.toBeNull();
    expect(STAGES['1-4'].redCarpetTriggerY).not.toBeNull();
    expect(STAGES['2-1'].carobPods.length).toBeGreaterThanOrEqual(4);
    expect(STAGES['2-2'].carobPods.length).toBeGreaterThanOrEqual(4);
    expect(STAGES['3-1'].sandTiles.length).toBeGreaterThan(0);
    expect(STAGES['3-4'].windPattern).not.toBeNull();
    expect(STAGES['4-4'].fatherRescueTriggerProgress).toBe(FATHER_RESCUE_PROGRESS);
    expect(getNextTransitionAfterStage('1-4')).toEqual({ type: 'cutscene', cutsceneId: 'intermission_1' });
    expect(getNextTransitionAfterStage('2-4')).toEqual({ type: 'cutscene', cutsceneId: 'intermission_2' });
    expect(getNextTransitionAfterStage('3-4')).toEqual({ type: 'cutscene', cutsceneId: 'intermission_3' });
    expect(getNextTransitionAfterStage('4-4')).toEqual({ type: 'cutscene', cutsceneId: 'epilogue' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cutscenes-and-maps.test.ts`
Expected: FAIL with "Cannot find module '../src/shared/cutscenes'"

- [ ] **Step 3: Implement `src/shared/cutscenes.ts`, `src/shared/maps/types.ts`, and `src/shared/maps/stages.ts`**

`cutscenes.ts`에 성경 본문(눅 15:11~32)과 목사님 피드백을 반영한 5종 15컷 대사를 한국어로 작성한다. `stages.ts`에는 `320×320` 논리 맵 위에 `1-1~1-4`(술잔·무희·사치품·진수성찬·가짜 친구·`1-4` 왕좌/레드카펫), `2-1~2-4`(쥐엄열매·돼지·빚쟁이 + `"배가 고파..."`, `"먹어도 먹어도 끝이 없어..."` 독백 풀), `3-1~3-4`(무너지는 모래 타일·모래바람·좁은 시야), `4-1~4-4`(수치심 그림자 말풍선·`4-4` 0.35 트리거)를 정의한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/cutscenes-and-maps.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/cutscenes.ts src/shared/maps/types.ts src/shared/maps/stages.ts tests/cutscenes-and-maps.test.ts
git commit -m "feat: add cutscene scripts and 16 sub-stage map definitions"
```

---

### Task 3: Server Simulation — Core Movement, Stage 1 (Gold & Bankruptcy) & Stage 2 (Hunger & Monologues)

**Files:**
- Create: `src/server/simulation.ts`
- Test: `tests/simulation-stage1-2.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts`, `src/shared/controls.ts`, `src/shared/cutscenes.ts`, `src/shared/maps/stages.ts`
- Produces (`src/server/simulation.ts`):
  - `SimulationState`: `{ phase: GamePhase; world: WorldNumber; stageId: SubStageId; cutsceneId: CutsceneId; cutIndex: number; playerX: number; playerY: number; facing: Direction; isJittering: boolean; conflictAxes: ('vertical' | 'horizontal')[]; gold: number; hunger: number; collectedPodIds: string[]; gateOpen: boolean; obstacles: RuntimeObstacle[]; sandTileTimers: Record<string, number>; collapsedTiles: string[]; fatherX: number | null; fatherY: number | null; sequenceTimerMs: number; keyIntroRemainingMs: number; resetCount: number; startedAtMs: number; elapsedMs: number; assignments: KeyAssignmentMap; fixedByPlayer: Record<string, Direction[]>; bonusDirection: Direction | null; rotationRemainingMs: number; rotationWarn: boolean }`
  - `createSimulation(playerIds: string[], nowMs?: number): SimulationState`
  - `enterStage(sim: SimulationState, stageId: SubStageId, playerIds: string[], nowMs: number): SimEvent[]`
  - `stepSimulation(sim: SimulationState, inputsByPlayer: Record<string, PlayerInputState>, dtMs: number): SimEvent[]`

- [ ] **Step 1: Write the failing test in `tests/simulation-stage1-2.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { createSimulation, enterStage, stepSimulation } from '../src/server/simulation';
import { STAGES } from '../src/shared/maps/stages';
import { INITIAL_GOLD, STAGE2_START_HUNGER, STAGE2_MAX_HUNGER } from '../src/shared/types';

describe('Server Simulation - Stage 1 & Stage 2', () => {
  it('deducts gold with gold_lost event on obstacle hit and triggers early bankruptcy at 0G in 1-2', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '1-2', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    sim.gold = 50_000;
    const obs = sim.obstacles[0];
    sim.playerX = obs.x;
    sim.playerY = obs.y;

    const events = stepSimulation(sim, {}, 33);
    expect(events.some((e) => e.type === 'gold_lost')).toBe(true);
    expect(sim.gold).toBe(0);
    expect(sim.phase).toBe('bankrupting');

    // Review Focus #4: additional hits during bankrupting do not trigger spawn_reset
    const duringEvents = stepSimulation(sim, {}, 4000);
    expect(duringEvents.some((e) => e.type === 'spawn_reset')).toBe(false);
    expect(sim.phase).toBe('cutscene');
    expect(sim.cutsceneId).toBe('intermission_1');
  });

  it('forces bankruptcy on 1-4 red carpet so players never reach golden throne', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '1-4', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    sim.gold = INITIAL_GOLD;
    sim.playerY = 110; // past redCarpetTriggerY

    const events = stepSimulation(sim, {}, 33);
    expect(sim.phase).toBe('bankrupting');
    expect(events.some((e) => e.type === 'bankrupt_blackout')).toBe(true);
    stepSimulation(sim, {}, 4000);
    expect(sim.gold).toBe(0);
    expect(sim.cutsceneId).toBe('intermission_1');
  });

  it('caps Stage 2 hunger at 65, emits monologues, resets at 0 hunger, and opens gate after all carob pods', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '2-1', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    expect(sim.hunger).toBe(STAGE2_START_HUNGER);
    expect(sim.gateOpen).toBe(false);

    const emittedMonologues: string[] = [];
    for (const pod of STAGES['2-1'].carobPods) {
      sim.playerX = pod.x;
      sim.playerY = pod.y;
      const ev = stepSimulation(sim, {}, 33);
      expect(ev.some((e) => e.type === 'carob_eaten')).toBe(true);
      for (const e of ev) {
        if (e.type === 'monologue') emittedMonologues.push(e.text);
      }
      expect(sim.hunger).toBeLessThanOrEqual(STAGE2_MAX_HUNGER);
    }
    expect(emittedMonologues.length).toBeGreaterThan(0);
    expect(sim.gateOpen).toBe(true);

    // Hunger reaching 0 triggers spawn reset and restores STAGE2_START_HUNGER
    sim.hunger = 0.1;
    const starveEvents = stepSimulation(sim, {}, 1000);
    expect(starveEvents.some((e) => e.type === 'spawn_reset')).toBe(true);
    expect(sim.hunger).toBe(STAGE2_START_HUNGER);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/simulation-stage1-2.test.ts`
Expected: FAIL with "Cannot find module '../src/server/simulation'"

- [ ] **Step 3: Implement core movement, Stage 1 gold/bankruptcy, and Stage 2 hunger/monologues in `src/server/simulation.ts`**

- `stepSimulation`은 `keyIntroRemainingMs > 0`이거나 `phase !== 'playing'`일 때 일반 이동·장애물 충돌·스폰 회귀를 막는다.
- Stage 1 장애물 충돌 시 `gold = Math.max(0, gold - stage.goldPenalty)`, `gold_lost` 이벤트(파티클 좌표·차감액 포함) 방출. `gold === 0` 또는 `1-4` 레드카펫 진입 시 `phase = 'bankrupting'`, `bankrupt_blackout` 이벤트 방출, `3.2초` 연출 후 남은 골드 `0` 확정 및 `intermission_1` 전환.
- Stage 2 시작/회귀 시 `hunger = 65`. 매 틱 감소하고 `hunger <= 0`이면 스폰 회귀. 쥐엄열매 접촉 시 `hunger = Math.min(65, hunger + 12)` 회복 + `"먹어도 먹어도 끝이 없어..."` 등 `monologue` 이벤트 생성, 전량 수집 시 `gateOpen = true`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/simulation-stage1-2.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/server/simulation.ts tests/simulation-stage1-2.test.ts
git commit -m "feat: implement server simulation for movement, Stage 1 bankruptcy, and Stage 2 hunger"
```

---

### Task 4: Server Simulation — Stage 3 (Wilderness) & Stage 4 (Father's Embrace & Completion)

**Files:**
- Modify: `src/server/simulation.ts`
- Test: `tests/simulation-stage3-4.test.ts`

**Interfaces:**
- Consumes: `src/server/simulation.ts`, `src/shared/maps/stages.ts`
- Produces: Stage 3 모래 발판 붕괴/복구·모래바람 드리프트 및 Stage 4 `father_rescue` 연출·완주 통계(`CompletionStats`: `{ elapsedMs: number; resetCount: number; teamNames: string[] }`) 로직 완성.

- [ ] **Step 1: Write the failing test in `tests/simulation-stage3-4.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { createSimulation, enterStage, stepSimulation } from '../src/server/simulation';
import { STAGES } from '../src/shared/maps/stages';
import { SAND_COLLAPSE_MS } from '../src/shared/types';

describe('Server Simulation - Stage 3 & Stage 4', () => {
  it('collapses stepped sand tiles after 700ms and resets player when stepping onto collapsed void', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '3-1', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    const tile = STAGES['3-1'].sandTiles[0];
    const key = `${tile.col},${tile.row}`;

    // Step onto sand tile, then step off and wait SAND_COLLAPSE_MS
    sim.playerX = tile.col * 16 + 8;
    sim.playerY = tile.row * 16 + 8;
    stepSimulation(sim, {}, 33);
    sim.playerX = tile.col * 16 + 24;
    stepSimulation(sim, {}, SAND_COLLAPSE_MS + 50);
    expect(sim.collapsedTiles).toContain(key);

    // Step back onto collapsed tile -> spawn_reset and tiles restored
    sim.playerX = tile.col * 16 + 8;
    const events = stepSimulation(sim, {}, 33);
    expect(events.some((e) => e.type === 'spawn_reset')).toBe(true);
    expect(sim.collapsedTiles).toHaveLength(0);
  });

  it('applies desert wind drift in Stage 3 even with zero player input', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '3-4', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    const startX = sim.playerX;
    const startY = sim.playerY;
    stepSimulation(sim, {}, 300);
    expect(sim.playerX !== startX || sim.playerY !== startY).toBe(true);
  });

  it('triggers Father rescue at 4-4 35% progress, clears shame shadows without reset, and transitions to epilogue', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '4-4', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    sim.playerY = 200; // past 35% vertical progress toward top home gate

    const events = stepSimulation(sim, {}, 33);
    expect(sim.phase).toBe('father_rescue');
    expect(events.some((e) => e.type === 'father_rescue_started')).toBe(true);

    // Review Focus #4: Father clears obstacles; player never suffers spawn_reset during rescue
    const rescueEvents = stepSimulation(sim, {}, 4000);
    expect(rescueEvents.some((e) => e.type === 'spawn_reset')).toBe(false);
    expect(sim.obstacles).toHaveLength(0);
    expect(sim.phase).toBe('cutscene');
    expect(sim.cutsceneId).toBe('epilogue');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/simulation-stage3-4.test.ts`
Expected: FAIL (sand collapse / wind drift / father rescue not implemented yet)

- [ ] **Step 3: Implement Stage 3 & Stage 4 simulation logic in `src/server/simulation.ts`**

- Stage 3: 플레이어가 밟은 `sandTiles` 좌표는 타이머를 기록하고 플레이어가 해당 타일을 벗어난 뒤 `SAND_COLLAPSE_MS(700ms)` 경과 시 `collapsedTiles`로 전환한다. 붕괴 타일 진입 시 `spawn_reset` 및 타일 복구. `windPattern` 활성 주기에는 입력과 무관하게 바람 벡터를 합산 이동시킨다.
- Stage 4: `4-1~4-3`은 수치심 그림자 충돌 시 스폰 회귀. `4-4`에서 진행도 `>= 0.35` 도달 시 `phase = 'father_rescue'`, `fatherX/fatherY`를 집 앞 문에서 스폰해 아들을 향해 돌진시키며 경로상의 `shame_shadow` 장애물을 모두 밀어 소멸시킨 뒤 포옹 완료와 함께 `epilogue` 컷 만화로 전환한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/simulation-stage3-4.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/server/simulation.ts tests/simulation-stage3-4.test.ts
git commit -m "feat: add Stage 3 wilderness mechanics and Stage 4 father rescue sequence"
```

---

### Task 5: Multiplayer Room Manager, WebSocket Server & Offline LAN/QR Endpoint

**Files:**
- Create: `src/server/roomManager.ts`
- Create: `src/server/index.ts`
- Test: `tests/room-server.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts`, `src/shared/controls.ts`, `src/shared/cutscenes.ts`, `src/server/simulation.ts`, `ws`, `qrcode`
- Produces (`src/server/roomManager.ts`):
  - `new RoomManager(rng?: () => number)`: `createRoom(nickname: string, nowMs?: number)`, `joinRoom(code: string, nickname: string, sessionToken?: string, nowMs?: number)`, `handleDisconnect(code: string, playerId: string, nowMs?: number)`, `handleInput(code: string, playerId: string, dir: Direction, pressed: boolean)`, `startGame(code: string, playerId: string, nowMs?: number)`, `advanceCutscene(code: string, playerId: string, expectedCutIndex: number, nowMs?: number)`, `tickAll(nowMs: number, dtMs: number)`
- Produces (`src/server/index.ts`):
  - `createGameServer(options?: { port?: number; host?: string; staticDir?: string })` -> `{ httpServer, wss, roomManager, start(), close() }` (`GET /api/server-info?room=...` returns `{ port: number; urls: string[]; primaryUrl: string; qrSvg: string }` using `qrcode` offline)

- [ ] **Step 1: Write the failing test in `tests/room-server.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { RoomManager } from '../src/server/roomManager';
import { createGameServer } from '../src/server/index';
import { CUTSCENE_FALLBACK_MS, OFFLINE_DELEGATE_MS } from '../src/shared/types';

describe('RoomManager & Game Server', () => {
  it('enforces 2..4 capacity, nickname sanitization, and guards against <2 start', () => {
    const rm = new RoomManager(() => 0.1);
    const { room, player: p1 } = rm.createRoom('  <script>민수</script>  ', 0);
    expect(p1.nickname.length).toBeLessThanOrEqual(12);
    expect(() => rm.startGame(room.code, p1.id, 10)).toThrow('NEED_MIN_PLAYERS');

    const p2 = rm.joinRoom(room.code, '영희', undefined, 20).player;
    rm.joinRoom(room.code, '철수', undefined, 30);
    rm.joinRoom(room.code, '지혜', undefined, 40);

    // Review Focus #5: 5th player without valid session token rejected with ROOM_FULL
    expect(() => rm.joinRoom(room.code, '다섯째', undefined, 50)).toThrow('ROOM_FULL');
    rm.startGame(room.code, p1.id, 60);
    expect(room.sim.phase).toBe('cutscene');
    expect(p2.id).toBeTruthy();
  });

  it('prevents cutscene double-tap skip and supports host fallback after 8s', () => {
    const rm = new RoomManager();
    const { room, player: host } = rm.createRoom('방장', 0);
    const { player: mate } = rm.joinRoom(room.code, '팀원', undefined, 10);
    rm.startGame(room.code, host.id, 100);

    // Review Focus #1: duplicate ADVANCE_CUTSCENE with stale expectedCutIndex only advances once
    rm.advanceCutscene(room.code, host.id, 0, 150);
    rm.advanceCutscene(room.code, host.id, 0, 200);
    expect(room.sim.cutIndex).toBe(1);

    // Non-host blocked before 8s, allowed after CUTSCENE_FALLBACK_MS
    expect(() => rm.advanceCutscene(room.code, mate.id, 1, 1000)).toThrow('HOST_ONLY');
    rm.advanceCutscene(room.code, mate.id, 1, 200 + CUTSCENE_FALLBACK_MS);
    expect(room.sim.cutIndex).toBe(2);
  });

  it('clears held keys immediately on disconnect, delegates after 10s, and restores on reconnect', () => {
    const rm = new RoomManager();
    const { room, player: p1 } = rm.createRoom('A', 0);
    const { player: p2 } = rm.joinRoom(room.code, 'B', undefined, 10);
    rm.startGame(room.code, p1.id, 20);
    // Skip prologue to stage 1-1 playing
    rm.advanceCutscene(room.code, p1.id, 0, 30);
    rm.advanceCutscene(room.code, p1.id, 1, 40);
    rm.advanceCutscene(room.code, p1.id, 2, 50);
    rm.tickAll(3000, 3000); // finish 2.5s key_intro

    const p2Dir = room.sim.fixedByPlayer[p2.id][0];
    rm.handleInput(room.code, p2.id, p2Dir, true);
    expect(room.inputs[p2.id]?.[p2Dir]).toBe(true);

    // Review Focus #2: disconnect clears held input immediately
    rm.handleDisconnect(room.code, p2.id, 3100);
    expect(room.inputs[p2.id]?.[p2Dir]).toBeFalsy();

    // After 10s, p2's direction is delegated to p1; reconnecting with sessionToken restores p2
    rm.tickAll(3100 + OFFLINE_DELEGATE_MS + 100, 100);
    expect(room.effectiveAssignments[p2Dir]).toBe(p1.id);
    rm.joinRoom(room.code, 'B', p2.sessionToken, 14_000);
    expect(room.effectiveAssignments[p2Dir]).toBe(p2.id);
  });

  it('serves offline QR SVG and LAN URLs at /api/server-info', async () => {
    const srv = createGameServer({ port: 0 });
    await srv.start();
    const port = (srv.httpServer.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/server-info`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.qrSvg).toContain('<svg');
    await srv.close();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/room-server.test.ts`
Expected: FAIL with "Cannot find module '../src/server/roomManager'"

- [ ] **Step 3: Implement `src/server/roomManager.ts` and `src/server/index.ts`**

`RoomManager`는 4자리 방 코드 생성, 닉네임 정규화(`trim().slice(0, 12)`), `sessionToken` 재접속, `expectedCutIndex` 일치 검증 및 8초 폴백, 연결 종료 시 즉시 입력 초기화, `10_000ms` 오프라인 키 위임, 비활성 방 TTL 정리를 구현한다. `index.ts`는 `ws` 서버(30Hz `setInterval` 틱 브로드캐스트 + 입력/컷신 핸들러), `qrcode.toString(..., { type: 'svg' })` 기반 `/api/server-info`, `dist/` 정적 서빙을 구성한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/room-server.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/server/roomManager.ts src/server/index.ts tests/room-server.test.ts
git commit -m "feat: add multiplayer room manager, WebSocket server, and offline QR endpoint"
```

---

### Task 6: Pixel Art Sprite Atlas, Cutscene Panel Painter & Retro Chiptune Audio

**Files:**
- Create: `src/client/pixel/palette.ts`
- Create: `src/client/pixel/sprites.ts`
- Create: `src/client/pixel/cutscenePainter.ts`
- Create: `src/client/audio.ts`
- Test: `tests/pixel-and-audio.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts` (`ObstacleKind`, `CutsceneId`, `GamePhase`, `WorldNumber`), `src/shared/cutscenes.ts` (`CUTSCENES`)
- Produces (`src/client/pixel/sprites.ts`):
  - `SpriteMatrix = readonly string[]` (each char maps to hex in `PALETTE`)
  - `SPRITES`: `playerWalk`, `playerJitter`, `playerFall`, `fatherRun`, `carobPod`, `obstacles: Record<ObstacleKind, { default: SpriteMatrix; alt?: SpriteMatrix }>`, `fx: { coin: SpriteMatrix; sweat: SpriteMatrix; clash: SpriteMatrix; heart: SpriteMatrix; crack: SpriteMatrix }`
  - `drawPixelSprite(ctx: CanvasRenderingContext2D, matrix: SpriteMatrix, x: number, y: number, scale?: number)`
- Produces (`src/client/pixel/cutscenePainter.ts`):
  - `renderCutsceneIllustration(ctx: CanvasRenderingContext2D, cutsceneId: CutsceneId, cutIndex: number, tick: number): void`
- Produces (`src/client/audio.ts`):
  - `SoundEngine`: `unlock()`, `setMuted(muted: boolean)`, `isMuted()`, `playBgmForPhase(phase: GamePhase, world: WorldNumber)`, `stopWithRecordScratch()`, `playSfx(name: 'gold_lost' | 'reset' | 'carob' | 'gate' | 'collapse' | 'embrace' | 'cut_type')`

- [ ] **Step 1: Write the failing test in `tests/pixel-and-audio.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { PALETTE } from '../src/client/pixel/palette';
import { SPRITES } from '../src/client/pixel/sprites';
import { CUTSCENE_SCENE_TAGS } from '../src/client/pixel/cutscenePainter';
import { CUTSCENES } from '../src/shared/cutscenes';
import { SoundEngine } from '../src/client/audio';
import type { ObstacleKind } from '../src/shared/types';

describe('Pixel Art Atlas & Retro Audio', () => {
  it('defines valid uniform pixel matrices for every obstacle kind and character state', () => {
    const kinds: ObstacleKind[] = [
      'cup', 'dancer', 'luxury', 'feast', 'fake_friend',
      'bill', 'pig', 'debtor', 'rock', 'shame_shadow',
    ];
    for (const kind of kinds) {
      const mat = SPRITES.obstacles[kind].default;
      expect(mat.length).toBeGreaterThanOrEqual(8);
      for (const row of mat) {
        expect(row.length).toBe(mat[0].length);
        for (const ch of row) {
          expect(ch === '.' || ch in PALETTE).toBe(true);
        }
      }
    }
    expect(SPRITES.obstacles.fake_friend.alt).toBeDefined();
    expect(SPRITES.obstacles.dancer.alt).toBeDefined();
    expect(SPRITES.playerJitter.length).toBeGreaterThanOrEqual(8);
  });

  it('covers all 15 cutscene panels across all 5 cutscenes', () => {
    for (const [id, def] of Object.entries(CUTSCENES)) {
      for (const panel of def.panels) {
        expect(CUTSCENE_SCENE_TAGS.has(`${id}:${panel.sceneTag}`)).toBe(true);
      }
    }
  });

  it('toggles mute safely and handles headless environment without AudioContext', () => {
    const audio = new SoundEngine();
    expect(audio.isMuted()).toBe(false);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    expect(() => {
      audio.playBgmForPhase('playing', 1);
      audio.stopWithRecordScratch();
      audio.playSfx('gold_lost');
    }).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pixel-and-audio.test.ts`
Expected: FAIL with "Cannot find module '../src/client/pixel/palette'"

- [ ] **Step 3: Implement pixel palette, sprites, cutscene painter, and Web Audio retro engine**

`palette.ts`와 `sprites.ts`에 〈산나비〉(선명한 네온 대비/조명)·〈포켓몬스터 NDS〉(정감 있는 16×16 도트 비율)·〈데이브 더 다이브〉(풍부한 표정/파티클 연출) 스타일의 컬러 팔레트와 캐릭터·장애물 도트 매트릭스(`fake_friend`/`dancer`는 환호 프레임과 파산 시 싸늘하게 돌변하는 `alt` 프레임 포함)를 작성한다. `cutscenePainter.ts`는 15컷 각각의 도트 배경·인물·조명 구성을 `320×220` 논리 픽셀 프레임으로 그린다. `audio.ts`는 `AudioContext` 유무를 확인해 오실레이터·노이즈 버퍼 기반 레트로 사운드와 파산 레코드 스크래치 급정지를 구현한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/pixel-and-audio.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/client/pixel/palette.ts src/client/pixel/sprites.ts src/client/pixel/cutscenePainter.ts src/client/audio.ts tests/pixel-and-audio.test.ts
git commit -m "feat: add pixel sprite atlas, cutscene painter, and retro chiptune audio"
```

---

### Task 7: In-Game 2D Pixel Canvas Renderer, Mood Reversal & Juice Effects

**Files:**
- Create: `src/client/renderer.ts`
- Test: `tests/renderer.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts` (`RoomSnapshot`, `SimEvent`), `src/shared/maps/stages.ts` (`STAGES`), `src/client/pixel/sprites.ts`
- Produces (`src/client/renderer.ts`):
  - `GameRenderer`: `pushEvents(events: SimEvent[])`, `renderFrame(ctx: CanvasRenderingContext2D, snapshot: RoomSnapshot, nowMs: number): void`, `getVisualState()` (for deterministic unit assertions on particles, screen shake, floating `-G` texts, blackout overlay, and overhead monologues)

- [ ] **Step 1: Write the failing test in `tests/renderer.test.ts`**

```ts
import { describe, it, expect, vi } from 'vitest';
import { GameRenderer } from '../src/client/renderer';
import type { RoomSnapshot } from '../src/shared/types';

function makeMockCtx() {
  return {
    imageSmoothingEnabled: true,
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    clip: vi.fn(),
    rect: vi.fn(),
    clearRect: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('2D Pixel Canvas Renderer', () => {
  it('enforces pixel-crisp smoothing=false and spawns gold particles, floating text, and shake on gold_lost', () => {
    const renderer = new GameRenderer();
    const ctx = makeMockCtx();
    renderer.pushEvents([{ type: 'gold_lost', amount: 120_000, x: 160, y: 160 }]);
    const snap = {
      phase: 'playing', world: 1, stageId: '1-2', playerX: 160, playerY: 160,
      isJittering: false, conflictAxes: [], gold: 880_000, hunger: 65,
      obstacles: [], collectedPodIds: [], collapsedTiles: [], sandTileTimers: {},
      gateOpen: false, visionRadius: null, fatherX: null, fatherY: null,
    } as unknown as RoomSnapshot;

    renderer.renderFrame(ctx, snap, 100);
    expect(ctx.imageSmoothingEnabled).toBe(false);
    const vs = renderer.getVisualState();
    expect(vs.coinParticles.length).toBeGreaterThan(0);
    expect(vs.floatingTexts[0].text).toContain('-120,000 G');
    expect(vs.shakeRemainingMs).toBeGreaterThan(0);
  });

  it('activates jitter visuals, Stage 1 blackout mood reversal, and Stage 2 overhead monologue', () => {
    const renderer = new GameRenderer();
    const ctx = makeMockCtx();
    renderer.pushEvents([{ type: 'bankrupt_blackout' }, { type: 'monologue', text: '배가 고파...' }]);

    const snap = {
      phase: 'bankrupting', world: 1, stageId: '1-4', playerX: 160, playerY: 160,
      isJittering: true, conflictAxes: ['horizontal'], gold: 0, hunger: 65,
      obstacles: [], collectedPodIds: [], collapsedTiles: [], sandTileTimers: {},
      gateOpen: false, visionRadius: null, fatherX: null, fatherY: null,
    } as unknown as RoomSnapshot;

    renderer.renderFrame(ctx, snap, 200);
    const vs = renderer.getVisualState();
    expect(vs.blackoutActive).toBe(true);
    expect(vs.activeMonologue).toBe('배가 고파...');
    expect(ctx.fillText).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/renderer.test.ts`
Expected: FAIL with "Cannot find module '../src/client/renderer'"

- [ ] **Step 3: Implement `src/client/renderer.ts`**

`GameRenderer`는 매 프레임 `ctx.imageSmoothingEnabled = false`를 강제하고 월드별 픽셀 타일(네온 레드카펫, 진흙 우리, 광야 모래/붕괴 구덩이, 따뜻한 귀향길 등불)과 장애물·캐릭터·아버지 스프라이트를 그린다. `gold_lost` 시 금화 파티클·`-G` 텍스트·화면 흔들림, `bankrupting` 시 잿빛 암전·핀조명·바닥 균열·가짜 친구 `alt` 표정 전환, `isJittering` 시 진동·`?!`·땀·양방향 화살표, `monologue` 시 머리 위 픽셀 말풍선, Stage 3 시 `visionRadius` 어두운 비네팅 마스크를 렌더링한다.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/renderer.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/client/renderer.ts tests/renderer.test.ts
git commit -m "feat: implement pixel canvas renderer with mood reversal and visual effects"
```

---

### Task 8: Mobile Portrait UI, Pointer Controller, Cutscene Overlay & Deployment Packaging

**Files:**
- Create: `index.html`, `src/client/styles.css`, `src/client/controller.ts`, `src/client/ui.ts`, `src/client/main.ts`, `Dockerfile`, `README.md`
- Test: `tests/client-controller.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts`, `src/shared/cutscenes.ts`, `src/client/pixel/cutscenePainter.ts`, `src/client/renderer.ts`, `src/client/audio.ts`
- Produces:
  - `PointerController`: `attach(buttonsByDirection, sendInput)` / `detach()` (clears all active holds on `pointerup`, `pointercancel`, `blur`, and `visibilitychange`)
  - `GameUI`: `renderLobby`, `renderCutscene` (typing retro pixel dialogue + host/8s fallback `[다음 컷]`), `renderHud` (rolling gold counter / 65%-capped hunger bar / 3-player `2000ms` blink warning / `2500ms` key intro overlay), `renderCompletion` (uses `textContent` only for player nicknames)
  - Production server entry & `Dockerfile` (`npm run build && npm start`)

- [ ] **Step 1: Write the failing test in `tests/client-controller.test.ts`**

```ts
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { PointerController, formatGoldDisplay, sanitizeNicknameForDom } from '../src/client/controller';

describe('Mobile Pointer Controller & UI Helpers', () => {
  it('releases stuck pressed directions immediately on pointercancel, blur, or hidden visibility', () => {
    const sent: Array<{ dir: string; pressed: boolean }> = [];
    const ctrl = new PointerController((dir, pressed) => sent.push({ dir, pressed }));

    ctrl.press('up', 1);
    expect(sent).toEqual([{ dir: 'up', pressed: true }]);

    ctrl.handleGlobalRelease(); // triggered by window blur / visibilitychange
    expect(sent).toEqual([
      { dir: 'up', pressed: true },
      { dir: 'up', pressed: false },
    ]);

    ctrl.press('right', 2);
    ctrl.cancelPointer(2);
    expect(sent.at(-1)).toEqual({ dir: 'right', pressed: false });
  });

  it('formats rolling gold numbers and preserves safe plain-text nicknames', () => {
    expect(formatGoldDisplay(880_000)).toBe('880,000 G');
    // Review Focus #5: no HTML interpretation; length clamped to 12
    expect(sanitizeNicknameForDom('  <b>탕자1234567890</b>  ')).toBe('<b>탕자12345678');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/client-controller.test.ts`
Expected: FAIL with "Cannot find module '../src/client/controller'"

- [ ] **Step 3: Implement mobile portrait client, CSS, pointer controller, Dockerfile, and README**

- `styles.css`: 세로형 모바일(`100dvh`, `touch-action: none`, `user-select: none`, `image-rendering: pixelated`) 및 레트로 도트 프레임/게이지 스타일 정의.
- `controller.ts`: `PointerEvent` 추적 및 `pointerup`/`pointercancel`/`blur`/`visibilitychange` 시 즉시 잔여 입력 해제 로직.
- `ui.ts` & `main.ts`: 로비(방 생성 + `/api/server-info` QR 코드 표시 + 4자리 코드 입장), 컷 만화(Canvas `renderCutsceneIllustration` + 레트로 타이핑 대사창 + `[다음 컷]`), 인게임 HUD(롤링 골드/빨간 점멸, 배고픔 바 65% 상한 눈금, 3인 순환 깜빡임, 2.5초 키 안내 오버레이, 내 담당 방향키 + 팀원 상태), 완주 결과 화면(모든 닉네임은 `textContent`로만 삽입).
- `Dockerfile` & `README.md`: 서울/도쿄 리전 클라우드 배포 방법 및 수련원 현장 노트북+공유기 오프라인 실행 가이드 작성.

- [ ] **Step 4: Run full test suite, build, and server smoke check**

Run: `npx vitest run && npm run build`
Expected: All test suites PASS and `dist/` builds cleanly with exit code 0.

Run: `npx tsx -e "import { createGameServer } from './src/server/index.ts'; const s = createGameServer({ port: 0 }); await s.start(); const p = (s.httpServer.address() as any).port; const r1 = await fetch('http://127.0.0.1:' + p + '/'); const r2 = await fetch('http://127.0.0.1:' + p + '/api/server-info'); console.log(r1.status, r2.status); await s.close();"`
Expected: `200 200` printed and process exits cleanly with code 0.

- [ ] **Step 5: Commit**

```bash
git add index.html src/client/ Dockerfile README.md tests/client-controller.test.ts
git commit -m "feat: add mobile portrait UI, pointer controller, and offline deployment packaging"
```
