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

async function showCards(cards: object[], added: object = {}) {
  const root = mount();
  await settle();
  const socket = FakeSocket.latest;
  socket.authenticate();
  socket.result('lovelace/config', { views: [{ cards }] });
  await settle();
  const id = socket.result('subscribe_entities', null);
  socket.receive({ id, type: 'event', event: { a: added } });
  await settle();
  const calls = () => socket.sent.filter((cmd) => cmd.type === 'call_service');
  return { root, socket, id, calls };
}

function press(key: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  window.dispatchEvent(new KeyboardEvent('keyup', { key }));
  flush();
}

it('adjusts a slider once, preserves it across sensor events and sends on Back', async () => {
  const { root, socket, id, calls } = await showCards(
    [
      { type: 'custom:bubble-card', card_type: 'button', button_type: 'slider', entity: 'light.a' },
      { type: 'tile', entity: 'sensor.b' },
    ],
    { 'light.a': { s: 'on', a: { brightness: 51 } }, 'sensor.b': { s: '1' } },
  );
  const button = root.querySelector<HTMLButtonElement>('.bubble-card')!;
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 40));
  const click = { bubbles: true, buttons: 1, clientX: 60 };
  button.dispatchEvent(new MouseEvent('mousedown', click));
  button.dispatchEvent(new MouseEvent('click', click));
  await settle();
  expect(calls()).toHaveLength(0);
  expect(root.querySelector('.bubble-value-pill')?.textContent).toBe('60%');
  socket.receive({ type: 'event', id, event: { c: { 'sensor.b': { '+': { s: '2' } } } } });
  await settle();
  expect(root.querySelector('.bubble-value-pill')?.textContent).toBe('60%');
  expect(root.textContent).toContain('2');
  const close = vi.spyOn(window, 'close').mockImplementation(() => {});
  press('Escape');
  expect(close).toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(calls()).toHaveLength(1);
  expect(calls()[0]).toMatchObject({ service: 'turn_on', service_data: { brightness_pct: 60 } });
});

it('accumulates fast climate changes before the first server response', async () => {
  const { root, calls } = await showCards([{ type: 'thermostat', entity: 'climate.room' }], {
    'climate.room': { s: 'heat', a: { temperature: 20, target_temp_step: 0.5 } },
  });
  press('PageUp');
  press('PageUp');
  press('PageUp');
  expect(root.textContent).toContain('21.5°');
  await vi.advanceTimersByTimeAsync(125);
  expect(calls()).toHaveLength(1);
  expect(calls()[0]?.service_data).toEqual({ temperature: 21.5 });
});

it('defaults protected actions to Cancel and sends only after explicit approval', async () => {
  const { root, calls } = await showCards(
    [{ type: 'tile', entity: 'lock.front', tap_action: { action: 'toggle', confirmation: true } }],
    { 'lock.front': { s: 'locked' } },
  );
  press('Enter');
  await settle();
  expect(root.querySelector('[role=alertdialog]')).toBeTruthy();
  press('Enter');
  await settle();
  expect(calls()).toHaveLength(0);
  press('Enter');
  await settle();
  press('ArrowRight');
  press('Enter');
  await settle();
  expect(calls()).toHaveLength(1);
  expect(calls()[0]?.service).toBe('unlock');
});

it.each(['grid', 'horizontal-stack'])(
  'reaches both sub-buttons in a %s using only the remote',
  async (type) => {
    const { root, calls } = await showCards([
      {
        type,
        cards: ['a', 'b'].map((id) => ({
          type: 'custom:bubble-card',
          card_type: 'button',
          entity: 'light.' + id,
          sub_button: [{ entity: 'switch.' + id }],
        })),
      },
    ]);
    press('ArrowRight');
    press('ArrowDown');
    expect(root.querySelector('.is-focused')).toBe(root.querySelectorAll('.sub-chip')[1]);
    press('Enter');
    press('ArrowLeft');
    press('Enter');
    expect(calls()).toMatchObject([
      { target: { entity_id: 'switch.b' } },
      { target: { entity_id: 'switch.a' } },
    ]);
  },
);

it.each(['cover', 'select'])('uses configured tap and hold actions for Bubble %s', async (type) => {
  const { root, calls } = await showCards([
    {
      type: 'custom:bubble-card',
      card_type: type,
      entity: type + '.a',
      tap_action: { action: 'perform-action', perform_action: 'script.tap' },
      hold_action: { action: 'perform-action', perform_action: 'script.hold' },
    },
  ]);
  root.querySelector<HTMLElement>('button.is-focused')!.click();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await vi.advanceTimersByTimeAsync(600);
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
  expect(calls().map((c) => c.service)).toEqual(['tap', 'hold']);
});

it('loads the selected dashboard and leaves the previous subscription behind', async () => {
  const save = vi.spyOn(serviceBridge, 'saveDashboard').mockResolvedValue({
    dashboardUrlPath: 'other',
    idleTimeoutSeconds: 0,
  });
  const { root, socket, id } = await showCards([{ type: 'tile', entity: 'light.old' }]);
  socket.result('lovelace/dashboards/list', [{ title: 'Other', url_path: 'other' }]);
  await settle();
  root.querySelector<HTMLButtonElement>('[data-focus-id="footer:gear"]')!.click();
  await settle();
  root.querySelector<HTMLButtonElement>('[data-focus-id="settings:dash:1"]')!.click();
  await settle();
  expect(save).toHaveBeenCalledWith('other');
  expect(socket.sent).toContainEqual(
    expect.objectContaining({ type: 'unsubscribe_events', subscription: id }),
  );
  expect(socket.sent).toContainEqual(
    expect.objectContaining({ type: 'lovelace/config', url_path: 'other' }),
  );
  socket.result('lovelace/config', {
    views: [{ cards: [{ type: 'tile', entity: 'light.new', name: 'New lamp' }] }],
  });
  await settle();
  socket.result('subscribe_entities', null);
  await settle();
  expect(root.querySelector('.bubble-name')?.textContent).toBe('New lamp');
  expect(root.querySelector('[data-testid=settings-view]')).toBeNull();
});
