import { For, Show } from 'solid-js';
import type { LovelaceDashboardMeta } from '../types/ha';
import type { DrawerSettings, IdleTimeoutSeconds } from '../types/service';

export interface SettingsViewProps {
  settings: DrawerSettings;
  dashboards: LovelaceDashboardMeta[];
  haUrl?: string;
  fixtureMode: boolean;
  focusedId: string | null;
  onFocusItem: (id: string) => void;
  onSelectDashboard: (urlPath: string | null) => void;
  onSelectIdleTimeout: (seconds: IdleTimeoutSeconds) => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onBack: () => void;
}

const TIMEOUT_OPTIONS: Array<{ seconds: IdleTimeoutSeconds; label: string }> = [
  { seconds: 0, label: 'Off' },
  { seconds: 30, label: '30 s' },
  { seconds: 60, label: '60 s' },
  { seconds: 120, label: '120 s' },
];

export function SettingsView(props: SettingsViewProps) {
  return (
    <div class="ha-vstack" data-testid="settings-view">
      <div class="subview-header">
        <button
          type="button"
          class={`back-chip ${props.focusedId === 'settings:back' ? 'is-focused' : ''}`}
          data-focus-id="settings:back"
          onClick={() => props.onBack()}
          onMouseEnter={() => props.onFocusItem('settings:back')}
        >
          ← Back
        </button>
        <div class="drawer-title">Settings</div>
      </div>

      <div class="settings-group">
        <div class="settings-label">Dashboard</div>
        <For each={props.dashboards}>
          {(dash, index) => {
            const id = () => `settings:dash:${index()}`;
            const isSelected = () => (props.settings.dashboardUrlPath ?? null) === dash.url_path;
            return (
              <button
                type="button"
                class={`settings-option ${isSelected() ? 'settings-option--selected' : ''} ${props.focusedId === id() ? 'is-focused' : ''}`}
                data-focus-id={id()}
                onClick={() => props.onSelectDashboard(dash.url_path)}
                onMouseEnter={() => props.onFocusItem(id())}
              >
                <span>{dash.title}</span>
                <span>{isSelected() ? 'Active' : (dash.url_path ?? 'default')}</span>
              </button>
            );
          }}
        </For>
      </div>

      <div class="settings-group">
        <div class="settings-label">Idle Auto-Close</div>
        <div class="timeout-grid">
          <For each={TIMEOUT_OPTIONS}>
            {(opt) => {
              const id = `settings:idle:${opt.seconds}`;
              const isSelected = () => props.settings.idleTimeoutSeconds === opt.seconds;
              return (
                <button
                  type="button"
                  class={`timeout-pill ${isSelected() ? 'timeout-pill--selected' : ''} ${props.focusedId === id ? 'is-focused' : ''}`}
                  data-focus-id={id}
                  onClick={() => props.onSelectIdleTimeout(opt.seconds)}
                  onMouseEnter={() => props.onFocusItem(id)}
                >
                  {opt.label}
                </button>
              );
            }}
          </For>
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-label">Connection</div>
        <Show when={props.haUrl}>
          {(url) => <div class="footer-hint">Home Assistant: {url()}</div>}
        </Show>
        <Show when={props.fixtureMode}>
          <div class="footer-hint">Offline fixture mode active</div>
        </Show>

        <button
          type="button"
          class={`settings-option ${props.focusedId === 'settings:reconnect' ? 'is-focused' : ''}`}
          data-focus-id="settings:reconnect"
          onClick={() => props.onReconnect()}
          onMouseEnter={() => props.onFocusItem('settings:reconnect')}
        >
          <span>Reconnect / Re-pair</span>
          <span>QR</span>
        </button>

        <button
          type="button"
          class={`settings-option settings-option--danger ${props.focusedId === 'settings:disconnect' ? 'is-focused' : ''}`}
          data-focus-id="settings:disconnect"
          onClick={() => props.onDisconnect()}
          onMouseEnter={() => props.onFocusItem('settings:disconnect')}
        >
          <span>Disconnect &amp; Revoke Token</span>
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}
