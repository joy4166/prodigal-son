// public/js/main.mjs
// Main client controller for 「돌아온 탕자: 함께 집으로」
// Coordinates Lobby, NDS Dual-Screen Shell, Canvas rendering, Cooperative Prompts,
// Reflection Card, and QA observability hook (window.__GAME_STATE__).

import {
  ARCADE_STAGES,
  DIRS,
  DIR_META,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  PROMPT_IDS,
  STAGE_CONFIG,
  STAGE_META,
  WIND_VECTORS_8,
  getAssignedDirections,
} from '/shared/constants.mjs';
import { S2C_TYPES, normalizeRoomCode, sanitizeNickname } from '/shared/protocol.mjs';
import { TouchControls } from '/js/controls.mjs';
import { GameNet } from '/js/net.mjs';
import { renderQrSvg } from '/js/qr-mini.mjs';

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

// Exact Korean comic captions & prompt labels from docs/NARRATIVE_SCRIPT.md v1.1
const COMIC_DATA = Object.freeze({
  PROLOGUE: [
    {
      file: '/assets/comics/prologue_1.png',
      speaker: 'NARRATOR',
      caption:
        '아버지의 집엔 부족한 것이 없었지만,\n둘째의 눈은 늘 담장 너머를 향했습니다.\n"저곳엔 훨씬 더 빛나는 자유가 있을 거야…"',
    },
    {
      file: '/assets/comics/prologue_2.png',
      speaker: 'PRODIGAL',
      caption:
        '어느 날, 둘째는 살아계신 아버지 앞에서\n차마 해선 안 될 말을 꺼내고 말았습니다.\n"아버지, 내게 돌아올 분깃을 지금 주세요."',
    },
    {
      file: '/assets/comics/prologue_3.png',
      speaker: 'NARRATOR',
      caption:
        '아버지는 꾸짖지도, 억지로 잡지도 않으셨습니다.\n그저 떨리는 손으로 자신의 살림을 쪼개어\n아들의 두 손에 묵직한 유산을 쥐여 주셨습니다.',
    },
    {
      file: '/assets/comics/prologue_4.png',
      speaker: 'NARRATOR',
      caption:
        '아들은 아버지를 등지고 대문 밖으로 떠났습니다.\n문턱에서 끝까지 뒷모습을 바라보시는 그 눈빛이\n훗날 맨발로 달려올 사랑인 줄은 모른 채로요.',
    },
  ],
  EPILOGUE: [
    {
      file: '/assets/comics/epilogue_1.png',
      speaker: 'ELDER_BROTHER',
      caption:
        "밭에서 돌아온 맏아들은 문밖에서 분노했습니다.\n\"유혹에 빠져 살림을 삼킨 '아버지의 저 아들'을\n위해 어찌 살진 송아지를 잡아 주십니까!\"",
    },
    {
      file: '/assets/comics/epilogue_2.png',
      speaker: 'FATHER',
      caption:
        '아버지는 형을 달래려 다시 문밖으로 나오셨습니다.\n"얘야, 내 것이 다 네 것이로되 이 네 동생은\n죽었다가 살아났으니 함께 기뻐함이 마땅하단다."',
    },
    {
      file: '/assets/comics/epilogue_3.png',
      speaker: 'NARRATOR',
      caption:
        '성경은 아버지의 간절한 초대 앞에서 멈춰 섭니다.\n잔칫집 등불이 비치는 맏아들의 두 눈동자는\n아버지의 기쁨을 거절한 채 차갑게 굳어 있었습니다.',
    },
    {
      file: '/assets/comics/epilogue_4.png',
      speaker: 'NARRATOR',
      caption:
        '집을 떠났던 동생은 아버지의 품으로 들어왔는데,\n집 안에 있던 형의 마음은 홀로 광야로 걸어갑니다.\n오늘 이 밤, 당신의 마음은 어디에 서 있습니까?',
    },
  ],
});

const PROMPT_UI_META = Object.freeze({
  [PROMPT_IDS.PROLOGUE_CUT_0]: { button: '다음 장면 (1/4)', hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.' },
  [PROMPT_IDS.PROLOGUE_CUT_1]: { button: '다음 장면 (2/4)', hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.' },
  [PROMPT_IDS.PROLOGUE_CUT_2]: { button: '다음 장면 (3/4)', hint: '조원 모두가 확인하면 다음 장면으로 넘어갑니다.' },
  [PROMPT_IDS.PROLOGUE_CUT_3]: { button: '유산 앞에 서기 (4/4)', hint: '마지막 장면을 읽고 함께 진행하세요.' },
  [PROMPT_IDS.PROLOGUE_ACCEPT]: {
    button: '유산 수락하기 (₩ 100,000,000)',
    hint: '조원 모두가 함께 누르면 유산을 품고 먼 나라로 출발합니다.',
  },
  [PROMPT_IDS.STAGE3_REPENT]: {
    button: '하늘과 아버지께로 돌아가기',
    hint: '모래폭풍 속에서 마음을 모아 회개의 고백을 드립니다.',
  },
  [PROMPT_IDS.EPILOGUE_CUT_0]: { button: '다음 장면 (1/4)', hint: '조원들과 함께 에필로그를 읽어 보세요.' },
  [PROMPT_IDS.EPILOGUE_CUT_1]: { button: '다음 장면 (2/4)', hint: '조원들과 함께 에필로그를 읽어 보세요.' },
  [PROMPT_IDS.EPILOGUE_CUT_2]: { button: '다음 장면 (3/4)', hint: '조원들과 함께 에필로그를 읽어 보세요.' },
  [PROMPT_IDS.EPILOGUE_CUT_3]: { button: '말씀 앞에 머물기 (4/4)', hint: '마지막 질문을 마음에 담아 보세요.' },
  [PROMPT_IDS.EPILOGUE_COMPLETE]: {
    button: '공동체 나눔 카드로 이동',
    hint: '함께 플레이한 조원들과 나눔 질문을 펼쳐 봅니다.',
  },
});

const SVG_ICONS = Object.freeze({
  coin: '<svg viewBox="0 0 16 16" width="14" height="14" shape-rendering="crispEdges"><rect x="4" y="2" width="8" height="12" fill="#F7C844"/><rect x="2" y="4" width="12" height="8" fill="#F7C844"/><rect x="6" y="4" width="4" height="8" fill="#FFF099"/></svg>',
  carob: '<svg viewBox="0 0 16 16" width="14" height="14" shape-rendering="crispEdges"><rect x="3" y="9" width="8" height="4" fill="#6E472B"/><rect x="7" y="6" width="6" height="4" fill="#78A346"/><rect x="9" y="4" width="4" height="3" fill="#B8D474"/></svg>',
  wind: '<svg viewBox="0 0 16 16" width="14" height="14" shape-rendering="crispEdges"><rect x="2" y="5" width="10" height="2" fill="#A8E0E8"/><rect x="4" y="9" width="10" height="2" fill="#FFF099"/></svg>',
  ring: '<svg viewBox="0 0 16 16" width="14" height="14" shape-rendering="crispEdges"><rect x="5" y="2" width="6" height="3" fill="#D14949"/><rect x="4" y="5" width="8" height="8" fill="#F7C844"/><rect x="6" y="7" width="4" height="4" fill="#1E1619"/></svg>',
});

// State container mirrored to window.__GAME_STATE__
const state = {
  playerId: null,
  roomCode: null,
  roomState: 'LOBBY',
  solo: false,
  stage: 'PROLOGUE',
  phase: 'ROLE_INTRO',
  slotIndex: 0,
  hostSlot: 0,
  players: [],
  assignedDirs: [],
  effectiveDirs: [],
  activeDirs: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
  prodigal: { x: 160, y: 912, vx: 0, vy: 0, facing: 'up', anim: 'idle', spriteKey: 'prodigal_rich', invuln: false, stunned: false },
  stats: {},
  entities: [],
  shockwave: null,
  comicState: null,
  activePromptId: null,
  confirmedSlots: [],
  requiredCount: 1,
  lastTick: 0,
  connectedCount: 0,
  autoStartSoloPending: false,
  pendingDebugStage: undefined,
  pendingWindSeed: undefined,
  narrativeClearTimer: null,
};

const imageCache = new Map();
function getCachedImage(src) {
  if (!src) return null;
  if (imageCache.has(src)) return imageCache.get(src);
  const entry = { img: new Image(), status: 'loading' };
  entry.img.onload = () => {
    entry.status = 'ready';
  };
  entry.img.onerror = () => {
    entry.status = 'error';
  };
  entry.img.src = src;
  imageCache.set(src, entry);
  return entry;
}

// DOM Elements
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
  btnGameLeave: document.getElementById('btn-game-leave'),
  hudStatIcon: document.getElementById('hud-stat-icon'),
  hudStatLabel: document.getElementById('hud-stat-label'),
  hudMeterWrap: document.getElementById('hud-meter-wrap'),
  hudMeterFill: document.getElementById('hud-meter-fill'),
  hudSecondaryStat: document.getElementById('hud-secondary-stat'),
  canvas: document.getElementById('game-canvas'),
  roleIntroOverlay: document.getElementById('role-intro-overlay'),
  roleIntroStage: document.getElementById('role-intro-stage'),
  roleIntroArrows: document.getElementById('role-intro-arrows'),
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
  journeySummaryBar: document.getElementById('journey-summary-bar'),
  btnReplayNew: document.getElementById('btn-replay-new'),
  btnReplaySolo: document.getElementById('btn-replay-solo'),
};

const ctx2d = el.canvas.getContext('2d');
ctx2d.imageSmoothingEnabled = false;

const net = new GameNet();
const controls = new TouchControls({
  padContainer: el.touchPadContainer,
  onInputChange: (dirs, seq) => {
    net.sendInputState(seq, dirs);
    // Immediate responsive local compass feedback for own assigned keys
    for (const d of state.effectiveDirs) {
      state.activeDirs[d] = Boolean(dirs[d]);
    }
    updateCompassLeds();
    syncDebugState();
  },
  onConfirmAction: () => {
    if (state.activePromptId && !el.syncPromptPanel.hidden) {
      triggerSyncConfirm();
      return true;
    }
    return false;
  },
});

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
    assignedDirs: [...state.assignedDirs],
    effectiveDirs: [...state.effectiveDirs],
    activeDirs: { ...state.activeDirs },
    prodigal: { ...state.prodigal },
    stats: { ...state.stats },
    activePromptId: state.activePromptId,
    confirmedSlots: [...state.confirmedSlots],
    requiredCount: state.requiredCount,
    lastTick: state.lastTick,
    connectedCount: state.connectedCount,
    players: state.players.map((p) => ({ ...p })),
  };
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
  }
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
    if (p) {
      nameSpan.textContent = `${p.nickname}${isMe ? ' (나)' : ''}${p.connected ? '' : ' [연결끊김]'}`;
    } else {
      nameSpan.textContent = '빈 자리 (초대 대기)';
    }
    left.appendChild(nameSpan);

    if (p && s === state.hostSlot) {
      const hostTag = document.createElement('span');
      hostTag.className = 'slot-host-tag';
      hostTag.textContent = '방장';
      left.appendChild(hostTag);
    }

    const right = document.createElement('div');
    right.className = 'slot-arrows';
    const dirs = p ? p.effectiveDirs : getAssignedDirections(previewCount, 'STAGE_1', s);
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

function syncRosterDerivedState() {
  const me = state.players.find((p) => p.slotIndex === state.slotIndex);
  state.assignedDirs = me?.assignedDirs ? [...me.assignedDirs] : [];
  state.effectiveDirs = me?.effectiveDirs ? [...me.effectiveDirs] : [];
  state.connectedCount = state.players.filter((p) => p.connected).length;
}

function updateMyRoleAndControls() {
  syncRosterDerivedState();

  el.myRoleSummary.textContent = `내 방향: ${formatDirsKo(state.effectiveDirs)}`;
  el.teamOnlinePill.textContent = `${state.connectedCount}명 연결`;

  const isArcadeActive = ARCADE_STAGES.includes(state.stage) && !state.activePromptId;
  el.touchPadContainer.hidden = !isArcadeActive;
  el.syncPromptPanel.hidden = Boolean(isArcadeActive || !state.activePromptId);

  controls.configure({
    assignedDirs: state.assignedDirs,
    effectiveDirs: state.effectiveDirs,
    enabled: isArcadeActive,
  });
}

function updateCompassLeds() {
  for (const led of el.compassLeds) {
    const dir = led.dataset.compass;
    led.classList.toggle('is-lit', Boolean(state.activeDirs[dir]));
  }
}

function updateTopHud() {
  el.hudRoomBadge.textContent = `방 ${state.roomCode || '----'}`;
  const meta = STAGE_META[state.stage] || STAGE_META.PROLOGUE;
  el.hudStageTitle.textContent = meta.title;

  el.hudMeterFill.classList.remove('is-danger', 'is-olive');
  el.hudSecondaryStat.classList.remove('is-warn');

  if (state.stage === 'PROLOGUE') {
    el.hudStatIcon.innerHTML = SVG_ICONS.coin;
    const cut = (state.comicState?.cutIndex ?? 0) + 1;
    el.hudStatLabel.textContent = `유산 ₩ ${(state.stats.wealth || 0).toLocaleString('ko-KR')}`;
    el.hudMeterFill.style.width = `${cut * 25}%`;
    el.hudSecondaryStat.textContent = `컷 ${cut} / 4`;
    return;
  }

  if (state.stage === 'STAGE_1') {
    const wealth = Math.max(0, state.stats.wealth ?? STAGE_CONFIG.INITIAL_WEALTH);
    const pct = Math.round((wealth / STAGE_CONFIG.INITIAL_WEALTH) * 100);
    el.hudStatIcon.innerHTML = SVG_ICONS.coin;
    el.hudStatLabel.textContent = `₩ ${wealth.toLocaleString('ko-KR')}`;
    el.hudMeterFill.style.width = `${pct}%`;
    if (pct <= 35) el.hudMeterFill.classList.add('is-danger');
    el.hudSecondaryStat.textContent = `유혹 ${state.stats.temptationHits || 0}회`;
    return;
  }

  if (state.stage === 'STAGE_2') {
    const hunger = Math.round(state.stats.hunger ?? 100);
    const speedPct = Math.round((state.stats.speedMul ?? 1) * 100);
    el.hudStatIcon.innerHTML = SVG_ICONS.carob;
    el.hudStatLabel.textContent = `허기 ${hunger}%`;
    el.hudMeterFill.style.width = `${hunger}%`;
    el.hudMeterFill.classList.add(hunger <= 30 ? 'is-danger' : 'is-olive');
    el.hudSecondaryStat.textContent = `속도 ${speedPct}%`;
    return;
  }

  if (state.stage === 'STAGE_3') {
    const windObj = WIND_VECTORS_8.find((w) => w.id === state.stats.windDir) || WIND_VECTORS_8[0];
    el.hudStatIcon.innerHTML = SVG_ICONS.wind;
    el.hudStatLabel.textContent = `풍향 ${windObj.label}`;
    const progress = Math.max(0, Math.min(100, Math.round(((912 - state.prodigal.y) / (912 - 112)) * 100)));
    el.hudMeterFill.style.width = `${progress}%`;

    if (state.stats.windWarnDir) {
      const nextWind = WIND_VECTORS_8.find((w) => w.id === state.stats.windWarnDir);
      el.hudSecondaryStat.textContent = `⚠ ${state.stats.windWarnSec}s 후 ${nextWind?.label || ''}`;
      el.hudSecondaryStat.classList.add('is-warn');
    } else {
      el.hudSecondaryStat.textContent = `북진 ${progress}%`;
    }
    return;
  }

  if (state.stage === 'STAGE_4') {
    el.hudStatIcon.innerHTML = SVG_ICONS.ring;
    const progress = Math.max(0, Math.min(100, Math.round(((912 - state.prodigal.y) / (912 - 96)) * 100)));
    el.hudStatLabel.textContent = state.phase === 'RESTORATION_CUTSCENE' ? '아버지의 품 회복!' : '아버지 집까지';
    el.hudMeterFill.style.width = `${progress}%`;
    el.hudSecondaryStat.textContent = `${progress}%`;
    return;
  }

  if (state.stage === 'EPILOGUE') {
    el.hudStatIcon.innerHTML = SVG_ICONS.ring;
    const cut = (state.comicState?.cutIndex ?? 0) + 1;
    el.hudStatLabel.textContent = '맏아들의 시선';
    el.hudMeterFill.style.width = `${cut * 25}%`;
    el.hudSecondaryStat.textContent = `컷 ${cut} / 4`;
  }
}

function updateRoleIntroBanner() {
  const show = ARCADE_STAGES.includes(state.stage) && state.phase === 'ROLE_INTRO';
  el.roleIntroOverlay.hidden = !show;
  if (show) {
    el.roleIntroStage.textContent = STAGE_META[state.stage]?.title || '';
    el.roleIntroArrows.textContent = `이번 장 나의 방향: [ ${formatDirsKo(state.effectiveDirs)} ]`;
  }
}

function renderSyncPromptDock() {
  if (!state.activePromptId) {
    el.syncPromptPanel.hidden = true;
    el.touchPadContainer.hidden = false;
    controls.setEnabled(ARCADE_STAGES.includes(state.stage));
    return;
  }

  controls.setEnabled(false);
  el.touchPadContainer.hidden = true;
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
    ? `${meta.button} — 준비 완료 (${confirmedCount}/${state.requiredCount})`
    : meta.button;
}

function setNarrativeText(speaker, text, durationMs = 0) {
  clearTimeout(state.narrativeClearTimer);
  el.narrativeSpeaker.textContent = SPEAKER_LABELS_KO[speaker] || '안내';
  el.narrativeText.textContent = text;

  if (durationMs > 0) {
    state.narrativeClearTimer = setTimeout(() => {
      if (ARCADE_STAGES.includes(state.stage) && !state.activePromptId) {
        el.narrativeSpeaker.textContent = '목표';
        el.narrativeText.textContent = STAGE_META[state.stage]?.subtitle || '';
      }
    }, durationMs);
  }
}

function triggerSyncConfirm() {
  if (!state.activePromptId) return;
  net.sendSyncConfirm(state.activePromptId);
}

// ============================================================================
// NDS Pixel Canvas Renderer (Placeholder + Real Asset Auto-Upgrade)
// ============================================================================

function drawPixelScene() {
  ctx2d.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  if (state.stage === 'PROLOGUE' || state.stage === 'EPILOGUE') {
    drawComicPanelOnCanvas();
    return;
  }

  if (!ARCADE_STAGES.includes(state.stage)) return;

  const camY = Math.max(
    0,
    Math.min(MAP_PIXEL_HEIGHT - GAME_HEIGHT, Math.round(state.prodigal.y - GAME_HEIGHT * 0.62))
  );

  // Stage palette ground & road (ART_BIBLE.md §2.2)
  const themes = {
    STAGE_1: { ground: '#CFC7BE', road: '#962934', trim: '#F7C844', wall: '#5C1926' },
    STAGE_2: { ground: '#6E472B', road: '#A6723F', trim: '#4E393B', wall: '#332429' },
    STAGE_3: { ground: '#F2D28B', road: '#D9A85B', trim: '#A6723F', wall: '#6E472B' },
    STAGE_4: { ground: '#223854', road: '#695E63', trim: '#CFC7BE', wall: '#120D14' },
  };
  const pal = themes[state.stage] || themes.STAGE_1;

  ctx2d.fillStyle = pal.ground;
  ctx2d.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Side walls (16px tiles)
  ctx2d.fillStyle = pal.wall;
  ctx2d.fillRect(0, 0, 20, GAME_HEIGHT);
  ctx2d.fillRect(GAME_WIDTH - 20, 0, 20, GAME_HEIGHT);

  // Central path + scrolling tile seams
  ctx2d.fillStyle = pal.road;
  ctx2d.fillRect(96, 0, 128, GAME_HEIGHT);
  ctx2d.fillStyle = pal.trim;
  ctx2d.fillRect(94, 0, 2, GAME_HEIGHT);
  ctx2d.fillRect(224, 0, 2, GAME_HEIGHT);

  const offsetTile = -(camY % 32);
  ctx2d.fillStyle = 'rgba(30, 22, 25, 0.16)';
  for (let y = offsetTile; y < GAME_HEIGHT; y += 32) {
    ctx2d.fillRect(20, y, GAME_WIDTH - 40, 1);
  }

  // North Goal Gate highlight
  const goalScreenY = 96 - camY;
  if (goalScreenY > -40 && goalScreenY < GAME_HEIGHT) {
    ctx2d.fillStyle = state.stage === 'STAGE_4' ? '#FFF099' : '#F7C844';
    ctx2d.fillRect(112, goalScreenY - 12, 96, 10);
  }

  // Entities
  for (const ent of state.entities) {
    const sx = Math.round(ent.x);
    const sy = Math.round(ent.y - camY);
    if (sy < -48 || sy > GAME_HEIGHT + 48) continue;
    drawFallbackEntity(ent, sx, sy);
  }

  // Prodigal character (feet-anchored at x, y)
  const px = Math.round(state.prodigal.x);
  const py = Math.round(state.prodigal.y - camY);
  drawFallbackProdigal(px, py);

  // Stage 4 Father's Grace Shockwave
  if (state.shockwave) {
    ctx2d.save();
    ctx2d.strokeStyle = '#FFF099';
    ctx2d.lineWidth = 4;
    ctx2d.beginPath();
    ctx2d.arc(state.shockwave.x, state.shockwave.y - camY, state.shockwave.r, 0, Math.PI * 2);
    ctx2d.stroke();
    ctx2d.restore();
  }

  // Stage 3 Sandstorm dust streaks
  if (state.stage === 'STAGE_3' && state.phase === 'PLAYING') {
    const t = performance.now() * 0.08;
    ctx2d.fillStyle = 'rgba(255, 246, 227, 0.35)';
    for (let i = 0; i < 18; i += 1) {
      const dx = Math.round((i * 53 + t * 3) % GAME_WIDTH);
      const dy = Math.round((i * 29 + t) % GAME_HEIGHT);
      ctx2d.fillRect(dx, dy, 6, 2);
    }
  }
}

function drawFallbackEntity(ent, sx, sy) {
  // Ground shadow
  if (ent.type !== 'accuser_shadow') {
    ctx2d.fillStyle = 'rgba(30, 22, 25, 0.35)';
    ctx2d.fillRect(sx - 7, sy - 2, 14, 4);
  }

  switch (ent.type) {
    case 'throne':
      ctx2d.fillStyle = '#D48E24';
      ctx2d.fillRect(sx - 18, sy - 34, 36, 32);
      ctx2d.fillStyle = '#F7C844';
      ctx2d.fillRect(sx - 14, sy - 30, 28, 24);
      ctx2d.fillStyle = '#D14949';
      ctx2d.fillRect(sx - 10, sy - 18, 20, 12);
      break;
    case 'luxury_chest':
      ctx2d.fillStyle = ent.state === 'opened' ? '#695E63' : '#962934';
      ctx2d.fillRect(sx - 9, sy - 14, 18, 14);
      ctx2d.fillStyle = '#F7C844';
      ctx2d.fillRect(sx - 9, sy - 9, 18, 3);
      break;
    case 'carob_pod':
      ctx2d.fillStyle = '#78A346';
      ctx2d.fillRect(sx - 6, sy - 10, 12, 8);
      ctx2d.fillStyle = '#B8D474';
      ctx2d.fillRect(sx - 3, sy - 8, 5, 3);
      break;
    case 'pig':
      ctx2d.fillStyle = '#DFA882';
      ctx2d.fillRect(sx - 9, sy - 12, 18, 11);
      ctx2d.fillStyle = '#6E472B';
      ctx2d.fillRect(sx - 4, sy - 9, 6, 5);
      break;
    case 'mirage_house':
      ctx2d.fillStyle = '#5BA3C2';
      ctx2d.fillRect(sx - 18, sy - 28, 36, 26);
      ctx2d.fillStyle = '#FFF099';
      ctx2d.fillRect(sx - 5, sy - 14, 10, 12);
      break;
    case 'accuser_shadow':
      ctx2d.fillStyle = '#432B4F';
      ctx2d.fillRect(sx - 9, sy - 24, 18, 22);
      ctx2d.fillStyle = '#120D14';
      ctx2d.fillRect(sx - 7, sy - 22, 14, 18);
      ctx2d.fillStyle = '#F28D85';
      ctx2d.fillRect(sx - 4, sy - 16, 2, 2);
      ctx2d.fillRect(sx + 2, sy - 16, 2, 2);
      break;
    case 'father':
      ctx2d.fillStyle = '#D14949';
      ctx2d.fillRect(sx - 8, sy - 20, 16, 18);
      ctx2d.fillStyle = '#FFF6E3';
      ctx2d.fillRect(sx - 7, sy - 27, 14, 10);
      break;
    case 'banquet_table':
      ctx2d.fillStyle = '#A6723F';
      ctx2d.fillRect(sx - 22, sy - 16, 44, 14);
      ctx2d.fillStyle = '#FFF099';
      ctx2d.fillRect(sx - 16, sy - 14, 32, 4);
      break;
    default:
      ctx2d.fillStyle = ent.type === 'temptress' ? '#D14949' : '#36638A';
      ctx2d.fillRect(sx - 7, sy - 22, 14, 20);
      ctx2d.fillStyle = '#F5DEC0';
      ctx2d.fillRect(sx - 5, sy - 26, 10, 8);
      break;
  }
}

function drawFallbackProdigal(px, py) {
  if (state.prodigal.invuln && Math.floor(performance.now() / 90) % 2 === 0) {
    return;
  }
  const bob = state.prodigal.anim === 'walk' && Math.floor(performance.now() / 130) % 2 === 1 ? -1 : 0;

  // Elliptical ground shadow
  ctx2d.fillStyle = 'rgba(18, 13, 20, 0.45)';
  ctx2d.fillRect(px - 7, py - 2, 14, 4);

  const tunicColor =
    state.prodigal.spriteKey === 'prodigal_rich'
      ? '#D14949'
      : state.prodigal.spriteKey === 'prodigal_restored'
        ? '#FFF6E3'
        : '#998F86';

  // Warm sel-out outline (#1E1619)
  ctx2d.fillStyle = '#1E1619';
  ctx2d.fillRect(px - 8, py - 26 + bob, 16, 25);

  // Body tunic
  ctx2d.fillStyle = tunicColor;
  ctx2d.fillRect(px - 7, py - 15 + bob, 14, 13);

  if (state.prodigal.spriteKey === 'prodigal_restored') {
    ctx2d.fillStyle = '#D14949';
    ctx2d.fillRect(px - 7, py - 15 + bob, 14, 5);
  }

  // Head & hair
  ctx2d.fillStyle = '#DFA882';
  ctx2d.fillRect(px - 6, py - 24 + bob, 12, 9);
  ctx2d.fillStyle = '#332429';
  ctx2d.fillRect(px - 7, py - 26 + bob, 14, 4);

  if (state.prodigal.spriteKey === 'prodigal_rich') {
    ctx2d.fillStyle = '#F7C844';
    ctx2d.fillRect(px - 6, py - 23 + bob, 12, 2);
  }
}

function drawComicPanelOnCanvas() {
  const seq = state.stage === 'EPILOGUE' ? 'EPILOGUE' : 'PROLOGUE';
  const cutIdx = state.comicState?.cutIndex ?? 0;
  const item = COMIC_DATA[seq][cutIdx] || COMIC_DATA.PROLOGUE[0];

  const cached = getCachedImage(item.file);
  if (cached && cached.status === 'ready') {
    ctx2d.drawImage(cached.img, 0, 0, GAME_WIDTH, GAME_HEIGHT);
    return;
  }

  // Wordless procedural pixel storybook scene (zero embedded text per ART_BIBLE.md §1.5)
  const isPrologue = seq === 'PROLOGUE';
  ctx2d.fillStyle = isPrologue ? '#223854' : '#120D14';
  ctx2d.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Warm sky gradient bands
  const bands = isPrologue
    ? ['#36638A', '#D9A85B', '#F2D28B']
    : ['#120D14', '#223854', '#36638A'];
  ctx2d.fillStyle = bands[0];
  ctx2d.fillRect(0, 0, GAME_WIDTH, 96);
  ctx2d.fillStyle = bands[1];
  ctx2d.fillRect(0, 96, GAME_WIDTH, 68);
  ctx2d.fillStyle = bands[2];
  ctx2d.fillRect(0, 164, GAME_WIDTH, 124);

  // Judean limestone courtyard arch & olive tree
  ctx2d.fillStyle = '#CFC7BE';
  ctx2d.fillRect(28, 108, 92, 112);
  ctx2d.fillStyle = '#962934';
  ctx2d.fillRect(58, 152, 32, 68);
  ctx2d.fillStyle = '#FFF099';
  ctx2d.fillRect(62, 156, 24, 64);

  // Olive tree
  ctx2d.fillStyle = '#6E472B';
  ctx2d.fillRect(142, 164, 8, 48);
  ctx2d.fillStyle = '#78A346';
  ctx2d.fillRect(126, 136, 40, 32);

  // Father at threshold & Son silhouette shifting by cutIndex
  ctx2d.fillStyle = '#FFF6E3';
  ctx2d.fillRect(70, 188, 12, 26);
  ctx2d.fillStyle = isPrologue ? '#D14949' : '#466E36';
  const sonX = isPrologue ? 120 + cutIdx * 42 : 212 - (cutIdx === 1 ? 30 : 0);
  ctx2d.fillRect(sonX, 192, 14, 26);
}

function renderLoop() {
  if (!el.screenGame.hidden) {
    drawPixelScene();
  }
  requestAnimationFrame(renderLoop);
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
      });
    } else {
      setScreen('waiting');
      renderWaitingLobby();
    }
  } else if (state.roomState === 'COMPLETE') {
    setScreen('complete');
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
    updateRoleIntroBanner();
    if (state.activePromptId) renderSyncPromptDock();
  }
  syncDebugState();
});

net.on(S2C_TYPES.COMIC_STATE, (msg) => {
  state.stage = msg.sequence;
  state.roomState = 'PLAYING';
  state.comicState = msg;
  state.activePromptId = msg.promptId;
  state.confirmedSlots = msg.confirmedSlots || [];
  state.requiredCount = msg.requiredCount || 1;

  setScreen('game');
  const cutData = COMIC_DATA[msg.sequence]?.[msg.cutIndex];
  if (cutData) {
    setNarrativeText(cutData.speaker, cutData.caption, 0);
  }
  updateMyRoleAndControls();
  updateTopHud();
  updateRoleIntroBanner();
  renderSyncPromptDock();
  syncDebugState();
});

net.on(S2C_TYPES.STAGE_INIT, (msg) => {
  state.stage = msg.stage;
  state.phase = msg.phase;
  state.roomState = 'PLAYING';
  state.stats = { ...(msg.initialStats || {}) };
  state.comicState = null;
  state.activePromptId = null;
  state.confirmedSlots = [];

  setScreen('game');
  setNarrativeText('SYSTEM', STAGE_META[msg.stage]?.subtitle || '', 0);
  updateMyRoleAndControls();
  updateTopHud();
  updateRoleIntroBanner();
  renderSyncPromptDock();
  syncDebugState();
});

net.on(S2C_TYPES.STATE_SNAPSHOT, (msg) => {
  state.lastTick = msg.tick;
  state.stage = msg.stage;
  state.phase = msg.phase;
  state.prodigal = msg.prodigal;
  state.activeDirs = msg.activeDirs;
  state.stats = msg.stats || {};
  state.entities = msg.entities || [];
  state.shockwave = msg.shockwave || null;

  updateCompassLeds();
  updateTopHud();
  updateRoleIntroBanner();
  syncDebugState();
});

net.on(S2C_TYPES.NARRATIVE_EVENT, (msg) => {
  setNarrativeText(msg.speaker, msg.text, msg.durationMs || 0);
  if (msg.promptId) {
    state.activePromptId = msg.promptId;
    state.confirmedSlots = msg.confirmedSlots || [];
    state.requiredCount = msg.requiredCount || 1;
    renderSyncPromptDock();
  }
  syncDebugState();
});

net.on(S2C_TYPES.GAME_COMPLETE, (msg) => {
  state.stage = 'COMPLETE';
  state.roomState = 'COMPLETE';
  state.activePromptId = null;
  controls.releaseAll();

  const sum = msg.summary || {};
  const names = (sum.playerNicknames || []).join(', ') || '순례자';
  el.journeySummaryBar.textContent = `방 ${sum.roomCode || state.roomCode} · 함께한 조원: ${names} · 여정 시간: ${sum.durationSec || 0}초 · 열매 회복: ${sum.carobsEaten || 0}회`;

  setScreen('complete');
  syncDebugState();
});

net.on(S2C_TYPES.ERROR, (msg) => {
  if (msg.code === 'ROOM_NOT_FOUND' || msg.code === 'ALREADY_STARTED') {
    net.clearStoredSession();
  }
  showToast(msg.message || '요청을 처리할 수 없습니다.');
});

// ============================================================================
// UI Button Bindings & Initial Boot
// ============================================================================

el.btnCreateCoop.addEventListener('click', () => {
  state.autoStartSoloPending = false;
  net.createRoom({
    nickname: getNickname(),
    solo: false,
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
  });
});

el.btnStartSolo.addEventListener('click', () => {
  state.autoStartSoloPending = true;
  net.createRoom({
    nickname: getNickname(),
    solo: true,
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
  });
});

el.joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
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
  net.startGame({
    debugStage: state.pendingDebugStage,
    windSeed: state.pendingWindSeed,
  });
});

el.btnCopyInvite.addEventListener('click', async () => {
  const url = `${window.location.origin}/?room=${encodeURIComponent(state.roomCode || '')}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('초대 링크가 복사되었습니다! 카톡방에 공유해 주세요.', { info: true });
  } catch {
    showToast(`초대 코드: ${state.roomCode}`, { info: true });
  }
});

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

function handleExplicitLeaveToEntry() {
  net.leaveRoom();
  state.roomCode = null;
  state.roomState = 'LOBBY';
  state.activePromptId = null;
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
el.btnReplayNew.addEventListener('click', handleExplicitLeaveToEntry);

el.btnReplaySolo.addEventListener('click', () => {
  net.leaveRoom();
  state.autoStartSoloPending = true;
  net.createRoom({
    nickname: getNickname(),
    solo: true,
  });
});

el.btnSyncConfirm.addEventListener('click', () => {
  triggerSyncConfirm();
});

// Boot & URL Query Hydration (?solo=1&debugStage=STAGE_3&windSeed=42 or ?room=K7M2)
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

  state.pendingDebugStage = queryDebugStage;
  state.pendingWindSeed = queryWindSeed;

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
  requestAnimationFrame(renderLoop);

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
