import type {
  LovelaceActionConfig,
  LovelaceDashboardMeta,
  NormalizedCard,
  NormalizedPopup,
  NormalizedSubButton,
  NormalizedView,
} from '../types/ha';
import { TIMEOUT_VALUES, type IdleTimeoutSeconds } from '../types/service';
import type { SliderOverrides } from '../ha/actions';
import { indexFocusRows, type FocusGrid } from './focus-manager';

interface Control {
  id: string;
  onTap: () => void;
  onHold?: () => void;
  onStep?: (delta: 1 | -1) => void;
  sliderCapturesHorizontal?: boolean;
  activeTabId?: string;
}
export interface FocusMapResult extends FocusGrid {
  handlers: Map<string, Control>;
  initialId?: string;
}

export interface DashboardFocusCallbacks {
  onSelectView: (index: number) => void;
  onTriggerAction: (action: LovelaceActionConfig | undefined, entity?: string) => void;
  onOpenPopup: (hash: string) => void;
  onStepSlider: (id: string, delta: 1 | -1, overrides?: SliderOverrides) => void;
  onCoverCommand: (entity: string, command: 'open' | 'stop' | 'close') => void;
  onSelectCycle: (entity: string, delta: 1 | -1) => void;
  onOpenSettings: () => void;
}

export function focusMapFor(rows: Control[][]): FocusMapResult {
  const handlers = new Map<string, Control>();
  const grid = indexFocusRows(
    rows.map((row) =>
      row.map((control) => {
        handlers.set(control.id, control);
        return control.id;
      }),
    ),
  );
  return { ...grid, handlers };
}

type ActionSource = {
  entity?: string;
  tapAction?: LovelaceActionConfig;
  holdAction?: LovelaceActionConfig;
};
function actionControl(
  id: string,
  source: ActionSource,
  cb: DashboardFocusCallbacks,
  defaultTap?: () => void,
): Control {
  return {
    id,
    onTap:
      !source.tapAction && defaultTap
        ? defaultTap
        : () => cb.onTriggerAction(source.tapAction, source.entity),
    onHold: source.holdAction
      ? () => cb.onTriggerAction(source.holdAction, source.entity)
      : undefined,
  };
}

function subButtons(parent: string, items: NormalizedSubButton[], cb: DashboardFocusCallbacks) {
  return items.map((item) => actionControl(parent + ':sub:' + item.id, item, cb));
}

export function isReadOnly(card: Extract<NormalizedCard, { kind: 'bubble-button' }>) {
  return card.buttonType === 'state' && !card.tapAction && !card.holdAction;
}

function cardRows(card: NormalizedCard, cb: DashboardFocusCallbacks, inline = false): Control[][] {
  switch (card.kind) {
    case 'container': {
      if (card.containerType !== 'grid' && card.containerType !== 'horizontal-stack')
        return card.cards.flatMap((child) => cardRows(child, cb, inline));
      const columns =
        card.containerType === 'grid'
          ? Math.max(1, Math.floor(card.columns ?? 2))
          : card.cards.length;
      const rows: Control[][] = [];
      // Merge corresponding rows across cells, including nested controls and chips.
      for (let i = 0; i < card.cards.length; i += columns) {
        const group: Control[][] = [];
        for (const child of card.cards.slice(i, i + columns)) {
          cardRows(child, cb, true).forEach((row, index) => {
            (group[index] ??= []).push(...row);
          });
        }
        rows.push(...group);
      }
      return rows;
    }
    case 'bubble-separator':
      return [subButtons(card.id, card.subButtons, cb)];
    case 'bubble-horizontal-buttons-stack':
      return [
        card.items.map((item) => ({
          id: card.id + ':item:' + item.id,
          onTap: () => {
            if (item.link?.startsWith('#')) cb.onOpenPopup(item.link);
            else if (item.entity) cb.onTriggerAction({ action: 'toggle' }, item.entity);
          },
        })),
      ];
    case 'ha-tile':
    case 'ha-light':
    case 'ha-button':
    case 'bubble-button': {
      const bubble = card.kind === 'bubble-button' ? card : undefined;
      const main = actionControl(card.id, card, cb);
      if (bubble?.buttonType === 'state' && !bubble.tapAction) main.onTap = () => {};
      const entity = card.entity;
      if (entity && (card.kind === 'ha-light' || bubble?.buttonType === 'slider')) {
        main.onStep = (delta) =>
          cb.onStepSlider(entity, delta, {
            min: bubble?.minValue,
            max: bubble?.maxValue,
            step: bubble?.step,
          });
        main.sliderCapturesHorizontal = !inline;
      }
      if (!bubble) return [[main]];
      return [isReadOnly(bubble) ? [] : [main], subButtons(card.id, bubble.subButtons, cb)];
    }
    case 'ha-thermostat':
    case 'bubble-climate': {
      const bubble = card.kind === 'bubble-climate' ? card : undefined;
      const onStep = (delta: 1 | -1) => cb.onStepSlider(card.entity, delta, { step: bubble?.step });
      const prefix = card.id + (bubble ? ':temp-' : ':');
      const controls: Control[] = [
        { id: prefix + 'down', onTap: () => onStep(-1), onStep },
        { id: prefix + 'up', onTap: () => onStep(1), onStep },
      ];
      if (!bubble) return [controls];
      controls.unshift({ ...actionControl(card.id, card, cb), onStep });
      return [controls, subButtons(card.id, bubble.subButtons, cb)];
    }
    case 'bubble-cover': {
      const onStep = (delta: 1 | -1) => cb.onStepSlider(card.entity, delta);
      const controls: Control[] = (['open', 'stop', 'close'] as const).map((command) => ({
        id: card.id + ':' + command,
        onTap: () => cb.onCoverCommand(card.entity, command),
        onStep,
      }));
      if (card.tapAction || card.holdAction)
        controls.unshift({ ...actionControl(card.id, card, cb, () => {}), onStep });
      return [controls, subButtons(card.id, card.subButtons, cb)];
    }
    case 'bubble-select': {
      const onStep = (delta: 1 | -1) => cb.onSelectCycle(card.entity, delta);
      return [
        [
          { ...actionControl(card.id, card, cb, () => onStep(1)), onStep },
          { id: card.id + ':prev', onTap: () => onStep(-1) },
          { id: card.id + ':next', onTap: () => onStep(1) },
        ],
        subButtons(card.id, card.subButtons, cb),
      ];
    }
    case 'ha-entities':
    case 'ha-glance': {
      const glance = card.kind === 'ha-glance';
      const columns = glance ? Math.max(1, Math.floor(card.columns ?? 4)) : 1;
      const rows: Control[][] = [];
      for (let i = 0; i < card.entities.length; i += columns) {
        rows.push(
          card.entities
            .slice(i, i + columns)
            .map((item) =>
              actionControl(card.id + (glance ? ':glance:' : ':ent:') + item.id, item, cb),
            ),
        );
      }
      return rows;
    }
  }
}

export function buildDashboardFocusMap(
  views: NormalizedView[],
  active: NormalizedView | undefined,
  cb: DashboardFocusCallbacks,
) {
  const tabs = views.length > 1 ? views : [];
  const activeIndex = active ? Math.max(0, tabs.indexOf(active)) : 0;
  const activeTabId = 'tab:' + activeIndex;
  const map = focusMapFor([
    [{ id: 'header:gear', onTap: cb.onOpenSettings }],
    tabs.map((_, index) => ({
      id: 'tab:' + index,
      activeTabId,
      onTap: () => cb.onSelectView(index),
    })),
    ...(active?.cards.flatMap((card) => cardRows(card, cb)) ?? []),
  ]);
  // Settings is reachable with Up, but start on the dashboard itself.
  map.initialId = tabs.length ? activeTabId : map.rows[1]?.[0];
  return map;
}

export function buildPopupFocusMap(
  popup: NormalizedPopup,
  cb: DashboardFocusCallbacks & { onBack: () => void },
) {
  return focusMapFor([
    [{ id: 'popup:back', onTap: cb.onBack }],
    subButtons('popup', popup.subButtons, cb),
    ...popup.cards.flatMap((card) => cardRows(card, cb)),
  ]);
}

export function buildSettingsFocusMap(
  dashboards: LovelaceDashboardMeta[],
  cb: {
    onBack: () => void;
    onSelectDashboard: (path: string | null) => void;
    onSelectIdleTimeout: (sec: IdleTimeoutSeconds) => void;
    onReconnect: () => void;
    onDisconnect: () => void;
  },
) {
  return focusMapFor([
    [{ id: 'settings:back', onTap: cb.onBack }],
    ...dashboards.map((dash, index) => [
      { id: 'settings:dash:' + index, onTap: () => cb.onSelectDashboard(dash.url_path) },
    ]),
    TIMEOUT_VALUES.map((sec) => ({
      id: 'settings:idle:' + sec,
      onTap: () => cb.onSelectIdleTimeout(sec),
    })),
    [{ id: 'settings:reconnect', onTap: cb.onReconnect }],
    [{ id: 'settings:disconnect', onTap: cb.onDisconnect }],
  ]);
}
