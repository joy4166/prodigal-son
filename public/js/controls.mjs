// public/js/controls.mjs
// v3.1 Multi-touch PointerEvent D-pad (including center-hub/margin thumb roll-in)
// + Adaptive iPad/Tablet Split Thumb Pads (#dpad-split-left / #dpad-split-right)
// + Stage 4 Kneel Tap-Mash Affordance + Desktop Keyboard + Physical Gamepad API.

import {
  DIRS,
  DIR_META,
  PHYSICS,
  SPLIT_PAD_ORDER,
  computeSplitPadAssignment,
} from '/shared/constants.mjs';

const KEY_TO_DIR = Object.freeze({
  ArrowUp: 'UP',
  KeyW: 'UP',
  ArrowDown: 'DOWN',
  KeyS: 'DOWN',
  ArrowLeft: 'LEFT',
  KeyA: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyD: 'RIGHT',
});

export function detectLayoutTier(isDashboardMode = false) {
  if (isDashboardMode) return 'DASHBOARD';
  if (typeof window === 'undefined' || !window.matchMedia) return 'PHONE_PORTRAIT';
  if (window.matchMedia('(min-width: 900px) and (orientation: landscape)').matches) {
    return 'TABLET_LANDSCAPE';
  }
  if (window.matchMedia('(min-width: 600px) and (orientation: portrait)').matches) {
    return 'TABLET_PORTRAIT';
  }
  return 'PHONE_PORTRAIT';
}

export class TouchControls {
  /**
   * @param {object} opts
   * @param {HTMLElement} opts.padContainer
   * @param {(dirs: Record<string, boolean>, seq: number) => void} opts.onInputChange
   * @param {() => boolean} opts.onConfirmAction
   * @param {() => void} [opts.onLayoutOrGamepadChange]
   */
  constructor({ padContainer, onInputChange, onConfirmAction, onLayoutOrGamepadChange }) {
    this.padContainer = padContainer;
    this.onInputChange = onInputChange;
    this.onConfirmAction = onConfirmAction;
    this.onLayoutOrGamepadChange = onLayoutOrGamepadChange || (() => {});

    /** @type {Map<number, string | null>} pointerId -> direction (null while resting on center hub/margin) */
    this.activePointers = new Map();
    /** @type {Set<string>} keyboard directions */
    this.activeKeys = new Set();
    /** @type {Record<string, boolean>} gamepad directions */
    this.gamepadDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    this.gamepadConnected = false;
    this.prevGamepadConfirmHeld = false;

    this.assignedDirs = [];
    this.effectiveDirs = [];
    this.splitPadAssignment = { left: [], right: [] };
    this.layoutTier = detectLayoutTier(false);
    this.enabled = false;
    this.kneelMash = false;
    this.seq = 0;

    this.lastSentDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    /** @type {Map<string, HTMLElement[]>} dir -> button list (supports 1-key mirror pads) */
    this.buttonElements = new Map();

    this.bindEvents();
  }

  bindEvents() {
    const resolveDirFromPoint = (clientX, clientY) => {
      const hit = document.elementFromPoint(clientX, clientY);
      const btn = hit?.closest?.('[data-dir]');
      if (!btn || !this.padContainer.contains(btn)) return null;
      const dir = btn.dataset.dir;
      return this.effectiveDirs.includes(dir) ? dir : null;
    };

    // Register pointer on ANY touch inside padContainer (center hub, diagonal gap, split pod margin, or button)
    // so rolling a thumb onto an assigned direction engages seamlessly without lifting!
    this.padContainer.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      try {
        this.padContainer.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in headless tests may omit capture support
      }
      const directBtn = e.target?.closest?.('[data-dir]');
      const rawDir =
        directBtn && this.padContainer.contains(directBtn)
          ? directBtn.dataset.dir
          : resolveDirFromPoint(e.clientX, e.clientY);
      const initialDir = rawDir && this.effectiveDirs.includes(rawDir) ? rawDir : null;
      this.activePointers.set(e.pointerId, initialDir);
      this.recomputeAndEmit();
    });

    this.padContainer.addEventListener('pointermove', (e) => {
      if (!this.enabled || !this.activePointers.has(e.pointerId)) return;
      e.preventDefault();
      const nextDir = resolveDirFromPoint(e.clientX, e.clientY);
      if (this.activePointers.get(e.pointerId) !== nextDir) {
        this.activePointers.set(e.pointerId, nextDir);
        this.recomputeAndEmit();
      }
    });

    const handlePointerRelease = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.delete(e.pointerId);
      this.recomputeAndEmit();
    };

    this.padContainer.addEventListener('pointerup', handlePointerRelease);
    this.padContainer.addEventListener('pointercancel', handlePointerRelease);
    this.padContainer.addEventListener('lostpointercapture', handlePointerRelease);
    this.padContainer.addEventListener('contextmenu', (e) => e.preventDefault());

    // Keyboard controls (Desktop testing & 1P/2P preview)
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.querySelector('dialog[open]')) return;

      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        if (this.onConfirmAction && this.onConfirmAction()) {
          e.preventDefault();
        }
        return;
      }

      const dir = KEY_TO_DIR[e.code];
      if (!dir || !this.enabled) return;
      e.preventDefault();
      if (!this.effectiveDirs.includes(dir)) return;
      if (!this.activeKeys.has(dir)) {
        this.activeKeys.add(dir);
        this.recomputeAndEmit();
      }
    });

    window.addEventListener('keyup', (e) => {
      const dir = KEY_TO_DIR[e.code];
      if (!dir) return;
      if (this.activeKeys.delete(dir)) {
        this.recomputeAndEmit();
      }
    });

    const handleViewportChange = () => {
      const nextTier = detectLayoutTier(false);
      if (nextTier !== this.layoutTier) {
        this.layoutTier = nextTier;
        this.activePointers.clear();
        this.renderPadButtons();
        this.recomputeAndEmit();
        this.onLayoutOrGamepadChange();
      }
    };
    window.addEventListener('resize', handleViewportChange);

    window.addEventListener('gamepadconnected', () => {
      this.pollGamepad();
      this.onLayoutOrGamepadChange();
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.pollGamepad();
      this.onLayoutOrGamepadChange();
    });

    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.releaseAll();
      }
    });
  }

  setKneelMash(isKneeling) {
    const next = Boolean(isKneeling);
    if (this.kneelMash === next) return;
    this.kneelMash = next;
    if (this.padContainer) {
      this.padContainer.classList.toggle('is-kneel-mash', next);
    }
  }

  pollGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }
    let pads;
    try {
      pads = navigator.getGamepads();
    } catch {
      return;
    }
    if (!pads) return;

    let anyConnected = false;
    const gpDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    let confirmHeld = false;
    const dz = PHYSICS.GAMEPAD_DEADZONE ?? 0.35;

    for (const pad of pads) {
      if (!pad || pad.connected === false) continue;
      anyConnected = true;

      const btns = pad.buttons || [];
      const axes = pad.axes || [];

      if (btns[12]?.pressed || (typeof axes[1] === 'number' && axes[1] <= -dz)) gpDirs.UP = true;
      if (btns[13]?.pressed || (typeof axes[1] === 'number' && axes[1] >= dz)) gpDirs.DOWN = true;
      if (btns[14]?.pressed || (typeof axes[0] === 'number' && axes[0] <= -dz)) gpDirs.LEFT = true;
      if (btns[15]?.pressed || (typeof axes[0] === 'number' && axes[0] >= dz)) gpDirs.RIGHT = true;

      if (btns[0]?.pressed || btns[9]?.pressed) {
        confirmHeld = true;
      }
    }

    const prevConnected = this.gamepadConnected;
    this.gamepadConnected = anyConnected;

    if (confirmHeld && !this.prevGamepadConfirmHeld && !document.querySelector('dialog[open]')) {
      if (this.onConfirmAction) {
        this.onConfirmAction();
      }
    }
    this.prevGamepadConfirmHeld = confirmHeld;

    const gpChanged = DIRS.some((d) => gpDirs[d] !== this.gamepadDirs[d]);
    this.gamepadDirs = gpDirs;

    if (gpChanged) {
      this.recomputeAndEmit();
    }
    if (prevConnected !== anyConnected) {
      this.onLayoutOrGamepadChange();
    }
  }

  configure({ assignedDirs = [], effectiveDirs = [], enabled = true, isDashboardMode = false }) {
    const nextTier = detectLayoutTier(isDashboardMode);
    const prevKey = `${this.layoutTier}|${this.assignedDirs.join(',')}|${this.effectiveDirs.join(',')}`;

    this.layoutTier = nextTier;
    this.assignedDirs = [...assignedDirs];
    this.effectiveDirs = [...effectiveDirs];
    this.splitPadAssignment = computeSplitPadAssignment(this.effectiveDirs);
    this.enabled = Boolean(enabled);

    for (const [pid, dir] of this.activePointers.entries()) {
      if (dir && !this.effectiveDirs.includes(dir)) {
        this.activePointers.set(pid, null);
      }
    }
    for (const dir of [...this.activeKeys]) {
      if (!this.effectiveDirs.includes(dir)) {
        this.activeKeys.delete(dir);
      }
    }

    const nextKey = `${this.layoutTier}|${this.assignedDirs.join(',')}|${this.effectiveDirs.join(',')}`;
    if (prevKey !== nextKey || this.buttonElements.size === 0) {
      this.renderPadButtons();
    }

    this.recomputeAndEmit();
  }

  setEnabled(enabled) {
    const next = Boolean(enabled);
    if (this.enabled === next) return;
    this.enabled = next;
    if (!next) {
      this.releaseAll();
    }
  }

  releaseAll() {
    const hadAny =
      this.activePointers.size > 0 ||
      this.activeKeys.size > 0 ||
      DIRS.some((d) => this.gamepadDirs[d]) ||
      DIRS.some((d) => this.lastSentDirs[d]);

    this.activePointers.clear();
    this.activeKeys.clear();
    this.gamepadDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    this.updateButtonVisuals({ UP: false, DOWN: false, LEFT: false, RIGHT: false });

    if (hadAny) {
      this.lastSentDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
      this.seq += 1;
      this.onInputChange({ ...this.lastSentDirs }, this.seq);
    }
  }

  recomputeAndEmit() {
    const nextDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };

    if (this.enabled) {
      for (const dir of this.activePointers.values()) {
        if (dir && this.effectiveDirs.includes(dir)) {
          nextDirs[dir] = true;
        }
      }
      for (const dir of this.activeKeys) {
        if (this.effectiveDirs.includes(dir)) {
          nextDirs[dir] = true;
        }
      }
      for (const dir of DIRS) {
        if (this.gamepadDirs[dir] && this.effectiveDirs.includes(dir)) {
          nextDirs[dir] = true;
        }
      }
    }

    this.updateButtonVisuals(nextDirs);

    const changed = DIRS.some((d) => nextDirs[d] !== this.lastSentDirs[d]);
    if (changed) {
      this.lastSentDirs = nextDirs;
      this.seq += 1;
      this.onInputChange({ ...nextDirs }, this.seq);
    }
  }

  updateButtonVisuals(dirs) {
    for (const [dir, btnList] of this.buttonElements.entries()) {
      const pressed = Boolean(dirs[dir]);
      for (const btn of btnList) {
        btn.classList.toggle('is-pressed', pressed);
      }
    }
  }

  renderPadButtons() {
    if (!this.padContainer) return;
    this.padContainer.innerHTML = '';
    this.buttonElements.clear();

    const count = this.effectiveDirs.length;
    this.padContainer.dataset.keyCount = String(count);
    this.padContainer.dataset.layoutTier = this.layoutTier;
    this.padContainer.classList.toggle('is-kneel-mash', this.kneelMash);

    if (count === 0) {
      const empty = document.createElement('div');
      empty.className = 'pad-empty-notice';
      empty.textContent = '역할 정보를 불러오는 중…';
      this.padContainer.appendChild(empty);
      return;
    }

    if (this.layoutTier === 'TABLET_PORTRAIT') {
      const split = computeSplitPadAssignment(this.effectiveDirs);
      this.splitPadAssignment = split;

      const wrap = document.createElement('div');
      wrap.className = 'split-pad-shell';

      const leftPod = document.createElement('div');
      leftPod.id = 'dpad-split-left';
      leftPod.className = `split-pad-pod split-count-${split.left.length}`;
      leftPod.setAttribute('aria-label', '좌측 엄지 방향 패드');
      for (const dir of split.left) {
        leftPod.appendChild(this.createDirButton(dir, { compact: false, mirrorHint: count === 1 }));
      }

      const centerBridge = document.createElement('div');
      centerBridge.className = 'split-pad-bridge';
      centerBridge.textContent = count === 1 ? '양손 동일 키' : '양손 엄지 분할';

      const rightPod = document.createElement('div');
      rightPod.id = 'dpad-split-right';
      rightPod.className = `split-pad-pod split-count-${split.right.length}`;
      rightPod.setAttribute('aria-label', '우측 엄지 방향 패드');
      for (const dir of split.right) {
        rightPod.appendChild(this.createDirButton(dir, { compact: false, mirrorHint: count === 1 }));
      }

      wrap.append(leftPod, centerBridge, rightPod);
      this.padContainer.appendChild(wrap);
      return;
    }

    if (count === 4) {
      const grid = document.createElement('div');
      grid.className = 'dpad-cross-grid';
      for (const dir of DIRS) {
        const btn = this.createDirButton(dir, { compact: true });
        btn.classList.add(`dpad-pos-${dir.toLowerCase()}`);
        grid.appendChild(btn);
      }
      const center = document.createElement('div');
      center.className = 'dpad-cross-center';
      center.setAttribute('aria-hidden', 'true');
      grid.appendChild(center);
      this.padContainer.appendChild(grid);
      return;
    }

    const row = document.createElement('div');
    row.className = `arcade-btn-row arcade-count-${count}`;

    const ordered = [...this.effectiveDirs].sort(
      (a, b) => SPLIT_PAD_ORDER.indexOf(a) - SPLIT_PAD_ORDER.indexOf(b)
    );

    for (const dir of ordered) {
      const btn = this.createDirButton(dir, { compact: false });
      row.appendChild(btn);
    }
    this.padContainer.appendChild(row);
  }

  createDirButton(dir, { compact = false, mirrorHint = false } = {}) {
    const meta = DIR_META[dir];
    const isDelegated = !this.assignedDirs.includes(dir);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dir-pad-btn dir-${dir.toLowerCase()}${isDelegated ? ' is-delegated' : ''}${
      compact ? ' is-compact' : ''
    }`;
    btn.dataset.dir = dir;
    btn.setAttribute('aria-label', `${meta.ko} 방향 버튼`);

    const arrowSpan = document.createElement('span');
    arrowSpan.className = 'dir-btn-arrow-sprite';
    arrowSpan.setAttribute('aria-hidden', 'true');

    const labelSpan = document.createElement('span');
    labelSpan.className = 'dir-btn-label';
    labelSpan.textContent = compact ? meta.shortKo : meta.ko;

    const kneelTag = document.createElement('span');
    kneelTag.className = 'dir-btn-kneel-tag';
    kneelTag.textContent = '연타!';

    btn.append(arrowSpan, labelSpan, kneelTag);

    if (isDelegated && !compact) {
      const subSpan = document.createElement('span');
      subSpan.className = 'dir-btn-tag';
      subSpan.textContent = '위임됨';
      btn.appendChild(subSpan);
    } else if (mirrorHint && !compact) {
      const subSpan = document.createElement('span');
      subSpan.className = 'dir-btn-tag is-mirror';
      subSpan.textContent = '내 담당';
      btn.appendChild(subSpan);
    }

    if (!this.buttonElements.has(dir)) {
      this.buttonElements.set(dir, []);
    }
    this.buttonElements.get(dir).push(btn);
    return btn;
  }
}
