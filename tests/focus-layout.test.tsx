import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { expect, it, vi } from 'vitest';
import {
  FIXTURE_LOVELACE_CONFIGS,
  createInitialFixtureEntities,
} from '../src/fixtures/demo-dashboard';
import { parseLovelaceConfig } from '../src/ha/lovelace';
import { CardList } from '../src/components/CardRenderer';
import { PopupView } from '../src/components/PopupView';
import { buildDashboardFocusMap, buildPopupFocusMap } from '../src/nav/layout-focus';

it('matches all rendered controls in the demo views and popups to the remote map', () => {
  const ctx = {
    entities: createInitialFixtureEntities(),
    focusedId: null,
    onSetSliderValue: vi.fn(),
  };
  const callbacks = {
    onSelectView: vi.fn(),
    onTriggerAction: vi.fn(),
    onOpenPopup: vi.fn(),
    onStepSlider: vi.fn(),
    onCoverCommand: vi.fn(),
    onSelectCycle: vi.fn(),
    onOpenSettings: vi.fn(),
    onBack: vi.fn(),
  };
  const root = document.createElement('div');
  function check(ids: string[], dispose: () => void) {
    try {
      flush();
      const rendered = Array.from(root.querySelectorAll('button:not(:disabled)'), (element) =>
        element.getAttribute('data-focus-id'),
      );
      expect(rendered.length).toBe(ids.length);
      expect(new Set(rendered)).toEqual(new Set(ids));
    } finally {
      dispose();
    }
  }
  for (const config of Object.values(FIXTURE_LOVELACE_CONFIGS)) {
    const parsed = parseLovelaceConfig(config);
    for (const view of parsed.views) {
      const map = buildDashboardFocusMap([view], view, callbacks);
      check(
        map.rows.flat().filter((id) => id !== 'footer:gear'),
        render(() => <CardList cards={view.cards} ctx={ctx} />, root),
      );
    }
    for (const popup of Object.values(parsed.popups)) {
      const map = buildPopupFocusMap(popup, callbacks);
      check(
        map.rows.flat(),
        render(() => <PopupView popup={popup} ctx={ctx} />, root),
      );
    }
  }
});
