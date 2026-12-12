// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildFocusRows,
  createHoldOkController,
  mapKeyEvent,
  navigateFocus,
} from '../src/nav/focus-manager';

describe('mapKeyEvent', () => {
  it('maps standard arrow and Enter keys', () => {
    expect(mapKeyEvent({ key: 'ArrowUp' })).toBe('UP');
    expect(mapKeyEvent({ key: 'ArrowDown' })).toBe('DOWN');
    expect(mapKeyEvent({ key: 'ArrowLeft' })).toBe('LEFT');
    expect(mapKeyEvent({ key: 'ArrowRight' })).toBe('RIGHT');
    expect(mapKeyEvent({ key: 'Enter' })).toBe('OK');
  });

  it('maps webOS Back (461) and dev Escape/Backspace keys', () => {
    expect(mapKeyEvent({ key: 'Unidentified', keyCode: 461 })).toBe('BACK');
    expect(mapKeyEvent({ key: 'Escape', keyCode: 27 })).toBe('BACK');
    expect(mapKeyEvent({ key: 'Backspace', keyCode: 8 })).toBe('BACK');
  });

  it('maps webOS CH+/CH- (427/428) and PageUp/PageDown keys', () => {
    expect(mapKeyEvent({ key: 'Unidentified', keyCode: 427 })).toBe('CH_UP');
    expect(mapKeyEvent({ key: 'Unidentified', keyCode: 428 })).toBe('CH_DOWN');
    expect(mapKeyEvent({ key: 'PageUp' })).toBe('CH_UP');
    expect(mapKeyEvent({ key: 'PageDown' })).toBe('CH_DOWN');
  });

  it('returns null for unmapped keys', () => {
    expect(mapKeyEvent({ key: 'a', keyCode: 65 })).toBeNull();
  });
});

describe('navigateFocus', () => {
  const rows = buildFocusRows([
    { id: 'tab:0', row: 0, col: 0, kind: 'tab' },
    { id: 'tab:1', row: 0, col: 1, kind: 'tab' },
    { id: 'tab:2', row: 0, col: 2, kind: 'tab' },
    { id: 'card:main', row: 1, col: 0, kind: 'slider' },
    { id: 'sub:0', row: 2, col: 0, kind: 'sub-button' },
    { id: 'sub:1', row: 2, col: 1, kind: 'sub-button' },
    { id: 'sub:2', row: 2, col: 2, kind: 'sub-button' },
    { id: 'footer:gear', row: 3, col: 0, kind: 'gear' },
  ]);

  it('focuses first item when currentId is null', () => {
    expect(navigateFocus(rows, null, 'DOWN')).toEqual({
      nextId: 'tab:0',
      preferredCol: 0,
    });
  });

  it('clamps explicitly at all four edges without wrapping', () => {
    expect(navigateFocus(rows, 'tab:0', 'UP', 0).nextId).toBe('tab:0');
    expect(navigateFocus(rows, 'tab:0', 'LEFT', 0).nextId).toBe('tab:0');
    expect(navigateFocus(rows, 'tab:2', 'RIGHT', 2).nextId).toBe('tab:2');
    expect(navigateFocus(rows, 'footer:gear', 'DOWN', 0).nextId).toBe('footer:gear');
  });

  it('preserves preferredCol across single-column rows', () => {
    const step1 = navigateFocus(rows, 'tab:0', 'RIGHT', 0);
    expect(step1).toEqual({ nextId: 'tab:1', preferredCol: 1 });

    const step2 = navigateFocus(rows, step1.nextId, 'RIGHT', step1.preferredCol);
    expect(step2).toEqual({ nextId: 'tab:2', preferredCol: 2 });

    const down1 = navigateFocus(rows, step2.nextId, 'DOWN', step2.preferredCol);
    expect(down1).toEqual({ nextId: 'card:main', preferredCol: 2 });

    const down2 = navigateFocus(rows, down1.nextId, 'DOWN', down1.preferredCol);
    expect(down2).toEqual({ nextId: 'sub:2', preferredCol: 2 });

    const down3 = navigateFocus(rows, down2.nextId, 'DOWN', down2.preferredCol);
    expect(down3).toEqual({ nextId: 'footer:gear', preferredCol: 2 });
  });
});

describe('createHoldOkController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires onTap on short OK press', () => {
    const onTap = vi.fn();
    const onHold = vi.fn();
    const ctrl = createHoldOkController({ holdMs: 500, onTap, onHold });

    ctrl.handleKeyDown(false);
    vi.advanceTimersByTime(200);
    ctrl.handleKeyUp();

    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('fires onHold once on long OK press and suppresses onTap', () => {
    const onTap = vi.fn();
    const onHold = vi.fn();
    const ctrl = createHoldOkController({ holdMs: 500, onTap, onHold });

    ctrl.handleKeyDown(false);
    ctrl.handleKeyDown(true); // repeat ignored
    vi.advanceTimersByTime(550);
    ctrl.handleKeyUp();

    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('cancels pending hold cleanly', () => {
    const onTap = vi.fn();
    const onHold = vi.fn();
    const ctrl = createHoldOkController({ holdMs: 500, onTap, onHold });

    ctrl.handleKeyDown(false);
    ctrl.cancel();
    vi.advanceTimersByTime(1000);
    ctrl.handleKeyUp();

    expect(onHold).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
  });
});
