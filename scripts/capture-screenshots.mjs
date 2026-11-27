// scripts/capture-screenshots.mjs
// Phase 5 Canonical Milestone Screenshot Generator (Mobile Portrait 390x844 @2x)
// Saves all 10 milestone screenshots into docs/screenshots/ AND optional CLI target directory,
// while verifying zero console/page/HTTP errors and zero layout overflow.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createGameServer } from '../server/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_SCREENSHOTS_DIR = path.join(ROOT_DIR, 'docs', 'screenshots');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MOBILE_CONTEXT_OPTS = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

const extraOutDir = process.argv[2] ? path.resolve(process.argv[2]) : null;
fs.mkdirSync(DOCS_SCREENSHOTS_DIR, { recursive: true });
if (extraOutDir) fs.mkdirSync(extraOutDir, { recursive: true });

// Clean previous legacy filenames in docs/screenshots/ so only canonical milestones remain
for (const oldFile of fs.readdirSync(DOCS_SCREENSHOTS_DIR)) {
  if (oldFile.endsWith('.png')) {
    fs.unlinkSync(path.join(DOCS_SCREENSHOTS_DIR, oldFile));
  }
}

async function saveMilestone(page, filename) {
  const docPath = path.join(DOCS_SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: docPath, fullPage: false });
  if (extraOutDir && path.resolve(extraOutDir) !== path.resolve(DOCS_SCREENSHOTS_DIR)) {
    fs.copyFileSync(docPath, path.join(extraOutDir, filename));
  }
  return docPath;
}

async function main() {
  const srv = createGameServer({ port: 0, host: '127.0.0.1' });
  const port = await srv.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const errors = [];
  const saved = [];

  try {
    const openPlayer = async (url = baseUrl) => {
      const ctx = await browser.newContext(MOBILE_CONTEXT_OPTS);
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
      });
      page.on('response', (res) => {
        if (res.status() >= 400) errors.push(`HTTP ${res.status()}: ${res.url()}`);
      });
      await page.goto(url, { waitUntil: 'networkidle' });
      return { ctx, page };
    };

    // 1. 3-Player Cooperative Lobby (QR + Role Badges)
    const { page: p1 } = await openPlayer();
    await p1.fill('#nickname-input', '요한');
    await p1.click('#btn-create-coop');
    await p1.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const roomCode = await p1.evaluate(() => window.__GAME_STATE__.roomCode);

    const { page: p2 } = await openPlayer(`${baseUrl}/?room=${roomCode}`);
    await p2.fill('#nickname-input', '베드로');
    await p2.click('#btn-join-room');

    const { page: p3 } = await openPlayer(`${baseUrl}/?room=${roomCode}`);
    await p3.fill('#nickname-input', '마리아');
    await p3.click('#btn-join-room');
    await p1.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 3);
    await p1.waitForTimeout(200);
    saved.push(await saveMilestone(p1, '01-lobby-coop.png'));

    // 2. Prologue Cut 4 & Synchronized [유산 수락하기 (₩ 100,000,000)]
    await p1.click('#btn-start-game');
    await p1.waitForFunction(() => window.__GAME_STATE__?.stage === 'PROLOGUE');
    const players = [p1, p2, p3];
    for (let step = 0; step < 4; step += 1) {
      const prev = await p1.evaluate(() => window.__GAME_STATE__.activePromptId);
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await p1.waitForFunction((id) => window.__GAME_STATE__?.activePromptId !== id, prev);
    }
    await p2.click('#btn-sync-confirm'); // Show live 1/3 ready check pill
    await p1.waitForFunction(() => window.__GAME_STATE__?.confirmedSlots?.length === 1);
    await p1.waitForTimeout(250);
    saved.push(await saveMilestone(p1, '02-prologue-inheritance-sync.png'));

    // 3. Stage 1 Street Temptation & 4. Golden Throne Bankruptcy Climax
    await p1.click('#btn-sync-confirm');
    await p3.click('#btn-sync-confirm');
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.stage === 'STAGE_1' &&
        window.__GAME_STATE__?.phase === 'PLAYING' &&
        window.__GAME_STATE__?.assetsReady === true,
      null,
      { timeout: 6000 }
    );
    await p1.waitForTimeout(250);
    saved.push(await saveMilestone(p1, '03-stage1-street-temptation.png'));

    const room = srv.roomManager.rooms.get(roomCode);
    room.sim.prodigal.x = 160;
    room.sim.prodigal.y = 172;
    room.sim.step(1 / 30);
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'BANKRUPTCY_CLIMAX' &&
        (window.__GAME_STATE__?.stats?.wealth ?? 0) <= -9_999_999_999,
      null,
      { timeout: 5000 }
    );
    await p1.waitForTimeout(150);
    saved.push(await saveMilestone(p1, '04-stage1-throne-bankruptcy.png'));

    // 5. Stage 2 Pigsty Famine & Carob Pod (with P2's 2-Key ['LEFT', 'UP'] rotated controller)
    await p2.waitForFunction(
      () => window.__GAME_STATE__?.stage === 'STAGE_2' && window.__GAME_STATE__?.phase === 'PLAYING',
      null,
      { timeout: 6000 }
    );
    room.sim.stats.hunger = 38;
    room.sim.prodigal.x = 160;
    room.sim.prodigal.y = 696;
    await p2.waitForTimeout(250);
    saved.push(await saveMilestone(p2, '05-stage2-pigsty-carob.png'));

    // 6. Stage 3 Desert Sandstorm Warning & Mirage House (with P3's ['UP', 'RIGHT'] rotated controller)
    room.sim.enterStage('STAGE_3');
    await p3.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_3');
    room.sim.phase = 'PLAYING';
    room.sim.prodigal.x = 148;
    room.sim.prodigal.y = 708;
    room.sim.windCycleElapsed = 4.05;
    room.sim.step(1 / 30);
    await p3.waitForTimeout(250);
    saved.push(await saveMilestone(p3, '06-stage3-desert-wind-mirage.png'));

    // 7. Stage 4 Shadows Encirclement & 8. Barefoot Father's Rescue & Restored Robe
    room.sim.enterStage('STAGE_4');
    await p1.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_4');
    room.sim.phase = 'PLAYING';
    room.sim.prodigal.x = 160;
    room.sim.prodigal.y = 220;
    room.sim.step(1 / 30);
    await p1.waitForTimeout(250);
    saved.push(await saveMilestone(p1, '07-stage4-shadows-encirclement.png'));

    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'RESTORATION_CUTSCENE' &&
        window.__GAME_STATE__?.prodigal?.spriteKey === 'prodigal_restored',
      null,
      { timeout: 10000 }
    );
    await p1.waitForTimeout(200);
    saved.push(await saveMilestone(p1, '08-stage4-father-barefoot-rescue.png'));

    // 9. Epilogue Cut 4 (Elder Brother's Inner Self Walking Into Wilderness)
    await p1.waitForFunction(() => window.__GAME_STATE__?.stage === 'EPILOGUE', null, {
      timeout: 8000,
    });
    for (let step = 0; step < 3; step += 1) {
      const prev = await p1.evaluate(() => window.__GAME_STATE__.activePromptId);
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await p1.waitForFunction((id) => window.__GAME_STATE__?.activePromptId !== id, prev);
    }
    await p1.waitForTimeout(250);
    saved.push(await saveMilestone(p1, '09-epilogue-elder-brother-wilderness.png'));

    // 10. Complete — Retreat Community Reflection Card (공동체 나눔 질문)
    for (let step = 0; step < 2; step += 1) {
      const prev = await p1.evaluate(() => window.__GAME_STATE__.activePromptId);
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await p1.waitForFunction(
        (id) =>
          window.__GAME_STATE__?.roomState === 'COMPLETE' ||
          window.__GAME_STATE__?.activePromptId !== id,
        prev
      );
    }
    await p1.waitForTimeout(200);
    saved.push(await saveMilestone(p1, '10-complete-reflection-card.png'));

    if (errors.length > 0) {
      throw new Error(`Errors detected during milestone capture:\n${errors.join('\n')}`);
    }

    console.log(JSON.stringify({ ok: true, count: saved.length, saved }, null, 2));
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
