'use strict';

const http = require('http');
const https = require('https');
const querystring = require('querystring');

const pairingPage = require('./pairing-page');
const pkce = require('./pkce');
const storageMod = require('./storage');
const { fetchHaDashboards } = require('./dashboard-client');

const DEFAULT_PAIRING_TIMEOUT_MS = 300000;
const MAX_FORM_BODY_BYTES = 16384;
const MAX_TOKEN_RESPONSE_BYTES = 1048576;

/**
 * Perform an HTTP/HTTPS form POST request using Node's built-in modules (Node 12+ compatible).
 * Never logs request or response payloads.
 * @param {string} targetUrl
 * @param {Record<string, string>} formParams
 * @param {number} [timeoutMs=15000]
 * @returns {Promise<{ statusCode: number, body: string }>}
 */
function postForm(targetUrl, formParams, timeoutMs) {
  const effectiveTimeout = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 15000;

  return new Promise(function (resolve, reject) {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      reject(new Error('Invalid token endpoint URL.'));
      return;
    }

    const isTls = parsed.protocol === 'https:';
    const transport = isTls ? https : http;
    const encoded = querystring.stringify(formParams);
    const bodyBuf = Buffer.from(encoded, 'utf8');

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : isTls ? 443 : 80,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': bodyBuf.length,
          Accept: 'application/json',
        },
        timeout: effectiveTimeout,
      },
      function (res) {
        const chunks = [];
        let totalBytes = 0;

        res.on('error', reject);
        res.on('data', function (chunk) {
          totalBytes += chunk.length;
          if (totalBytes > MAX_TOKEN_RESPONSE_BYTES) {
            req.destroy(new Error('Token endpoint response exceeded size limit.'));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', function () {
          resolve({
            statusCode: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );

    req.on('timeout', function () {
      req.destroy(new Error('Token endpoint request timed out.'));
    });

    req.on('error', function (err) {
      reject(err);
    });

    req.write(bodyBuf);
    req.end();
  });
}

/**
 * Default OAuth2 token exchange against Home Assistant POST /auth/token.
 * @param {string} haUrl
 * @param {Record<string, string>} params
 * @returns {Promise<{ access_token: string, refresh_token?: string, expires_in?: number, token_type?: string }>}
 */
function defaultTokenExchange(haUrl, params) {
  return postForm(haUrl + '/auth/token', params).then(function (resp) {
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      throw new Error(
        'Home Assistant token request failed with HTTP ' + String(resp.statusCode) + '.',
      );
    }
    let parsed;
    try {
      parsed = JSON.parse(resp.body);
    } catch {
      throw new Error('Home Assistant token endpoint returned invalid JSON.');
    }
    if (!parsed || typeof parsed.access_token !== 'string' || !parsed.access_token) {
      throw new Error('Home Assistant token response did not include an access token.');
    }
    return parsed;
  });
}

/**
 * Default OAuth2 refresh token revocation against Home Assistant POST /auth/token.
 * @param {string} haUrl
 * @param {string} refreshToken
 * @returns {Promise<void>}
 */
function defaultTokenRevoke(haUrl, refreshToken) {
  return postForm(haUrl + '/auth/token', {
    action: 'revoke',
    token: refreshToken,
  }).then(function (res) {
    if (res.statusCode < 200 || res.statusCode >= 300) throw new Error('Token revocation failed.');
  });
}

/**
 * Read a bounded HTTP request body as a UTF-8 string.
 * @param {http.IncomingMessage} req
 * @param {number} maxBytes
 * @returns {Promise<string>}
 */
function readRequestBody(req, maxBytes) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    let size = 0;

    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', function () {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', function (err) {
      reject(err);
    });
  });
}

/**
 * Send an HTML response with safe security headers.
 * @param {http.ServerResponse} res
 * @param {number} statusCode
 * @param {string} html
 */
function sendHtml(res, statusCode, html) {
  const buf = Buffer.from(html, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(buf);
}

function credentialsFromResponse(haUrl, clientId, response, refreshToken) {
  if (!response || typeof response.access_token !== 'string' || !response.access_token) {
    throw new Error('Home Assistant did not return an access token.');
  }
  const seconds =
    typeof response.expires_in === 'number' && response.expires_in > 0 ? response.expires_in : 1800;
  return {
    haUrl,
    clientId,
    accessToken: response.access_token,
    refreshToken: response.refresh_token || refreshToken || '',
    expiresAt: Date.now() + seconds * 1000,
  };
}

function error(res, code, message) {
  sendHtml(res, code, pairingPage.renderErrorPage({ message }));
}

/**
 * Create the core HA Drawer service (used both by the webOS Luna service and Vite PC dev plugin).
 * @param {{
 *   dataDir?: string,
 *   pairingTimeoutMs?: number,
 *   fetchDashboards?: (haUrl: string, accessToken: string) => Promise<Array<{ url_path: string | null, title: string, mode?: string }>>,
 *   tokenExchange?: (haUrl: string, params: Record<string, string>) => Promise<{ access_token: string, refresh_token?: string, expires_in?: number }>,
 *   tokenRevoke?: (haUrl: string, refreshToken: string) => Promise<void>,
 *   lanIp?: string | (() => string),
 *   host?: string,
 * }} [options]
 */
function createDrawerService(options) {
  const opts = options || {};
  const storage = storageMod.createStorage({ dataDir: opts.dataDir });
  const pairingTimeoutMs =
    typeof opts.pairingTimeoutMs === 'number' && opts.pairingTimeoutMs > 0
      ? opts.pairingTimeoutMs
      : DEFAULT_PAIRING_TIMEOUT_MS;
  const fetchDashboardsFn = opts.fetchDashboards || fetchHaDashboards;
  const tokenExchangeFn = opts.tokenExchange || defaultTokenExchange;
  const tokenRevokeFn = opts.tokenRevoke || defaultTokenRevoke;
  const listenHost = typeof opts.host === 'string' && opts.host ? opts.host : '0.0.0.0';

  let currentSession;
  let credentialVersion = 0;
  let refreshing;

  function storeCredentials(creds) {
    storage.saveCredentials(creds);
    credentialVersion++;
    refreshing = undefined;
  }

  function authState(creds) {
    const settings = storage.loadSettings();
    if (!creds || !creds.haUrl || !creds.accessToken) return { configured: false, settings };
    const { haUrl, accessToken, expiresAt } = creds;
    return { configured: true, haUrl, accessToken, expiresAt, settings };
  }

  async function getAuth() {
    const creds = storage.loadCredentials();
    if (creds && creds.expiresAt <= Date.now() + 60000) {
      if (creds.refreshToken) return refreshToken();
      if (creds.expiresAt <= Date.now()) return authState(null);
    }
    return authState(creds);
  }

  async function refreshToken() {
    if (refreshing) return refreshing;
    const creds = storage.loadCredentials();
    if (!creds || !creds.haUrl || !creds.refreshToken) {
      throw new Error('No stored Home Assistant refresh token.');
    }
    const version = credentialVersion;
    const clientId = creds.clientId || creds.haUrl + '/';
    refreshing = Promise.resolve().then(async () => {
      const response = await tokenExchangeFn(creds.haUrl, {
        grant_type: 'refresh_token',
        refresh_token: creds.refreshToken,
        client_id: clientId,
      });
      if (version !== credentialVersion) throw new Error('Credentials changed during refresh.');
      const updated = credentialsFromResponse(creds.haUrl, clientId, response, creds.refreshToken);
      storeCredentials(updated);
      return authState(updated);
    });
    try {
      return await refreshing;
    } finally {
      if (version === credentialVersion) refreshing = undefined;
    }
  }

  async function stopPairing() {
    if (currentSession) currentSession.stop('idle');
    currentSession = undefined;
    return { ok: true };
  }

  async function disconnect() {
    const creds = storage.loadCredentials();
    stopPairing();
    credentialVersion++;
    refreshing = undefined;
    storage.clearCredentials();
    if (creds && creds.refreshToken) {
      try {
        await tokenRevokeFn(creds.haUrl, creds.refreshToken);
      } catch {
        return {
          ok: true,
          warning:
            'Signed out locally. Token revocation failed. Revoke it in your Home Assistant profile.',
        };
      }
    }
    return { ok: true };
  }

  function startPairing() {
    if (currentSession) currentSession.stop('idle');
    const lanIp = typeof opts.lanIp === 'function' ? opts.lanIp() : opts.lanIp || pkce.getLanIpv4();
    currentSession = createSession(lanIp);
    return currentSession.start();
  }

  function createSession(lanIp) {
    const status = { active: false, phase: 'idle' };
    const nonce = pkce.generateRandomToken(24);
    const sockets = new Set();
    const server = http.createServer(handleRequest);
    let expireTimer;
    let shutdownTimer;
    let origin;
    let attempt;
    let pendingCredentials;
    let rejectStart;

    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    });

    function stop(phase) {
      clearTimeout(expireTimer);
      clearTimeout(shutdownTimer);
      attempt = undefined;
      pendingCredentials = undefined;
      status.active = false;
      status.phase = phase;
      delete status.pairUrl;
      delete status.expiresAt;
      if (rejectStart) rejectStart(new Error('Pairing cancelled.'));
      rejectStart = undefined;
      for (const socket of sockets) socket.destroy();
      server.close();
    }

    function start() {
      return new Promise((resolve, reject) => {
        rejectStart = reject;
        server.once('error', reject);
        server.listen(0, listenHost, () => {
          // Cancellation can precede the asynchronous host lookup in listen().
          if (!rejectStart) return server.close();
          rejectStart = undefined;
          origin = 'http://' + lanIp + ':' + server.address().port;
          Object.assign(status, {
            active: true,
            phase: 'waiting_for_phone',
            pairUrl: origin + '/pair?n=' + encodeURIComponent(nonce),
            expiresAt: Date.now() + pairingTimeoutMs,
          });
          expireTimer = setTimeout(() => stop('expired'), pairingTimeoutMs);
          resolve({ ...status });
        });
      });
    }

    function startOAuth(res, rawUrl) {
      let haUrl;
      try {
        haUrl = pkce.validateHaUrl(rawUrl);
      } catch (err) {
        sendHtml(
          res,
          400,
          pairingPage.renderUrlFormPage({ nonce, defaultUrl: rawUrl, error: err.message }),
        );
        return;
      }
      const pair = pkce.createPkcePair();
      const state = pkce.generateRandomToken(24);
      attempt = { state, haUrl, clientId: origin + '/', verifier: pair.codeVerifier };
      pendingCredentials = undefined;
      Object.assign(status, {
        haUrl,
        phase: 'awaiting_oauth',
        error: undefined,
        dashboards: undefined,
      });
      const query = querystring.stringify({
        client_id: attempt.clientId,
        redirect_uri: origin + '/auth/callback',
        state,
        code_challenge: pair.codeChallenge,
        code_challenge_method: pair.codeChallengeMethod,
      });
      res.writeHead(302, {
        Location: haUrl + '/auth/authorize?' + query,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      });
      res.end();
    }

    async function callback(res, params) {
      const login = attempt;
      const code = params.get('code');
      if (
        !login ||
        !login.state ||
        !pkce.constantTimeEqual(params.get('state'), login.state) ||
        (!code && !params.has('error'))
      ) {
        return error(res, 403, 'Invalid or expired authorization. Restart pairing on the TV.');
      }
      // Consume state before any asynchronous work. A new attempt invalidates this one.
      login.state = undefined;
      if (params.has('error')) {
        status.phase = 'error';
        status.error = 'Home Assistant authorization was cancelled or denied.';
        return error(res, 400, status.error);
      }
      try {
        const response = await tokenExchangeFn(login.haUrl, {
          grant_type: 'authorization_code',
          code,
          client_id: login.clientId,
          code_verifier: login.verifier,
        });
        if (login !== attempt) return error(res, 409, 'This pairing attempt has ended.');
        const creds = credentialsFromResponse(login.haUrl, login.clientId, response);
        let dashboards;
        try {
          dashboards = await fetchDashboardsFn(creds.haUrl, creds.accessToken);
        } catch {
          // Overview remains usable even if dashboard discovery is unavailable.
        }
        if (login !== attempt) return error(res, 409, 'This pairing attempt has ended.');
        pendingCredentials = creds;
        status.dashboards =
          Array.isArray(dashboards) && dashboards.length
            ? dashboards
            : [{ url_path: null, title: 'Overview' }];
        status.phase = 'selecting_dashboard';
        sendHtml(
          res,
          200,
          pairingPage.renderDashboardPickerPage({
            nonce,
            haUrl: creds.haUrl,
            dashboards: status.dashboards,
            currentDashboard: storage.loadSettings().dashboardUrlPath,
          }),
        );
      } catch {
        if (login !== attempt) return error(res, 409, 'This pairing attempt has ended.');
        status.phase = 'error';
        status.error = 'Failed to complete Home Assistant sign-in.';
        error(res, 500, status.error);
      }
    }

    function select(res, path) {
      if (!pendingCredentials || status.phase !== 'selecting_dashboard')
        return error(res, 400, 'Complete sign-in first.');
      const selected = status.dashboards.find((item) => item.url_path === (path || null));
      if (!selected) return error(res, 400, 'Choose an available dashboard.');
      storage.saveSettings({ dashboardUrlPath: selected.url_path });
      storeCredentials(pendingCredentials);
      pendingCredentials = undefined;
      attempt = undefined;
      clearTimeout(expireTimer);
      status.phase = 'paired';
      status.active = false;
      delete status.pairUrl;
      sendHtml(
        res,
        200,
        pairingPage.renderCompletePage({ dashboardTitle: selected.title, haUrl: status.haUrl }),
      );
      shutdownTimer = setTimeout(() => stop('paired'), 150);
    }

    async function handleRequest(req, res) {
      if (!pkce.isPrivateLanIp(req.socket.remoteAddress) || !status.active)
        return error(res, 403, 'Pairing unavailable.');
      try {
        const { pathname, searchParams } = new URL(req.url, origin);
        if (req.method === 'GET' && pathname === '/auth/callback')
          return await callback(res, searchParams);
        if (req.method === 'GET' && pathname === '/pair') {
          if (!pkce.constantTimeEqual(searchParams.get('n'), nonce))
            return error(res, 403, 'Invalid pairing link.');
          return sendHtml(
            res,
            200,
            pairingPage.renderUrlFormPage({ nonce, defaultUrl: status.haUrl || '' }),
          );
        }
        if (
          req.method === 'POST' &&
          (pathname === '/start-oauth' || pathname === '/select-dashboard')
        ) {
          const form = querystring.parse(await readRequestBody(req, MAX_FORM_BODY_BYTES));
          if (!status.active || !pkce.constantTimeEqual(form.n, nonce))
            return error(res, 403, 'Invalid pairing session.');
          if (pathname === '/start-oauth')
            return startOAuth(res, typeof form.ha_url === 'string' ? form.ha_url : '');
          return select(res, form.url_path);
        }
        error(res, 404, 'Page not found.');
      } catch {
        if (!res.headersSent) error(res, 400, 'Could not complete pairing request.');
      }
    }

    return { start, stop, status };
  }

  return {
    getAuth,
    refreshToken,
    startPairing,
    stopPairing,
    disconnect,
    async getPairingStatus() {
      return currentSession ? { ...currentSession.status } : { active: false, phase: 'idle' };
    },
    async saveDashboard(urlPath) {
      return storage.saveSettings({ dashboardUrlPath: urlPath });
    },
    async saveSettings(partial) {
      return storage.saveSettings(partial);
    },
  };
}

module.exports = { createDrawerService, defaultTokenExchange, defaultTokenRevoke };
