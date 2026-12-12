import { Show } from 'solid-js';
import type { PairingStatus } from '../types/service';
import { QrCode } from './QrCode';

export interface PairingViewProps {
  status: PairingStatus;
  showFixture: boolean;
  focusedId: string | null;
}

function phaseLabel(phase: PairingStatus['phase']): string {
  switch (phase) {
    case 'waiting_for_phone':
      return 'Scan the code with a phone on the same network.';
    case 'awaiting_oauth':
      return 'Sign in to Home Assistant on your phone.';
    case 'selecting_dashboard':
      return 'Choose a dashboard on your phone.';
    case 'paired':
      return 'Connected. Loading your dashboard…';
    case 'expired':
      return 'Pairing expired. Generate a new code.';
    case 'error':
      return 'Pairing failed. Generate a new code.';
    default:
      return 'Preparing QR code…';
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
        >
          {props.status.phase === 'expired' || props.status.phase === 'error'
            ? 'Generate new code'
            : 'Refresh QR code'}
        </button>

        <Show when={props.showFixture}>
          <button
            type="button"
            class={`secondary-btn ${props.focusedId === 'pairing:fixture' ? 'is-focused' : ''}`}
            data-focus-id="pairing:fixture"
          >
            Load Offline Demo
          </button>
        </Show>
      </div>
    </div>
  );
}
