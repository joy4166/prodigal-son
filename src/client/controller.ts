import type { Direction } from '../shared/types';

export function formatGoldDisplay(gold: number): string {
  return `${Math.max(0, Math.floor(gold)).toLocaleString('en-US')} G`;
}

export function sanitizeNicknameForDom(raw: string): string {
  return raw.trim().slice(0, 12);
}

export function shouldResetRoomOnError(code: string): boolean {
  return code === 'ROOM_NOT_FOUND' || code === 'NOT_IN_ROOM';
}

export class PointerController {
  private readonly onInput: (dir: Direction, pressed: boolean) => void;
  private readonly activePointers = new Map<number, Direction>();
  private readonly heldCounts = new Map<Direction, number>();
  private cleanupFns: Array<() => void> = [];

  constructor(onInput: (dir: Direction, pressed: boolean) => void) {
    this.onInput = onInput;
  }

  press(dir: Direction, pointerId: number): void {
    const prevDir = this.activePointers.get(pointerId);
    if (prevDir === dir) return;
    if (prevDir) {
      this.cancelPointer(pointerId);
    }
    this.activePointers.set(pointerId, dir);
    const prevCount = this.heldCounts.get(dir) ?? 0;
    this.heldCounts.set(dir, prevCount + 1);
    if (prevCount === 0) {
      this.onInput(dir, true);
    }
  }

  cancelPointer(pointerId: number): void {
    const dir = this.activePointers.get(pointerId);
    if (!dir) return;
    this.activePointers.delete(pointerId);
    const nextCount = Math.max(0, (this.heldCounts.get(dir) ?? 1) - 1);
    this.heldCounts.set(dir, nextCount);
    if (nextCount === 0) {
      this.onInput(dir, false);
    }
  }

  handleGlobalRelease(): void {
    const activeDirs = new Set<Direction>();
    for (const [dir, count] of this.heldCounts.entries()) {
      if (count > 0) activeDirs.add(dir);
    }
    this.activePointers.clear();
    this.heldCounts.clear();
    for (const dir of activeDirs) {
      this.onInput(dir, false);
    }
  }

  attach(
    buttonsByDirection: Record<Direction, HTMLElement>,
    onFirstGesture?: () => void,
    canPressDirection?: (dir: Direction) => boolean,
  ): void {
    this.detach();

    const dirs: Direction[] = ['up', 'down', 'left', 'right'];
    for (const dir of dirs) {
      const btn = buttonsByDirection[dir];
      const onDown = (e: PointerEvent) => {
        onFirstGesture?.();
        if (canPressDirection && !canPressDirection(dir)) return;
        e.preventDefault();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore environments without pointer capture
        }
        btn.classList.add('pressed');
        this.press(dir, e.pointerId);
      };

      const onUp = (e: PointerEvent) => {
        btn.classList.remove('pressed');
        this.cancelPointer(e.pointerId);
      };

      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('lostpointercapture', onUp);
      this.cleanupFns.push(() => {
        btn.removeEventListener('pointerdown', onDown);
        btn.removeEventListener('pointerup', onUp);
        btn.removeEventListener('pointercancel', onUp);
        btn.removeEventListener('lostpointercapture', onUp);
      });
    }

    const keyMap: Record<string, Direction> = {
      ArrowUp: 'up',
      KeyW: 'up',
      ArrowDown: 'down',
      KeyS: 'down',
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
    };
    const keyboardOffset = 10_000;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const dir = keyMap[e.code];
      if (!dir) return;
      onFirstGesture?.();
      if (canPressDirection && !canPressDirection(dir)) return;
      e.preventDefault();
      buttonsByDirection[dir].classList.add('pressed');
      this.press(dir, keyboardOffset + dirs.indexOf(dir));
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const dir = keyMap[e.code];
      if (!dir) return;
      buttonsByDirection[dir].classList.remove('pressed');
      this.cancelPointer(keyboardOffset + dirs.indexOf(dir));
    };

    const onGlobalBlur = () => {
      for (const dir of dirs) buttonsByDirection[dir].classList.remove('pressed');
      this.handleGlobalRelease();
    };

    const onVisChange = () => {
      if (document.hidden) onGlobalBlur();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onGlobalBlur);
    document.addEventListener('visibilitychange', onVisChange);

    this.cleanupFns.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onGlobalBlur);
      document.removeEventListener('visibilitychange', onVisChange);
    });
  }

  detach(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.handleGlobalRelease();
  }
}
