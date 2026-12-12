// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { FIXTURE_LOVELACE_CONFIGS } from '../src/fixtures/demo-dashboard';
import { formatStateContent } from '../src/ha/format';
import { parseLovelaceConfig } from '../src/ha/lovelace';
import type { RawLovelaceConfig } from '../src/types/ha';

describe('parseLovelaceConfig', () => {
  it('parses multi-view fixture dashboard with Bubble Cards, v3 sub-buttons, pop-ups, and standard cards', () => {
    const parsed = parseLovelaceConfig(FIXTURE_LOVELACE_CONFIGS['__default__']!);
    expect(parsed.views.length).toBe(3);
    expect(parsed.views[0]?.title).toBe('Living Room');
    expect(parsed.views[1]?.title).toBe('Whole Home');
    expect(parsed.views[2]?.title).toBe('Sensors');

    // Bubble pop-ups extracted out of main inline flow into popups map
    expect(Object.keys(parsed.popups)).toEqual(
      expect.arrayContaining(['#lights-popup', '#climate-popup', '#scenes-popup']),
    );
    expect(parsed.popups['#lights-popup']?.cards.length).toBeGreaterThan(0);

    // Every entity across views, sub-buttons, and pop-ups is extracted without duplicates
    expect(parsed.entityIds).toContain('light.living_room_main');
    expect(parsed.entityIds).toContain('media_player.soundbar');
    expect(parsed.entityIds).toContain('climate.living_room');
    expect(parsed.entityIds).toContain('cover.living_room_blinds');
    expect(parsed.entityIds).toContain('input_select.tv_ambience');
    expect(new Set(parsed.entityIds).size).toBe(parsed.entityIds.length);
  });

  it('normalizes Bubble v2 flat sub_button arrays and v3 grouped main/bottom sub_buttons', () => {
    const raw: RawLovelaceConfig = {
      views: [
        {
          title: 'Test',
          cards: [
            {
              type: 'custom:bubble-card',
              card_type: 'button',
              button_type: 'slider',
              entity: 'light.desk',
              sub_button: [{ entity: 'switch.lamp', name: 'Lamp' }],
            },
            {
              type: 'custom:bubble-card',
              card_type: 'button',
              entity: 'light.floor',
              sub_button: {
                main: [{ entity: 'sensor.temp', show_state: true }],
                bottom: [{ entity: 'scene.cozy', name: 'Cozy' }],
              },
            },
          ],
        },
      ],
    };

    const parsed = parseLovelaceConfig(raw);
    const cards = parsed.views[0]?.cards ?? [];
    expect(cards[0]?.kind).toBe('bubble-button');
    if (cards[0]?.kind === 'bubble-button') {
      expect(cards[0].buttonType).toBe('slider');
      expect(cards[0].subButtons).toHaveLength(1);
      expect(cards[0].subButtons[0]?.group).toBe('main');
    }
    if (cards[1]?.kind === 'bubble-button') {
      expect(cards[1].buttonType).toBe('switch');
      expect(cards[1].subButtons).toHaveLength(2);
      expect(cards[1].subButtons[0]?.group).toBe('main');
      expect(cards[1].subButtons[1]?.group).toBe('bottom');
    }
    expect(parsed.entityIds).toEqual(
      expect.arrayContaining([
        'light.desk',
        'switch.lamp',
        'light.floor',
        'sensor.temp',
        'scene.cozy',
      ]),
    );
  });

  it('degrades unknown custom cards with entity to ha-tile and skips entity-less unknown cards silently', () => {
    const raw: RawLovelaceConfig = {
      views: [
        {
          title: 'Fallbacks',
          cards: [
            {
              type: 'custom:mystery-card',
              entity: 'switch.fan',
              name: 'Desk Fan',
            },
            {
              type: 'custom:unrecognized-widget',
              title: 'No Entity Here',
            },
          ],
        },
      ],
    };

    const parsed = parseLovelaceConfig(raw);
    const cards = parsed.views[0]?.cards ?? [];
    expect(cards).toHaveLength(1);
    expect(cards[0]?.kind).toBe('ha-tile');
    if (cards[0]?.kind === 'ha-tile') {
      expect(cards[0].entity).toBe('switch.fan');
      expect(cards[0].name).toBe('Desk Fan');
    }
  });

  it('parses Bubble horizontal-buttons-stack numbered keys in numeric order', () => {
    const raw: RawLovelaceConfig = {
      views: [
        {
          title: 'Nav',
          cards: [
            {
              type: 'custom:bubble-card',
              card_type: 'horizontal-buttons-stack',
              '2_link': '#second',
              '2_name': 'Second',
              '1_link': '#first',
              '1_name': 'First',
              '10_link': '#tenth',
              '10_name': 'Tenth',
            },
          ],
        },
      ],
    };

    const parsed = parseLovelaceConfig(raw);
    const card = parsed.views[0]?.cards[0];
    expect(card?.kind).toBe('bubble-horizontal-buttons-stack');
    if (card?.kind === 'bubble-horizontal-buttons-stack') {
      expect(card.items.map((i) => i.link)).toEqual(['#first', '#second', '#tenth']);
    }
  });

  it('formats state_content and legacy show_state/show_attribute properly', () => {
    const entity = {
      entity_id: 'sensor.temp',
      state: '21.5',
      attributes: { unit_of_measurement: '°C', humidity: 48 },
    };
    expect(formatStateContent(entity, ['state', 'humidity'], false, false)).toContain('21.5');
    expect(formatStateContent(entity, ['state', 'humidity'], false, false)).toContain('48');
    expect(formatStateContent(entity, undefined, false, true, 'humidity')).toBe('48%');
  });
});
