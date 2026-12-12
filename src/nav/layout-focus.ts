import type {
  HassEntitiesMap,
  LovelaceActionConfig,
  LovelaceDashboardMeta,
  NormalizedCard,
  NormalizedPopup,
  NormalizedView,
} from '../types/ha';
import type { IdleTimeoutSeconds } from '../types/service';
import { buildFocusRows, type FocusItem, type FocusRow } from './focus-manager';

export interface FocusActionHandler {
  onTap: () => void;
  onHold?: () => void;
  onStep?: (delta: 1 | -1) => void;
  sliderCapturesHorizontal?: boolean;
}

export interface FocusMapResult {
  rows: FocusRow[];
  handlers: Map<string, FocusActionHandler>;
}

export interface DashboardFocusCallbacks {
  entities: HassEntitiesMap;
  onSelectView: (index: number) => void;
  onTriggerAction: (action: LovelaceActionConfig | undefined, defaultEntityId?: string) => void;
  onOpenPopup: (hash: string) => void;
  onStepSlider: (
    entityId: string,
    delta: 1 | -1,
    overrides?: { min?: number; max?: number; step?: number },
  ) => void;
  onClimateStep: (entityId: string, delta: 1 | -1, step?: number) => void;
  onCoverCommand: (entityId: string, action: 'open' | 'stop' | 'close') => void;
  onSelectCycle: (entityId: string, direction: 1 | -1) => void;
  onOpenSettings: () => void;
}

const TIMEOUT_VALUES: IdleTimeoutSeconds[] = [0, 30, 60, 120];

function collectCardFocus(
  cards: NormalizedCard[],
  items: FocusItem[],
  handlers: Map<string, FocusActionHandler>,
  cb: DashboardFocusCallbacks,
  nextRowRef: { value: number },
  inlineCol?: { row: number; colRef: { value: number } },
): void {
  const allocateRow = (): number => {
    const r = nextRowRef.value;
    nextRowRef.value += 1;
    return r;
  };

  const pushSubButtons = (
    cardId: string,
    subButtons: Array<{
      id: string;
      entity?: string;
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }>,
  ) => {
    if (subButtons.length === 0) return;
    const row = allocateRow();
    subButtons.forEach((sb, idx) => {
      const id = `${cardId}:sub:${sb.id}`;
      items.push({ id, row, col: idx, kind: 'sub-button' });
      handlers.set(id, {
        onTap: () => cb.onTriggerAction(sb.tapAction ?? { action: 'toggle' }, sb.entity),
        onHold: sb.holdAction ? () => cb.onTriggerAction(sb.holdAction, sb.entity) : undefined,
      });
    });
  };

  for (const card of cards) {
    switch (card.kind) {
      case 'container': {
        if (card.containerType === 'horizontal-stack') {
          const row = allocateRow();
          const colRef = { value: 0 };
          collectCardFocus(card.cards, items, handlers, cb, nextRowRef, { row, colRef });
        } else if (card.containerType === 'grid') {
          const cols = Math.max(1, card.columns ?? 2);
          for (let i = 0; i < card.cards.length; i += cols) {
            const slice = card.cards.slice(i, i + cols);
            const row = allocateRow();
            const colRef = { value: 0 };
            collectCardFocus(slice, items, handlers, cb, nextRowRef, { row, colRef });
          }
        } else {
          collectCardFocus(card.cards, items, handlers, cb, nextRowRef);
        }
        break;
      }

      case 'bubble-separator': {
        pushSubButtons(card.id, card.subButtons);
        break;
      }

      case 'bubble-horizontal-buttons-stack': {
        if (card.items.length === 0) break;
        const row = allocateRow();
        card.items.forEach((btn, idx) => {
          const id = `${card.id}:item:${btn.id}`;
          items.push({ id, row, col: idx, kind: 'control' });
          handlers.set(id, {
            onTap: () => {
              if (btn.link && btn.link.startsWith('#')) {
                cb.onOpenPopup(btn.link);
              } else if (btn.entity) {
                cb.onTriggerAction({ action: 'toggle' }, btn.entity);
              }
            },
          });
        });
        break;
      }

      case 'bubble-button': {
        const row = inlineCol ? inlineCol.row : allocateRow();
        const col = inlineCol ? inlineCol.colRef.value++ : 0;
        const isSlider = card.buttonType === 'slider' && Boolean(card.entity);
        const isReadonly = card.buttonType === 'state' && !card.tapAction && !card.holdAction;
        if (!isReadonly) {
          items.push({ id: card.id, row, col, kind: isSlider ? 'slider' : 'card' });
          const defaultAction: LovelaceActionConfig | undefined =
            card.buttonType === 'name' ? card.tapAction : (card.tapAction ?? { action: 'toggle' });
          handlers.set(card.id, {
            onTap: () => cb.onTriggerAction(defaultAction, card.entity),
            onHold: card.holdAction
              ? () => cb.onTriggerAction(card.holdAction, card.entity)
              : undefined,
            onStep:
              isSlider && card.entity
                ? (delta) =>
                    cb.onStepSlider(card.entity!, delta, {
                      min: card.minValue,
                      max: card.maxValue,
                      step: card.step,
                    })
                : undefined,
            sliderCapturesHorizontal: isSlider && !inlineCol,
          });
        }
        if (!inlineCol) {
          pushSubButtons(card.id, card.subButtons);
        }
        break;
      }

      case 'bubble-climate': {
        const row = allocateRow();
        const mainId = card.id;
        const downId = `${card.id}:temp-down`;
        const upId = `${card.id}:temp-up`;
        items.push(
          { id: mainId, row, col: 0, kind: 'card' },
          { id: downId, row, col: 1, kind: 'control' },
          { id: upId, row, col: 2, kind: 'control' },
        );
        handlers.set(mainId, {
          onTap: () => cb.onTriggerAction(card.tapAction ?? { action: 'toggle' }, card.entity),
          onHold: card.holdAction
            ? () => cb.onTriggerAction(card.holdAction, card.entity)
            : undefined,
          onStep: (delta) => cb.onClimateStep(card.entity, delta, card.step),
        });
        handlers.set(downId, {
          onTap: () => cb.onClimateStep(card.entity, -1, card.step),
          onStep: (delta) => cb.onClimateStep(card.entity, delta, card.step),
        });
        handlers.set(upId, {
          onTap: () => cb.onClimateStep(card.entity, 1, card.step),
          onStep: (delta) => cb.onClimateStep(card.entity, delta, card.step),
        });
        pushSubButtons(card.id, card.subButtons);
        break;
      }

      case 'bubble-cover': {
        const row = allocateRow();
        const openId = `${card.id}:open`;
        const stopId = `${card.id}:stop`;
        const closeId = `${card.id}:close`;
        items.push(
          { id: openId, row, col: 0, kind: 'control' },
          { id: stopId, row, col: 1, kind: 'control' },
          { id: closeId, row, col: 2, kind: 'control' },
        );
        const stepFn = (delta: 1 | -1) => cb.onStepSlider(card.entity, delta);
        handlers.set(openId, {
          onTap: () => cb.onCoverCommand(card.entity, 'open'),
          onStep: stepFn,
        });
        handlers.set(stopId, {
          onTap: () => cb.onCoverCommand(card.entity, 'stop'),
          onStep: stepFn,
        });
        handlers.set(closeId, {
          onTap: () => cb.onCoverCommand(card.entity, 'close'),
          onStep: stepFn,
        });
        pushSubButtons(card.id, card.subButtons);
        break;
      }

      case 'bubble-select': {
        const row = allocateRow();
        const prevId = `${card.id}:prev`;
        const nextId = `${card.id}:next`;
        items.push(
          { id: card.id, row, col: 0, kind: 'card' },
          { id: prevId, row, col: 1, kind: 'control' },
          { id: nextId, row, col: 2, kind: 'control' },
        );
        handlers.set(card.id, {
          onTap: () => cb.onSelectCycle(card.entity, 1),
          onStep: (delta) => cb.onSelectCycle(card.entity, delta),
        });
        handlers.set(prevId, {
          onTap: () => cb.onSelectCycle(card.entity, -1),
        });
        handlers.set(nextId, {
          onTap: () => cb.onSelectCycle(card.entity, 1),
        });
        pushSubButtons(card.id, card.subButtons);
        break;
      }

      case 'ha-tile': {
        const row = inlineCol ? inlineCol.row : allocateRow();
        const col = inlineCol ? inlineCol.colRef.value++ : 0;
        items.push({ id: card.id, row, col, kind: 'card' });
        handlers.set(card.id, {
          onTap: () => cb.onTriggerAction(card.tapAction ?? { action: 'toggle' }, card.entity),
          onHold: card.holdAction
            ? () => cb.onTriggerAction(card.holdAction, card.entity)
            : undefined,
        });
        break;
      }

      case 'ha-light': {
        const row = inlineCol ? inlineCol.row : allocateRow();
        const col = inlineCol ? inlineCol.colRef.value++ : 0;
        items.push({ id: card.id, row, col, kind: 'slider' });
        handlers.set(card.id, {
          onTap: () => cb.onTriggerAction(card.tapAction ?? { action: 'toggle' }, card.entity),
          onHold: card.holdAction
            ? () => cb.onTriggerAction(card.holdAction, card.entity)
            : undefined,
          onStep: (delta) => cb.onStepSlider(card.entity, delta),
          sliderCapturesHorizontal: !inlineCol,
        });
        break;
      }

      case 'ha-button': {
        const row = inlineCol ? inlineCol.row : allocateRow();
        const col = inlineCol ? inlineCol.colRef.value++ : 0;
        items.push({ id: card.id, row, col, kind: 'card' });
        handlers.set(card.id, {
          onTap: () => cb.onTriggerAction(card.tapAction ?? { action: 'toggle' }, card.entity),
          onHold: card.holdAction
            ? () => cb.onTriggerAction(card.holdAction, card.entity)
            : undefined,
        });
        break;
      }

      case 'ha-entities': {
        for (const item of card.entities) {
          const row = allocateRow();
          const id = `${card.id}:ent:${item.id}`;
          items.push({ id, row, col: 0, kind: 'card' });
          handlers.set(id, {
            onTap: () => cb.onTriggerAction(item.tapAction ?? { action: 'toggle' }, item.entity),
          });
        }
        break;
      }

      case 'ha-glance': {
        const cols = Math.max(1, card.columns ?? Math.min(card.entities.length, 4));
        for (let i = 0; i < card.entities.length; i += cols) {
          const slice = card.entities.slice(i, i + cols);
          const row = allocateRow();
          slice.forEach((item, colIdx) => {
            const id = `${card.id}:glance:${item.id}`;
            items.push({ id, row, col: colIdx, kind: 'card' });
            handlers.set(id, {
              onTap: () => cb.onTriggerAction(item.tapAction ?? { action: 'toggle' }, item.entity),
            });
          });
        }
        break;
      }

      case 'ha-thermostat': {
        const row = allocateRow();
        const downId = `${card.id}:down`;
        const upId = `${card.id}:up`;
        items.push(
          { id: downId, row, col: 0, kind: 'control' },
          { id: upId, row, col: 1, kind: 'control' },
        );
        handlers.set(downId, {
          onTap: () => cb.onClimateStep(card.entity, -1),
          onStep: (delta) => cb.onClimateStep(card.entity, delta),
        });
        handlers.set(upId, {
          onTap: () => cb.onClimateStep(card.entity, 1),
          onStep: (delta) => cb.onClimateStep(card.entity, delta),
        });
        break;
      }
    }
  }
}

export function buildDashboardFocusMap(
  views: NormalizedView[],
  activeView: NormalizedView | undefined,
  cb: DashboardFocusCallbacks,
): FocusMapResult {
  const items: FocusItem[] = [];
  const handlers = new Map<string, FocusActionHandler>();
  const nextRowRef = { value: 0 };

  if (views.length > 1) {
    const tabRow = nextRowRef.value++;
    views.forEach((_v, idx) => {
      const id = `tab:${idx}`;
      items.push({ id, row: tabRow, col: idx, kind: 'tab' });
      handlers.set(id, {
        onTap: () => cb.onSelectView(idx),
      });
    });
  }

  if (activeView) {
    collectCardFocus(activeView.cards, items, handlers, cb, nextRowRef);
  }

  const gearRow = nextRowRef.value++;
  items.push({ id: 'footer:gear', row: gearRow, col: 0, kind: 'gear' });
  handlers.set('footer:gear', {
    onTap: () => cb.onOpenSettings(),
  });

  return { rows: buildFocusRows(items), handlers };
}

export function buildPopupFocusMap(
  popup: NormalizedPopup,
  cb: DashboardFocusCallbacks & { onBack: () => void },
): FocusMapResult {
  const items: FocusItem[] = [];
  const handlers = new Map<string, FocusActionHandler>();
  const nextRowRef = { value: 0 };

  const backRow = nextRowRef.value++;
  items.push({ id: 'popup:back', row: backRow, col: 0, kind: 'control' });
  handlers.set('popup:back', { onTap: cb.onBack });

  if (popup.subButtons.length > 0) {
    const sbRow = nextRowRef.value++;
    popup.subButtons.forEach((sb, idx) => {
      const id = `popup:sub:${sb.id}`;
      items.push({ id, row: sbRow, col: idx, kind: 'sub-button' });
      handlers.set(id, {
        onTap: () => cb.onTriggerAction(sb.tapAction ?? { action: 'toggle' }, sb.entity),
        onHold: sb.holdAction ? () => cb.onTriggerAction(sb.holdAction, sb.entity) : undefined,
      });
    });
  }

  collectCardFocus(popup.cards, items, handlers, cb, nextRowRef);

  return { rows: buildFocusRows(items), handlers };
}

export function buildSettingsFocusMap(
  dashboards: LovelaceDashboardMeta[],
  callbacks: {
    onBack: () => void;
    onSelectDashboard: (urlPath: string | null) => void;
    onSelectIdleTimeout: (seconds: IdleTimeoutSeconds) => void;
    onReconnect: () => void;
    onDisconnect: () => void;
  },
): FocusMapResult {
  const items: FocusItem[] = [];
  const handlers = new Map<string, FocusActionHandler>();
  let row = 0;

  items.push({ id: 'settings:back', row: row++, col: 0, kind: 'control' });
  handlers.set('settings:back', { onTap: callbacks.onBack });

  dashboards.forEach((dash, idx) => {
    const id = `settings:dash:${idx}`;
    items.push({ id, row: row++, col: 0, kind: 'card' });
    handlers.set(id, { onTap: () => callbacks.onSelectDashboard(dash.url_path) });
  });

  const idleRow = row++;
  TIMEOUT_VALUES.forEach((sec, col) => {
    const id = `settings:idle:${sec}`;
    items.push({ id, row: idleRow, col, kind: 'control' });
    handlers.set(id, { onTap: () => callbacks.onSelectIdleTimeout(sec) });
  });

  items.push({ id: 'settings:reconnect', row: row++, col: 0, kind: 'card' });
  handlers.set('settings:reconnect', { onTap: callbacks.onReconnect });

  items.push({ id: 'settings:disconnect', row: row++, col: 0, kind: 'card' });
  handlers.set('settings:disconnect', { onTap: callbacks.onDisconnect });

  return { rows: buildFocusRows(items), handlers };
}

export function buildPairingFocusMap(callbacks: {
  onRetry: () => void;
  onUseFixture?: () => void;
}): FocusMapResult {
  const items: FocusItem[] = [{ id: 'pairing:retry', row: 0, col: 0, kind: 'control' }];
  const handlers = new Map<string, FocusActionHandler>();
  handlers.set('pairing:retry', { onTap: callbacks.onRetry });

  if (callbacks.onUseFixture) {
    items.push({ id: 'pairing:fixture', row: 0, col: 1, kind: 'control' });
    handlers.set('pairing:fixture', { onTap: callbacks.onUseFixture });
  }

  return { rows: buildFocusRows(items), handlers };
}
