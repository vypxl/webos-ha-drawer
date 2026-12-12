import { For, Show } from 'solid-js';
import type { NormalizedPopup } from '../types/ha';
import type { CardRenderContext } from './BubbleCard';
import { CardList } from './CardRenderer';
import { MdiIcon } from './MdiIcon';

export interface PopupViewProps {
  popup: NormalizedPopup;
  ctx: CardRenderContext;
  onBack: () => void;
}

export function PopupView(props: PopupViewProps) {
  return (
    <div class="ha-vstack" data-testid="popup-view">
      <div class="subview-header">
        <button
          type="button"
          class={`back-chip ${props.ctx.focusedId === 'popup:back' ? 'is-focused' : ''}`}
          data-focus-id="popup:back"
          onClick={() => props.onBack()}
          onMouseEnter={() => props.ctx.onFocusItem('popup:back')}
        >
          ← Back
        </button>
        <Show when={props.popup.icon}>{(icon) => <MdiIcon icon={icon()} size={22} />}</Show>
        <div class="drawer-title">{props.popup.name || props.popup.hash}</div>
      </div>

      <Show when={props.popup.subButtons.length > 0}>
        <div class="sub-buttons-row">
          <For each={props.popup.subButtons}>
            {(sb) => {
              const id = `popup:sub:${sb.id}`;
              return (
                <button
                  type="button"
                  class={`sub-chip ${props.ctx.focusedId === id ? 'is-focused' : ''}`}
                  data-focus-id={id}
                  onClick={() =>
                    props.ctx.onTriggerAction(sb.tapAction ?? { action: 'toggle' }, sb.entity)
                  }
                  onMouseEnter={() => props.ctx.onFocusItem(id)}
                >
                  <Show when={sb.showIcon}>
                    <MdiIcon icon={sb.icon} entityId={sb.entity} size={16} />
                  </Show>
                  <Show when={sb.showName && sb.name}>{(name) => <span>{name()}</span>}</Show>
                </button>
              );
            }}
          </For>
        </div>
      </Show>

      <CardList cards={props.popup.cards} ctx={props.ctx} />
    </div>
  );
}
