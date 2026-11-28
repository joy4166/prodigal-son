// scripts/capture-screenshots.mjs
// Phase V3-5 Canonical Milestone Screenshot Generator
// Captures 16 canonical v3.0 screenshots across Phone (390x844 & 360x660), iPad Portrait (768x1024),
// iPad Landscape (1024x768), and Projector Dashboard (1280x800 /?dashboard=1) into docs/screenshots/
// AND optional CLI target directory, using an isolated temporary leaderboard file while asserting
// 0 console/page/HTTP errors and 0px layout overflow across every scene.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { ARCADE_STAGES, computeStageRoleSchedule } from '../shared/constants.mjs';
import { createGameServer } from '../server/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_SCREENSHOTS_DIR = path.join(ROOT_DIR, 'docs', 'screenshots');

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

const extraOutDir = process.argv[2] ? path.resolve(process.argv[2]) : null;
fs.mkdirSync(DOCS_SCREENSHOTS_DIR, { recursive: true });
if (extraOutDir) fs.mkdirSync(extraOutDir, { recursive: true });

// Clean previous PNGs in docs/screenshots/ so only canonical v3.0 milestones remain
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbh-v35-shots-'));
  const tempLbPath = path.join(tmpDir, 'leaderboard.json');

  // Pre-seed 9 realistic church retreat cooperative records so our live 3P run takes #1!
  const seedEntries = Array.from({ length: 9 }, (_, i) => ({
    id: `seed-${i + 1}`,
    roomCode: `SR0${i + 1}`,
    teamName: `수련회소망${i + 1}조`,
    playerNicknames: ['다니엘', '에스더', '다윗', '한나'].slice(0, 4 - (i % 3)),
    playerCount: 4 - (i % 3),
    activePlayTimeMs: 495_000 + i * 24_300,
    totalElapsedMs: 610_000 + i * 30_000,
    totalHazardHits: 4 + i,
    completedAt: new Date(Date.now() - (9 - i) * 60_000).toISOString(),
  }));
  fs.writeFileSync(
    tempLbPath,
    JSON.stringify(
      {
        fastest: seedEntries,
        leastHits: [...seedEntries].sort((a, b) => a.totalHazardHits - b.totalHazardHits),
        totalClears: 9,
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );

  const srv = createGameServer({ port: 0, host: '127.0.0.1', leaderboardPath: tempLbPath });
  const port = await srv.listen(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const errors = [];
  const saved = [];

  try {
    const openTab = async (url = baseUrl, opts = VIEWPORTS.MOBILE_390, initFn = null) => {
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      if (initFn) await page.addInitScript(initFn);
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

    // Open Projector Dashboard subscriber early so it receives live updates
    const { page: pDash } = await openTab(`${baseUrl}/?dashboard=1`, VIEWPORTS.DASHBOARD_1280);

    // 1. Phone Lobby Entry (390x844): Way Back Home logo, teamName input & Hall of Fame button
    const roleSeed3p = 20260707;
    const { page: p1 } = await openTab(`${baseUrl}/?roleSeed=${roleSeed3p}`, VIEWPORTS.MOBILE_390);
    await p1.fill('#nickname-input', '요한');
    await p1.fill('#team-name-input', '은혜귀향1팀');
    await p1.waitForTimeout(180);
    saved.push(await saveMilestone(p1, '01-lobby-teamname-halloffame-390x844.png'));

    // 2. Compact Phone (360x660) 2-Tab Hall of Fame Modal with 9+ rows & 0px horizontal overflow
    const { ctx: c360Modal, page: p360Modal } = await openTab(baseUrl, VIEWPORTS.MOBILE_360);
    await p360Modal.click('#btn-open-leaderboard');
    await p360Modal.waitForFunction(() => window.__GAME_STATE__?.leaderboardModalOpen === true);
    await p360Modal.waitForTimeout(200);
    saved.push(await saveMilestone(p360Modal, '02-lobby-leaderboard-modal-360x660.png'));
    await c360Modal.close();

    // 3. 3P Cooperative Waiting Lobby (390x844): QR + single-row share buttons + Fisher-Yates STAGE_1_1 preview
    await p1.click('#btn-create-coop');
    await p1.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
    const roomCode = await p1.evaluate(() => window.__GAME_STATE__.roomCode);

    const { page: p2 } = await openTab(`${baseUrl}/?room=${roomCode}`, VIEWPORTS.MOBILE_390);
    await p2.fill('#nickname-input', '베드로');
    await p2.click('#btn-join-room');

    const { page: p3 } = await openTab(`${baseUrl}/?room=${roomCode}`, VIEWPORTS.MOBILE_390);
    await p3.fill('#nickname-input', '마리아');
    await p3.click('#btn-join-room');
    await p1.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 3);
    await p1.waitForTimeout(200);
    saved.push(await saveMilestone(p1, '03-lobby-coop-3p-qr-roles-390x844.png'));

    // 4. Prologue Cut 3 52-Coin Fountain Showcase (+ ₩ 100,000,000 유산 수령!!)
    const players3p = [p1, p2, p3];
    await p1.click('#btn-start-game');
    await Promise.all(
      players3p.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_0'))
    );
    for (const nextId of ['prologue_cut_1', 'prologue_accept']) {
      for (const pg of players3p) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players3p.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, nextId)
        )
      );
    }
    for (const pg of players3p) await pg.click('#btn-sync-confirm');
    await p1.waitForFunction(() => window.__GAME_STATE__?.phase === 'PROLOGUE_DEPOSIT_SHOWCASE');
    await p1.waitForTimeout(820);
    saved.push(await saveMilestone(p1, '04-prologue-cut3-coin-fountain-390x844.png'));

    // 5 & 6. Dedicated 2P iPad Portrait (768x1024) Split Thumb Pad + Tug-of-War & iPad Landscape (1024x768) 2-Col Gimmicks
    {
      const seedIpad = 20260305;
      const rowsIpad = computeStageRoleSchedule(2, seedIpad);
      const schedIpad = Object.fromEntries(ARCADE_STAGES.map((st, idx) => [st, rowsIpad[idx]]));
      const tugStage =
        ['STAGE_1_2', 'STAGE_1_1'].find((st) => {
          const p0L = schedIpad[st][0].includes('LEFT');
          const p0R = schedIpad[st][0].includes('RIGHT');
          return p0L !== p0R;
        }) || 'STAGE_1_2';

      const { ctx: cIpadP, page: pIpadP } = await openTab(
        `${baseUrl}/?debugStage=${tugStage}&roleSeed=${seedIpad}`,
        VIEWPORTS.IPAD_PORTRAIT
      );
      await pIpadP.fill('#nickname-input', '요한');
      await pIpadP.fill('#team-name-input', '은혜2');
      await pIpadP.click('#btn-create-coop');
      await pIpadP.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
      const codeIpad = await pIpadP.evaluate(() => window.__GAME_STATE__.roomCode);

      const { ctx: cIpadL, page: pIpadL } = await openTab(
        `${baseUrl}/?room=${codeIpad}`,
        VIEWPORTS.IPAD_LANDSCAPE,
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
      await pIpadL.fill('#nickname-input', '베드로');
      await pIpadL.click('#btn-join-room');
      await pIpadP.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 2);

      await pIpadP.click('#btn-start-game');
      await Promise.all([
        pIpadP.waitForFunction(() => window.__GAME_STATE__?.phase === 'STAGE_BRIEFING'),
        pIpadL.waitForFunction(() => window.__GAME_STATE__?.phase === 'STAGE_BRIEFING'),
      ]);
      await pIpadP.click('#btn-sync-confirm');
      await pIpadL.click('#btn-sync-confirm');
      await Promise.all([
        pIpadP.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'),
        pIpadL.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING'),
      ]);

      const roomIpad = srv.roomManager.rooms.get(codeIpad);
      // Position near bouncer_guard + timed_gate in STAGE_1_2 for rich gimmick visibility!
      const guard = roomIpad.sim.entities.find((e) => e.type === 'bouncer_guard' && !e.hidden);
      const tGate = roomIpad.sim.entities.find((e) => e.type === 'timed_gate');
      if (tGate) {
        tGate.openRemainingSec = 5.4;
      }
      if (guard) {
        guard.facing = 'right';
        guard.visionAngleRad = 0;
        roomIpad.sim.prodigal.x = guard.x + 56;
        roomIpad.sim.prodigal.y = guard.y + 4;
      }

      const leftPage = schedIpad[tugStage][0].includes('LEFT') ? pIpadP : pIpadL;
      const rightPage = leftPage === pIpadP ? pIpadL : pIpadP;
      await leftPage.keyboard.down('ArrowLeft');
      await rightPage.keyboard.down('ArrowRight');
      await pIpadP.waitForFunction(
        () =>
          window.__GAME_STATE__?.prodigal?.tugOfWar?.x === true &&
          document.querySelectorAll('#teammate-input-strip .is-conflict').length >= 2
      );
      await pIpadP.waitForTimeout(220);

      saved.push(await saveMilestone(pIpadP, '05-ipad-portrait-768x1024-splitpad-tugofwar.png'));
      saved.push(await saveMilestone(pIpadL, '06-ipad-landscape-1024x768-2col-stealth-gate.png'));

      await leftPage.keyboard.up('ArrowLeft');
      await rightPage.keyboard.up('ArrowRight');
      await cIpadP.close();
      await cIpadL.close();
    }

    // Resume official 3P journey from Prologue Cut 4 -> all 8 sub-stages!
    await Promise.all(
      players3p.map((pg) =>
        pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'prologue_cut_3', null, {
          timeout: 6000,
        })
      )
    );
    for (const pg of players3p) await pg.click('#btn-sync-confirm');

    const room = srv.roomManager.rooms.get(roomCode);
    const confirmBriefing = async (st) => {
      await Promise.all(
        players3p.map((pg) =>
          pg.waitForFunction(
            (target) => window.__GAME_STATE__?.stage === target && window.__GAME_STATE__?.phase === 'STAGE_BRIEFING',
            st
          )
        )
      );
      for (const pg of players3p) await pg.click('#btn-sync-confirm');
      await Promise.all(players3p.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING')));
    };

    // Clear STAGE_1_1 naturally (accumulate realistic activePlayTimeMs ~ 412s across run)
    await confirmBriefing('STAGE_1_1');
    stepSimSeconds(room.sim, 48.0);
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // 7. Stage 1-2 Golden Throne Beat 3 Theater Spotlight & Cutscene-Locked D-Pad
    await confirmBriefing('STAGE_1_2');
    stepSimSeconds(room.sim, 52.0);
    const throne = room.sim.entities.find((e) => e.type === 'throne');
    room.sim.prodigal.x = throne ? throne.x : room.sim.goal.x;
    room.sim.prodigal.y = Math.min(134, room.sim.goal.y);
    stepSimSeconds(room.sim, 5.6);
    await p1.waitForFunction(
      () => window.__GAME_STATE__?.phase === 'BANKRUPTCY_CLIMAX' && window.__GAME_STATE__?.climaxBeat === 3
    );
    await p1.waitForTimeout(220);
    saved.push(await saveMilestone(p1, '07-stage1-2-throne-spotlight-390x844.png'));
    stepSimSeconds(room.sim, 4.3);

    // 8. Stage 2-1 Loop-Safe Carob Corridor, Mid-Air PIG_LAUNCH & Pursuer Creditor Torch
    await confirmBriefing('STAGE_2_1');
    stepSimSeconds(room.sim, 46.0);
    const pig = room.sim.entities.find((e) => e.type === 'pig' && !e.hidden);
    if (pig) {
      pig.behavior = 'static';
      pig.x = 616;
      pig.y = 668;
      room.sim.prodigal.invuln = 0;
      room.sim.prodigal.x = 606;
      room.sim.prodigal.y = 668;
      stepSimSeconds(room.sim, 0.24);
      await p2.waitForFunction(() => (window.__GAME_STATE__?.prodigal?.z ?? 0) > 10);
    }
    await p2.waitForTimeout(120);
    saved.push(await saveMilestone(p2, '08-stage2-1-carob-loop-pig-launch-390x844.png'));
    stepSimSeconds(room.sim, 1.0);
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // 9. Stage 2-2 Waving Father + Mirage House Climax
    await confirmBriefing('STAGE_2_2');
    stepSimSeconds(room.sim, 54.0);
    const fatherWave = room.sim.entities.find((e) => e.type === 'father');
    room.sim.prodigal.x = fatherWave ? fatherWave.x : room.sim.goal.x;
    room.sim.prodigal.y = fatherWave ? fatherWave.y + 16 : room.sim.goal.y;
    room.sim.step(1 / 30);
    await p1.waitForFunction(() => window.__GAME_STATE__?.phase === 'STAGE2_MIRAGE_CLIMAX');
    await p1.waitForTimeout(220);
    saved.push(await saveMilestone(p1, '09-stage2-2-waving-father-mirage-390x844.png'));
    stepSimSeconds(room.sim, 2.0);
    await Promise.all(
      players3p.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage2_repent'))
    );
    for (const pg of players3p) await pg.click('#btn-sync-confirm');

    // 10. Stage 3-1 Sand Whirlwind 16fps Airlift + 24x24 Etched Dropzones + Wall Cacti
    await confirmBriefing('STAGE_3_1');
    // Hold in sheltered spawn alcove while advancing play clock so no stale cactus popup overlaps
    for (let s = 0; s < 50; s += 1) {
      room.sim.prodigal.x = room.sim.spawn.x;
      room.sim.prodigal.y = room.sim.spawn.y;
      stepSimSeconds(room.sim, 1.0);
    }
    await p3.waitForTimeout(950);
    const ww = room.sim.entities.find((e) => e.type === 'sand_whirlwind');
    const dz = room.sim.whirlwindDropZones?.[1] || room.sim.whirlwindDropZones?.[0];
    if (ww) {
      ww.phaseElapsed = 1.0; // active phase
      if (dz) {
        ww.x = dz.x + 48;
        ww.y = dz.y + 24;
      }
      room.sim.prodigal.invuln = 0;
      room.sim.prodigal.x = ww.x;
      room.sim.prodigal.y = ww.y;
      stepSimSeconds(room.sim, 0.36); // mid-air z ~ 52px!
      await p3.waitForFunction(() => (window.__GAME_STATE__?.prodigal?.z ?? 0) > 20);
    }
    await p3.waitForTimeout(120);
    saved.push(await saveMilestone(p3, '10-stage3-1-whirlwind-dropzones-cacti-390x844.png'));
    stepSimSeconds(room.sim, 1.2);
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // Clear STAGE_3_2 naturally
    await confirmBriefing('STAGE_3_2');
    stepSimSeconds(room.sim, 52.0);
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);
    await Promise.all(
      players3p.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage3_repent'))
    );
    for (const pg of players3p) await pg.click('#btn-sync-confirm');

    // 11. Dedicated 4P Compact Phone (360x660) Stage 4-1 Guilt Vignette, Memory Lantern & Kneel Mash Affordance
    {
      const { ctx: c360Host, page: p360Host } = await openTab(
        `${baseUrl}/?debugStage=STAGE_4_1`,
        VIEWPORTS.MOBILE_360
      );
      await p360Host.fill('#nickname-input', '돌아온탕자님');
      await p360Host.fill('#team-name-input', '소망청년4인조');
      await p360Host.click('#btn-create-coop');
      await p360Host.waitForFunction(() => Boolean(window.__GAME_STATE__?.roomCode));
      const code360 = await p360Host.evaluate(() => window.__GAME_STATE__.roomCode);
      const subs = [];
      for (const n of ['베드로사도님', '요한형제님', '마리아자매님']) {
        const sub = await openTab(`${baseUrl}/?room=${code360}`, VIEWPORTS.MOBILE_390);
        await sub.page.fill('#nickname-input', n);
        await sub.page.click('#btn-join-room');
        subs.push(sub);
      }
      await p360Host.waitForFunction(() => window.__GAME_STATE__?.connectedCount === 4);
      await p360Host.click('#btn-start-game');
      await p360Host.waitForFunction(() => window.__GAME_STATE__?.phase === 'STAGE_BRIEFING');
      for (const pg of [p360Host, ...subs.map((s) => s.page)]) await pg.click('#btn-sync-confirm');
      await p360Host.waitForFunction(() => window.__GAME_STATE__?.phase === 'PLAYING');

      const r360 = srv.roomManager.rooms.get(code360);
      const lantern = r360.sim.entities.find((e) => e.type === 'memory_lantern');
      if (lantern) {
        r360.sim.prodigal.x = lantern.x + 58;
        r360.sim.prodigal.y = lantern.y + 8;
      }
      r360.sim.stats.guilt = 100;
      r360.sim.guiltKneelSec = 1.35;
      r360.sim.prodigal.stunned = true;
      r360.sim.step(1 / 30);
      await p360Host.waitForFunction(
        () => document.getElementById('touch-pad-container')?.classList.contains('is-kneel-mash') === true
      );
      await p360Host.waitForTimeout(180);
      saved.push(await saveMilestone(p360Host, '11-stage4-1-guilt-lantern-kneel-360x660.png'));
      await c360Host.close();
      await Promise.all(subs.map((s) => s.ctx.close()));
    }

    // Clear STAGE_4_1 naturally in official 3P run
    await confirmBriefing('STAGE_4_1');
    stepSimSeconds(room.sim, 54.0);
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // 12, 13, 14. Stage 4-2 3-Act Climax: 96-Shadow Blackout -> 56px Golden Path Cleave -> Stepped Dawn Embrace
    await confirmBriefing('STAGE_4_2');
    stepSimSeconds(room.sim, 56.0);
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = 244;
    stepSimSeconds(room.sim, 2.45);
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'ENCIRCLEMENT_STUN' &&
        (window.__GAME_STATE__?.climaxShadowCount ?? 0) >= 70 &&
        document.querySelectorAll('#guilt-tags-layer .guilt-tag-pill:not([hidden])').length >= 6
    );
    await p2.waitForTimeout(200);
    saved.push(await saveMilestone(p2, '12-stage4-2-96shadows-blackout-390x844.png'));

    // Act 2: GRACE_PATH_CLEAVE (56px vertical Golden Path highway & barefoot Father sprinting)
    stepSimSeconds(room.sim, 4.5);
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'FATHER_RESCUE' &&
        window.__GAME_STATE__?.gracePath?.width === 56
    );
    await p2.waitForTimeout(160);
    saved.push(await saveMilestone(p2, '13-stage4-2-golden-path-cleave-390x844.png'));

    // Act 3: DAWN_EMBRACE (stepped 4px rose-gold dawn wave beneath embracing Father & Prodigal)
    stepSimSeconds(room.sim, 4.0);
    await p2.waitForFunction(() => {
      const p = window.__GAME_STATE__?.dawnWaveProgress ?? 0;
      return p > 0.15 && p < 0.95;
    });
    await p2.waitForTimeout(140);
    saved.push(await saveMilestone(p2, '14-stage4-2-dawn-embrace-390x844.png'));

    // Complete 12.0s Restoration -> Epilogue 4 cuts -> Official Dual Leaderboard #1!
    stepSimSeconds(room.sim, 15.5);
    await Promise.all(
      players3p.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.stage === 'EPILOGUE'))
    );
    for (const nextId of ['epilogue_cut_1', 'epilogue_cut_2', 'epilogue_complete']) {
      for (const pg of players3p) await pg.click('#btn-sync-confirm');
      await Promise.all(
        players3p.map((pg) =>
          pg.waitForFunction((target) => window.__GAME_STATE__?.activePromptId === target, nextId)
        )
      );
    }
    for (const pg of players3p) await pg.click('#btn-sync-confirm');

    // 15. Serene Starry Ending at 3.8s READY with 2-Line Rank Summary Pill (#1 Fastest & #1 Least Hits)
    await p1.waitForFunction(() => window.__GAME_STATE__?.endingPhase === 'READY', null, {
      timeout: 6500,
    });
    await p1.waitForTimeout(650); // Wait past 550ms CSS fade-in so pill & buttons are at opacity 1.0!
    saved.push(await saveMilestone(p1, '15-ending-starry-rank-summary-390x844.png'));

    // 16. Projector Dashboard (1280x800 /?dashboard=1) populated with 10 live Top-10 rows & #1 highlight!
    await pDash.waitForFunction(
      () => document.getElementById('dash-fastest-tbody')?.innerText.includes('은혜귀향1팀')
    );
    await pDash.waitForTimeout(220);
    saved.push(await saveMilestone(pDash, '16-projector-dashboard-1280x800.png'));

    if (errors.length > 0) {
      throw new Error(`Errors detected during milestone capture:\n${errors.join('\n')}`);
    }

    console.log(JSON.stringify({ ok: true, count: saved.length, saved }, null, 2));
  } finally {
    await browser.close();
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
