'use strict';

const crypto = require('crypto');

function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function createPkcePair() {
  const codeVerifier = generateRandomToken();
  return {
    codeVerifier,
    codeChallenge: crypto.createHash('sha256').update(codeVerifier).digest('base64url'),
    codeChallengeMethod: 'S256',
  };
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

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

module.exports = { generateRandomToken, createPkcePair, constantTimeEqual, validateHaUrl };
