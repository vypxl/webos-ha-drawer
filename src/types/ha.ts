export type HassEntityState = {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
};

export type HassEntitiesMap = Record<string, HassEntityState>;

export interface LovelaceDashboardMeta {
  id?: string;
  url_path: string | null;
  title: string;
  icon?: string;
  mode?: string;
  require_admin?: boolean;
  show_in_sidebar?: boolean;
}

export interface LovelaceActionConfig {
  action: 'toggle' | 'more-info' | 'call-service' | 'perform-action' | 'navigate' | 'url' | 'none';
  confirmation?:
    | boolean
    | { text?: string; title?: string; confirm_text?: string; dismiss_text?: string };
  navigation_path?: string;
  url_path?: string;
  service?: string;
  perform_action?: string;
  service_data?: Record<string, unknown>;
  data?: Record<string, unknown>;
  target?: {
    entity_id?: string | string[];
    area_id?: string | string[];
    device_id?: string | string[];
  };
}

export interface BubbleSubButtonConfig {
  name?: string;
  entity?: string;
  icon?: string;
  show_name?: boolean;
  show_icon?: boolean;
  show_state?: boolean;
  show_attribute?: boolean;
  attribute?: string;
  show_background?: boolean;
  state_background?: boolean;
  tap_action?: LovelaceActionConfig;
  hold_action?: LovelaceActionConfig;
  double_tap_action?: LovelaceActionConfig;
  content_layout?: string;
}

export type BubbleSubButtonField =
  | BubbleSubButtonConfig[]
  | {
      main?: BubbleSubButtonConfig[];
      bottom?: BubbleSubButtonConfig[];
    };

export interface RawLovelaceCardConfig {
  type?: string;
  entity?: string;
  entities?: Array<
    string | { entity: string; name?: string; icon?: string; tap_action?: LovelaceActionConfig }
  >;
  name?: string;
  title?: string;
  icon?: string;
  show_name?: boolean;
  show_icon?: boolean;
  show_state?: boolean;
  show_attribute?: boolean;
  attribute?: string;
  state_content?: string | string[];
  tap_action?: LovelaceActionConfig;
  hold_action?: LovelaceActionConfig;
  // Bubble Card specific
  card_type?:
    | 'button'
    | 'separator'
    | 'pop-up'
    | 'horizontal-buttons-stack'
    | 'climate'
    | 'cover'
    | 'select'
    | 'media-player'
    | string;
  button_type?: 'switch' | 'slider' | 'state' | 'name' | string;
  use_accent_color?: boolean;
  sub_button?: BubbleSubButtonField;
  hash?: string;
  button_action?: {
    tap_action?: LovelaceActionConfig;
    hold_action?: LovelaceActionConfig;
  };
  min_value?: number;
  max_value?: number;
  step?: number;
  // Container fields
  cards?: RawLovelaceCardConfig[];
  columns?: number;
  square?: boolean;
  // Arbitrary extra Bubble Card fields (e.g. 1_link, 1_name, 1_icon, 1_entity)
  [key: string]: unknown;
}

export interface RawLovelaceSectionConfig {
  type?: string;
  title?: string;
  cards?: RawLovelaceCardConfig[];
  column_span?: number;
}

export interface RawLovelaceViewConfig {
  title?: string;
  path?: string;
  icon?: string;
  type?: string;
  cards?: RawLovelaceCardConfig[];
  sections?: RawLovelaceSectionConfig[];
}

export interface RawLovelaceConfig {
  title?: string;
  views?: RawLovelaceViewConfig[];
}

// Normalized AST consumed by UI renderers
export interface NormalizedSubButton {
  id: string;
  group: 'main' | 'bottom';
  entity?: string;
  name?: string;
  icon?: string;
  showName: boolean;
  showIcon: boolean;
  showState: boolean;
  showAttribute: boolean;
  attribute?: string;
  showBackground: boolean;
  stateBackground: boolean;
  tapAction?: LovelaceActionConfig;
  holdAction?: LovelaceActionConfig;
}

export interface HorizontalButtonStackItem {
  id: string;
  link?: string;
  name?: string;
  icon?: string;
  entity?: string;
}

export type NormalizedCard =
  | {
      kind: 'container';
      containerType: 'vertical-stack' | 'horizontal-stack' | 'grid' | 'section';
      id: string;
      title?: string;
      columns?: number;
      cards: NormalizedCard[];
    }
  | {
      kind: 'bubble-button';
      id: string;
      buttonType: 'switch' | 'slider' | 'state' | 'name';
      entity?: string;
      name?: string;
      icon?: string;
      showName: boolean;
      showIcon: boolean;
      useAccentColor: boolean;
      stateContent?: string[];
      showState: boolean;
      showAttribute: boolean;
      attribute?: string;
      minValue?: number;
      maxValue?: number;
      step?: number;
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
      subButtons: NormalizedSubButton[];
    }
  | {
      kind: 'bubble-separator';
      id: string;
      name?: string;
      icon?: string;
      subButtons: NormalizedSubButton[];
    }
  | {
      kind: 'bubble-climate';
      id: string;
      entity: string;
      name?: string;
      icon?: string;
      showName: boolean;
      showIcon: boolean;
      step?: number;
      subButtons: NormalizedSubButton[];
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }
  | {
      kind: 'bubble-cover';
      id: string;
      entity: string;
      name?: string;
      icon?: string;
      showName: boolean;
      showIcon: boolean;
      subButtons: NormalizedSubButton[];
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }
  | {
      kind: 'bubble-select';
      id: string;
      entity: string;
      name?: string;
      icon?: string;
      showName: boolean;
      showIcon: boolean;
      subButtons: NormalizedSubButton[];
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }
  | {
      kind: 'bubble-horizontal-buttons-stack';
      id: string;
      items: HorizontalButtonStackItem[];
    }
  | {
      kind: 'ha-tile';
      id: string;
      entity: string;
      name?: string;
      icon?: string;
      showState: boolean;
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }
  | {
      kind: 'ha-light';
      id: string;
      entity: string;
      name?: string;
      icon?: string;
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }
  | {
      kind: 'ha-button';
      id: string;
      entity?: string;
      name?: string;
      icon?: string;
      showName: boolean;
      showIcon: boolean;
      tapAction?: LovelaceActionConfig;
      holdAction?: LovelaceActionConfig;
    }
  | {
      kind: 'ha-entities';
      id: string;
      title?: string;
      entities: Array<{
        id: string;
        entity: string;
        name?: string;
        icon?: string;
        tapAction?: LovelaceActionConfig;
      }>;
    }
  | {
      kind: 'ha-glance';
      id: string;
      title?: string;
      columns?: number;
      entities: Array<{
        id: string;
        entity: string;
        name?: string;
        icon?: string;
        tapAction?: LovelaceActionConfig;
      }>;
    }
  | {
      kind: 'ha-thermostat';
      id: string;
      entity: string;
      name?: string;
    };

export interface NormalizedPopup {
  hash: string;
  name?: string;
  icon?: string;
  entity?: string;
  cards: NormalizedCard[];
  subButtons: NormalizedSubButton[];
}

export interface NormalizedView {
  id: string;
  title: string;
  path?: string;
  icon?: string;
  cards: NormalizedCard[];
}

export interface ParsedDashboard {
  title: string;
  views: NormalizedView[];
  popups: Record<string, NormalizedPopup>;
  entityIds: string[];
}
