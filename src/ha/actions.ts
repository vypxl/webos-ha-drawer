import type { HassEntityState, LovelaceActionConfig } from '../types/ha';

export interface ServiceCallPayload {
  domain: string;
  service: string;
  serviceData?: Record<string, unknown>;
  target?: {
    entity_id?: string | string[];
    area_id?: string | string[];
    device_id?: string | string[];
  };
}

export type ResolvedAction =
  | { type: 'service'; payload: ServiceCallPayload }
  | { type: 'navigate'; path: string }
  | { type: 'none' }
  | {
      type: 'confirm';
      title: string;
      text: string;
      accept: string;
      cancel: string;
      action: LovelaceActionConfig;
    };

export interface SliderOverrides {
  min?: number;
  max?: number;
  step?: number;
}

export interface SliderInfo {
  value: number;
  min: number;
  max: number;
  step: number;
  percent: number;
  unit: string;
  displayValue: string;
  supported: boolean;
}

function getDomain(entityId: string): string {
  const dot = entityId.indexOf('.');
  return dot === -1 ? entityId : entityId.slice(0, dot);
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function roundDecimal(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function formatNumber(value: number): string {
  return String(roundDecimal(value, 2));
}

function buildTogglePayload(entityId: string, currentState?: string): ServiceCallPayload {
  const domain = getDomain(entityId);
  if (domain === 'scene' || domain === 'script') {
    return {
      domain,
      service: 'turn_on',
      target: { entity_id: entityId },
    };
  }
  if (domain === 'button' || domain === 'input_button') {
    return {
      domain,
      service: 'press',
      target: { entity_id: entityId },
    };
  }
  if (domain === 'lock') {
    const service = currentState?.toLowerCase() === 'locked' ? 'unlock' : 'lock';
    return {
      domain: 'lock',
      service,
      target: { entity_id: entityId },
    };
  }
  return {
    domain: 'homeassistant',
    service: 'toggle',
    target: { entity_id: entityId },
  };
}

/**
 * Resolves a Lovelace / Bubble Card action configuration into a concrete WebSocket service call,
 * navigation target (for Bubble `#hash` pop-ups), or no-op.
 */
export function resolveAction(
  action: LovelaceActionConfig | undefined,
  defaultEntityId?: string,
  currentState?: string,
): ResolvedAction {
  if (!action) {
    if (defaultEntityId) {
      return {
        type: 'service',
        payload: buildTogglePayload(defaultEntityId, currentState),
      };
    }
    return { type: 'none' };
  }

  if (
    action.confirmation &&
    action.action !== 'more-info' &&
    action.action !== 'none' &&
    action.action !== 'url'
  ) {
    const options = typeof action.confirmation === 'object' ? action.confirmation : {};
    const target = action.target?.entity_id ?? defaultEntityId;
    const operation = action.perform_action ?? action.service ?? action.action;
    return {
      type: 'confirm',
      title: options.title || 'Confirm action',
      text:
        options.text || (target ? `Run ${operation} on ${String(target)}?` : `Run ${operation}?`),
      accept: options.confirm_text || 'Confirm',
      cancel: options.dismiss_text || 'Cancel',
      action: { ...action, confirmation: false },
    };
  }

  switch (action.action) {
    case 'none':
    case 'more-info':
    case 'url':
      return { type: 'none' };

    case 'navigate': {
      const path = (action.navigation_path ?? action.url_path ?? '').trim();
      return path.length > 0 ? { type: 'navigate', path } : { type: 'none' };
    }

    case 'call-service':
    case 'perform-action': {
      const rawService = (action.perform_action ?? action.service ?? '').trim();
      const dot = rawService.indexOf('.');
      if (dot <= 0 || dot === rawService.length - 1) {
        return { type: 'none' };
      }
      const domain = rawService.slice(0, dot);
      const service = rawService.slice(dot + 1);
      const mergedData: Record<string, unknown> = {
        ...action.service_data,
        ...action.data,
      };
      const hasData = Object.keys(mergedData).length > 0;

      const payload: ServiceCallPayload = {
        domain,
        service,
        ...(hasData ? { serviceData: mergedData } : {}),
        ...(action.target ? { target: action.target } : {}),
      };
      return { type: 'service', payload };
    }

    case 'toggle': {
      const targetEntity =
        typeof action.target?.entity_id === 'string' ? action.target.entity_id : defaultEntityId;
      if (!targetEntity) {
        return { type: 'none' };
      }
      return {
        type: 'service',
        payload: buildTogglePayload(targetEntity, currentState),
      };
    }

    default:
      return { type: 'none' };
  }
}

/**
 * Computes normalized slider range, value, percentage, and formatted display text for
 * supported Home Assistant domains.
 */
export function getSliderInfo(
  entity: HassEntityState | undefined,
  overrides?: SliderOverrides,
): SliderInfo {
  if (!entity) {
    return {
      value: 0,
      min: 0,
      max: 100,
      step: 1,
      percent: 0,
      unit: '',
      displayValue: '',
      supported: false,
    };
  }

  const domain = getDomain(entity.entity_id);
  const stateLower = entity.state.toLowerCase();

  if (domain === 'light') {
    const min = overrides?.min ?? 0;
    const max = overrides?.max ?? 100;
    const step = overrides?.step ?? 5;
    const rawBrightness = asFiniteNumber(entity.attributes.brightness);
    const rawValue =
      stateLower === 'off'
        ? 0
        : rawBrightness !== undefined
          ? Math.round((rawBrightness / 255) * 100)
          : 100;
    const value = clamp(rawValue, min, max);
    const percent = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
    return {
      value,
      min,
      max,
      step,
      percent,
      unit: '%',
      displayValue: `${Math.round(value)}%`,
      supported: true,
    };
  }

  if (domain === 'media_player') {
    const min = overrides?.min ?? 0;
    const max = overrides?.max ?? 100;
    const step = overrides?.step ?? 5;
    const rawVol = asFiniteNumber(entity.attributes.volume_level);
    const rawValue = rawVol !== undefined ? Math.round(rawVol * 100) : 0;
    const value = clamp(rawValue, min, max);
    const percent = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
    return {
      value,
      min,
      max,
      step,
      percent,
      unit: '%',
      displayValue: `${Math.round(value)}%`,
      supported: true,
    };
  }

  if (domain === 'cover') {
    const min = overrides?.min ?? 0;
    const max = overrides?.max ?? 100;
    const step = overrides?.step ?? 10;
    const rawPos = asFiniteNumber(entity.attributes.current_position);
    const rawValue = rawPos !== undefined ? Math.round(rawPos) : stateLower === 'open' ? 100 : 0;
    const value = clamp(rawValue, min, max);
    const percent = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
    return {
      value,
      min,
      max,
      step,
      percent,
      unit: '%',
      displayValue: `${Math.round(value)}%`,
      supported: true,
    };
  }

  if (domain === 'fan') {
    const min = overrides?.min ?? 0;
    const max = overrides?.max ?? 100;
    const step = overrides?.step ?? 10;
    const rawPct = asFiniteNumber(entity.attributes.percentage);
    const rawValue = stateLower === 'off' ? 0 : rawPct !== undefined ? Math.round(rawPct) : 100;
    const value = clamp(rawValue, min, max);
    const percent = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
    return {
      value,
      min,
      max,
      step,
      percent,
      unit: '%',
      displayValue: `${Math.round(value)}%`,
      supported: true,
    };
  }

  if (domain === 'climate') {
    const min = overrides?.min ?? asFiniteNumber(entity.attributes.min_temp) ?? 16;
    const max = overrides?.max ?? asFiniteNumber(entity.attributes.max_temp) ?? 30;
    const step = overrides?.step ?? asFiniteNumber(entity.attributes.target_temp_step) ?? 0.5;
    const rawTemp =
      asFiniteNumber(entity.attributes.temperature) ??
      asFiniteNumber(entity.attributes.current_temperature) ??
      min;
    const value = clamp(rawTemp, min, max);
    const percent = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
    const unit =
      typeof entity.attributes.temperature_unit === 'string'
        ? entity.attributes.temperature_unit
        : '°C';
    return {
      value,
      min,
      max,
      step,
      percent,
      unit,
      displayValue: `${formatNumber(value)}${unit}`,
      supported: true,
    };
  }

  if (domain === 'number' || domain === 'input_number') {
    const min = overrides?.min ?? asFiniteNumber(entity.attributes.min) ?? 0;
    const max = overrides?.max ?? asFiniteNumber(entity.attributes.max) ?? 100;
    const step = overrides?.step ?? asFiniteNumber(entity.attributes.step) ?? 1;
    const parsedState = asFiniteNumber(entity.state) ?? min;
    const value = clamp(parsedState, min, max);
    const percent = max > min ? clamp(((value - min) / (max - min)) * 100, 0, 100) : 0;
    const unit =
      typeof entity.attributes.unit_of_measurement === 'string'
        ? entity.attributes.unit_of_measurement
        : '';
    const displayValue = unit
      ? unit === '%' || unit.startsWith('°')
        ? `${formatNumber(value)}${unit}`
        : `${formatNumber(value)} ${unit}`
      : formatNumber(value);
    return {
      value,
      min,
      max,
      step,
      percent,
      unit,
      displayValue,
      supported: true,
    };
  }

  return {
    value: 0,
    min: 0,
    max: 100,
    step: 1,
    percent: 0,
    unit: '',
    displayValue: '',
    supported: false,
  };
}

/**
 * Builds the exact Home Assistant WebSocket service call payload for setting a slider value.
 */
export function buildSliderServiceCall(
  entity: HassEntityState,
  nextValue: number,
): ServiceCallPayload {
  const domain = getDomain(entity.entity_id);
  const target = { entity_id: entity.entity_id };

  if (domain === 'light') {
    const pct = Math.round(clamp(nextValue, 0, 100));
    if (pct <= 0) {
      return { domain: 'light', service: 'turn_off', target };
    }
    return {
      domain: 'light',
      service: 'turn_on',
      serviceData: { brightness_pct: pct },
      target,
    };
  }

  if (domain === 'media_player') {
    const volumeLevel = roundDecimal(clamp(nextValue, 0, 100) / 100, 2);
    return {
      domain: 'media_player',
      service: 'volume_set',
      serviceData: { volume_level: volumeLevel },
      target,
    };
  }

  if (domain === 'cover') {
    const position = Math.round(clamp(nextValue, 0, 100));
    return {
      domain: 'cover',
      service: 'set_cover_position',
      serviceData: { position },
      target,
    };
  }

  if (domain === 'fan') {
    const percentage = Math.round(clamp(nextValue, 0, 100));
    return {
      domain: 'fan',
      service: 'set_percentage',
      serviceData: { percentage },
      target,
    };
  }

  if (domain === 'climate') {
    const min = asFiniteNumber(entity.attributes.min_temp) ?? 16;
    const max = asFiniteNumber(entity.attributes.max_temp) ?? 30;
    const temperature = roundDecimal(clamp(nextValue, min, max), 2);
    return {
      domain: 'climate',
      service: 'set_temperature',
      serviceData: { temperature },
      target,
    };
  }

  if (domain === 'number' || domain === 'input_number') {
    const min = asFiniteNumber(entity.attributes.min) ?? -Infinity;
    const max = asFiniteNumber(entity.attributes.max) ?? Infinity;
    const value = roundDecimal(clamp(nextValue, min, max), 4);
    return {
      domain,
      service: 'set_value',
      serviceData: { value },
      target,
    };
  }

  return {
    domain: 'homeassistant',
    service: 'toggle',
    target,
  };
}

export function buildCoverAction(
  entityId: string,
  action: 'open' | 'stop' | 'close',
): ServiceCallPayload {
  const serviceMap = {
    open: 'open_cover',
    stop: 'stop_cover',
    close: 'close_cover',
  } as const;
  return {
    domain: 'cover',
    service: serviceMap[action],
    target: { entity_id: entityId },
  };
}

export function buildClimateStepAction(entity: HassEntityState, delta: number): ServiceCallPayload {
  const info = getSliderInfo(entity);
  const nextTemp = roundDecimal(clamp(info.value + delta, info.min, info.max), 2);
  return {
    domain: 'climate',
    service: 'set_temperature',
    serviceData: { temperature: nextTemp },
    target: { entity_id: entity.entity_id },
  };
}

export function buildSelectCycleAction(
  entity: HassEntityState,
  direction: 1 | -1 = 1,
): ServiceCallPayload | null {
  const rawOptions = entity.attributes.options;
  if (!Array.isArray(rawOptions) || rawOptions.length === 0) {
    return null;
  }
  const options = rawOptions.filter((opt): opt is string => typeof opt === 'string');
  if (options.length === 0) {
    return null;
  }
  const currentIdx = options.indexOf(entity.state);
  const nextIdx =
    currentIdx === -1
      ? direction > 0
        ? 0
        : options.length - 1
      : (currentIdx + direction + options.length) % options.length;
  const nextOption = options[nextIdx];
  if (nextOption === undefined) {
    return null;
  }
  const domain = getDomain(entity.entity_id) === 'input_select' ? 'input_select' : 'select';
  return {
    domain,
    service: 'select_option',
    serviceData: { option: nextOption },
    target: { entity_id: entity.entity_id },
  };
}

const INACTIVE_STATES = new Set([
  '',
  'off',
  'closed',
  'locked',
  'unavailable',
  'unknown',
  'idle',
  'standby',
  'paused',
  'disarmed',
  'not_home',
  'none',
]);

const ACTIVE_STATES = new Set([
  'on',
  'open',
  'opening',
  'unlocked',
  'unlocking',
  'playing',
  'buffering',
  'home',
  'armed_home',
  'armed_away',
  'armed_night',
  'armed_vacation',
  'cleaning',
  'returning',
  'heat',
  'cool',
  'heat_cool',
  'auto',
  'dry',
  'fan_only',
]);

export function isEntityActive(entity: HassEntityState | undefined): boolean {
  if (!entity) {
    return false;
  }
  const stateLower = entity.state.trim().toLowerCase();
  if (INACTIVE_STATES.has(stateLower)) {
    return false;
  }
  if (ACTIVE_STATES.has(stateLower)) {
    return true;
  }
  return getDomain(entity.entity_id) === 'climate';
}

function hsToRgb(hue: number, sat: number): [number, number, number] {
  const h = ((hue % 360) + 360) % 360;
  const s = clamp(sat, 0, 100) / 100;
  const c = s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = 1 - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function getEntityRgbColor(
  entity: HassEntityState | undefined,
): [number, number, number] | null {
  if (!entity || !isEntityActive(entity)) {
    return null;
  }

  const rgb = entity.attributes.rgb_color;
  if (Array.isArray(rgb) && rgb.length === 3) {
    const r = asFiniteNumber(rgb[0]);
    const g = asFiniteNumber(rgb[1]);
    const b = asFiniteNumber(rgb[2]);
    if (r !== undefined && g !== undefined && b !== undefined) {
      return [
        Math.round(clamp(r, 0, 255)),
        Math.round(clamp(g, 0, 255)),
        Math.round(clamp(b, 0, 255)),
      ];
    }
  }

  const hs = entity.attributes.hs_color;
  if (Array.isArray(hs) && hs.length === 2) {
    const h = asFiniteNumber(hs[0]);
    const s = asFiniteNumber(hs[1]);
    if (h !== undefined && s !== undefined && s > 0) {
      return hsToRgb(h, s);
    }
  }

  return null;
}

export function applyOptimisticSliderUpdate(
  entity: HassEntityState,
  nextValue: number,
): HassEntityState {
  const domain = getDomain(entity.entity_id);
  const attrs = { ...entity.attributes };
  switch (domain) {
    case 'light': {
      const pct = clamp(nextValue, 0, 100);
      return {
        ...entity,
        state: pct <= 0 ? 'off' : 'on',
        attributes: { ...attrs, brightness: Math.round((pct / 100) * 255) },
      };
    }
    case 'media_player':
      return {
        ...entity,
        attributes: { ...attrs, volume_level: roundDecimal(clamp(nextValue, 0, 100) / 100, 3) },
      };
    case 'cover': {
      const pos = Math.round(clamp(nextValue, 0, 100));
      return {
        ...entity,
        state: pos <= 0 ? 'closed' : 'open',
        attributes: { ...attrs, current_position: pos },
      };
    }
    case 'fan': {
      const pct = Math.round(clamp(nextValue, 0, 100));
      return {
        ...entity,
        state: pct <= 0 ? 'off' : 'on',
        attributes: { ...attrs, percentage: pct },
      };
    }
    case 'climate':
      return {
        ...entity,
        attributes: { ...attrs, temperature: roundDecimal(nextValue, 1) },
      };
    case 'number':
    case 'input_number':
      return {
        ...entity,
        state: String(roundDecimal(nextValue, 2)),
      };
    default:
      return entity;
  }
}
