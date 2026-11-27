// public/js/controls.mjs
// Multi-touch PointerEvent D-pad controller (keyed by pointerId) + Desktop keyboard support.
// Strictly highlights ONLY the player's effective assigned directions and prevents stuck keys.

import { DIRS, DIR_META } from '/shared/constants.mjs';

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

export class TouchControls {
  /**
   * @param {object} opts
   * @param {HTMLElement} opts.padContainer
   * @param {(dirs: Record<string, boolean>, seq: number) => void} opts.onInputChange
   * @param {() => void} opts.onConfirmAction
   */
  constructor({ padContainer, onInputChange, onConfirmAction }) {
    this.padContainer = padContainer;
    this.onInputChange = onInputChange;
    this.onConfirmAction = onConfirmAction;

    /** @type {Map<number, string | null>} pointerId -> direction */
    this.activePointers = new Map();
    /** @type {Set<string>} keyboard directions */
    this.activeKeys = new Set();

    this.assignedDirs = [];
    this.effectiveDirs = [];
    this.enabled = false;
    this.seq = 0;

    this.lastSentDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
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

    this.padContainer.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      const btn = e.target?.closest?.('[data-dir]');
      if (!btn || !this.padContainer.contains(btn)) return;
      e.preventDefault();
      const dir = btn.dataset.dir;
      if (!this.effectiveDirs.includes(dir)) return;

      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in headless tests may omit capture support
      }
      this.activePointers.set(e.pointerId, dir);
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

    // Keyboard controls (Desktop testing & 1P preview)
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space' || e.code === 'Enter') {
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

    // Stuck-key prevention on tab switch, mobile screen lock, or window blur (MASTER_PLAN.md §5.3 & §6.2)
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.releaseAll();
      }
    });
  }

  /**
   * 플레이어 담당 방향 및 유효(위임 포함) 방향 갱신 후 맞춤형 아케이드 패드 렌더링
   */
  configure({ assignedDirs = [], effectiveDirs = [], enabled = true }) {
    const prevKey = `${this.assignedDirs.join(',')}|${this.effectiveDirs.join(',')}`;
    this.assignedDirs = [...assignedDirs];
    this.effectiveDirs = [...effectiveDirs];
    this.enabled = Boolean(enabled);

    // Prune any held direction no longer allowed
    for (const [pid, dir] of this.activePointers.entries()) {
      if (dir && !this.effectiveDirs.includes(dir)) {
        this.activePointers.delete(pid);
      }
    }
    for (const dir of [...this.activeKeys]) {
      if (!this.effectiveDirs.includes(dir)) {
        this.activeKeys.delete(dir);
      }
    }

    const nextKey = `${this.assignedDirs.join(',')}|${this.effectiveDirs.join(',')}`;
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
      DIRS.some((d) => this.lastSentDirs[d]);

    this.activePointers.clear();
    this.activeKeys.clear();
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
    for (const [dir, btn] of this.buttonElements.entries()) {
      btn.classList.toggle('is-pressed', Boolean(dirs[dir]));
    }
  }

  renderPadButtons() {
    this.padContainer.innerHTML = '';
    this.buttonElements.clear();

    const count = this.effectiveDirs.length;
    this.padContainer.dataset.keyCount = String(count);

    if (count === 0) {
      const empty = document.createElement('div');
      empty.className = 'pad-empty-notice';
      empty.textContent = '역할 정보를 불러오는 중…';
      this.padContainer.appendChild(empty);
      return;
    }

    // 4-key cross D-pad layout (1P Solo or full fallback delegation)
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

    // 1, 2, or 3 assigned directions: Giant ergonomic thumb arcade buttons!
    const row = document.createElement('div');
    row.className = `arcade-btn-row arcade-count-${count}`;

    // Canonical ergonomic left-to-right ordering so LEFT is always on left thumb and RIGHT on right thumb
    const ergonomicOrder = ['LEFT', 'UP', 'DOWN', 'RIGHT'];
    const ordered = [...this.effectiveDirs].sort(
      (a, b) => ergonomicOrder.indexOf(a) - ergonomicOrder.indexOf(b)
    );

    for (const dir of ordered) {
      const btn = this.createDirButton(dir, { compact: false });
      row.appendChild(btn);
    }
    this.padContainer.appendChild(row);
  }

  createDirButton(dir, { compact = false }) {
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

    btn.appendChild(arrowSpan);
    btn.appendChild(labelSpan);

    if (isDelegated && !compact) {
      const subSpan = document.createElement('span');
      subSpan.className = 'dir-btn-tag';
      subSpan.textContent = '위임됨';
      btn.appendChild(subSpan);
    }

    this.buttonElements.set(dir, btn);
    return btn;
  }
}
