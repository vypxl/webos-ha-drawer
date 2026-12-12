'use strict';

const crypto = require('crypto');
const net = require('net');
const tls = require('tls');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Encode a masked RFC 6455 client frame (FIN=1, MASK=1).
 * Supports 7-bit, 16-bit, and 64-bit payload lengths.
 * @param {number} opcode
 * @param {Buffer} payload
 * @returns {Buffer}
 */
function encodeClientFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let headerLen = 2 + 4;
  if (len >= 126 && len < 65536) {
    headerLen += 2;
  } else if (len >= 65536) {
    headerLen += 8;
  }

  const frame = Buffer.allocUnsafe(headerLen + len);
  frame[0] = 0x80 | (opcode & 0x0f);

  let offset = 2;
  if (len < 126) {
    frame[1] = 0x80 | len;
  } else if (len < 65536) {
    frame[1] = 0x80 | 126;
    frame.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    frame[1] = 0x80 | 127;
    const high = Math.floor(len / 0x100000000);
    const low = len >>> 0;
    frame.writeUInt32BE(high, 2);
    frame.writeUInt32BE(low, 6);
    offset = 10;
  }

  const mask = crypto.randomBytes(4);
  mask.copy(frame, offset);
  offset += 4;

  for (let i = 0; i < len; i += 1) {
    frame[offset + i] = data[i] ^ mask[i & 3];
  }

  return frame;
}

/**
 * Parse as many complete RFC 6455 frames as possible from a Buffer.
 * Handles 7-bit, 16-bit, and 64-bit payload lengths and partial TCP chunks.
 * @param {Buffer} buffer
 * @returns {{ frames: Array<{ fin: boolean, opcode: number, payload: Buffer }>, rest: Buffer }}
 */
function decodeFrames(buffer) {
  const frames = [];
  let pos = 0;

  while (buffer.length - pos >= 2) {
    const b0 = buffer[pos];
    const b1 = buffer[pos + 1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let headerOffset = pos + 2;

    if (payloadLen === 126) {
      if (buffer.length - pos < 4) {
        break;
      }
      payloadLen = buffer.readUInt16BE(pos + 2);
      headerOffset = pos + 4;
    } else if (payloadLen === 127) {
      if (buffer.length - pos < 10) {
        break;
      }
      const high = buffer.readUInt32BE(pos + 2);
      const low = buffer.readUInt32BE(pos + 6);
      payloadLen = high * 0x100000000 + low;
      headerOffset = pos + 10;
    }

    const maskOffset = headerOffset;
    if (masked) {
      headerOffset += 4;
    }

    if (buffer.length < headerOffset + payloadLen) {
      break;
    }

    let payload = Buffer.allocUnsafe(payloadLen);
    buffer.copy(payload, 0, headerOffset, headerOffset + payloadLen);

    if (masked) {
      const mask0 = buffer[maskOffset];
      const mask1 = buffer[maskOffset + 1];
      const mask2 = buffer[maskOffset + 2];
      const mask3 = buffer[maskOffset + 3];
      const mask = [mask0, mask1, mask2, mask3];
      for (let i = 0; i < payloadLen; i += 1) {
        payload[i] = payload[i] ^ mask[i & 3];
      }
    }

    frames.push({
      fin: fin,
      opcode: opcode,
      payload: payload,
    });

    pos = headerOffset + payloadLen;
  }

  return {
    frames: frames,
    rest: pos === 0 ? buffer : buffer.slice(pos),
  };
}

/**
 * Normalize Home Assistant dashboard list with Overview prepended.
 * @param {unknown} rawList
 */
function normalizeDashboards(rawList) {
  const result = [
    {
      url_path: null,
      title: 'Overview',
      mode: 'storage',
    },
  ];

  if (!Array.isArray(rawList)) {
    return result;
  }

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') {
      continue;
    }
    if (item.url_path === null || item.url_path === '') {
      continue;
    }
    const entry = {
      url_path: String(item.url_path),
      title:
        typeof item.title === 'string' && item.title.trim() ? item.title : String(item.url_path),
    };
    if (typeof item.id === 'string') {
      entry.id = item.id;
    }
    if (typeof item.icon === 'string') {
      entry.icon = item.icon;
    }
    if (typeof item.mode === 'string') {
      entry.mode = item.mode;
    }
    if (typeof item.require_admin === 'boolean') {
      entry.require_admin = item.require_admin;
    }
    if (typeof item.show_in_sidebar === 'boolean') {
      entry.show_in_sidebar = item.show_in_sidebar;
    }
    result.push(entry);
  }

  return result;
}

/**
 * Fetch Home Assistant Lovelace dashboards over a minimal RFC 6455 WebSocket connection.
 * Always prepends the default Overview dashboard ({ url_path: null, title: 'Overview', mode: 'storage' }).
 * @param {string} haUrl
 * @param {string} accessToken
 * @param {number} [timeoutMs=10000]
 * @returns {Promise<Array<{ url_path: string | null, title: string, mode?: string, id?: string, icon?: string, require_admin?: boolean, show_in_sidebar?: boolean }>>}
 */
function fetchHaDashboards(haUrl, accessToken, timeoutMs) {
  const effectiveTimeout = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 10000;

  return new Promise(function (resolve, reject) {
    let parsed;
    try {
      parsed = new URL(haUrl);
    } catch {
      reject(new Error('Invalid Home Assistant URL for WebSocket connection.'));
      return;
    }

    const isTls = parsed.protocol === 'https:' || parsed.protocol === 'wss:';
    const host = parsed.hostname;
    const port = parsed.port ? Number(parsed.port) : isTls ? 443 : 80;
    const basePath = parsed.pathname.replace(/\/+$/g, '');
    const wsPath = basePath + '/api/websocket';
    const hostHeader = parsed.port ? host + ':' + String(port) : host;

    const wsKey = crypto.randomBytes(16).toString('base64');
    const expectedAccept = crypto
      .createHash('sha1')
      .update(wsKey + WS_GUID, 'utf8')
      .digest('base64');

    let settled = false;
    let handshakeDone = false;
    let rxBuffer = Buffer.alloc(0);
    let fragmentChunks = [];
    let fragmentOpcode = 0;

    const socket = isTls
      ? tls.connect({
          host: host,
          port: port,
          servername: net.isIP(host) ? undefined : host,
        })
      : net.connect({ host: host, port: port });

    function cleanup() {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.on('error', function () {});
      try {
        socket.destroy();
      } catch {
        // Ignore destroy errors
      }
    }

    function finishResolve(dashboards) {
      if (settled) {
        return;
      }
      settled = true;
      try {
        socket.write(encodeClientFrame(0x8, Buffer.alloc(0)));
      } catch {
        // Ignore close frame write errors
      }
      cleanup();
      resolve(dashboards);
    }

    function finishReject(err) {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    }

    const timer = setTimeout(function () {
      finishReject(new Error('Timed out fetching Home Assistant dashboards.'));
    }, effectiveTimeout);

    function sendJson(obj) {
      const payload = Buffer.from(JSON.stringify(obj), 'utf8');
      socket.write(encodeClientFrame(0x1, payload));
    }

    function handleMessage(text) {
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        finishReject(new Error('Received invalid JSON from Home Assistant WebSocket.'));
        return;
      }

      if (!msg || typeof msg !== 'object') {
        return;
      }

      if (msg.type === 'auth_required') {
        sendJson({
          type: 'auth',
          access_token: accessToken,
        });
        return;
      }

      if (msg.type === 'auth_invalid') {
        finishReject(new Error(msg.message || 'Home Assistant WebSocket authentication failed.'));
        return;
      }

      if (msg.type === 'auth_ok') {
        sendJson({
          id: 1,
          type: 'lovelace/dashboards/list',
        });
        return;
      }

      if (msg.id === 1 && msg.type === 'result') {
        if (msg.success) {
          finishResolve(normalizeDashboards(msg.result));
        } else {
          const errMsg =
            msg.error && msg.error.message
              ? msg.error.message
              : 'Failed to list Home Assistant dashboards.';
          finishReject(new Error(errMsg));
        }
      }
    }

    function processFrames() {
      const decoded = decodeFrames(rxBuffer);
      rxBuffer = decoded.rest;

      for (let i = 0; i < decoded.frames.length; i += 1) {
        if (settled) {
          return;
        }
        const frame = decoded.frames[i];

        if (frame.opcode === 0x8) {
          finishReject(new Error('Home Assistant WebSocket closed before returning dashboards.'));
          return;
        }
        if (frame.opcode === 0x9) {
          // Respond to ping with pong
          try {
            socket.write(encodeClientFrame(0xa, frame.payload));
          } catch {
            // Ignore write error
          }
          continue;
        }
        if (frame.opcode === 0xa) {
          continue;
        }

        if (frame.opcode === 0x1 || frame.opcode === 0x2) {
          if (frame.fin) {
            if (frame.opcode === 0x1) {
              handleMessage(frame.payload.toString('utf8'));
            }
          } else {
            fragmentOpcode = frame.opcode;
            fragmentChunks = [frame.payload];
          }
        } else if (frame.opcode === 0x0) {
          fragmentChunks.push(frame.payload);
          if (frame.fin) {
            const combined = Buffer.concat(fragmentChunks);
            const op = fragmentOpcode;
            fragmentChunks = [];
            fragmentOpcode = 0;
            if (op === 0x1) {
              handleMessage(combined.toString('utf8'));
            }
          }
        }
      }
    }

    const connectEvent = isTls ? 'secureConnect' : 'connect';
    socket.on(connectEvent, function () {
      const request =
        'GET ' +
        wsPath +
        ' HTTP/1.1\r\n' +
        'Host: ' +
        hostHeader +
        '\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Key: ' +
        wsKey +
        '\r\n' +
        'Sec-WebSocket-Version: 13\r\n' +
        '\r\n';
      socket.write(request);
    });

    socket.on('data', function (chunk) {
      if (settled) {
        return;
      }
      rxBuffer = rxBuffer.length === 0 ? chunk : Buffer.concat([rxBuffer, chunk]);

      if (!handshakeDone) {
        const headerEnd = rxBuffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) {
          if (rxBuffer.length > 16384) {
            finishReject(new Error('WebSocket handshake response headers too large.'));
          }
          return;
        }

        const headerStr = rxBuffer.slice(0, headerEnd).toString('latin1');
        rxBuffer = rxBuffer.slice(headerEnd + 4);

        const lines = headerStr.split('\r\n');
        const statusLine = lines[0] || '';
        if (!/^HTTP\/1\.[01]\s+101\b/i.test(statusLine)) {
          finishReject(new Error('WebSocket upgrade rejected: ' + statusLine));
          return;
        }

        let acceptHeader = '';
        for (let i = 1; i < lines.length; i += 1) {
          const sep = lines[i].indexOf(':');
          if (sep === -1) {
            continue;
          }
          const name = lines[i].slice(0, sep).trim().toLowerCase();
          if (name === 'sec-websocket-accept') {
            acceptHeader = lines[i].slice(sep + 1).trim();
            break;
          }
        }

        if (acceptHeader !== expectedAccept) {
          finishReject(new Error('Invalid Sec-WebSocket-Accept header in WebSocket upgrade.'));
          return;
        }

        handshakeDone = true;
      }

      processFrames();
    });

    socket.on('error', function (err) {
      finishReject(err);
    });

    socket.on('close', function () {
      if (!settled) {
        finishReject(new Error('Home Assistant WebSocket connection closed unexpectedly.'));
      }
    });
  });
}

module.exports = {
  encodeClientFrame: encodeClientFrame,
  decodeFrames: decodeFrames,
  normalizeDashboards: normalizeDashboards,
  fetchHaDashboards: fetchHaDashboards,
};
