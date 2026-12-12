import type { HassEntitiesMap, NormalizedCard, ParsedDashboard } from '../types/ha';
import { extractEntityIds } from './lovelace';

const KEY = 'ha-drawer:dashboard:v1';
const MAX_LENGTH = 512 * 1024;

interface DashboardPreview {
  server: string;
  path: string | null;
  viewIndex: number;
  dashboard: ParsedDashboard;
  entities: HassEntitiesMap;
}

// Only persist attributes used to draw controls. HA can also supply signed
// image URLs, access tokens, device metadata and large history arrays.
const displayAttributes = [
  'friendly_name',
  'unit_of_measurement',
  'brightness',
  'rgb_color',
  'hs_color',
  'volume_level',
  'current_position',
  'percentage',
  'percentage_step',
  'temperature',
  'temperature_unit',
  'current_temperature',
  'target_temp_step',
  'min_temp',
  'max_temp',
  'humidity',
  'current_humidity',
  'min',
  'max',
  'step',
];

function validCard(card: NormalizedCard): boolean {
  if (!card || typeof card.id !== 'string') return false;
  switch (card.kind) {
    case 'container':
      return Array.isArray(card.cards) && card.cards.every(validCard);
    case 'bubble-button':
    case 'bubble-separator':
    case 'bubble-cover':
    case 'bubble-select':
    case 'bubble-climate':
      return (
        Array.isArray(card.subButtons) &&
        card.subButtons.every((item) => typeof item?.id === 'string')
      );
    case 'bubble-horizontal-buttons-stack':
      return Array.isArray(card.items) && card.items.every((item) => typeof item?.id === 'string');
    case 'ha-entities':
    case 'ha-glance':
      return (
        Array.isArray(card.entities) &&
        card.entities.every((item) => typeof item?.entity === 'string')
      );
    case 'ha-light':
    case 'ha-tile':
    case 'ha-thermostat':
      return typeof card.entity === 'string';
    case 'ha-button':
      return true;
    default:
      return false;
  }
}

export function clearDashboardCache() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage can be disabled on the device.
  }
}

export function readDashboardCache(): DashboardPreview | null {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return null;
    if (text.length > MAX_LENGTH) throw new Error('Oversized preview');
    const preview: DashboardPreview = JSON.parse(text);
    const { dashboard, entities, viewIndex, path, server } = preview;
    if (
      typeof server !== 'string' ||
      (path !== null && typeof path !== 'string') ||
      typeof dashboard.title !== 'string' ||
      !Array.isArray(dashboard.views) ||
      !Number.isInteger(viewIndex) ||
      !dashboard.views[viewIndex] ||
      !dashboard.views.every(
        (view) =>
          typeof view.title === 'string' &&
          Array.isArray(view.cards) &&
          view.cards.every(validCard),
      ) ||
      !Object.values(entities).every(
        (e) =>
          typeof e.entity_id === 'string' &&
          typeof e.state === 'string' &&
          e.attributes &&
          typeof e.attributes === 'object',
      )
    )
      throw new Error('Invalid preview');
    return preview;
  } catch {
    clearDashboardCache();
    return null;
  }
}

export function cacheServer(haUrl: string) {
  const url = new URL(haUrl);
  return url.origin + url.pathname;
}

export function writeDashboardCache(preview: DashboardPreview) {
  try {
    const { dashboard, server } = preview;
    const entities: HassEntitiesMap = {};
    const entityIds = extractEntityIds({ views: dashboard.views, popups: {} });
    for (const id of entityIds) {
      const entity = preview.entities[id];
      if (!entity) continue;
      const attributes: Record<string, unknown> = {};
      for (const key of displayAttributes) {
        const value = entity.attributes[key];
        if (value !== undefined) attributes[key] = value;
      }
      entities[id] = { ...entity, attributes };
    }
    const text = JSON.stringify(
      {
        server: cacheServer(server),
        path: preview.path,
        viewIndex: preview.viewIndex,
        dashboard: { title: dashboard.title, views: dashboard.views, popups: {}, entityIds },
        entities,
      },
      (key, value) => {
        // Keep focusable cards focusable without storing service data or URLs.
        if (key === 'tapAction' || key === 'holdAction')
          return value ? { action: 'none' } : undefined;
        return key === 'link' ? undefined : value;
      },
    );
    if (text.length > MAX_LENGTH || !dashboard.views.length) return clearDashboardCache();
    localStorage.setItem(KEY, text);
  } catch {
    clearDashboardCache();
  }
}
