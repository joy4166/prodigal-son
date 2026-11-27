// tests/stage-mechanics.test.mjs
// Phase 4 Authoritative Gameplay & Narrative State-Machine Unit Suite:
// - Asset & Map schema integrity (sprites-manifest.json + stage1..4.json)
// - Prologue -> Stage 1 (exponential debt & unreachable Golden Throne bankruptcy climax)
// - Stage 2 (ROLE_INTRO grace, 5.5/s hunger drain, speed curve, +28 carob respawn, checkpoint reset)
// - Stage 3 (deterministic 5s omni-directional sandstorm, 1.2s warning, shelter, mirage, wind-locked repentance)
// - Stage 4 (accuser knockback, unavoidable encirclement stun, barefoot Father rescue shockwave, restoration)
// - Epilogue -> Complete summary telemetry

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ENTITY_HITBOXES,
  FX_EVENTS,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  STAGE_CONFIG,
  TILE_SIZE,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  getWorldAABB,
} from '../shared/constants.mjs';

import { GameSim, loadStageMapData } from '../server/game-sim.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function stepSeconds(sim, seconds, dt = 1 / 30) {
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i += 1) {
    sim.step(dt);
  }
}

test('Phase 2 & 3 sprites-manifest.json and stage1..4.json match shared hitboxes and map schema', () => {
  const manifestPath = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'sprites-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const expectedSprites = [
    'prodigal_rich',
    'prodigal_ragged',
    'prodigal_restored',
    'father',
    'elder_brother',
    'temptress',
    'false_friend',
    'pig',
    'creditor',
    'accuser_shadow',
    'carob_pod',
    'luxury_chest',
    'banquet_table',
    'throne',
    'mirage_house',
  ];

  for (const key of expectedSprites) {
    assert.ok(manifest.sprites[key], `Missing sprite '${key}' in sprites-manifest.json`);
  }
  assert.deepEqual(manifest.sprites.prodigal_rich.hitbox, PLAYER_HITBOX);
  for (const [entType, box] of Object.entries(ENTITY_HITBOXES)) {
    assert.deepEqual(
      manifest.sprites[entType].hitbox,
      box,
      `Hitbox mismatch between shared/constants.mjs and sprites-manifest.json for ${entType}`
    );
  }

  for (const stageId of ['STAGE_1', 'STAGE_2', 'STAGE_3', 'STAGE_4']) {
    const map = loadStageMapData(stageId);
    assert.equal(map.width, MAP_TILE_WIDTH);
    assert.equal(map.height, MAP_TILE_HEIGHT);
    assert.equal(map.tileSize, TILE_SIZE);
    const totalTiles = MAP_TILE_WIDTH * MAP_TILE_HEIGHT;
    assert.equal(map.layers.ground.length, totalTiles);
    assert.equal(map.layers.props.length, totalTiles);
    assert.equal(map.layers.collision.length, totalTiles);
    assert.ok(Array.isArray(map.placements) && map.placements.length > 0);

    // Verify spawn and midCheckpoint are not blocked by collision tiles
    const sim = new GameSim({ initialStage: stageId });
    assert.equal(sim.canOccupy(map.spawn.x, map.spawn.y), true, `${stageId} spawn blocked`);
    assert.equal(
      sim.canOccupy(map.midCheckpoint.x, map.midCheckpoint.y),
      true,
      `${stageId} midCheckpoint blocked`
    );
  }
});

test('Prologue 4 cuts + synchronized [유산 수락하기] deposits ₩100,000,000 and enters STAGE_1', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'PROLOGUE',
    onEvent: (e) => events.push(e),
  });

  const expectedPrompts = [
    PROMPT_IDS.PROLOGUE_CUT_0,
    PROMPT_IDS.PROLOGUE_CUT_1,
    PROMPT_IDS.PROLOGUE_CUT_2,
    PROMPT_IDS.PROLOGUE_CUT_3,
    PROMPT_IDS.PROLOGUE_ACCEPT,
  ];

  for (const pid of expectedPrompts) {
    assert.equal(sim.activePromptId, pid);
    // Slot 0 alone is not enough for 2P
    assert.equal(sim.handleSyncConfirm(0, pid), false);
    assert.equal(sim.stage, 'PROLOGUE');
    // Slot 1 completes unanimous barrier
    assert.equal(sim.handleSyncConfirm(1, pid), true);
  }

  assert.equal(sim.stage, 'STAGE_1');
  assert.equal(sim.phase, 'ROLE_INTRO');
  assert.equal(sim.stats.wealth, STAGE_CONFIG.INITIAL_WEALTH);
  assert.ok(
    events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.WEALTH_DEPOSIT),
    'Must emit WEALTH_DEPOSIT FX on inheritance acceptance'
  );
});

test('Stage 1 exponential debt into red negative balance & unreachable Golden Throne forced bankruptcy', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_1',
    onEvent: (e) => events.push(e),
  });

  // Pass 2.0s ROLE_INTRO grace
  stepSeconds(sim, 2.05);
  assert.equal(sim.phase, 'PLAYING');
  assert.equal(sim.prodigal.spriteKey, 'prodigal_rich');

  // Collide with luxury_chest -> opens once, deducts 4,500,000, does not re-trigger when opened
  const chest = sim.entities.find((e) => e.type === 'luxury_chest');
  assert.ok(chest);
  sim.prodigal.x = chest.x;
  sim.prodigal.y = chest.y;
  sim.step(1 / 30);
  assert.equal(chest.state, 'opened');
  assert.equal(sim.stats.temptationHits, 1);
  assert.equal(sim.stats.wealth, 100_000_000 - 4_500_000);

  // Expire i-frames and verify opened chest does NOT hit again
  stepSeconds(sim, 0.75);
  assert.equal(sim.stats.temptationHits, 1);

  // Trigger 6 more hits on a false_friend -> wealth plunges straight into negative debt without checkpoint death!
  const friend = sim.entities.find((e) => e.type === 'false_friend');
  friend.behavior = 'static';
  for (let i = 0; i < 6; i += 1) {
    sim.prodigal.invuln = 0;
    sim.prodigal.x = friend.x;
    sim.prodigal.y = friend.y;
    const prevWealth = sim.stats.wealth;
    const expectedDrain = calculateStage1DebtDrain(sim.stats.temptationHits);
    sim.step(1 / 30);
    assert.equal(sim.stats.wealth, prevWealth - expectedDrain);
  }
  assert.ok(sim.stats.wealth < 0, 'Wealth must go into negative debt without resetting position');
  assert.equal(sim.stage, 'STAGE_1');

  // Now approach northern Golden Throne trap (y <= 176): Throne at y=96 must be physically unreachable!
  sim.prodigal.x = 160;
  sim.prodigal.y = STAGE_CONFIG.STAGE_1.THRONE_TRAP_Y;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  sim.step(1 / 30);
  assert.equal(sim.phase, 'BANKRUPTCY_CLIMAX');

  // Step through forced collection cascade + outro -> transitions to STAGE_2
  stepSeconds(sim, 6.0);
  assert.equal(sim.stage, 'STAGE_2');
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.BANKRUPT));
  assert.ok(
    events.some((e) => e.type === 'narrative_event' && e.payload.eventKey === 's1_bankrupt_1')
  );
  assert.ok(
    events.some((e) => e.type === 'narrative_event' && e.payload.eventKey === 's1_bankrupt_2')
  );
});

test('Stage 2 ROLE_INTRO grace, 5.5/s hunger drain, speed curve, +28 carob respawn, and checkpoint reset', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_2',
    onEvent: (e) => events.push(e),
  });

  // During 2.0s ROLE_INTRO, hunger must remain at 100
  stepSeconds(sim, 1.8);
  assert.equal(sim.phase, 'ROLE_INTRO');
  assert.equal(sim.stats.hunger, 100);

  stepSeconds(sim, 0.3);
  assert.equal(sim.phase, 'PLAYING');

  // Freeze enemy patrols off-path to test pure hunger drain & speed curve
  for (const e of sim.entities) {
    if (e.type === 'pig' || e.type === 'creditor') e.hidden = true;
  }

  const startHunger = sim.stats.hunger;
  stepSeconds(sim, 4.0);
  const expectedHunger = startHunger - STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC * 4.0;
  assert.ok(Math.abs(sim.stats.hunger - expectedHunger) < 0.25);

  const expectedMul = Math.round(calculateStage2SpeedMultiplier(sim.stats.hunger) * 100) / 100;
  assert.equal(sim.stats.speedMul, expectedMul);

  // Eat a carob pod (+28 hunger, respawns after 8.0s)
  const carob = sim.entities.find((e) => e.type === 'carob_pod');
  const beforeEat = sim.stats.hunger;
  sim.prodigal.x = carob.x;
  sim.prodigal.y = carob.y;
  sim.step(1 / 30);
  assert.equal(carob.hidden, true);
  assert.ok(Math.abs(sim.stats.hunger - Math.min(100, beforeEat + 28)) < 0.5);

  // Step off the carob spot so we don't immediately re-consume it on respawn tick
  sim.prodigal.x = 160;
  sim.prodigal.y = 880;
  stepSeconds(sim, 8.2);
  assert.equal(carob.hidden, false, 'Carob pod must respawn after 8s to prevent famine soft-lock');

  // Reach midCheckpoint (y <= 480), then hit a pig -> resets to midCheckpoint with hunger = 100!
  sim.prodigal.x = sim.midCheckpoint.x;
  sim.prodigal.y = sim.midCheckpoint.y - 4;
  sim.step(1 / 30);
  assert.equal(sim.midCheckpointReached, true);

  const pig = sim.entities.find((e) => e.type === 'pig');
  pig.hidden = false;
  pig.behavior = 'static';
  pig.x = sim.prodigal.x;
  pig.y = sim.prodigal.y - 20;
  sim.stats.hunger = 35;
  sim.prodigal.invuln = 0;
  sim.prodigal.x = pig.x;
  sim.prodigal.y = pig.y;
  sim.step(1 / 30);

  assert.equal(sim.prodigal.x, sim.midCheckpoint.x);
  assert.equal(sim.prodigal.y, sim.midCheckpoint.y);
  assert.equal(sim.stats.hunger, 100);
  assert.ok(
    events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.CHECKPOINT_RESET)
  );

  // Reach goalY -> advances to STAGE_3
  sim.prodigal.x = 160;
  sim.prodigal.y = sim.goalY;
  sim.step(1 / 30);
  assert.equal(sim.stage, 'STAGE_3');
});

test('Stage 3 deterministic 5s sandstorm, 1.2s warning, mirage dissolve, and wind-locked repentance prompt', () => {
  const eventsA = [];
  const simA = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_3',
    windSeed: 12345,
    onEvent: (e) => eventsA.push(e),
  });
  const simB = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_3',
    windSeed: 12345,
  });

  // Pass ROLE_INTRO
  stepSeconds(simA, 2.05);
  stepSeconds(simB, 2.05);
  assert.equal(simA.stats.windDir, simB.stats.windDir);
  const initialWind = simA.stats.windDir;

  // Keep player centered on safe stone road to test 3.8s -> 5.0s pre-shift warning
  simA.prodigal.x = 160;
  simA.prodigal.y = 820;
  stepSeconds(simA, 4.0); // windCycleElapsed ~ 4.0s (inside last 1.2s warning window!)
  stepSeconds(simB, 4.0);
  assert.ok(simA.stats.windWarnDir, 'windWarnDir must be populated 1.2s before wind shift');
  assert.notEqual(simA.stats.windWarnDir, initialWind);
  assert.equal(simA.stats.windWarnDir, simB.stats.windWarnDir);
  assert.ok(
    eventsA.some((e) => e.type === 'narrative_event' && e.payload.eventKey === 's3_wind_warn')
  );

  const warnedNextWind = simA.stats.windWarnDir;
  stepSeconds(simA, 1.2); // crosses 5.0s period
  assert.equal(simA.stats.windDir, warnedNextWind, 'Wind must shift to exact warned direction');

  // Mirage house dissolves within 36px radius and slows movement to 0.70x
  const mirage = simA.entities.find((e) => e.type === 'mirage_house');
  assert.equal(mirage.state, 'intact');
  simA.prodigal.x = mirage.x;
  simA.prodigal.y = mirage.y + 20;
  simA.step(1 / 30);
  assert.equal(mirage.state, 'dissolving');
  assert.equal(simA.stats.speedMul, STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR);

  // Enter northern Repentance Zone (y <= 112): wind push must lock to 0 so team is not blown out!
  simA.prodigal.x = 160;
  simA.prodigal.y = STAGE_CONFIG.STAGE_3.REPENTANCE_ZONE_Y;
  simA.step(1 / 30);
  assert.equal(simA.phase, 'REPENTANCE_PROMPT');
  assert.equal(simA.activePromptId, PROMPT_IDS.STAGE3_REPENT);

  const lockedX = simA.prodigal.x;
  const lockedY = simA.prodigal.y;
  stepSeconds(simA, 3.0);
  assert.equal(simA.prodigal.x, lockedX);
  assert.equal(simA.prodigal.y, lockedY, 'Wind lock must prevent southward drift during prompt');

  simA.handleSyncConfirm(0, PROMPT_IDS.STAGE3_REPENT);
  assert.equal(simA.stage, 'STAGE_3');
  simA.handleSyncConfirm(1, PROMPT_IDS.STAGE3_REPENT);
  assert.equal(simA.stage, 'STAGE_4');
});

test('Stage 4 shadow knockback, unavoidable encirclement stun, barefoot Father shockwave, restoration -> Epilogue -> Complete', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_4',
    onEvent: (e) => events.push(e),
  });

  stepSeconds(sim, 2.05);
  assert.equal(sim.phase, 'PLAYING');

  // Hit an early accuser shadow -> +28px southward knockback
  const shadow = sim.entities.find((e) => e.type === 'accuser_shadow');
  shadow.behavior = 'static';
  sim.prodigal.x = shadow.x;
  sim.prodigal.y = shadow.y;
  const beforeY = sim.prodigal.y;
  sim.step(1 / 30);
  assert.ok(sim.prodigal.y > beforeY, 'Accuser shadow must knock prodigal southward');
  assert.equal(sim.shadowHits, 1);

  // Reach northern encirclement trigger (y <= 224)
  sim.prodigal.x = 160;
  sim.prodigal.y = STAGE_CONFIG.STAGE_4.ENCIRCLEMENT_TRIGGER_Y;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  sim.step(1 / 30);
  assert.equal(sim.phase, 'ENCIRCLEMENT_STUN');
  assert.equal(sim.prodigal.stunned, true);

  // Player inputs must be completely blocked during 2.2s stun
  const stunY = sim.prodigal.y;
  stepSeconds(sim, 2.0);
  assert.equal(sim.prodigal.y, stunY);

  // Cross 2.2s -> FATHER_RESCUE begins, barefoot Father runs from gate, embraces (~2s hold), & shatters shadows
  stepSeconds(sim, 0.35);
  assert.equal(sim.phase, 'FATHER_RESCUE');

  stepSeconds(sim, 3.4);
  assert.equal(sim.phase, 'RESTORATION_CUTSCENE');
  const activeShadows = sim.entities.filter((e) => e.type === 'accuser_shadow' && !e.hidden);
  assert.equal(activeShadows.length, 0, 'Grace shockwave must shatter all accuser shadows');
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.FATHER_RESCUE));

  // Step through restoration robe transformation & gate walk -> EPILOGUE
  stepSeconds(sim, 2.2);
  assert.equal(sim.prodigal.spriteKey, 'prodigal_restored');
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.RESTORE_ROBE));

  stepSeconds(sim, 4.5);
  assert.equal(sim.stage, 'EPILOGUE');

  // Complete all 5 Epilogue prompts -> COMPLETE with telemetry summary
  for (const pid of [
    PROMPT_IDS.EPILOGUE_CUT_0,
    PROMPT_IDS.EPILOGUE_CUT_1,
    PROMPT_IDS.EPILOGUE_CUT_2,
    PROMPT_IDS.EPILOGUE_CUT_3,
    PROMPT_IDS.EPILOGUE_COMPLETE,
  ]) {
    assert.equal(sim.handleSyncConfirm(0, pid), true);
  }
  assert.equal(sim.stage, 'COMPLETE');
  const completeEvt = events.find((e) => e.type === 'game_complete');
  assert.ok(completeEvt);
  assert.equal(completeEvt.payload.summary.shadowHits, 1);
});
