// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  PointerController,
  formatGoldDisplay,
  sanitizeNicknameForDom,
  shouldResetRoomOnError,
} from '../src/client/controller';

describe('Mobile Pointer Controller & UI Helpers', () => {
  it('releases stuck pressed directions immediately on pointercancel, blur, or hidden visibility', () => {
    const sent: Array<{ dir: string; pressed: boolean }> = [];
    const ctrl = new PointerController((dir, pressed) => sent.push({ dir, pressed }));

    ctrl.press('up', 1);
    expect(sent).toEqual([{ dir: 'up', pressed: true }]);

    ctrl.handleGlobalRelease(); // triggered by window blur / visibilitychange
    expect(sent).toEqual([
      { dir: 'up', pressed: true },
      { dir: 'up', pressed: false },
    ]);

    ctrl.press('right', 2);
    ctrl.cancelPointer(2);
    expect(sent.at(-1)).toEqual({ dir: 'right', pressed: false });
  });

  it('formats rolling gold numbers and preserves safe plain-text nicknames', () => {
    expect(formatGoldDisplay(880_000)).toBe('880,000 G');
    // Review Focus #5: no HTML interpretation; length clamped to 12
    expect(sanitizeNicknameForDom('  <b>탕자1234567890</b>  ')).toBe('<b>탕자1234567');
  });

  it('resets local room state on expired/missing room errors', () => {
    expect(shouldResetRoomOnError('ROOM_NOT_FOUND')).toBe(true);
    expect(shouldResetRoomOnError('NOT_IN_ROOM')).toBe(true);
    expect(shouldResetRoomOnError('HOST_ONLY')).toBe(false);
  });
});
