// tests/e2e-coop.test.mjs
// Phase 5 Comprehensive Mobile Portrait (390x844) Multi-Mode Browser E2E Suite:
// Covers 1P Solo Preview, 2P Axis-Swap Coop, 3P Rotating Dual-Key Full Journey, and 4P Clockwise Coop.
// Strictly asserts 0 console.error, 0 pageerror, and 0 failed/404 network requests across all tabs!

import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createGameServer } from '../server/index.mjs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MOBILE_CONTEXT = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

async function createTrackedMobileTab(browser, baseUrl, query = '', diagnostics) {
  const ctx = await browser.newContext(MOBILE_CONTEXT);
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
    // Ignore benign aborted navigations if page navigates intentionally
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

test('1P Solo, 2P Axis-Swap, 3P Rotating Full Journey, and 4P Clockwise Coop on 390x844 with zero errors', async (t) => {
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
  // A. 1P Solo Preview Mode (?solo=1&debugStage=STAGE_1): Multi-touch pointerId diagonal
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
        window.__GAME_STATE__?.stage === 'STAGE_1' &&
        window.__GAME_STATE__?.phase === 'PLAYING' &&
        window.__GAME_STATE__?.assetsReady === true,
      null,
      { timeout: 6000 }
    );

    const soloDirs = await page.evaluate(() => window.__GAME_STATE__.effectiveDirs);
    assert.deepEqual(soloDirs, ['UP', 'DOWN', 'LEFT', 'RIGHT']);

    // Dispatch two simultaneous PointerEvents (pointerId 11 on UP, pointerId 12 on RIGHT)
    // and verify lifting pointerId 12 preserves UP!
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
  // B. 2P Coop Mode: Verify orthogonal split & Stage 1 -> Stage 2 axis swap
  // -------------------------------------------------------------------------
  {
    const t1 = await createTrackedMobileTab(browser, baseUrl, '', diagnostics);
    await t1.page.fill('#nickname-input', '다윗');
    await t1.page.click('#btn-create-coop');
    await t1.page.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const code2p = await t1.page.evaluate(() => window.__GAME_STATE__.roomCode);

    const t2 = await createTrackedMobileTab(browser, baseUrl, `/?room=${code2p}`, diagnostics);
    await t2.page.fill('#nickname-input', '요나단');
    await t2.page.click('#btn-join-room');
    await t1.page.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 2);

    // Start directly at STAGE_1 via protocol
    await t1.page.evaluate(() => {
      window.__GAME_STATE__; // touch
    });
    await t1.page.click('#btn-start-game');
    await t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'PROLOGUE');

    const room2p = srv.roomManager.rooms.get(code2p);
    room2p.sim.enterStage('STAGE_1');
    await Promise.all([
      t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1'),
      t2.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1'),
    ]);
    assert.deepEqual(await t1.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'DOWN']);
    assert.deepEqual(await t2.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT', 'RIGHT']);

    // Transition to STAGE_2 -> axes swap!
    room2p.sim.enterStage('STAGE_2');
    await Promise.all([
      t1.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2'),
      t2.page.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2'),
    ]);
    assert.deepEqual(await t1.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT', 'RIGHT']);
    assert.deepEqual(await t2.page.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'DOWN']);

    await t1.ctx.close();
    await t2.ctx.close();
  }

  // -------------------------------------------------------------------------
  // C. 3P Coop Full Journey & Explicit 4-Stage Key Rotation Verification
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

    // Prologue 4 cuts + [유산 수락하기]
    await p1.click('#btn-start-game');
    await p1.waitForFunction(() => window.__GAME_STATE__?.stage === 'PROLOGUE');
    const players = [p1, p2, p3];
    for (let step = 0; step < 5; step += 1) {
      const prev = await p1.evaluate(() => window.__GAME_STATE__?.activePromptId);
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await p1.waitForFunction(
        (prevId) =>
          window.__GAME_STATE__?.stage === 'STAGE_1' ||
          window.__GAME_STATE__?.activePromptId !== prevId,
        prev
      );
    }

    await p1.waitForFunction(
      () => window.__GAME_STATE__?.stage === 'STAGE_1' && window.__GAME_STATE__?.phase === 'PLAYING',
      null,
      { timeout: 6000 }
    );

    // STAGE_1 3P roles: P1=['UP','DOWN'], P2=['LEFT'], P3=['RIGHT']
    assert.deepEqual(await p1.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'DOWN']);
    assert.deepEqual(await p2.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT']);
    assert.deepEqual(await p3.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['RIGHT']);

    // Cooperative diagonal movement: P1 holds UP + P2 holds LEFT
    const startPos = await p1.evaluate(() => window.__GAME_STATE__.prodigal);
    await p1.keyboard.down('ArrowUp');
    await p2.keyboard.down('ArrowLeft');
    await p1.waitForTimeout(400);
    await p1.keyboard.up('ArrowUp');
    await p2.keyboard.up('ArrowLeft');
    const movedPos = await p1.evaluate(() => window.__GAME_STATE__.prodigal);
    assert.ok(movedPos.y < startPos.y - 10);
    assert.ok(movedPos.x < startPos.x - 8);

    const roomRef = srv.roomManager.rooms.get(roomCode);

    // STAGE_2 3P rotated roles: P1=['RIGHT'], P2=['LEFT','UP'], P3=['DOWN']
    roomRef.sim.enterStage('STAGE_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2'))
    );
    assert.deepEqual(await p1.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['RIGHT']);
    assert.deepEqual(await p2.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT', 'UP']);
    assert.deepEqual(await p3.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['DOWN']);

    // STAGE_3 3P rotated roles: P1=['DOWN'], P2=['LEFT'], P3=['UP','RIGHT'] + Repentance Sync
    roomRef.sim.enterStage('STAGE_3');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_3'))
    );
    assert.deepEqual(await p1.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['DOWN']);
    assert.deepEqual(await p2.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['LEFT']);
    assert.deepEqual(await p3.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'RIGHT']);

    roomRef.sim.phase = 'PLAYING';
    roomRef.sim.prodigal.x = 160;
    roomRef.sim.prodigal.y = 110;
    roomRef.sim.step(1 / 30);
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage3_repent'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');

    // STAGE_4 3P rotated roles: P1=['UP','LEFT'], P2=['RIGHT'], P3=['DOWN'] + Father's Barefoot Rescue
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_4'))
    );
    assert.deepEqual(await p1.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['UP', 'LEFT']);
    assert.deepEqual(await p2.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['RIGHT']);
    assert.deepEqual(await p3.evaluate(() => window.__GAME_STATE__.effectiveDirs), ['DOWN']);

    roomRef.sim.phase = 'PLAYING';
    roomRef.sim.prodigal.x = 160;
    roomRef.sim.prodigal.y = 220;
    roomRef.sim.step(1 / 30);

    await p1.waitForFunction(() => window.__GAME_STATE__?.stage === 'EPILOGUE', null, {
      timeout: 12000,
    });

    for (let step = 0; step < 5; step += 1) {
      const prev = await p1.evaluate(() => window.__GAME_STATE__?.activePromptId);
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await p1.waitForFunction(
        (prevId) =>
          window.__GAME_STATE__?.roomState === 'COMPLETE' ||
          window.__GAME_STATE__?.activePromptId !== prevId,
        prev
      );
    }
    await p1.waitForFunction(() => window.__GAME_STATE__?.roomState === 'COMPLETE');
    assert.equal(await p1.locator('#screen-complete .questions-section').isVisible(), true);

    await Promise.all([c1.close(), c2.close(), c3.close()]);
  }

  // -------------------------------------------------------------------------
  // D. 4P Full Coop Mode: Verify 1-Key-Per-Player Clockwise Rotation Across All 4 Stages
  // -------------------------------------------------------------------------
  {
    const tabs = [];
    const hostTab = await createTrackedMobileTab(browser, baseUrl, '', diagnostics);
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
    const expected4p = {
      STAGE_1: [['UP'], ['RIGHT'], ['DOWN'], ['LEFT']],
      STAGE_2: [['RIGHT'], ['DOWN'], ['LEFT'], ['UP']],
      STAGE_3: [['DOWN'], ['LEFT'], ['UP'], ['RIGHT']],
      STAGE_4: [['LEFT'], ['UP'], ['RIGHT'], ['DOWN']],
    };

    for (const [st, dirsBySlot] of Object.entries(expected4p)) {
      room4p.sim.enterStage(st);
      await Promise.all(
        tabs.map((tb) => tb.page.waitForFunction((target) => window.__GAME_STATE__?.stage === target, st))
      );
      for (let s = 0; s < 4; s += 1) {
        const eff = await tabs[s].page.evaluate(() => window.__GAME_STATE__.effectiveDirs);
        assert.deepEqual(eff, dirsBySlot[s], `4P ${st} slot ${s} mismatch`);
      }
    }

    await Promise.all(tabs.map((tb) => tb.ctx.close()));
  }

  // Zero-error gate assertions across all 10 mobile tabs opened in this E2E run!
  assert.deepEqual(diagnostics.pageErrors, [], `Page errors: ${diagnostics.pageErrors.join(' | ')}`);
  assert.deepEqual(diagnostics.consoleErrors, [], `Console errors: ${diagnostics.consoleErrors.join(' | ')}`);
  assert.deepEqual(diagnostics.failedRequests, [], `Failed requests: ${diagnostics.failedRequests.join(' | ')}`);
  assert.deepEqual(diagnostics.httpErrors, [], `HTTP >=400 responses: ${diagnostics.httpErrors.join(' | ')}`);
});
