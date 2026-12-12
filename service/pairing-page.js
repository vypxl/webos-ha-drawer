'use strict';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderShell(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <title>${escapeHtml(title)} — HA Drawer</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: radial-gradient(circle at top, #132540 0%, #09111f 65%, #060b14 100%);
      color: #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(56, 189, 248, 0.24);
      border-radius: 20px;
      padding: 28px 24px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    .badge {
      display: inline-block;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.28);
      border-radius: 999px;
      padding: 4px 12px;
      margin-bottom: 14px;
    }
    h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.25; }
    p { margin: 0 0 18px; color: #94a3b8; font-size: 15px; line-height: 1.5; }
    label { display: block; font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #e2e8f0; }
    input[type="url"] {
      width: 100%;
      padding: 14px 16px;
      font-size: 16px;
      color: #f8fafc;
      background: rgba(2, 6, 23, 0.7);
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 12px;
      outline: none;
      margin-bottom: 16px;
    }
    input[type="url"]:focus {
      border-color: #38bdf8;
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
    }
    .btn {
      display: block;
      width: 100%;
      padding: 14px 18px;
      font-size: 16px;
      font-weight: 600;
      text-align: center;
      text-decoration: none;
      color: #041322;
      background: linear-gradient(135deg, #38bdf8 0%, #22d3ee 100%);
      border: none;
      border-radius: 12px;
      cursor: pointer;
    }
    .btn:active { opacity: 0.9; }
    .error-box {
      background: rgba(239, 68, 68, 0.14);
      border: 1px solid rgba(248, 113, 113, 0.45);
      color: #fecaca;
      border-radius: 12px;
      padding: 12px 14px;
      font-size: 14px;
      margin-bottom: 16px;
    }
    .dash-list { display: flex; flex-direction: column; gap: 10px; }
    .dash-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 15px 16px;
      text-align: left;
      color: #f8fafc;
      background: rgba(30, 41, 59, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 14px;
      cursor: pointer;
      font-size: 16px;
      font-weight: 600;
    }
    .dash-btn:hover, .dash-btn:focus {
      border-color: #38bdf8;
      background: rgba(56, 189, 248, 0.14);
      outline: none;
    }
    .dash-meta {
      display: block;
      font-size: 12px;
      font-weight: 400;
      color: #94a3b8;
      margin-top: 2px;
    }
    .dash-arrow { color: #38bdf8; font-size: 18px; margin-left: 12px; }
    .meta-box {
      background: rgba(2, 6, 23, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 18px;
      font-size: 14px;
      color: #cbd5e1;
    }
    .meta-box strong { color: #f8fafc; }
    .hint { font-size: 13px; color: #64748b; margin-top: 14px; margin-bottom: 0; }
  </style>
</head>
<body>
  <main class="card">${body}</main>
</body>
</html>`;
}

function renderUrlFormPage({ nonce, defaultUrl, error }) {
  return renderShell(
    'Pair TV',
    `
    <div class="badge">HA Drawer</div>
    <h1>Connect Home Assistant</h1>
    <p>Enter your Home Assistant URL.</p>
    ${error ? `<div class="error-box" role="alert">${escapeHtml(error)}</div>` : ''}
    <form method="POST" action="/start-oauth">
      <input type="hidden" name="n" value="${escapeHtml(nonce)}">
      <label for="ha_url">Home Assistant URL</label>
      <input id="ha_url" name="ha_url" type="url" required
        placeholder="http://homeassistant.local:8123" value="${escapeHtml(defaultUrl)}"
        autocomplete="url" autocapitalize="none" spellcheck="false">
      <button class="btn" type="submit">Continue to Home Assistant</button>
    </form>
    <p class="hint">Use http:// or https:// without a username or password.</p>`,
  );
}

function renderDashboardPickerPage({ nonce, haUrl, dashboards, currentDashboard }) {
  const items = dashboards.map(
    ({ url_path: path, title }) => `
    <button class="dash-btn" type="submit" name="url_path" value="${escapeHtml(path)}">
      <span>${escapeHtml(title || 'Dashboard')}${currentDashboard === path ? ' (Current)' : ''}
        <span class="dash-meta">${path ? '/' + escapeHtml(path) : 'Default dashboard'}</span>
      </span>
      <span class="dash-arrow" aria-hidden="true">&#8250;</span>
    </button>`,
  );
  return renderShell(
    'Select Dashboard',
    `
    <div class="badge">Step 2 of 2</div>
    <h1>Choose a dashboard for your TV</h1>
    <div class="meta-box">Connected to <strong>${escapeHtml(haUrl)}</strong></div>
    <form method="POST" action="/select-dashboard">
      <input type="hidden" name="n" value="${escapeHtml(nonce)}">
      <div class="dash-list">${items.join('')}</div>
    </form>`,
  );
}

function renderCompletePage({ dashboardTitle, haUrl }) {
  return renderShell(
    'Paired',
    `
    <div class="badge">HA Drawer</div>
    <h1>TV paired</h1>
    <p>Your TV is loading <strong>${escapeHtml(dashboardTitle)}</strong> from ${escapeHtml(haUrl)}.</p>
    <p class="hint">You can close this tab.</p>`,
  );
}

function renderErrorPage({ title = 'Pairing failed', message }) {
  return renderShell(
    title,
    `
    <div class="badge">HA Drawer</div>
    <h1>${escapeHtml(title)}</h1>
    <div class="error-box" role="alert">${escapeHtml(message)}</div>`,
  );
}

module.exports = {
  renderUrlFormPage,
  renderDashboardPickerPage,
  renderCompletePage,
  renderErrorPage,
};
