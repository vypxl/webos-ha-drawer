// @vitest-environment node
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const pkce = require('../service/pkce.js') as {
  generateRandomToken: (bytes?: number) => string;
  createPkcePair: () => {
    codeVerifier: string;
    codeChallenge: string;
    codeChallengeMethod: 'S256';
  };
  constantTimeEqual: (a: unknown, b: unknown) => boolean;
  validateHaUrl: (raw: string) => string;
};
const { isPrivateLanIp } = require('../service/lan.js') as {
  isPrivateLanIp: (addr: string | undefined | null) => boolean;
};

describe('service/pkce', () => {
  it('generates valid S256 PKCE verifier and challenge', () => {
    const pair = pkce.createPkcePair();
    expect(pair.codeChallengeMethod).toBe('S256');
    expect(pair.codeVerifier.length).toBeGreaterThanOrEqual(43);

    const expected = crypto
      .createHash('sha256')
      .update(pair.codeVerifier, 'utf8')
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    expect(pair.codeChallenge).toBe(expected);
  });

  it('performs constant-time comparison safely', () => {
    expect(pkce.constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(pkce.constantTimeEqual('abc123', 'abc124')).toBe(false);
    expect(pkce.constantTimeEqual('short', 'longer-string')).toBe(false);
    expect(pkce.constantTimeEqual(null, 'abc')).toBe(false);
    expect(pkce.constantTimeEqual('abc', undefined)).toBe(false);
  });

  it('validates and normalizes Home Assistant URLs while rejecting credentials and invalid protocols', () => {
    expect(pkce.validateHaUrl('http://homeassistant.local:8123/')).toBe(
      'http://homeassistant.local:8123',
    );
    expect(pkce.validateHaUrl('https://ha.example.com/sub/')).toBe('https://ha.example.com/sub');
    expect(() => pkce.validateHaUrl('http://user:pass@ha.local:8123')).toThrow(/credentials/i);
    expect(() => pkce.validateHaUrl('https://user@ha.local')).toThrow(/credentials/i);
    expect(() => pkce.validateHaUrl('ftp://ha.local')).toThrow(/http/i);
    expect(() => pkce.validateHaUrl('javascript:alert(1)')).toThrow(/http/i);
    expect(() => pkce.validateHaUrl('')).toThrow();
  });

  it('allows private LAN/loopback IPs and rejects public IPs', () => {
    expect(isPrivateLanIp('127.0.0.1')).toBe(true);
    expect(isPrivateLanIp('::1')).toBe(true);
    expect(isPrivateLanIp('192.168.1.42')).toBe(true);
    expect(isPrivateLanIp('::ffff:192.168.1.42')).toBe(true);
    expect(isPrivateLanIp('10.0.0.5')).toBe(true);
    expect(isPrivateLanIp('172.16.0.10')).toBe(true);
    expect(isPrivateLanIp('172.31.255.254')).toBe(true);
    expect(isPrivateLanIp('fe80::1')).toBe(true);
    expect(isPrivateLanIp('fc00::1234')).toBe(true);

    expect(isPrivateLanIp('[fe80::1%eth0]')).toBe(true);
    expect(isPrivateLanIp('::ffff:c0a8:12a')).toBe(true);
    expect(isPrivateLanIp('fdff::1')).toBe(true);
    expect(isPrivateLanIp('febf::1')).toBe(true);
    expect(isPrivateLanIp('fec0::1')).toBe(false);
    expect(isPrivateLanIp('::ffff:808:808')).toBe(false);
    expect(isPrivateLanIp('invalid')).toBe(false);
    expect(isPrivateLanIp(null)).toBe(false);
    expect(isPrivateLanIp('8.8.8.8')).toBe(false);
    expect(isPrivateLanIp('1.1.1.1')).toBe(false);
    expect(isPrivateLanIp('172.32.0.1')).toBe(false);
    expect(isPrivateLanIp('::ffff:8.8.8.8')).toBe(false);
    expect(isPrivateLanIp('2606:4700:4700::1111')).toBe(false);
    expect(isPrivateLanIp('')).toBe(false);
  });
});
