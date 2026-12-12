import { For, Show } from 'solid-js';
import type { LovelaceDashboardMeta } from '../types/ha';
import { type DrawerSettings, TIMEOUT_VALUES } from '../types/service';

export interface SettingsViewProps {
  settings: DrawerSettings;
  dashboards: LovelaceDashboardMeta[];
  haUrl?: string;
  fixtureMode: boolean;
  focusedId: string | null;
}

export function SettingsView(props: SettingsViewProps) {
  return (
    <div class="ha-vstack" data-testid="settings-view">
      <div class="subview-header">
        <button
          type="button"
          class={`back-chip ${props.focusedId === 'settings:back' ? 'is-focused' : ''}`}
          data-focus-id="settings:back"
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
          <For each={TIMEOUT_VALUES}>
            {(seconds) => {
              const id = `settings:idle:${seconds}`;
              const isSelected = () => props.settings.idleTimeoutSeconds === seconds;
              return (
                <button
                  type="button"
                  class={`timeout-pill ${isSelected() ? 'timeout-pill--selected' : ''} ${props.focusedId === id ? 'is-focused' : ''}`}
                  data-focus-id={id}
                >
                  {seconds ? seconds + ' s' : 'Off'}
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
        >
          <span>Reconnect / Re-pair</span>
          <span>QR</span>
        </button>

        <button
          type="button"
          class={`settings-option settings-option--danger ${props.focusedId === 'settings:disconnect' ? 'is-focused' : ''}`}
          data-focus-id="settings:disconnect"
        >
          <span>Disconnect &amp; Revoke Token</span>
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}
