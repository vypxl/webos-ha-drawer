export type RemoteKey = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'OK' | 'BACK' | 'CH_UP' | 'CH_DOWN';

export type FocusDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type FocusItemKind = 'tab' | 'card' | 'slider' | 'sub-button' | 'control' | 'gear';

export interface FocusItem {
  id: string;
  row: number;
  col: number;
  kind?: FocusItemKind;
}

export interface FocusRow {
  rowIndex: number;
  items: FocusItem[];
}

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

/**
 * Groups focus items by row index (ascending) and sorts items within each row
 * by column index (ascending).
 */
export function buildFocusRows(items: FocusItem[]): FocusRow[] {
  if (items.length === 0) {
    return [];
  }

  const byRow = new Map<number, FocusItem[]>();
  for (const item of items) {
    const existing = byRow.get(item.row);
    if (existing) {
      existing.push(item);
    } else {
      byRow.set(item.row, [item]);
    }
  }

  const sortedEntries = Array.from(byRow.entries());
  // oxlint-disable-next-line unicorn/no-array-sort -- ES2022 / Chrome 79 target lacks Array.prototype.toSorted
  sortedEntries.sort(([rowA], [rowB]) => rowA - rowB);

  return sortedEntries.map(([rowIndex, rowItems]) => {
    const sortedItems = rowItems.slice();
    // oxlint-disable-next-line unicorn/no-array-sort -- ES2022 / Chrome 79 target lacks Array.prototype.toSorted
    sortedItems.sort((a, b) => a.col - b.col);
    return {
      rowIndex,
      items: sortedItems,
    };
  });
}

/**
 * Deterministic 2D grid navigation with explicit edge clamping and preserved
 * horizontal column memory across uneven rows.
 */
export function navigateFocus(
  rows: FocusRow[],
  currentId: string | null,
  direction: FocusDirection,
  preferredCol?: number,
): FocusNavigationResult {
  const nonEmptyRows = rows.filter((row) => row.items.length > 0);
  if (nonEmptyRows.length === 0) {
    return { nextId: null, preferredCol: 0 };
  }

  const firstItem = nonEmptyRows[0]?.items[0];
  if (currentId === null) {
    return { nextId: firstItem ? firstItem.id : null, preferredCol: 0 };
  }

  let currentRowPos = -1;
  let currentColPos = -1;

  for (let r = 0; r < nonEmptyRows.length; r += 1) {
    const row = nonEmptyRows[r];
    if (!row) {
      continue;
    }
    const c = row.items.findIndex((item) => item.id === currentId);
    if (c !== -1) {
      currentRowPos = r;
      currentColPos = c;
      break;
    }
  }

  if (currentRowPos === -1 || currentColPos === -1) {
    return { nextId: firstItem ? firstItem.id : null, preferredCol: 0 };
  }

  const currentRow = nonEmptyRows[currentRowPos];
  if (!currentRow) {
    return { nextId: firstItem ? firstItem.id : null, preferredCol: 0 };
  }

  const effectivePreferredCol =
    preferredCol !== undefined && Number.isFinite(preferredCol)
      ? Math.max(0, Math.floor(preferredCol))
      : currentColPos;

  if (direction === 'LEFT' || direction === 'RIGHT') {
    const delta = direction === 'LEFT' ? -1 : 1;
    const nextColPos = Math.max(0, Math.min(currentRow.items.length - 1, currentColPos + delta));
    const targetItem = currentRow.items[nextColPos];
    return {
      nextId: targetItem ? targetItem.id : currentId,
      preferredCol: nextColPos,
    };
  }

  const rowDelta = direction === 'UP' ? -1 : 1;
  const nextRowPos = Math.max(0, Math.min(nonEmptyRows.length - 1, currentRowPos + rowDelta));

  if (nextRowPos === currentRowPos) {
    return {
      nextId: currentId,
      preferredCol: effectivePreferredCol,
    };
  }

  const targetRow = nonEmptyRows[nextRowPos];
  if (!targetRow || targetRow.items.length === 0) {
    return {
      nextId: currentId,
      preferredCol: effectivePreferredCol,
    };
  }

  const clampedColPos = Math.min(effectivePreferredCol, targetRow.items.length - 1);
  const targetItem = targetRow.items[clampedColPos];

  return {
    nextId: targetItem ? targetItem.id : currentId,
    preferredCol: effectivePreferredCol,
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
