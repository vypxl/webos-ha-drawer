import type {
  BubbleSubButtonConfig,
  BubbleSubButtonField,
  HassEntityState,
  HorizontalButtonStackItem,
  LovelaceActionConfig,
  NormalizedCard,
  NormalizedPopup,
  NormalizedSubButton,
  NormalizedView,
  ParsedDashboard,
  RawLovelaceCardConfig,
  RawLovelaceConfig,
} from '../types/ha';

interface ParseContext {
  nextId: (prefix: string) => string;
  popups: Record<string, NormalizedPopup>;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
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

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function normalizePopupHash(hash: string): string {
  const trimmed = hash.trim();
  if (!trimmed) {
    return '';
  }
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

function normalizeStateContent(raw: unknown): string[] | undefined {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? [trimmed] : undefined;
  }
  if (Array.isArray(raw)) {
    const items = raw
      .map((item) => asNonEmptyString(item))
      .filter((item): item is string => item !== undefined);
    return items.length > 0 ? items : undefined;
  }
  return undefined;
}

function normalizeSubButtonItem(
  raw: BubbleSubButtonConfig,
  group: 'main' | 'bottom',
  ctx: ParseContext,
): NormalizedSubButton {
  const entity = asNonEmptyString(raw.entity);
  const name = asNonEmptyString(raw.name);
  const icon = asNonEmptyString(raw.icon);
  const showState = asBoolean(raw.show_state) ?? false;
  const showAttribute = asBoolean(raw.show_attribute) ?? false;
  const attribute = asNonEmptyString(raw.attribute);

  return {
    id: ctx.nextId('sub'),
    group,
    entity,
    name,
    icon,
    showName:
      asBoolean(raw.show_name) ??
      (!icon && !entity && !showState && !showAttribute && Boolean(name)),
    showIcon: asBoolean(raw.show_icon) ?? true,
    showState,
    showAttribute,
    attribute,
    showBackground: asBoolean(raw.show_background) ?? true,
    stateBackground: asBoolean(raw.state_background) ?? true,
    tapAction: raw.tap_action,
    holdAction: raw.hold_action,
  };
}

function normalizeSubButtons(
  field: BubbleSubButtonField | undefined,
  ctx: ParseContext,
): NormalizedSubButton[] {
  if (!field) {
    return [];
  }
  if (Array.isArray(field)) {
    return field
      .filter((item): item is BubbleSubButtonConfig => Boolean(item && typeof item === 'object'))
      .map((item) => normalizeSubButtonItem(item, 'main', ctx));
  }
  const result: NormalizedSubButton[] = [];
  if (Array.isArray(field.main)) {
    for (const item of field.main) {
      if (item && typeof item === 'object') {
        result.push(normalizeSubButtonItem(item, 'main', ctx));
      }
    }
  }
  if (Array.isArray(field.bottom)) {
    for (const item of field.bottom) {
      if (item && typeof item === 'object') {
        result.push(normalizeSubButtonItem(item, 'bottom', ctx));
      }
    }
  }
  return result;
}

function resolveCardTapAction(raw: RawLovelaceCardConfig): LovelaceActionConfig | undefined {
  return raw.tap_action ?? raw.button_action?.tap_action;
}

function resolveCardHoldAction(raw: RawLovelaceCardConfig): LovelaceActionConfig | undefined {
  return raw.hold_action ?? raw.button_action?.hold_action;
}

function isBubblePopupHeader(card: RawLovelaceCardConfig | undefined): boolean {
  return Boolean(
    card &&
    card.type === 'custom:bubble-card' &&
    card.card_type === 'pop-up' &&
    asNonEmptyString(card.hash),
  );
}

function parseHorizontalButtonsStack(
  raw: RawLovelaceCardConfig,
  ctx: ParseContext,
): NormalizedCard | null {
  const byIndex = new Map<
    number,
    { link?: string; name?: string; icon?: string; entity?: string }
  >();

  for (const [key, value] of Object.entries(raw)) {
    const match = /^(\d+)_(link|name|icon|entity)$/.exec(key);
    if (!match) {
      continue;
    }
    const indexStr = match[1];
    const field = match[2];
    if (!indexStr || !field) {
      continue;
    }
    const strVal = asNonEmptyString(value);
    if (!strVal) {
      continue;
    }
    const index = Number(indexStr);
    const entry = byIndex.get(index) ?? {};
    if (field === 'link') entry.link = strVal;
    else if (field === 'name') entry.name = strVal;
    else if (field === 'icon') entry.icon = strVal;
    else if (field === 'entity') entry.entity = strVal;
    byIndex.set(index, entry);
  }

  // oxlint-disable-next-line unicorn/no-array-sort -- chrome79/ES2022 target lacks Array#toSorted
  const sortedIndices = Array.from(byIndex.keys()).sort((a, b) => a - b);
  const items: HorizontalButtonStackItem[] = [];
  for (const idx of sortedIndices) {
    const entry = byIndex.get(idx);
    if (!entry) {
      continue;
    }
    items.push({
      id: ctx.nextId('hstack-item'),
      link: entry.link,
      name: entry.name,
      icon: entry.icon,
      entity: entry.entity,
    });
  }

  if (items.length === 0) {
    return null;
  }

  return {
    kind: 'bubble-horizontal-buttons-stack',
    id: ctx.nextId('card'),
    items,
  };
}

function parseBubbleCard(raw: RawLovelaceCardConfig, ctx: ParseContext): NormalizedCard | null {
  const cardType = asNonEmptyString(raw.card_type) ?? 'button';
  const name = asNonEmptyString(raw.name) ?? asNonEmptyString(raw.title);
  const icon = asNonEmptyString(raw.icon);
  const entity = asNonEmptyString(raw.entity);
  const subButtons = normalizeSubButtons(raw.sub_button, ctx);
  const tapAction = resolveCardTapAction(raw);
  const holdAction = resolveCardHoldAction(raw);

  if (cardType === 'pop-up') {
    const rawHash = asNonEmptyString(raw.hash);
    if (rawHash) {
      const hash = normalizePopupHash(rawHash);
      const nestedCards = Array.isArray(raw.cards) ? parseCardList(raw.cards, ctx) : [];
      ctx.popups[hash] = {
        hash,
        name,
        icon,
        entity,
        cards: nestedCards,
        subButtons,
      };
    }
    return null;
  }

  if (cardType === 'button') {
    const rawButtonType = asNonEmptyString(raw.button_type);
    const buttonType: 'switch' | 'slider' | 'state' | 'name' =
      rawButtonType === 'slider' ||
      rawButtonType === 'state' ||
      rawButtonType === 'name' ||
      rawButtonType === 'switch'
        ? rawButtonType
        : 'switch';

    const stateContent = normalizeStateContent(raw.state_content);
    return {
      kind: 'bubble-button',
      id: ctx.nextId('card'),
      buttonType,
      entity,
      name,
      icon,
      showName: asBoolean(raw.show_name) ?? true,
      showIcon: asBoolean(raw.show_icon) ?? true,
      useAccentColor: asBoolean(raw.use_accent_color) ?? false,
      stateContent,
      showState: asBoolean(raw.show_state) ?? buttonType === 'state',
      showAttribute: asBoolean(raw.show_attribute) ?? false,
      attribute: asNonEmptyString(raw.attribute),
      minValue: asFiniteNumber(raw.min_value),
      maxValue: asFiniteNumber(raw.max_value),
      step: asFiniteNumber(raw.step),
      tapAction,
      holdAction,
      subButtons,
    };
  }

  if (cardType === 'separator') {
    return {
      kind: 'bubble-separator',
      id: ctx.nextId('card'),
      name,
      icon,
      subButtons,
    };
  }

  if (cardType === 'climate') {
    if (!entity) {
      return null;
    }
    return {
      kind: 'bubble-climate',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showName: asBoolean(raw.show_name) ?? true,
      showIcon: asBoolean(raw.show_icon) ?? true,
      step: asFiniteNumber(raw.step),
      subButtons,
      tapAction,
      holdAction,
    };
  }

  if (cardType === 'cover') {
    if (!entity) {
      return null;
    }
    return {
      kind: 'bubble-cover',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showName: asBoolean(raw.show_name) ?? true,
      showIcon: asBoolean(raw.show_icon) ?? true,
      subButtons,
      tapAction,
      holdAction,
    };
  }

  if (cardType === 'select') {
    if (!entity) {
      return null;
    }
    return {
      kind: 'bubble-select',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showName: asBoolean(raw.show_name) ?? true,
      showIcon: asBoolean(raw.show_icon) ?? true,
      subButtons,
      tapAction,
      holdAction,
    };
  }

  if (cardType === 'horizontal-buttons-stack') {
    return parseHorizontalButtonsStack(raw, ctx);
  }

  // Degrade other Bubble card types (e.g. media-player) to a basic tile if an entity is present
  if (entity) {
    return {
      kind: 'ha-tile',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showState: asBoolean(raw.show_state) ?? true,
      tapAction,
      holdAction,
    };
  }

  return null;
}

function parseEntityList(
  rawEntities: RawLovelaceCardConfig['entities'],
  ctx: ParseContext,
): Array<{
  id: string;
  entity: string;
  name?: string;
  icon?: string;
  tapAction?: LovelaceActionConfig;
}> {
  if (!Array.isArray(rawEntities)) {
    return [];
  }
  const items: Array<{
    id: string;
    entity: string;
    name?: string;
    icon?: string;
    tapAction?: LovelaceActionConfig;
  }> = [];

  for (const entry of rawEntities) {
    if (typeof entry === 'string') {
      const entity = asNonEmptyString(entry);
      if (entity) {
        items.push({ id: ctx.nextId('ent'), entity });
      }
      continue;
    }
    if (entry && typeof entry === 'object') {
      const entity = asNonEmptyString(entry.entity);
      if (!entity) {
        continue;
      }
      items.push({
        id: ctx.nextId('ent'),
        entity,
        name: asNonEmptyString(entry.name),
        icon: asNonEmptyString(entry.icon),
        tapAction: entry.tap_action,
      });
    }
  }

  return items;
}

function parseCard(raw: RawLovelaceCardConfig, ctx: ParseContext): NormalizedCard | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const cardType = asNonEmptyString(raw.type);
  if (!cardType) {
    return null;
  }

  // First-class Bubble Card
  if (cardType === 'custom:bubble-card') {
    return parseBubbleCard(raw, ctx);
  }

  // Containers
  if (cardType === 'vertical-stack') {
    const rawCards = Array.isArray(raw.cards) ? raw.cards : [];
    const first = rawCards[0];
    if (isBubblePopupHeader(first) && first) {
      const hash = normalizePopupHash(first.hash as string);
      const bodyCards = parseCardList(rawCards.slice(1), ctx);
      ctx.popups[hash] = {
        hash,
        name: asNonEmptyString(first.name) ?? asNonEmptyString(first.title),
        icon: asNonEmptyString(first.icon),
        entity: asNonEmptyString(first.entity),
        cards: bodyCards,
        subButtons: normalizeSubButtons(first.sub_button, ctx),
      };
      return null;
    }

    const cards = parseCardList(rawCards, ctx);
    if (cards.length === 0) {
      return null;
    }
    return {
      kind: 'container',
      containerType: 'vertical-stack',
      id: ctx.nextId('stack'),
      title: asNonEmptyString(raw.title),
      cards,
    };
  }

  if (cardType === 'horizontal-stack') {
    const cards = parseCardList(Array.isArray(raw.cards) ? raw.cards : [], ctx);
    if (cards.length === 0) {
      return null;
    }
    return {
      kind: 'container',
      containerType: 'horizontal-stack',
      id: ctx.nextId('stack'),
      title: asNonEmptyString(raw.title),
      cards,
    };
  }

  if (cardType === 'grid') {
    const cards = parseCardList(Array.isArray(raw.cards) ? raw.cards : [], ctx);
    if (cards.length === 0) {
      return null;
    }
    return {
      kind: 'container',
      containerType: 'grid',
      id: ctx.nextId('grid'),
      title: asNonEmptyString(raw.title),
      columns: asFiniteNumber(raw.columns),
      cards,
    };
  }

  // Standard HA cards
  const entity = asNonEmptyString(raw.entity);
  const name = asNonEmptyString(raw.name) ?? asNonEmptyString(raw.title);
  const icon = asNonEmptyString(raw.icon);

  if (cardType === 'tile') {
    if (!entity) return null;
    return {
      kind: 'ha-tile',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showState: asBoolean(raw.show_state) ?? true,
      tapAction: raw.tap_action,
      holdAction: raw.hold_action,
    };
  }

  if (cardType === 'light') {
    if (!entity) return null;
    return {
      kind: 'ha-light',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      tapAction: raw.tap_action,
      holdAction: raw.hold_action,
    };
  }

  if (cardType === 'button') {
    return {
      kind: 'ha-button',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showName: asBoolean(raw.show_name) ?? true,
      showIcon: asBoolean(raw.show_icon) ?? true,
      tapAction: raw.tap_action,
      holdAction: raw.hold_action,
    };
  }

  if (cardType === 'entities') {
    const entities = parseEntityList(raw.entities, ctx);
    if (entities.length === 0) return null;
    return {
      kind: 'ha-entities',
      id: ctx.nextId('card'),
      title: asNonEmptyString(raw.title),
      entities,
    };
  }

  if (cardType === 'glance') {
    const entities = parseEntityList(raw.entities, ctx);
    if (entities.length === 0) return null;
    return {
      kind: 'ha-glance',
      id: ctx.nextId('card'),
      title: asNonEmptyString(raw.title),
      columns: asFiniteNumber(raw.columns),
      entities,
    };
  }

  if (cardType === 'thermostat') {
    if (!entity) return null;
    return {
      kind: 'ha-thermostat',
      id: ctx.nextId('card'),
      entity,
      name,
    };
  }

  // Graceful degradation for unknown standard or custom cards with an entity
  if (entity) {
    return {
      kind: 'ha-tile',
      id: ctx.nextId('card'),
      entity,
      name,
      icon,
      showState: asBoolean(raw.show_state) ?? true,
      tapAction: raw.tap_action,
      holdAction: raw.hold_action,
    };
  }

  return null;
}

function parseCardList(rawCards: RawLovelaceCardConfig[], ctx: ParseContext): NormalizedCard[] {
  const result: NormalizedCard[] = [];
  for (const rawCard of rawCards) {
    const parsed = parseCard(rawCard, ctx);
    if (parsed) {
      result.push(parsed);
    }
  }
  return result;
}

function collectEntityId(value: unknown, target: Set<string>): void {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0 && trimmed !== 'all' && trimmed !== 'none') {
      target.add(trimmed);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectEntityId(item, target);
    }
  }
}

function collectActionEntities(
  action: LovelaceActionConfig | undefined,
  target: Set<string>,
): void {
  if (!action) {
    return;
  }
  collectEntityId(action.target?.entity_id, target);
  collectEntityId(action.service_data?.entity_id, target);
  collectEntityId(action.data?.entity_id, target);
}

function collectSubButtonEntities(subButtons: NormalizedSubButton[], target: Set<string>): void {
  for (const sub of subButtons) {
    collectEntityId(sub.entity, target);
    collectActionEntities(sub.tapAction, target);
    collectActionEntities(sub.holdAction, target);
  }
}

function collectCardEntities(cards: NormalizedCard[], target: Set<string>): void {
  for (const card of cards) {
    switch (card.kind) {
      case 'container':
        collectCardEntities(card.cards, target);
        break;
      case 'bubble-button':
        collectEntityId(card.entity, target);
        collectActionEntities(card.tapAction, target);
        collectActionEntities(card.holdAction, target);
        collectSubButtonEntities(card.subButtons, target);
        break;
      case 'bubble-separator':
        collectSubButtonEntities(card.subButtons, target);
        break;
      case 'bubble-climate':
      case 'bubble-cover':
      case 'bubble-select':
        collectEntityId(card.entity, target);
        collectActionEntities(card.tapAction, target);
        collectActionEntities(card.holdAction, target);
        collectSubButtonEntities(card.subButtons, target);
        break;
      case 'bubble-horizontal-buttons-stack':
        for (const item of card.items) {
          collectEntityId(item.entity, target);
        }
        break;
      case 'ha-tile':
      case 'ha-light':
      case 'ha-button':
        collectEntityId(card.entity, target);
        collectActionEntities(card.tapAction, target);
        collectActionEntities(card.holdAction, target);
        break;
      case 'ha-entities':
      case 'ha-glance':
        for (const item of card.entities) {
          collectEntityId(item.entity, target);
          collectActionEntities(item.tapAction, target);
        }
        break;
      case 'ha-thermostat':
        collectEntityId(card.entity, target);
        break;
    }
  }
}

/**
 * Extracts a deduplicated, sorted list of all referenced entity_ids across
 * views, containers, cards, sub-buttons, horizontal stacks, actions, and pop-ups.
 */
export function extractEntityIds(parsed: Pick<ParsedDashboard, 'views' | 'popups'>): string[] {
  const entities = new Set<string>();

  for (const view of parsed.views) {
    collectCardEntities(view.cards, entities);
  }

  for (const popup of Object.values(parsed.popups)) {
    collectEntityId(popup.entity, entities);
    collectSubButtonEntities(popup.subButtons, entities);
    collectCardEntities(popup.cards, entities);
  }

  // oxlint-disable-next-line unicorn/no-array-sort -- chrome79/ES2022 target lacks Array#toSorted
  return Array.from(entities).sort();
}

/**
 * Parses a raw Home Assistant Lovelace configuration into a normalized dashboard AST,
 * extracting Bubble Card pop-ups and all referenced entity IDs.
 */
export function parseLovelaceConfig(raw: RawLovelaceConfig): ParsedDashboard {
  let idCounter = 0;
  const ctx: ParseContext = {
    nextId: (prefix) => `${prefix}-${idCounter++}`,
    popups: {},
  };

  const rawViews = Array.isArray(raw.views) ? raw.views : [];
  const views: NormalizedView[] = rawViews.map((rawView, index) => {
    const viewCards: NormalizedCard[] = [];

    if (Array.isArray(rawView.sections)) {
      for (const section of rawView.sections) {
        if (!section || typeof section !== 'object') {
          continue;
        }
        const sectionCards = parseCardList(Array.isArray(section.cards) ? section.cards : [], ctx);
        if (sectionCards.length === 0) {
          continue;
        }
        viewCards.push({
          kind: 'container',
          containerType: 'section',
          id: ctx.nextId('section'),
          title: asNonEmptyString(section.title),
          cards: sectionCards,
        });
      }
    }

    if (Array.isArray(rawView.cards)) {
      viewCards.push(...parseCardList(rawView.cards, ctx));
    }

    const path = asNonEmptyString(rawView.path);
    const title = asNonEmptyString(rawView.title) ?? path ?? `View ${index + 1}`;

    return {
      id: ctx.nextId('view'),
      title,
      path,
      icon: asNonEmptyString(rawView.icon),
      cards: viewCards,
    };
  });

  const entityIds = extractEntityIds({ views, popups: ctx.popups });

  return {
    title: asNonEmptyString(raw.title) ?? 'Home',
    views,
    popups: ctx.popups,
    entityIds,
  };
}

// --- Display formatting helpers ---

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

/**
 * Formats an entity's state (or a specific attribute) into a concise human-readable string.
 */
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

  const unit = asNonEmptyString(entity.attributes.unit_of_measurement);
  if (unit) {
    return attachUnit(rawState, unit);
  }

  return rawState;
}

/**
 * Formats Bubble Card `state_content` tokens (or legacy `show_state`/`show_attribute`/`attribute`)
 * into a single display subtitle string.
 */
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
