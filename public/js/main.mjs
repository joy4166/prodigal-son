// public/js/main.mjs
// v3.1 Main client orchestrator for 「Way Back Home — 돌아온 탕자: 함께 집으로」
// Integrates 3-tier responsive layout (Phone / iPad Portrait Split-Pad / iPad Landscape 2-Col),
// Physical Gamepad polling, Live Teammate Pressed-Key Badges (slotInputs DIR_BIT) & Tug-of-War conflict UI,
// 12-Gimmick & Stage 4 Golden Path / Dawn Embrace Renderer, High-DPI Floating Popups,
// Serene Starry Ending, Hall of Fame Leaderboard Modal + /?dashboard=1 Projector Mode, and window.__GAME_STATE__.

import {
  ARCADE_STAGES,
  DEFAULT_ROLE_SEED,
  DIRS,
  DIR_META,
  FX_EVENTS,
  OBJECTIVE_HINT_STALL_SEC,
  PROMPT_IDS,
  STAGE_BRIEFINGS,
  STAGE_CONFIG,
  STAGE_META,
  WIND_VECTORS_8,
  computeSplitPadAssignment,
  decodeDirsBitmask,
  didRoleChangeForStage,
  getAssignedDirections,
  getStageRotationIndex,
} from '/shared/constants.mjs';
import {
  S2C_TYPES,
  normalizeRoomCode,
  sanitizeNickname,
  sanitizeTeamName,
} from '/shared/protocol.mjs';
import { ChiptuneAudio } from '/js/audio.mjs';
import { ComicPlayer } from '/js/comic-player.mjs';
import { TouchControls, detectLayoutTier } from '/js/controls.mjs';
import { LeaderboardController, formatHitsCount, formatPlayTimeMs } from '/js/leaderboard-ui.mjs';
import { GameNet } from '/js/net.mjs';
import { renderQrSvg } from '/js/qr-mini.mjs';
import { WorldRenderer } from '/js/renderer.mjs';

const SPEAKER_LABELS_KO = Object.freeze({
  NARRATOR: '해설',
  PRODIGAL: '둘째 아들',
  TEMPTRESS: '유혹의 소리',
  FALSE_FRIEND: '거짓 친구',
  CREDITOR: '추심원',
  GUARD: '경비병',
  ACCUSER: '정죄의 그림자',
  FATHER: '아버지',
  ELDER_BROTHER: '맏아들',
  SYSTEM: '알림',
});

function resolveSpeakerLabelKo(speaker, eventKey = '') {
  if (
    speaker === 'CREDITOR' &&
    (state.stage.startsWith('STAGE_1') || eventKey === 's1_stealth_alert')
  ) {
    return SPEAKER_LABELS_KO.GUARD;
  }
  return SPEAKER_LABELS_KO[speaker] || '안내';
}

const PROMPT_UI_META = Object.freeze({
  [PROMPT_IDS.PROLOGUE_CUT_0]: {
    button: '다음 (1/4)',
    hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.',
  },
  [PROMPT_IDS.PROLOGUE_CUT_1]: {
    button: '다음 (2/4)',
    hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.',
  },
  [PROMPT_IDS.PROLOGUE_ACCEPT]: {
    button: '두 손으로 유산 받기',
    hint: '황금 주머니의 유산을 조원 모두가 두 손으로 함께 받습니다.',
  },
  [PROMPT_IDS.PROLOGUE_CUT_3]: {
    button: '먼 나라로 출발!',
    hint: '유산 ₩ 100,000,000을 품고 먼 나라로 함께 출발합니다.',
  },
  [PROMPT_IDS.STAGE_BRIEFING_CONFIRM]: {
    button: '출발하기!',
    hint: '',
  },
  [PROMPT_IDS.STAGE2_REPENT]: {
    button: '아버지께 돌아가 잘못을 빌자!',
    hint: '신기루가 흩어진 모래 언덕에서 함께 회개의 결단을 내립니다.',
  },
  [PROMPT_IDS.STAGE3_REPENT]: {
    button: '아버지께로 돌아가기!',
    hint: '모래폭풍이 멎은 회개의 마루에서 함께 고백을 드립니다.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_0]: {
    button: '다음 (1/4)',
    hint: '조원들과 함께 에필로그를 읽어 보세요.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_1]: {
    button: '다음 (2/4)',
    hint: '조원들과 함께 에필로그를 읽어 보세요.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_2]: {
    button: '다음 (3/4)',
    hint: '조원들과 함께 에필로그를 읽어 보세요.',
  },
  [PROMPT_IDS.EPILOGUE_COMPLETE]: {
    button: '엔딩 보기',
    hint: '여정의 마지막 별밤으로 함께 나아갑니다.',
  },
});

const UI_ICONS = Object.freeze({
  coin: '/assets/ui/icon_coin.png',
  carob: '/assets/ui/icon_carob.png',
  wind: '/assets/ui/icon_wind_arrow.png',
  ring: '/assets/ui/icon_grace_ring.png',
  alert: '/assets/ui/icon_alert_bang.png',
  trophy: '/assets/ui/icon_trophy.png',
});

const ENDING_STARS = Array.from({ length: 58 }, (_, i) => ({
  x: (i * 53 + 17) % 320,
  y: (i * 37 + 11) % 410,
  size: i % 7 === 0 ? 2 : 1,
  phase: i * 0.65,
  speed: 0.0018 + (i % 5) * 0.0007,
  color: i % 5 === 0 ? '#FFF099' : i % 4 === 0 ? '#A8E0E8' : '#FFF6E3',
}));

const state = {
  screen: 'entry',
  entryMode: 'home',
  hudGoalText: '함께 출발할까요?',
  roleChangedThisStage: false,
  stageRetries: 0,
  isDashboardMode: false,
  playerId: null,
  roomCode: null,
  teamName: '',
  roleSeed: DEFAULT_ROLE_SEED,
  previewDirsBySlot: {},
  roomState: 'LOBBY',
  solo: false,
  stage: 'PROLOGUE',
  phase: 'STAGE_BRIEFING',
  slotIndex: 0,
  hostSlot: 0,
  players: [],
  assignedDirs: [],
  effectiveDirs: [],
  activeDirs: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
  slotInputs: [],
  prodigal: {
    x: 384,
    y: 672,
    z: 0,
    vx: 0,
    vy: 0,
    facing: 'down',
    anim: 'idle',
    spriteKey: 'prodigal_rich',
    invuln: false,
    stunned: false,
    sliding: false,
    hidden: false,
    tugOfWar: { x: false, y: false },
  },
  waypoint: null,
  stats: {},
  entities: [],
  hordeShadows: [],
  gracePath: null,
  dawnWaveProgress: undefined,
  shockwaves: [],
  shockwave: null,
  climaxBeat: 0,
  screenShakeMs: 0,
  briefing: null,
  comicState: null,
  activePromptId: null,
  confirmedSlots: [],
  requiredCount: 1,
  lastTick: 0,
  connectedCount: 0,
  lastEventKey: null,
  narrativeHoldUntilMs: 0,
  activeBubble: null,
  endingPhase: null,
  completionSummary: null,
  endingLinesTimer: null,
  endingUnlockTimer: null,
  autoStartSoloPending: false,
  pendingDebugStage: undefined,
  pendingWindSeed: undefined,
  pendingSkipBriefing: false,
  pendingRoleSeed: undefined,
  narrativeClearTimer: null,
};

const el = {
  app: document.getElementById('app'),
  toast: document.getElementById('toast-banner'),
  screenLobby: document.getElementById('screen-lobby'),
  lobbyEntryPanel: document.getElementById('lobby-entry-panel'),
  entryHomeHub: document.getElementById('entry-home-hub'),
  btnModeCreate: document.getElementById('btn-mode-create'),
  btnModeJoin: document.getElementById('btn-mode-join'),
  entrySubHeader: document.getElementById('entry-sub-header'),
  btnEntryBack: document.getElementById('btn-entry-back'),
  entrySubTitle: document.getElementById('entry-sub-title'),
  lobbyWaitPanel: document.getElementById('lobby-wait-panel'),
  inviteCallout: document.getElementById('invite-callout'),
  inviteCalloutTitle: document.getElementById('invite-callout-title'),
  nicknameInput: document.getElementById('nickname-input'),
  teamNameInput: document.getElementById('team-name-input'),
  roomCodeInput: document.getElementById('room-code-input'),
  joinForm: document.getElementById('join-room-form'),
  btnJoinRoom: document.getElementById('btn-join-room'),
  btnCreateCoop: document.getElementById('btn-create-coop'),
  btnStartSolo: document.getElementById('btn-start-solo'),
  btnOpenLeaderboard: document.getElementById('btn-open-leaderboard'),
  roomQrBox: document.getElementById('room-qr-box'),
  lobbyTeamName: document.getElementById('lobby-team-name'),
  lobbyRoomCode: document.getElementById('lobby-room-code'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  btnWaitLeaderboard: document.getElementById('btn-wait-leaderboard'),
  btnLeaveLobby: document.getElementById('btn-leave-lobby'),
  lobbyCountBadge: document.getElementById('lobby-count-badge'),
  lobbySlotList: document.getElementById('lobby-slot-list'),
  lobbyStatusHint: document.getElementById('lobby-status-hint'),
  btnStartGame: document.getElementById('btn-start-game'),

  screenGame: document.getElementById('screen-game'),
  hudRoomBadge: document.getElementById('hud-room-badge'),
  hudTeamBadge: document.getElementById('hud-team-badge'),
  hudStageTitle: document.getElementById('hud-stage-title'),
  hudGoalBanner: document.getElementById('hud-goal-banner'),
  btnMuteToggle: document.getElementById('btn-mute-toggle'),
  btnGameLeave: document.getElementById('btn-game-leave'),
  hudPrimaryStat: document.getElementById('hud-primary-stat'),
  hudStatIcon: document.getElementById('hud-stat-icon'),
  hudStatLabel: document.getElementById('hud-stat-label'),
  hudMeterWrap: document.getElementById('hud-meter-wrap'),
  hudMeterFill: document.getElementById('hud-meter-fill'),
  hudSecondaryStat: document.getElementById('hud-secondary-stat'),
  canvasBezel: document.getElementById('canvas-bezel'),
  canvas: document.getElementById('game-canvas'),
  fxOverlayLayer: document.getElementById('fx-overlay-layer'),
  guiltTagsLayer: document.getElementById('guilt-tags-layer'),
  worldPopupsLayer: document.getElementById('world-popups-layer'),
  worldBubble: document.getElementById('world-speech-bubble'),
  bubbleSpeaker: document.getElementById('bubble-speaker'),
  bubbleText: document.getElementById('bubble-text'),
  stageBriefingOverlay: document.getElementById('stage-briefing-overlay'),
  briefingRoleStatus: document.getElementById('briefing-role-status'),
  briefingStageTitle: document.getElementById('briefing-stage-title'),
  briefingObjective: document.getElementById('briefing-objective'),
  briefingWarning: document.getElementById('briefing-warning'),
  briefingMyArrows: document.getElementById('briefing-my-arrows'),
  narrativeDock: document.getElementById('narrative-dock'),
  narrativeSpeaker: document.getElementById('narrative-speaker'),
  narrativeText: document.getElementById('narrative-text'),
  myRoleSummary: document.getElementById('my-role-summary'),
  gamepadStatusPill: document.getElementById('gamepad-status-pill'),
  teamOnlinePill: document.getElementById('team-online-pill'),
  compassLeds: [...document.querySelectorAll('[data-compass]')],
  teammateInputStrip: document.getElementById('teammate-input-strip'),
  touchPadContainer: document.getElementById('touch-pad-container'),
  syncPromptPanel: document.getElementById('sync-prompt-panel'),
  syncStatusRow: document.querySelector('#sync-prompt-panel .sync-status-row'),
  syncPromptHint: document.getElementById('sync-prompt-hint'),
  syncCountBadge: document.getElementById('sync-count-badge'),
  syncSlotChecks: document.getElementById('sync-slot-checks'),
  btnSyncConfirm: document.getElementById('btn-sync-confirm'),

  screenComplete: document.getElementById('screen-complete'),
  endingSkyCanvas: document.getElementById('ending-sky-canvas'),
  endingClosingLines: document.getElementById('ending-closing-lines'),
  endingSummaryPill: document.getElementById('ending-summary-pill'),
  btnEndingLeaderboard: document.getElementById('btn-ending-leaderboard'),
  btnReturnTitle: document.getElementById('btn-return-title'),

  screenDashboard: document.getElementById('screen-dashboard'),
  dashTotalClears: document.getElementById('dash-total-clears'),
  dashStatusPill: document.getElementById('dash-status-pill'),
  dashUpdatedAt: document.getElementById('dash-updated-at'),
  dashFastestBody: document.getElementById('dash-fastest-tbody'),
  dashLeastHitsBody: document.getElementById('dash-leasthits-tbody'),

  leaderboardDialog: document.getElementById('leaderboard-dialog'),
  modalBoardsWrap: document.getElementById('lb-modal-boards'),
  modalTabFastest: document.getElementById('lb-tab-fastest'),
  modalTabLeastHits: document.getElementById('lb-tab-leasthits'),
  modalTotalClears: document.getElementById('modal-total-clears'),
  modalFastestBody: document.getElementById('modal-fastest-tbody'),
  modalLeastHitsBody: document.getElementById('modal-leasthits-tbody'),
};

const net = new GameNet();
const audio = new ChiptuneAudio();
const comicPlayer = new ComicPlayer();
const worldRenderer = new WorldRenderer(el.canvas);
worldRenderer.preloadAssets().then(() => syncDebugState());

const leaderboardUi = new LeaderboardController({
  dialogEl: el.leaderboardDialog,
  modalBoardsWrap: el.modalBoardsWrap,
  modalTabFastest: el.modalTabFastest,
  modalTabLeastHits: el.modalTabLeastHits,
  modalFastestBody: el.modalFastestBody,
  modalLeastHitsBody: el.modalLeastHitsBody,
  modalTotalClears: el.modalTotalClears,
  dashFastestBody: el.dashFastestBody,
  dashLeastHitsBody: el.dashLeastHitsBody,
  dashTotalClears: el.dashTotalClears,
  dashStatusPill: el.dashStatusPill,
  dashUpdatedAt: el.dashUpdatedAt,
  onModalStateChange: () => syncDebugState(),
});

const controls = new TouchControls({
  padContainer: el.touchPadContainer,
  onInputChange: (dirs, seq) => {
    net.sendInputState(seq, dirs);
    for (const d of state.effectiveDirs) {
      state.activeDirs[d] = Boolean(dirs[d]);
    }
    updateCompassAndTeammateStrip();
    syncDebugState();
  },
  onConfirmAction: () => {
    if (state.activePromptId && !el.syncPromptPanel.hidden && !el.btnSyncConfirm.hidden) {
      triggerSyncConfirm();
      return true;
    }
    return false;
  },
  onLayoutOrGamepadChange: () => {
    syncLayoutAndGamepadUi();
    updateCompassAndTeammateStrip();
    syncDebugState();
  },
});

function refreshMuteButtonUi() {
  el.btnMuteToggle.classList.toggle('is-muted', audio.muted);
  el.btnMuteToggle.setAttribute('aria-pressed', audio.muted ? 'true' : 'false');
  el.btnMuteToggle.textContent = audio.muted ? '무음' : '음향';
}
refreshMuteButtonUi();

function syncLayoutAndGamepadUi() {
  const tier = detectLayoutTier(state.isDashboardMode);
  el.app.dataset.layoutTier = tier;
  if (el.gamepadStatusPill) {
    el.gamepadStatusPill.hidden = !controls.gamepadConnected;
  }
}

function syncBgmToState() {
  if (state.isDashboardMode) return;
  if (state.roomState === 'LOBBY') {
    audio.setBgmTheme('LOBBY');
    return;
  }
  if (state.roomState === 'COMPLETE' || state.stage === 'COMPLETE') {
    audio.setBgmTheme('STARRY_ENDING');
    return;
  }
  if (state.stage === 'EPILOGUE') {
    audio.setBgmTheme('EPILOGUE');
    return;
  }
  if (state.stage === 'PROLOGUE') {
    audio.setBgmTheme('PROLOGUE');
    return;
  }
  if (state.stage === 'STAGE_1_2' && state.phase === 'BANKRUPTCY_CLIMAX' && state.climaxBeat >= 2) {
    audio.setBgmTheme('STAGE_1_DARK');
    return;
  }
  if (
    state.stage === 'STAGE_4_2' &&
    (state.phase === 'FATHER_RESCUE' || state.phase === 'RESTORATION_CUTSCENE')
  ) {
    audio.setBgmTheme('GRACE_HYMN');
    return;
  }
  audio.setBgmTheme(state.stage);
}

let toastTimer = null;
function showToast(message, { info = false, durationMs = 3000 } = {}) {
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.classList.toggle('is-info', info);
  el.toast.hidden = false;
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, durationMs);
}

function syncDebugState() {
  const layoutTier = detectLayoutTier(state.isDashboardMode);
  const splitPadAssignment = computeSplitPadAssignment(state.effectiveDirs);
  const hordeCount = Array.isArray(state.hordeShadows)
    ? Math.floor(state.hordeShadows.length / 4)
    : 0;
  const entityShadows = state.entities.filter((e) => e.type === 'accuser_shadow').length;
  const climaxShadowCount = Math.max(hordeCount, entityShadows);
  const summary = state.completionSummary;

  window.__GAME_STATE__ = {
    // MASTER_PLAN.md v4.0 required telemetry hooks
    screen: state.screen,
    entryMode: state.entryMode,
    hudGoalText: state.hudGoalText,
    roleChangedThisStage: Boolean(
      state.roleChangedThisStage || didRoleChangeForStage(state.stage, Math.max(1, state.players.length || 1))
    ),
    stageRetries: Number(state.stageRetries ?? state.stats?.stageRetries ?? 0),
    noProgressSec: Number(state.stats?.noProgressSec ?? 0),
    footstepCount: Number(worldRenderer.lastFootstepCount || 0),
    roomCode: state.roomCode,
    teamName: state.teamName,
    slotIndex: state.slotIndex,
    playerCount: Math.max(1, state.players.length || 1),
    roleSeed: state.roleSeed,
    stage: state.stage,
    phase: state.phase,
    layoutTier,
    splitPadAssignment,
    gamepadConnected: Boolean(controls.gamepadConnected),
    slotInputs: [...state.slotInputs],
    tugOfWar: {
      x: Boolean(state.prodigal?.tugOfWar?.x),
      y: Boolean(state.prodigal?.tugOfWar?.y),
    },
    guilt: Number(state.stats?.guilt || 0),
    activePlayTimeMs: Number(
      summary?.activePlayTimeMs ?? state.stats?.activePlayTimeMs ?? 0
    ),
    totalHazardHits: Number(
      summary?.totalHazardHits ?? state.stats?.hazardHits ?? 0
    ),
    climaxShadowCount,
    endingPhase: state.endingPhase,
    waypoint: state.waypoint ? { ...state.waypoint } : null,
    leaderboardModalOpen: Boolean(el.leaderboardDialog?.open),

    // Extended & v2-compatible telemetry hooks
    roomState: state.roomState,
    hostSlot: state.hostSlot,
    solo: state.solo,
    stageRotationIndex: ARCADE_STAGES.includes(state.stage)
      ? getStageRotationIndex(state.stage)
      : null,
    assignedDirs: [...state.assignedDirs],
    effectiveDirs: [...state.effectiveDirs],
    activeDirs: { ...state.activeDirs },
    prodigal: { ...state.prodigal },
    cameraX: Math.round(worldRenderer.cameraX),
    cameraY: Math.round(worldRenderer.cameraY),
    objectiveWaypoint: state.waypoint ? { ...state.waypoint } : null,
    briefing: state.briefing ? { ...state.briefing } : null,
    stats: { ...state.stats },
    entitiesCount: state.entities.length,
    gracePath: state.gracePath ? { ...state.gracePath } : null,
    dawnWaveProgress: state.dawnWaveProgress ?? null,
    climaxBeat: state.climaxBeat,
    selfCollapsed: Boolean(
      state.phase === 'SELF_COLLAPSE' || state.stats?.selfCollapse || state.prodigal?.kneeling
    ),
    overlayCoinCount: Number(comicPlayer.getOverlayCoinCount?.() ?? 0),
    overlayCoinCanvasActive: Boolean(
      comicPlayer.isOverlayCanvasActive?.() && el.fxOverlayLayer && !el.fxOverlayLayer.hidden
    ),
    overlayCoinMaxBounds: comicPlayer.getOverlayCoinMaxBounds?.() ?? null,
    overlayCoinBounds: comicPlayer.getOverlayCoinMaxBounds?.() ?? null,
    shockwavesCount: state.shockwaves.length,
    activePromptId: state.activePromptId,
    activePrompts: state.activePromptId ? [state.activePromptId] : [],
    confirmedSlots: [...state.confirmedSlots],
    requiredCount: state.requiredCount,
    lastTick: state.lastTick,
    connectedCount: state.connectedCount,
    lastEventKey: state.lastEventKey,
    audioMuted: audio.muted,
    assetsReady: worldRenderer.assetsReady,
    players: state.players.map((p) => ({ ...p })),
    completionSummary: summary ? { ...summary } : null,
    leaderboardTotalClears: leaderboardUi.data.totalClears,
  };
}

function clearEndingTimers() {
  clearTimeout(state.endingLinesTimer);
  clearTimeout(state.endingUnlockTimer);
  state.endingLinesTimer = null;
  state.endingUnlockTimer = null;
}

function updateEndingSummaryPillContent() {
  if (!el.endingSummaryPill) return;
  el.endingSummaryPill.innerHTML = '';

  const s = state.completionSummary;
  const tName = s?.teamName || state.teamName || '귀향 팀';
  const playTime = formatPlayTimeMs(s?.activePlayTimeMs ?? state.stats?.activePlayTimeMs ?? 0);
  const hits = formatHitsCount(s?.totalHazardHits ?? state.stats?.hazardHits ?? 0);

  const line1 = document.createElement('div');
  line1.className = 'ending-summary-line1';
  line1.textContent = `${tName} · 플레이 ${playTime} · 충돌 ${hits}`;
  el.endingSummaryPill.appendChild(line1);

  const rankParts = [];
  if (s?.fastestRank) rankParts.push(`최단 시간 #${s.fastestRank}`);
  if (s?.leastHitsRank) rankParts.push(`최소 충돌 #${s.leastHitsRank}`);

  if (rankParts.length > 0 || s?.eligibleForLeaderboard) {
    const line2 = document.createElement('div');
    line2.className = 'ending-summary-line2';
    const icon = document.createElement('img');
    icon.src = UI_ICONS.trophy;
    icon.width = 14;
    icon.height = 14;
    icon.alt = '';
    icon.className = 'pixel-inline-icon';
    const textSpan = document.createElement('span');
    textSpan.textContent =
      rankParts.length > 0 ? rankParts.join(' · ') : '공식 협동 완주 기록 등재';
    line2.append(icon, textSpan);
    el.endingSummaryPill.appendChild(line2);
  }
}

function enterStarryEnding() {
  updateEndingSummaryPillContent();
  if (state.endingPhase !== null && !el.screenComplete.hidden) {
    return;
  }
  clearEndingTimers();
  state.endingPhase = 'LOGO_HOLD';

  el.endingClosingLines.classList.remove('is-visible');
  el.endingSummaryPill.classList.remove('is-unlocked');
  el.btnEndingLeaderboard.disabled = true;
  el.btnEndingLeaderboard.classList.remove('is-unlocked');
  el.btnReturnTitle.disabled = true;
  el.btnReturnTitle.classList.remove('is-unlocked');

  setScreen('complete');
  audio.playSfx('ending_chord');
  syncDebugState();

  const holdMs = (STAGE_CONFIG.ENDING?.LOGO_PURE_HOLD_SEC ?? 2.8) * 1000;
  const unlockMs = (STAGE_CONFIG.ENDING?.FADE_IN_UNLOCK_SEC ?? 3.8) * 1000;

  state.endingLinesTimer = setTimeout(() => {
    if (state.roomState !== 'COMPLETE') return;
    state.endingPhase = 'CLOSING_LINES';
    el.endingClosingLines.classList.add('is-visible');
    syncDebugState();
  }, holdMs);

  state.endingUnlockTimer = setTimeout(() => {
    if (state.roomState !== 'COMPLETE') return;
    state.endingPhase = 'READY';
    updateEndingSummaryPillContent();
    el.endingSummaryPill.classList.add('is-unlocked');
    el.btnEndingLeaderboard.disabled = false;
    el.btnEndingLeaderboard.classList.add('is-unlocked');
    el.btnReturnTitle.disabled = false;
    el.btnReturnTitle.classList.add('is-unlocked');
    syncDebugState();
  }, unlockMs);
}

function renderEndingStarSky(nowMs) {
  const canvas = el.endingSkyCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.imageSmoothingEnabled = false;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#120D14');
  skyGrad.addColorStop(0.68, '#223854');
  skyGrad.addColorStop(1, '#1E1619');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  for (const s of ENDING_STARS) {
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(nowMs * s.speed + s.phase));
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = s.color;
    ctx.fillRect(s.x, s.y, s.size, s.size);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#120D14';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h - 26);
  ctx.quadraticCurveTo(84, h - 40, 160, h - 30);
  ctx.quadraticCurveTo(240, h - 20, w, h - 34);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

function setScreen(mode) {
  state.screen = mode;
  el.app.dataset.screen = mode;
  syncLayoutAndGamepadUi();

  el.screenLobby.hidden = mode !== 'entry' && mode !== 'waiting';
  el.lobbyEntryPanel.hidden = mode !== 'entry';
  el.lobbyWaitPanel.hidden = mode !== 'waiting';
  el.screenGame.hidden = mode !== 'game';
  el.screenComplete.hidden = mode !== 'complete';
  el.screenDashboard.hidden = mode !== 'dashboard';

  if (mode !== 'game') {
    controls.setEnabled(false);
    controls.setKneelMash(false);
    el.worldBubble.hidden = true;
    el.guiltTagsLayer.hidden = true;
    if (el.worldPopupsLayer) el.worldPopupsLayer.hidden = true;
    el.stageBriefingOverlay.hidden = true;
    comicPlayer.clearOverlayFx(el.fxOverlayLayer);
  }
  if (mode !== 'complete') {
    clearEndingTimers();
    state.endingPhase = null;
  }
  syncBgmToState();
}

function getNickname() {
  const val = sanitizeNickname(el.nicknameInput.value, 0);
  try {
    localStorage.setItem('rotp_nickname', el.nicknameInput.value.trim());
  } catch {
    // ignore
  }
  return val;
}

function getTeamName(fallbackNick) {
  const raw = el.teamNameInput ? el.teamNameInput.value : '';
  try {
    localStorage.setItem('rotp_teamname', raw.trim());
  } catch {
    // ignore
  }
  return sanitizeTeamName(raw, fallbackNick);
}

function formatDirsKo(dirs) {
  if (!dirs || dirs.length === 0) return '대기';
  if (dirs.length === 4) return '4방향 전체';
  return dirs.map((d) => `${DIR_META[d].arrow} ${DIR_META[d].shortKo}`).join(' · ');
}

function syncRosterDerivedState() {
  const me = state.players.find((p) => p.slotIndex === state.slotIndex);
  state.assignedDirs = me?.assignedDirs ? [...me.assignedDirs] : [];
  state.effectiveDirs = me?.effectiveDirs ? [...me.effectiveDirs] : [];
  state.connectedCount = state.players.filter((p) => p.connected).length;
}

function renderWaitingLobby() {
  el.lobbyTeamName.textContent = state.teamName || '순례자 팀';
  el.lobbyRoomCode.textContent = state.roomCode || '----';
  const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(state.roomCode || '')}`;
  el.roomQrBox.innerHTML = renderQrSvg(inviteUrl);

  const connectedPlayers = state.players.filter((p) => p.connected);
  const maxSlots = state.solo ? 1 : 4;
  el.lobbyCountBadge.textContent = `${connectedPlayers.length} / ${maxSlots}명`;

  el.lobbySlotList.innerHTML = '';
  const previewCount = Math.max(state.solo ? 1 : 2, state.players.length);

  for (let s = 0; s < maxSlots; s += 1) {
    const p = state.players.find((item) => item.slotIndex === s);
    const li = document.createElement('li');
    const isMe = p && p.slotIndex === state.slotIndex;
    li.className = `slot-item${isMe ? ' is-me' : ''}${!p ? ' is-empty' : ''}`;

    const left = document.createElement('div');
    left.className = 'slot-name-wrap';

    const badge = document.createElement('span');
    badge.className = 'slot-badge';
    badge.textContent = `P${s + 1}`;
    left.appendChild(badge);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'slot-nickname';
    nameSpan.textContent = p
      ? `${p.nickname}${isMe ? ' (나)' : ''}${p.connected ? '' : ' [연결끊김]'}`
      : '빈 자리 (초대 대기)';
    left.appendChild(nameSpan);

    if (p && s === state.hostSlot) {
      const hostTag = document.createElement('span');
      hostTag.className = 'slot-host-tag';
      hostTag.textContent = '방장';
      left.appendChild(hostTag);
    }

    const right = document.createElement('div');
    right.className = 'slot-arrows';
    const previewSlotDirs = state.previewDirsBySlot?.[s];
    const dirs = p
      ? p.assignedDirs || previewSlotDirs || []
      : previewSlotDirs || getAssignedDirections(previewCount, 'STAGE_1_1', s, state.roleSeed);
    for (const dir of dirs) {
      if (!DIR_META[dir]) continue;
      const chip = document.createElement('span');
      chip.className = 'arrow-chip';
      chip.textContent = `${DIR_META[dir].arrow} ${DIR_META[dir].shortKo}`;
      right.appendChild(chip);
    }

    li.appendChild(left);
    li.appendChild(right);
    el.lobbySlotList.appendChild(li);
  }

  const amHost = state.slotIndex === state.hostSlot;
  const minNeeded = state.solo ? 1 : 2;
  const readyToStart = connectedPlayers.length >= minNeeded;

  if (amHost) {
    el.btnStartGame.hidden = false;
    el.btnStartGame.disabled = !readyToStart;
    el.btnStartGame.textContent = readyToStart
      ? `출발하기! (${connectedPlayers.length}인)`
      : `친구 기다리는 중 (${connectedPlayers.length}/2명)`;
    el.lobbyStatusHint.hidden = readyToStart;
    el.lobbyStatusHint.textContent = readyToStart
      ? ''
      : '초대 코드나 QR로 친구 1명만 더 들어오면 시작!';
  } else {
    el.btnStartGame.hidden = true;
    el.lobbyStatusHint.hidden = false;
    const hostPlayer = state.players.find((p) => p.slotIndex === state.hostSlot);
    el.lobbyStatusHint.textContent = `방장(${hostPlayer?.nickname || 'P1'}) 출발 대기 중…`;
  }
}

function updateStageBriefingOverlay() {
  const show = ARCADE_STAGES.includes(state.stage) && state.phase === 'STAGE_BRIEFING';
  el.stageBriefingOverlay.hidden = !show;
  if (!show) return;

  el.worldBubble.hidden = true;
  const fallbackBrief = STAGE_BRIEFINGS[state.stage] || STAGE_BRIEFINGS.STAGE_1_1;
  const brief = state.briefing || fallbackBrief;
  el.briefingStageTitle.textContent = STAGE_META[state.stage]?.title || fallbackBrief.stageTitle;
  el.briefingObjective.textContent = brief.objective || fallbackBrief.objective;
  el.briefingWarning.textContent = brief.warning || fallbackBrief.warning;

  if (el.briefingRoleStatus) {
    const pCount = Math.max(1, state.players.length || 1);
    const stIdx = ARCADE_STAGES.indexOf(state.stage);
    let roleChanged = false;
    if (stIdx > 0 && pCount > 1) {
      const prevStageDirs = getAssignedDirections(
        pCount,
        ARCADE_STAGES[stIdx - 1],
        state.slotIndex,
        state.roleSeed
      );
      const prevKey = [...prevStageDirs].sort().join(',');
      const curKey = [...state.effectiveDirs].sort().join(',');
      roleChanged = Boolean(didRoleChangeForStage(state.stage, pCount)) && prevKey !== curKey;
    }
    el.briefingRoleStatus.classList.remove('is-changed', 'is-kept');
    if (state.stage === 'STAGE_1_1' || pCount <= 1) {
      el.briefingRoleStatus.textContent = '이번 장 내 화살표';
    } else if (roleChanged) {
      el.briefingRoleStatus.textContent = '새 장 시작! 화살표가 바뀌었어요!';
      el.briefingRoleStatus.classList.add('is-changed');
    } else {
      el.briefingRoleStatus.textContent = '화살표 그대로! 바로 이어갑니다!';
      el.briefingRoleStatus.classList.add('is-kept');
    }
  }

  el.briefingMyArrows.innerHTML = '';
  if (state.effectiveDirs.length === 4) {
    const chip = document.createElement('span');
    chip.className = 'briefing-arrow-chip is-solo';
    for (const dir of DIRS) {
      const sprite = document.createElement('span');
      sprite.className = 'briefing-arrow-sprite';
      sprite.dataset.dir = dir;
      sprite.setAttribute('aria-hidden', 'true');
      chip.appendChild(sprite);
    }
    const label = document.createElement('span');
    label.textContent = '4방향 전체';
    chip.appendChild(label);
    el.briefingMyArrows.appendChild(chip);
  } else {
    for (const dir of state.effectiveDirs) {
      const chip = document.createElement('span');
      chip.className = 'briefing-arrow-chip';
      const sprite = document.createElement('span');
      sprite.className = 'briefing-arrow-sprite';
      sprite.dataset.dir = dir;
      sprite.setAttribute('aria-hidden', 'true');
      chip.appendChild(sprite);
      const label = document.createElement('span');
      label.textContent = DIR_META[dir].ko;
      chip.appendChild(label);
      el.briefingMyArrows.appendChild(chip);
    }
  }
}

function isDepositShowcaseHold() {
  return state.stage === 'PROLOGUE' && state.comicState?.phase === 'PROLOGUE_DEPOSIT_SHOWCASE';
}

function isArcadeCutsceneLocked() {
  return (
    ARCADE_STAGES.includes(state.stage) &&
    state.phase !== 'PLAYING' &&
    state.phase !== 'STAGE_BRIEFING' &&
    !state.activePromptId &&
    !isDepositShowcaseHold()
  );
}

function updateMyRoleAndControls() {
  syncRosterDerivedState();

  const showcaseHold = isDepositShowcaseHold();
  const isArcadePlayable =
    ARCADE_STAGES.includes(state.stage) &&
    state.phase === 'PLAYING' &&
    !state.activePromptId &&
    !showcaseHold;
  const cutsceneLocked = isArcadeCutsceneLocked();
  const isKneeling = isArcadePlayable && (state.prodigal?.guiltKneelMs || 0) > 0;

  el.myRoleSummary.textContent = cutsceneLocked
    ? '연출 진행 중'
    : isKneeling
      ? '방향키 연타 회복!'
      : `내 방향: ${formatDirsKo(state.effectiveDirs)}`;
  el.teamOnlinePill.textContent = `${state.connectedCount}명 연결`;

  const showPad = isArcadePlayable || cutsceneLocked;
  el.touchPadContainer.hidden = !showPad;
  el.touchPadContainer.classList.toggle('is-cutscene-locked', cutsceneLocked);
  controls.setKneelMash(isKneeling);
  el.syncPromptPanel.hidden = Boolean(showPad || (!state.activePromptId && !showcaseHold));

  if (!isArcadePlayable) {
    state.activeDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    state.slotInputs = state.players.map(() => 0);
  }

  controls.configure({
    assignedDirs: state.assignedDirs,
    effectiveDirs: state.effectiveDirs,
    enabled: isArcadePlayable,
    isDashboardMode: state.isDashboardMode,
  });

  updateCompassAndTeammateStrip();
  updateStageBriefingOverlay();
}

function updateCompassAndTeammateStrip() {
  const tugX = Boolean(state.prodigal?.tugOfWar?.x);
  const tugY = Boolean(state.prodigal?.tugOfWar?.y);

  for (const led of el.compassLeds) {
    const dir = led.dataset.compass;
    const isLit = Boolean(state.activeDirs[dir]);
    const isConflict =
      (tugX && (dir === 'LEFT' || dir === 'RIGHT')) ||
      (tugY && (dir === 'UP' || dir === 'DOWN'));
    led.classList.toggle('is-lit', isLit && !isConflict);
    led.classList.toggle('is-tug-conflict', isConflict);
  }

  if (!el.teammateInputStrip) return;
  el.teammateInputStrip.innerHTML = '';

  const players =
    state.players.length > 0
      ? state.players
      : [{ slotIndex: 0, nickname: '나', connected: true, effectiveDirs: state.effectiveDirs }];

  el.teammateInputStrip.dataset.playerCount = String(players.length);
  const isCompactPhoneMany =
    detectLayoutTier(state.isDashboardMode) === 'PHONE_PORTRAIT' && players.length >= 3;

  for (const p of players) {
    const mask = state.slotInputs[p.slotIndex] || 0;
    const decoded = decodeDirsBitmask(mask);
    const pressedList = DIRS.filter((d) => decoded[d]);
    const isConflict =
      (tugX && (decoded.LEFT || decoded.RIGHT)) ||
      (tugY && (decoded.UP || decoded.DOWN));

    const badge = document.createElement('div');
    badge.className = `teammate-badge${p.slotIndex === state.slotIndex ? ' is-me' : ''}${
      pressedList.length > 0 ? ' is-pressing' : ''
    }${isConflict ? ' is-conflict' : ''}`;
    badge.dataset.slot = String(p.slotIndex);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'teammate-badge-name';
    nameSpan.textContent = `P${p.slotIndex + 1} ${p.nickname}`;

    const keysSpan = document.createElement('span');
    keysSpan.className = 'teammate-badge-keys';
    if (!p.connected) {
      keysSpan.textContent = '끊김';
    } else if (pressedList.length > 0) {
      keysSpan.textContent = isCompactPhoneMany
        ? pressedList.map((d) => DIR_META[d].arrow).join('')
        : pressedList.map((d) => `${DIR_META[d].arrow}${DIR_META[d].ko}`).join('·');
    } else {
      const assigned = (p.effectiveDirs || []).map((d) => DIR_META[d]?.arrow || '').join('');
      keysSpan.textContent = assigned || '-';
    }

    badge.append(nameSpan, keysSpan);
    el.teammateInputStrip.appendChild(badge);
  }
}

let lastHudIconSrc = '';
let lastHudIconDeg = 0;
function setHudIcon(src, rotateDeg = 0) {
  if (lastHudIconSrc !== src) {
    lastHudIconSrc = src;
    el.hudStatIcon.innerHTML = `<img src="${src}" width="16" height="16" alt="" />`;
  }
  if (lastHudIconDeg !== rotateDeg) {
    lastHudIconDeg = rotateDeg;
    const img = el.hudStatIcon.firstElementChild;
    if (img) img.style.transform = rotateDeg ? `rotate(${rotateDeg}deg)` : '';
  }
}

function computeDistanceProgressPct() {
  const map = worldRenderer.maps.get(state.stage);
  if (!map?.spawn || !map?.goal) return 50;
  const maxDist = Math.max(120, Math.hypot(map.goal.x - map.spawn.x, map.goal.y - map.spawn.y));
  const remDist = Math.hypot(map.goal.x - state.prodigal.x, map.goal.y - state.prodigal.y);
  return Math.max(5, Math.min(100, Math.round((1 - remDist / (maxDist * 1.15)) * 100)));
}

function computeHudGoalText() {
  const isArcade = ARCADE_STAGES.includes(state.stage);
  if (!isArcade) {
    return state.stage === 'PROLOGUE' ? '이야기를 읽고 함께 진행!' : '마지막 이야기를 읽어보세요!';
  }
  if (state.phase === 'STAGE_BRIEFING') {
    return '내 화살표를 확인하고 출발!';
  }
  if (state.phase === 'SELF_COLLAPSE') {
    return '절망 속에 주저앉았어요…';
  }
  if (state.phase !== 'PLAYING') {
    return '이야기 장면을 함께 보세요!';
  }
  if ((state.prodigal?.guiltKneelMs || 0) > 0) {
    return '화살표를 연타해 일어나세요!';
  }
  if (state.stage.startsWith('STAGE_2') && (state.stats?.hunger ?? 100) <= 55) {
    return '우리 속 열매를 챙기세요!';
  }
  if (
    state.stage.startsWith('STAGE_3') &&
    state.prodigal?.stunned &&
    (state.prodigal?.z || 0) <= 0.5
  ) {
    return '가시에 찔렸어요! 잠시 멈춤!';
  }
  if (state.stage.startsWith('STAGE_4') && (state.stats?.guilt ?? 0) >= 50) {
    return '죄책감을 견디며 나아가세요!';
  }
  if (state.stage.startsWith('STAGE_3') && state.stats?.windWarnDir) {
    return '바람 바뀜! 가시를 피하세요!';
  }
  if (state.waypoint?.kind === 'switch' || state.waypoint?.kind === 'timed_switch') {
    return '발판을 밟아 문을 여세요!';
  }
  if (state.stage === 'STAGE_1_2' && state.waypoint?.kind === 'goal') {
    return '북쪽 황금 왕좌로 나아가세요!';
  }
  if (state.stage === 'STAGE_2_2' && state.waypoint?.kind === 'goal') {
    return '언덕 위 집으로 올라가세요!';
  }
  if (state.stage === 'STAGE_3_2' && state.waypoint?.kind === 'goal') {
    return '회개의 언덕 위로 올라가세요!';
  }
  if (state.stage === 'STAGE_4_2' && state.waypoint?.kind === 'goal') {
    return '아버지의 집 대문으로 가세요!';
  }
  if ((state.stats?.noProgressSec ?? 0) >= OBJECTIVE_HINT_STALL_SEC) {
    return '바닥 힌트를 따라가세요!';
  }
  return '목표 지점을 향해 가세요!';
}

function updateTopHud(nowMs = performance.now()) {
  const isArcade = ARCADE_STAGES.includes(state.stage);
  if (el.narrativeDock) {
    el.narrativeDock.hidden = isArcade;
  }
  if (el.screenGame) {
    el.screenGame.classList.toggle('is-arcade-focus', isArcade);
    el.screenGame.classList.toggle('is-comic-mode', !isArcade);
  }

  el.hudRoomBadge.textContent = state.roomCode || '----';
  if (el.hudTeamBadge) {
    el.hudTeamBadge.textContent = state.teamName || '순례자 팀';
  }
  const meta = STAGE_META[state.stage] || STAGE_META.PROLOGUE;
  el.hudStageTitle.textContent = isArcade
    ? `${state.stage.replace('STAGE_', '').replace('_', '-')}장`
    : state.stage === 'PROLOGUE'
      ? '프롤로그'
      : state.stage === 'EPILOGUE'
        ? '에필로그'
        : meta.title;

  state.hudGoalText = computeHudGoalText();
  if (el.hudGoalBanner) {
    el.hudGoalBanner.textContent = state.hudGoalText;
  }

  el.hudMeterFill.classList.remove('is-danger', 'is-olive', 'is-violet');
  el.hudSecondaryStat.classList.remove('is-warn');
  el.hudPrimaryStat.classList.remove('is-debt-flash', 'is-wealth-pulse');
  el.hudMeterWrap.hidden = false;

  if (state.stage === 'PROLOGUE') {
    setHudIcon(UI_ICONS.coin, 0);
    const cut = (state.comicState?.cutIndex ?? 0) + 1;
    const animDeposit = comicPlayer.getAnimatedDepositWealth(nowMs);
    const displayWealth = animDeposit !== null ? animDeposit : (state.stats.wealth || 0);
    if (comicPlayer.depositActive || isDepositShowcaseHold()) {
      el.hudPrimaryStat.classList.add('is-wealth-pulse');
      el.hudMeterWrap.hidden = true;
    }
    el.hudStatLabel.textContent = `유산 ₩ ${displayWealth.toLocaleString('ko-KR')}`;
    el.hudMeterFill.style.width = `${cut * 25}%`;
    el.hudSecondaryStat.textContent = `컷 ${cut} / 4`;
    return;
  }

  if (state.stage.startsWith('STAGE_1')) {
    setHudIcon(UI_ICONS.coin, 0);
    const rawWealth = state.stats.wealth ?? STAGE_CONFIG.INITIAL_WEALTH;

    if (rawWealth >= 0) {
      const pct = Math.max(0, Math.min(100, Math.round((rawWealth / STAGE_CONFIG.INITIAL_WEALTH) * 100)));
      el.hudStatLabel.textContent = `₩ ${rawWealth.toLocaleString('ko-KR')}`;
      el.hudMeterFill.style.width = `${pct}%`;
      if (pct <= 35) el.hudMeterFill.classList.add('is-danger');
    } else {
      el.hudPrimaryStat.classList.add('is-debt-flash');
      el.hudStatLabel.textContent = `부채 -₩ ${Math.abs(rawWealth).toLocaleString('ko-KR')}`;
      el.hudMeterWrap.hidden = true;
    }
    el.hudSecondaryStat.textContent = `충돌 ${state.stats.hazardHits ?? state.stats.temptationHits ?? 0}회`;
    return;
  }

  if (state.stage.startsWith('STAGE_2')) {
    setHudIcon(UI_ICONS.carob, 0);
    const hunger = Math.round(state.stats.hunger ?? 100);
    const speedPct = Math.round((state.stats.speedMul ?? 1) * 100);
    el.hudStatLabel.textContent = `허기 ${hunger}%`;
    el.hudMeterFill.style.width = `${hunger}%`;
    el.hudMeterFill.classList.add(hunger <= 30 ? 'is-danger' : 'is-olive');
    el.hudSecondaryStat.textContent = state.prodigal.hidden ? '건초 은신' : `속도 ${speedPct}%`;
    return;
  }

  if (state.stage.startsWith('STAGE_3')) {
    const windObj = WIND_VECTORS_8.find((w) => w.id === state.stats.windDir) || WIND_VECTORS_8[0];
    const deg = Math.round((Math.atan2(windObj.dx, -windObj.dy) * 180) / Math.PI);
    setHudIcon(UI_ICONS.wind, deg);
    el.hudStatLabel.textContent = `풍향 ${windObj.label}`;
    const progress = computeDistanceProgressPct();
    el.hudMeterFill.style.width = `${progress}%`;

    if (state.stats.windWarnDir) {
      const nextWind = WIND_VECTORS_8.find((w) => w.id === state.stats.windWarnDir);
      el.hudMeterWrap.hidden = true;
      el.hudSecondaryStat.textContent = `[주의] ${state.stats.windWarnSec}s ${nextWind?.label || ''}`;
      el.hudSecondaryStat.classList.add('is-warn');
    } else {
      el.hudSecondaryStat.textContent = state.stats.inShelter
        ? '바위 그늘'
        : state.stage === 'STAGE_3_1'
          ? '협곡 돌파'
          : '회개의 마루';
    }
    return;
  }

  if (state.stage.startsWith('STAGE_4')) {
    if (state.phase === 'PLAYING' || state.phase === 'STAGE_BRIEFING') {
      setHudIcon(UI_ICONS.alert, 0);
      const guilt = Math.round(state.stats.guilt ?? 0);
      el.hudStatLabel.textContent = `죄책감 ${guilt}%`;
      el.hudMeterFill.style.width = `${Math.max(4, guilt)}%`;
      el.hudMeterFill.classList.add(guilt >= 72 ? 'is-danger' : 'is-violet');
      if ((state.prodigal.guiltKneelMs || 0) > 0) {
        el.hudSecondaryStat.textContent = '[연타 회복!]';
        el.hudSecondaryStat.classList.add('is-warn');
      } else {
        el.hudSecondaryStat.textContent = `진행 ${computeDistanceProgressPct()}%`;
      }
      return;
    }

    if (state.phase === 'SELF_COLLAPSE') {
      setHudIcon(UI_ICONS.alert, 0);
      el.hudStatLabel.textContent = '죄책감 100%';
      el.hudMeterFill.style.width = '100%';
      el.hudMeterFill.classList.add('is-danger');
      el.hudSecondaryStat.textContent = '걸음 멈춤';
      el.hudSecondaryStat.classList.add('is-warn');
      return;
    }

    if (state.phase === 'ENCIRCLEMENT_STUN') {
      setHudIcon(UI_ICONS.alert, 0);
      el.hudStatLabel.textContent = '정죄의 포위망!';
      el.hudMeterFill.style.width = '100%';
      el.hudMeterFill.classList.add('is-danger');
      el.hudSecondaryStat.textContent = '어둠 포위';
      el.hudSecondaryStat.classList.add('is-warn');
      return;
    }

    setHudIcon(UI_ICONS.ring, 0);
    el.hudStatLabel.textContent =
      state.phase === 'RESTORATION_CUTSCENE'
        ? '아버지의 품 회복!'
        : state.dawnWaveProgress !== undefined
          ? '새벽 노을 포옹!'
          : '은혜의 황금 빛길!';
    el.hudMeterFill.style.width = state.phase === 'RESTORATION_CUTSCENE' ? '100%' : '92%';
    el.hudSecondaryStat.textContent = '구원';
    return;
  }

  if (state.stage === 'EPILOGUE') {
    setHudIcon(UI_ICONS.ring, 0);
    const cut = (state.comicState?.cutIndex ?? 0) + 1;
    el.hudStatLabel.textContent = '맏아들의 시선';
    el.hudMeterFill.style.width = `${cut * 25}%`;
    el.hudSecondaryStat.textContent = `컷 ${cut} / 4`;
  }
}

function renderSyncPromptDock() {
  if (isDepositShowcaseHold()) {
    controls.setEnabled(false);
    el.touchPadContainer.hidden = true;
    el.syncPromptPanel.hidden = false;
    el.syncPromptPanel.classList.add('is-showcase-hold');
    if (el.syncStatusRow) el.syncStatusRow.hidden = false;
    el.syncPromptHint.hidden = false;
    el.syncPromptHint.textContent = '[유산 수령] 아버지의 유산 ₩ 100,000,000 수령 중…';
    el.syncCountBadge.hidden = true;
    el.syncSlotChecks.hidden = true;
    el.syncSlotChecks.innerHTML = '';
    el.btnSyncConfirm.hidden = true;
    return;
  }

  el.syncPromptPanel.classList.remove('is-showcase-hold');
  el.syncCountBadge.hidden = false;
  el.btnSyncConfirm.hidden = false;

  if (!state.activePromptId) {
    el.syncPromptPanel.hidden = true;
    const isPlayable = ARCADE_STAGES.includes(state.stage) && state.phase === 'PLAYING';
    const cutsceneLocked = isArcadeCutsceneLocked();
    el.touchPadContainer.hidden = !(isPlayable || cutsceneLocked);
    el.touchPadContainer.classList.toggle('is-cutscene-locked', cutsceneLocked);
    controls.setEnabled(isPlayable);
    return;
  }

  controls.setEnabled(false);
  el.touchPadContainer.hidden = true;
  el.touchPadContainer.classList.remove('is-cutscene-locked');
  el.syncPromptPanel.hidden = false;

  const meta = PROMPT_UI_META[state.activePromptId] || {
    button: '확인',
    hint: '조원들과 함께 눌러 진행하세요.',
  };

  const confirmedCount = state.confirmedSlots.length;
  const iConfirmed = state.confirmedSlots.includes(state.slotIndex);

  const isBriefingConfirm = state.activePromptId === PROMPT_IDS.STAGE_BRIEFING_CONFIRM;
  if (el.syncStatusRow) el.syncStatusRow.hidden = isBriefingConfirm;
  el.syncPromptHint.hidden = isBriefingConfirm;
  el.syncPromptHint.textContent = meta.hint;
  el.syncCountBadge.textContent = `${confirmedCount} / ${state.requiredCount}명 준비됨`;

  el.syncSlotChecks.hidden = isBriefingConfirm && Boolean(state.solo);
  el.syncSlotChecks.innerHTML = '';
  for (const p of state.players) {
    if (!p.connected) continue;
    const pill = document.createElement('span');
    const ready = state.confirmedSlots.includes(p.slotIndex);
    pill.className = `sync-slot-pill${ready ? ' is-ready' : ''}`;
    pill.textContent = `P${p.slotIndex + 1} ${p.nickname} ${ready ? '[준비]' : '[대기]'}`;
    el.syncSlotChecks.appendChild(pill);
  }

  el.btnSyncConfirm.classList.toggle('is-confirmed', iConfirmed);
  el.btnSyncConfirm.textContent = iConfirmed
    ? `준비 완료! 친구 대기 중 (${confirmedCount}/${state.requiredCount})`
    : meta.button;
}

function setNarrativeAndBubble(
  speaker,
  text,
  durationMs = 0,
  worldAnchor = null,
  eventKey = '',
  phaseOverride = null
) {
  clearTimeout(state.narrativeClearTimer);
  const labelKo = resolveSpeakerLabelKo(speaker, eventKey);
  el.narrativeSpeaker.textContent = labelKo;
  el.narrativeText.textContent = text;
  state.narrativeHoldUntilMs = durationMs > 0 ? performance.now() + durationMs : 0;

  if (ARCADE_STAGES.includes(state.stage) && speaker !== 'SYSTEM') {
    // Keep PLAYING barks brisk (<= 2100ms) so map hazards stay unobstructed; climax cutscenes keep full duration
    const rawTtl = durationMs > 0 ? durationMs : 3000;
    const effectivePhase = phaseOverride || state.phase;
    const ttl =
      effectivePhase === 'PLAYING' && eventKey !== 's1_climax_cheer'
        ? Math.min(rawTtl, 2100)
        : rawTtl;
    state.activeBubble = {
      speaker,
      labelKo,
      text,
      worldX: worldAnchor?.x ?? null,
      worldY: worldAnchor?.y ?? null,
      climaxDocked: effectivePhase !== 'PLAYING',
      expiresAtMs: durationMs === 0 ? Infinity : performance.now() + ttl,
    };
    el.worldBubble.dataset.speaker = speaker;
    el.bubbleSpeaker.textContent = labelKo;
    el.bubbleText.textContent = text;
  } else {
    state.activeBubble = null;
    el.worldBubble.hidden = true;
    el.worldBubble.style.left = '';
    el.worldBubble.style.top = '';
  }

  if (durationMs > 0) {
    state.narrativeClearTimer = setTimeout(() => {
      state.narrativeHoldUntilMs = 0;
      if (ARCADE_STAGES.includes(state.stage) && !state.activePromptId && state.phase === 'PLAYING') {
        el.narrativeSpeaker.textContent = '목표';
        el.narrativeText.textContent = (STAGE_META[state.stage]?.subtitle || '').replace(/\n/g, ' ');
      }
    }, durationMs);
  }
}

const guiltPillPool = [];
function updateGuiltTagsDom() {
  const tags = worldRenderer.activeGuiltTags || [];
  if (
    tags.length === 0 ||
    !ARCADE_STAGES.includes(state.stage) ||
    state.phase === 'STAGE_BRIEFING'
  ) {
    el.guiltTagsLayer.hidden = true;
    return;
  }

  el.guiltTagsLayer.hidden = false;
  while (guiltPillPool.length < tags.length) {
    const span = document.createElement('span');
    span.className = 'guilt-tag-pill';
    el.guiltTagsLayer.appendChild(span);
    guiltPillPool.push(span);
  }

  for (let i = 0; i < guiltPillPool.length; i += 1) {
    const pill = guiltPillPool[i];
    if (i >= tags.length) {
      pill.hidden = true;
      continue;
    }
    const t = tags[i];
    pill.hidden = false;
    pill.classList.toggle('is-accent', Boolean(t.accent));
    if (pill.textContent !== t.text) {
      pill.textContent = t.text;
    }
    pill.style.left = `${(t.nx * 100).toFixed(2)}%`;
    pill.style.top = `${(t.ny * 100).toFixed(2)}%`;
  }
}

const popupPillPool = [];
function updateWorldPopupsDom() {
  if (!el.worldPopupsLayer) return;
  const pops = worldRenderer.activePopups || [];
  if (
    pops.length === 0 ||
    !ARCADE_STAGES.includes(state.stage) ||
    state.phase !== 'PLAYING'
  ) {
    if (state.phase !== 'PLAYING') {
      worldRenderer.popups = [];
      worldRenderer.activePopups = [];
    }
    el.worldPopupsLayer.hidden = true;
    return;
  }

  el.worldPopupsLayer.hidden = false;
  while (popupPillPool.length < pops.length) {
    const span = document.createElement('span');
    span.className = 'world-popup-pill';
    el.worldPopupsLayer.appendChild(span);
    popupPillPool.push(span);
  }

  for (let i = 0; i < popupPillPool.length; i += 1) {
    const pill = popupPillPool[i];
    if (i >= pops.length) {
      pill.hidden = true;
      continue;
    }
    const p = pops[i];
    pill.hidden = false;
    pill.dataset.tone = p.tone || 'gold';
    if (pill.textContent !== p.text) {
      pill.textContent = p.text;
    }
    pill.style.left = `${(p.nx * 100).toFixed(2)}%`;
    pill.style.top = `${(p.ny * 100).toFixed(2)}%`;
    pill.style.opacity = String(p.alpha.toFixed(2));
  }
}

function updateWorldBubblePosition(nowMs) {
  const b = state.activeBubble;

  if (
    !b ||
    nowMs > b.expiresAtMs ||
    !ARCADE_STAGES.includes(state.stage) ||
    state.phase === 'STAGE_BRIEFING'
  ) {
    el.worldBubble.hidden = true;
    el.worldBubble.classList.remove('is-climax-docked');
    el.worldBubble.style.left = '';
    el.worldBubble.style.top = '';
    return;
  }

  el.worldBubble.hidden = false;

  if (state.phase !== 'PLAYING' || b.climaxDocked) {
    el.worldBubble.classList.add('is-climax-docked');
    el.worldBubble.style.left = '';
    el.worldBubble.style.top = '';
    return;
  }

  el.worldBubble.classList.remove('is-climax-docked');

  let wx = b.worldX;
  let wy = b.worldY;
  if (b.speaker === 'PRODIGAL' || wx === null || wy === null) {
    const p = worldRenderer.getSmoothProdigalPos(state.prodigal);
    wx = p.x;
    wy = p.y;
  } else if (b.speaker === 'FATHER') {
    const f = state.entities.find((e) => e.type === 'father');
    if (f) {
      wx = f.x;
      wy = f.y;
    }
  }

  const bezelW = el.canvasBezel.clientWidth;
  const bezelH = el.canvasBezel.clientHeight;
  if (bezelW <= 0 || bezelH <= 0) return;

  const bW = el.worldBubble.offsetWidth;
  const bH = el.worldBubble.offsetHeight;

  let left;
  let top;

  const leadDir = worldRenderer.lastLeadFootstepDir || 'DOWN';
  const placeBelowProdigal =
    (b.speaker === 'PRODIGAL' || b.worldX === null || b.worldY === null) && leadDir === 'UP';

  if (placeBelowProdigal) {
    const prodPos = worldRenderer.getSmoothProdigalPos(state.prodigal);
    const below = worldRenderer.projectToNormalizedScreen(prodPos.x, prodPos.y + 18);
    left = Math.round(below.nx * bezelW - bW / 2);
    top = Math.round(below.ny * bezelH + 6);
    if (top + bH > bezelH - 6) {
      const liftZ = Math.max(0, state.prodigal.z || 0);
      const above = worldRenderer.projectToNormalizedScreen(wx, wy - liftZ - 38);
      top = Math.round(above.ny * bezelH - bH - 6);
    }
  } else {
    const above = worldRenderer.projectToNormalizedScreen(wx, wy - 36);
    left = Math.round(above.nx * bezelW - bW / 2);
    top = Math.round(above.ny * bezelH - bH - 6);
    if (top < 6) {
      const below = worldRenderer.projectToNormalizedScreen(wx, wy + 14);
      top = Math.round(below.ny * bezelH + 4);
    }
  }

  left = Math.max(6, Math.min(bezelW - bW - 6, left));
  top = Math.max(6, Math.min(bezelH - bH - 6, top));

  el.worldBubble.style.left = `${left}px`;
  el.worldBubble.style.top = `${top}px`;
}

let wealthImpactTimer = null;
function triggerHudWealthImpact() {
  if (!el.hudPrimaryStat) return;
  el.hudPrimaryStat.classList.add('is-coin-impact');
  clearTimeout(wealthImpactTimer);
  wealthImpactTimer = setTimeout(() => {
    el.hudPrimaryStat?.classList.remove('is-coin-impact');
  }, 150);
}

function triggerSyncConfirm() {
  if (!state.activePromptId) return;
  audio.playSfx('confirm_ready');
  net.sendSyncConfirm(state.activePromptId);
}

function renderFrame(nowMs) {
  if (!state.isDashboardMode) {
    controls.pollGamepad();
  }

  if (!el.screenGame.hidden) {
    if (state.stage === 'PROLOGUE' || state.stage === 'EPILOGUE') {
      el.worldBubble.hidden = true;
      el.guiltTagsLayer.hidden = true;
      if (el.worldPopupsLayer) el.worldPopupsLayer.hidden = true;
      el.stageBriefingOverlay.hidden = true;
      const ctx = el.canvas.getContext('2d');
      comicPlayer.render(
        ctx,
        {
          sequence: state.stage,
          cutIndex: state.comicState?.cutIndex ?? 0,
          promptId: state.activePromptId || '',
          phase: state.comicState?.phase || 'PLAYING',
        },
        nowMs
      );
      if (
        state.stage === 'PROLOGUE' &&
        (state.comicState?.cutIndex ?? 0) === 2 &&
        (comicPlayer.depositActive || isDepositShowcaseHold())
      ) {
        comicPlayer.renderDepositOverlayOnLayer(
          el.fxOverlayLayer,
          {
            gameCanvas: el.canvas,
            hudTargetEl: el.hudPrimaryStat,
            screenEl: el.screenGame,
            onCoinImpact: triggerHudWealthImpact,
          },
          nowMs
        );
        updateTopHud(nowMs);
      } else if (el.fxOverlayLayer && !el.fxOverlayLayer.hidden) {
        comicPlayer.clearOverlayFx(el.fxOverlayLayer);
      }
      if (window.__GAME_STATE__) {
        const bounds = comicPlayer.getOverlayCoinMaxBounds?.() ?? null;
        window.__GAME_STATE__.overlayCoinCount = Number(comicPlayer.getOverlayCoinCount?.() ?? 0);
        window.__GAME_STATE__.overlayCoinCanvasActive = Boolean(
          comicPlayer.isOverlayCanvasActive?.() && el.fxOverlayLayer && !el.fxOverlayLayer.hidden
        );
        window.__GAME_STATE__.overlayCoinMaxBounds = bounds;
        window.__GAME_STATE__.overlayCoinBounds = bounds;
      }
    } else if (ARCADE_STAGES.includes(state.stage)) {
      if (el.fxOverlayLayer && !el.fxOverlayLayer.hidden) {
        comicPlayer.clearOverlayFx(el.fxOverlayLayer);
      }
      worldRenderer.render(state, nowMs);
      if (window.__GAME_STATE__) {
        window.__GAME_STATE__.footstepCount = Number(worldRenderer.lastFootstepCount || 0);
        window.__GAME_STATE__.noProgressSec = Number(state.stats?.noProgressSec ?? 0);
        window.__GAME_STATE__.selfCollapsed = Boolean(
          state.phase === 'SELF_COLLAPSE' || state.stats?.selfCollapse || state.prodigal?.kneeling
        );
        window.__GAME_STATE__.overlayCoinCount = 0;
        window.__GAME_STATE__.overlayCoinCanvasActive = false;
      }
      updateGuiltTagsDom();
      updateWorldPopupsDom();
      updateWorldBubblePosition(nowMs);
      if (state.stage.startsWith('STAGE_4') && state.phase === 'PLAYING') {
        audio.tickGuiltHeartbeat(state.stats.guilt || 0, nowMs);
      }
    }
  } else if (!el.screenComplete.hidden) {
    renderEndingStarSky(nowMs);
  }
  requestAnimationFrame(renderFrame);
}

// ============================================================================
// Network Event Wiring
// ============================================================================

net.on('connection_state', ({ connected }) => {
  leaderboardUi.setDashboardConnectionState(connected);
});

net.on('dashboard_reconnected', () => {
  leaderboardUi.fetchLatest();
});

net.on(S2C_TYPES.LEADERBOARD_UPDATE, (msg) => {
  leaderboardUi.updateData(msg);
  syncDebugState();
});

net.on(S2C_TYPES.ROOM_JOINED, (msg) => {
  state.playerId = msg.playerId;
  state.roomCode = msg.roomCode;
  state.teamName = msg.teamName || state.teamName || '순례자 팀';
  state.roleSeed = msg.roleSeed ?? state.roleSeed;
  state.previewDirsBySlot = msg.previewDirsBySlot || {};
  state.roomState = msg.roomState;
  state.slotIndex = msg.slotIndex;
  state.hostSlot = msg.hostSlot;
  state.solo = Boolean(msg.solo);
  state.stage = msg.stage;
  state.players = msg.players || [];
  leaderboardUi.setHighlightRoomCode(state.roomCode);
  syncRosterDerivedState();

  if (state.roomState === 'LOBBY') {
    if (state.solo && state.autoStartSoloPending) {
      state.autoStartSoloPending = false;
      net.startGame({
        debugStage: state.pendingDebugStage,
        windSeed: state.pendingWindSeed,
        skipBriefing: state.pendingSkipBriefing,
        roleSeed: state.pendingRoleSeed,
      });
    } else {
      setScreen('waiting');
      renderWaitingLobby();
    }
  } else if (state.roomState === 'COMPLETE') {
    enterStarryEnding();
  } else {
    setScreen('game');
    updateMyRoleAndControls();
    updateTopHud();
  }
  syncDebugState();
});

net.on(S2C_TYPES.ROOM_ROSTER, (msg) => {
  state.roomCode = msg.roomCode;
  state.teamName = msg.teamName || state.teamName;
  state.roleSeed = msg.roleSeed ?? state.roleSeed;
  state.previewDirsBySlot = msg.previewDirsBySlot || state.previewDirsBySlot;
  state.roomState = msg.roomState;
  state.hostSlot = msg.hostSlot;
  state.solo = Boolean(msg.solo);
  state.stage = msg.stage;
  state.players = msg.players || [];

  const meById = state.players.find((p) => p.playerId && p.playerId === state.playerId);
  if (meById) {
    state.slotIndex = meById.slotIndex;
  }
  syncRosterDerivedState();

  if (state.roomState === 'LOBBY') {
    setScreen('waiting');
    renderWaitingLobby();
  } else if (state.roomState === 'PLAYING') {
    setScreen('game');
    updateMyRoleAndControls();
    updateTopHud();
    renderSyncPromptDock();
  }
  syncDebugState();
});

net.on(S2C_TYPES.COMIC_STATE, (msg) => {
  state.stage = msg.sequence;
  state.phase = msg.phase || 'PLAYING';
  state.roomState = 'PLAYING';
  state.comicState = msg;
  state.activePromptId = msg.promptActive === false ? null : msg.promptId;
  state.confirmedSlots = msg.confirmedSlots || [];
  state.requiredCount = msg.requiredCount || 1;
  state.activeBubble = null;
  if (typeof msg.wealth === 'number') {
    state.stats.wealth = msg.wealth;
  }

  if (msg.phase === 'PROLOGUE_DEPOSIT_SHOWCASE') {
    comicPlayer.ensureShowcaseSynced(msg.showcaseTimerMs);
  } else if (msg.sequence !== 'PROLOGUE' || msg.cutIndex !== 2) {
    comicPlayer.depositActive = false;
    comicPlayer.clearOverlayFx(el.fxOverlayLayer);
  }

  setScreen('game');
  if (msg.phase !== 'PROLOGUE_DEPOSIT_SHOWCASE') {
    const cutData = comicPlayer.getCutMeta(msg.sequence, msg.cutIndex);
    if (cutData) {
      setNarrativeAndBubble(cutData.speaker, cutData.caption, 0, null);
    }
  }
  updateMyRoleAndControls();
  updateTopHud();
  renderSyncPromptDock();
  syncBgmToState();
  syncDebugState();
});

net.on(S2C_TYPES.STAGE_INIT, (msg) => {
  const isSameStageBriefUpdate = state.stage === msg.stage && state.comicState === null;
  state.stage = msg.stage;
  state.phase = msg.phase;
  state.roomState = 'PLAYING';
  if (msg.teamName) state.teamName = msg.teamName;
  if (msg.roleSeed !== undefined) state.roleSeed = msg.roleSeed;
  state.briefing = msg.briefing || STAGE_BRIEFINGS[msg.stage] || null;
  state.stats = { ...(msg.initialStats || state.stats || {}) };
  state.comicState = null;
  state.hordeShadows = [];
  state.gracePath = null;
  state.dawnWaveProgress = undefined;
  state.confirmedSlots = msg.confirmedSlots || [];
  state.requiredCount = msg.requiredCount || 1;
  state.activePromptId =
    msg.phase === 'STAGE_BRIEFING'
      ? msg.briefing?.promptId || PROMPT_IDS.STAGE_BRIEFING_CONFIRM
      : null;

  if (!isSameStageBriefUpdate) {
    state.activeBubble = null;
    const map = worldRenderer.maps.get(msg.stage);
    worldRenderer.resetStageSmoothing(map?.spawn || { x: 384, y: 672 });
    worldRenderer.lastRenderedStage = msg.stage;
    worldRenderer.screenFlash = null;
  }

  setScreen('game');
  if (msg.phase === 'STAGE_BRIEFING') {
    el.narrativeSpeaker.textContent = '안내';
    el.narrativeText.textContent =
      '새 장의 화살표를 확인하고 [출발하기!]를 누르면 시작합니다.';
  } else if (performance.now() >= state.narrativeHoldUntilMs) {
    setNarrativeAndBubble('SYSTEM', (STAGE_META[msg.stage]?.subtitle || '').replace(/\n/g, ' '), 0, null);
  }

  updateMyRoleAndControls();
  updateTopHud();
  renderSyncPromptDock();
  syncBgmToState();
  syncDebugState();
});

net.on(S2C_TYPES.STATE_SNAPSHOT, (msg) => {
  const prevPhase = state.phase;
  const prevBeat = state.climaxBeat;
  const wasKneeling = (state.prodigal?.guiltKneelMs || 0) > 0;

  state.lastTick = msg.tick;
  state.stage = msg.stage;
  state.phase = msg.phase;
  state.prodigal = msg.prodigal;
  state.waypoint = msg.objectiveWaypoint || msg.waypoint || null;
  state.activeDirs = msg.activeDirs || { UP: false, DOWN: false, LEFT: false, RIGHT: false };
  state.slotInputs = Array.isArray(msg.slotInputs) ? msg.slotInputs : [];
  state.stats = msg.stats || {};
  state.entities = msg.entities || [];
  state.hordeShadows = Array.isArray(msg.hordeShadows) ? msg.hordeShadows : [];
  state.gracePath = msg.gracePath || null;
  state.dawnWaveProgress = msg.dawnWaveProgress;
  state.shockwaves = msg.shockwaves || (msg.shockwave ? [msg.shockwave] : []);
  state.shockwave = msg.shockwave || state.shockwaves[0] || null;
  state.climaxBeat = msg.climaxBeat ?? msg.stats?.climaxBeat ?? 0;
  state.screenShakeMs = Number(msg.screenShakeMs ?? msg.stats?.screenShakeMs ?? 0);
  if (state.screenShakeMs > 0) {
    worldRenderer.triggerScreenShake?.(state.screenShakeMs);
  }
  state.stageRetries = Number(msg.stageRetries ?? msg.stats?.stageRetries ?? 0);
  state.roleChangedThisStage = Boolean(
    msg.roleChangedThisStage ?? didRoleChangeForStage(msg.stage, Math.max(1, state.players.length || 1))
  );

  const isNowKneeling = state.phase === 'PLAYING' && (state.prodigal?.guiltKneelMs || 0) > 0;
  if (wasKneeling !== isNowKneeling) {
    controls.setKneelMash(isNowKneeling);
    el.myRoleSummary.textContent = isNowKneeling
      ? '방향키 연타 회복!'
      : `내 방향: ${formatDirsKo(state.effectiveDirs)}`;
  }

  if (msg.promptId) {
    state.activePromptId = msg.promptId;
    state.confirmedSlots = msg.confirmedSlots || state.confirmedSlots;
    state.requiredCount = msg.requiredCount || state.requiredCount;
  } else if (state.phase === 'PLAYING' && state.activePromptId === PROMPT_IDS.STAGE_BRIEFING_CONFIRM) {
    state.activePromptId = null;
  }

  if (prevPhase !== msg.phase || prevBeat !== state.climaxBeat) {
    updateMyRoleAndControls();
    renderSyncPromptDock();
    syncBgmToState();
  }

  updateCompassAndTeammateStrip();
  updateTopHud();
  syncDebugState();
});

net.on(S2C_TYPES.NARRATIVE_EVENT, (msg) => {
  state.lastEventKey = msg.eventKey;
  if (msg.eventKey === 's3_wind_warn') {
    audio.playSfx('wind_warn');
  }
  if (
    typeof msg.eventKey === 'string' &&
    /^s[1-4]_[12]_start$/.test(msg.eventKey) &&
    state.phase === 'STAGE_BRIEFING'
  ) {
    state.phase = 'PLAYING';
    state.activePromptId = null;
    updateMyRoleAndControls();
    renderSyncPromptDock();
  }
  setNarrativeAndBubble(
    msg.speaker,
    msg.text,
    msg.durationMs ?? 0,
    typeof msg.x === 'number' && typeof msg.y === 'number' ? { x: msg.x, y: msg.y } : null,
    msg.eventKey || '',
    msg.phase || null
  );
  if (msg.promptId) {
    state.activePromptId = msg.promptId;
    state.confirmedSlots = msg.confirmedSlots || [];
    state.requiredCount = msg.requiredCount || 1;
    updateMyRoleAndControls();
    renderSyncPromptDock();
  }
  syncDebugState();
});

net.on(S2C_TYPES.FX_EVENT, (msg) => {
  if (msg.fx === FX_EVENTS.WEALTH_DEPOSIT) {
    comicPlayer.triggerDepositFx();
    audio.playSfx('wealth_deposit');
    return;
  }
  if (msg.fx === FX_EVENTS.SELF_COLLAPSE) {
    worldRenderer.triggerScreenShake?.(
      msg.screenShakeMs ?? msg.shakeMs ?? STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_SHAKE_MS ?? 650
    );
  }
  worldRenderer.triggerFx(msg, state.prodigal);

  const sfxMap = {
    [FX_EVENTS.TUG_OF_WAR]: 'tug_of_war',
    [FX_EVENTS.LUXURY_PICKUP]: 'luxury_pickup',
    [FX_EVENTS.BILL_BOMB]: 'bill_bomb',
    [FX_EVENTS.COIN_LEECH]: 'coin_leech',
    [FX_EVENTS.DEBT_HIT]: 'debt_hit',
    [FX_EVENTS.BANKRUPT]: 'bankrupt',
    [FX_EVENTS.SPOTLIGHT_ISOLATE]: 'spotlight_isolate',
    [FX_EVENTS.FLOOR_DROP]: 'floor_drop',
    [FX_EVENTS.PIG_LAUNCH]: 'pig_launch',
    [FX_EVENTS.CAROB_EAT]: 'carob_eat',
    [FX_EVENTS.CHECKPOINT_RESET]: 'checkpoint_reset',
    [FX_EVENTS.SWITCH_OPEN]: 'switch_open',
    [FX_EVENTS.TIMED_SWITCH_OPEN]: 'timed_switch_open',
    [FX_EVENTS.TIMED_GATE_CLOSE]: 'timed_gate_close',
    [FX_EVENTS.SLIP_SLIDE]: 'slip_slide',
    [FX_EVENTS.STEALTH_ALERT]: 'stealth_alert',
    [FX_EVENTS.BARREL_HIT]: 'barrel_hit',
    [FX_EVENTS.TRAP_ALERT]: 'trap_alert',
    [FX_EVENTS.CACTUS_BOUNCE]: 'cactus_bounce',
    THORN_PRICK: 'thorn_prick',
    [FX_EVENTS.THORN_STUN]: 'thorn_stun',
    [FX_EVENTS.WHIRLWIND_TELEPORT]: 'whirlwind_teleport',
    [FX_EVENTS.MIRAGE_FADE]: 'mirage_fade',
    [FX_EVENTS.SHADOW_HIT]: 'shadow_hit',
    [FX_EVENTS.GUILT_ECHO_HIT]: 'guilt_echo_hit',
    [FX_EVENTS.GUILT_OVERWHELM]: 'guilt_overwhelm',
    [FX_EVENTS.SELF_COLLAPSE]: 'self_collapse',
    [FX_EVENTS.GATE_LIGHT_BURST]: 'gate_light_burst',
    [FX_EVENTS.GRACE_PATH_CLEAVE]: 'grace_path_cleave',
    [FX_EVENTS.FATHER_RESCUE]: 'father_rescue',
    [FX_EVENTS.DAWN_EMBRACE]: 'dawn_embrace',
    TRIPLE_SHOCKWAVE: 'triple_shockwave',
    [FX_EVENTS.RESTORE_ROBE]: 'restore_robe',
  };
  if (sfxMap[msg.fx]) {
    audio.playSfx(sfxMap[msg.fx]);
  }
  syncBgmToState();
});

net.on(S2C_TYPES.GAME_COMPLETE, (msg) => {
  state.stage = 'COMPLETE';
  state.roomState = 'COMPLETE';
  state.activePromptId = null;
  state.activeBubble = null;
  state.completionSummary = msg?.summary || null;
  if (msg?.summary?.teamName) {
    state.teamName = msg.summary.teamName;
  }
  controls.releaseAll();
  enterStarryEnding();
});

net.on(S2C_TYPES.ERROR, (msg) => {
  if (msg.code === 'ROOM_NOT_FOUND' || msg.code === 'ALREADY_STARTED') {
    net.clearStoredSession();
  }
  showToast(msg.message || '요청을 처리할 수 없습니다.');
});

// ============================================================================
// UI Controls & Boot
// ============================================================================

function setEntryMode(mode = 'home', inviteCode = '') {
  const validMode = ['home', 'create', 'join', 'invite'].includes(mode) ? mode : 'home';
  state.entryMode = validMode;
  if (el.lobbyEntryPanel) {
    el.lobbyEntryPanel.dataset.entryMode = validMode;
    el.lobbyEntryPanel.classList.toggle('is-invite-mode', validMode === 'invite');
  }

  const code = normalizeRoomCode(inviteCode || el.roomCodeInput?.value || '');
  if (el.inviteCallout) {
    el.inviteCallout.hidden = validMode !== 'invite';
  }
  if (el.entrySubTitle) {
    el.entrySubTitle.textContent = validMode === 'join' ? '방 코드로 입장' : '새 방 만들기';
  }
  if (el.btnEntryBack) {
    el.btnEntryBack.textContent = validMode === 'invite' ? '다른 방 찾기' : '← 뒤로';
  }

  if (validMode === 'invite' && code.length === 4) {
    if (el.inviteCalloutTitle) el.inviteCalloutTitle.textContent = `초대받은 방 [${code}]`;
    el.btnJoinRoom.textContent = `[${code}] 방 바로 입장하기!`;
  } else {
    el.btnJoinRoom.textContent = '입장하기!';
  }
  syncDebugState();
}

el.btnModeCreate?.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  setEntryMode('create');
  el.teamNameInput?.focus();
});

el.btnModeJoin?.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  setEntryMode('join');
  el.roomCodeInput?.focus();
});

el.btnEntryBack?.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  if (state.entryMode === 'invite') {
    if (el.roomCodeInput) el.roomCodeInput.value = '';
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // ignore
    }
  }
  setEntryMode('home');
});

el.btnMuteToggle.addEventListener('click', () => {
  audio.toggleMute();
  refreshMuteButtonUi();
  if (!audio.muted) audio.playSfx('ui_tap');
  syncDebugState();
});

el.btnOpenLeaderboard?.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  leaderboardUi.openModal();
});

el.btnWaitLeaderboard?.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  leaderboardUi.openModal();
});

el.btnEndingLeaderboard?.addEventListener('click', () => {
  if (el.btnEndingLeaderboard.disabled) return;
  audio.playSfx('ui_tap');
  leaderboardUi.openModal();
});

el.btnCreateCoop.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  state.autoStartSoloPending = false;
  const nickname = getNickname();
  const teamName = getTeamName(nickname);
  net.createRoom({
    nickname,
    teamName,
    roleSeed: state.pendingRoleSeed,
    solo: false,
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
    skipBriefing: state.pendingSkipBriefing,
  });
});

el.btnStartSolo.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  state.autoStartSoloPending = true;
  const nickname = getNickname();
  const teamName = getTeamName(nickname);
  net.createRoom({
    nickname,
    teamName,
    roleSeed: state.pendingRoleSeed,
    solo: true,
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
    skipBriefing: state.pendingSkipBriefing,
  });
});

el.joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  audio.playSfx('ui_tap');
  const code = normalizeRoomCode(el.roomCodeInput.value);
  if (code.length !== 4) {
    showToast('4자리 방 코드를 입력해 주세요.');
    el.roomCodeInput.focus();
    return;
  }
  net.joinRoom({
    roomCode: code,
    nickname: getNickname(),
  });
});

el.btnStartGame.addEventListener('click', () => {
  audio.playSfx('confirm_ready');
  net.startGame({
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
    skipBriefing: state.pendingSkipBriefing,
    roleSeed: state.pendingRoleSeed,
  });
});

el.btnCopyInvite.addEventListener('click', async () => {
  audio.playSfx('ui_tap');
  const url = `${window.location.origin}/?room=${encodeURIComponent(state.roomCode || '')}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('초대 링크가 복사되었습니다! 카톡방에 공유해 주세요.', { info: true });
  } catch {
    showToast(`초대 코드: ${state.roomCode}`, { info: true });
  }
});

function handleExplicitLeaveToEntry() {
  audio.playSfx('ui_tap');
  leaderboardUi.closeModal();
  net.leaveRoom();
  clearEndingTimers();
  state.roomCode = null;
  state.teamName = '';
  state.roomState = 'LOBBY';
  state.stage = 'PROLOGUE';
  state.phase = 'STAGE_BRIEFING';
  state.endingPhase = null;
  state.completionSummary = null;
  state.activePromptId = null;
  state.activeBubble = null;
  state.players = [];
  state.slotInputs = [];
  state.assignedDirs = [];
  state.effectiveDirs = [];
  state.connectedCount = 0;
  leaderboardUi.setHighlightRoomCode(null);
  setEntryMode('home');
  setScreen('entry');
  syncDebugState();
}

el.btnLeaveLobby.addEventListener('click', handleExplicitLeaveToEntry);
el.btnGameLeave.addEventListener('click', handleExplicitLeaveToEntry);
el.btnReturnTitle.addEventListener('click', handleExplicitLeaveToEntry);

el.btnSyncConfirm.addEventListener('click', () => {
  triggerSyncConfirm();
});

// Boot & URL Query Hydration
(() => {
  try {
    const savedName = localStorage.getItem('rotp_nickname');
    if (savedName) el.nicknameInput.value = savedName;
    const savedTeam = localStorage.getItem('rotp_teamname');
    if (savedTeam && el.teamNameInput) el.teamNameInput.value = savedTeam;
  } catch {
    // ignore
  }

  const params = new URLSearchParams(window.location.search);
  const queryDashboard =
    params.get('dashboard') === '1' ||
    params.get('dashboard') === 'true' ||
    window.location.pathname === '/dashboard';
  const queryRoom = normalizeRoomCode(params.get('room') || '');
  const querySolo = params.get('solo') === '1' || params.get('solo') === 'true';
  const queryTeamName = params.get('teamName') || '';
  const queryDebugStage = params.get('debugStage') || undefined;
  const queryWindSeed = params.has('windSeed') ? Number(params.get('windSeed')) : undefined;
  const queryRoleSeed = params.has('roleSeed') ? Number(params.get('roleSeed')) : undefined;
  const querySkipBriefing = params.get('skipBriefing') === '1' || params.get('skipBriefing') === 'true';

  if (queryTeamName && el.teamNameInput) {
    el.teamNameInput.value = queryTeamName;
  }

  state.isDashboardMode = Boolean(queryDashboard);
  state.pendingDebugStage = queryDebugStage;
  state.pendingWindSeed = queryWindSeed;
  state.pendingRoleSeed = queryRoleSeed;
  state.pendingSkipBriefing = querySkipBriefing;

  if (state.isDashboardMode) {
    net.dashboardMode = true;
    setScreen('dashboard');
    leaderboardUi.fetchLatest();
    syncDebugState();
    net.connect({
      onOpen: () => {
        net.subscribeDashboard(true);
      },
    });
    return;
  }

  if (queryRoom.length === 4) {
    el.roomCodeInput.value = queryRoom;
    setEntryMode('invite', queryRoom);
    const existingStored = net.loadStoredSession();
    if (existingStored && existingStored.roomCode !== queryRoom) {
      net.clearStoredSession();
    }
  } else {
    setEntryMode('home');
  }

  leaderboardUi.fetchLatest();
  syncLayoutAndGamepadUi();
  syncDebugState();
  requestAnimationFrame(renderFrame);

  net.connect({
    onOpen: () => {
      if (querySolo) {
        net.clearStoredSession();
        state.autoStartSoloPending = params.get('lobby') !== '1';
        const nickname = getNickname();
        net.createRoom({
          nickname,
          teamName: getTeamName(nickname),
          roleSeed: queryRoleSeed,
          solo: true,
          debugStage: queryDebugStage,
          windSeed: queryWindSeed,
          skipBriefing: querySkipBriefing,
        });
        return;
      }

      const stored = net.loadStoredSession();
      if (stored && (!queryRoom || queryRoom === stored.roomCode)) {
        net.joinRoom({
          roomCode: stored.roomCode,
          nickname: stored.nickname || getNickname(),
          reconnectToken: stored.reconnectToken,
        });
      }
    },
  });
})();
