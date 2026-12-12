import { For, Match, Show, Switch } from 'solid-js';
import type { NormalizedCard } from '../types/ha';
import {
  BubbleButtonCard,
  BubbleClimateCard,
  BubbleCoverCard,
  BubbleHorizontalButtonsStack,
  BubbleSelectCard,
  BubbleSeparatorCard,
  type CardRenderContext,
} from './BubbleCard';
import {
  HaButtonCard,
  HaEntitiesCard,
  HaGlanceCard,
  HaLightCard,
  HaThermostatCard,
  HaTileCard,
} from './StandardCards';

export function CardList(props: { cards: NormalizedCard[]; ctx: CardRenderContext }) {
  return <For each={props.cards}>{(card) => <CardItem card={card} ctx={props.ctx} />}</For>;
}

export function CardItem(props: { card: NormalizedCard; ctx: CardRenderContext }) {
  return (
    <Switch>
      <Match when={props.card.kind === 'container' ? props.card : false} keyed>
        {(c) => (
          <Switch>
            <Match when={c.containerType === 'section'}>
              <section class="ha-section">
                <Show when={c.title}>
                  {(title) => <div class="ha-section-title">{title()}</div>}
                </Show>
                <CardList cards={c.cards} ctx={props.ctx} />
              </section>
            </Match>
            <Match when={c.containerType === 'horizontal-stack'}>
              <div class="ha-hstack">
                <CardList cards={c.cards} ctx={props.ctx} />
              </div>
            </Match>
            <Match when={c.containerType === 'grid'}>
              <div
                class="ha-grid"
                style={{
                  'grid-template-columns': `repeat(${Math.max(1, c.columns ?? 2)}, minmax(0, 1fr))`,
                }}
              >
                <CardList cards={c.cards} ctx={props.ctx} />
              </div>
            </Match>
            <Match when={c.containerType === 'vertical-stack'}>
              <div class="ha-vstack">
                <CardList cards={c.cards} ctx={props.ctx} />
              </div>
            </Match>
          </Switch>
        )}
      </Match>

      <Match when={props.card.kind === 'bubble-button' ? props.card : false} keyed>
        {(c) => <BubbleButtonCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'bubble-separator' ? props.card : false} keyed>
        {(c) => <BubbleSeparatorCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'bubble-climate' ? props.card : false} keyed>
        {(c) => <BubbleClimateCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'bubble-cover' ? props.card : false} keyed>
        {(c) => <BubbleCoverCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'bubble-select' ? props.card : false} keyed>
        {(c) => <BubbleSelectCard card={c} ctx={props.ctx} />}
      </Match>
      <Match
        when={props.card.kind === 'bubble-horizontal-buttons-stack' ? props.card : false}
        keyed
      >
        {(c) => <BubbleHorizontalButtonsStack card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'ha-tile' ? props.card : false} keyed>
        {(c) => <HaTileCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'ha-light' ? props.card : false} keyed>
        {(c) => <HaLightCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'ha-button' ? props.card : false} keyed>
        {(c) => <HaButtonCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'ha-entities' ? props.card : false} keyed>
        {(c) => <HaEntitiesCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'ha-glance' ? props.card : false} keyed>
        {(c) => <HaGlanceCard card={c} ctx={props.ctx} />}
      </Match>
      <Match when={props.card.kind === 'ha-thermostat' ? props.card : false} keyed>
        {(c) => <HaThermostatCard card={c} ctx={props.ctx} />}
      </Match>
    </Switch>
  );
}
