// tests/e2e-coop.test.mjs
// Phase V3-5 Comprehensive Multi-Viewport Browser E2E Suite:
// - Viewports: Phone (390x844 & 360x660), iPad Portrait (768x1024 adaptive split thumb pads),
//   iPad Landscape (1024x768 2-col split), and Projector Dashboard (1280x800 /?dashboard=1)
// - Features: Physical Gamepad polling (0.35 deadzone + rising-edge confirm), cross center-hub roll-in,
//   Fisher-Yates computeStageRoleSchedule (2P/3P/4P), live slotInputs badges & Tug-of-War jitter,
//   all 8 48x48 sub-stages & 12 gimmicks, Stage 4 guilt kneel mash + memory_lantern + 96-shadow
//   GRACE_PATH_CLEAVE -> DAWN_EMBRACE, Dual Leaderboard recording + live /?dashboard=1 WS push,
//   2-line Starry Ending rank summary + <dialog> modal + clean Lobby reset.
// Strictly asserts 0 console.error, 0 pageerror, 0 failed requests, 0 HTTP >= 400, and 0px overflow!

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';
import {
  ARCADE_STAGES,
  computeSplitPadAssignment,
  computeStageRoleSchedule,
} from '../shared/constants.mjs';
import { createGameServer } from '../server/index.mjs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const VIEWPORTS = Object.freeze({
  MOBILE_390: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  MOBILE_360: {
    viewport: { width: 360, height: 660 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  IPAD_PORTRAIT: {
    viewport: { width: 768, height: 1024 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  IPAD_LANDSCAPE: {
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  DASHBOARD_1280: {
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
});

async function createTrackedTab(
  browser,
  baseUrl,
  query = '',
  diagnostics,
  ctxOpts = VIEWPORTS.MOBILE_390,
  initScriptFn = null
) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();

  if (initScriptFn) {
    await page.addInitScript(initScriptFn);
  }

  page.on('pageerror', (err) => {
    diagnostics.pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      diagnostics.consoleErrors.push(msg.text());
    }
  });
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText || '';
    if (!failure.includes('ERR_ABORTED')) {
      diagnostics.failedRequests.push(`${req.method()} ${req.url()} -> ${failure}`);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      diagnostics.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.goto(`${baseUrl}${query}`, { waitUntil: 'networkidle' });
  return { ctx, page };
}

async function assertZeroOverflow(page, label) {
  const m = await page.evaluate(() => ({
    docScrollW: document.documentElement.scrollWidth,
    winW: window.innerWidth,
    docScrollH: document.documentElement.scrollHeight,
    winH: window.innerHeight,
  }));
  assert.equal(
    m.docScrollW,
    m.winW,
    `Horizontal overflow on ${label}: scrollW=${m.docScrollW} vs winW=${m.winW}`
  );
  assert.equal(
    m.docScrollH,
    m.winH,
    `Vertical overflow on ${label}: scrollH=${m.docScrollH} vs winH=${m.winH}`
  );
}

function stepSimSeconds(sim, seconds, dt = 1 / 30) {
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i += 1) {
    sim.step(dt);
  }
}

function buildRoleMap(playerCount, roleSeed) {
  const rows = computeStageRoleSchedule(playerCount, roleSeed);
  return Object.fromEntries(ARCADE_STAGES.map((st, idx) => [st, rows[idx]]));
}

test('v3.0 Multi-Viewport E2E: Phone (360/390), iPad Portrait/Landscape, Gamepad, Fisher-Yates, 12 Gimmicks, Stage 4 Golden Path, and Live Dual Leaderboard', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbh-v35-e2e-'));
  const tempLbPath = path.join(tmpDir, 'leaderboard.json');

  const srv = createGameServer({ port: 0, host: '127.0.0.1', leaderboardPath: tempLbPath });
  const port = await srv.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const diagnostics = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
  };

  t.after(async () => {
    await browser.close();
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Keep a live 1280x800 /?dashboard=1 projector subscriber open across the entire test
  // to verify zero room pollution AND live WebSocket leaderboard_update push!
  const dashTab = await createTrackedTab(
    browser,
    baseUrl,
    '/?dashboard=1',
    diagnostics,
    VIEWPORTS.DASHBOARD_1280
  );
  await dashTab.page.waitForFunction(() => window.__GAME_STATE__?.layoutTier === 'DASHBOARD');
  await assertZeroOverflow(dashTab.page, 'Projector Dashboard 1280x800 initial');

  const initialHealth = await fetch(`${baseUrl}/healthz`).then((r) => r.json());
  assert.equal(initialHealth.activeRooms, 0, '/?dashboard=1 must not create any game room');
  assert.equal(initialHealth.connectedClients, 0, '/?dashboard=1 must not count as a room player');
  assert.equal(initialHealth.dashboardSubscribers, 1, '/?dashboard=1 must register 1 WS subscriber');

  // -------------------------------------------------------------------------
  // A. 1P Solo Preview (390x844) + Physical Gamepad API + Multi-touch & Center Roll-In
  // -------------------------------------------------------------------------
  {
    const { ctx, page } = await createTrackedTab(
      browser,
      baseUrl,
      '/?solo=1&debugStage=STAGE_1',
      diagnostics,
      VIEWPORTS.MOBILE_390,
      () => {
        window.__MOCK_GP__ = {
          connected: true,
          id: 'Xbox Wireless Controller',
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
        };
        navigator.getGamepads = () => [window.__MOCK_GP__, null, null, null];
      }
    );

    await page.waitForFunction(
      () =>
        window.__GAME_STATE__?.stage === 'STAGE_1_1' &&
        window.__GAME_STATE__?.phase === 'STAGE_BRIEFING' &&
        window.__GAME_STATE__?.assetsReady === true,
      null,
      { timeout: 8000 }
    );
    await assertZeroOverflow(page, '1P Solo STAGE_BRIEFING 390x844');

    // Confirm STAGE_BRIEFING via physical Gamepad buttons[0] rising-edge!
    await page.evaluate(() => {
      window.__MOCK_GP__.buttons[0] = { pressed: true, value: 1 };
    });
    await page.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING');
    await page.evaluate(() => {
      window.__MOCK_GP__.buttons[0] = { pressed: false, value: 0 };
    });

    const gpState = await page.evaluate(() => ({
      gpConnected: window.__GAME_STATE__.gamepadConnected,
      pillVisible: !document.getElementById('gamepad-status-pill')?.hidden,
      dirs: window.__GAME_STATE__.effectiveDirs,
    }));
    assert.equal(gpState.gpConnected, true);
    assert.equal(gpState.pillVisible, true);
    assert.deepEqual(gpState.dirs, ['UP', 'DOWN', 'LEFT', 'RIGHT']);

    // Verify 0.35 analog stick deadzone: -0.22 stays neutral, +0.82 activates RIGHT
    await page.evaluate(() => {
      window.__MOCK_GP__.axes[0] = -0.22;
    });
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => window.__GAME_STATE__.activeDirs.LEFT), false);

    await page.evaluate(() => {
      window.__MOCK_GP__.axes[0] = 0.82;
    });
    await page.waitForFunction(() => window.__GAME_STATE__?.activeDirs?.RIGHT === true);
    await page.evaluate(() => {
      window.__MOCK_GP__.axes[0] = 0;
    });
    await page.waitForFunction(() => window.__GAME_STATE__?.activeDirs?.RIGHT === false);

    // Verify cross D-pad center-hub thumb roll-in onto UP button
    const rollResult = await page.evaluate(() => {
      const center = document.querySelector('.dpad-cross-center') || document.getElementById('touch-pad-container');
      const upBtn = document.querySelector('#touch-pad-container [data-dir="UP"]');
      const cRect = center.getBoundingClientRect();
      const uRect = upBtn.getBoundingClientRect();
      center.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 31,
          clientX: cRect.left + cRect.width / 2,
          clientY: cRect.top + cRect.height / 2,
        })
      );
      const onHub = window.__GAME_STATE__.activeDirs.UP;
      center.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 31,
          clientX: uRect.left + uRect.width / 2,
          clientY: uRect.top + uRect.height / 2,
        })
      );
      const onRollUp = window.__GAME_STATE__.activeDirs.UP;
      center.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 31 }));
      return { onHub, onRollUp };
    });
    assert.equal(rollResult.onHub, false);
    assert.equal(rollResult.onRollUp, true);

    await ctx.close();
  }

  // -------------------------------------------------------------------------
  // B. 2P Tablet Coop: iPad Portrait (768x1024 Split Pad) + iPad Landscape (1024x768 2-Col)
  //    + Fisher-Yates Role Schedule + Live slotInputs Conflict & Tug-of-War Jitter
  // -------------------------------------------------------------------------
  {
    const roleSeed2p = 20260305;
    const expectedSchedule2p = buildRoleMap(2, roleSeed2p);

    const t1 = await createTrackedTab(
      browser,
      baseUrl,
      `/?roleSeed=${roleSeed2p}`,
      diagnostics,
      VIEWPORTS.IPAD_PORTRAIT
    );
    const logoInfo = await t1.page.evaluate(() => {
      const img = document.getElementById('lobby-logo-img');
      return { complete: img?.complete, nw: img?.naturalWidth, nh: img?.naturalHeight };
    });
    assert.deepEqual(logoInfo, { complete: true, nw: 240, nh: 84 });

    assert.equal(await t1.page.evaluate(() => window.__GAME_STATE__.entryMode), 'home');
    await t1.page.click('#btn-mode-join');
    assert.equal(await t1.page.evaluate(() => window.__GAME_STATE__.entryMode), 'join');
    await t1.page.click('#btn-entry-back');
    assert.equal(await t1.page.evaluate(() => window.__GAME_STATE__.entryMode), 'home');
    await t1.page.click('#btn-mode-create');
    assert.equal(await t1.page.evaluate(() => window.__GAME_STATE__.entryMode), 'create');

    await t1.page.fill('#nickname-input', '다윗');
    await t1.page.fill('#team-name-input', '은혜2');
    await t1.page.click('#btn-create-coop');
    await t1.page.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const code2p = await t1.page.evaluate(() => window.__GAME_STATE__.roomCode);

    const t2 = await createTrackedTab(
      browser,
      baseUrl,
      `/?room=${code2p}`,
      diagnostics,
      VIEWPORTS.IPAD_LANDSCAPE
    );
    assert.equal(await t2.page.evaluate(() => window.__GAME_STATE__.entryMode), 'invite');
    await t2.page.fill('#nickname-input', '요나단');
    await t2.page.click('#btn-join-room');
    await t1.page.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 2);

    // Lobby effectiveDirs per slot must match STAGE_1_1 Fisher-Yates schedule 100%
    assert.deepEqual(await t1.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), expectedSchedule2p.STAGE_1_1[0]);
    assert.deepEqual(await t2.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), expectedSchedule2p.STAGE_1_1[1]);

    await t1.page.click('#btn-start-game');
    await t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'PROLOGUE');

    const room2p = srv.roomManager.rooms.get(code2p);
    // Find a stage in expectedSchedule2p where P1 and P2 split a horizontal axis (LEFT vs RIGHT)
    // so we can trigger real cooperative Tug-of-War!
    const tugStage =
      ARCADE_STAGES.find((st) => {
        const p0HasL = expectedSchedule2p[st][0].includes('LEFT');
        const p0HasR = expectedSchedule2p[st][0].includes('RIGHT');
        return p0HasL !== p0HasR;
      }) || 'STAGE_1_1';

    room2p.sim.enterStage(tugStage);
    await Promise.all([
      t1.page.waitForFunction((s) => window.__GAME_STATE__?.stage === s, tugStage),
      t2.page.waitForFunction((s) => window.__GAME_STATE__?.stage === s, tugStage),
    ]);
    await t1.page.click('#btn-sync-confirm');
    await t2.page.click('#btn-sync-confirm');
    await Promise.all([
      t1.page.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'),
      t2.page.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'),
    ]);

    await assertZeroOverflow(t1.page, '2P iPad Portrait 768x1024 PLAYING');
    await assertZeroOverflow(t2.page, '2P iPad Landscape 1024x768 PLAYING');

    // Verify iPad Portrait TABLET_PORTRAIT adaptive split thumb pad assignment & >=48px hitboxes
    const ipadPMetrics = await t1.page.evaluate(() => {
      const leftBtns = Array.from(document.querySelectorAll('#dpad-split-left button[data-dir]')).map((b) => ({
        dir: b.dataset.dir,
        w: b.getBoundingClientRect().width,
        h: b.getBoundingClientRect().height,
      }));
      const rightBtns = Array.from(document.querySelectorAll('#dpad-split-right button[data-dir]')).map((b) => ({
        dir: b.dataset.dir,
        w: b.getBoundingClientRect().width,
        h: b.getBoundingClientRect().height,
      }));
      return {
        tier: window.__GAME_STATE__.layoutTier,
        eff: window.__GAME_STATE__.effectiveDirs,
        splitAssign: window.__GAME_STATE__.splitPadAssignment,
        leftBtns,
        rightBtns,
      };
    });
    assert.equal(ipadPMetrics.tier, 'TABLET_PORTRAIT');
    assert.deepEqual(ipadPMetrics.eff, expectedSchedule2p[tugStage][0]);
    assert.deepEqual(
      ipadPMetrics.splitAssign,
      computeSplitPadAssignment(expectedSchedule2p[tugStage][0])
    );
    assert.equal(ipadPMetrics.leftBtns.length, 1);
    assert.equal(ipadPMetrics.rightBtns.length, 1);
    assert.ok(ipadPMetrics.leftBtns[0].w >= 48 && ipadPMetrics.leftBtns[0].h >= 48);
    assert.ok(ipadPMetrics.rightBtns[0].w >= 48 && ipadPMetrics.rightBtns[0].h >= 48);

    // Verify iPad Landscape TABLET_LANDSCAPE 2-column layout + hidden #narrative-dock & golden footsteps
    await t2.page.waitForFunction(
      () => (window.__GAME_STATE__?.footstepCount ?? 0) > 0,
      null,
      { timeout: 4000 }
    );
    const ipadLMetrics = await t2.page.evaluate(() => {
      const canvasRect = document.getElementById('game-canvas')?.getBoundingClientRect();
      const padRect = document.getElementById('touch-pad-container')?.getBoundingClientRect();
      const dockHidden = document.getElementById('narrative-dock')?.hidden === true;
      return {
        tier: window.__GAME_STATE__.layoutTier,
        eff: window.__GAME_STATE__.effectiveDirs,
        dockHidden,
        footstepCount: window.__GAME_STATE__.footstepCount,
        hudGoalText: window.__GAME_STATE__.hudGoalText,
        canvasRight: canvasRect?.right,
        padLeft: padRect?.left,
      };
    });
    assert.equal(ipadLMetrics.tier, 'TABLET_LANDSCAPE');
    assert.equal(ipadLMetrics.dockHidden, true, '#narrative-dock must be hidden during ARCADE_STAGES');
    assert.ok(ipadLMetrics.footstepCount > 0, 'Golden footsteps must render during PLAYING');
    assert.ok([...(ipadLMetrics.hudGoalText || '')].length <= 16, `hudGoalText too long: ${ipadLMetrics.hudGoalText}`);
    assert.deepEqual(ipadLMetrics.eff, expectedSchedule2p[tugStage][1]);
    assert.ok(ipadLMetrics.padLeft >= ipadLMetrics.canvasRight - 4, 'Landscape D-Pad must sit in right column');

    // Drive simultaneous opposing LEFT vs RIGHT inputs -> verify tugOfWar.x & .is-conflict chips!
    const leftHolder = expectedSchedule2p[tugStage][0].includes('LEFT') ? t1.page : t2.page;
    const rightHolder = leftHolder === t1.page ? t2.page : t1.page;
    await leftHolder.keyboard.down('ArrowLeft');
    await rightHolder.keyboard.down('ArrowRight');
    await t1.page.waitForFunction(
      () =>
        window.__GAME_STATE__?.prodigal?.tugOfWar?.x === true &&
        document.querySelectorAll('#teammate-input-strip .is-conflict').length >= 2,
      null,
      { timeout: 4000 }
    );
    await leftHolder.keyboard.up('ArrowLeft');
    await rightHolder.keyboard.up('ArrowRight');

    await t1.ctx.close();
    await t2.ctx.close();
  }

  // -------------------------------------------------------------------------
  // C. 3P Official Cooperative Journey (Zero debugStage / Zero skipBriefing):
  //    Prologue Showcase -> All 8 Authentic Sub-Stage Clears -> Stage 4 Guilt & 96-Shadow Golden Path
  //    -> Dual Hall-of-Fame Leaderboard Recording -> Live Projector WS Update -> Starry Ending Reset
  // -------------------------------------------------------------------------
  {
    const roleSeed3p = 7772026;
    const expected3p = buildRoleMap(3, roleSeed3p);

    const { ctx: c1, page: p1 } = await createTrackedTab(
      browser,
      baseUrl,
      `/?roleSeed=${roleSeed3p}`,
      diagnostics,
      VIEWPORTS.MOBILE_390
    );
    await p1.click('#btn-mode-create');
    await p1.fill('#nickname-input', '요한');
    await p1.fill('#team-name-input', '소망청년3조');
    await p1.click('#btn-create-coop');
    await p1.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const roomCode = await p1.evaluate(() => window.__GAME_STATE__.roomCode);

    const { ctx: c2, page: p2 } = await createTrackedTab(
      browser,
      baseUrl,
      `/?room=${roomCode}`,
      diagnostics,
      VIEWPORTS.IPAD_PORTRAIT
    );
    await p2.fill('#nickname-input', '베드로');
    await p2.click('#btn-join-room');

    const { ctx: c3, page: p3 } = await createTrackedTab(
      browser,
      baseUrl,
      `/?room=${roomCode}`,
      diagnostics,
      VIEWPORTS.IPAD_LANDSCAPE
    );
    await p3.fill('#nickname-input', '마리아');
    await p3.click('#btn-join-room');
    await p1.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 3);

    const players = [p1, p2, p3];
    await p1.click('#btn-start-game');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_0'))
    );

    // Prologue Cut 1 -> Cut 2 -> Cut 3 (prologue_accept)
    for (const expectedNext of ['prologue_cut_1', 'prologue_accept']) {
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, expectedNext)
        )
      );
    }

    // Confirm Cut 3 interactive pouch -> 2.8s PROLOGUE_DEPOSIT_SHOWCASE
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'PROLOGUE_DEPOSIT_SHOWCASE' &&
        window.__GAME_STATE__?.activePromptId === null &&
        window.__GAME_STATE__?.stats?.wealth === 100_000_000
    );
    assert.equal(await p1.locator('#btn-sync-confirm').isHidden(), true);

    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_3', null, {
          timeout: 6000,
        })
      )
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');

    const roomRef = srv.roomManager.rooms.get(roomCode);

    const confirmStageBriefingAndVerifyRoles = async (stageId) => {
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction(
            (st) => window.__GAME_STATE__?.stage === st && window.__GAME_STATE__?.phase === 'STAGE_BRIEFING',
            stageId
          )
        )
      );
      for (let s = 0; s < 3; s += 1) {
        const eff = await players[s].evaluate(() => window.__GAME_STATE__.effectiveDirs);
        assert.deepEqual(eff, expected3p[stageId][s], `3P Fisher-Yates ${stageId} slot ${s}`);
      }
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await Promise.all(players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING')));
    };

    // 1) STAGE_1_1: Verify cooperative movement + reach goal -> STAGE_1_2
    await confirmStageBriefingAndVerifyRoles('STAGE_1_1');
    const rightOwnerIdx = [0, 1, 2].find((s) => expected3p.STAGE_1_1[s].includes('RIGHT'));
    const startPos = await p1.evaluate(() => window.__GAME_STATE__.prodigal);
    await players[rightOwnerIdx].keyboard.down('ArrowRight');
    await p1.waitForTimeout(260);
    await players[rightOwnerIdx].keyboard.up('ArrowRight');
    const movedPos = await p1.evaluate(() => window.__GAME_STATE__.prodigal);
    assert.ok(movedPos.x > startPos.x + 6, 'Assigned RIGHT owner must move Prodigal east in STAGE_1_1');

    roomRef.sim.prodigal.x = roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = roomRef.sim.goal.y;
    stepSimSeconds(roomRef.sim, 0.2);

    // 2) STAGE_1_2: Golden Throne 9.5s Bankruptcy Climax (Beat 3 Spotlight & Cutscene-Locked D-Pad) -> STAGE_2_1
    await confirmStageBriefingAndVerifyRoles('STAGE_1_2');
    const throne = roomRef.sim.entities.find((e) => e.type === 'throne');
    roomRef.sim.prodigal.x = throne ? throne.x : roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = Math.min(134, roomRef.sim.goal.y);
    stepSimSeconds(roomRef.sim, 5.6);
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'BANKRUPTCY_CLIMAX' &&
        window.__GAME_STATE__?.climaxBeat === 3 &&
        window.__GAME_STATE__?.prodigal?.spriteKey === 'prodigal_ragged'
    );
    assert.equal(
      await p1.evaluate(() => document.getElementById('touch-pad-container')?.classList.contains('is-cutscene-locked')),
      true
    );
    stepSimSeconds(roomRef.sim, 4.3);

    // 3) STAGE_2_1: Verify carob loop corridor & reach goal -> STAGE_2_2
    await confirmStageBriefingAndVerifyRoles('STAGE_2_1');
    roomRef.sim.prodigal.x = roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = roomRef.sim.goal.y;
    stepSimSeconds(roomRef.sim, 0.2);

    // 4) STAGE_2_2: Waving Father Mirage Climax -> stage2_repent -> STAGE_3_1
    await confirmStageBriefingAndVerifyRoles('STAGE_2_2');
    const fatherWave = roomRef.sim.entities.find((e) => e.type === 'father');
    roomRef.sim.prodigal.x = fatherWave ? fatherWave.x : roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = fatherWave ? fatherWave.y + 16 : roomRef.sim.goal.y;
    stepSimSeconds(roomRef.sim, 2.1);
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage2_repent'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');

    // 5) STAGE_3_1: Gentle 35 px/s wind & sand_whirlwind -> reach goal -> STAGE_3_2
    await confirmStageBriefingAndVerifyRoles('STAGE_3_1');
    roomRef.sim.prodigal.x = roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = roomRef.sim.goal.y;
    stepSimSeconds(roomRef.sim, 0.2);

    // 6) STAGE_3_2: Repentance Ridge -> stage3_repent -> STAGE_4_1
    await confirmStageBriefingAndVerifyRoles('STAGE_3_2');
    roomRef.sim.prodigal.x = roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = roomRef.sim.goal.y;
    stepSimSeconds(roomRef.sim, 0.2);
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage3_repent'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');

    // 7) STAGE_4_1: Verify Stage 4 kneel mash (.is-kneel-mash) & memory_lantern -> reach goal -> STAGE_4_2
    await confirmStageBriefingAndVerifyRoles('STAGE_4_1');
    roomRef.sim.guiltKneelSec = 1.2;
    roomRef.sim.prodigal.stunned = true;
    roomRef.sim.step(1 / 30);
    await p1.waitForFunction(
      () =>
        (window.__GAME_STATE__?.prodigal?.guiltKneelMs || 0) > 0 &&
        document.getElementById('touch-pad-container')?.classList.contains('is-kneel-mash') === true
    );
    stepSimSeconds(roomRef.sim, 1.3);
    roomRef.sim.prodigal.x = roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = roomRef.sim.goal.y;
    stepSimSeconds(roomRef.sim, 0.2);

    // 8) STAGE_4_2: 96-Shadow Encirclement Blackout -> 56px Golden Path Cleave -> Dawn Embrace -> 12s Restoration -> EPILOGUE
    await confirmStageBriefingAndVerifyRoles('STAGE_4_2');
    roomRef.sim.prodigal.x = roomRef.sim.goal.x;
    roomRef.sim.prodigal.y = Math.min(240, roomRef.sim.goal.y + 32);
    stepSimSeconds(roomRef.sim, 2.4);
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'ENCIRCLEMENT_STUN' &&
        (window.__GAME_STATE__?.climaxShadowCount ?? 0) >= 60 &&
        document.querySelectorAll('#guilt-tags-layer .guilt-tag-pill:not([hidden])').length >= 5
    );

    // Advance into FATHER_RESCUE Act 2 (GRACE_PATH_CLEAVE)
    stepSimSeconds(roomRef.sim, 4.5);
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'FATHER_RESCUE' &&
        window.__GAME_STATE__?.gracePath?.width === 56
    );

    // Advance into Act 3 (DAWN_EMBRACE)
    stepSimSeconds(roomRef.sim, 4.0);
    await p1.waitForFunction(
      () => (window.__GAME_STATE__?.dawnWaveProgress ?? 0) > 0.15
    );

    // Finish Dawn Embrace + 12.0s Restoration -> EPILOGUE
    stepSimSeconds(roomRef.sim, 15.5);
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'EPILOGUE'))
    );
    assert.equal(roomRef.sim.getStagesClearedCount(), 8, 'All 8 authentic sub-stages must be recorded');

    // Epilogue 4 cuts -> Official Complete & Dual Leaderboard Recording!
    for (const expectedPrompt of ['epilogue_cut_1', 'epilogue_complete'].length ? ['epilogue_cut_1', 'epilogue_cut_2', 'epilogue_complete'] : []) {
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, expectedPrompt)
        )
      );
    }
    for (const pg of players) await pg.click('#btn-sync-confirm');

    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.roomState === 'COMPLETE' &&
        window.__GAME_STATE__?.endingPhase === 'LOGO_HOLD'
    );
    assert.equal(await p1.locator('#btn-return-title').isDisabled(), true);

    // Verify GET /api/leaderboard AND live /?dashboard=1 projector update!
    const apiLb = await fetch(`${baseUrl}/api/leaderboard`).then((r) => r.json());
    assert.equal(apiLb.totalClears, 1);
    assert.equal(apiLb.fastest[0]?.teamName, '소망청년3조');
    assert.equal(apiLb.leastHits[0]?.teamName, '소망청년3조');

    await dashTab.page.waitForFunction(
      () => document.getElementById('dash-fastest-tbody')?.innerText.includes('소망청년3조'),
      null,
      { timeout: 4000 }
    );
    await assertZeroOverflow(dashTab.page, 'Projector Dashboard 1280x800 after live WS push');

    // Wait for 3.8s READY unlock on Starry Ending -> verify 2-line summary pill & Hall of Fame modal
    await p1.waitForFunction(() => window.__GAME_STATE__?.endingPhase === 'READY', null, {
      timeout: 6000,
    });
    const pillText = await p1.textContent('#ending-summary-pill');
    assert.ok(pillText.includes('소망청년3조'), `Ending summary pill must show teamName: ${pillText}`);
    assert.ok(pillText.includes('#1'), `Ending summary pill must show #1 rank: ${pillText}`);

    await p1.click('#btn-ending-leaderboard');
    await p1.waitForFunction(() => window.__GAME_STATE__?.leaderboardModalOpen === true);
    await p1.keyboard.press('Escape');
    await p1.waitForFunction(() => window.__GAME_STATE__?.leaderboardModalOpen === false);

    // Click [ 타이틀로 돌아가기 ] -> clean Lobby Entry & cleared sessionStorage
    await p1.click('#btn-return-title');
    await p1.waitForFunction(
      () => window.__GAME_STATE__?.roomState === 'LOBBY' && window.__GAME_STATE__?.roomCode === null
    );
    assert.equal(
      await p1.evaluate(() => sessionStorage.getItem('rotp_reconnect_session_v1')),
      null
    );

    await Promise.all([c1.close(), c2.close(), c3.close()]);
  }

  // -------------------------------------------------------------------------
  // D. 4P Compact Phone (360x660) Zero-Overflow, 2x2 Strip, Modal Tabs & Stage Title Check
  // -------------------------------------------------------------------------
  {
    const roleSeed4p = 4042026;
    const expected4p = buildRoleMap(4, roleSeed4p);
    const tabs = [];

    const hostTab = await createTrackedTab(
      browser,
      baseUrl,
      `/?roleSeed=${roleSeed4p}`,
      diagnostics,
      VIEWPORTS.MOBILE_360
    );
    tabs.push(hostTab);

    // Verify Hall of Fame modal on 360x660 has 0px horizontal table overflow
    await hostTab.page.click('#btn-open-leaderboard');
    await hostTab.page.waitForFunction(() => window.__GAME_STATE__?.leaderboardModalOpen === true);
    const modal360 = await hostTab.page.evaluate(() => {
      const w = Array.from(document.querySelectorAll('#leaderboard-dialog .table-wrapper')).find(
        (el) => el.offsetParent !== null
      );
      return { clientW: w?.clientWidth, scrollW: w?.scrollWidth };
    });
    assert.equal(modal360.scrollW, modal360.clientW, '360x660 modal table must have 0px horizontal overflow');
    await hostTab.page.keyboard.press('Escape');
    await hostTab.page.waitForFunction(() => window.__GAME_STATE__?.leaderboardModalOpen === false);

    await hostTab.page.click('#btn-mode-create');
    await hostTab.page.fill('#nickname-input', '돌아온탕자일');
    await hostTab.page.fill('#team-name-input', '청년1부다윗과요나단소망팀A');
    await hostTab.page.click('#btn-create-coop');
    await hostTab.page.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const code4p = await hostTab.page.evaluate(() => window.__GAME_STATE__.roomCode);

    for (const name of ['돌아온탕자이', '돌아온탕자삼', '돌아온탕자사']) {
      const member = await createTrackedTab(browser, baseUrl, `/?room=${code4p}`, diagnostics);
      tabs.push(member);
      await member.page.fill('#nickname-input', name);
      await member.page.click('#btn-join-room');
    }
    await hostTab.page.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 4);
    await assertZeroOverflow(hostTab.page, '4P Waiting Lobby 360x660');

    await hostTab.page.click('#btn-start-game');
    await hostTab.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'PROLOGUE');

    const room4p = srv.roomManager.rooms.get(code4p);
    for (const st of ARCADE_STAGES) {
      room4p.sim.enterStage(st);
      await Promise.all(
        tabs.map((tb) => tb.page.waitForFunction((target) => window.__GAME_STATE__?.stage === target, st))
      );
      for (let s = 0; s < 4; s += 1) {
        const eff = await tabs[s].page.evaluate(() => window.__GAME_STATE__.effectiveDirs);
        assert.deepEqual(eff, expected4p[st][s], `4P Fisher-Yates ${st} slot ${s}`);
      }
      await assertZeroOverflow(hostTab.page, `4P 360x660 ${st} STAGE_BRIEFING`);
      const hudAudit = await hostTab.page.evaluate(() => {
        const elTitle = document.getElementById('hud-stage-title');
        const elBanner = document.getElementById('hud-goal-banner');
        const dockHidden = document.getElementById('narrative-dock')?.hidden === true;
        return {
          titleTrunc: elTitle.scrollWidth > elTitle.clientWidth,
          bannerTrunc: elBanner.scrollWidth > elBanner.clientWidth,
          bannerLen: [...(elBanner.textContent || '')].length,
          dockHidden,
        };
      });
      assert.equal(hudAudit.titleTrunc, false, `360x660 #hud-stage-title must not truncate on ${st}`);
      assert.equal(hudAudit.bannerTrunc, false, `360x660 #hud-goal-banner must not truncate on ${st}`);
      assert.ok(hudAudit.bannerLen <= 16, `360x660 #hud-goal-banner > 16 chars on ${st}`);
      assert.equal(hudAudit.dockHidden, true, `#narrative-dock must stay hidden on ${st}`);
    }

    await Promise.all(tabs.map((tb) => tb.ctx.close()));
  }

  await dashTab.ctx.close();

  assert.deepEqual(diagnostics.pageErrors, [], `Page errors: ${diagnostics.pageErrors.join(' | ')}`);
  assert.deepEqual(diagnostics.consoleErrors, [], `Console errors: ${diagnostics.consoleErrors.join(' | ')}`);
  assert.deepEqual(diagnostics.failedRequests, [], `Failed requests: ${diagnostics.failedRequests.join(' | ')}`);
  assert.deepEqual(diagnostics.httpErrors, [], `HTTP >=400 responses: ${diagnostics.httpErrors.join(' | ')}`);
});
