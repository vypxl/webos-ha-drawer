'use strict';

const crypto = require('crypto');
const net = require('net');
const os = require('os');

/**
 * Encode a Buffer to base64url without padding (Node 12+ compatible).
 * @param {Buffer} buf
 * @returns {string}
 */
function toBase64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generate a cryptographically secure random base64url token.
 * @param {number} [bytes=32]
 * @returns {string}
 */
function generateRandomToken(bytes) {
  const size = typeof bytes === 'number' && bytes > 0 ? Math.floor(bytes) : 32;
  return toBase64Url(crypto.randomBytes(size));
}

/**
 * Create an OAuth2 PKCE S256 verifier/challenge pair.
 * @returns {{ codeVerifier: string, codeChallenge: string, codeChallengeMethod: 'S256' }}
 */
function createPkcePair() {
  const codeVerifier = generateRandomToken(32);
  const hash = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest();
  const codeChallenge = toBase64Url(hash);
  return {
    codeVerifier: codeVerifier,
    codeChallenge: codeChallenge,
    codeChallengeMethod: 'S256',
  };
}

/**
 * Constant-time string comparison using crypto.timingSafeEqual on UTF-8 buffers.
 * Returns false on mismatched lengths or non-string inputs.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validate and normalize a Home Assistant base URL.
 * Accepts http: or https:, rejects credentials-in-URL and empty hosts,
 * and returns a normalized URL without trailing slashes.
 * @param {string} raw
 * @returns {string}
 */
function validateHaUrl(raw) {
  if (typeof raw !== 'string') {
    throw new Error('Home Assistant URL must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Home Assistant URL is required.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid Home Assistant URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Home Assistant URL must use http:// or https://.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Home Assistant URL must not contain embedded credentials.');
  }

  if (!parsed.hostname) {
    throw new Error('Home Assistant URL must include a hostname.');
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/g, '');
  return parsed.origin + normalizedPath;
}

/**
 * Parse a dotted-quad IPv4 string into 4 numeric octets, or null if invalid.
 * @param {string} ip
 * @returns {number[] | null}
 */
function parseIpv4(ip) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) {
    return null;
  }
  const octets = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
  for (let i = 0; i < 4; i += 1) {
    if (octets[i] < 0 || octets[i] > 255) {
      return null;
    }
  }
  return octets;
}

/**
 * Check whether an IPv4 address belongs to loopback, RFC1918, or link-local ranges.
 * @param {string} ip
 * @returns {boolean}
 */
function isPrivateIpv4(ip) {
  const octets = parseIpv4(ip);
  if (!octets) {
    return false;
  }
  const a = octets[0];
  const b = octets[1];

  // Loopback: 127.0.0.0/8
  if (a === 127) {
    return true;
  }
  // RFC1918: 10.0.0.0/8
  if (a === 10) {
    return true;
  }
  // RFC1918: 172.16.0.0/12
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  // RFC1918: 192.168.0.0/16
  if (a === 192 && b === 168) {
    return true;
  }
  // Link-local: 169.254.0.0/16
  if (a === 169 && b === 254) {
    return true;
  }
  return false;
}

/**
 * Expand a valid IPv6 address (without zone or embedded IPv4) into eight 16-bit integers.
 * @param {string} ip
 * @returns {number[] | null}
 */
function expandIpv6(ip) {
  const parts = ip.split('::');
  if (parts.length > 2) {
    return null;
  }
  const left = parts[0] ? parts[0].split(':') : [];
  const right = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if ((parts.length === 1 && missing !== 0) || (parts.length === 2 && missing < 0)) {
    return null;
  }

  const groups = [];
  for (let i = 0; i < left.length; i += 1) {
    groups.push(parseInt(left[i], 16));
  }
  for (let i = 0; i < missing; i += 1) {
    groups.push(0);
  }
  for (let i = 0; i < right.length; i += 1) {
    groups.push(parseInt(right[i], 16));
  }
  if (groups.length !== 8) {
    return null;
  }
  for (let i = 0; i < 8; i += 1) {
    if (Number.isNaN(groups[i]) || groups[i] < 0 || groups[i] > 0xffff) {
      return null;
    }
  }
  return groups;
}

/**
 * Check whether an IPv4 or IPv6 address is a private LAN / loopback / link-local / ULA peer.
 * Rejects public IP addresses.
 * @param {string | undefined | null} addr
 * @returns {boolean}
 */
function isPrivateLanIp(addr) {
  if (typeof addr !== 'string') {
    return false;
  }
  let ip = addr.trim();
  if (!ip) {
    return false;
  }

  // Strip optional brackets [::1] and IPv6 zone index (%eth0)
  if (ip.charAt(0) === '[' && ip.charAt(ip.length - 1) === ']') {
    ip = ip.slice(1, -1);
  }
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }
  ip = ip.toLowerCase();

  // Direct IPv4
  if (net.isIPv4(ip)) {
    return isPrivateIpv4(ip);
  }

  // Must be valid IPv6 from here
  if (!net.isIPv6(ip)) {
    return false;
  }

  // IPv4-mapped IPv6 in dotted form: ::ffff:192.168.1.5
  if (ip.indexOf('::ffff:') === 0) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIpv4(mapped);
    }
  }

  const groups = expandIpv6(ip);
  if (!groups) {
    return false;
  }

  // IPv4-mapped IPv6 in hex form: 0:0:0:0:0:ffff:xxxx:yyyy
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const v4 =
      String((groups[6] >> 8) & 0xff) +
      '.' +
      String(groups[6] & 0xff) +
      '.' +
      String((groups[7] >> 8) & 0xff) +
      '.' +
      String(groups[7] & 0xff);
    return isPrivateIpv4(v4);
  }

  // IPv6 loopback: ::1
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0 &&
    groups[6] === 0 &&
    groups[7] === 1
  ) {
    return true;
  }

  // IPv6 link-local: fe80::/10
  if ((groups[0] & 0xffc0) === 0xfe80) {
    return true;
  }

  // IPv6 Unique Local Address (ULA): fc00::/7
  if ((groups[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  return false;
}

/**
 * Find the first non-internal private IPv4 address from os.networkInterfaces().
 * Prefers RFC1918 addresses over link-local, falling back to '127.0.0.1'.
 * @returns {string}
 */
function getLanIpv4() {
  const interfaces = os.networkInterfaces();
  const names = Object.keys(interfaces);
  let linkLocalFallback = null;

  for (let i = 0; i < names.length; i += 1) {
    const entries = interfaces[names[i]];
    if (!Array.isArray(entries)) {
      continue;
    }
    for (let j = 0; j < entries.length; j += 1) {
      const entry = entries[j];
      if (!entry || entry.internal) {
        continue;
      }
      const isV4 = entry.family === 'IPv4' || entry.family === 4;
      if (!isV4 || !isPrivateIpv4(entry.address)) {
        continue;
      }
      if (entry.address.indexOf('169.254.') === 0) {
        if (!linkLocalFallback) {
          linkLocalFallback = entry.address;
        }
      } else {
        return entry.address;
      }
    }
  }

  return linkLocalFallback || '127.0.0.1';
}

module.exports = {
  generateRandomToken: generateRandomToken,
  createPkcePair: createPkcePair,
  constantTimeEqual: constantTimeEqual,
  validateHaUrl: validateHaUrl,
  isPrivateLanIp: isPrivateLanIp,
  getLanIpv4: getLanIpv4,
};
