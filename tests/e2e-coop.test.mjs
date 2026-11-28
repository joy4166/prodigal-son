// tests/e2e-coop.test.mjs
// Phase V2-5 Comprehensive Mobile Portrait (390x844 & 360x660) Multi-Mode Browser E2E Suite:
// - 1P Solo Preview (STAGE_1 alias -> STAGE_1_1, STAGE_BRIEFING, 2D camera, multi-touch pointerId)
// - 2P Coop (Lobby way_back_home_logo.png, even/odd sub-stage axis swap)
// - 3P Full v2 Journey (Lobby -> Prologue Cut 3 interactive pouch & 2.8s coin showcase -> STAGE_BRIEFING ->
//   all 8 sub-stage role rotations -> Stage 1-2 Throne spotlight & cutscene-locked D-Pad -> Stage 2-2 waving
//   Father mirage & stage2_repent -> Stage 3-2 oasis mirages & stage3_repent -> Stage 4-2 40-shadow horde
//   high-DPI guilt tags & barefoot Father Triple Shockwave -> Epilogue -> Starry Way Back Home LOGO_HOLD ->
//   READY -> [ 타이틀로 돌아가기 ] clean Lobby reset)
// - 4P Clockwise Coop across all 8 sub-stages + 360x660 zero-overflow check
// Strictly asserts 0 console.error, 0 pageerror, 0 failed requests, and 0 HTTP >= 400 responses!

import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { ARCADE_STAGES, getAssignedDirections } from '../shared/constants.mjs';
import { createGameServer } from '../server/index.mjs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MOBILE_390 = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const MOBILE_360 = {
  viewport: { width: 360, height: 660 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

async function createTrackedMobileTab(browser, baseUrl, query = '', diagnostics, ctxOpts = MOBILE_390) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();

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

function stepSimSeconds(sim, seconds, dt = 1 / 30) {
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i += 1) {
    sim.step(dt);
  }
}

test('v2.1 1P Solo, 2P Swap, 3P Full 8-Substage Journey + Starry Ending, and 4P Rotation on 390x844/360x660 with zero errors', async (t) => {
  const srv = createGameServer({ port: 0, host: '127.0.0.1' });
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
  });

  // -------------------------------------------------------------------------
  // A. 1P Solo Preview (?solo=1&debugStage=STAGE_1): Alias -> STAGE_1_1, Briefing & Multi-touch
  // -------------------------------------------------------------------------
  {
    const { ctx, page } = await createTrackedMobileTab(
      browser,
      baseUrl,
      '/?solo=1&debugStage=STAGE_1',
      diagnostics
    );
    await page.waitForFunction(
      () =>
        window.__GAME_STATE__?.stage === 'STAGE_1_1' &&
        window.__GAME_STATE__?.phase === 'STAGE_BRIEFING' &&
        window.__GAME_STATE__?.assetsReady === true,
      null,
      { timeout: 8000 }
    );

    assert.equal(await page.locator('#stage-briefing-overlay').isVisible(), true);
    await page.click('#btn-sync-confirm');
    await page.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING');
    assert.equal(await page.locator('#stage-briefing-overlay').isHidden(), true);

    const soloState = await page.evaluate(() => ({
      dirs: window.__GAME_STATE__.effectiveDirs,
      camX: window.__GAME_STATE__.cameraX,
      camY: window.__GAME_STATE__.cameraY,
      wp: window.__GAME_STATE__.waypoint,
    }));
    assert.deepEqual(soloState.dirs, ['UP', 'DOWN', 'LEFT', 'RIGHT']);
    assert.ok(soloState.camX >= 0 && soloState.camX <= 448);
    assert.ok(soloState.camY >= 0 && soloState.camY <= 480);
    assert.ok(soloState.wp && typeof soloState.wp.x === 'number');

    // Simultaneous multi-touch PointerEvents (pointerId 11 UP + pointerId 12 RIGHT)
    await page.evaluate(() => {
      const upBtn = document.querySelector('[data-dir="UP"]');
      const rightBtn = document.querySelector('[data-dir="RIGHT"]');
      upBtn.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, pointerId: 11, clientX: 195, clientY: 660 })
      );
      rightBtn.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, pointerId: 12, clientX: 260, clientY: 725 })
      );
    });
    await page.waitForFunction(
      () =>
        window.__GAME_STATE__?.activeDirs?.UP === true &&
        window.__GAME_STATE__?.activeDirs?.RIGHT === true
    );

    await page.evaluate(() => {
      const rightBtn = document.querySelector('[data-dir="RIGHT"]');
      rightBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 12 }));
    });
    await page.waitForFunction(
      () =>
        window.__GAME_STATE__?.activeDirs?.UP === true &&
        window.__GAME_STATE__?.activeDirs?.RIGHT === false
    );
    await page.evaluate(() => {
      const upBtn = document.querySelector('[data-dir="UP"]');
      upBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 11 }));
    });
    await ctx.close();
  }

  // -------------------------------------------------------------------------
  // B. 2P Coop Mode: Verify Lobby Logo & Even/Odd Sub-Stage Orthogonal Swap
  // -------------------------------------------------------------------------
  {
    const t1 = await createTrackedMobileTab(browser, baseUrl, '', diagnostics);
    const logoInfo = await t1.page.evaluate(() => {
      const img = document.getElementById('lobby-logo-img');
      return { complete: img?.complete, nw: img?.naturalWidth, nh: img?.naturalHeight };
    });
    assert.deepEqual(logoInfo, { complete: true, nw: 240, nh: 84 });

    await t1.page.fill('#nickname-input', '다윗');
    await t1.page.click('#btn-create-coop');
    await t1.page.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const code2p = await t1.page.evaluate(() => window.__GAME_STATE__.roomCode);

    const t2 = await createTrackedMobileTab(browser, baseUrl, `/?room=${code2p}`, diagnostics);
    await t2.page.fill('#nickname-input', '요나단');
    await t2.page.click('#btn-join-room');
    await t1.page.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 2);

    await t1.page.click('#btn-start-game');
    await t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'PROLOGUE');

    const room2p = srv.roomManager.rooms.get(code2p);
    room2p.sim.enterStage('STAGE_1_1');
    await Promise.all([
      t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1_1'),
      t2.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1_1'),
    ]);
    assert.deepEqual(await t1.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'DOWN']);
    assert.deepEqual(await t2.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT', 'RIGHT']);

    room2p.sim.enterStage('STAGE_1_2');
    await Promise.all([
      t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1_2'),
      t2.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1_2'),
    ]);
    assert.deepEqual(await t1.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT', 'RIGHT']);
    assert.deepEqual(await t2.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'DOWN']);

    await t1.ctx.close();
    await t2.ctx.close();
  }

  // -------------------------------------------------------------------------
  // C. 3P Full v2 Journey (Prologue Cut 3 Showcase -> 8 Sub-Stages -> Climaxes -> Starry Ending -> Reset)
  // -------------------------------------------------------------------------
  {
    const { ctx: c1, page: p1 } = await createTrackedMobileTab(browser, baseUrl, '', diagnostics);
    await p1.fill('#nickname-input', '요한');
    await p1.click('#btn-create-coop');
    await p1.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const roomCode = await p1.evaluate(() => window.__GAME_STATE__.roomCode);

    const { ctx: c2, page: p2 } = await createTrackedMobileTab(
      browser,
      baseUrl,
      `/?room=${roomCode}`,
      diagnostics
    );
    await p2.fill('#nickname-input', '베드로');
    await p2.click('#btn-join-room');

    const { ctx: c3, page: p3 } = await createTrackedMobileTab(
      browser,
      baseUrl,
      `/?room=${roomCode}`,
      diagnostics
    );
    await p3.fill('#nickname-input', '마리아');
    await p3.click('#btn-join-room');
    await p1.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 3);

    const players = [p1, p2, p3];
    await p1.click('#btn-start-game');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_0'))
    );

    // Cut 1 -> Cut 2 -> Cut 3 (prologue_accept)
    for (const expectedNext of ['prologue_cut_1', 'prologue_accept']) {
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, expectedNext)
        )
      );
    }

    // Confirm Cut 3 interactive pouch -> enters 2.8s PROLOGUE_DEPOSIT_SHOWCASE (null prompt, ₩ 100,000,000)
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'PROLOGUE_DEPOSIT_SHOWCASE' &&
        window.__GAME_STATE__?.activePromptId === null &&
        window.__GAME_STATE__?.stats?.wealth === 100_000_000
    );
    assert.equal(await p1.locator('#btn-sync-confirm').isHidden(), true);

    // Auto-advances after 2.8s showcase to Cut 4 (prologue_cut_3)
    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_3', null, {
          timeout: 6000,
        })
      )
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');

    // Enters STAGE_1_1 in STAGE_BRIEFING
    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(
          () =>
            window.__GAME_STATE__?.stage === 'STAGE_1_1' &&
            window.__GAME_STATE__?.phase === 'STAGE_BRIEFING'
        )
      )
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );

    // Cooperative 2D movement in STAGE_1_1 (P1=['UP','DOWN'], P2=['LEFT'], P3=['RIGHT'])
    const startPos = await p1.evaluate(() => window.__GAME_STATE__.prodigal);
    await p3.keyboard.down('ArrowRight');
    await p1.waitForTimeout(320);
    await p3.keyboard.up('ArrowRight');
    const movedPos = await p1.evaluate(() => window.__GAME_STATE__.prodigal);
    assert.ok(movedPos.x > startPos.x + 8, 'P3 ArrowRight must move Prodigal east in 2D Stage 1-1');

    const roomRef = srv.roomManager.rooms.get(roomCode);

    // Verify all 8 sub-stage 3P role rotations match getAssignedDirections(3, stageId, slot)
    for (const stageId of ARCADE_STAGES) {
      roomRef.sim.enterStage(stageId);
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.stage === target, stageId)
        )
      );
      for (let slot = 0; slot < 3; slot += 1) {
        const eff = await players[slot].evaluate(() => window.__GAME_STATE__.effectiveDirs);
        assert.deepEqual(eff, getAssignedDirections(3, stageId, slot), `3P ${stageId} slot ${slot}`);
      }
    }

    // Stage 1-2 Throne Spotlight & Cutscene-Locked D-Pad verification
    roomRef.sim.enterStage('STAGE_1_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    roomRef.sim.prodigal.x = 384;
    roomRef.sim.prodigal.y = 136;
    stepSimSeconds(roomRef.sim, 5.6); // into Beat 3 (SPOTLIGHT_ISOLATE)
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'BANKRUPTCY_CLIMAX' &&
        window.__GAME_STATE__?.climaxBeat === 3 &&
        window.__GAME_STATE__?.prodigal?.spriteKey === 'prodigal_ragged'
    );
    const padLocked12 = await p1.evaluate(() =>
      document.getElementById('touch-pad-container')?.classList.contains('is-cutscene-locked')
    );
    assert.equal(padLocked12, true);
    stepSimSeconds(roomRef.sim, 4.2); // finishes Beat 4 drop -> enters STAGE_2_1
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2_1'))
    );

    // Stage 2-2 Waving Father Mirage -> STAGE2_REPENT cooperative sync -> STAGE_3_1
    roomRef.sim.enterStage('STAGE_2_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    roomRef.sim.prodigal.x = 384;
    roomRef.sim.prodigal.y = 132;
    stepSimSeconds(roomRef.sim, 2.0); // triggers mirage climax + 1.8s crumble -> stage2_repent
    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage2_repent')
      )
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_3_1'))
    );

    // Stage 3-2 Repentance Ridge -> STAGE3_REPENT cooperative sync -> STAGE_4_1
    roomRef.sim.enterStage('STAGE_3_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_3_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    roomRef.sim.prodigal.x = 384;
    roomRef.sim.prodigal.y = 96;
    roomRef.sim.step(1 / 30);
    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage3_repent')
      )
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_4_1'))
    );

    // Stage 4-2 40-Shadow Horde Guilt Tags -> Father Triple Shockwave -> 12s Restoration -> EPILOGUE
    roomRef.sim.enterStage('STAGE_4_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_4_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    roomRef.sim.prodigal.x = 384;
    roomRef.sim.prodigal.y = 248;
    stepSimSeconds(roomRef.sim, 2.2); // Wave 1..3 (40 shadows) active in ENCIRCLEMENT_STUN
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'ENCIRCLEMENT_STUN' &&
        document.querySelectorAll('#guilt-tags-layer .guilt-tag-pill:not([hidden])').length >= 5
    );
    assert.equal(await p1.locator('#world-speech-bubble').isHidden(), true);

    stepSimSeconds(roomRef.sim, 8.6); // into FATHER_RESCUE Triple Golden Shockwaves
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'FATHER_RESCUE' &&
        (window.__GAME_STATE__?.shockwavesCount ?? 0) >= 2
    );

    stepSimSeconds(roomRef.sim, 15.0); // finishes shockwaves + 12.0s restoration -> EPILOGUE
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'EPILOGUE'))
    );

    // Epilogue 4 cuts -> Minimalist Starry Way Back Home Ending
    for (const expectedPrompt of ['epilogue_cut_1', 'epilogue_cut_2', 'epilogue_complete']) {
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
    assert.equal(await p1.locator('#screen-complete').isVisible(), true);
    assert.equal(await p1.locator('#btn-return-title').isDisabled(), true);

    // Wait through 2.8s pure logo hold + 1.0s fade-in -> 3.8s READY unlock
    await p1.waitForFunction(() => window.__GAME_STATE__?.endingPhase === 'READY', null, {
      timeout: 6000,
    });
    assert.equal(await p1.locator('#btn-return-title').isDisabled(), false);

    // Click [ 타이틀로 돌아가기 ] -> cleanly returns to Lobby Entry & clears sessionStorage
    await p1.click('#btn-return-title');
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.roomState === 'LOBBY' &&
        window.__GAME_STATE__?.roomCode === null
    );
    assert.equal(await p1.locator('#lobby-entry-panel').isVisible(), true);
    const storedAfterLeave = await p1.evaluate(() =>
      sessionStorage.getItem('rotp_reconnect_session_v1')
    );
    assert.equal(storedAfterLeave, null);

    await Promise.all([c1.close(), c2.close(), c3.close()]);
  }

  // -------------------------------------------------------------------------
  // D. 4P Clockwise Coop Across All 8 Sub-Stages + 360x660 Compact Zero-Overflow Check
  // -------------------------------------------------------------------------
  {
    const tabs = [];
    const hostTab = await createTrackedMobileTab(browser, baseUrl, '', diagnostics, MOBILE_360);
    tabs.push(hostTab);
    await hostTab.page.fill('#nickname-input', '마태');
    await hostTab.page.click('#btn-create-coop');
    await hostTab.page.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const code4p = await hostTab.page.evaluate(() => window.__GAME_STATE__.roomCode);

    for (const name of ['마가', '누가', '바울']) {
      const member = await createTrackedMobileTab(browser, baseUrl, `/?room=${code4p}`, diagnostics);
      tabs.push(member);
      await member.page.fill('#nickname-input', name);
      await member.page.click('#btn-join-room');
    }
    await hostTab.page.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 4);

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
        assert.deepEqual(eff, getAssignedDirections(4, st, s), `4P ${st} slot ${s} mismatch`);
      }
    }

    // Verify 0px vertical overflow on 360x660 compact viewport during 4P STAGE_4_2 briefing
    const compactCheck = await hostTab.page.evaluate(() => ({
      docScrollH: document.documentElement.scrollHeight,
      winH: window.innerHeight,
      titleTruncated:
        document.getElementById('hud-stage-title').scrollWidth >
        document.getElementById('hud-stage-title').clientWidth,
    }));
    assert.equal(compactCheck.docScrollH, compactCheck.winH);
    assert.equal(compactCheck.titleTruncated, false);

    await Promise.all(tabs.map((tb) => tb.ctx.close()));
  }

  assert.deepEqual(diagnostics.pageErrors, [], `Page errors: ${diagnostics.pageErrors.join(' | ')}`);
  assert.deepEqual(diagnostics.consoleErrors, [], `Console errors: ${diagnostics.consoleErrors.join(' | ')}`);
  assert.deepEqual(diagnostics.failedRequests, [], `Failed requests: ${diagnostics.failedRequests.join(' | ')}`);
  assert.deepEqual(diagnostics.httpErrors, [], `HTTP >=400 responses: ${diagnostics.httpErrors.join(' | ')}`);
});
