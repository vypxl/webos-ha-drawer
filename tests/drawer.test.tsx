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
  localStorage.clear();
});

function mount(path = 'tv') {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('webOS', { service: { request: vi.fn() } });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(serviceBridge, 'getAuth').mockResolvedValue({
    configured: true,
    haUrl: 'http://ha.invalid',
    accessToken: 'test',
    settings: { dashboardUrlPath: path, idleTimeoutSeconds: 0 },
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
  root.querySelector<HTMLButtonElement>('[data-focus-id="header:gear"]')!.click();
  await settle();
  expect(root.querySelector('[data-testid=settings-view]')).toBeTruthy();
});

async function showCards(cards: object[], added: object = {}) {
  return showViews([{ cards }], added);
}

async function showViews(views: object[], added: object = {}) {
  const root = mount();
  await settle();
  const socket = FakeSocket.latest;
  socket.authenticate();
  socket.result('lovelace/config', { views });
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

function reopen(path = 'tv') {
  window.dispatchEvent(new Event('pagehide'));
  dispose?.();
  document.body.replaceChildren();
  return mount(path);
}

it.each([true, false])(
  'shows the last tab before authentication and refreshes in place (event first=%s)',
  async (eventFirst) => {
    const views = [
      { title: 'First', cards: [{ type: 'tile', entity: 'light.a' }] },
      {
        title: 'Bedroom',
        path: 'bed',
        cards: [
          {
            type: 'light',
            entity: 'light.b',
            tap_action: { action: 'toggle', data: { code: 'secret-code' } },
          },
          { type: 'tile', entity: 'sensor.old' },
        ],
      },
    ];
    const { socket: old, id } = await showViews(views, {
      'light.b': {
        s: 'on',
        a: { brightness: 51, friendly_name: 'Lamp', access_token: 'secret-token' },
      },
      'sensor.old': { s: '42' },
    });
    press('ArrowRight');
    old.receive({
      type: 'event',
      id,
      event: { c: { 'light.b': { '+': { a: { brightness: 102 } } } } },
    });
    await settle();
    const root = reopen();
    expect(FakeSocket.latest).toBe(old);
    expect(root.textContent).not.toContain('Connecting');
    expect(root.querySelector('[aria-selected=true]')?.textContent).toBe('Bedroom');
    expect(root.querySelector('.bubble-value-pill')?.textContent).toBe('40%');
    expect(root.querySelector('.drawer-badge')?.textContent).toBe('Syncing');
    expect(JSON.stringify(localStorage)).not.toMatch(/secret-|accessToken/);
    await settle();
    const socket = FakeSocket.latest;
    socket.authenticate();
    socket.result('lovelace/config', { views });
    await settle();
    press('ArrowDown');
    press('ArrowRight');
    press('Enter');
    await vi.advanceTimersByTimeAsync(200);
    expect(socket.sent.some((cmd) => cmd.type === 'call_service')).toBe(false);
    expect(root.querySelector('.bubble-value-pill')?.textContent).toBe('40%');
    const subscription = socket.sent.find((cmd) => cmd.type === 'subscribe_entities')!;
    const report = () =>
      socket.receive({
        type: 'event',
        id: subscription.id,
        event: { a: { 'light.b': { s: 'on', a: { brightness: 153, friendly_name: 'New lamp' } } } },
      });
    const accept = () => socket.result('subscribe_entities', null);
    if (eventFirst) report();
    else accept();
    await settle();
    expect(root.querySelector('.bubble-value-pill')?.textContent).toBe('40%');
    if (eventFirst) accept();
    else report();
    await settle();
    expect(root.querySelector('.drawer-badge')).toBeNull();
    expect(root.querySelector('.is-focused .bubble-name')?.textContent).toBe('New lamp');
    expect(root.querySelector('.bubble-value-pill')?.textContent).toBe('60%');
    expect(root.textContent).not.toContain('42');
    press('Enter');
    expect(socket.sent.filter((cmd) => cmd.type === 'call_service')).toHaveLength(1);
  },
);

it('drops a mismatched preview as soon as the saved dashboard path is known', async () => {
  await showCards([{ type: 'tile', entity: 'light.a', name: 'Old lamp' }]);
  const root = reopen('different');
  expect(root.textContent).toContain('Old lamp');
  await settle();
  expect(root.textContent).not.toContain('Old lamp');
  expect(localStorage.length).toBe(0);
});

it('keeps the preview through a dropped connection and replaces it with the fresh layout', async () => {
  await showCards([{ type: 'tile', entity: 'light.a', name: 'Old lamp' }]);
  const root = reopen();
  await settle();
  const socket = FakeSocket.latest;
  socket.authenticate();
  socket.result('lovelace/config', { views: [{ cards: [{ type: 'light', entity: 'light.b' }] }] });
  await settle();
  socket.result('subscribe_entities', null);
  await settle();
  socket.close();
  await vi.advanceTimersByTimeAsync(1600);
  flush();
  expect(root.textContent).toContain('Old lamp');
  const retry = FakeSocket.latest;
  retry.authenticate();
  retry.result('lovelace/config', {
    views: [{ cards: [{ type: 'button', name: 'Replacement' }] }],
  });
  await settle();
  expect(root.textContent).toContain('Replacement');
  expect(root.textContent).not.toContain('Old lamp');
});

it('evicts a preview if the server rejects the dashboard', async () => {
  await showCards([{ type: 'tile', entity: 'light.a', name: 'Old lamp' }]);
  const root = reopen();
  await settle();
  FakeSocket.latest.authenticate();
  FakeSocket.latest.result('lovelace/config', null, false);
  await settle();
  expect(root.textContent).not.toContain('Old lamp');
  expect(root.querySelector('[role=alert]')?.textContent).toContain('denied');
  expect(localStorage.length).toBe(0);
});

it('falls back to live loading when the preview is corrupt or storage is unavailable', async () => {
  await showCards([{ type: 'tile', entity: 'light.a' }]);
  await vi.advanceTimersByTimeAsync(10);
  localStorage.setItem(localStorage.key(0)!, '{broken');
  expect(reopen().textContent).toContain('Connecting');
  expect(localStorage.length).toBe(0);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const root = reopen();
  await settle();
  FakeSocket.latest.authenticate();
  FakeSocket.latest.result('lovelace/config', {
    views: [{ cards: [{ type: 'button', name: 'Scene' }] }],
  });
  await vi.advanceTimersByTimeAsync(10);
  flush();
  expect(root.textContent).toContain('Scene');
});

it('clears the dashboard preview on sign-out and cancels pending writes', async () => {
  vi.spyOn(serviceBridge, 'disconnect').mockResolvedValue({ ok: true });
  vi.spyOn(serviceBridge, 'startPairing').mockResolvedValue({ active: false, phase: 'idle' });
  const { root, socket, id } = await showCards([{ type: 'tile', entity: 'light.a' }]);
  await vi.advanceTimersByTimeAsync(10);
  expect(localStorage.length).toBe(1);
  socket.receive({ type: 'event', id, event: { a: { 'light.a': { s: 'on' } } } });
  press('ArrowUp');
  press('Enter');
  root.querySelector<HTMLButtonElement>('[data-focus-id="settings:disconnect"]')!.click();
  await settle();
  await vi.advanceTimersByTimeAsync(3000);
  expect(localStorage.length).toBe(0);
});

it('switches views with arrows and returns to the active tab from another column', async () => {
  const { root, calls } = await showViews(
    ['Home', 'Climate'].map((title) => ({
      title,
      cards: [
        {
          type: 'horizontal-stack',
          cards: ['a', 'b'].map((id) => ({
            type: 'tile',
            entity: 'light.' + id,
            name: title + ' ' + id,
          })),
        },
      ],
    })),
  );
  const selected = () =>
    root.querySelector('[role=tab][aria-selected=true].is-focused')?.textContent;
  const body = root.querySelector('main')!;
  body.scrollTop = 300;
  expect(selected()).toBe('Home');
  press('ArrowRight');
  expect(body.scrollTop).toBe(0);
  expect(selected()).toBe('Climate');
  expect(root.querySelector('.bubble-name')?.textContent).toBe('Climate a');
  press('ArrowRight');
  expect(selected()).toBe('Climate');
  press('ArrowUp');
  expect(root.querySelector('.is-focused')?.getAttribute('aria-label')).toBe('Open Settings');
  press('ArrowDown');
  expect(selected()).toBe('Climate');
  press('ArrowDown');
  press('ArrowLeft');
  expect(root.querySelector('.is-focused .bubble-name')?.textContent).toBe('Climate a');
  press('ArrowUp');
  expect(selected()).toBe('Climate');
  press('ArrowLeft');
  expect(selected()).toBe('Home');
  expect(root.querySelector('.bubble-name')?.textContent).toBe('Home a');
  expect(calls()).toHaveLength(0);
});

it('puts settings at the right of the header without taking initial focus or reserving a footer', async () => {
  const { root } = await showCards([{ type: 'tile', entity: 'light.a' }]);
  expect(root.querySelector('.drawer-badge')).toBeNull();
  expect(root.querySelector('footer')).toBeNull();
  const gear = root.querySelector(
    'header .drawer-topbar > [aria-label="Open Settings"]:last-child',
  );
  expect(gear).toBeTruthy();
  expect(root.querySelector('main .is-focused')).toBeTruthy();
  press('ArrowUp');
  expect(root.querySelector('.is-focused')).toBe(gear);
  press('Enter');
  expect(root.querySelector('[data-testid=settings-view]')).toBeTruthy();
  press('Escape');
  expect(root.querySelector('main .is-focused')).toBeTruthy();
});

it('pairs section lights and reserves brightness changes for CH± on those rows', async () => {
  const lamps = ['desk', 'floor'].map((name) => ({
    type: 'custom:bubble-card',
    card_type: 'button',
    button_type: 'slider',
    entity: 'light.' + name,
    name,
    grid_options: { columns: 6 },
    sub_button: { main: [{ entity: 'light.' + name, icon: 'mdi:power' }] },
  }));
  const { root, calls } = await showViews(
    [
      {
        type: 'sections',
        sections: [
          {
            type: 'grid',
            cards: [
              { type: 'heading', heading: 'Living Room' },
              ...lamps,
              { type: 'light', entity: 'light.ceiling', name: 'ceiling' },
              { type: 'light', entity: 'light.wall', name: 'wall' },
            ],
          },
        ],
      },
    ],
    Object.fromEntries(
      ['desk', 'floor', 'ceiling', 'wall'].map((name) => [
        'light.' + name,
        { s: 'on', a: { brightness: 51 } },
      ]),
    ),
  );
  expect(root.querySelector('.bubble-separator-label')?.textContent).toBe('Living Room');
  const grids = root.querySelectorAll<HTMLElement>('section .ha-grid');
  expect(grids).toHaveLength(2);
  for (const grid of grids) {
    expect(grid.style.gridTemplateColumns).toContain('repeat(2,');
    expect(grid.children).toHaveLength(2);
  }
  const focusedName = () => root.querySelector('.is-focused .bubble-name')?.textContent;
  expect(focusedName()).toBe('desk');
  press('ArrowRight');
  press('ArrowRight');
  expect(focusedName()).toBe('floor');
  press('ArrowDown');
  expect(root.querySelector('.is-focused')).toBe(grids[0]?.querySelectorAll('.sub-chip')[1]);
  press('ArrowDown');
  expect(focusedName()).toBe('wall');
  press('ArrowLeft');
  expect(focusedName()).toBe('ceiling');
  await vi.advanceTimersByTimeAsync(125);
  expect(calls()).toHaveLength(0);
  press('PageDown');
  press('ArrowUp');
  press('ArrowUp');
  press('ArrowRight');
  press('PageUp');
  await vi.advanceTimersByTimeAsync(125);
  expect(calls()).toMatchObject([
    { target: { entity_id: 'light.ceiling' }, service_data: { brightness_pct: 15 } },
    { target: { entity_id: 'light.floor' }, service_data: { brightness_pct: 25 } },
  ]);
});

it('keeps a lone slider full width and does not pair across headings or sections', async () => {
  const light = { type: 'light', entity: 'light.a' };
  const { root, calls } = await showViews(
    [
      {
        sections: [
          { cards: [light, { type: 'heading', heading: 'Other' }, light] },
          { cards: [light, { ...light, grid_options: { columns: 12 } }, light] },
        ],
      },
    ],
    { 'light.a': { s: 'on', a: { brightness: 51 } } },
  );
  expect(root.querySelectorAll('section > .bubble-card')).toHaveLength(5);
  press('ArrowRight');
  await vi.advanceTimersByTimeAsync(125);
  expect(calls()[0]?.service_data).toEqual({ brightness_pct: 25 });
});

it('scrolls to each focused row immediately during key repeats', async () => {
  const { root } = await showCards(
    Array.from({ length: 20 }, (_, i) => ({ type: 'tile', entity: 'light.' + i })),
  );
  const scroll = vi.mocked(HTMLElement.prototype.scrollIntoView);
  scroll.mockClear();
  for (const key of ['ArrowDown', 'ArrowUp']) {
    for (let i = 0; i < 18; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: i > 0 }));
      flush();
      expect(scroll.mock.contexts.at(-1)).toBe(root.querySelector('.is-focused'));
      expect(scroll).toHaveBeenLastCalledWith(
        expect.objectContaining({ block: 'nearest', behavior: 'instant' }),
      );
    }
  }
  expect(scroll).toHaveBeenCalledTimes(36);
});

it('keeps the latest brightness through delayed light reports and service replies', async () => {
  const { root, socket, id, calls } = await showCards([{ type: 'light', entity: 'light.a' }], {
    'light.a': { s: 'on', a: { brightness: 51 } },
  });
  const value = () => root.querySelector('.bubble-value-pill')?.textContent;
  const report = async (brightness: number) => {
    socket.receive({
      type: 'event',
      id,
      event: { c: { 'light.a': { '+': { a: { brightness } } } } },
    });
    await settle();
  };
  press('ArrowRight');
  expect(value()).toBe('25%');
  await vi.advanceTimersByTimeAsync(125);
  press('ArrowRight');
  await report(64);
  expect(value()).toBe('30%');
  socket.result('call_service', null, false);
  await vi.advanceTimersByTimeAsync(125);
  expect(root.querySelector('[role=alert]')).toBeNull();
  expect(calls()[1]?.service_data).toEqual({ brightness_pct: 30 });
  await report(77);
  await report(51);
  expect(value()).toBe('30%');
  socket.result('call_service', null);
  await settle();
  await report(64);
  expect(value()).toBe('30%');
  await report(77);
  expect(value()).toBe('30%');
  await report(102);
  expect(value()).toBe('40%');
});

it.each([true, false])(
  'returns to the latest report if a light never confirms (accepted=%s)',
  async (accepted) => {
    const { root, socket, id } = await showCards(
      [
        {
          type: 'custom:bubble-card',
          card_type: 'button',
          button_type: 'slider',
          entity: 'light.a',
        },
      ],
      { 'light.a': { s: 'on', a: { brightness: 102 } } },
    );
    const value = () => root.querySelector('.bubble-value-pill')?.textContent;
    press('ArrowLeft');
    await vi.advanceTimersByTimeAsync(125);
    socket.receive({
      type: 'event',
      id,
      event: { c: { 'light.a': { '+': { a: { brightness: 97, friendly_name: 'Lamp' } } } } },
    });
    await settle();
    expect(value()).toBe('35%');
    expect(root.querySelector('.bubble-name')?.textContent).toBe('Lamp');
    socket.result('call_service', null, accepted);
    await settle();
    if (accepted) {
      expect(value()).toBe('35%');
      await vi.advanceTimersByTimeAsync(1600);
      flush();
    } else {
      expect(root.querySelector('[role=alert]')?.textContent).toContain('denied');
    }
    expect(value()).toBe('38%');
  },
);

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
  root.querySelector<HTMLButtonElement>('[data-focus-id="header:gear"]')!.click();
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
