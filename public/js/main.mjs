// public/js/main.mjs
// v2.1 Main client orchestrator for 「Way Back Home — 돌아온 탕자: 함께 집으로」
// Integrates Lobby Logo, STAGE_BRIEFING Card, 2D WorldRenderer, ComicPlayer Cut 3 Showcase,
// ChiptuneAudio, 2D-projected Korean speech bubbles, Minimalist Starry Ending, and window.__GAME_STATE__.

import {
  ARCADE_STAGES,
  DIR_META,
  FX_EVENTS,
  PROMPT_IDS,
  STAGE_BRIEFINGS,
  STAGE_CONFIG,
  STAGE_META,
  WIND_VECTORS_8,
  getAssignedDirections,
  getStageRotationIndex,
} from '/shared/constants.mjs';
import { S2C_TYPES, normalizeRoomCode, sanitizeNickname } from '/shared/protocol.mjs';
import { ChiptuneAudio } from '/js/audio.mjs';
import { ComicPlayer } from '/js/comic-player.mjs';
import { TouchControls } from '/js/controls.mjs';
import { GameNet } from '/js/net.mjs';
import { renderQrSvg } from '/js/qr-mini.mjs';
import { WorldRenderer } from '/js/renderer.mjs';

const SPEAKER_LABELS_KO = Object.freeze({
  NARRATOR: '해설',
  PRODIGAL: '둘째 아들',
  TEMPTRESS: '유혹의 소리',
  FALSE_FRIEND: '거짓 친구',
  CREDITOR: '추심원',
  ACCUSER: '정죄의 그림자',
  FATHER: '아버지',
  ELDER_BROTHER: '맏아들',
  SYSTEM: '알림',
});

// NARRATIVE_SCRIPT.md v2.1 §§1–4 exact prompt CTA labels
const PROMPT_UI_META = Object.freeze({
  [PROMPT_IDS.PROLOGUE_CUT_0]: {
    button: '다음 장면 (1/4)',
    hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.',
  },
  [PROMPT_IDS.PROLOGUE_CUT_1]: {
    button: '다음 장면 (2/4)',
    hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.',
  },
  [PROMPT_IDS.PROLOGUE_ACCEPT]: {
    button: '아버지의 유산 두 손으로 받기',
    hint: '황금 주머니의 유산을 조원 모두가 두 손으로 함께 받습니다.',
  },
  [PROMPT_IDS.PROLOGUE_CUT_3]: {
    button: '먼 나라로 출발하기',
    hint: '유산 ₩ 100,000,000을 품고 먼 나라로 함께 출발합니다.',
  },
  [PROMPT_IDS.STAGE_BRIEFING_CONFIRM]: {
    button: '목표 확인 · 출발하기',
    hint: '내 담당 화살표와 스테이지 목표를 확인하고 함께 출발하세요!',
  },
  [PROMPT_IDS.STAGE2_REPENT]: {
    button: '아버지께 잘못을 빌고 집으로 돌아가자',
    hint: '신기루가 흩어진 모래 언덕에서 함께 회개의 결단을 내립니다.',
  },
  [PROMPT_IDS.STAGE3_REPENT]: {
    button: '하늘과 아버지께로 돌아가기',
    hint: '모래폭풍이 멎은 회개의 마루에서 함께 고백을 드립니다.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_0]: {
    button: '다음 장면 (1/4)',
    hint: '조원들과 함께 에필로그를 읽어 보세요.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_1]: {
    button: '다음 장면 (2/4)',
    hint: '조원들과 함께 에필로그를 읽어 보세요.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_2]: {
    button: '다음 장면 (3/4)',
    hint: '조원들과 함께 에필로그를 읽어 보세요.',
  },
  [PROMPT_IDS.EPILOGUE_COMPLETE]: {
    button: '엔딩으로',
    hint: '여정의 마지막 별밤으로 함께 나아갑니다.',
  },
});

const UI_ICONS = Object.freeze({
  coin: '/assets/ui/icon_coin.png',
  carob: '/assets/ui/icon_carob.png',
  wind: '/assets/ui/icon_wind_arrow.png',
  ring: '/assets/ui/icon_grace_ring.png',
});

// Pre-seeded twinkling stars for the Minimalist Judean Starry Night Ending
const ENDING_STARS = Array.from({ length: 58 }, (_, i) => ({
  x: (i * 53 + 17) % 320,
  y: (i * 37 + 11) % 410,
  size: i % 7 === 0 ? 2 : 1,
  phase: i * 0.65,
  speed: 0.0018 + (i % 5) * 0.0007,
  color: i % 5 === 0 ? '#FFF099' : i % 4 === 0 ? '#A8E0E8' : '#FFF6E3',
}));

const state = {
  playerId: null,
  roomCode: null,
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
  },
  waypoint: null,
  stats: {},
  entities: [],
  shockwaves: [],
  shockwave: null,
  climaxBeat: 0,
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
  endingPhase: null, // 'LOGO_HOLD' | 'CLOSING_LINES' | 'READY' | null
  endingLinesTimer: null,
  endingUnlockTimer: null,
  autoStartSoloPending: false,
  pendingDebugStage: undefined,
  pendingWindSeed: undefined,
  pendingSkipBriefing: false,
  narrativeClearTimer: null,
};

const el = {
  app: document.getElementById('app'),
  toast: document.getElementById('toast-banner'),
  screenLobby: document.getElementById('screen-lobby'),
  lobbyEntryPanel: document.getElementById('lobby-entry-panel'),
  lobbyWaitPanel: document.getElementById('lobby-wait-panel'),
  inviteCallout: document.getElementById('invite-callout'),
  inviteCalloutTitle: document.getElementById('invite-callout-title'),
  nicknameInput: document.getElementById('nickname-input'),
  roomCodeInput: document.getElementById('room-code-input'),
  joinForm: document.getElementById('join-room-form'),
  btnJoinRoom: document.getElementById('btn-join-room'),
  btnCreateCoop: document.getElementById('btn-create-coop'),
  btnStartSolo: document.getElementById('btn-start-solo'),
  roomQrBox: document.getElementById('room-qr-box'),
  lobbyRoomCode: document.getElementById('lobby-room-code'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  btnLeaveLobby: document.getElementById('btn-leave-lobby'),
  lobbyCountBadge: document.getElementById('lobby-count-badge'),
  lobbySlotList: document.getElementById('lobby-slot-list'),
  lobbyStatusHint: document.getElementById('lobby-status-hint'),
  btnStartGame: document.getElementById('btn-start-game'),

  screenGame: document.getElementById('screen-game'),
  hudRoomBadge: document.getElementById('hud-room-badge'),
  hudStageTitle: document.getElementById('hud-stage-title'),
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
  guiltTagsLayer: document.getElementById('guilt-tags-layer'),
  worldBubble: document.getElementById('world-speech-bubble'),
  bubbleSpeaker: document.getElementById('bubble-speaker'),
  bubbleText: document.getElementById('bubble-text'),
  stageBriefingOverlay: document.getElementById('stage-briefing-overlay'),
  briefingStageTitle: document.getElementById('briefing-stage-title'),
  briefingObjective: document.getElementById('briefing-objective'),
  briefingWarning: document.getElementById('briefing-warning'),
  briefingMyArrows: document.getElementById('briefing-my-arrows'),
  narrativeSpeaker: document.getElementById('narrative-speaker'),
  narrativeText: document.getElementById('narrative-text'),
  myRoleSummary: document.getElementById('my-role-summary'),
  teamOnlinePill: document.getElementById('team-online-pill'),
  compassLeds: [...document.querySelectorAll('[data-compass]')],
  touchPadContainer: document.getElementById('touch-pad-container'),
  syncPromptPanel: document.getElementById('sync-prompt-panel'),
  syncPromptHint: document.getElementById('sync-prompt-hint'),
  syncCountBadge: document.getElementById('sync-count-badge'),
  syncSlotChecks: document.getElementById('sync-slot-checks'),
  btnSyncConfirm: document.getElementById('btn-sync-confirm'),

  screenComplete: document.getElementById('screen-complete'),
  endingSkyCanvas: document.getElementById('ending-sky-canvas'),
  endingClosingLines: document.getElementById('ending-closing-lines'),
  btnReturnTitle: document.getElementById('btn-return-title'),
};

const net = new GameNet();
const audio = new ChiptuneAudio();
const comicPlayer = new ComicPlayer();
const worldRenderer = new WorldRenderer(el.canvas);
worldRenderer.preloadAssets().then(() => syncDebugState());

const controls = new TouchControls({
  padContainer: el.touchPadContainer,
  onInputChange: (dirs, seq) => {
    net.sendInputState(seq, dirs);
    for (const d of state.effectiveDirs) {
      state.activeDirs[d] = Boolean(dirs[d]);
    }
    updateCompassLeds();
    syncDebugState();
  },
  onConfirmAction: () => {
    if (state.activePromptId && !el.syncPromptPanel.hidden && !el.btnSyncConfirm.hidden) {
      triggerSyncConfirm();
      return true;
    }
    return false;
  },
});

function refreshMuteButtonUi() {
  el.btnMuteToggle.classList.toggle('is-muted', audio.muted);
  el.btnMuteToggle.setAttribute('aria-pressed', audio.muted ? 'true' : 'false');
  el.btnMuteToggle.textContent = audio.muted ? '무음' : '음향';
}
refreshMuteButtonUi();

function syncBgmToState() {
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
  window.__GAME_STATE__ = {
    roomCode: state.roomCode,
    roomState: state.roomState,
    stage: state.stage,
    phase: state.phase,
    slotIndex: state.slotIndex,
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
    waypoint: state.waypoint ? { ...state.waypoint } : null,
    objectiveWaypoint: state.waypoint ? { ...state.waypoint } : null,
    briefing: state.briefing ? { ...state.briefing } : null,
    stats: { ...state.stats },
    entitiesCount: state.entities.length,
    climaxBeat: state.climaxBeat,
    shockwavesCount: state.shockwaves.length,
    activePromptId: state.activePromptId,
    activePrompts: state.activePromptId ? [state.activePromptId] : [],
    confirmedSlots: [...state.confirmedSlots],
    requiredCount: state.requiredCount,
    endingPhase: state.endingPhase,
    lastTick: state.lastTick,
    connectedCount: state.connectedCount,
    lastEventKey: state.lastEventKey,
    audioMuted: audio.muted,
    assetsReady: worldRenderer.assetsReady,
    players: state.players.map((p) => ({ ...p })),
  };
}

function clearEndingTimers() {
  clearTimeout(state.endingLinesTimer);
  clearTimeout(state.endingUnlockTimer);
  state.endingLinesTimer = null;
  state.endingUnlockTimer = null;
}

function enterStarryEnding() {
  if (state.endingPhase !== null && !el.screenComplete.hidden) {
    return;
  }
  clearEndingTimers();
  state.endingPhase = 'LOGO_HOLD';
  el.endingClosingLines.classList.remove('is-visible');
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

  // Twinkling pixel stars across Judean night sky
  for (const s of ENDING_STARS) {
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(nowMs * s.speed + s.phase));
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = s.color;
    ctx.fillRect(s.x, s.y, s.size, s.size);
  }
  ctx.globalAlpha = 1;

  // Distant Judean olive hill silhouette along the bottom horizon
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
  el.app.dataset.screen = mode;
  el.screenLobby.hidden = mode !== 'entry' && mode !== 'waiting';
  el.lobbyEntryPanel.hidden = mode !== 'entry';
  el.lobbyWaitPanel.hidden = mode !== 'waiting';
  el.screenGame.hidden = mode !== 'game';
  el.screenComplete.hidden = mode !== 'complete';

  if (mode !== 'game') {
    controls.setEnabled(false);
    el.worldBubble.hidden = true;
    el.guiltTagsLayer.hidden = true;
    el.stageBriefingOverlay.hidden = true;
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
    const dirs = p ? p.effectiveDirs : getAssignedDirections(previewCount, 'STAGE_1_1', s);
    for (const dir of dirs) {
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
      ? `여정 시작하기 (${connectedPlayers.length}인)`
      : `최소 2명 필요 (현재 ${connectedPlayers.length}/2명)`;
    el.lobbyStatusHint.textContent = readyToStart
      ? '조원이 준비되었습니다! 버튼을 눌러 함께 출발하세요.'
      : '초대 코드 또는 QR로 조원 1명 이상이 더 입장하면 시작됩니다.';
  } else {
    el.btnStartGame.hidden = true;
    const hostPlayer = state.players.find((p) => p.slotIndex === state.hostSlot);
    el.lobbyStatusHint.textContent = `방장(${hostPlayer?.nickname || 'P1'})이 여정을 시작하기를 기다리는 중…`;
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

  el.briefingMyArrows.innerHTML = '';
  if (state.effectiveDirs.length === 4) {
    const chip = document.createElement('span');
    chip.className = 'briefing-arrow-chip';
    chip.textContent = '▲ ▼ ◀ ▶ 4방향 전체';
    el.briefingMyArrows.appendChild(chip);
  } else {
    for (const dir of state.effectiveDirs) {
      const chip = document.createElement('span');
      chip.className = 'briefing-arrow-chip';
      chip.textContent = `${DIR_META[dir].arrow} ${DIR_META[dir].ko}`;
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

  el.myRoleSummary.textContent = cutsceneLocked
    ? '연출 진행 중'
    : `내 방향: ${formatDirsKo(state.effectiveDirs)}`;
  el.teamOnlinePill.textContent = `${state.connectedCount}명 연결`;

  const showPad = isArcadePlayable || cutsceneLocked;
  el.touchPadContainer.hidden = !showPad;
  el.touchPadContainer.classList.toggle('is-cutscene-locked', cutsceneLocked);
  el.syncPromptPanel.hidden = Boolean(showPad || (!state.activePromptId && !showcaseHold));

  if (!isArcadePlayable) {
    state.activeDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    updateCompassLeds();
  }

  controls.configure({
    assignedDirs: state.assignedDirs,
    effectiveDirs: state.effectiveDirs,
    enabled: isArcadePlayable,
  });

  updateStageBriefingOverlay();
}

function updateCompassLeds() {
  for (const led of el.compassLeds) {
    const dir = led.dataset.compass;
    led.classList.toggle('is-lit', Boolean(state.activeDirs[dir]));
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

function updateTopHud(nowMs = performance.now()) {
  el.hudRoomBadge.textContent = state.roomCode || '----';
  const meta = STAGE_META[state.stage] || STAGE_META.PROLOGUE;
  el.hudStageTitle.textContent = meta.title;

  el.hudMeterFill.classList.remove('is-danger', 'is-olive');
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
    el.hudSecondaryStat.textContent = `유혹 ${state.stats.temptationHits || 0}회`;
    return;
  }

  if (state.stage.startsWith('STAGE_2')) {
    setHudIcon(UI_ICONS.carob, 0);
    const hunger = Math.round(state.stats.hunger ?? 100);
    const speedPct = Math.round((state.stats.speedMul ?? 1) * 100);
    el.hudStatLabel.textContent = `허기 ${hunger}%`;
    el.hudMeterFill.style.width = `${hunger}%`;
    el.hudMeterFill.classList.add(hunger <= 30 ? 'is-danger' : 'is-olive');
    el.hudSecondaryStat.textContent = `속도 ${speedPct}%`;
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
    setHudIcon(UI_ICONS.ring, 0);
    const progress = state.phase === 'RESTORATION_CUTSCENE' ? 100 : computeDistanceProgressPct();
    el.hudStatLabel.textContent =
      state.phase === 'RESTORATION_CUTSCENE'
        ? '아버지의 품 회복!'
        : state.phase === 'FATHER_RESCUE'
          ? '달려오시는 아버지!'
          : state.phase === 'ENCIRCLEMENT_STUN'
            ? '정죄의 포위망!'
            : '아버지 집까지';
    el.hudMeterFill.style.width = `${progress}%`;
    el.hudSecondaryStat.textContent = `${progress}%`;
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
    el.syncPromptHint.textContent = '✦ 아버지의 유산 ₩ 100,000,000 수령 중… ✦';
    el.syncCountBadge.hidden = true;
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

  el.syncPromptHint.textContent = meta.hint;
  el.syncCountBadge.textContent = `${confirmedCount} / ${state.requiredCount}명 준비됨`;

  el.syncSlotChecks.innerHTML = '';
  for (const p of state.players) {
    if (!p.connected) continue;
    const pill = document.createElement('span');
    const ready = state.confirmedSlots.includes(p.slotIndex);
    pill.className = `sync-slot-pill${ready ? ' is-ready' : ''}`;
    pill.textContent = `P${p.slotIndex + 1} ${p.nickname} ${ready ? '✓' : '…'}`;
    el.syncSlotChecks.appendChild(pill);
  }

  el.btnSyncConfirm.classList.toggle('is-confirmed', iConfirmed);
  el.btnSyncConfirm.textContent = iConfirmed
    ? `✓ 준비 완료 (${confirmedCount}/${state.requiredCount}) — 조원 대기 중`
    : meta.button;
}

function setNarrativeAndBubble(speaker, text, durationMs = 0, worldAnchor = null) {
  clearTimeout(state.narrativeClearTimer);
  el.narrativeSpeaker.textContent = SPEAKER_LABELS_KO[speaker] || '안내';
  el.narrativeText.textContent = text;
  state.narrativeHoldUntilMs = durationMs > 0 ? performance.now() + durationMs : 0;

  // Create viewport-clamped in-world speech bubble for embodied world characters
  // (suppress during ENCIRCLEMENT_STUN / FATHER_RESCUE so the 40-shadow ring & Father sprint stay 100% clear;
  //  updateWorldBubblePosition also hides while STAGE_BRIEFING is still open so stage-start bubbles never get lost!)
  if (
    ARCADE_STAGES.includes(state.stage) &&
    state.phase !== 'ENCIRCLEMENT_STUN' &&
    state.phase !== 'FATHER_RESCUE' &&
    speaker !== 'SYSTEM' &&
    speaker !== 'NARRATOR'
  ) {
    const ttl = durationMs > 0 ? durationMs : 3500;
    state.activeBubble = {
      speaker,
      text,
      worldX: worldAnchor?.x ?? null,
      worldY: worldAnchor?.y ?? null,
      expiresAtMs: durationMs === 0 ? Infinity : performance.now() + ttl,
    };
    el.worldBubble.dataset.speaker = speaker;
    el.bubbleSpeaker.textContent = SPEAKER_LABELS_KO[speaker] || '대사';
    el.bubbleText.textContent = text;
  } else {
    state.activeBubble = null;
    el.worldBubble.hidden = true;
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

function updateWorldBubblePosition(nowMs) {
  const b = state.activeBubble;
  if (
    !b ||
    nowMs > b.expiresAtMs ||
    !ARCADE_STAGES.includes(state.stage) ||
    state.phase === 'STAGE_BRIEFING' ||
    state.phase === 'ENCIRCLEMENT_STUN' ||
    state.phase === 'FATHER_RESCUE'
  ) {
    el.worldBubble.hidden = true;
    return;
  }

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

  el.worldBubble.hidden = false;
  const bezelW = el.canvasBezel.clientWidth;
  const bezelH = el.canvasBezel.clientHeight;
  if (bezelW <= 0 || bezelH <= 0) return;

  const bW = el.worldBubble.offsetWidth;
  const bH = el.worldBubble.offsetHeight;

  let left;
  let top;

  // Place bubble BELOW prodigal during PLAYING and northern climax scenes so Throne,
  // waving Mirage Father, and Banquet Table stay clear!
  const placeBelowProdigal =
    (b.speaker === 'PRODIGAL' && state.phase === 'PLAYING') ||
    state.phase === 'BANKRUPTCY_CLIMAX' ||
    state.phase === 'STAGE2_MIRAGE_CLIMAX' ||
    state.phase === 'RESTORATION_CUTSCENE';

  if (placeBelowProdigal) {
    const prodPos = worldRenderer.getSmoothProdigalPos(state.prodigal);
    const liftZ = Math.max(0, state.prodigal.z || 0);
    const offsetDown = state.phase === 'PLAYING' ? 16 : 12;
    const below = worldRenderer.projectToNormalizedScreen(prodPos.x, prodPos.y + offsetDown);
    left = Math.round(below.nx * bezelW - bW / 2);
    top = Math.round(below.ny * bezelH + 6);
    if (top + bH > bezelH - 6) {
      const above = worldRenderer.projectToNormalizedScreen(wx, wy - liftZ - 38);
      top = Math.round(above.ny * bezelH - bH - 6);
    }
  } else {
    const above = worldRenderer.projectToNormalizedScreen(wx, wy - 36);
    left = Math.round(above.nx * bezelW - bW / 2);
    top = Math.round(above.ny * bezelH - bH - 6);
    if (top < 6) {
      const below = worldRenderer.projectToNormalizedScreen(wx, wy + 8);
      top = Math.round(below.ny * bezelH + 4);
    }
  }

  left = Math.max(6, Math.min(bezelW - bW - 6, left));
  top = Math.max(6, Math.min(bezelH - bH - 6, top));

  el.worldBubble.style.left = `${left}px`;
  el.worldBubble.style.top = `${top}px`;
}

function triggerSyncConfirm() {
  if (!state.activePromptId) return;
  audio.playSfx('confirm_ready');
  net.sendSyncConfirm(state.activePromptId);
}

function renderFrame(nowMs) {
  if (!el.screenGame.hidden) {
    if (state.stage === 'PROLOGUE' || state.stage === 'EPILOGUE') {
      el.worldBubble.hidden = true;
      el.guiltTagsLayer.hidden = true;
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
      if (comicPlayer.depositActive || isDepositShowcaseHold()) {
        updateTopHud(nowMs);
      }
    } else if (ARCADE_STAGES.includes(state.stage)) {
      worldRenderer.render(state, nowMs);
      updateGuiltTagsDom();
      updateWorldBubblePosition(nowMs);
    }
  } else if (!el.screenComplete.hidden) {
    renderEndingStarSky(nowMs);
  }
  requestAnimationFrame(renderFrame);
}

// ============================================================================
// Network Event Wiring
// ============================================================================

net.on(S2C_TYPES.ROOM_JOINED, (msg) => {
  state.playerId = msg.playerId;
  state.roomCode = msg.roomCode;
  state.roomState = msg.roomState;
  state.slotIndex = msg.slotIndex;
  state.hostSlot = msg.hostSlot;
  state.solo = Boolean(msg.solo);
  state.stage = msg.stage;
  state.players = msg.players || [];
  syncRosterDerivedState();

  if (state.roomState === 'LOBBY') {
    if (state.solo && state.autoStartSoloPending) {
      state.autoStartSoloPending = false;
      net.startGame({
        debugStage: state.pendingDebugStage,
        windSeed: state.pendingWindSeed,
        skipBriefing: state.pendingSkipBriefing,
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
  state.briefing = msg.briefing || STAGE_BRIEFINGS[msg.stage] || null;
  state.stats = { ...(msg.initialStats || state.stats || {}) };
  state.comicState = null;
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
  }

  setScreen('game');
  if (msg.phase === 'STAGE_BRIEFING') {
    el.narrativeSpeaker.textContent = '안내';
    el.narrativeText.textContent =
      '장마다 담당 방향이 순환됩니다! 모든 조원이 [목표 확인 · 출발하기]를 누르면 시작합니다.';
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
  state.lastTick = msg.tick;
  state.stage = msg.stage;
  state.phase = msg.phase;
  state.prodigal = msg.prodigal;
  state.waypoint = msg.objectiveWaypoint || msg.waypoint || null;
  state.activeDirs = msg.activeDirs;
  state.stats = msg.stats || {};
  state.entities = msg.entities || [];
  state.shockwaves = msg.shockwaves || (msg.shockwave ? [msg.shockwave] : []);
  state.shockwave = msg.shockwave || state.shockwaves[0] || null;
  state.climaxBeat = msg.climaxBeat || 0;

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

  updateCompassLeds();
  updateTopHud();
  syncDebugState();
});

net.on(S2C_TYPES.NARRATIVE_EVENT, (msg) => {
  state.lastEventKey = msg.eventKey;
  if (msg.eventKey === 's3_wind_warn') {
    audio.playSfx('wind_warn');
  }
  // Immediately transition STAGE_BRIEFING -> PLAYING when the stage-start line arrives
  // (before the next STATE_SNAPSHOT tick) so opening character world bubbles always pop cleanly!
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
    typeof msg.x === 'number' && typeof msg.y === 'number' ? { x: msg.x, y: msg.y } : null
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
  worldRenderer.triggerFx(msg, state.prodigal);

  const sfxMap = {
    [FX_EVENTS.COIN_LEECH]: 'coin_leech',
    [FX_EVENTS.DEBT_HIT]: 'debt_hit',
    [FX_EVENTS.BANKRUPT]: 'bankrupt',
    [FX_EVENTS.SPOTLIGHT_ISOLATE]: 'spotlight_isolate',
    [FX_EVENTS.FLOOR_DROP]: 'floor_drop',
    [FX_EVENTS.PIG_LAUNCH]: 'pig_launch',
    [FX_EVENTS.CAROB_EAT]: 'carob_eat',
    [FX_EVENTS.CHECKPOINT_RESET]: 'checkpoint_reset',
    [FX_EVENTS.SWITCH_OPEN]: 'switch_open',
    [FX_EVENTS.TRAP_ALERT]: 'trap_alert',
    [FX_EVENTS.THORN_PRICK]: 'thorn_prick',
    [FX_EVENTS.MIRAGE_FADE]: 'mirage_fade',
    [FX_EVENTS.SHADOW_HIT]: 'shadow_hit',
    [FX_EVENTS.GATE_LIGHT_BURST]: 'gate_light_burst',
    [FX_EVENTS.FATHER_RESCUE]: 'father_rescue',
    [FX_EVENTS.TRIPLE_SHOCKWAVE]: 'triple_shockwave',
    [FX_EVENTS.RESTORE_ROBE]: 'restore_robe',
  };
  if (sfxMap[msg.fx]) {
    audio.playSfx(sfxMap[msg.fx]);
  }
  syncBgmToState();
});

net.on(S2C_TYPES.GAME_COMPLETE, () => {
  state.stage = 'COMPLETE';
  state.roomState = 'COMPLETE';
  state.activePromptId = null;
  state.activeBubble = null;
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

function configureInviteEntryUi(inviteCode) {
  const hasInvite = inviteCode && inviteCode.length === 4;
  el.lobbyEntryPanel.classList.toggle('is-invite-mode', Boolean(hasInvite));
  el.inviteCallout.hidden = !hasInvite;

  if (hasInvite) {
    el.inviteCalloutTitle.textContent = `초대받은 방 [${inviteCode}] 참가`;
    el.btnJoinRoom.classList.remove('btn-crimson');
    el.btnJoinRoom.classList.add('btn-gold');
    el.btnJoinRoom.textContent = `방 [${inviteCode}] 참가`;
    el.btnCreateCoop.classList.remove('btn-gold');
    el.btnCreateCoop.classList.add('btn-muted');
  } else {
    el.btnJoinRoom.classList.remove('btn-gold');
    el.btnJoinRoom.classList.add('btn-crimson');
    el.btnJoinRoom.textContent = '방 참가';
    el.btnCreateCoop.classList.remove('btn-muted');
    el.btnCreateCoop.classList.add('btn-gold');
  }
}

el.btnMuteToggle.addEventListener('click', () => {
  audio.toggleMute();
  refreshMuteButtonUi();
  if (!audio.muted) audio.playSfx('ui_tap');
  syncDebugState();
});

el.btnCreateCoop.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  state.autoStartSoloPending = false;
  net.createRoom({
    nickname: getNickname(),
    solo: false,
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
    skipBriefing: state.pendingSkipBriefing,
  });
});

el.btnStartSolo.addEventListener('click', () => {
  audio.playSfx('ui_tap');
  state.autoStartSoloPending = true;
  net.createRoom({
    nickname: getNickname(),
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
  net.leaveRoom();
  clearEndingTimers();
  state.roomCode = null;
  state.roomState = 'LOBBY';
  state.stage = 'PROLOGUE';
  state.phase = 'STAGE_BRIEFING';
  state.endingPhase = null;
  state.activePromptId = null;
  state.activeBubble = null;
  state.players = [];
  state.assignedDirs = [];
  state.effectiveDirs = [];
  state.connectedCount = 0;
  configureInviteEntryUi('');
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
  } catch {
    // ignore
  }

  const params = new URLSearchParams(window.location.search);
  const queryRoom = normalizeRoomCode(params.get('room') || '');
  const querySolo = params.get('solo') === '1' || params.get('solo') === 'true';
  const queryDebugStage = params.get('debugStage') || undefined;
  const queryWindSeed = params.has('windSeed') ? Number(params.get('windSeed')) : undefined;
  const querySkipBriefing = params.get('skipBriefing') === '1' || params.get('skipBriefing') === 'true';

  state.pendingDebugStage = queryDebugStage;
  state.pendingWindSeed = queryWindSeed;
  state.pendingSkipBriefing = querySkipBriefing;

  if (queryRoom.length === 4) {
    el.roomCodeInput.value = queryRoom;
    configureInviteEntryUi(queryRoom);
    const existingStored = net.loadStoredSession();
    if (existingStored && existingStored.roomCode !== queryRoom) {
      net.clearStoredSession();
    }
  } else {
    configureInviteEntryUi('');
  }

  syncDebugState();
  requestAnimationFrame(renderFrame);

  net.connect({
    onOpen: () => {
      if (querySolo) {
        net.clearStoredSession();
        state.autoStartSoloPending = params.get('lobby') !== '1';
        net.createRoom({
          nickname: getNickname(),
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
