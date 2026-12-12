import { Show } from 'solid-js';
import type { NormalizedPopup } from '../types/ha';
import { SubButtonsRow, type CardRenderContext } from './BubbleCard';
import { CardList } from './CardRenderer';
import { MdiIcon } from './MdiIcon';

export interface PopupViewProps {
  popup: NormalizedPopup;
  ctx: CardRenderContext;
}

export function PopupView(props: PopupViewProps) {
  return (
    <div class="ha-vstack" data-testid="popup-view">
      <div class="subview-header">
        <button
          type="button"
          class={`back-chip ${props.ctx.focusedId === 'popup:back' ? 'is-focused' : ''}`}
          data-focus-id="popup:back"
        >
          ← Back
        </button>
        <Show when={props.popup.icon}>{(icon) => <MdiIcon icon={icon()} size={22} />}</Show>
        <div class="drawer-title">{props.popup.name || props.popup.hash}</div>
      </div>

      <SubButtonsRow cardId="popup" subButtons={props.popup.subButtons} ctx={props.ctx} />
      <CardList cards={props.popup.cards} ctx={props.ctx} />
    </div>
  );
}
