'use strict';

const http = require('http');
const https = require('https');
const querystring = require('querystring');

const pairingPage = require('./pairing-page');
const pkce = require('./pkce');
const storageMod = require('./storage');
const wsTiny = require('./ws-tiny');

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
  }).then(function () {
    return undefined;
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
  const fetchDashboardsFn = opts.fetchDashboards || wsTiny.fetchHaDashboards;
  const tokenExchangeFn = opts.tokenExchange || defaultTokenExchange;
  const tokenRevokeFn = opts.tokenRevoke || defaultTokenRevoke;
  const listenHost = typeof opts.host === 'string' && opts.host ? opts.host : '0.0.0.0';

  const pairing = {
    active: false,
    phase: 'idle',
    server: null,
    sockets: new Set(),
    expireTimer: null,
    shutdownTimer: null,
    nonce: null,
    origin: undefined,
    pairUrl: undefined,
    expiresAt: undefined,
    haUrl: undefined,
    oauthState: null,
    codeVerifier: null,
    dashboards: undefined,
    error: undefined,
  };

  function resolveLanIp() {
    if (typeof opts.lanIp === 'function') {
      return opts.lanIp();
    }
    if (typeof opts.lanIp === 'string' && opts.lanIp.trim()) {
      return opts.lanIp.trim();
    }
    return pkce.getLanIpv4();
  }

  function clearTimers() {
    if (pairing.expireTimer) {
      clearTimeout(pairing.expireTimer);
      pairing.expireTimer = null;
    }
    if (pairing.shutdownTimer) {
      clearTimeout(pairing.shutdownTimer);
      pairing.shutdownTimer = null;
    }
  }

  function stopServer(nextPhase) {
    clearTimers();
    const srv = pairing.server;
    pairing.server = null;
    pairing.active = false;
    pairing.oauthState = null;
    pairing.codeVerifier = null;

    if (nextPhase) {
      pairing.phase = nextPhase;
    }
    if (nextPhase === 'idle' || nextPhase === 'expired') {
      pairing.pairUrl = undefined;
      pairing.expiresAt = undefined;
      pairing.nonce = null;
      pairing.origin = undefined;
    }

    pairing.sockets.forEach(function (sock) {
      try {
        sock.destroy();
      } catch {
        // Ignore socket destroy errors
      }
    });
    pairing.sockets.clear();

    if (!srv) {
      return Promise.resolve();
    }

    return new Promise(function (resolve) {
      try {
        srv.close(function () {
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  function buildPairingStatus() {
    const status = {
      active: pairing.active,
      phase: pairing.phase,
    };
    if (pairing.pairUrl !== undefined) {
      status.pairUrl = pairing.pairUrl;
    }
    if (pairing.expiresAt !== undefined) {
      status.expiresAt = pairing.expiresAt;
    }
    if (pairing.haUrl !== undefined) {
      status.haUrl = pairing.haUrl;
    }
    if (pairing.dashboards !== undefined) {
      status.dashboards = pairing.dashboards;
    }
    if (pairing.error !== undefined) {
      status.error = pairing.error;
    }
    return status;
  }

  function handlePairGet(urlObj, res) {
    const providedNonce = urlObj.searchParams.get('n');
    if (!pairing.nonce || !pkce.constantTimeEqual(providedNonce, pairing.nonce)) {
      sendHtml(
        res,
        403,
        pairingPage.renderErrorPage({
          title: 'Invalid Pairing Link',
          message:
            'This pairing link is invalid or has expired. Scan the QR code on your TV again.',
        }),
      );
      return;
    }

    sendHtml(
      res,
      200,
      pairingPage.renderUrlFormPage({
        nonce: pairing.nonce,
        defaultUrl: pairing.haUrl || '',
      }),
    );
  }

  function handleStartOauthPost(req, res) {
    readRequestBody(req, MAX_FORM_BODY_BYTES)
      .then(function (rawBody) {
        const form = querystring.parse(rawBody);
        const providedNonce = typeof form.n === 'string' ? form.n : '';
        if (!pairing.nonce || !pkce.constantTimeEqual(providedNonce, pairing.nonce)) {
          sendHtml(
            res,
            403,
            pairingPage.renderErrorPage({
              title: 'Invalid Pairing Session',
              message:
                'Your pairing session is invalid or expired. Scan the QR code on your TV again.',
            }),
          );
          return;
        }

        const rawHaUrl = typeof form.ha_url === 'string' ? form.ha_url : '';
        let normalizedHaUrl;
        try {
          normalizedHaUrl = pkce.validateHaUrl(rawHaUrl);
        } catch (err) {
          sendHtml(
            res,
            400,
            pairingPage.renderUrlFormPage({
              nonce: pairing.nonce,
              defaultUrl: rawHaUrl,
              error: err && err.message ? err.message : 'Invalid Home Assistant URL.',
            }),
          );
          return;
        }

        const pkcePair = pkce.createPkcePair();
        const state = pkce.generateRandomToken(24);
        const clientId = pairing.origin + '/';
        const redirectUri = pairing.origin + '/auth/callback';

        pairing.haUrl = normalizedHaUrl;
        pairing.oauthState = state;
        pairing.codeVerifier = pkcePair.codeVerifier;
        pairing.phase = 'awaiting_oauth';
        pairing.error = undefined;

        const authQuery = querystring.stringify({
          client_id: clientId,
          redirect_uri: redirectUri,
          state: state,
          code_challenge: pkcePair.codeChallenge,
          code_challenge_method: pkcePair.codeChallengeMethod,
        });

        res.writeHead(302, {
          Location: normalizedHaUrl + '/auth/authorize?' + authQuery,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        res.end();
      })
      .catch(function (err) {
        sendHtml(
          res,
          400,
          pairingPage.renderErrorPage({
            title: 'Invalid Request',
            message: err && err.message ? err.message : 'Could not read form submission.',
          }),
        );
      });
  }

  function handleAuthCallbackGet(urlObj, res) {
    const oauthError = urlObj.searchParams.get('error');
    if (oauthError) {
      pairing.phase = 'error';
      pairing.error = 'Home Assistant authorization was cancelled or denied.';
      pairing.oauthState = null;
      pairing.codeVerifier = null;
      sendHtml(
        res,
        400,
        pairingPage.renderErrorPage({
          title: 'Authorization Cancelled',
          message: pairing.error,
          retryUrl: pairing.pairUrl,
        }),
      );
      return;
    }

    const code = urlObj.searchParams.get('code');
    const state = urlObj.searchParams.get('state');

    if (
      !code ||
      !pairing.oauthState ||
      !pairing.codeVerifier ||
      !pairing.haUrl ||
      !pairing.origin ||
      !pkce.constantTimeEqual(state, pairing.oauthState)
    ) {
      sendHtml(
        res,
        403,
        pairingPage.renderErrorPage({
          title: 'State Verification Failed',
          message: 'OAuth state validation failed. Please restart pairing from your TV.',
          retryUrl: pairing.pairUrl,
        }),
      );
      return;
    }

    // Consume single-use OAuth state and PKCE verifier immediately
    const codeVerifier = pairing.codeVerifier;
    const haUrl = pairing.haUrl;
    const clientId = pairing.origin + '/';
    pairing.oauthState = null;
    pairing.codeVerifier = null;

    Promise.resolve()
      .then(function () {
        return tokenExchangeFn(haUrl, {
          grant_type: 'authorization_code',
          code: code,
          client_id: clientId,
          code_verifier: codeVerifier,
        });
      })
      .then(function (tokenResp) {
        if (!tokenResp || typeof tokenResp.access_token !== 'string' || !tokenResp.access_token) {
          throw new Error('Token exchange did not return an access token.');
        }

        const expiresInSec =
          typeof tokenResp.expires_in === 'number' && tokenResp.expires_in > 0
            ? tokenResp.expires_in
            : 1800;
        const expiresAt = Date.now() + expiresInSec * 1000;

        storage.saveCredentials({
          haUrl: haUrl,
          clientId: clientId,
          accessToken: tokenResp.access_token,
          refreshToken: tokenResp.refresh_token || '',
          expiresAt: expiresAt,
        });

        return Promise.resolve()
          .then(function () {
            return fetchDashboardsFn(haUrl, tokenResp.access_token);
          })
          .catch(function () {
            return [{ url_path: null, title: 'Overview', mode: 'storage' }];
          });
      })
      .then(function (dashboards) {
        const list =
          Array.isArray(dashboards) && dashboards.length > 0
            ? dashboards
            : [{ url_path: null, title: 'Overview', mode: 'storage' }];

        pairing.dashboards = list;
        pairing.phase = 'selecting_dashboard';
        pairing.error = undefined;

        const currentSettings = storage.loadSettings();
        sendHtml(
          res,
          200,
          pairingPage.renderDashboardPickerPage({
            nonce: pairing.nonce || '',
            haUrl: haUrl,
            dashboards: list,
            currentDashboard: currentSettings.dashboardUrlPath,
          }),
        );
      })
      .catch(function (err) {
        pairing.phase = 'error';
        pairing.error =
          err && err.message ? err.message : 'Failed to complete Home Assistant sign-in.';
        sendHtml(
          res,
          500,
          pairingPage.renderErrorPage({
            title: 'Sign-In Failed',
            message: pairing.error,
            retryUrl: pairing.pairUrl,
          }),
        );
      });
  }

  function handleSelectDashboardPost(req, res) {
    readRequestBody(req, MAX_FORM_BODY_BYTES)
      .then(function (rawBody) {
        const form = querystring.parse(rawBody);
        const providedNonce = typeof form.n === 'string' ? form.n : '';
        if (!pairing.nonce || !pkce.constantTimeEqual(providedNonce, pairing.nonce)) {
          sendHtml(
            res,
            403,
            pairingPage.renderErrorPage({
              title: 'Invalid Session',
              message: 'Pairing session is invalid or expired.',
            }),
          );
          return;
        }

        const creds = storage.loadCredentials();
        if (!creds || !creds.accessToken) {
          sendHtml(
            res,
            400,
            pairingPage.renderErrorPage({
              title: 'Not Signed In',
              message: 'Complete Home Assistant sign-in before selecting a dashboard.',
              retryUrl: pairing.pairUrl,
            }),
          );
          return;
        }

        const rawPath = typeof form.url_path === 'string' ? form.url_path : '';
        const urlPath = rawPath === '' ? null : rawPath;
        storage.saveSettings({ dashboardUrlPath: urlPath });

        let dashboardTitle = 'Overview';
        if (Array.isArray(pairing.dashboards)) {
          for (let i = 0; i < pairing.dashboards.length; i += 1) {
            if (pairing.dashboards[i].url_path === urlPath) {
              dashboardTitle = pairing.dashboards[i].title || dashboardTitle;
              break;
            }
          }
        } else if (urlPath) {
          dashboardTitle = urlPath;
        }

        pairing.phase = 'paired';
        pairing.active = false;
        pairing.error = undefined;

        sendHtml(
          res,
          200,
          pairingPage.renderCompletePage({
            dashboardTitle: dashboardTitle,
            haUrl: pairing.haUrl || creds.haUrl,
          }),
        );

        pairing.shutdownTimer = setTimeout(function () {
          stopServer('paired');
        }, 150);
      })
      .catch(function (err) {
        sendHtml(
          res,
          400,
          pairingPage.renderErrorPage({
            title: 'Selection Error',
            message: err && err.message ? err.message : 'Could not save dashboard selection.',
          }),
        );
      });
  }

  function handleRequest(req, res) {
    const remoteAddr = req.socket ? req.socket.remoteAddress : '';
    if (!pkce.isPrivateLanIp(remoteAddr)) {
      sendHtml(
        res,
        403,
        pairingPage.renderErrorPage({
          title: 'Local Network Only',
          message: 'Pairing is restricted to devices on the same private LAN.',
        }),
      );
      return;
    }

    let urlObj;
    try {
      urlObj = new URL(req.url || '/', pairing.origin || 'http://127.0.0.1');
    } catch {
      sendHtml(
        res,
        400,
        pairingPage.renderErrorPage({
          title: 'Bad Request',
          message: 'Malformed request URL.',
        }),
      );
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    const pathname = urlObj.pathname;

    if (method === 'GET' && pathname === '/pair') {
      handlePairGet(urlObj, res);
      return;
    }
    if (method === 'POST' && pathname === '/start-oauth') {
      handleStartOauthPost(req, res);
      return;
    }
    if (method === 'GET' && pathname === '/auth/callback') {
      handleAuthCallbackGet(urlObj, res);
      return;
    }
    if (method === 'POST' && pathname === '/select-dashboard') {
      handleSelectDashboardPost(req, res);
      return;
    }

    sendHtml(
      res,
      404,
      pairingPage.renderErrorPage({
        title: 'Not Found',
        message: 'The requested pairing page does not exist.',
      }),
    );
  }

  function getAuth() {
    const settings = storage.loadSettings();
    const creds = storage.loadCredentials();
    if (!creds || typeof creds.haUrl !== 'string' || typeof creds.accessToken !== 'string') {
      return Promise.resolve({
        configured: false,
        settings: settings,
      });
    }

    const result = {
      configured: true,
      haUrl: creds.haUrl,
      accessToken: creds.accessToken,
      settings: settings,
    };
    if (typeof creds.expiresAt === 'number') {
      result.expiresAt = creds.expiresAt;
    }
    return Promise.resolve(result);
  }

  function refreshToken() {
    const settings = storage.loadSettings();
    const creds = storage.loadCredentials();
    if (!creds || !creds.haUrl || !creds.refreshToken) {
      return Promise.reject(new Error('No stored Home Assistant refresh token.'));
    }

    const clientId = creds.clientId || creds.haUrl + '/';
    return Promise.resolve()
      .then(function () {
        return tokenExchangeFn(creds.haUrl, {
          grant_type: 'refresh_token',
          refresh_token: creds.refreshToken,
          client_id: clientId,
        });
      })
      .then(function (resp) {
        if (!resp || typeof resp.access_token !== 'string' || !resp.access_token) {
          throw new Error('Refresh response did not include an access token.');
        }

        const expiresInSec =
          typeof resp.expires_in === 'number' && resp.expires_in > 0 ? resp.expires_in : 1800;
        const expiresAt = Date.now() + expiresInSec * 1000;

        const updated = {
          haUrl: creds.haUrl,
          clientId: clientId,
          accessToken: resp.access_token,
          refreshToken: resp.refresh_token || creds.refreshToken,
          expiresAt: expiresAt,
        };
        storage.saveCredentials(updated);

        return {
          configured: true,
          haUrl: updated.haUrl,
          accessToken: updated.accessToken,
          expiresAt: updated.expiresAt,
          settings: settings,
        };
      });
  }

  function startPairing() {
    return stopServer('idle').then(function () {
      return new Promise(function (resolve, reject) {
        const srv = http.createServer(handleRequest);

        srv.on('connection', function (socket) {
          pairing.sockets.add(socket);
          socket.on('close', function () {
            pairing.sockets.delete(socket);
          });
        });

        srv.once('error', function (err) {
          reject(err);
        });

        srv.listen(0, listenHost, function () {
          const addr = srv.address();
          const port = addr && typeof addr === 'object' ? addr.port : 0;
          const ip = resolveLanIp();
          const nonce = pkce.generateRandomToken(24);
          const origin = 'http://' + ip + ':' + String(port);
          const pairUrl = origin + '/pair?n=' + encodeURIComponent(nonce);
          const expiresAt = Date.now() + pairingTimeoutMs;

          pairing.server = srv;
          pairing.active = true;
          pairing.phase = 'waiting_for_phone';
          pairing.nonce = nonce;
          pairing.origin = origin;
          pairing.pairUrl = pairUrl;
          pairing.expiresAt = expiresAt;
          pairing.oauthState = null;
          pairing.codeVerifier = null;
          pairing.dashboards = undefined;
          pairing.error = undefined;

          pairing.expireTimer = setTimeout(function () {
            stopServer('expired');
          }, pairingTimeoutMs);

          resolve(buildPairingStatus());
        });
      });
    });
  }

  function getPairingStatus() {
    return Promise.resolve(buildPairingStatus());
  }

  function stopPairing() {
    return stopServer('idle').then(function () {
      return { ok: true };
    });
  }

  function saveDashboard(urlPath) {
    try {
      const normalized = urlPath === '' ? null : urlPath;
      return Promise.resolve(storage.saveSettings({ dashboardUrlPath: normalized }));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function saveSettings(partial) {
    try {
      return Promise.resolve(storage.saveSettings(partial));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function disconnect() {
    const creds = storage.loadCredentials();
    return stopServer('idle')
      .then(function () {
        if (creds && creds.haUrl && creds.refreshToken) {
          return Promise.resolve()
            .then(function () {
              return tokenRevokeFn(creds.haUrl, creds.refreshToken);
            })
            .catch(function () {
              // Still disconnect locally even if HA server cannot be reached.
              return undefined;
            });
        }
        return undefined;
      })
      .then(function () {
        storage.clearCredentials();
        pairing.haUrl = undefined;
        pairing.dashboards = undefined;
        pairing.error = undefined;
        return { ok: true };
      });
  }

  return {
    getAuth: getAuth,
    refreshToken: refreshToken,
    startPairing: startPairing,
    getPairingStatus: getPairingStatus,
    stopPairing: stopPairing,
    saveDashboard: saveDashboard,
    saveSettings: saveSettings,
    disconnect: disconnect,
  };
}

module.exports = {
  createDrawerService: createDrawerService,
  defaultTokenExchange: defaultTokenExchange,
  defaultTokenRevoke: defaultTokenRevoke,
};
