import { For, Show, createMemo } from 'solid-js';
import type { HassEntitiesMap, NormalizedCard, NormalizedSubButton } from '../types/ha';
import { isReadOnly } from '../nav/layout-focus';
import { entityFriendlyName, colorStyle } from './card-display';
import { getSliderInfo, isEntityActive } from '../ha/actions';
import { formatEntityState, formatStateContent } from '../ha/format';
import { ControlButton } from './ControlButton';
import { MdiIcon } from './MdiIcon';

export interface CardRenderContext {
  entities: HassEntitiesMap;
  focusedId: string | null;
  onSetSliderValue: (entityId: string, value: number) => void;
}

export function SubButtonsRow(props: {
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
                style={sb.stateBackground ? colorStyle(ent(), '--chip-rgb') : undefined}
                data-focus-id={id}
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
    if (!info?.supported || !props.card.entity) return false;
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    if (rect.width <= 0) return false;
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    if (!ev.shiftKey && ratio <= 0.35) return false;
    const steps = Math.round((ratio * (info.max - info.min)) / info.step);
    const value = Math.min(info.max, Number((info.min + steps * info.step).toFixed(4)));
    props.ctx.onSetSliderValue(props.card.entity, value);
    return true;
  };

  const isReadonly = () => isReadOnly(props.card);
  return (
    <div class="bubble-wrap">
      <button
        type="button"
        class={`bubble-card ${active() ? 'bubble-card--active' : ''} ${isReadonly() ? 'bubble-card--readonly' : ''} ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
        style={props.card.useAccentColor || !active() ? undefined : colorStyle(ent())}
        disabled={isReadonly()}
        data-focus-id={isReadonly() ? undefined : props.card.id}
        onClick={(ev) => {
          if (handleSliderPointer(ev)) ev.stopPropagation();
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

const controls = {
  'bubble-climate': [
    { suffix: 'temp-down', icon: 'mdi:minus', label: 'Decrease temperature' },
    { suffix: 'temp-up', icon: 'mdi:plus', label: 'Increase temperature' },
  ],
  'bubble-cover': [
    { suffix: 'open', icon: 'mdi:arrow-up', label: 'Open cover' },
    { suffix: 'stop', icon: 'mdi:stop', label: 'Stop cover' },
    { suffix: 'close', icon: 'mdi:arrow-down', label: 'Close cover' },
  ],
  'bubble-select': [
    { suffix: 'prev', icon: 'mdi:chevron-left', label: 'Previous option' },
    { suffix: 'next', icon: 'mdi:chevron-right', label: 'Next option' },
  ],
};

export function BubbleControlCard(props: {
  card: Extract<NormalizedCard, { kind: keyof typeof controls }>;
  ctx: CardRenderContext;
}) {
  const ent = () => props.ctx.entities[props.card.entity];
  const active = () => props.card.kind !== 'bubble-select' && isEntityActive(ent());
  const disabled = () =>
    props.card.kind === 'bubble-cover' && !props.card.tapAction && !props.card.holdAction;
  const position = () => {
    const value = ent()?.attributes.current_position;
    return props.card.kind === 'bubble-cover' && typeof value === 'number' ? value : undefined;
  };
  const subtitle = createMemo(() => {
    const entity = ent();
    if (props.card.kind === 'bubble-climate') {
      const current = entity?.attributes.current_temperature;
      const target = entity?.attributes.temperature;
      return (
        (entity?.state ?? 'off') +
        (current === undefined ? '' : ` · Now ${String(current)}°`) +
        (target === undefined ? '' : ` · Set ${String(target)}°`)
      );
    }
    const pos = position();
    return formatEntityState(entity) + (pos === undefined ? '' : ` · ${pos}%`);
  });

  return (
    <div class="bubble-wrap">
      <div class={`bubble-card ${active() ? 'bubble-card--active' : ''}`}>
        <Show when={position() !== undefined}>
          <div
            class="bubble-slider-fill"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, (position() ?? 0) / 100))})` }}
          />
        </Show>
        <div class="bubble-card-content">
          <button
            type="button"
            class={`bubble-card-content ${props.ctx.focusedId === props.card.id ? 'is-focused' : ''}`}
            style={{ padding: '4px', 'border-radius': '16px', flex: '1 1 auto' }}
            disabled={disabled()}
            data-focus-id={disabled() ? undefined : props.card.id}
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
                <div class="bubble-name">
                  {props.card.name || entityFriendlyName(props.ctx.entities, props.card.entity)}
                </div>
              </Show>
              <div class="bubble-state">{subtitle()}</div>
            </div>
          </button>
          <div class="card-controls">
            <For each={controls[props.card.kind]}>
              {(control) => (
                <ControlButton
                  id={`${props.card.id}:${control.suffix}`}
                  focusedId={props.ctx.focusedId}
                  icon={control.icon}
                  label={control.label}
                  size={control.suffix === 'stop' ? 18 : 20}
                />
              )}
            </For>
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
