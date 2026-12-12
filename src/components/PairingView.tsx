import { Show } from 'solid-js';
import type { PairingStatus } from '../types/service';
import { QrCode } from './QrCode';

export interface PairingViewProps {
  status: PairingStatus;
  focusedId: string | null;
  onRetry: () => void;
  onFocusItem: (id: string) => void;
  onUseFixture?: () => void;
}

function phaseLabel(phase: PairingStatus['phase']): string {
  switch (phase) {
    case 'waiting_for_phone':
      return 'Scan the QR code with your phone on the same Wi-Fi network.';
    case 'awaiting_oauth':
      return 'Sign in to Home Assistant on your phone to authorize this TV.';
    case 'selecting_dashboard':
      return 'Choose a Home Assistant dashboard on your phone.';
    case 'paired':
      return 'Connected! Loading your Home Assistant dashboard…';
    case 'expired':
      return 'Pairing session expired for security. Start a fresh code below.';
    case 'error':
      return 'Pairing hit an error. Try starting a new pairing session.';
    default:
      return 'Starting local pairing server…';
  }
}

export function PairingView(props: PairingViewProps) {
  return (
    <div class="pairing-panel" data-testid="pairing-view">
      <h2 class="pairing-heading">Connect Home Assistant</h2>
      <p class="pairing-copy">{props.status.error || phaseLabel(props.status.phase)}</p>

      <Show when={props.status.phase !== 'expired' ? props.status.pairUrl : undefined}>
        {(pairUrl) => (
          <>
            <div class="pairing-qr-frame">
              <QrCode value={pairUrl()} size={248} />
            </div>
            <div class="pairing-url">{pairUrl()}</div>
          </>
        )}
      </Show>

      <div class="pairing-actions">
        <button
          type="button"
          class={`primary-btn ${props.focusedId === 'pairing:retry' ? 'is-focused' : ''}`}
          data-focus-id="pairing:retry"
          onClick={() => props.onRetry()}
          onMouseEnter={() => props.onFocusItem('pairing:retry')}
        >
          {props.status.phase === 'expired' || props.status.phase === 'error'
            ? 'Generate New QR Code'
            : 'Refresh QR Code'}
        </button>

        <Show when={props.onUseFixture}>
          {(useFixture) => (
            <button
              type="button"
              class={`secondary-btn ${props.focusedId === 'pairing:fixture' ? 'is-focused' : ''}`}
              data-focus-id="pairing:fixture"
              onClick={() => useFixture()()}
              onMouseEnter={() => props.onFocusItem('pairing:fixture')}
            >
              Load Offline Demo
            </button>
          )}
        </Show>
      </div>
    </div>
  );
}
