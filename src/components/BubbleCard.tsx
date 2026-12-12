import { For, Show, createMemo } from 'solid-js';
import type {
  HassEntitiesMap,
  LovelaceActionConfig,
  NormalizedCard,
  NormalizedSubButton,
} from '../types/ha';
import { getEntityRgbColor, getSliderInfo, isEntityActive } from '../ha/actions';
import { formatEntityState, formatStateContent } from '../ha/lovelace';
import { MdiIcon } from './MdiIcon';

export interface CardRenderContext {
  entities: HassEntitiesMap;
  focusedId: string | null;
  onFocusItem: (id: string) => void;
  onTriggerAction: (action: LovelaceActionConfig | undefined, defaultEntityId?: string) => void;
  onOpenPopup: (hash: string) => void;
  onSetSliderValue: (
    entityId: string,
    value: number,
    overrides?: { min?: number; max?: number; step?: number },
  ) => void;
  onClimateStep: (entityId: string, delta: 1 | -1, step?: number) => void;
  onCoverCommand: (entityId: string, action: 'open' | 'stop' | 'close') => void;
  onSelectCycle: (entityId: string, direction: 1 | -1) => void;
}

function entityFriendlyName(entities: HassEntitiesMap, entityId?: string): string {
  if (!entityId) return '';
  const ent = entities[entityId];
  const fn = ent?.attributes?.friendly_name;
  if (typeof fn === 'string' && fn.trim()) return fn;
  return entityId.split('.').slice(1).join('.').replace(/_/g, ' ');
}

function SubButtonsRow(props: {
  cardId: string;
  subButtons: NormalizedSubButton[];
  ctx: CardRenderContext;
}) {
  return (
    <Show when={props.subButtons.length > 0}>
      <div class="sub-buttons-row">
        <For each={props.subButtons}>
          {(sb) => {
            const id = `${props.cardId}:sub:${sb.id}`;
            const ent = () => (sb.entity ? props.ctx.entities[sb.entity] : undefined);
            const active = () => sb.stateBackground && isEntityActive(ent());
            const rgb = () => getEntityRgbColor(ent());
            const stateText = createMemo(() => {
              const e = ent();
              if (!e) return '';
              if (sb.showAttribute && sb.attribute) {
                const val = e.attributes[sb.attribute];
                return val !== undefined && val !== null ? String(val) : '';
              }
              if (sb.showState) {
                return formatEntityState(e);
              }
              return '';
            });
            const label = () => {
              const parts: string[] = [];
              if (sb.showName) {
                parts.push(sb.name || entityFriendlyName(props.ctx.entities, sb.entity));
              }
              const st = stateText();
              if (st) parts.push(st);
              return parts.join(' · ');
            };

            return (
              <button
                type="button"
                class={`sub-chip ${active() ? 'sub-chip--active' : ''} ${props.ctx.focusedId === id ? 'is-focused' : ''}`}
                style={
                  rgb() && active()
                    ? { '--chip-rgb': `${rgb()![0]}, ${rgb()![1]}, ${rgb()![2]}` }
                    : undefined
                }
                data-focus-id={id}
                onClick={() =>
                  props.ctx.onTriggerAction(sb.tapAction ?? { action: 'toggle' }, sb.entity)
                }
                onMouseEnter={() => props.ctx.onFocusItem(id)}
              >
                <Show when={sb.showIcon}>
                  <MdiIcon icon={sb.icon} entityId={sb.entity} state={ent()?.state} size={16} />
                </Show>
                <Show when={label()}>{(text) => <span>{text()}</span>}</Show>
              </button>
            );
          }}
        </For>
      </div>
    </Show>
  );
}

export function BubbleButtonCard(props: {
  card: Extract<NormalizedCard, { kind: 'bubble-button' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => (props.card.entity ? props.ctx.entities[props.card.entity] : undefined);
  const active = () => (props.card.buttonType === 'name' ? false : isEntityActive(ent()));
  const rgb = () => (props.card.useAccentColor ? null : getEntityRgbColor(ent()));

  const slider = createMemo(() =>
    props.card.buttonType === 'slider'
      ? getSliderInfo(ent(), {
          min: props.card.minValue,
          max: props.card.maxValue,
          step: props.card.step,
        })
      : null,
  );

  const displayName = () =>
    props.card.name || entityFriendlyName(props.ctx.entities, props.card.entity) || 'Action';

  const subtitle = createMemo(() => {
    const e = ent();
    if (props.card.buttonType === 'name') {
      return '';
    }
    if (props.card.buttonType === 'state') {
      return formatStateContent(
        e,
        props.card.stateContent,
        props.card.showState,
        props.card.showAttribute,
        props.card.attribute,
      );
    }
    if (props.card.buttonType === 'slider') {
      const info = slider();
      if (info && info.supported) {
        return active() ? info.displayValue : formatEntityState(e);
      }
    }
    return formatEntityState(e);
  });

  const handleSliderPointer = (ev: MouseEvent) => {
    const info = slider();
    if (!info || !info.supported || !props.card.entity) return;
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const raw = info.min + ratio * (info.max - info.min);
    const snapped = Math.round(raw / info.step) * info.step;
    const clamped = Math.max(info.min, Math.min(info.max, Number(snapped.toFixed(2))));
    props.ctx.onSetSliderValue(props.card.entity, clamped, {
      min: props.card.minValue,
      max: props.card.maxValue,
      step: props.card.step,
    });
  };

  const isReadonly = () =>
    props.card.buttonType === 'state' && !props.card.tapAction && !props.card.holdAction;

  const styleObj = () => {
    const c = rgb();
    if (c && active()) {
      return { '--card-rgb': `${c[0]}, ${c[1]}, ${c[2]}` };
    }
    return undefined;
  };

  return (
    <div class="bubble-wrap">
      <button
        type="button"
        class={`bubble-card ${active() ? 'bubble-card--active' : ''} ${isReadonly() ? 'bubble-card--readonly' : ''} ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
        style={styleObj()}
        data-focus-id={props.card.id}
        onClick={(ev) => {
          if (isReadonly()) return;
          if (props.card.buttonType === 'slider' && ev.shiftKey) {
            handleSliderPointer(ev);
            return;
          }
          const defaultAction: LovelaceActionConfig | undefined =
            props.card.buttonType === 'name'
              ? props.card.tapAction
              : (props.card.tapAction ?? { action: 'toggle' });
          props.ctx.onTriggerAction(defaultAction, props.card.entity);
        }}
        onMouseDown={(ev) => {
          if (props.card.buttonType === 'slider' && ev.buttons === 1) {
            // Allow clicking along the right 60% of a slider bar to set value directly with Magic Remote
            const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            const relX = (ev.clientX - rect.left) / Math.max(1, rect.width);
            if (relX > 0.35) {
              ev.preventDefault();
              handleSliderPointer(ev);
            }
          }
        }}
        onMouseEnter={() => {
          if (!isReadonly()) props.ctx.onFocusItem(props.card.id);
        }}
      >
        <Show when={slider()?.supported}>
          <div
            class="bubble-slider-fill"
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, (slider()?.percent ?? 0) / 100))})`,
            }}
          />
        </Show>

        <div class="bubble-card-content">
          <Show when={props.card.showIcon}>
            <div class="bubble-icon-badge">
              <MdiIcon
                icon={props.card.icon}
                entityId={props.card.entity}
                state={ent()?.state}
                size={24}
              />
            </div>
          </Show>

          <div class="bubble-text">
            <Show when={props.card.showName}>
              <div class="bubble-name">{displayName()}</div>
            </Show>
            <Show when={subtitle()}>{(sub) => <div class="bubble-state">{sub()}</div>}</Show>
          </div>

          <Show when={props.card.buttonType === 'slider' && slider()?.supported}>
            <div class="bubble-value-pill">{slider()?.displayValue}</div>
          </Show>
        </div>
      </button>

      <SubButtonsRow cardId={props.card.id} subButtons={props.card.subButtons} ctx={props.ctx} />
    </div>
  );
}

export function BubbleSeparatorCard(props: {
  card: Extract<NormalizedCard, { kind: 'bubble-separator' }>;
  ctx: CardRenderContext;
}) {
  return (
    <div class="bubble-wrap">
      <div class="bubble-separator">
        <Show when={props.card.name || props.card.icon}>
          <span class="bubble-separator-label">
            <Show when={props.card.icon}>{(icon) => <MdiIcon icon={icon()} size={16} />}</Show>
            <Show when={props.card.name}>{(name) => <span>{name()}</span>}</Show>
          </span>
        </Show>
        <span class="bubble-separator-line" />
      </div>
      <SubButtonsRow cardId={props.card.id} subButtons={props.card.subButtons} ctx={props.ctx} />
    </div>
  );
}

export function BubbleClimateCard(props: {
  card: Extract<NormalizedCard, { kind: 'bubble-climate' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const active = () => isEntityActive(ent());
  const currentTemp = () => ent()?.attributes?.current_temperature;
  const targetTemp = () => ent()?.attributes?.temperature;
  const name = () => props.card.name || entityFriendlyName(props.ctx.entities, props.card.entity);

  const downId = `${props.card.id}:temp-down`;
  const upId = `${props.card.id}:temp-up`;

  return (
    <div class="bubble-wrap">
      <div class={`bubble-card ${active() ? 'bubble-card--active' : ''}`}>
        <div class="bubble-card-content">
          <button
            type="button"
            class={`bubble-card-content ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
            style={{ padding: '4px', 'border-radius': '16px', flex: '1 1 auto' }}
            data-focus-id={props.card.id}
            onClick={() =>
              props.ctx.onTriggerAction(
                props.card.tapAction ?? { action: 'toggle' },
                props.card.entity,
              )
            }
            onMouseEnter={() => props.ctx.onFocusItem(props.card.id)}
          >
            <Show when={props.card.showIcon}>
              <div class="bubble-icon-badge">
                <MdiIcon
                  icon={props.card.icon}
                  entityId={props.card.entity}
                  state={ent()?.state}
                  size={24}
                />
              </div>
            </Show>
            <div class="bubble-text">
              <Show when={props.card.showName}>
                <div class="bubble-name">{name()}</div>
              </Show>
              <div class="bubble-state">
                {ent()?.state ?? 'off'}
                {currentTemp() !== undefined ? ` · Now ${String(currentTemp())}°` : ''}
                {targetTemp() !== undefined ? ` · Set ${String(targetTemp())}°` : ''}
              </div>
            </div>
          </button>

          <div class="card-controls">
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === downId ? 'is-focused' : ''}`}
              data-focus-id={downId}
              aria-label="Decrease temperature"
              onClick={() => props.ctx.onClimateStep(props.card.entity, -1, props.card.step)}
              onMouseEnter={() => props.ctx.onFocusItem(downId)}
            >
              <MdiIcon icon="mdi:minus" size={20} />
            </button>
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === upId ? 'is-focused' : ''}`}
              data-focus-id={upId}
              aria-label="Increase temperature"
              onClick={() => props.ctx.onClimateStep(props.card.entity, 1, props.card.step)}
              onMouseEnter={() => props.ctx.onFocusItem(upId)}
            >
              <MdiIcon icon="mdi:plus" size={20} />
            </button>
          </div>
        </div>
      </div>

      <SubButtonsRow cardId={props.card.id} subButtons={props.card.subButtons} ctx={props.ctx} />
    </div>
  );
}

export function BubbleCoverCard(props: {
  card: Extract<NormalizedCard, { kind: 'bubble-cover' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const active = () => isEntityActive(ent());
  const pos = () => {
    const raw = ent()?.attributes?.current_position;
    return typeof raw === 'number' ? raw : undefined;
  };
  const name = () => props.card.name || entityFriendlyName(props.ctx.entities, props.card.entity);

  const openId = `${props.card.id}:open`;
  const stopId = `${props.card.id}:stop`;
  const closeId = `${props.card.id}:close`;

  return (
    <div class="bubble-wrap">
      <div class={`bubble-card ${active() ? 'bubble-card--active' : ''}`}>
        <Show when={pos() !== undefined}>
          <div
            class="bubble-slider-fill"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, (pos() ?? 0) / 100))})` }}
          />
        </Show>

        <div class="bubble-card-content">
          <Show when={props.card.showIcon}>
            <div class="bubble-icon-badge">
              <MdiIcon
                icon={props.card.icon}
                entityId={props.card.entity}
                state={ent()?.state}
                size={24}
              />
            </div>
          </Show>
          <div class="bubble-text">
            <Show when={props.card.showName}>
              <div class="bubble-name">{name()}</div>
            </Show>
            <div class="bubble-state">
              {formatEntityState(ent())}
              {pos() !== undefined ? ` · ${pos()}%` : ''}
            </div>
          </div>

          <div class="card-controls">
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === openId ? 'is-focused' : ''}`}
              data-focus-id={openId}
              aria-label="Open cover"
              onClick={() => props.ctx.onCoverCommand(props.card.entity, 'open')}
              onMouseEnter={() => props.ctx.onFocusItem(openId)}
            >
              <MdiIcon icon="mdi:arrow-up" size={20} />
            </button>
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === stopId ? 'is-focused' : ''}`}
              data-focus-id={stopId}
              aria-label="Stop cover"
              onClick={() => props.ctx.onCoverCommand(props.card.entity, 'stop')}
              onMouseEnter={() => props.ctx.onFocusItem(stopId)}
            >
              <MdiIcon icon="mdi:stop" size={18} />
            </button>
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === closeId ? 'is-focused' : ''}`}
              data-focus-id={closeId}
              aria-label="Close cover"
              onClick={() => props.ctx.onCoverCommand(props.card.entity, 'close')}
              onMouseEnter={() => props.ctx.onFocusItem(closeId)}
            >
              <MdiIcon icon="mdi:arrow-down" size={20} />
            </button>
          </div>
        </div>
      </div>

      <SubButtonsRow cardId={props.card.id} subButtons={props.card.subButtons} ctx={props.ctx} />
    </div>
  );
}

export function BubbleSelectCard(props: {
  card: Extract<NormalizedCard, { kind: 'bubble-select' }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const name = () => props.card.name || entityFriendlyName(props.ctx.entities, props.card.entity);
  const prevId = `${props.card.id}:prev`;
  const nextId = `${props.card.id}:next`;

  return (
    <div class="bubble-wrap">
      <div class="bubble-card">
        <div class="bubble-card-content">
          <button
            type="button"
            class={`bubble-card-content ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
            style={{ padding: '4px', 'border-radius': '16px', flex: '1 1 auto' }}
            data-focus-id={props.card.id}
            onClick={() => props.ctx.onSelectCycle(props.card.entity, 1)}
            onMouseEnter={() => props.ctx.onFocusItem(props.card.id)}
          >
            <Show when={props.card.showIcon}>
              <div class="bubble-icon-badge">
                <MdiIcon
                  icon={props.card.icon}
                  entityId={props.card.entity}
                  state={ent()?.state}
                  size={24}
                />
              </div>
            </Show>
            <div class="bubble-text">
              <Show when={props.card.showName}>
                <div class="bubble-name">{name()}</div>
              </Show>
              <div class="bubble-state">{formatEntityState(ent())}</div>
            </div>
          </button>

          <div class="card-controls">
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === prevId ? 'is-focused' : ''}`}
              data-focus-id={prevId}
              aria-label="Previous option"
              onClick={() => props.ctx.onSelectCycle(props.card.entity, -1)}
              onMouseEnter={() => props.ctx.onFocusItem(prevId)}
            >
              <MdiIcon icon="mdi:chevron-left" size={20} />
            </button>
            <button
              type="button"
              class={`ctrl-btn ${props.ctx.focusedId === nextId ? 'is-focused' : ''}`}
              data-focus-id={nextId}
              aria-label="Next option"
              onClick={() => props.ctx.onSelectCycle(props.card.entity, 1)}
              onMouseEnter={() => props.ctx.onFocusItem(nextId)}
            >
              <MdiIcon icon="mdi:chevron-right" size={20} />
            </button>
          </div>
        </div>
      </div>

      <SubButtonsRow cardId={props.card.id} subButtons={props.card.subButtons} ctx={props.ctx} />
    </div>
  );
}

export function BubbleHorizontalButtonsStack(props: {
  card: Extract<NormalizedCard, { kind: 'bubble-horizontal-buttons-stack' }>;
  ctx: CardRenderContext;
}) {
  return (
    <div class="horiz-stack-row">
      <For each={props.card.items}>
        {(item) => {
          const id = `${props.card.id}:item:${item.id}`;
          const ent = () => (item.entity ? props.ctx.entities[item.entity] : undefined);
          const active = () => isEntityActive(ent());
          return (
            <button
              type="button"
              class={`horiz-pill ${active() ? 'horiz-pill--active' : ''} ${props.ctx.focusedId === id ? 'is-focused' : ''}`}
              data-focus-id={id}
              onClick={() => {
                if (item.link && item.link.startsWith('#')) {
                  props.ctx.onOpenPopup(item.link);
                } else if (item.entity) {
                  props.ctx.onTriggerAction({ action: 'toggle' }, item.entity);
                }
              }}
              onMouseEnter={() => props.ctx.onFocusItem(id)}
            >
              <MdiIcon icon={item.icon} entityId={item.entity} state={ent()?.state} size={18} />
              <span>{item.name || item.link || item.entity}</span>
            </button>
          );
        }}
      </For>
    </div>
  );
}
