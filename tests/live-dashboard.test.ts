// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { HaWsClient } from '../src/ha/ws-client';
import { createLiveDashboard } from '../src/ha/live-dashboard';
import { FakeSocket } from './fake-socket';
const options = {
  haUrl: 'http://ha.invalid',
  accessToken: 'test',
  WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
};
afterEach(() => vi.useRealTimers());

it('rejects a cancelled connection and allows an immediate new attempt', async () => {
  const client = new HaWsClient(options);
  const first = client.connect();
  client.disconnect();
  const next = client.connect();
  FakeSocket.latest.authenticate();
  await expect(first).rejects.toThrow('disconnected');
  await next;
  expect(client.getStatus()).toBe('connected');
  client.disconnect();
});

it('ignores a stale refresh after a fresh connection starts', async () => {
  let finish!: (token: string) => void;
  const client = new HaWsClient({
    ...options,
    refreshToken: () =>
      new Promise((resolve) => {
        finish = (token) => resolve({ accessToken: token });
      }),
  });
  const first = client.connect();
  FakeSocket.latest.receive({ type: 'auth_invalid' });
  client.disconnect();
  const next = client.connect();
  const socket = FakeSocket.latest;
  finish('late');
  socket.authenticate();
  await expect(first).rejects.toThrow('disconnected');
  await next;
  expect(FakeSocket.latest).toBe(socket);
  client.disconnect();
});

function startDashboard() {
  const handlers = {
    onList: vi.fn(),
    onStatusChange: vi.fn(),
    onReady: vi.fn(),
    onReset: vi.fn(),
    onError: vi.fn(),
    onEntities: vi.fn(),
  };
  const live = createLiveDashboard({ ...options, ...handlers, path: 'tv' });
  live.start();
  return { live, ...handlers };
}
const config = { views: [{ cards: [{ type: 'tile', entity: 'light.a' }] }] };

it('reinitializes after early disconnect and subscribes without waiting for discovery', async () => {
  vi.useFakeTimers();
  const { live, onError, onReady, onEntities } = startDashboard();
  FakeSocket.latest.close();
  expect(onError).toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  const socket = FakeSocket.latest;
  socket.authenticate();
  expect(socket.sent).toContainEqual(
    expect.objectContaining({ type: 'lovelace/config', url_path: 'tv' }),
  );
  socket.result('lovelace/config', config);
  await vi.advanceTimersByTimeAsync(0);
  const id = socket.result('subscribe_entities', null);
  socket.receive({ type: 'event', id, event: { a: { 'light.a': { s: 'on' } } } });
  await vi.advanceTimersByTimeAsync(0);
  expect(onReady).toHaveBeenCalledTimes(1);
  expect(onEntities).toHaveBeenCalledTimes(1);
  socket.close();
  await vi.advanceTimersByTimeAsync(1000);
  FakeSocket.latest.authenticate();
  expect(FakeSocket.latest.sent.some((item) => item.type === 'lovelace/config')).toBe(true);
  live.disconnect();
});

it.each(['lovelace/config', 'subscribe_entities'])(
  'recovers from failed %s with a new selection',
  async (type) => {
    vi.useFakeTimers();
    const { live, onError, onReady } = startDashboard();
    const socket = FakeSocket.latest;
    socket.authenticate();
    if (type === 'subscribe_entities') {
      socket.result('lovelace/config', config);
      await vi.advanceTimersByTimeAsync(0);
    }
    socket.result(type, null, false);
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledWith('denied', 'dashboard');
    const retry = live.load(null);
    socket.result('lovelace/config', { views: [] });
    await retry;
    expect(onReady).toHaveBeenCalledTimes(1);
    live.disconnect();
  },
);

it('refreshes an open drawer before expiry and uses the new token after reconnect', async () => {
  vi.useFakeTimers();
  const refreshToken = vi.fn(async () => ({
    accessToken: 'fresh',
    expiresAt: Date.now() + 1800000,
  }));
  const client = new HaWsClient({ ...options, expiresAt: Date.now() + 180000, refreshToken });
  const first = client.connect();
  FakeSocket.latest.authenticate();
  await first;
  await vi.advanceTimersByTimeAsync(120000);
  expect(refreshToken).toHaveBeenCalledOnce();
  FakeSocket.latest.close();
  await vi.advanceTimersByTimeAsync(1000);
  FakeSocket.latest.authenticate();
  expect(FakeSocket.latest.sent[0]).toEqual({ type: 'auth', access_token: 'fresh' });
  client.disconnect();
  await vi.advanceTimersByTimeAsync(1800000);
  expect(refreshToken).toHaveBeenCalledOnce();
});
