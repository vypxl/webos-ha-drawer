'use strict';

/**
 * Escape HTML special characters to prevent XSS.
 * @param {unknown} value
 * @returns {string}
 */
function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Shared mobile-first HTML layout shell (zero external assets).
 * @param {string} title
 * @param {string} bodyHtml
 * @returns {string}
 */
function renderShell(title, bodyHtml) {
  return (
    '<!DOCTYPE html>\n' +
    '<html lang="en">\n' +
    '<head>\n' +
    '  <meta charset="utf-8">\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '  <meta name="color-scheme" content="dark">\n' +
    '  <title>' +
    escapeHtml(title) +
    ' — HA Drawer</title>\n' +
    '  <style>\n' +
    '    * { box-sizing: border-box; }\n' +
    '    body {\n' +
    '      margin: 0;\n' +
    '      min-height: 100vh;\n' +
    '      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;\n' +
    '      background: radial-gradient(circle at top, #132540 0%, #09111f 65%, #060b14 100%);\n' +
    '      color: #f1f5f9;\n' +
    '      display: flex;\n' +
    '      align-items: center;\n' +
    '      justify-content: center;\n' +
    '      padding: 20px;\n' +
    '    }\n' +
    '    .card {\n' +
    '      width: 100%;\n' +
    '      max-width: 440px;\n' +
    '      background: rgba(15, 23, 42, 0.88);\n' +
    '      border: 1px solid rgba(56, 189, 248, 0.24);\n' +
    '      border-radius: 20px;\n' +
    '      padding: 28px 24px;\n' +
    '      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);\n' +
    '    }\n' +
    '    .badge {\n' +
    '      display: inline-block;\n' +
    '      font-size: 12px;\n' +
    '      font-weight: 600;\n' +
    '      letter-spacing: 0.06em;\n' +
    '      text-transform: uppercase;\n' +
    '      color: #38bdf8;\n' +
    '      background: rgba(56, 189, 248, 0.12);\n' +
    '      border: 1px solid rgba(56, 189, 248, 0.28);\n' +
    '      border-radius: 999px;\n' +
    '      padding: 4px 12px;\n' +
    '      margin-bottom: 14px;\n' +
    '    }\n' +
    '    h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.25; }\n' +
    '    p { margin: 0 0 18px; color: #94a3b8; font-size: 15px; line-height: 1.5; }\n' +
    '    label { display: block; font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #e2e8f0; }\n' +
    '    input[type="url"] {\n' +
    '      width: 100%;\n' +
    '      padding: 14px 16px;\n' +
    '      font-size: 16px;\n' +
    '      color: #f8fafc;\n' +
    '      background: rgba(2, 6, 23, 0.7);\n' +
    '      border: 1px solid rgba(148, 163, 184, 0.35);\n' +
    '      border-radius: 12px;\n' +
    '      outline: none;\n' +
    '      margin-bottom: 16px;\n' +
    '    }\n' +
    '    input[type="url"]:focus {\n' +
    '      border-color: #38bdf8;\n' +
    '      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);\n' +
    '    }\n' +
    '    .btn {\n' +
    '      display: block;\n' +
    '      width: 100%;\n' +
    '      padding: 14px 18px;\n' +
    '      font-size: 16px;\n' +
    '      font-weight: 600;\n' +
    '      text-align: center;\n' +
    '      text-decoration: none;\n' +
    '      color: #041322;\n' +
    '      background: linear-gradient(135deg, #38bdf8 0%, #22d3ee 100%);\n' +
    '      border: none;\n' +
    '      border-radius: 12px;\n' +
    '      cursor: pointer;\n' +
    '    }\n' +
    '    .btn:active { opacity: 0.9; }\n' +
    '    .error-box {\n' +
    '      background: rgba(239, 68, 68, 0.14);\n' +
    '      border: 1px solid rgba(248, 113, 113, 0.45);\n' +
    '      color: #fecaca;\n' +
    '      border-radius: 12px;\n' +
    '      padding: 12px 14px;\n' +
    '      font-size: 14px;\n' +
    '      margin-bottom: 16px;\n' +
    '    }\n' +
    '    .dash-list { display: flex; flex-direction: column; gap: 10px; }\n' +
    '    .dash-btn {\n' +
    '      display: flex;\n' +
    '      align-items: center;\n' +
    '      justify-content: space-between;\n' +
    '      width: 100%;\n' +
    '      padding: 15px 16px;\n' +
    '      text-align: left;\n' +
    '      color: #f8fafc;\n' +
    '      background: rgba(30, 41, 59, 0.72);\n' +
    '      border: 1px solid rgba(148, 163, 184, 0.25);\n' +
    '      border-radius: 14px;\n' +
    '      cursor: pointer;\n' +
    '      font-size: 16px;\n' +
    '      font-weight: 600;\n' +
    '    }\n' +
    '    .dash-btn:hover, .dash-btn:focus {\n' +
    '      border-color: #38bdf8;\n' +
    '      background: rgba(56, 189, 248, 0.14);\n' +
    '      outline: none;\n' +
    '    }\n' +
    '    .dash-meta {\n' +
    '      display: block;\n' +
    '      font-size: 12px;\n' +
    '      font-weight: 400;\n' +
    '      color: #94a3b8;\n' +
    '      margin-top: 2px;\n' +
    '    }\n' +
    '    .dash-arrow { color: #38bdf8; font-size: 18px; margin-left: 12px; }\n' +
    '    .meta-box {\n' +
    '      background: rgba(2, 6, 23, 0.55);\n' +
    '      border: 1px solid rgba(148, 163, 184, 0.2);\n' +
    '      border-radius: 12px;\n' +
    '      padding: 14px 16px;\n' +
    '      margin-bottom: 18px;\n' +
    '      font-size: 14px;\n' +
    '      color: #cbd5e1;\n' +
    '    }\n' +
    '    .meta-box strong { color: #f8fafc; }\n' +
    '    .hint { font-size: 13px; color: #64748b; margin-top: 14px; margin-bottom: 0; }\n' +
    '  </style>\n' +
    '</head>\n' +
    '<body>\n' +
    '  <main class="card">\n' +
    bodyHtml +
    '  </main>\n' +
    '</body>\n' +
    '</html>\n'
  );
}

/**
 * Render the initial Home Assistant URL setup page.
 * @param {{ nonce: string, defaultUrl?: string, error?: string }} params
 * @returns {string}
 */
function renderUrlFormPage(params) {
  const opts = params || {};
  const errorBlock = opts.error
    ? '    <div class="error-box" role="alert">' + escapeHtml(opts.error) + '</div>\n'
    : '';

  const body =
    '    <div class="badge">LG webOS HA Drawer</div>\n' +
    '    <h1>Connect Home Assistant</h1>\n' +
    '    <p>Enter your Home Assistant URL to sign in securely with OAuth2 and pair with your TV.</p>\n' +
    errorBlock +
    '    <form method="POST" action="/start-oauth">\n' +
    '      <input type="hidden" name="n" value="' +
    escapeHtml(opts.nonce || '') +
    '">\n' +
    '      <label for="ha_url">Home Assistant URL</label>\n' +
    '      <input id="ha_url" name="ha_url" type="url" required ' +
    'placeholder="http://homeassistant.local:8123" ' +
    'value="' +
    escapeHtml(opts.defaultUrl || '') +
    '" autocomplete="url" autocapitalize="none" spellcheck="false">\n' +
    '      <button class="btn" type="submit">Continue to Home Assistant</button>\n' +
    '    </form>\n' +
    '    <p class="hint">Must use http:// or https:// without embedded credentials.</p>\n';

  return renderShell('Pair TV', body);
}

/**
 * Render the dashboard picker page shown after OAuth2 token exchange.
 * @param {{ nonce: string, haUrl?: string, dashboards?: Array<{ url_path: string | null, title: string, mode?: string }>, currentDashboard?: string | null }} params
 * @returns {string}
 */
function renderDashboardPickerPage(params) {
  const opts = params || {};
  const dashboards =
    Array.isArray(opts.dashboards) && opts.dashboards.length > 0
      ? opts.dashboards
      : [{ url_path: null, title: 'Overview', mode: 'storage' }];

  let itemsHtml = '';
  for (let i = 0; i < dashboards.length; i += 1) {
    const dash = dashboards[i];
    const pathValue =
      dash.url_path === null || dash.url_path === undefined ? '' : String(dash.url_path);
    const subtitle = dash.url_path ? '/' + dash.url_path : 'Default dashboard';
    const isCurrent =
      (opts.currentDashboard === null && dash.url_path === null) ||
      (typeof opts.currentDashboard === 'string' && opts.currentDashboard === dash.url_path);
    const activeSuffix = isCurrent ? ' (Current)' : '';

    itemsHtml +=
      '        <button class="dash-btn" type="submit" name="url_path" value="' +
      escapeHtml(pathValue) +
      '">\n' +
      '          <span>' +
      escapeHtml(dash.title || 'Dashboard') +
      escapeHtml(activeSuffix) +
      '<span class="dash-meta">' +
      escapeHtml(subtitle) +
      '</span></span>\n' +
      '          <span class="dash-arrow" aria-hidden="true">&#8250;</span>\n' +
      '        </button>\n';
  }

  const body =
    '    <div class="badge">Step 2 of 2</div>\n' +
    '    <h1>Choose a Dashboard</h1>\n' +
    '    <p>Select which Home Assistant dashboard to show in your TV overlay drawer.</p>\n' +
    (opts.haUrl
      ? '    <div class="meta-box">Connected to <strong>' +
        escapeHtml(opts.haUrl) +
        '</strong></div>\n'
      : '') +
    '    <form method="POST" action="/select-dashboard">\n' +
    '      <input type="hidden" name="n" value="' +
    escapeHtml(opts.nonce || '') +
    '">\n' +
    '      <div class="dash-list">\n' +
    itemsHtml +
    '      </div>\n' +
    '    </form>\n';

  return renderShell('Select Dashboard', body);
}

/**
 * Render the pairing complete confirmation page.
 * @param {{ dashboardTitle?: string, haUrl?: string }} params
 * @returns {string}
 */
function renderCompletePage(params) {
  const opts = params || {};
  const dashTitle = opts.dashboardTitle || 'Overview';

  const body =
    '    <div class="badge">Pairing Complete</div>\n' +
    '    <h1>Your TV Is Ready</h1>\n' +
    '    <p>HA Drawer is now paired and loading your selected dashboard on the TV.</p>\n' +
    '    <div class="meta-box">\n' +
    '      <div>Dashboard: <strong>' +
    escapeHtml(dashTitle) +
    '</strong></div>\n' +
    (opts.haUrl
      ? '      <div style="margin-top:6px;">Server: <strong>' +
        escapeHtml(opts.haUrl) +
        '</strong></div>\n'
      : '') +
    '    </div>\n' +
    '    <p class="hint">The temporary pairing server is shutting down automatically. You may close this tab.</p>\n';

  return renderShell('Paired', body);
}

/**
 * Render an error page.
 * @param {{ title?: string, message?: string, retryUrl?: string }} params
 * @returns {string}
 */
function renderErrorPage(params) {
  const opts = params || {};
  const title = opts.title || 'Pairing Error';
  const message =
    opts.message || 'Something went wrong during pairing. Please try again from your TV.';
  const retryBlock = opts.retryUrl
    ? '    <a class="btn" href="' + escapeHtml(opts.retryUrl) + '">Try Again</a>\n'
    : '';

  const body =
    '    <div class="badge">HA Drawer</div>\n' +
    '    <h1>' +
    escapeHtml(title) +
    '</h1>\n' +
    '    <div class="error-box" role="alert">' +
    escapeHtml(message) +
    '</div>\n' +
    retryBlock;

  return renderShell(title, body);
}

module.exports = {
  escapeHtml: escapeHtml,
  renderUrlFormPage: renderUrlFormPage,
  renderDashboardPickerPage: renderDashboardPickerPage,
  renderCompletePage: renderCompletePage,
  renderErrorPage: renderErrorPage,
};
