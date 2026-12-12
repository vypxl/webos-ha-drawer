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

/**
 * Resolve the storage directory path.
 * @param {string} [customDir]
 * @returns {string}
 */
function resolveDataDir(customDir) {
  if (typeof customDir === 'string' && customDir.trim()) {
    return customDir;
  }
  if (process.env.WEBOS_HA_DRAWER_DATA_DIR && process.env.WEBOS_HA_DRAWER_DATA_DIR.trim()) {
    return process.env.WEBOS_HA_DRAWER_DATA_DIR;
  }
  return path.join(os.homedir(), '.local', 'share', 'com.webos.ha.drawer');
}

/**
 * Ensure directory exists with 0700 permissions.
 * @param {string} dir
 */
function ensureSecureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Ignore chmod failures on filesystems that do not support POSIX permissions.
  }
}

/**
 * Atomically write JSON data to a target file via a temporary file + chmod + rename.
 * @param {string} targetPath
 * @param {unknown} data
 * @param {number} fileMode
 */
function atomicWriteJson(targetPath, data, fileMode) {
  const dir = path.dirname(targetPath);
  ensureSecureDir(dir);

  const tmpName =
    path.basename(targetPath) +
    '.' +
    String(process.pid) +
    '.' +
    crypto.randomBytes(6).toString('hex') +
    '.tmp';
  const tmpPath = path.join(dir, tmpName);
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

/**
 * Validate and sanitize a settings object read from disk.
 * @param {unknown} raw
 * @returns {{ dashboardUrlPath: string | null, idleTimeoutSeconds: 0 | 30 | 60 | 120 }}
 */
function sanitizeLoadedSettings(raw) {
  const out = {
    dashboardUrlPath: DEFAULT_SETTINGS.dashboardUrlPath,
    idleTimeoutSeconds: DEFAULT_SETTINGS.idleTimeoutSeconds,
  };
  if (!raw || typeof raw !== 'object') {
    return out;
  }
  if (raw.dashboardUrlPath === null) {
    out.dashboardUrlPath = null;
  } else if (typeof raw.dashboardUrlPath === 'string') {
    out.dashboardUrlPath = raw.dashboardUrlPath === '' ? null : raw.dashboardUrlPath;
  }
  if (VALID_IDLE_TIMEOUTS.indexOf(raw.idleTimeoutSeconds) !== -1) {
    out.idleTimeoutSeconds = raw.idleTimeoutSeconds;
  }
  return out;
}

/**
 * Create a storage instance bound to a specific data directory.
 * @param {{ dataDir?: string }} [options]
 */
function createStorage(options) {
  const opts = options || {};
  const dataDir = resolveDataDir(opts.dataDir);
  const credentialsPath = path.join(dataDir, 'credentials.json');
  const settingsPath = path.join(dataDir, 'settings.json');

  function readCredentials() {
    try {
      const content = fs.readFileSync(credentialsPath, 'utf8');
      const parsed = JSON.parse(content);
      if (!parsed || typeof parsed !== 'object') {
        return null;
      }
      return parsed;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return null;
      }
      return null;
    }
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
    try {
      const content = fs.readFileSync(settingsPath, 'utf8');
      return sanitizeLoadedSettings(JSON.parse(content));
    } catch {
      return {
        dashboardUrlPath: DEFAULT_SETTINGS.dashboardUrlPath,
        idleTimeoutSeconds: DEFAULT_SETTINGS.idleTimeoutSeconds,
      };
    }
  }

  function writeSettings(partial) {
    if (!partial || typeof partial !== 'object') {
      throw new Error('Settings update must be an object.');
    }

    const current = readSettings();
    const next = {
      dashboardUrlPath: current.dashboardUrlPath,
      idleTimeoutSeconds: current.idleTimeoutSeconds,
    };

    if (
      Object.prototype.hasOwnProperty.call(partial, 'idleTimeoutSeconds') &&
      partial.idleTimeoutSeconds !== undefined
    ) {
      if (VALID_IDLE_TIMEOUTS.indexOf(partial.idleTimeoutSeconds) === -1) {
        throw new Error('idleTimeoutSeconds must be one of 0, 30, 60, or 120.');
      }
      next.idleTimeoutSeconds = partial.idleTimeoutSeconds;
    }

    if (
      Object.prototype.hasOwnProperty.call(partial, 'dashboardUrlPath') &&
      partial.dashboardUrlPath !== undefined
    ) {
      if (partial.dashboardUrlPath !== null && typeof partial.dashboardUrlPath !== 'string') {
        throw new Error('dashboardUrlPath must be a string or null.');
      }
      next.dashboardUrlPath = partial.dashboardUrlPath === '' ? null : partial.dashboardUrlPath;
    }

    atomicWriteJson(settingsPath, next, 0o644);
    return next;
  }

  return {
    dataDir: dataDir,
    credentialsPath: credentialsPath,
    settingsPath: settingsPath,
    loadCredentials: readCredentials,
    saveCredentials: writeCredentials,
    clearCredentials: removeCredentials,
    loadSettings: readSettings,
    saveSettings: writeSettings,
  };
}

function loadCredentials(options) {
  return createStorage(options).loadCredentials();
}

function saveCredentials(creds, options) {
  return createStorage(options).saveCredentials(creds);
}

function clearCredentials(options) {
  return createStorage(options).clearCredentials();
}

function loadSettings(options) {
  return createStorage(options).loadSettings();
}

function saveSettings(partial, options) {
  return createStorage(options).saveSettings(partial);
}

module.exports = {
  VALID_IDLE_TIMEOUTS: VALID_IDLE_TIMEOUTS,
  DEFAULT_SETTINGS: DEFAULT_SETTINGS,
  resolveDataDir: resolveDataDir,
  createStorage: createStorage,
  loadCredentials: loadCredentials,
  saveCredentials: saveCredentials,
  clearCredentials: clearCredentials,
  loadSettings: loadSettings,
  saveSettings: saveSettings,
};
