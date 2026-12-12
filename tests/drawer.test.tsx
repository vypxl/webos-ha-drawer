import { afterEach, expect, it, vi } from 'vitest';
import { render } from '@solidjs/web';
import { flush } from 'solid-js';
import { App } from '../src/App';
import { serviceBridge } from '../src/bridge/service-bridge';
import { FakeSocket } from './fake-socket';

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

function mount() {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('webOS', { service: { request: vi.fn() } });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(serviceBridge, 'getAuth').mockResolvedValue({
    configured: true,
    haUrl: 'http://ha.invalid',
    accessToken: 'test',
    settings: { dashboardUrlPath: 'tv', idleTimeoutSeconds: 0 },
  });
  const root = document.createElement('div');
  document.body.append(root);
  dispose = render(() => <App />, root);
  flush();
  return root;
}

async function settle() {
  await vi.advanceTimersByTimeAsync(0);
  flush();
}

it('leaves settings reachable when the saved dashboard no longer exists', async () => {
  const root = mount();
  await settle();
  const socket = FakeSocket.latest;
  socket.authenticate();
  socket.result('lovelace/config', null, false);
  await settle();
  expect(root.querySelector('[role=alert]')?.textContent).toContain('denied');
  root.querySelector<HTMLButtonElement>('[data-focus-id="footer:gear"]')!.click();
  await settle();
  expect(root.querySelector('[data-testid=settings-view]')).toBeTruthy();
});
