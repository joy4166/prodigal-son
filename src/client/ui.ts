import { CUTSCENES } from '../shared/cutscenes';
import { STAGES } from '../shared/maps/stages';
import {
  CUTSCENE_FALLBACK_MS,
  ROOM_MIN_PLAYERS,
  type Direction,
  type RoomSnapshot,
} from '../shared/types';
import type { SoundEngine } from './audio';
import { formatGoldDisplay, sanitizeNicknameForDom } from './controller';
import { renderCutsceneIllustration } from './pixel/cutscenePainter';
import type { GameRenderer } from './renderer';

const DIR_SYMBOLS: Record<Direction, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
};

export interface UiActions {
  onCreateRoom: (nickname: string) => void;
  onJoinRoom: (code: string, nickname: string) => void;
  onStartGame: () => void;
  onAdvanceCutscene: (expectedCutIndex: number) => void;
  onRestartLobby: () => void;
  onToggleMute: () => void;
}

export class GameUI {
  private readonly root: HTMLElement;
  private readonly actions: UiActions;
  private readonly sound: SoundEngine;

  private lobbyScreen!: HTMLElement;
  private cutsceneScreen!: HTMLElement;
  private gameScreen!: HTMLElement;
  private completeScreen!: HTMLElement;

  private nickInput!: HTMLInputElement;
  private codeInput!: HTMLInputElement;
  private lobbyJoinPane!: HTMLElement;
  private lobbyRoomPane!: HTMLElement;
  private errorBanner!: HTMLElement;
  private roomCodeEl!: HTMLElement;
  private qrImg!: HTMLImageElement;
  private shareUrlEl!: HTMLElement;
  private playerListEl!: HTMLElement;
  private startBtn!: HTMLButtonElement;
  private lobbyHintEl!: HTMLElement;

  private cutTitleEl!: HTMLElement;
  private cutCounterEl!: HTMLElement;
  private cutCanvas!: HTMLCanvasElement;
  private cutSpeakerEl!: HTMLElement;
  private cutTextEl!: HTMLElement;
  private cutNextBtn!: HTMLButtonElement;
  private cutMuteBtn!: HTMLButtonElement;

  private hudStageEl!: HTMLElement;
  private hudStatEl!: HTMLElement;
  private hudHungerWrap!: HTMLElement;
  private hudHungerFill!: HTMLElement;
  private hudRotationEl!: HTMLElement;
  private gameMuteBtn!: HTMLButtonElement;
  private gameCanvas!: HTMLCanvasElement;
  private keyIntroOverlay!: HTMLElement;
  private keyIntroDirsEl!: HTMLElement;
  private dirButtons!: Record<Direction, HTMLButtonElement>;
  private dirOwners!: Record<Direction, HTMLElement>;

  private completeStatsEl!: HTMLElement;
  private completeTeamEl!: HTMLElement;

  private displayedGold = 1_000_000;
  private lastTypedKey = '';
  private typedChars = 0;
  private lastTypeTickAt = 0;
  private lastQrUrl = '';

  constructor(root: HTMLElement, actions: UiActions, sound: SoundEngine, prefillRoomCode = '') {
    this.root = root;
    this.actions = actions;
    this.sound = sound;
    this.buildDom(prefillRoomCode);
  }

  private el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  private buildDom(prefillRoomCode: string): void {
    this.root.textContent = '';

    // 1. Lobby Screen
    this.lobbyScreen = this.el('section', 'screen');
    const banner = this.el('div', 'pixel-box title-banner');
    banner.append(
      this.el('h1', undefined, '〈돌아온 탕자: Way Back Home〉'),
      this.el('p', undefined, '2~4인 스마트폰 협동 2D 픽셀 아케이드'),
    );
    this.errorBanner = this.el('div', 'error-banner hidden');

    this.lobbyJoinPane = this.el('div', 'pixel-box form-group');
    this.lobbyJoinPane.style.padding = '12px';
    this.nickInput = this.el('input', 'pixel-input');
    this.nickInput.placeholder = '닉네임 (최대 12자)';
    this.nickInput.maxLength = 12;

    const createBtn = this.el('button', 'btn', '새 방 만들기 (방장)');
    createBtn.type = 'button';
    createBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.actions.onCreateRoom(sanitizeNicknameForDom(this.nickInput.value));
    });

    this.codeInput = this.el('input', 'pixel-input');
    this.codeInput.placeholder = '방 코드 4자리 입력';
    this.codeInput.maxLength = 4;
    this.codeInput.value = prefillRoomCode.toUpperCase();

    const joinBtn = this.el('button', 'btn secondary', '방 코드로 입장하기');
    joinBtn.type = 'button';
    joinBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.actions.onJoinRoom(
        this.codeInput.value.trim().toUpperCase(),
        sanitizeNicknameForDom(this.nickInput.value),
      );
    });
    this.lobbyJoinPane.append(this.nickInput, createBtn, this.codeInput, joinBtn);

    this.lobbyRoomPane = this.el('div', 'pixel-box form-group hidden');
    this.lobbyRoomPane.style.padding = '12px';
    this.roomCodeEl = this.el('div', 'room-code-big');
    const qrWrap = this.el('div', 'qr-wrap');
    this.qrImg = this.el('img');
    this.qrImg.alt = '방 입장 QR 코드';
    qrWrap.appendChild(this.qrImg);
    this.shareUrlEl = this.el('div');
    this.shareUrlEl.style.fontSize = '11px';
    this.shareUrlEl.style.color = '#94a3b8';
    this.shareUrlEl.style.textAlign = 'center';
    this.playerListEl = this.el('div', 'player-list');
    this.lobbyHintEl = this.el('div');
    this.lobbyHintEl.style.fontSize = '12px';
    this.lobbyHintEl.style.color = '#cbd5e1';
    this.lobbyHintEl.style.textAlign = 'center';
    this.startBtn = this.el('button', 'btn', '게임 시작 ▶');
    this.startBtn.type = 'button';
    this.startBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.actions.onStartGame();
    });
    this.lobbyRoomPane.append(
      this.el('div', undefined, '팀원에게 코드 또는 QR을 공유하세요'),
      this.roomCodeEl,
      qrWrap,
      this.shareUrlEl,
      this.playerListEl,
      this.lobbyHintEl,
      this.startBtn,
    );

    this.lobbyScreen.append(banner, this.lobbyJoinPane, this.lobbyRoomPane);

    // 2. Cutscene Screen
    this.cutsceneScreen = this.el('section', 'screen hidden');
    const cutHead = this.el('div', 'hud-row');
    this.cutTitleEl = this.el('div', 'stage-title');
    this.cutCounterEl = this.el('span');
    this.cutCounterEl.style.fontSize = '12px';
    this.cutCounterEl.style.color = '#94a3b8';
    this.cutMuteBtn = this.el('button', 'btn ghost', '🔊 소리');
    this.cutMuteBtn.type = 'button';
    this.cutMuteBtn.addEventListener('click', () => this.actions.onToggleMute());
    cutHead.append(this.cutTitleEl, this.cutCounterEl, this.cutMuteBtn);

    const cutCanvasBox = this.el('div', 'cutscene-canvas-box');
    this.cutCanvas = this.el('canvas');
    this.cutCanvas.width = 320;
    this.cutCanvas.height = 220;
    cutCanvasBox.appendChild(this.cutCanvas);

    const dialogueBox = this.el('div', 'pixel-box dialogue-box');
    this.cutSpeakerEl = this.el('span', 'speaker-tag');
    this.cutTextEl = this.el('p', 'dialogue-text');
    this.cutNextBtn = this.el('button', 'btn', '다음 컷 ▶');
    this.cutNextBtn.type = 'button';
    dialogueBox.append(this.cutSpeakerEl, this.cutTextEl, this.cutNextBtn);

    this.cutsceneScreen.append(cutHead, cutCanvasBox, dialogueBox);

    // 3. In-Game Screen
    this.gameScreen = this.el('section', 'screen hidden');
    const hud = this.el('div', 'hud-bar');
    const row1 = this.el('div', 'hud-row');
    this.hudStageEl = this.el('div', 'stage-title');
    this.gameMuteBtn = this.el('button', 'btn ghost', '🔊 소리');
    this.gameMuteBtn.type = 'button';
    this.gameMuteBtn.addEventListener('click', () => this.actions.onToggleMute());
    row1.append(this.hudStageEl, this.gameMuteBtn);

    const row2 = this.el('div', 'hud-row');
    this.hudStatEl = this.el('div', 'gold-readout');
    this.hudHungerWrap = this.el('div', 'hunger-wrap hidden');
    this.hudHungerFill = this.el('div', 'hunger-fill');
    this.hudHungerWrap.append(this.hudHungerFill, this.el('div', 'hunger-cap-marker'));
    this.hudRotationEl = this.el('div');
    this.hudRotationEl.style.fontSize = '12px';
    this.hudRotationEl.style.color = '#38bdf8';
    row2.append(this.hudStatEl, this.hudHungerWrap, this.hudRotationEl);
    hud.append(row1, row2);

    const viewport = this.el('div', 'viewport-frame');
    this.gameCanvas = this.el('canvas');
    this.gameCanvas.width = 320;
    this.gameCanvas.height = 320;
    this.keyIntroOverlay = this.el('div', 'key-intro-overlay hidden');
    this.keyIntroDirsEl = this.el('div', 'key-intro-dirs');
    this.keyIntroOverlay.append(
      this.el('div', undefined, '이번 월드에서 당신이 맡은 방향키'),
      this.keyIntroDirsEl,
      this.el('div', undefined, '팀원들과 호흡을 맞춰 이동하세요!'),
    );
    viewport.append(this.gameCanvas, this.keyIntroOverlay);

    const pad = this.el('div', 'pad-section');
    const grid = this.el('div', 'dpad-grid');
    this.dirButtons = {} as Record<Direction, HTMLButtonElement>;
    this.dirOwners = {} as Record<Direction, HTMLElement>;

    for (const dir of ['up', 'left', 'down', 'right'] as Direction[]) {
      const btn = this.el('button', `dir-btn dir-${dir}`);
      btn.type = 'button';
      const arrow = this.el('span', undefined, DIR_SYMBOLS[dir]);
      const owner = this.el('span', 'dir-owner', '-');
      btn.append(arrow, owner);
      grid.appendChild(btn);
      this.dirButtons[dir] = btn;
      this.dirOwners[dir] = owner;
    }
    pad.appendChild(grid);
    this.gameScreen.append(hud, viewport, pad);

    // 4. Completion Screen
    this.completeScreen = this.el('section', 'screen hidden');
    const compBox = this.el('div', 'pixel-box form-group');
    compBox.style.padding = '16px';
    compBox.style.textAlign = 'center';
    const compTitle = this.el('h2', undefined, '“드디어 집으로 왔다”');
    compTitle.style.color = '#facc15';
    compTitle.style.margin = '0';
    const compMsg = this.el(
      'p',
      undefined,
      '집을 떠났던 둘째도, 집 안에서 아버지의 마음을 몰랐던 첫째도 모두 탕자였고 — 두 아들을 향해 먼저 밖으로 걸어 나오신 분은 끝까지 아버지였습니다.',
    );
    compMsg.style.fontSize = '14px';
    compMsg.style.lineHeight = '1.6';
    this.completeStatsEl = this.el('div');
    this.completeStatsEl.style.fontSize = '14px';
    this.completeStatsEl.style.color = '#38bdf8';
    this.completeTeamEl = this.el('div');
    this.completeTeamEl.style.fontSize = '13px';
    this.completeTeamEl.style.color = '#cbd5e1';

    const replayBtn = this.el('button', 'btn', '대기실로 돌아가기');
    replayBtn.type = 'button';
    replayBtn.addEventListener('click', () => this.actions.onRestartLobby());

    compBox.append(compTitle, compMsg, this.completeStatsEl, this.completeTeamEl, replayBtn);
    this.completeScreen.appendChild(compBox);

    this.errorBanner.style.margin = '8px 12px 0 12px';
    this.root.append(this.errorBanner, this.lobbyScreen, this.cutsceneScreen, this.gameScreen, this.completeScreen);
  }

  getDirectionButtons(): Record<Direction, HTMLElement> {
    return this.dirButtons;
  }

  getGameCanvas(): HTMLCanvasElement {
    return this.gameCanvas;
  }

  showError(message: string | null): void {
    if (!message) {
      this.errorBanner.classList.add('hidden');
      this.errorBanner.textContent = '';
    } else {
      this.errorBanner.classList.remove('hidden');
      this.errorBanner.textContent = message;
    }
  }

  updateMuteLabels(): void {
    const label = this.sound.isMuted() ? '🔇 음소거' : '🔊 소리';
    this.cutMuteBtn.textContent = label;
    this.gameMuteBtn.textContent = label;
  }

  render(
    snapshot: RoomSnapshot | null,
    myPlayerId: string | null,
    renderer: GameRenderer,
    serverInfo: { primaryUrl: string; qrSvg: string } | null,
    nowMs: number,
  ): void {
    this.updateMuteLabels();

    if (!snapshot || snapshot.phase === 'lobby') {
      this.lobbyScreen.classList.remove('hidden');
      this.cutsceneScreen.classList.add('hidden');
      this.gameScreen.classList.add('hidden');
      this.completeScreen.classList.add('hidden');
      this.renderLobby(snapshot, myPlayerId, serverInfo);
      return;
    }

    if (snapshot.phase === 'cutscene') {
      this.lobbyScreen.classList.add('hidden');
      this.cutsceneScreen.classList.remove('hidden');
      this.gameScreen.classList.add('hidden');
      this.completeScreen.classList.add('hidden');
      this.renderCutscene(snapshot, myPlayerId, nowMs);
      return;
    }

    if (snapshot.phase === 'completed') {
      this.lobbyScreen.classList.add('hidden');
      this.cutsceneScreen.classList.add('hidden');
      this.gameScreen.classList.add('hidden');
      this.completeScreen.classList.remove('hidden');
      this.renderCompletion(snapshot);
      return;
    }

    this.lobbyScreen.classList.add('hidden');
    this.cutsceneScreen.classList.add('hidden');
    this.gameScreen.classList.remove('hidden');
    this.completeScreen.classList.add('hidden');
    this.renderHud(snapshot, myPlayerId);
    const ctx = this.gameCanvas.getContext('2d');
    if (ctx) {
      renderer.renderFrame(ctx, snapshot, nowMs);
    }
  }

  renderLobby(
    snapshot: RoomSnapshot | null,
    myPlayerId: string | null,
    serverInfo: { primaryUrl: string; qrSvg: string } | null,
  ): void {
    if (!snapshot) {
      this.lobbyJoinPane.classList.remove('hidden');
      this.lobbyRoomPane.classList.add('hidden');
      return;
    }
    this.lobbyJoinPane.classList.add('hidden');
    this.lobbyRoomPane.classList.remove('hidden');
    this.roomCodeEl.textContent = snapshot.code;

    if (serverInfo && serverInfo.qrSvg) {
      const fullShareUrl = `${serverInfo.primaryUrl}/?room=${snapshot.code}`;
      if (this.lastQrUrl !== fullShareUrl) {
        this.lastQrUrl = fullShareUrl;
        this.qrImg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serverInfo.qrSvg)}`;
        this.shareUrlEl.textContent = fullShareUrl;
      }
    }

    this.playerListEl.textContent = '';
    for (const p of snapshot.players) {
      const row = this.el('div', 'player-row');
      const nameSpan = this.el('span');
      nameSpan.style.color = p.color;
      nameSpan.textContent = `${p.id === snapshot.hostId ? '★ ' : ''}${p.nickname}`;
      const statusSpan = this.el('span', undefined, p.online ? '접속됨' : '오프라인');
      row.append(nameSpan, statusSpan);
      this.playerListEl.appendChild(row);
    }

    const isHost = myPlayerId === snapshot.hostId;
    const onlineCount = snapshot.players.filter((p) => p.online).length;
    this.startBtn.classList.toggle('hidden', !isHost);
    this.startBtn.disabled = onlineCount < ROOM_MIN_PLAYERS;
    this.lobbyHintEl.textContent = isHost
      ? onlineCount < ROOM_MIN_PLAYERS
        ? '최소 2명이 모여야 시작할 수 있습니다.'
        : '모두 모였습니다! 게임 시작 버튼을 눌러 주세요.'
      : '방장이 게임을 시작할 때까지 기다려 주세요.';
  }

  renderCutscene(snapshot: RoomSnapshot, myPlayerId: string | null, nowMs: number): void {
    const def = CUTSCENES[snapshot.cutsceneId];
    const panel = def.panels[Math.min(snapshot.cutIndex, def.panels.length - 1)];
    this.cutTitleEl.textContent = def.title;
    this.cutCounterEl.textContent = `${snapshot.cutIndex + 1} / ${def.panels.length}`;
    this.cutSpeakerEl.textContent = panel.speaker;

    const cutKey = `${snapshot.cutsceneId}:${snapshot.cutIndex}`;
    if (this.lastTypedKey !== cutKey) {
      this.lastTypedKey = cutKey;
      this.typedChars = 0;
      this.lastTypeTickAt = nowMs;
    }
    if (this.typedChars < panel.text.length && nowMs - this.lastTypeTickAt >= 28) {
      this.typedChars = Math.min(panel.text.length, this.typedChars + 2);
      this.lastTypeTickAt = nowMs;
      if (this.typedChars % 6 === 0) this.sound.playSfx('cut_type');
    }
    this.cutTextEl.textContent = panel.text.slice(0, this.typedChars);

    const ctx = this.cutCanvas.getContext('2d');
    if (ctx) {
      renderCutsceneIllustration(ctx, snapshot.cutsceneId, snapshot.cutIndex, Math.floor(nowMs / 60));
    }

    const host = snapshot.players.find((p) => p.id === snapshot.hostId);
    const canAdvance =
      myPlayerId === snapshot.hostId ||
      !host?.online ||
      snapshot.cutsceneElapsedMs >= CUTSCENE_FALLBACK_MS;
    this.cutNextBtn.disabled = !canAdvance;
    this.cutNextBtn.textContent = canAdvance ? '다음 컷 ▶' : '방장이 넘기는 중...';
    this.cutNextBtn.onclick = () => {
      if (this.typedChars < panel.text.length) {
        this.typedChars = panel.text.length;
        this.cutTextEl.textContent = panel.text;
        return;
      }
      this.actions.onAdvanceCutscene(snapshot.cutIndex);
    };
  }

  renderHud(snapshot: RoomSnapshot, myPlayerId: string | null): void {
    const stage = STAGES[snapshot.stageId];
    this.hudStageEl.textContent = stage.name;

    if (snapshot.world === 1) {
      this.hudStatEl.classList.remove('hidden');
      this.hudHungerWrap.classList.add('hidden');
      if (this.displayedGold > snapshot.gold) {
        this.displayedGold = Math.max(snapshot.gold, Math.floor(this.displayedGold - (this.displayedGold - snapshot.gold) * 0.35 - 500));
        this.hudStatEl.classList.add('gold-flash');
      } else {
        this.displayedGold = snapshot.gold;
        this.hudStatEl.classList.remove('gold-flash');
      }
      this.hudStatEl.textContent = formatGoldDisplay(this.displayedGold);
    } else if (snapshot.world === 2) {
      this.hudStatEl.classList.remove('hidden');
      this.hudHungerWrap.classList.remove('hidden');
      this.hudStatEl.classList.remove('gold-flash');
      this.hudStatEl.textContent = `허기 ${Math.ceil(snapshot.hunger)}%`;
      this.hudHungerFill.style.width = `${Math.max(0, Math.min(100, snapshot.hunger))}%`;
    } else {
      this.hudStatEl.classList.add('hidden');
      this.hudHungerWrap.classList.add('hidden');
    }

    if (snapshot.bonusDirection && snapshot.players.length === 3) {
      const sec = Math.max(0, Math.ceil(snapshot.rotationRemainingMs / 1000));
      this.hudRotationEl.textContent = `${DIR_SYMBOLS[snapshot.bonusDirection]} 순환 ${sec}초`;
    } else {
      this.hudRotationEl.textContent = '';
    }

    if (snapshot.phase === 'key_intro' && myPlayerId) {
      this.keyIntroOverlay.classList.remove('hidden');
      const myDirs = (['up', 'down', 'left', 'right'] as Direction[])
        .filter((d) => snapshot.assignments[d] === myPlayerId)
        .map((d) => DIR_SYMBOLS[d])
        .join('  ');
      this.keyIntroDirsEl.textContent = myDirs || '대기 중';
    } else {
      this.keyIntroOverlay.classList.add('hidden');
    }

    for (const dir of ['up', 'down', 'left', 'right'] as Direction[]) {
      const ownerId = snapshot.assignments[dir];
      const owner = snapshot.players.find((p) => p.id === ownerId);
      const isMine = ownerId === myPlayerId;
      const btn = this.dirButtons[dir];
      btn.classList.toggle('mine', isMine);
      btn.classList.toggle(
        'blink-warn',
        Boolean(snapshot.rotationWarn && snapshot.bonusDirection === dir),
      );
      this.dirOwners[dir].textContent = owner ? (isMine ? '나' : owner.nickname) : '-';
    }
  }

  renderCompletion(snapshot: RoomSnapshot): void {
    const stats = snapshot.completionStats;
    if (!stats) return;
    const totalSec = Math.max(1, Math.floor(stats.elapsedMs / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    this.completeStatsEl.textContent = `완주 시간 ${min}분 ${sec}초 · 회귀 횟수 ${stats.resetCount}회`;
    this.completeTeamEl.textContent = `함께한 팀원: ${stats.teamNames.join(', ')}`;
  }
}
