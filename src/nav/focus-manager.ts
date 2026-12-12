export type RemoteKey = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'OK' | 'BACK' | 'CH_UP' | 'CH_DOWN';

export type FocusDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface FocusNavigationResult {
  nextId: string | null;
  preferredCol: number;
}

export interface HoldOkOptions {
  holdMs?: number;
  onTap: () => void;
  onHold: () => void;
}

export interface HoldOkController {
  handleKeyDown: (repeat?: boolean) => void;
  handleKeyUp: () => void;
  cancel: () => void;
  isPressed: () => boolean;
}

const DEFAULT_HOLD_MS = 550;

/**
 * Normalizes LG webOS remote key events and PC development keyboard events
 * into a unified RemoteKey union.
 */
export function mapKeyEvent(e: { key: string; keyCode?: number }): RemoteKey | null {
  switch (e.key) {
    case 'ArrowUp':
      return 'UP';
    case 'ArrowDown':
      return 'DOWN';
    case 'ArrowLeft':
      return 'LEFT';
    case 'ArrowRight':
      return 'RIGHT';
    case 'Enter':
      return 'OK';
    case 'Escape':
    case 'Backspace':
    case 'BrowserBack':
      return 'BACK';
    case 'PageUp':
    case '+':
    case ']':
      return 'CH_UP';
    case 'PageDown':
    case '-':
    case '[':
      return 'CH_DOWN';
    default:
      break;
  }

  switch (e.keyCode) {
    case 38:
      return 'UP';
    case 40:
      return 'DOWN';
    case 37:
      return 'LEFT';
    case 39:
      return 'RIGHT';
    case 13:
      return 'OK';
    case 461:
      return 'BACK';
    case 427:
      return 'CH_UP';
    case 428:
      return 'CH_DOWN';
    default:
      return null;
  }
}

export interface FocusGrid {
  rows: string[][];
  positions: Map<string, { row: number; col: number }>;
}

export function indexFocusRows(input: string[][]): FocusGrid {
  const rows = input.filter((row) => row.length);
  const positions = new Map<string, { row: number; col: number }>();
  rows.forEach((items, row) => items.forEach((id, col) => positions.set(id, { row, col })));
  return { rows, positions };
}

export function navigateFocus(
  grid: FocusGrid,
  currentId: string | null,
  direction: FocusDirection,
  preferredCol?: number,
): FocusNavigationResult {
  const pos = currentId === null ? undefined : grid.positions.get(currentId);
  if (!pos) return { nextId: grid.rows[0]?.[0] ?? null, preferredCol: 0 };
  const { row, col } = pos;
  if (direction === 'LEFT' || direction === 'RIGHT') {
    const items = grid.rows[row]!;
    const next = Math.max(0, Math.min(items.length - 1, col + (direction === 'LEFT' ? -1 : 1)));
    return { nextId: items[next]!, preferredCol: next };
  }
  const desired = preferredCol ?? col;
  const target = grid.rows[row + (direction === 'UP' ? -1 : 1)];
  return {
    nextId: target?.[Math.min(desired, target.length - 1)] ?? currentId,
    preferredCol: desired,
  };
}

/**
 * Distinguishes short OK tap from long-press OK hold without leaking timers.
 */
export function createHoldOkController(options: HoldOkOptions): HoldOkController {
  const holdMs = Math.max(0, options.holdMs ?? DEFAULT_HOLD_MS);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pressed = false;
  let holdFired = false;

  const clearPendingTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    handleKeyDown(repeat = false): void {
      if (repeat || pressed) {
        return;
      }

      pressed = true;
      holdFired = false;
      clearPendingTimer();

      timer = setTimeout(() => {
        timer = null;
        if (!pressed) {
          return;
        }
        holdFired = true;
        options.onHold();
      }, holdMs);
    },

    handleKeyUp(): void {
      if (!pressed) {
        return;
      }

      clearPendingTimer();
      const didFireHold = holdFired;
      pressed = false;
      holdFired = false;

      if (!didFireHold) {
        options.onTap();
      }
    },

    cancel(): void {
      clearPendingTimer();
      pressed = false;
      holdFired = false;
    },

    isPressed(): boolean {
      return pressed;
    },
  };
}
