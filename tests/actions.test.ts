// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildClimateStepAction,
  buildCoverAction,
  buildSelectCycleAction,
  buildSliderServiceCall,
  getSliderInfo,
  resolveAction,
} from '../src/ha/actions';
import { applyCompressedEntitiesEvent } from '../src/ha/ws-client';
import type { HassEntityState } from '../src/types/ha';

describe('HA actions and slider scaling', () => {
  it('resolves toggle, scene, button, perform-action, and navigate actions', () => {
    expect(resolveAction({ action: 'toggle' }, 'light.kitchen')).toEqual({
      type: 'service',
      payload: {
        domain: 'homeassistant',
        service: 'toggle',
        target: { entity_id: 'light.kitchen' },
      },
    });

    expect(resolveAction({ action: 'toggle' }, 'scene.movie_night')).toEqual({
      type: 'service',
      payload: {
        domain: 'scene',
        service: 'turn_on',
        target: { entity_id: 'scene.movie_night' },
      },
    });

    expect(
      resolveAction(
        {
          action: 'perform-action',
          perform_action: 'light.turn_on',
          data: { brightness_pct: 50 },
          target: { entity_id: 'light.desk' },
        },
        'light.desk',
      ),
    ).toEqual({
      type: 'service',
      payload: {
        domain: 'light',
        service: 'turn_on',
        serviceData: { brightness_pct: 50 },
        target: { entity_id: 'light.desk' },
      },
    });

    expect(resolveAction({ action: 'navigate', navigation_path: '#lights-popup' })).toEqual({
      type: 'navigate',
      path: '#lights-popup',
    });
  });

  it('computes slider info and service calls for lights, media_player, cover, fan, climate, and input_number', () => {
    const light: HassEntityState = {
      entity_id: 'light.main',
      state: 'on',
      attributes: { brightness: 128 },
    };
    const lightSlider = getSliderInfo(light);
    expect(lightSlider.supported).toBe(true);
    expect(lightSlider.value).toBe(50);
    expect(buildSliderServiceCall(light, 80)).toEqual({
      domain: 'light',
      service: 'turn_on',
      serviceData: { brightness_pct: 80 },
      target: { entity_id: 'light.main' },
    });
    expect(buildSliderServiceCall(light, 0)?.service).toBe('turn_off');

    const speaker: HassEntityState = {
      entity_id: 'media_player.soundbar',
      state: 'playing',
      attributes: { volume_level: 0.4 },
    };
    expect(getSliderInfo(speaker).value).toBe(40);
    expect(buildSliderServiceCall(speaker, 65)).toEqual({
      domain: 'media_player',
      service: 'volume_set',
      serviceData: { volume_level: 0.65 },
      target: { entity_id: 'media_player.soundbar' },
    });

    const cover: HassEntityState = {
      entity_id: 'cover.blinds',
      state: 'open',
      attributes: { current_position: 70 },
    };
    expect(buildCoverAction('cover.blinds', 'stop').service).toBe('stop_cover');
    expect(buildSliderServiceCall(cover, 30)?.serviceData).toEqual({ position: 30 });

    const climate: HassEntityState = {
      entity_id: 'climate.room',
      state: 'heat',
      attributes: { temperature: 21, min_temp: 16, max_temp: 28 },
    };
    expect(buildClimateStepAction(climate, 0.5).serviceData).toEqual({ temperature: 21.5 });

    const sel: HassEntityState = {
      entity_id: 'input_select.mode',
      state: 'Cinema',
      attributes: { options: ['Cinema', 'Relax', 'Bright'] },
    };
    expect(buildSelectCycleAction(sel, 1)?.serviceData).toEqual({ option: 'Relax' });
    expect(buildSelectCycleAction(sel, -1)?.serviceData).toEqual({ option: 'Bright' });
  });

  it('applies HA subscribe_entities compressed events (add, change +, change -, remove)', () => {
    const step1 = applyCompressedEntitiesEvent(
      {},
      {
        a: {
          'light.a': {
            s: 'on',
            a: { brightness: 200, rgb_color: [255, 200, 100] },
            lc: 1700000000,
          },
        },
      },
    );
    expect(step1['light.a']?.state).toBe('on');
    expect(step1['light.a']?.attributes.brightness).toBe(200);

    const step2 = applyCompressedEntitiesEvent(step1, {
      c: {
        'light.a': {
          '+': { s: 'off', a: { friendly_name: 'Lamp A' } },
          '-': { a: ['brightness', 'rgb_color'] },
        },
      },
    });
    expect(step2['light.a']?.state).toBe('off');
    expect(step2['light.a']?.attributes.friendly_name).toBe('Lamp A');
    expect(step2['light.a']?.attributes.brightness).toBeUndefined();

    const step3 = applyCompressedEntitiesEvent(step2, { r: ['light.a'] });
    expect(step3['light.a']).toBeUndefined();
  });
});

it('never runs a device command for a details request', () => {
  expect(resolveAction({ action: 'more-info' }, 'lock.front', 'locked')).toEqual({ type: 'none' });
});

it('requires explicit acceptance for protected actions', () => {
  for (const confirmation of [true, { text: 'Are you sure?', confirm_text: 'Yes' }]) {
    const config = {
      action: 'perform-action',
      perform_action: 'switch.turn_on',
      confirmation,
    } as const;
    const result = resolveAction(config);
    expect(result.type).toBe('confirm');
    if (result.type === 'confirm') {
      expect(resolveAction(result.action)).toMatchObject({
        type: 'service',
        payload: { domain: 'switch', service: 'turn_on' },
      });
      expect(config.confirmation).toBe(confirmation);
    }
  }
});
