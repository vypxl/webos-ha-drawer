import { For, Show } from 'solid-js';
import type { NormalizedView } from '../types/ha';
import { MdiIcon } from './MdiIcon';

export interface ViewTabsProps {
  views: NormalizedView[];
  activeIndex: number;
  focusedId: string | null;
  onSelect: (index: number) => void;
  onFocusItem: (id: string) => void;
}

export function ViewTabs(props: ViewTabsProps) {
  return (
    <Show when={props.views.length > 1}>
      <div class="view-tabs" role="tablist" aria-label="Dashboard views">
        <For each={props.views}>
          {(view, idx) => {
            const id = () => `tab:${idx()}`;
            const isActive = () => props.activeIndex === idx();
            const isFocused = () => props.focusedId === id();
            return (
              <button
                type="button"
                role="tab"
                aria-selected={isActive() ? 'true' : 'false'}
                class={`view-tab ${isActive() ? 'view-tab--active' : ''} ${isFocused() ? 'is-focused' : ''}`}
                data-focus-id={id()}
                onClick={() => props.onSelect(idx())}
                onMouseEnter={() => props.onFocusItem(id())}
              >
                <Show when={view.icon}>{(icon) => <MdiIcon icon={icon()} size={18} />}</Show>
                <span>{view.title}</span>
              </button>
            );
          }}
        </For>
      </div>
    </Show>
  );
}
