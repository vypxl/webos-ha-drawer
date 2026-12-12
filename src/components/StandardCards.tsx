import { For, Show, createMemo } from 'solid-js';
import type { HassEntitiesMap, NormalizedCard } from '../types/ha';
import { getEntityRgbColor, getSliderInfo, isEntityActive } from '../ha/actions';
import { formatEntityState } from '../ha/lovelace';
import type { CardRenderContext } from './BubbleCard';
import { MdiIcon } from './MdiIcon';

function friendlyName(entities: HassEntitiesMap, entityId?: string): string {
  if (!entityId) return '';
  const ent = entities[entityId];
  const fn = ent?.attributes?.friendly_name;
  if (typeof fn === 'string' && fn.trim()) return fn;
  return entityId.split('.').slice(1).join('.').replace(/_/g, ' ');
}

export function HaTileCard(props: {
  card: Extract<NormalizedCard, { kind: 'ha-tile' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const active = () => isEntityActive(ent());
  const rgb = () => getEntityRgbColor(ent());

  return (
    <button
      type="button"
      class={`bubble-card ${active() ? 'bubble-card--active' : ''} ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
      style={
        rgb() && active() ? { '--card-rgb': `${rgb()![0]}, ${rgb()![1]}, ${rgb()![2]}` } : undefined
      }
      data-focus-id={props.card.id}
      onClick={() =>
        props.ctx.onTriggerAction(props.card.tapAction ?? { action: 'toggle' }, props.card.entity)
      }
      onMouseEnter={() => props.ctx.onFocusItem(props.card.id)}
    >
      <div class="bubble-card-content">
        <div class="bubble-icon-badge">
          <MdiIcon
            icon={props.card.icon}
            entityId={props.card.entity}
            state={ent()?.state}
            size={24}
          />
        </div>
        <div class="bubble-text">
          <div class="bubble-name">
            {props.card.name || friendlyName(props.ctx.entities, props.card.entity)}
          </div>
          <Show when={props.card.showState}>
            <div class="bubble-state">{formatEntityState(ent())}</div>
          </Show>
        </div>
      </div>
    </button>
  );
}

export function HaLightCard(props: {
  card: Extract<NormalizedCard, { kind: 'ha-light' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const active = () => isEntityActive(ent());
  const rgb = () => getEntityRgbColor(ent());
  const slider = createMemo(() => getSliderInfo(ent()));

  return (
    <button
      type="button"
      class={`bubble-card ${active() ? 'bubble-card--active' : ''} ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
      style={
        rgb() && active() ? { '--card-rgb': `${rgb()![0]}, ${rgb()![1]}, ${rgb()![2]}` } : undefined
      }
      data-focus-id={props.card.id}
      onClick={() =>
        props.ctx.onTriggerAction(props.card.tapAction ?? { action: 'toggle' }, props.card.entity)
      }
      onMouseEnter={() => props.ctx.onFocusItem(props.card.id)}
    >
      <Show when={slider().supported}>
        <div
          class="bubble-slider-fill"
          style={{ transform: `scaleX(${Math.max(0, Math.min(1, slider().percent / 100))})` }}
        />
      </Show>
      <div class="bubble-card-content">
        <div class="bubble-icon-badge">
          <MdiIcon
            icon={props.card.icon}
            entityId={props.card.entity}
            state={ent()?.state}
            size={24}
          />
        </div>
        <div class="bubble-text">
          <div class="bubble-name">
            {props.card.name || friendlyName(props.ctx.entities, props.card.entity)}
          </div>
          <div class="bubble-state">
            {active() ? slider().displayValue : formatEntityState(ent())}
          </div>
        </div>
        <Show when={slider().supported}>
          <div class="bubble-value-pill">{slider().displayValue}</div>
        </Show>
      </div>
    </button>
  );
}

export function HaButtonCard(props: {
  card: Extract<NormalizedCard, { kind: 'ha-button' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => (props.card.entity ? props.ctx.entities[props.card.entity] : undefined);
  const active = () => isEntityActive(ent());
  const rgb = () => getEntityRgbColor(ent());

  return (
    <button
      type="button"
      class={`ha-button-tile ${active() ? 'ha-button-tile--active' : ''} ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
      style={
        rgb() && active() ? { '--card-rgb': `${rgb()![0]}, ${rgb()![1]}, ${rgb()![2]}` } : undefined
      }
      data-focus-id={props.card.id}
      onClick={() =>
        props.ctx.onTriggerAction(props.card.tapAction ?? { action: 'toggle' }, props.card.entity)
      }
      onMouseEnter={() => props.ctx.onFocusItem(props.card.id)}
    >
      <Show when={props.card.showIcon}>
        <MdiIcon
          icon={props.card.icon}
          entityId={props.card.entity}
          state={ent()?.state}
          size={28}
        />
      </Show>
      <Show when={props.card.showName}>
        <div class="bubble-name" style={{ 'font-size': '16px' }}>
          {props.card.name || friendlyName(props.ctx.entities, props.card.entity) || 'Button'}
        </div>
      </Show>
    </button>
  );
}

export function HaEntitiesCard(props: {
  card: Extract<NormalizedCard, { kind: 'ha-entities' }>;
  ctx: CardRenderContext;
}) {
  return (
    <div class="ha-card-box">
      <Show when={props.card.title}>{(title) => <div class="ha-card-header">{title()}</div>}</Show>
      <div class="ha-entities-list">
        <For each={props.card.entities}>
          {(item) => {
            const id = `${props.card.id}:ent:${item.id}`;
            const ent = () => props.ctx.entities[item.entity];
            const active = () => isEntityActive(ent());
            return (
              <button
                type="button"
                class={`ha-entity-row ${active() ? 'ha-entity-row--active' : ''} ${props.ctx.focusedId === id ? 'is-focused' : ''}`}
                data-focus-id={id}
                onClick={() =>
                  props.ctx.onTriggerAction(item.tapAction ?? { action: 'toggle' }, item.entity)
                }
                onMouseEnter={() => props.ctx.onFocusItem(id)}
              >
                <MdiIcon icon={item.icon} entityId={item.entity} state={ent()?.state} size={20} />
                <span class="ha-entity-row-name">
                  {item.name || friendlyName(props.ctx.entities, item.entity)}
                </span>
                <span class="ha-entity-row-state">{formatEntityState(ent())}</span>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}

export function HaGlanceCard(props: {
  card: Extract<NormalizedCard, { kind: 'ha-glance' }>;
  ctx: CardRenderContext;
}) {
  const cols = () => Math.max(1, props.card.columns ?? Math.min(props.card.entities.length, 4));
  return (
    <div class="ha-card-box">
      <Show when={props.card.title}>{(title) => <div class="ha-card-header">{title()}</div>}</Show>
      <div
        class="ha-glance-grid"
        style={{ 'grid-template-columns': `repeat(${cols()}, minmax(0, 1fr))` }}
      >
        <For each={props.card.entities}>
          {(item) => {
            const id = `${props.card.id}:glance:${item.id}`;
            const ent = () => props.ctx.entities[item.entity];
            return (
              <button
                type="button"
                class={`ha-glance-item ${props.ctx.focusedId === id ? 'is-focused' : ''}`}
                data-focus-id={id}
                onClick={() =>
                  props.ctx.onTriggerAction(item.tapAction ?? { action: 'toggle' }, item.entity)
                }
                onMouseEnter={() => props.ctx.onFocusItem(id)}
              >
                <MdiIcon icon={item.icon} entityId={item.entity} state={ent()?.state} size={22} />
                <span class="ha-glance-name">
                  {item.name || friendlyName(props.ctx.entities, item.entity)}
                </span>
                <span class="ha-glance-val">{formatEntityState(ent())}</span>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}

export function HaThermostatCard(props: {
  card: Extract<NormalizedCard, { kind: 'ha-thermostat' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const downId = `${props.card.id}:down`;
  const upId = `${props.card.id}:up`;

  return (
    <div class="ha-card-box">
      <div class="ha-card-header">
        {props.card.name || friendlyName(props.ctx.entities, props.card.entity)}
      </div>
      <div class="ha-thermostat-body">
        <div>
          <div class="ha-thermostat-temp">
            {ent()?.attributes?.temperature !== undefined
              ? `${String(ent()?.attributes?.temperature)}°`
              : '--°'}
          </div>
          <div class="ha-thermostat-meta">
            Mode: {ent()?.state ?? 'off'}
            {ent()?.attributes?.current_temperature !== undefined
              ? ` · Current ${String(ent()?.attributes?.current_temperature)}°`
              : ''}
          </div>
        </div>
        <div class="card-controls">
          <button
            type="button"
            class={`ctrl-btn ${props.ctx.focusedId === downId ? 'is-focused' : ''}`}
            data-focus-id={downId}
            aria-label="Decrease target temperature"
            onClick={() => props.ctx.onClimateStep(props.card.entity, -1)}
            onMouseEnter={() => props.ctx.onFocusItem(downId)}
          >
            <MdiIcon icon="mdi:minus" size={20} />
          </button>
          <button
            type="button"
            class={`ctrl-btn ${props.ctx.focusedId === upId ? 'is-focused' : ''}`}
            data-focus-id={upId}
            aria-label="Increase target temperature"
            onClick={() => props.ctx.onClimateStep(props.card.entity, 1)}
            onMouseEnter={() => props.ctx.onFocusItem(upId)}
          >
            <MdiIcon icon="mdi:plus" size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
