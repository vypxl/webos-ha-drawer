'use strict';
const WebSocket = require('ws');

async function fetchHaDashboards(haUrl, accessToken, timeoutMs = 10000) {
  const { toWebSocketUrl, normalizeDashboards } = await import('./ha.mjs');
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(toWebSocketUrl(haUrl), {
      perMessageDeflate: false,
      maxPayload: 1024 * 1024,
      maxFragments: 1024,
      maxBufferedChunks: 1024,
      handshakeTimeout: timeoutMs,
    });
    const timer = setTimeout(() => fail(new Error('Dashboard discovery timed out.')), timeoutMs);
    function fail(error) {
      clearTimeout(timer);
      reject(error);
      socket.terminate();
    }
    socket.on('error', fail);
    socket.on('close', () => {
      clearTimeout(timer);
      reject(new Error('Dashboard discovery connection closed.'));
    });
    socket.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_required') {
          socket.send(JSON.stringify({ type: 'auth', access_token: accessToken }));
        } else if (msg.type === 'auth_ok') {
          socket.send(JSON.stringify({ type: 'lovelace/dashboards/list', id: 1 }));
        } else if (msg.type === 'result' && msg.id === 1 && msg.success) {
          clearTimeout(timer);
          resolve(normalizeDashboards(msg.result));
          socket.terminate();
        } else {
          fail(new Error('Dashboard discovery failed.'));
        }
      } catch (err) {
        fail(err);
      }
    });
  });
}
module.exports = { fetchHaDashboards };
