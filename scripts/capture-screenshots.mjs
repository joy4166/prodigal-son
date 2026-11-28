// scripts/capture-screenshots.mjs
// Phase V2-5 Canonical Milestone Screenshot Generator (Mobile Portrait 390x844 @2x)
// Captures 14 v2.1 milestone screenshots into docs/screenshots/ AND optional CLI target directory,
// while verifying zero console/page/HTTP errors and zero layout overflow across every scene.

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

// Clean previous PNGs in docs/screenshots/ so only canonical v2.1 milestones remain
for (const oldFile of fs.readdirSync(DOCS_SCREENSHOTS_DIR)) {
  if (oldFile.endsWith('.png')) {
    fs.unlinkSync(path.join(DOCS_SCREENSHOTS_DIR, oldFile));
  }
}

function stepSimSeconds(sim, seconds, dt = 1 / 30) {
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i += 1) {
    sim.step(dt);
  }
}

async function assertZeroOverflow(page, label) {
  const m = await page.evaluate(() => ({
    docScrollH: document.documentElement.scrollHeight,
    winH: window.innerHeight,
    docScrollW: document.documentElement.scrollWidth,
    winW: window.innerWidth,
  }));
  if (m.docScrollH > m.winH || m.docScrollW > m.winW) {
    throw new Error(
      `Layout overflow on ${label}: scroll=${m.docScrollW}x${m.docScrollH} vs viewport=${m.winW}x${m.winH}`
    );
  }
}

async function saveMilestone(page, filename) {
  await assertZeroOverflow(page, filename);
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

    // 1. Lobby Entry featuring handcrafted Way Back Home pixel logo
    const { page: p1 } = await openPlayer();
    await p1.waitForTimeout(200);
    saved.push(await saveMilestone(p1, '01-lobby-way-back-home-logo.png'));

    // 2. 3-Player Cooperative Waiting Lobby (QR + Stage 1-1 Role Badges)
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
    saved.push(await saveMilestone(p1, '02-lobby-coop-3p-qr.png'));

    // 3. Prologue Cut 3 Interactive Glowing Pouch Aura & [아버지의 유산 두 손으로 받기]
    const players = [p1, p2, p3];
    await p1.click('#btn-start-game');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_0'))
    );
    for (const nextId of ['prologue_cut_1', 'prologue_accept']) {
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, nextId)
        )
      );
    }
    await p2.click('#btn-sync-confirm'); // Show live 1/3 ready pill on Cut 3
    await p1.waitForFunction(() => window.__GAME_STATE__?.confirmedSlots?.length === 1);
    await p1.waitForTimeout(260);
    saved.push(await saveMilestone(p1, '03-prologue-cut3-pouch-aura.png'));

    // 4. Prologue Cut 3 52-Coin Spinning Fountain & + ₩ 100,000,000 유산 수령!!
    await p1.click('#btn-sync-confirm');
    await p3.click('#btn-sync-confirm');
    await p1.waitForFunction(() => window.__GAME_STATE__?.phase === 'PROLOGUE_DEPOSIT_SHOWCASE');
    await p1.waitForTimeout(850); // Capture mid-fountain peak with rolling HUD wealth!
    saved.push(await saveMilestone(p1, '04-prologue-cut3-coin-fountain.png'));

    // 5. Stage 1-1 Pre-Stage Mission Briefing Card (Pixel UI Icons + 1/3 Ready Check)
    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_3', null, {
          timeout: 6000,
        })
      )
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) =>
        pg.waitForFunction(
          () =>
            window.__GAME_STATE__?.stage === 'STAGE_1_1' &&
            window.__GAME_STATE__?.phase === 'STAGE_BRIEFING' &&
            window.__GAME_STATE__?.assetsReady === true
        )
      )
    );
    await p1.click('#btn-sync-confirm');
    await p1.waitForFunction(() => window.__GAME_STATE__?.confirmedSlots?.length === 1);
    await p1.waitForTimeout(220);
    saved.push(await saveMilestone(p1, '05-stage1-1-mission-briefing.png'));

    // 6. Stage 1-1 Pulsing Temptation Rings, Leech Friend & Edge Waypoint Compass
    await p2.click('#btn-sync-confirm');
    await p3.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    await p1.waitForTimeout(320);
    saved.push(await saveMilestone(p1, '06-stage1-1-leech-rings-compass.png'));

    const room = srv.roomManager.rooms.get(roomCode);

    // 7. Stage 1-2 Golden Throne Beat 3 Theater Spotlight Lament & Cutscene-Locked D-Pad
    room.sim.enterStage('STAGE_1_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_1_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    room.sim.prodigal.x = 384;
    room.sim.prodigal.y = 134;
    stepSimSeconds(room.sim, 5.6); // Beat 3 (SPOTLIGHT_ISOLATE)
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'BANKRUPTCY_CLIMAX' &&
        window.__GAME_STATE__?.climaxBeat === 3
    );
    await p2.waitForTimeout(220);
    saved.push(await saveMilestone(p2, '07-stage1-2-throne-spotlight.png'));

    // 8. Stage 2-1 Mid-Air Parabolic PIG_LAUNCH & Pursuer Creditor Torch Glow
    room.sim.enterStage('STAGE_2_1');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2_1'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    stepSimSeconds(room.sim, 2.65); // Spawns pursuer_creditor with torch glow
    const pig = room.sim.entities.find((e) => e.type === 'pig' && !e.hidden);
    pig.behavior = 'static';
    pig.x = 616;
    pig.y = 668;
    room.sim.prodigal.invuln = 0;
    room.sim.prodigal.x = 606;
    room.sim.prodigal.y = 668;
    stepSimSeconds(room.sim, 0.24); // Peak of 64px parabolic PIG_LAUNCH arc (z ~ 21px)!
    await p3.waitForFunction(() => (window.__GAME_STATE__?.prodigal?.z ?? 0) > 12);
    await p3.waitForTimeout(80);
    saved.push(await saveMilestone(p3, '08-stage2-1-pig-launch-pursuer.png'));

    // 9. Stage 2-2 Waving Father + Mirage House Ridge Climax
    room.sim.enterStage('STAGE_2_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_2_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    room.sim.prodigal.x = 384;
    room.sim.prodigal.y = 132;
    room.sim.step(1 / 30);
    await p1.waitForFunction(() => window.__GAME_STATE__?.phase === 'STAGE2_MIRAGE_CLIMAX');
    await p1.waitForTimeout(220);
    saved.push(await saveMilestone(p1, '09-stage2-2-waving-father-mirage.png'));

    // 10. Stage 3-2 62 px/s Sandstorm Warning, Cactus & Off-Axis Nostalgia Oasis Mirage
    room.sim.enterStage('STAGE_3_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_3_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    const mirageSmile = room.sim.entities.find((e) => e.type === 'mirage_smile') ||
      room.sim.entities.find((e) => e.type === 'mirage_room');
    room.sim.prodigal.x = mirageSmile.x;
    room.sim.prodigal.y = mirageSmile.y + 56;
    room.sim.windCycleElapsed = 4.05; // Trigger 1.2s pre-shift warning badge
    room.sim.step(1 / 30);
    await p3.waitForFunction(() => Boolean(window.__GAME_STATE__?.stats?.windWarnDir));
    await p3.waitForTimeout(240);
    saved.push(await saveMilestone(p3, '10-stage3-2-sandstorm-cactus-mirage.png'));

    // 11. Stage 4-2 360° 40-Shadow Horde & Crisp High-DPI Guilt Tags
    room.sim.enterStage('STAGE_4_2');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'STAGE_4_2'))
    );
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'))
    );
    room.sim.prodigal.x = 384;
    room.sim.prodigal.y = 248;
    stepSimSeconds(room.sim, 2.35);
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'ENCIRCLEMENT_STUN' &&
        document.querySelectorAll('#guilt-tags-layer .guilt-tag-pill:not([hidden])').length >= 6
    );
    await p2.waitForTimeout(220);
    saved.push(await saveMilestone(p2, '11-stage4-2-40shadow-guilt-tags.png'));

    // 12. Stage 4-2 Barefoot Father Embrace & Triple Golden Shockwaves
    stepSimSeconds(room.sim, 8.5); // 5.8s encirclement + 3.0s sprint + 0.4s freeze + 1.65s triple shockwave!
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'FATHER_RESCUE' &&
        (window.__GAME_STATE__?.shockwavesCount ?? 0) >= 2
    );
    await p2.waitForTimeout(160);
    saved.push(await saveMilestone(p2, '12-stage4-2-father-triple-shockwave.png'));

    // 13. Epilogue Cut 4 (Elder Brother Outside the Feast & [엔딩으로])
    stepSimSeconds(room.sim, 15.0);
    await Promise.all(
      players.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'EPILOGUE'))
    );
    for (const nextId of ['epilogue_cut_1', 'epilogue_cut_2', 'epilogue_complete']) {
      for (const pg of players) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, nextId)
        )
      );
    }
    await p1.waitForTimeout(260);
    saved.push(await saveMilestone(p1, '13-epilogue-cut4-elder-brother.png'));

    // 14. Minimalist Starry "Way Back Home" Ending (Ready State with Poetic Closing Lines)
    for (const pg of players) await pg.click('#btn-sync-confirm');
    await p1.waitForFunction(() => window.__GAME_STATE__?.endingPhase === 'READY', null, {
      timeout: 6500,
    });
    await p1.waitForTimeout(250);
    saved.push(await saveMilestone(p1, '14-ending-way-back-home-starry.png'));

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
