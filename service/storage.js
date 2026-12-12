'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const VALID_IDLE_TIMEOUTS = [0, 30, 60, 120];

const DEFAULT_SETTINGS = {
  dashboardUrlPath: null,
  idleTimeoutSeconds: 60,
};

function resolveDataDir(customDir) {
  if (typeof customDir === 'string' && customDir.trim()) {
    return customDir;
  }
  if (process.env.WEBOS_HA_DRAWER_DATA_DIR && process.env.WEBOS_HA_DRAWER_DATA_DIR.trim()) {
    return process.env.WEBOS_HA_DRAWER_DATA_DIR;
  }
  // Retain the original data directory across the TV app ID change.
  return path.join(os.homedir(), '.local', 'share', 'com.webos.ha.drawer');
}

function ensureSecureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Ignore chmod failures on filesystems that do not support POSIX permissions.
  }
}

function atomicWriteJson(targetPath, data, fileMode) {
  const dir = path.dirname(targetPath);
  ensureSecureDir(dir);

  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  const serialized = JSON.stringify(data, null, 2) + '\n';

  try {
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: fileMode });
    try {
      fs.chmodSync(tmpPath, fileMode);
    } catch {
      // Ignore chmod failures on filesystems that do not support POSIX permissions.
    }
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

function createStorage(options) {
  const opts = options || {};
  const dataDir = resolveDataDir(opts.dataDir);
  const credentialsPath = path.join(dataDir, 'credentials.json');
  const settingsPath = path.join(dataDir, 'settings.json');

  function readCredentials() {
    let content;
    try {
      content = fs.readFileSync(credentialsPath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw new Error('Could not read saved credentials.', { cause: err });
    }
    // Avoid sending parser errors containing token fragments over Luna.
    try {
      const creds = JSON.parse(content);
      if (
        typeof creds?.haUrl === 'string' &&
        creds.haUrl &&
        typeof creds.accessToken === 'string' &&
        creds.accessToken
      )
        return creds;
    } catch {
      // Report malformed JSON and invalid records identically.
    }
    throw new Error('Saved credentials are invalid. Pair again.');
  }

  function writeCredentials(creds) {
    if (!creds || typeof creds !== 'object') {
      throw new Error('Credentials must be an object.');
    }
    atomicWriteJson(credentialsPath, creds, 0o600);
  }

  function removeCredentials() {
    try {
      fs.unlinkSync(credentialsPath);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  function readSettings() {
    const settings = { ...DEFAULT_SETTINGS };
    try {
      const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      if (typeof raw?.dashboardUrlPath === 'string')
        settings.dashboardUrlPath = raw.dashboardUrlPath || null;
      if (VALID_IDLE_TIMEOUTS.includes(raw?.idleTimeoutSeconds))
        settings.idleTimeoutSeconds = raw.idleTimeoutSeconds;
    } catch {
      // Preferences are optional.
    }
    return settings;
  }

  function writeSettings(partial) {
    if (!partial || typeof partial !== 'object') {
      throw new Error('Settings update must be an object.');
    }

    const next = readSettings();
    const { idleTimeoutSeconds, dashboardUrlPath } = partial;
    if (idleTimeoutSeconds !== undefined) {
      if (!VALID_IDLE_TIMEOUTS.includes(idleTimeoutSeconds)) {
        throw new Error('idleTimeoutSeconds must be one of 0, 30, 60, or 120.');
      }
      next.idleTimeoutSeconds = idleTimeoutSeconds;
    }
    if (dashboardUrlPath !== undefined) {
      if (dashboardUrlPath !== null && typeof dashboardUrlPath !== 'string') {
        throw new Error('dashboardUrlPath must be a string or null.');
      }
      next.dashboardUrlPath = dashboardUrlPath || null;
    }

    atomicWriteJson(settingsPath, next, 0o644);
    return next;
  }

  return {
    dataDir,
    credentialsPath,
    settingsPath,
    loadCredentials: readCredentials,
    saveCredentials: writeCredentials,
    clearCredentials: removeCredentials,
    loadSettings: readSettings,
    saveSettings: writeSettings,
  };
}

module.exports = { createStorage };
