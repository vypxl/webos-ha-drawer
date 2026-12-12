import type {
  HassEntitiesMap,
  HassEntityState,
  LovelaceDashboardMeta,
  RawLovelaceConfig,
} from '../types/ha';

export const FIXTURE_DASHBOARDS: LovelaceDashboardMeta[] = [
  {
    id: 'lovelace',
    url_path: null,
    title: 'Overview',
    icon: 'mdi:view-dashboard',
    mode: 'storage',
    show_in_sidebar: true,
  },
  {
    id: 'tv-living-room',
    url_path: 'tv-living-room',
    title: 'Living Room TV',
    icon: 'mdi:television',
    mode: 'storage',
    show_in_sidebar: true,
  },
  {
    id: 'climate-energy',
    url_path: 'climate-energy',
    title: 'Climate & Energy',
    icon: 'mdi:thermostat',
    mode: 'storage',
    show_in_sidebar: true,
  },
];

export const FIXTURE_LOVELACE_CONFIGS: Record<string, RawLovelaceConfig> = {
  __default__: {
    title: 'Home Overview',
    views: [
      {
        title: 'Living Room',
        path: 'living-room',
        icon: 'mdi:sofa',
        cards: [
          {
            type: 'custom:bubble-card',
            card_type: 'horizontal-buttons-stack',
            '1_link': '#lights-popup',
            '1_name': 'All Lights',
            '1_icon': 'mdi:lightbulb-group',
            '1_entity': 'light.living_room_main',
            '2_link': '#climate-popup',
            '2_name': 'Climate',
            '2_icon': 'mdi:thermostat',
            '2_entity': 'climate.living_room',
            '3_link': '#scenes-popup',
            '3_name': 'Scenes',
            '3_icon': 'mdi:palette',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'separator',
            name: 'Lighting',
            icon: 'mdi:lightbulb-outline',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'slider',
            entity: 'light.living_room_main',
            name: 'Living Room Main',
            icon: 'mdi:ceiling-light',
            use_accent_color: false,
            hold_action: {
              action: 'navigate',
              navigation_path: '#lights-popup',
            },
            sub_button: {
              main: [
                {
                  name: 'Warm',
                  icon: 'mdi:weather-sunset',
                  show_icon: true,
                  show_name: false,
                  show_background: true,
                  tap_action: {
                    action: 'call-service',
                    service: 'light.turn_on',
                    target: { entity_id: 'light.living_room_main' },
                    data: { brightness_pct: 65, rgb_color: [255, 174, 82] },
                  },
                },
                {
                  name: 'All Lights',
                  icon: 'mdi:lightbulb-group',
                  show_icon: true,
                  show_name: false,
                  show_background: true,
                  tap_action: {
                    action: 'navigate',
                    navigation_path: '#lights-popup',
                  },
                },
              ],
              bottom: [
                {
                  name: 'Movie',
                  icon: 'mdi:movie-open',
                  show_icon: true,
                  show_name: true,
                  show_background: true,
                  tap_action: {
                    action: 'call-service',
                    service: 'scene.turn_on',
                    target: { entity_id: 'scene.movie_night' },
                  },
                },
                {
                  name: 'Bright',
                  icon: 'mdi:white-balance-sunny',
                  show_icon: true,
                  show_name: true,
                  show_background: true,
                  tap_action: {
                    action: 'call-service',
                    service: 'scene.turn_on',
                    target: { entity_id: 'scene.bright_day' },
                  },
                },
                {
                  entity: 'light.tv_bias_strip',
                  name: 'Bias',
                  icon: 'mdi:led-strip-variant',
                  show_icon: true,
                  show_name: true,
                  state_background: true,
                  tap_action: {
                    action: 'toggle',
                  },
                },
              ],
            },
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'switch',
            entity: 'light.tv_bias_strip',
            name: 'TV Bias Strip',
            icon: 'mdi:led-strip-variant',
            use_accent_color: false,
            hold_action: {
              action: 'navigate',
              navigation_path: '#lights-popup',
            },
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'switch',
            entity: 'switch.espresso_machine',
            name: 'Espresso Machine',
            icon: 'mdi:coffee-maker',
            use_accent_color: true,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'separator',
            name: 'Media & Comfort',
            icon: 'mdi:speaker',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'slider',
            entity: 'media_player.soundbar',
            name: 'Living Room Soundbar',
            icon: 'mdi:soundbar',
            use_accent_color: true,
            sub_button: [
              {
                entity: 'media_player.soundbar',
                name: 'Mute',
                icon: 'mdi:volume-mute',
                show_icon: true,
                show_name: false,
                show_background: true,
                tap_action: {
                  action: 'call-service',
                  service: 'media_player.volume_mute',
                  target: { entity_id: 'media_player.soundbar' },
                },
              },
              {
                entity: 'media_player.soundbar',
                name: 'Source',
                icon: 'mdi:hdmi-port',
                show_icon: true,
                show_name: false,
                show_attribute: true,
                attribute: 'source',
                show_background: true,
                tap_action: {
                  action: 'call-service',
                  service: 'media_player.select_source',
                  target: { entity_id: 'media_player.soundbar' },
                },
              },
            ],
          },
          {
            type: 'custom:bubble-card',
            card_type: 'climate',
            entity: 'climate.living_room',
            name: 'Living Room Climate',
            icon: 'mdi:thermostat',
            step: 0.5,
            sub_button: [
              {
                entity: 'climate.living_room',
                name: 'Mode',
                icon: 'mdi:fire',
                show_icon: true,
                show_state: true,
                show_background: true,
                tap_action: {
                  action: 'call-service',
                  service: 'climate.set_hvac_mode',
                  target: { entity_id: 'climate.living_room' },
                },
              },
            ],
          },
          {
            type: 'custom:bubble-card',
            card_type: 'cover',
            entity: 'cover.living_room_blinds',
            name: 'Living Room Blinds',
            icon: 'mdi:blinds-horizontal',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'select',
            entity: 'input_select.tv_ambience',
            name: 'TV Ambience',
            icon: 'mdi:television-ambient-light',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'state',
            entity: 'sensor.living_room_temperature',
            name: 'Room Temperature',
            icon: 'mdi:thermometer',
            state_content: ['state', 'last-changed'],
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'name',
            name: 'Movie Night',
            icon: 'mdi:movie-open',
            tap_action: {
              action: 'call-service',
              service: 'scene.turn_on',
              target: { entity_id: 'scene.movie_night' },
            },
          },
          // Bubble Pop-ups inside vertical-stack containers
          {
            type: 'vertical-stack',
            cards: [
              {
                type: 'custom:bubble-card',
                card_type: 'pop-up',
                hash: '#lights-popup',
                name: 'All Lights',
                icon: 'mdi:lightbulb-group',
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'slider',
                entity: 'light.living_room_main',
                name: 'Living Room Main',
                use_accent_color: false,
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'slider',
                entity: 'light.tv_bias_strip',
                name: 'TV Bias Strip',
                use_accent_color: false,
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'slider',
                entity: 'light.floor_lamp',
                name: 'Floor Lamp',
                use_accent_color: false,
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'switch',
                entity: 'light.kitchen_pendants',
                name: 'Kitchen Pendants',
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'switch',
                entity: 'light.hallway_spots',
                name: 'Hallway Spots',
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'name',
                name: 'Turn Off All Lights',
                icon: 'mdi:lightbulb-off',
                tap_action: {
                  action: 'call-service',
                  service: 'light.turn_off',
                  target: {
                    entity_id: [
                      'light.living_room_main',
                      'light.tv_bias_strip',
                      'light.floor_lamp',
                      'light.kitchen_pendants',
                      'light.hallway_spots',
                    ],
                  },
                },
              },
            ],
          },
          {
            type: 'vertical-stack',
            cards: [
              {
                type: 'custom:bubble-card',
                card_type: 'pop-up',
                hash: '#climate-popup',
                name: 'Climate',
                icon: 'mdi:thermostat',
              },
              {
                type: 'custom:bubble-card',
                card_type: 'climate',
                entity: 'climate.living_room',
                name: 'Living Room',
                step: 0.5,
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'slider',
                entity: 'fan.living_room_purifier',
                name: 'Air Purifier',
                icon: 'mdi:air-purifier',
                use_accent_color: true,
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'state',
                entity: 'sensor.living_room_temperature',
                name: 'Indoor Temp',
                state_content: ['state'],
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'state',
                entity: 'sensor.living_room_humidity',
                name: 'Humidity',
                state_content: ['state'],
              },
            ],
          },
          {
            type: 'vertical-stack',
            cards: [
              {
                type: 'custom:bubble-card',
                card_type: 'pop-up',
                hash: '#scenes-popup',
                name: 'Scenes',
                icon: 'mdi:palette',
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'name',
                name: 'Movie Night',
                icon: 'mdi:movie-open',
                tap_action: {
                  action: 'call-service',
                  service: 'scene.turn_on',
                  target: { entity_id: 'scene.movie_night' },
                },
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'name',
                name: 'Relax Evening',
                icon: 'mdi:weather-night',
                tap_action: {
                  action: 'call-service',
                  service: 'scene.turn_on',
                  target: { entity_id: 'scene.relax_evening' },
                },
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'name',
                name: 'Bright Day',
                icon: 'mdi:white-balance-sunny',
                tap_action: {
                  action: 'call-service',
                  service: 'scene.turn_on',
                  target: { entity_id: 'scene.bright_day' },
                },
              },
              {
                type: 'custom:bubble-card',
                card_type: 'button',
                button_type: 'name',
                name: 'Goodnight',
                icon: 'mdi:bed',
                tap_action: {
                  action: 'call-service',
                  service: 'scene.turn_on',
                  target: { entity_id: 'scene.goodnight' },
                },
              },
            ],
          },
        ],
      },
      {
        title: 'Whole Home',
        path: 'whole-home',
        icon: 'mdi:home',
        type: 'sections',
        sections: [
          {
            type: 'grid',
            title: 'Rooms & Quick Tiles',
            cards: [
              {
                type: 'grid',
                columns: 2,
                cards: [
                  {
                    type: 'tile',
                    entity: 'light.kitchen_pendants',
                    name: 'Kitchen',
                  },
                  {
                    type: 'tile',
                    entity: 'light.hallway_spots',
                    name: 'Hallway',
                  },
                  {
                    type: 'tile',
                    entity: 'fan.living_room_purifier',
                    name: 'Purifier',
                  },
                  {
                    type: 'tile',
                    entity: 'switch.air_diffuser',
                    name: 'Diffuser',
                  },
                ],
              },
              {
                type: 'horizontal-stack',
                cards: [
                  {
                    type: 'light',
                    entity: 'light.floor_lamp',
                    name: 'Floor Lamp',
                  },
                  {
                    type: 'button',
                    entity: 'scene.goodnight',
                    name: 'Goodnight',
                    icon: 'mdi:bed',
                    tap_action: {
                      action: 'call-service',
                      service: 'scene.turn_on',
                      target: { entity_id: 'scene.goodnight' },
                    },
                  },
                ],
              },
            ],
          },
          {
            type: 'grid',
            title: 'Controls & Overview',
            cards: [
              {
                type: 'entities',
                title: 'Quick Switches',
                entities: [
                  'switch.espresso_machine',
                  'switch.air_diffuser',
                  { entity: 'cover.bedroom_shades', name: 'Bedroom Shades' },
                  { entity: 'input_number.night_light_level', name: 'Night Light' },
                ],
              },
              {
                type: 'glance',
                title: 'At a Glance',
                columns: 3,
                entities: [
                  { entity: 'binary_sensor.front_door', name: 'Front Door' },
                  { entity: 'sensor.home_power', name: 'Power' },
                  { entity: 'sensor.outdoor_temperature', name: 'Outside' },
                ],
              },
              {
                type: 'thermostat',
                entity: 'climate.bedroom',
                name: 'Bedroom',
              },
              {
                type: 'custom:mushroom-entity-card',
                entity: 'light.bedroom_lamp',
                name: 'Bedroom Lamp',
                icon: 'mdi:lamp',
              },
              {
                type: 'custom:empty-widget',
                name: 'Unsupported Widget',
              },
            ],
          },
        ],
      },
      {
        title: 'Sensors',
        path: 'sensors',
        icon: 'mdi:thermometer',
        cards: [
          {
            type: 'custom:bubble-card',
            card_type: 'separator',
            name: 'Environment & Security',
            icon: 'mdi:chart-line',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'state',
            entity: 'sensor.home_power',
            name: 'Home Power',
            icon: 'mdi:flash',
            state_content: ['state', 'last-changed'],
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'state',
            entity: 'sensor.living_room_humidity',
            name: 'Living Room Humidity',
            icon: 'mdi:water-percent',
            show_state: true,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'state',
            entity: 'binary_sensor.front_door',
            name: 'Front Door',
            icon: 'mdi:door',
            state_content: ['state', 'last-changed'],
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'state',
            entity: 'sensor.air_quality_index',
            name: 'Air Quality',
            icon: 'mdi:air-filter',
            show_state: true,
          },
          {
            type: 'glance',
            title: 'Climate Snapshot',
            columns: 3,
            entities: [
              { entity: 'sensor.living_room_temperature', name: 'Indoor' },
              { entity: 'sensor.living_room_humidity', name: 'Humidity' },
              { entity: 'sensor.outdoor_temperature', name: 'Outdoor' },
            ],
          },
          {
            type: 'entities',
            title: 'Batteries & Devices',
            entities: [
              { entity: 'sensor.remote_battery', name: 'TV Remote' },
              { entity: 'sensor.front_door_battery', name: 'Front Door Sensor' },
              { entity: 'sensor.thermostat_battery', name: 'Thermostat' },
            ],
          },
        ],
      },
    ],
  },

  'tv-living-room': {
    title: 'Living Room TV',
    views: [
      {
        title: 'Cinema Controls',
        path: 'cinema',
        icon: 'mdi:television',
        cards: [
          {
            type: 'custom:bubble-card',
            card_type: 'separator',
            name: 'Cinema Lighting',
            icon: 'mdi:movie-open',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'slider',
            entity: 'light.living_room_main',
            name: 'Main Ceiling',
            use_accent_color: false,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'slider',
            entity: 'light.tv_bias_strip',
            name: 'TV Bias Strip',
            use_accent_color: false,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'select',
            entity: 'input_select.tv_ambience',
            name: 'Ambience Mode',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'separator',
            name: 'Audio & Shades',
            icon: 'mdi:soundbar',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'slider',
            entity: 'media_player.soundbar',
            name: 'Soundbar',
            use_accent_color: true,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'cover',
            entity: 'cover.living_room_blinds',
            name: 'Blinds',
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'name',
            name: 'Movie Night',
            icon: 'mdi:movie-open',
            tap_action: {
              action: 'call-service',
              service: 'scene.turn_on',
              target: { entity_id: 'scene.movie_night' },
            },
          },
        ],
      },
    ],
  },

  'climate-energy': {
    title: 'Climate & Energy',
    views: [
      {
        title: 'Climate',
        path: 'climate',
        icon: 'mdi:thermostat',
        cards: [
          {
            type: 'custom:bubble-card',
            card_type: 'climate',
            entity: 'climate.living_room',
            name: 'Living Room',
            step: 0.5,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'climate',
            entity: 'climate.bedroom',
            name: 'Bedroom',
            step: 0.5,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'slider',
            entity: 'fan.living_room_purifier',
            name: 'Air Purifier',
            use_accent_color: true,
          },
          {
            type: 'custom:bubble-card',
            card_type: 'cover',
            entity: 'cover.living_room_blinds',
            name: 'Living Room Blinds',
          },
        ],
      },
      {
        title: 'Energy',
        path: 'energy',
        icon: 'mdi:flash',
        cards: [
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'state',
            entity: 'sensor.home_power',
            name: 'Current Draw',
            icon: 'mdi:flash',
            state_content: ['state', 'last-changed'],
          },
          {
            type: 'custom:bubble-card',
            card_type: 'button',
            button_type: 'switch',
            entity: 'switch.espresso_machine',
            name: 'Espresso Machine',
            use_accent_color: true,
          },
          {
            type: 'glance',
            title: 'Sensors',
            columns: 2,
            entities: [
              { entity: 'sensor.outdoor_temperature', name: 'Outdoor' },
              { entity: 'sensor.living_room_humidity', name: 'Humidity' },
            ],
          },
        ],
      },
    ],
  },
};

export function createInitialFixtureEntities(): HassEntitiesMap {
  const baseTime = '2026-12-11T17:15:00.000Z';

  return {
    'light.living_room_main': {
      entity_id: 'light.living_room_main',
      state: 'on',
      attributes: {
        friendly_name: 'Living Room Main',
        brightness: 191,
        rgb_color: [255, 184, 92],
        color_temp_kelvin: 2900,
        color_mode: 'rgb',
        supported_color_modes: ['rgb', 'color_temp'],
        icon: 'mdi:ceiling-light',
      },
      last_changed: '2026-12-11T16:40:00.000Z',
      last_updated: baseTime,
    },
    'light.tv_bias_strip': {
      entity_id: 'light.tv_bias_strip',
      state: 'on',
      attributes: {
        friendly_name: 'TV Bias Strip',
        brightness: 153,
        rgb_color: [96, 178, 255],
        color_mode: 'rgb',
        supported_color_modes: ['rgb'],
        icon: 'mdi:led-strip-variant',
      },
      last_changed: '2026-12-11T16:42:00.000Z',
      last_updated: baseTime,
    },
    'light.floor_lamp': {
      entity_id: 'light.floor_lamp',
      state: 'on',
      attributes: {
        friendly_name: 'Floor Lamp',
        brightness: 128,
        rgb_color: [255, 198, 122],
        color_mode: 'rgb',
        supported_color_modes: ['rgb'],
        icon: 'mdi:floor-lamp',
      },
      last_changed: '2026-12-11T16:45:00.000Z',
      last_updated: baseTime,
    },
    'light.kitchen_pendants': {
      entity_id: 'light.kitchen_pendants',
      state: 'off',
      attributes: {
        friendly_name: 'Kitchen Pendants',
        brightness: 0,
        rgb_color: [255, 224, 176],
        supported_color_modes: ['brightness', 'color_temp'],
        icon: 'mdi:ceiling-light-multiple',
      },
      last_changed: '2026-12-11T15:10:00.000Z',
      last_updated: baseTime,
    },
    'light.hallway_spots': {
      entity_id: 'light.hallway_spots',
      state: 'off',
      attributes: {
        friendly_name: 'Hallway Spots',
        brightness: 0,
        supported_color_modes: ['brightness'],
        icon: 'mdi:track-light',
      },
      last_changed: '2026-12-11T14:20:00.000Z',
      last_updated: baseTime,
    },
    'light.bedroom_lamp': {
      entity_id: 'light.bedroom_lamp',
      state: 'off',
      attributes: {
        friendly_name: 'Bedroom Lamp',
        brightness: 0,
        rgb_color: [255, 196, 130],
        supported_color_modes: ['rgb'],
        icon: 'mdi:lamp',
      },
      last_changed: '2026-12-11T08:30:00.000Z',
      last_updated: baseTime,
    },
    'switch.espresso_machine': {
      entity_id: 'switch.espresso_machine',
      state: 'on',
      attributes: {
        friendly_name: 'Espresso Machine',
        icon: 'mdi:coffee-maker',
      },
      last_changed: '2026-12-11T16:05:00.000Z',
      last_updated: baseTime,
    },
    'switch.air_diffuser': {
      entity_id: 'switch.air_diffuser',
      state: 'off',
      attributes: {
        friendly_name: 'Air Diffuser',
        icon: 'mdi:scent',
      },
      last_changed: '2026-12-11T12:00:00.000Z',
      last_updated: baseTime,
    },
    'media_player.soundbar': {
      entity_id: 'media_player.soundbar',
      state: 'playing',
      attributes: {
        friendly_name: 'Living Room Soundbar',
        volume_level: 0.42,
        is_volume_muted: false,
        source: 'HDMI eARC',
        source_list: ['HDMI eARC', 'Optical', 'AirPlay', 'Bluetooth'],
        media_title: 'Dune: Part Two',
        app_name: 'Apple TV',
        icon: 'mdi:soundbar',
      },
      last_changed: '2026-12-11T17:00:00.000Z',
      last_updated: baseTime,
    },
    'climate.living_room': {
      entity_id: 'climate.living_room',
      state: 'heat',
      attributes: {
        friendly_name: 'Living Room Climate',
        temperature: 21.5,
        current_temperature: 21.0,
        current_humidity: 46,
        min_temp: 16,
        max_temp: 28,
        target_temp_step: 0.5,
        hvac_mode: 'heat',
        hvac_modes: ['off', 'heat', 'cool', 'auto'],
        hvac_action: 'heating',
        unit_of_measurement: '°C',
        icon: 'mdi:thermostat',
      },
      last_changed: '2026-12-11T15:30:00.000Z',
      last_updated: baseTime,
    },
    'climate.bedroom': {
      entity_id: 'climate.bedroom',
      state: 'auto',
      attributes: {
        friendly_name: 'Bedroom Climate',
        temperature: 19.5,
        current_temperature: 19.8,
        current_humidity: 48,
        min_temp: 15,
        max_temp: 26,
        target_temp_step: 0.5,
        hvac_mode: 'auto',
        hvac_modes: ['off', 'heat', 'cool', 'auto'],
        hvac_action: 'idle',
        unit_of_measurement: '°C',
        icon: 'mdi:thermostat',
      },
      last_changed: '2026-12-11T11:00:00.000Z',
      last_updated: baseTime,
    },
    'cover.living_room_blinds': {
      entity_id: 'cover.living_room_blinds',
      state: 'open',
      attributes: {
        friendly_name: 'Living Room Blinds',
        current_position: 75,
        device_class: 'blind',
        icon: 'mdi:blinds-horizontal',
      },
      last_changed: '2026-12-11T16:15:00.000Z',
      last_updated: baseTime,
    },
    'cover.bedroom_shades': {
      entity_id: 'cover.bedroom_shades',
      state: 'closed',
      attributes: {
        friendly_name: 'Bedroom Shades',
        current_position: 0,
        device_class: 'shade',
        icon: 'mdi:roller-shade',
      },
      last_changed: '2026-12-11T17:02:00.000Z',
      last_updated: baseTime,
    },
    'input_select.tv_ambience': {
      entity_id: 'input_select.tv_ambience',
      state: 'Cinema',
      attributes: {
        friendly_name: 'TV Ambience',
        options: ['Cinema', 'Relax', 'Focus', 'Bright'],
        icon: 'mdi:television-ambient-light',
      },
      last_changed: '2026-12-11T16:50:00.000Z',
      last_updated: baseTime,
    },
    'fan.living_room_purifier': {
      entity_id: 'fan.living_room_purifier',
      state: 'on',
      attributes: {
        friendly_name: 'Air Purifier',
        percentage: 40,
        percentage_step: 10,
        preset_mode: 'auto',
        preset_modes: ['auto', 'sleep', 'turbo'],
        icon: 'mdi:air-purifier',
      },
      last_changed: '2026-12-11T13:00:00.000Z',
      last_updated: baseTime,
    },
    'input_number.night_light_level': {
      entity_id: 'input_number.night_light_level',
      state: '30',
      attributes: {
        friendly_name: 'Night Light Level',
        min: 0,
        max: 100,
        step: 5,
        unit_of_measurement: '%',
        icon: 'mdi:brightness-4',
      },
      last_changed: '2026-12-11T10:00:00.000Z',
      last_updated: baseTime,
    },
    'scene.movie_night': {
      entity_id: 'scene.movie_night',
      state: '2026-12-11T16:50:00.000Z',
      attributes: {
        friendly_name: 'Movie Night',
        icon: 'mdi:movie-open',
      },
      last_changed: '2026-12-11T16:50:00.000Z',
      last_updated: baseTime,
    },
    'scene.relax_evening': {
      entity_id: 'scene.relax_evening',
      state: '2026-12-10T21:00:00.000Z',
      attributes: {
        friendly_name: 'Relax Evening',
        icon: 'mdi:weather-night',
      },
      last_changed: '2026-12-10T21:00:00.000Z',
      last_updated: baseTime,
    },
    'scene.bright_day': {
      entity_id: 'scene.bright_day',
      state: '2026-12-11T09:00:00.000Z',
      attributes: {
        friendly_name: 'Bright Day',
        icon: 'mdi:white-balance-sunny',
      },
      last_changed: '2026-12-11T09:00:00.000Z',
      last_updated: baseTime,
    },
    'scene.goodnight': {
      entity_id: 'scene.goodnight',
      state: '2026-12-10T23:30:00.000Z',
      attributes: {
        friendly_name: 'Goodnight',
        icon: 'mdi:bed',
      },
      last_changed: '2026-12-10T23:30:00.000Z',
      last_updated: baseTime,
    },
    'sensor.living_room_temperature': {
      entity_id: 'sensor.living_room_temperature',
      state: '21.4',
      attributes: {
        friendly_name: 'Living Room Temperature',
        unit_of_measurement: '°C',
        device_class: 'temperature',
        icon: 'mdi:thermometer',
      },
      last_changed: '2026-12-11T17:12:00.000Z',
      last_updated: baseTime,
    },
    'sensor.living_room_humidity': {
      entity_id: 'sensor.living_room_humidity',
      state: '46',
      attributes: {
        friendly_name: 'Living Room Humidity',
        unit_of_measurement: '%',
        device_class: 'humidity',
        icon: 'mdi:water-percent',
      },
      last_changed: '2026-12-11T17:10:00.000Z',
      last_updated: baseTime,
    },
    'sensor.outdoor_temperature': {
      entity_id: 'sensor.outdoor_temperature',
      state: '7.2',
      attributes: {
        friendly_name: 'Outdoor Temperature',
        unit_of_measurement: '°C',
        device_class: 'temperature',
        icon: 'mdi:thermometer-low',
      },
      last_changed: '2026-12-11T17:05:00.000Z',
      last_updated: baseTime,
    },
    'sensor.home_power': {
      entity_id: 'sensor.home_power',
      state: '1.42',
      attributes: {
        friendly_name: 'Home Power',
        unit_of_measurement: 'kW',
        device_class: 'power',
        icon: 'mdi:flash',
      },
      last_changed: '2026-12-11T17:14:30.000Z',
      last_updated: baseTime,
    },
    'sensor.air_quality_index': {
      entity_id: 'sensor.air_quality_index',
      state: '18',
      attributes: {
        friendly_name: 'Air Quality',
        unit_of_measurement: 'AQI',
        device_class: 'aqi',
        icon: 'mdi:air-filter',
      },
      last_changed: '2026-12-11T17:08:00.000Z',
      last_updated: baseTime,
    },
    'binary_sensor.front_door': {
      entity_id: 'binary_sensor.front_door',
      state: 'off',
      attributes: {
        friendly_name: 'Front Door',
        device_class: 'door',
        icon: 'mdi:door-closed',
      },
      last_changed: '2026-12-11T16:30:00.000Z',
      last_updated: baseTime,
    },
    'sensor.remote_battery': {
      entity_id: 'sensor.remote_battery',
      state: '84',
      attributes: {
        friendly_name: 'TV Remote Battery',
        unit_of_measurement: '%',
        device_class: 'battery',
        icon: 'mdi:battery-80',
      },
      last_changed: '2026-12-11T14:00:00.000Z',
      last_updated: baseTime,
    },
    'sensor.front_door_battery': {
      entity_id: 'sensor.front_door_battery',
      state: '62',
      attributes: {
        friendly_name: 'Front Door Sensor Battery',
        unit_of_measurement: '%',
        device_class: 'battery',
        icon: 'mdi:battery-60',
      },
      last_changed: '2026-12-11T09:15:00.000Z',
      last_updated: baseTime,
    },
    'sensor.thermostat_battery': {
      entity_id: 'sensor.thermostat_battery',
      state: '95',
      attributes: {
        friendly_name: 'Thermostat Battery',
        unit_of_measurement: '%',
        device_class: 'battery',
        icon: 'mdi:battery-90',
      },
      last_changed: '2026-12-11T06:00:00.000Z',
      last_updated: baseTime,
    },
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function asRgbTuple(value: unknown): [number, number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 3) {
    return undefined;
  }
  const r = asNumber(value[0]);
  const g = asNumber(value[1]);
  const b = asNumber(value[2]);
  if (r === undefined || g === undefined || b === undefined) {
    return undefined;
  }
  return [Math.round(clamp(r, 0, 255)), Math.round(clamp(g, 0, 255)), Math.round(clamp(b, 0, 255))];
}

function updateEntity(
  entity: HassEntityState,
  nextState: string,
  attrPatch: Record<string, unknown>,
  nowIso: string,
): HassEntityState {
  const stateChanged = nextState !== entity.state;
  return {
    ...entity,
    state: nextState,
    attributes: {
      ...entity.attributes,
      ...attrPatch,
    },
    last_changed: stateChanged ? nowIso : entity.last_changed,
    last_updated: nowIso,
  };
}

function resolveTargetIds(data?: Record<string, unknown>, targetEntityIds?: string[]): string[] {
  const ids = new Set<string>();

  if (targetEntityIds) {
    for (const id of targetEntityIds) {
      if (id.length > 0) {
        ids.add(id);
      }
    }
  }

  const dataEntityId = data?.entity_id;
  if (typeof dataEntityId === 'string' && dataEntityId.length > 0) {
    ids.add(dataEntityId);
  } else if (Array.isArray(dataEntityId)) {
    for (const item of dataEntityId) {
      if (typeof item === 'string' && item.length > 0) {
        ids.add(item);
      }
    }
  }

  return Array.from(ids);
}

function computeHvacAction(mode: string, targetTemp: number, currentTemp: number): string {
  if (mode === 'off') {
    return 'off';
  }
  if (mode === 'heat') {
    return targetTemp > currentTemp ? 'heating' : 'idle';
  }
  if (mode === 'cool') {
    return targetTemp < currentTemp ? 'cooling' : 'idle';
  }
  if (mode === 'auto' || mode === 'heat_cool') {
    if (targetTemp - currentTemp >= 0.5) {
      return 'heating';
    }
    if (currentTemp - targetTemp >= 0.5) {
      return 'cooling';
    }
  }
  return 'idle';
}

function applyLightService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const currentBrightness = asNumber(entity.attributes.brightness) ?? 0;

  if (service === 'turn_off') {
    return updateEntity(entity, 'off', { brightness: 0 }, nowIso);
  }

  if (service === 'toggle') {
    if (entity.state === 'on') {
      return updateEntity(entity, 'off', { brightness: 0 }, nowIso);
    }
    const restoredBrightness = currentBrightness > 0 ? currentBrightness : 204;
    return updateEntity(entity, 'on', { brightness: restoredBrightness }, nowIso);
  }

  if (service === 'turn_on') {
    const patch: Record<string, unknown> = {};
    const brightnessRaw = asNumber(data?.brightness);
    const brightnessPct = asNumber(data?.brightness_pct);
    const rgb = asRgbTuple(data?.rgb_color);
    const kelvin = asNumber(data?.color_temp_kelvin);

    let nextBrightness: number;
    if (brightnessRaw !== undefined) {
      nextBrightness = Math.round(clamp(brightnessRaw, 0, 255));
    } else if (brightnessPct !== undefined) {
      nextBrightness = Math.round(clamp(brightnessPct, 0, 100) * 2.55);
    } else if (entity.state === 'on' && currentBrightness > 0) {
      nextBrightness = currentBrightness;
    } else {
      nextBrightness = 204;
    }

    if (rgb) {
      patch.rgb_color = rgb;
      patch.color_mode = 'rgb';
    }
    if (kelvin !== undefined) {
      patch.color_temp_kelvin = Math.round(kelvin);
    }

    if (nextBrightness <= 0) {
      return updateEntity(entity, 'off', { ...patch, brightness: 0 }, nowIso);
    }

    return updateEntity(entity, 'on', { ...patch, brightness: nextBrightness }, nowIso);
  }

  return entity;
}

function applySwitchService(
  entity: HassEntityState,
  service: string,
  nowIso: string,
): HassEntityState {
  if (service === 'turn_on') {
    return updateEntity(entity, 'on', {}, nowIso);
  }
  if (service === 'turn_off') {
    return updateEntity(entity, 'off', {}, nowIso);
  }
  if (service === 'toggle') {
    return updateEntity(entity, entity.state === 'on' ? 'off' : 'on', {}, nowIso);
  }
  return entity;
}

function applyMediaPlayerService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const currentVolume = asNumber(entity.attributes.volume_level) ?? 0.4;
  const currentMuted = Boolean(entity.attributes.is_volume_muted);

  switch (service) {
    case 'volume_set': {
      const requested = asNumber(data?.volume_level);
      if (requested === undefined) {
        return entity;
      }
      const nextVolume = Number(clamp(requested, 0, 1).toFixed(2));
      return updateEntity(entity, entity.state, { volume_level: nextVolume }, nowIso);
    }
    case 'volume_up': {
      const nextVolume = Number(clamp(currentVolume + 0.05, 0, 1).toFixed(2));
      return updateEntity(
        entity,
        entity.state,
        { volume_level: nextVolume, is_volume_muted: false },
        nowIso,
      );
    }
    case 'volume_down': {
      const nextVolume = Number(clamp(currentVolume - 0.05, 0, 1).toFixed(2));
      return updateEntity(entity, entity.state, { volume_level: nextVolume }, nowIso);
    }
    case 'volume_mute': {
      const nextMuted =
        typeof data?.is_volume_muted === 'boolean' ? data.is_volume_muted : !currentMuted;
      return updateEntity(entity, entity.state, { is_volume_muted: nextMuted }, nowIso);
    }
    case 'select_source': {
      const sources = asStringArray(entity.attributes.source_list);
      const requestedSource = typeof data?.source === 'string' ? data.source : undefined;
      if (requestedSource !== undefined) {
        return updateEntity(entity, entity.state, { source: requestedSource }, nowIso);
      }
      if (sources.length === 0) {
        return entity;
      }
      const currentSource =
        typeof entity.attributes.source === 'string' ? entity.attributes.source : '';
      const currentIdx = sources.indexOf(currentSource);
      const nextSource = sources[(currentIdx + 1) % sources.length] ?? sources[0];
      return updateEntity(entity, entity.state, { source: nextSource }, nowIso);
    }
    case 'media_play':
      return updateEntity(entity, 'playing', {}, nowIso);
    case 'media_pause':
      return updateEntity(entity, 'paused', {}, nowIso);
    case 'media_play_pause':
      return updateEntity(entity, entity.state === 'playing' ? 'paused' : 'playing', {}, nowIso);
    case 'turn_on':
      return updateEntity(entity, 'idle', {}, nowIso);
    case 'turn_off':
      return updateEntity(entity, 'off', {}, nowIso);
    case 'toggle':
      return updateEntity(entity, entity.state === 'off' ? 'playing' : 'off', {}, nowIso);
    default:
      return entity;
  }
}

function applyCoverService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const currentPosition = asNumber(entity.attributes.current_position) ?? 0;

  switch (service) {
    case 'open_cover':
      return updateEntity(entity, 'open', { current_position: 100 }, nowIso);
    case 'close_cover':
      return updateEntity(entity, 'closed', { current_position: 0 }, nowIso);
    case 'stop_cover':
      return updateEntity(
        entity,
        currentPosition > 0 ? 'open' : 'closed',
        { current_position: currentPosition },
        nowIso,
      );
    case 'toggle':
      return currentPosition > 0 || entity.state === 'open'
        ? updateEntity(entity, 'closed', { current_position: 0 }, nowIso)
        : updateEntity(entity, 'open', { current_position: 100 }, nowIso);
    case 'set_cover_position': {
      const requested = asNumber(data?.position);
      if (requested === undefined) {
        return entity;
      }
      const nextPos = Math.round(clamp(requested, 0, 100));
      return updateEntity(
        entity,
        nextPos > 0 ? 'open' : 'closed',
        { current_position: nextPos },
        nowIso,
      );
    }
    default:
      return entity;
  }
}

function applyClimateService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const minTemp = asNumber(entity.attributes.min_temp) ?? 15;
  const maxTemp = asNumber(entity.attributes.max_temp) ?? 30;
  const currentTarget = asNumber(entity.attributes.temperature) ?? 20;
  const currentTemp = asNumber(entity.attributes.current_temperature) ?? 20;
  const modes = asStringArray(entity.attributes.hvac_modes);

  switch (service) {
    case 'set_temperature': {
      const requested = asNumber(data?.temperature);
      if (requested === undefined) {
        return entity;
      }
      const nextTemp = Number(clamp(requested, minTemp, maxTemp).toFixed(1));
      const requestedMode = typeof data?.hvac_mode === 'string' ? data.hvac_mode : entity.state;
      const nextAction = computeHvacAction(requestedMode, nextTemp, currentTemp);
      return updateEntity(
        entity,
        requestedMode,
        {
          temperature: nextTemp,
          hvac_mode: requestedMode,
          hvac_action: nextAction,
        },
        nowIso,
      );
    }
    case 'set_hvac_mode': {
      let nextMode = typeof data?.hvac_mode === 'string' ? data.hvac_mode : undefined;
      if (nextMode === undefined && modes.length > 0) {
        const idx = modes.indexOf(entity.state);
        nextMode = modes[(idx + 1) % modes.length] ?? modes[0];
      }
      if (nextMode === undefined) {
        return entity;
      }
      const nextAction = computeHvacAction(nextMode, currentTarget, currentTemp);
      return updateEntity(
        entity,
        nextMode,
        { hvac_mode: nextMode, hvac_action: nextAction },
        nowIso,
      );
    }
    case 'turn_off':
      return updateEntity(entity, 'off', { hvac_mode: 'off', hvac_action: 'off' }, nowIso);
    case 'turn_on': {
      const fallbackMode = modes.find((mode) => mode !== 'off') ?? 'heat';
      const nextMode = entity.state === 'off' ? fallbackMode : entity.state;
      const nextAction = computeHvacAction(nextMode, currentTarget, currentTemp);
      return updateEntity(
        entity,
        nextMode,
        { hvac_mode: nextMode, hvac_action: nextAction },
        nowIso,
      );
    }
    case 'toggle': {
      if (entity.state === 'off') {
        const fallbackMode = modes.find((mode) => mode !== 'off') ?? 'heat';
        const nextAction = computeHvacAction(fallbackMode, currentTarget, currentTemp);
        return updateEntity(
          entity,
          fallbackMode,
          { hvac_mode: fallbackMode, hvac_action: nextAction },
          nowIso,
        );
      }
      return updateEntity(entity, 'off', { hvac_mode: 'off', hvac_action: 'off' }, nowIso);
    }
    default:
      return entity;
  }
}

function applySelectService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const options = asStringArray(entity.attributes.options);

  switch (service) {
    case 'select_option': {
      const option = typeof data?.option === 'string' ? data.option : undefined;
      if (option === undefined) {
        return entity;
      }
      if (options.length > 0 && !options.includes(option)) {
        return entity;
      }
      return updateEntity(entity, option, {}, nowIso);
    }
    case 'select_next': {
      if (options.length === 0) {
        return entity;
      }
      const cycle = data?.cycle !== false;
      const currentIdx = options.indexOf(entity.state);
      const nextIdx =
        currentIdx === -1
          ? 0
          : cycle
            ? (currentIdx + 1) % options.length
            : Math.min(options.length - 1, currentIdx + 1);
      const nextOption = options[nextIdx];
      return nextOption ? updateEntity(entity, nextOption, {}, nowIso) : entity;
    }
    case 'select_previous': {
      if (options.length === 0) {
        return entity;
      }
      const cycle = data?.cycle !== false;
      const currentIdx = options.indexOf(entity.state);
      const prevIdx =
        currentIdx === -1
          ? 0
          : cycle
            ? (currentIdx - 1 + options.length) % options.length
            : Math.max(0, currentIdx - 1);
      const prevOption = options[prevIdx];
      return prevOption ? updateEntity(entity, prevOption, {}, nowIso) : entity;
    }
    case 'select_first': {
      const first = options[0];
      return first ? updateEntity(entity, first, {}, nowIso) : entity;
    }
    case 'select_last': {
      const last = options[options.length - 1];
      return last ? updateEntity(entity, last, {}, nowIso) : entity;
    }
    default:
      return entity;
  }
}

function applyFanService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const currentPct = asNumber(entity.attributes.percentage) ?? 0;
  const step = asNumber(entity.attributes.percentage_step) ?? 10;

  switch (service) {
    case 'turn_on': {
      const requested = asNumber(data?.percentage);
      const nextPct =
        requested !== undefined
          ? Math.round(clamp(requested, 0, 100))
          : currentPct > 0
            ? currentPct
            : 50;
      return updateEntity(entity, nextPct > 0 ? 'on' : 'off', { percentage: nextPct }, nowIso);
    }
    case 'turn_off':
      return updateEntity(entity, 'off', { percentage: 0 }, nowIso);
    case 'toggle':
      return entity.state === 'on'
        ? updateEntity(entity, 'off', { percentage: 0 }, nowIso)
        : updateEntity(entity, 'on', { percentage: currentPct > 0 ? currentPct : 50 }, nowIso);
    case 'set_percentage': {
      const requested = asNumber(data?.percentage);
      if (requested === undefined) {
        return entity;
      }
      const nextPct = Math.round(clamp(requested, 0, 100));
      return updateEntity(entity, nextPct > 0 ? 'on' : 'off', { percentage: nextPct }, nowIso);
    }
    case 'increase_speed': {
      const nextPct = Math.round(clamp(currentPct + step, 0, 100));
      return updateEntity(entity, nextPct > 0 ? 'on' : 'off', { percentage: nextPct }, nowIso);
    }
    case 'decrease_speed': {
      const nextPct = Math.round(clamp(currentPct - step, 0, 100));
      return updateEntity(entity, nextPct > 0 ? 'on' : 'off', { percentage: nextPct }, nowIso);
    }
    case 'set_preset_mode': {
      const presetMode = typeof data?.preset_mode === 'string' ? data.preset_mode : undefined;
      if (presetMode === undefined) {
        return entity;
      }
      return updateEntity(entity, entity.state, { preset_mode: presetMode }, nowIso);
    }
    default:
      return entity;
  }
}

function applyNumberService(
  entity: HassEntityState,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  const min = asNumber(entity.attributes.min) ?? 0;
  const max = asNumber(entity.attributes.max) ?? 100;
  const step = asNumber(entity.attributes.step) ?? 1;
  const current = asNumber(entity.state) ?? min;

  switch (service) {
    case 'set_value': {
      const requested = asNumber(data?.value);
      if (requested === undefined) {
        return entity;
      }
      const clamped = clamp(requested, min, max);
      return updateEntity(entity, String(clamped), {}, nowIso);
    }
    case 'increment':
      return updateEntity(entity, String(clamp(current + step, min, max)), {}, nowIso);
    case 'decrement':
      return updateEntity(entity, String(clamp(current - step, min, max)), {}, nowIso);
    default:
      return entity;
  }
}

function applyScenePreset(nextEntities: HassEntitiesMap, sceneId: string, nowIso: string): void {
  const patchEntity = (entityId: string, state: string, attrs: Record<string, unknown>): void => {
    const existing = nextEntities[entityId];
    if (existing) {
      nextEntities[entityId] = updateEntity(existing, state, attrs, nowIso);
    }
  };

  switch (sceneId) {
    case 'scene.movie_night':
      patchEntity('light.living_room_main', 'on', {
        brightness: 64,
        rgb_color: [255, 148, 64],
      });
      patchEntity('light.tv_bias_strip', 'on', {
        brightness: 115,
        rgb_color: [110, 96, 255],
      });
      patchEntity('light.floor_lamp', 'off', { brightness: 0 });
      patchEntity('light.kitchen_pendants', 'off', { brightness: 0 });
      patchEntity('cover.living_room_blinds', 'open', { current_position: 15 });
      patchEntity('input_select.tv_ambience', 'Cinema', {});
      break;
    case 'scene.relax_evening':
      patchEntity('light.living_room_main', 'on', {
        brightness: 140,
        rgb_color: [255, 180, 96],
      });
      patchEntity('light.floor_lamp', 'on', {
        brightness: 166,
        rgb_color: [255, 190, 110],
      });
      patchEntity('light.tv_bias_strip', 'on', {
        brightness: 90,
        rgb_color: [80, 210, 195],
      });
      patchEntity('input_select.tv_ambience', 'Relax', {});
      break;
    case 'scene.bright_day':
      patchEntity('light.living_room_main', 'on', {
        brightness: 255,
        rgb_color: [255, 244, 224],
      });
      patchEntity('light.kitchen_pendants', 'on', { brightness: 230 });
      patchEntity('cover.living_room_blinds', 'open', { current_position: 100 });
      patchEntity('input_select.tv_ambience', 'Bright', {});
      break;
    case 'scene.goodnight':
      patchEntity('light.living_room_main', 'off', { brightness: 0 });
      patchEntity('light.tv_bias_strip', 'off', { brightness: 0 });
      patchEntity('light.floor_lamp', 'off', { brightness: 0 });
      patchEntity('light.kitchen_pendants', 'off', { brightness: 0 });
      patchEntity('light.hallway_spots', 'off', { brightness: 0 });
      patchEntity('light.bedroom_lamp', 'off', { brightness: 0 });
      patchEntity('switch.espresso_machine', 'off', {});
      patchEntity('cover.living_room_blinds', 'closed', { current_position: 0 });
      patchEntity('cover.bedroom_shades', 'closed', { current_position: 0 });
      patchEntity('media_player.soundbar', 'paused', {});
      break;
    default:
      break;
  }
}

function applySingleEntityService(
  entity: HassEntityState,
  effectiveDomain: string,
  service: string,
  data: Record<string, unknown> | undefined,
  nowIso: string,
): HassEntityState {
  switch (effectiveDomain) {
    case 'light':
      return applyLightService(entity, service, data, nowIso);
    case 'switch':
    case 'input_boolean':
      return applySwitchService(entity, service, nowIso);
    case 'media_player':
      return applyMediaPlayerService(entity, service, data, nowIso);
    case 'cover':
      return applyCoverService(entity, service, data, nowIso);
    case 'climate':
      return applyClimateService(entity, service, data, nowIso);
    case 'select':
    case 'input_select':
      return applySelectService(entity, service, data, nowIso);
    case 'fan':
      return applyFanService(entity, service, data, nowIso);
    case 'number':
    case 'input_number':
      return applyNumberService(entity, service, data, nowIso);
    default:
      return entity;
  }
}

/**
 * Pure, immutable state transition simulator for offline fixture mode.
 * Applies a Home Assistant service call to the fixture entity map and returns
 * the updated map immediately.
 */
export function applyFixtureServiceCall(
  entities: HassEntitiesMap,
  domain: string,
  service: string,
  data?: Record<string, unknown>,
  targetEntityIds?: string[],
): HassEntitiesMap {
  const targets = resolveTargetIds(data, targetEntityIds);
  if (targets.length === 0) {
    return entities;
  }

  const nowIso = new Date().toISOString();
  const nextEntities: HassEntitiesMap = { ...entities };

  for (const entityId of targets) {
    const existing = nextEntities[entityId];
    if (!existing) {
      continue;
    }

    const entityDomain = entityId.split('.')[0] ?? '';
    const effectiveDomain = domain === 'homeassistant' ? entityDomain : domain;

    if (effectiveDomain === 'scene' && service === 'turn_on') {
      nextEntities[entityId] = updateEntity(existing, nowIso, {}, nowIso);
      applyScenePreset(nextEntities, entityId, nowIso);
      continue;
    }

    nextEntities[entityId] = applySingleEntityService(
      existing,
      effectiveDomain,
      service,
      data,
      nowIso,
    );
  }

  return nextEntities;
}
