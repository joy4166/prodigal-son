// scripts/capture-screenshots.mjs
// v4.1 Canonical Milestone Screenshot Generator
// Captures 16 canonical v4.1 screenshots across Phone (390x844 & 360x660), iPad Portrait (768x1024),
// iPad Landscape (1024x768), and Projector Dashboard (1280x800 /?dashboard=1) into docs/screenshots/
// AND optional CLI target directory, using an isolated temporary leaderboard file while asserting
// 0 console/page/HTTP errors and 0px document & widget overflow across every scene.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { ARCADE_STAGES, STAGE_CONFIG, computeStageRoleSchedule } from '../shared/constants.mjs';
import { createGameServer } from '../server/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_SCREENSHOTS_DIR = path.join(ROOT_DIR, 'docs', 'screenshots');

const BROWSER_CANDIDATES = [
  process.env.PLAYWRIGHT_CHROME_PATH,
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

async function launchChromiumBrowser() {
  for (const executablePath of BROWSER_CANDIDATES) {
    if (fs.existsSync(executablePath)) {
      return chromium.launch({ executablePath, headless: true });
    }
  }
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      // Try next browser channel
    }
  }
  return chromium.launch({ headless: true });
}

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

// Clean previous PNGs in docs/screenshots/ so only canonical v4.1 milestones remain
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

function stepSimUntil(sim, predicate, maxSec = 10, dt = 1 / 30) {
  const maxTicks = Math.ceil(maxSec / dt);
  for (let i = 0; i < maxTicks; i += 1) {
    if (predicate(sim)) return true;
    sim.step(dt);
  }
  if (predicate(sim)) return true;
  throw new Error(`stepSimUntil timed out after ${maxSec}s (stage=${sim.stage}, phase=${sim.phase})`);
}

async function assertZeroOverflow(page, label) {
  const m = await page.evaluate(() => {
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const docScrollW = document.documentElement.scrollWidth;
    const docScrollH = document.documentElement.scrollHeight;

    const isVisible = (el) => {
      if (!el || el.closest('[hidden]') || el.closest('dialog:not([open])')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const widgetSelectors = [
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden])',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) .brand-header',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #lobby-logo-img',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) .game-title',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #entry-home-hub > button',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) .entry-secondary-row > button',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #entry-sub-header',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #btn-entry-back',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #entry-sub-title',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #invite-callout',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #nickname-input',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #team-name-input',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #room-code-input',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #btn-create-coop',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) #btn-join-room',
      '#screen-lobby:not([hidden]) #lobby-entry-panel:not([hidden]) .coop-rule-tip',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden])',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) .room-share-box',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #room-qr-box',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #lobby-team-name',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #lobby-room-code',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #btn-copy-invite',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #btn-wait-leaderboard',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #btn-leave-lobby',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #lobby-count-badge',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #lobby-slot-list',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) .slot-item',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #lobby-status-hint',
      '#screen-lobby:not([hidden]) #lobby-wait-panel:not([hidden]) #btn-start-game',
      '#screen-game:not([hidden]) .nds-top-hud',
      '#screen-game:not([hidden]) #hud-team-badge',
      '#screen-game:not([hidden]) #hud-stage-title',
      '#screen-game:not([hidden]) #hud-goal-banner',
      '#screen-game:not([hidden]) #hud-primary-stat',
      '#screen-game:not([hidden]) #hud-meter-wrap',
      '#screen-game:not([hidden]) #hud-secondary-stat',
      '#screen-game:not([hidden]) #btn-mute-toggle',
      '#screen-game:not([hidden]) #btn-game-leave',
      '#screen-game:not([hidden]) .nds-upper-screen',
      '#screen-game:not([hidden]) #canvas-bezel',
      '#screen-game:not([hidden]) #game-canvas',
      '#screen-game:not([hidden]) #fx-overlay-layer',
      '#screen-game:not([hidden]) #stage-briefing-overlay',
      '#screen-game:not([hidden]) #briefing-role-status',
      '#screen-game:not([hidden]) #briefing-stage-title',
      '#screen-game:not([hidden]) .briefing-role-bar',
      '#screen-game:not([hidden]) #briefing-my-arrows',
      '#screen-game:not([hidden]) .briefing-arrow-chip',
      '#screen-game:not([hidden]) #briefing-objective',
      '#screen-game:not([hidden]) #briefing-warning',
      '#screen-game:not([hidden]) #world-speech-bubble',
      '#screen-game:not([hidden]) #guilt-tags-layer .guilt-tag-pill',
      '#screen-game:not([hidden]) #world-popups-layer .world-popup-pill',
      '#screen-game:not([hidden]) #narrative-dock',
      '#screen-game:not([hidden]) .nds-lower-screen',
      '#screen-game:not([hidden]) .team-compass-bar',
      '#screen-game:not([hidden]) #my-role-summary',
      '#screen-game:not([hidden]) .compass-leds',
      '#screen-game:not([hidden]) #gamepad-status-pill',
      '#screen-game:not([hidden]) #team-online-pill',
      '#screen-game:not([hidden]) #teammate-input-strip',
      '#screen-game:not([hidden]) .teammate-badge',
      '#screen-game:not([hidden]) #touch-pad-container',
      '#screen-game:not([hidden]) .dir-pad-btn',
      '#screen-game:not([hidden]) #dpad-split-left',
      '#screen-game:not([hidden]) #dpad-split-right',
      '#screen-game:not([hidden]) #sync-prompt-panel',
      '#screen-game:not([hidden]) #sync-prompt-hint',
      '#screen-game:not([hidden]) #sync-count-badge',
      '#screen-game:not([hidden]) #sync-slot-checks',
      '#screen-game:not([hidden]) #btn-sync-confirm',
      '#screen-complete:not([hidden]) #ending-sky-canvas',
      '#screen-complete:not([hidden]) #ending-logo-img',
      '#screen-complete:not([hidden]) #ending-closing-lines',
      '#screen-complete:not([hidden]) #ending-summary-pill',
      '#screen-complete:not([hidden]) #ending-footer',
      '#screen-complete:not([hidden]) #btn-ending-leaderboard',
      '#screen-complete:not([hidden]) #btn-return-title',
      '#screen-dashboard:not([hidden]) .dashboard-header',
      '#screen-dashboard:not([hidden]) .dashboard-logo-img',
      '#screen-dashboard:not([hidden]) .dashboard-title',
      '#screen-dashboard:not([hidden]) #dash-total-clears',
      '#screen-dashboard:not([hidden]) #dash-status-pill',
      '#screen-dashboard:not([hidden]) #dash-updated-at',
      '#screen-dashboard:not([hidden]) .dashboard-boards-grid',
      '#screen-dashboard:not([hidden]) .lb-board-card',
      '#screen-dashboard:not([hidden]) .table-wrapper',
      '#leaderboard-dialog[open]',
      '#leaderboard-dialog[open] .lb-modal-inner',
      '#leaderboard-dialog[open] .lb-modal-header',
      '#leaderboard-dialog[open] #btn-close-leaderboard',
      '#leaderboard-dialog[open] #lb-modal-tabs',
      '#leaderboard-dialog[open] .lb-tab-btn',
      '#leaderboard-dialog[open] #lb-modal-boards',
      '#leaderboard-dialog[open] .lb-modal-section',
      '#leaderboard-dialog[open] .table-wrapper',
    ];

    const outOfBounds = [];
    const seen = new Set();
    for (const sel of widgetSelectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (!isVisible(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < -0.5 || r.right > winW + 0.5 || r.top < -0.5 || r.bottom > winH + 0.5) {
          outOfBounds.push(
            `${sel} (${el.id || el.className}) rect=[${r.left.toFixed(1)},${r.top.toFixed(1)},${r.right.toFixed(1)},${r.bottom.toFixed(1)}] vs ${winW}x${winH}`
          );
        }
      }
    }

    const internalScrollChecks = [
      '#lobby-entry-panel',
      '#lobby-wait-panel',
      '.nds-top-hud',
      '#hud-stage-title',
      '#hud-goal-banner',
      '#hud-stat-label',
      '#hud-secondary-stat',
      '#stage-briefing-overlay',
      '#narrative-dock',
      '.nds-lower-screen',
      '#my-role-summary',
      '#teammate-input-strip',
      '#sync-prompt-panel',
      '#screen-complete',
      '#screen-dashboard',
      '.dashboard-header',
      '.lb-board-card',
      '.lb-modal-header',
    ];
    const internalOverflows = [];
    for (const sel of internalScrollChecks) {
      for (const el of document.querySelectorAll(sel)) {
        if (!isVisible(el)) continue;
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
          internalOverflows.push(
            `${sel} scroll=${el.scrollWidth}x${el.scrollHeight} > client=${el.clientWidth}x${el.clientHeight}`
          );
        }
      }
    }
    for (const sel of [
      '#leaderboard-dialog[open] .table-wrapper',
      '#screen-dashboard:not([hidden]) .table-wrapper',
      '#leaderboard-dialog[open] #lb-modal-boards',
    ]) {
      for (const el of document.querySelectorAll(sel)) {
        if (!isVisible(el)) continue;
        if (el.scrollWidth > el.clientWidth + 1) {
          internalOverflows.push(`${sel} horiz scrollW=${el.scrollWidth} > clientW=${el.clientWidth}`);
        }
      }
    }

    return { docScrollH, winH, docScrollW, winW, outOfBounds, internalOverflows };
  });
  if (
    m.docScrollH > m.winH ||
    m.docScrollW > m.winW ||
    m.outOfBounds.length > 0 ||
    m.internalOverflows.length > 0
  ) {
    throw new Error(
      `Layout overflow on ${label}: scroll=${m.docScrollW}x${m.docScrollH} vs viewport=${m.winW}x${m.winH}` +
        (m.outOfBounds.length ? `; outOfBounds=${m.outOfBounds.join(' | ')}` : '') +
        (m.internalOverflows.length ? `; internal=${m.internalOverflows.join(' | ')}` : '')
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

  const browser = await launchChromiumBrowser();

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

    // 1. Phone Lobby Entry (390x844): Progressive v4.0 Zero-Reading 4-Mode Home Hub
    const roleSeed3p = 20260707;
    const { page: p1 } = await openTab(`${baseUrl}/?roleSeed=${roleSeed3p}`, VIEWPORTS.MOBILE_390);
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
    await p1.click('#btn-mode-create');
    await p1.fill('#nickname-input', '요한');
    await p1.fill('#team-name-input', '은혜귀향1팀');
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
    await p1.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'PROLOGUE_DEPOSIT_SHOWCASE' &&
        window.__GAME_STATE__?.overlayCoinCount === 52 &&
        Boolean(window.__GAME_STATE__?.overlayCoinBounds) &&
        document.getElementById('fx-overlay-layer')?.hidden === false
    );
    await p1.waitForFunction(() => {
      const bezelTop = document.getElementById('canvas-bezel')?.getBoundingClientRect().top ?? 0;
      const bounds = window.__GAME_STATE__?.overlayCoinBounds;
      return bounds && bounds.minY < bezelTop;
    });
    await p1.waitForTimeout(160);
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
      await pIpadP.click('#btn-mode-create');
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
      // Position near bouncer_guard + timed_gate showcasing vision cone, stealth & 2-col full-height dock (always-on footsteps OFF!)
      const guard = roomIpad.sim.entities.find((e) => e.type === 'bouncer_guard' && !e.hidden);
      const tGate = roomIpad.sim.entities.find((e) => e.type === 'timed_gate' && !e.hidden);
      if (guard) {
        roomIpad.sim.prodigal.x = guard.x + 36;
        roomIpad.sim.prodigal.y = guard.y + 12;
      } else if (tGate) {
        roomIpad.sim.prodigal.x = tGate.x;
        roomIpad.sim.prodigal.y = tGate.y + 36;
      }
      stepSimSeconds(roomIpad.sim, 0.2);
      await pIpadL.waitForFunction(() => (window.__GAME_STATE__?.footstepCount ?? 0) === 0);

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
    room.sim.activePlayTimeMs += 48_000;
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // 7. Stage 1-2 Pre-Throne Debt + Golden Throne Beat 3 Theater Spotlight & Cutscene-Locked D-Pad
    await confirmBriefing('STAGE_1_2');
    room.sim.activePlayTimeMs += 52_000;
    const funnels = room.sim.entities.filter((e) => e.funnel === true);
    for (const st of funnels) {
      room.sim.prodigal.invuln = 0;
      room.sim.prodigal.staggerSec = 0;
      room.sim.prodigal.x = st.x;
      room.sim.prodigal.y = st.y;
      room.sim.step(1 / 30);
      stepSimSeconds(room.sim, STAGE_CONFIG.STAGE_1.BILL_BOMB_DELAY_SEC + 0.15);
    }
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

    // 8. Stage 2-1 Loop-Safe Pigpen Carobs, Mid-Air PIG_LAUNCH & 74 px/s Pursuer Creditor
    await confirmBriefing('STAGE_2_1');
    room.sim.activePlayTimeMs += 46_000;
    stepSimSeconds(room.sim, 2.0); // Allow 1.7s pursuer_creditor spawn without 46s idle starvation/retry inflation
    const pig = room.sim.entities.find((e) => e.type === 'pig' && !e.hidden);
    if (pig) {
      pig.behavior = 'static';
      room.sim.stats.hunger = 78;
      room.sim.prodigal.invuln = 0;
      room.sim.prodigal.staggerSec = 0;
      room.sim.prodigal.x = pig.x - 8;
      room.sim.prodigal.y = pig.y;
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
    room.sim.activePlayTimeMs += 54_000;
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

    // 10. Stage 3-1 Dual-Wall Cactus Belts, Sand Whirlwind & Drop Zone
    await confirmBriefing('STAGE_3_1');
    room.sim.activePlayTimeMs += 50_000;
    const dropA = room.sim.mapData?.whirlwindDropZones?.[0];
    const whirl1 = room.sim.entities.find((e) => e.type === 'sand_whirlwind' && !e.hidden);
    if (dropA) {
      room.sim.prodigal.x = dropA.x;
      room.sim.prodigal.y = dropA.y;
    } else if (whirl1) {
      room.sim.prodigal.x = whirl1.x + 20;
      room.sim.prodigal.y = whirl1.y;
    }
    stepSimSeconds(room.sim, 0.6);
    await p3.waitForFunction(() => (window.__GAME_STATE__?.footstepCount ?? 0) === 0);
    await p3.waitForTimeout(240);
    saved.push(await saveMilestone(p3, '10-stage3-1-whirlwind-dropzones-cacti-390x844.png'));
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // Clear STAGE_3_2 naturally
    await confirmBriefing('STAGE_3_2');
    room.sim.activePlayTimeMs += 52_000;
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);
    await Promise.all(
      players3p.map((pg) => pg.waitForFunction(() => window.__GAME_STATE__?.activePromptId === 'stage3_repent'))
    );
    for (const pg of players3p) await pg.click('#btn-sync-confirm');

    // 11. Dedicated 4P Compact Phone (360x660) Stage 4-1 Guilt Echoes & Kneel Mash Affordance (Zero memory_lantern)
    {
      const { ctx: c360Host, page: p360Host } = await openTab(
        `${baseUrl}/?debugStage=STAGE_4_1`,
        VIEWPORTS.MOBILE_360
      );
      await p360Host.click('#btn-mode-create');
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
      if (r360.sim.entities.some((e) => e.type === 'memory_lantern')) {
        throw new Error('Stage 4-1 must have zero memory_lantern in v4.1');
      }
      const echo = r360.sim.entities.find((e) => e.type === 'guilt_echo');
      if (echo) {
        r360.sim.prodigal.x = echo.x + 24;
        r360.sim.prodigal.y = echo.y + 8;
      }
      r360.sim.stats.guilt = 100;
      r360.sim.guiltKneelSec = 1.35;
      r360.sim.prodigal.stunned = true;
      r360.sim.step(1 / 30);
      await p360Host.waitForFunction(
        () =>
          (window.__GAME_STATE__?.prodigal?.guiltKneelMs ?? 0) > 0 &&
          document.getElementById('touch-pad-container')?.classList.contains('is-kneel-mash') === true
      );
      await p360Host.waitForTimeout(180);
      saved.push(await saveMilestone(p360Host, '11-stage4-1-guilt-echoes-kneel-360x660.png'));
      await c360Host.close();
      await Promise.all(subs.map((s) => s.ctx.close()));
    }

    // Clear STAGE_4_1 naturally in official 3P run
    await confirmBriefing('STAGE_4_1');
    room.sim.activePlayTimeMs += 54_000;
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = room.sim.goal.y;
    stepSimSeconds(room.sim, 0.2);

    // 12, 13, 14. Stage 4-2 Climax: SELF_COLLAPSE -> 96-Shadow GRACE_PATH_CLEAVE -> Stepped Dawn Embrace
    await confirmBriefing('STAGE_4_2');
    room.sim.activePlayTimeMs += 56_000;
    room.sim.prodigal.x = room.sim.goal.x;
    room.sim.prodigal.y = 244;
    stepSimUntil(room.sim, (s) => s.phase === 'SELF_COLLAPSE', 3.0);
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'SELF_COLLAPSE' &&
        (window.__GAME_STATE__?.selfCollapsed === true || window.__GAME_STATE__?.stats?.selfCollapse === true)
    );
    await p2.waitForTimeout(220);
    saved.push(await saveMilestone(p2, '12-stage4-2-self-collapse-390x844.png'));

    stepSimUntil(
      room.sim,
      (s) => s.phase === 'ENCIRCLEMENT_STUN' && s.hordeList.length >= 70,
      STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_TOTAL_SEC + 4.0
    );
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'ENCIRCLEMENT_STUN' &&
        (window.__GAME_STATE__?.climaxShadowCount ?? 0) >= 70 &&
        document.querySelectorAll('#guilt-tags-layer .guilt-tag-pill:not([hidden])').length >= 6
    );
    await assertZeroOverflow(p2, '12b-stage4-2-encirclement-390x844');

    // Act 2: GRACE_PATH_CLEAVE (96 parted shadows + 56px vertical Golden Path highway & barefoot Father sprinting)
    stepSimUntil(
      room.sim,
      (s) => s.phase === 'FATHER_RESCUE' && s.gracePath?.width === 56 && (s.gracePath?.progress ?? 0) >= 0.5,
      8.0
    );
    await p2.waitForFunction(
      () =>
        window.__GAME_STATE__?.phase === 'FATHER_RESCUE' &&
        window.__GAME_STATE__?.gracePath?.width === 56 &&
        (window.__GAME_STATE__?.climaxShadowCount ?? 0) >= 70
    );
    await p2.waitForTimeout(160);
    saved.push(await saveMilestone(p2, '13-stage4-2-96shadows-cleave-390x844.png'));

    // Act 3: DAWN_EMBRACE (stepped 4px rose-gold dawn wave beneath embracing Father & Prodigal)
    stepSimUntil(
      room.sim,
      (s) => s.phase === 'FATHER_RESCUE' && (s.dawnWaveProgress ?? 0) >= 0.30,
      6.0
    );
    await p2.waitForFunction(() => {
      const p = window.__GAME_STATE__?.dawnWaveProgress ?? 0;
      return p >= 0.25 && p <= 0.90;
    });
    await p2.waitForTimeout(140);
    saved.push(await saveMilestone(p2, '14-stage4-2-dawn-embrace-390x844.png'));

    // Complete 12.0s Restoration -> Epilogue 4 cuts -> Official Dual Leaderboard #1!
    stepSimUntil(room.sim, (s) => s.stage === 'EPILOGUE', 20.0);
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
