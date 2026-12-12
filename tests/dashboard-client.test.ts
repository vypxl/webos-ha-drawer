// @vitest-environment node
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { toWebSocketUrl } from '../service/ha.mjs';
const { WebSocketServer } = createRequire(import.meta.url)('ws') as typeof import('ws');
const { fetchHaDashboards } = createRequire(import.meta.url)('../service/dashboard-client.js');

it('converts the dashboard URL and normalizes the phone picker over a local socket', async () => {
  expect(toWebSocketUrl('https://ha.invalid/base/?a=b')).toBe(
    'wss://ha.invalid/base/api/websocket',
  );
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  try {
    await once(server, 'listening');
    const addr = server.address();
    if (typeof addr !== 'object' || !addr) throw new Error('No port');
    const requests: unknown[] = [];
    server.on('connection', (socket) => {
      socket.send(JSON.stringify({ type: 'auth_required' }));
      socket.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        requests.push(msg);
        socket.send(
          JSON.stringify(
            msg.type === 'auth'
              ? { type: 'auth_ok' }
              : {
                  type: 'result',
                  id: 1,
                  success: true,
                  result: [{ url_path: null }, { url_path: 'tv', title: ' Living room ' }],
                },
          ),
        );
      });
    });
    await expect(fetchHaDashboards('http://127.0.0.1:' + addr.port, 'test')).resolves.toEqual([
      { url_path: null, title: 'Overview' },
      { url_path: 'tv', title: 'Living room' },
    ]);
    expect(requests).toEqual([
      { type: 'auth', access_token: 'test' },
      { id: 1, type: 'lovelace/dashboards/list' },
    ]);
  } finally {
    server.close();
  }
});
