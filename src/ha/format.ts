import type { HassEntityState } from '../types/ha';

const HUMAN_STATE_LABELS: Readonly<Record<string, string>> = {
  on: 'On',
  off: 'Off',
  open: 'Open',
  closed: 'Closed',
  opening: 'Opening',
  closing: 'Closing',
  locked: 'Locked',
  unlocked: 'Unlocked',
  locking: 'Locking',
  unlocking: 'Unlocking',
  playing: 'Playing',
  paused: 'Paused',
  idle: 'Idle',
  standby: 'Standby',
  buffering: 'Buffering',
  heat: 'Heat',
  cool: 'Cool',
  heat_cool: 'Heat/Cool',
  auto: 'Auto',
  dry: 'Dry',
  fan_only: 'Fan',
  home: 'Home',
  not_home: 'Away',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
};

function attachUnit(value: string, unit: string): string {
  if (!unit) {
    return value;
  }
  if (unit === '%' || unit.startsWith('°')) {
    return `${value}${unit}`;
  }
  return `${value} ${unit}`;
}

export function formatRelativeTime(isoTimestamp: string | undefined, nowMs = Date.now()): string {
  if (!isoTimestamp) {
    return '';
  }
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) {
    return '';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) {
    return 'just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function formatAttributeValue(entity: HassEntityState, attribute: string): string {
  const rawVal = entity.attributes[attribute];
  if (rawVal === undefined || rawVal === null) {
    return '';
  }
  if (attribute === 'brightness' && typeof rawVal === 'number') {
    return `${Math.round((rawVal / 255) * 100)}%`;
  }
  if (attribute === 'volume_level' && typeof rawVal === 'number') {
    return `${Math.round(rawVal * 100)}%`;
  }
  if (
    (attribute === 'current_position' ||
      attribute === 'percentage' ||
      attribute === 'humidity' ||
      attribute === 'current_humidity') &&
    typeof rawVal === 'number'
  ) {
    return `${Math.round(rawVal)}%`;
  }
  if (
    (attribute === 'temperature' || attribute === 'current_temperature') &&
    typeof rawVal === 'number'
  ) {
    const unit =
      typeof entity.attributes.temperature_unit === 'string'
        ? entity.attributes.temperature_unit
        : '°C';
    return `${rawVal}${unit}`;
  }
  if (typeof rawVal === 'number' || typeof rawVal === 'boolean') {
    return String(rawVal);
  }
  if (typeof rawVal === 'string') {
    return rawVal;
  }
  if (Array.isArray(rawVal)) {
    return rawVal.map((item) => String(item)).join(', ');
  }
  return '';
}

export interface FormatEntityStateOptions {
  attribute?: string;
}

export function formatEntityState(
  entity: HassEntityState | undefined,
  options?: FormatEntityStateOptions,
): string {
  if (!entity) {
    return '—';
  }

  if (options?.attribute) {
    return formatAttributeValue(entity, options.attribute);
  }

  const rawState = entity.state;
  const lowered = rawState.toLowerCase();
  const mapped = HUMAN_STATE_LABELS[lowered];
  if (mapped) {
    return mapped;
  }

  const rawUnit = entity.attributes.unit_of_measurement;
  const unit = typeof rawUnit === 'string' ? rawUnit.trim() : '';
  if (unit) {
    return attachUnit(rawState, unit);
  }

  return rawState;
}

export function formatStateContent(
  entity: HassEntityState | undefined,
  stateContent?: string[],
  showState = false,
  showAttribute = false,
  attribute?: string,
  nowMs?: number,
): string {
  if (!entity) {
    return '';
  }

  if (stateContent && stateContent.length > 0) {
    const parts: string[] = [];
    for (const token of stateContent) {
      const normalized = token.trim();
      if (!normalized) {
        continue;
      }
      if (normalized === 'state') {
        const formatted = formatEntityState(entity);
        if (formatted) parts.push(formatted);
      } else if (normalized === 'last-changed' || normalized === 'last_changed') {
        const rel = formatRelativeTime(entity.last_changed, nowMs);
        if (rel) parts.push(rel);
      } else if (normalized === 'last-updated' || normalized === 'last_updated') {
        const rel = formatRelativeTime(entity.last_updated, nowMs);
        if (rel) parts.push(rel);
      } else {
        const attrVal = formatAttributeValue(entity, normalized);
        if (attrVal) parts.push(attrVal);
      }
    }
    return parts.join(' · ');
  }

  const parts: string[] = [];
  if (showState) {
    const formatted = formatEntityState(entity);
    if (formatted) parts.push(formatted);
  }
  if (showAttribute && attribute) {
    const attrVal = formatAttributeValue(entity, attribute);
    if (attrVal) parts.push(attrVal);
  }
  return parts.join(' · ');
}
