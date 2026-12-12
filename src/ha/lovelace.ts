import type {
  BubbleSubButtonConfig,
  BubbleSubButtonField,
  EntityRow,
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
  const groups = Array.isArray(field) ? { main: field } : field;
  const result: NormalizedSubButton[] = [];
  for (const group of ['main', 'bottom'] as const) {
    const items = groups?.[group];
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (item && typeof item === 'object') result.push(normalizeSubButtonItem(item, group, ctx));
    }
  }
  return result;
}

function parseHorizontalButtonsStack(
  raw: RawLovelaceCardConfig,
  ctx: ParseContext,
): NormalizedCard | null {
  const byIndex = new Map<number, Omit<HorizontalButtonStackItem, 'id'>>();
  for (const [key, value] of Object.entries(raw)) {
    const match = /^(\d+)_(link|name|icon|entity)$/.exec(key);
    if (!match) continue;
    const text = asNonEmptyString(value);
    if (!text) continue;
    const index = Number(match[1]);
    const field = match[2] as keyof Omit<HorizontalButtonStackItem, 'id'>;
    const entry = byIndex.get(index) ?? {};
    entry[field] = text;
    byIndex.set(index, entry);
  }
  if (!byIndex.size) return null;

  // oxlint-disable-next-line unicorn/no-array-sort -- Chromium 108 lacks Array#toSorted
  const sorted = Array.from(byIndex).sort(([a], [b]) => a - b);
  const items = sorted.map(([, entry]) => ({
    id: ctx.nextId('hstack-item'),
    link: entry.link,
    name: entry.name,
    icon: entry.icon,
    entity: entry.entity,
  }));

  return {
    kind: 'bubble-horizontal-buttons-stack',
    id: ctx.nextId('card'),
    items,
  };
}

function cardLabel(raw: RawLovelaceCardConfig) {
  return {
    name: asNonEmptyString(raw.name) ?? asNonEmptyString(raw.title),
    icon: asNonEmptyString(raw.icon),
  };
}

function cardBase(
  raw: RawLovelaceCardConfig,
  ctx: ParseContext,
  fallback?: RawLovelaceCardConfig['button_action'],
) {
  return {
    id: ctx.nextId('card'),
    ...cardLabel(raw),
    tapAction: raw.tap_action ?? fallback?.tap_action,
    holdAction: raw.hold_action ?? fallback?.hold_action,
  };
}

function buttonDisplay(raw: RawLovelaceCardConfig) {
  return {
    showName: asBoolean(raw.show_name) ?? true,
    showIcon: asBoolean(raw.show_icon) ?? true,
  };
}

function registerPopup(
  header: RawLovelaceCardConfig,
  cards: RawLovelaceCardConfig[],
  ctx: ParseContext,
) {
  const rawHash = asNonEmptyString(header.hash);
  if (!rawHash) return;
  const hash = normalizePopupHash(rawHash);
  ctx.popups[hash] = {
    hash,
    ...cardLabel(header),
    entity: asNonEmptyString(header.entity),
    cards: parseCardList(cards, ctx),
    subButtons: normalizeSubButtons(header.sub_button, ctx),
  };
}

function parseBubbleCard(raw: RawLovelaceCardConfig, ctx: ParseContext): NormalizedCard | null {
  const type = asNonEmptyString(raw.card_type) ?? 'button';
  if (type === 'pop-up') {
    registerPopup(raw, Array.isArray(raw.cards) ? raw.cards : [], ctx);
    return null;
  }
  if (type === 'horizontal-buttons-stack') return parseHorizontalButtonsStack(raw, ctx);

  const entity = asNonEmptyString(raw.entity);
  const subButtons = normalizeSubButtons(raw.sub_button, ctx);
  if (type === 'separator') {
    return { kind: 'bubble-separator', id: ctx.nextId('card'), ...cardLabel(raw), subButtons };
  }

  if (type === 'button') {
    const subtype = asNonEmptyString(raw.button_type);
    const buttonType =
      subtype === 'slider' || subtype === 'state' || subtype === 'name' ? subtype : 'switch';
    return {
      kind: 'bubble-button',
      ...cardBase(raw, ctx, raw.button_action),
      ...buttonDisplay(raw),
      entity,
      buttonType,
      useAccentColor: asBoolean(raw.use_accent_color) ?? false,
      stateContent: normalizeStateContent(raw.state_content),
      showState: asBoolean(raw.show_state) ?? buttonType === 'state',
      showAttribute: asBoolean(raw.show_attribute) ?? false,
      attribute: asNonEmptyString(raw.attribute),
      minValue: asFiniteNumber(raw.min_value),
      maxValue: asFiniteNumber(raw.max_value),
      step: asFiniteNumber(raw.step),
      subButtons,
    };
  }

  if (!entity) return null;
  const base = cardBase(raw, ctx, raw.button_action);
  const control = { ...base, ...buttonDisplay(raw), entity, subButtons };
  switch (type) {
    case 'climate':
      return { kind: 'bubble-climate', ...control, step: asFiniteNumber(raw.step) };
    case 'cover':
      return { kind: 'bubble-cover', ...control };
    case 'select':
      return { kind: 'bubble-select', ...control };
    default:
      return { kind: 'ha-tile', ...base, entity, showState: asBoolean(raw.show_state) ?? true };
  }
}

function parseEntityList(
  rawEntities: RawLovelaceCardConfig['entities'],
  ctx: ParseContext,
): EntityRow[] {
  if (!Array.isArray(rawEntities)) return [];
  const items: EntityRow[] = [];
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

  if (cardType === 'custom:bubble-card') return parseBubbleCard(raw, ctx);
  if (cardType === 'heading') {
    return {
      kind: 'bubble-separator',
      id: ctx.nextId('heading'),
      name: asNonEmptyString(raw.heading),
      icon: asNonEmptyString(raw.icon),
      subButtons: [],
    };
  }

  if (cardType === 'vertical-stack' || cardType === 'horizontal-stack' || cardType === 'grid') {
    const children = Array.isArray(raw.cards) ? raw.cards : [];
    const first = children[0];
    // Older Bubble pop-ups use the first card as a header for the entire stack.
    if (
      cardType === 'vertical-stack' &&
      first?.type === 'custom:bubble-card' &&
      first.card_type === 'pop-up' &&
      asNonEmptyString(first.hash)
    ) {
      registerPopup(first, children.slice(1), ctx);
      return null;
    }
    const cards = parseCardList(children, ctx);
    if (!cards.length) return null;
    const grid = cardType === 'grid';
    return {
      kind: 'container',
      containerType: cardType,
      id: ctx.nextId(grid ? 'grid' : 'stack'),
      title: asNonEmptyString(raw.title),
      ...(grid ? { columns: asFiniteNumber(raw.columns) } : {}),
      cards,
    };
  }

  if (cardType === 'entities' || cardType === 'glance') {
    const entities = parseEntityList(raw.entities, ctx);
    if (!entities.length) return null;
    const list = { id: ctx.nextId('card'), title: asNonEmptyString(raw.title), entities };
    return cardType === 'entities'
      ? { kind: 'ha-entities', ...list }
      : { kind: 'ha-glance', ...list, columns: asFiniteNumber(raw.columns) };
  }

  const entity = asNonEmptyString(raw.entity);
  if (cardType === 'button')
    return { kind: 'ha-button', ...cardBase(raw, ctx), ...buttonDisplay(raw), entity };
  if (!entity) return null;
  const base = cardBase(raw, ctx);
  if (cardType === 'thermostat')
    return { kind: 'ha-thermostat', id: base.id, name: base.name, entity };
  if (cardType === 'light') return { kind: 'ha-light', ...base, entity };
  // Unknown cards with an entity share the standard tile fallback.
  return { kind: 'ha-tile', ...base, entity, showState: asBoolean(raw.show_state) ?? true };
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

// Use the same two-column grid for rendering and remote navigation. A lone
// control stays full width so its slider can still use Left/Right.
function parseSectionCards(rawCards: RawLovelaceCardConfig[], ctx: ParseContext): NormalizedCard[] {
  const rows: NormalizedCard[] = [];
  let left: NormalizedCard | undefined;
  for (const raw of rawCards) {
    const card = parseCard(raw, ctx);
    if (!card) continue;
    const columns = raw.grid_options?.columns;
    const wide = columns === 'full' || (asFiniteNumber(columns) ?? 0) > 6;
    const compact =
      card.kind === 'ha-light' ||
      card.kind === 'ha-tile' ||
      card.kind === 'ha-button' ||
      card.kind === 'bubble-button';
    if (wide || !compact) {
      if (left) rows.push(left);
      rows.push(card);
      left = undefined;
    } else if (left) {
      rows.push({
        kind: 'container',
        containerType: 'grid',
        id: ctx.nextId('grid'),
        columns: 2,
        cards: [left, card],
      });
      left = undefined;
    } else {
      left = card;
    }
  }
  if (left) rows.push(left);
  return rows;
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

function collectEntity(
  source: { entity?: string; tapAction?: LovelaceActionConfig; holdAction?: LovelaceActionConfig },
  target: Set<string>,
) {
  collectEntityId(source.entity, target);
  collectActionEntities(source.tapAction, target);
  collectActionEntities(source.holdAction, target);
}

function collectCardEntities(cards: NormalizedCard[], target: Set<string>) {
  for (const card of cards) {
    if ('subButtons' in card) {
      for (const sub of card.subButtons) collectEntity(sub, target);
    }
    switch (card.kind) {
      case 'container':
        collectCardEntities(card.cards, target);
        break;
      case 'bubble-horizontal-buttons-stack':
        for (const item of card.items) collectEntity(item, target);
        break;
      case 'ha-entities':
      case 'ha-glance':
        for (const row of card.entities) collectEntity(row, target);
        break;
      case 'bubble-separator':
        break;
      default:
        collectEntity(card, target);
    }
  }
}

export function extractEntityIds(parsed: Pick<ParsedDashboard, 'views' | 'popups'>): string[] {
  const entities = new Set<string>();

  for (const view of parsed.views) {
    collectCardEntities(view.cards, entities);
  }

  for (const popup of Object.values(parsed.popups)) {
    collectEntityId(popup.entity, entities);
    for (const sub of popup.subButtons) collectEntity(sub, entities);
    collectCardEntities(popup.cards, entities);
  }

  // oxlint-disable-next-line unicorn/no-array-sort -- Chromium 108 lacks Array#toSorted
  return Array.from(entities).sort();
}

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
        const sectionCards = parseSectionCards(
          Array.isArray(section.cards) ? section.cards : [],
          ctx,
        );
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
