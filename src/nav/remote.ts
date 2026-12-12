import { createEffect, createSignal, onSettled, untrack } from 'solid-js';
import {
  createHoldOkController,
  mapKeyEvent,
  navigateFocus,
  type RemoteKey,
} from './focus-manager';
import type { FocusMapResult } from './layout-focus';

function pointerId(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  return event.target.closest<HTMLElement>('[data-focus-id]')?.dataset.focusId;
}

export function createRemote(options: {
  map: () => FocusMapResult;
  closed: () => boolean;
  reopen: () => void;
  back: () => void;
  activity: () => void;
  onKey: (key: RemoteKey) => void;
}) {
  const [focusedId, setFocused] = createSignal<string | null>(null);
  let preferredCol = 0;
  function focus(id: string | null, map = options.map()) {
    preferredCol = id ? (map.positions.get(id)?.col ?? 0) : 0;
    setFocused(id);
  }
  createEffect(options.map, (map) => {
    const id = untrack(focusedId);
    if (!id || !map.handlers.has(id)) focus(map.activeTabId ?? map.rows[0]?.[0] ?? null, map);
  });
  createEffect(focusedId, (id) => {
    if (!id) return;
    document
      .querySelector('[data-focus-id="' + CSS.escape(id) + '"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });

  function hover(event: MouseEvent) {
    const id = pointerId(event);
    if (id && id !== focusedId() && options.map().handlers.has(id)) {
      options.activity();
      focus(id);
    }
  }
  function click(event: MouseEvent) {
    const id = pointerId(event);
    if (id) options.map().handlers.get(id)?.onTap();
  }

  onSettled(() => {
    // A hold belongs to the control where OK went down, even if the view changes.
    let pressed: string | null = null;
    let pressedMap: FocusMapResult | undefined;
    function activate(hold: boolean) {
      if (options.closed() || pressedMap !== options.map() || !pressed || pressed !== focusedId())
        return;
      const control = options.map().handlers.get(pressed);
      if (hold) control?.onHold?.();
      else control?.onTap();
    }
    const ok = createHoldOkController({
      onTap: () => activate(false),
      onHold: () => activate(true),
    });
    function keyDown(event: KeyboardEvent) {
      if (options.closed()) {
        if (event.key === 'r' || event.key === 'R') options.reopen();
        return;
      }
      const key = mapKeyEvent(event);
      if (!key) return;
      event.preventDefault();
      options.activity();
      options.onKey(key);
      const id = focusedId();
      if (key === 'OK') {
        if (!ok.isPressed()) {
          pressed = id;
          pressedMap = options.map();
        }
        ok.handleKeyDown(event.repeat);
        return;
      }
      ok.cancel();
      if (key === 'BACK') return options.back();
      const map = options.map();
      const control = id ? map.handlers.get(id) : undefined;
      if (key === 'CH_UP' || key === 'CH_DOWN') return control?.onStep?.(key === 'CH_UP' ? 1 : -1);
      if ((key === 'LEFT' || key === 'RIGHT') && control?.sliderCapturesHorizontal) {
        return control.onStep?.(key === 'RIGHT' ? 1 : -1);
      }
      const result = navigateFocus(map, id, key, preferredCol);
      if (map.activeTabId && result.nextId && map.rows[0]?.includes(result.nextId)) {
        if (key === 'UP') return focus(map.activeTabId, map);
        if (key === 'LEFT' || key === 'RIGHT') return map.handlers.get(result.nextId)?.onTap();
      }
      preferredCol = result.preferredCol;
      setFocused(result.nextId);
    }
    function keyUp(event: KeyboardEvent) {
      if (mapKeyEvent(event) !== 'OK') return;
      event.preventDefault();
      ok.handleKeyUp();
    }
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', ok.cancel);
    window.addEventListener('pointerdown', options.activity, { passive: true });
    window.addEventListener('wheel', options.activity, { passive: true });
    return () => {
      ok.cancel();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', ok.cancel);
      window.removeEventListener('pointerdown', options.activity);
      window.removeEventListener('wheel', options.activity);
    };
  });
  return { focusedId, focus, hover, click };
}
