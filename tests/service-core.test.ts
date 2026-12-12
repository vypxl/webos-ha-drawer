// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createDrawerService } = require('../service/core.js') as {
  createDrawerService: (options?: Record<string, unknown>) => {
    getAuth: () => Promise<{
      configured: boolean;
      haUrl?: string;
      accessToken?: string;
      expiresAt?: number;
      settings: { dashboardUrlPath: string | null; idleTimeoutSeconds: number };
    }>;
    startPairing: () => Promise<{
      active: boolean;
      phase: string;
      pairUrl?: string;
      expiresAt?: number;
    }>;
    getPairingStatus: () => Promise<{
      active: boolean;
      phase: string;
      pairUrl?: string;
      dashboards?: Array<{ url_path: string | null; title: string }>;
    }>;
    stopPairing: () => Promise<{ ok: boolean }>;
    refreshToken: () => Promise<{ configured: boolean; accessToken?: string }>;
    saveDashboard: (payload: {
      urlPath: string | null;
    }) => Promise<{ dashboardUrlPath: string | null }>;
    saveSettings: (
      partial: Record<string, unknown>,
    ) => Promise<{ dashboardUrlPath: string | null; idleTimeoutSeconds: number }>;
    disconnect: () => Promise<{ ok: boolean; warning?: string }>;
  };
};

describe('service/core pairing & auth flow', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webos-ha-drawer-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('completes full QR -> HA URL -> OAuth PKCE callback -> dashboard picker -> 0600 storage -> disconnect flow', async () => {
    const tokenExchange = vi.fn().mockResolvedValue({
      access_token: 'ha-access-123',
      refresh_token: 'ha-refresh-456',
      expires_in: 1800,
    });
    const tokenRevoke = vi.fn().mockResolvedValue(undefined);
    const fetchDashboards = vi.fn().mockResolvedValue([
      { url_path: null, title: 'Overview' },
      { url_path: 'tv-living-room', title: 'Living Room TV' },
      { url_path: 'a"b', title: '<Hall> & Kitchen' },
    ]);

    const svc = createDrawerService({
      dataDir: tmpDir,
      host: '127.0.0.1',
      lanIp: '127.0.0.1',
      pairingTimeoutMs: 60_000,
      tokenExchange,
      tokenRevoke,
      fetchDashboards,
    });

    try {
      const initialAuth = await svc.getAuth();
      expect(initialAuth.configured).toBe(false);

      const status = await svc.startPairing();
      expect(status.active).toBe(true);
      expect(status.phase).toBe('waiting_for_phone');
      expect(status.pairUrl).toBeDefined();

      const pairUrl = new URL(status.pairUrl!);
      const nonce = pairUrl.searchParams.get('n')!;
      expect(nonce.length).toBeGreaterThan(10);

      const badPairResp = await fetch(`${pairUrl.origin}/pair?n=wrong`);
      expect(badPairResp.status).toBe(403);

      const pairPageResp = await fetch(pairUrl.toString());
      expect(pairPageResp.status).toBe(200);
      expect(await pairPageResp.text()).toContain('Home Assistant');

      const badUrlResp = await fetch(`${pairUrl.origin}/start-oauth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          n: nonce,
          ha_url: 'http://admin:secret@192.168.1.50:8123',
        }),
        redirect: 'manual',
      });
      expect(badUrlResp.status).toBe(400);

      const oauthStartResp = await fetch(`${pairUrl.origin}/start-oauth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          n: nonce,
          ha_url: 'http://192.168.1.50:8123/',
        }),
        redirect: 'manual',
      });
      expect(oauthStartResp.status).toBe(302);
      const location = oauthStartResp.headers.get('location')!;
      const authRedirect = new URL(location);
      expect(authRedirect.origin).toBe('http://192.168.1.50:8123');
      expect(authRedirect.pathname).toBe('/auth/authorize');
      expect(authRedirect.searchParams.get('client_id')).toBe(`${pairUrl.origin}/`);
      expect(authRedirect.searchParams.get('redirect_uri')).toBe(`${pairUrl.origin}/auth/callback`);
      expect(authRedirect.searchParams.get('code_challenge_method')).toBe('S256');
      const state = authRedirect.searchParams.get('state')!;
      expect(state.length).toBeGreaterThan(10);

      const badStateResp = await fetch(
        `${pairUrl.origin}/auth/callback?code=authcode&state=tampered`,
      );
      expect(badStateResp.status).toBe(403);
      expect(await badStateResp.text()).not.toContain(nonce);
      const denied = await fetch(pairUrl.origin + '/auth/callback?error=denied');
      expect(denied.status).toBe(403);
      expect(await denied.text()).not.toContain(nonce);
      expect((await svc.getPairingStatus()).phase).toBe('awaiting_oauth');

      const cbResp = await fetch(
        `${pairUrl.origin}/auth/callback?code=authcode&state=${encodeURIComponent(state)}`,
      );
      expect(cbResp.status).toBe(200);
      const cbHtml = await cbResp.text();
      expect(cbHtml).toContain('Living Room TV');
      expect(cbHtml).toContain('&lt;Hall&gt; &amp; Kitchen');
      expect(cbHtml).toContain('value="a&quot;b"');
      expect(cbHtml).toContain(`name="n" value="${nonce}"`);
      expect(tokenExchange).toHaveBeenCalledWith(
        'http://192.168.1.50:8123',
        expect.objectContaining({
          grant_type: 'authorization_code',
          code: 'authcode',
          client_id: `${pairUrl.origin}/`,
        }),
      );

      expect((await svc.getAuth()).configured).toBe(false);

      const pickResp = await fetch(`${pairUrl.origin}/select-dashboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          n: nonce,
          url_path: 'tv-living-room',
        }),
      });
      expect(pickResp.status).toBe(200);

      const credPath = path.join(tmpDir, 'credentials.json');
      expect(fs.existsSync(credPath)).toBe(true);
      const stat = fs.statSync(credPath);
      expect(stat.mode & 0o777).toBe(0o600);

      const pairedStatus = await svc.getPairingStatus();
      expect(pairedStatus.phase).toBe('paired');

      const authAfter = await svc.getAuth();
      expect(authAfter.configured).toBe(true);
      expect(authAfter.haUrl).toBe('http://192.168.1.50:8123');
      expect(authAfter.accessToken).toBe('ha-access-123');
      expect(authAfter.settings.dashboardUrlPath).toBe('tv-living-room');

      tokenExchange.mockResolvedValueOnce({
        access_token: 'ha-access-refreshed',
        expires_in: 1800,
      });
      const refreshed = await svc.refreshToken();
      expect(refreshed.accessToken).toBe('ha-access-refreshed');

      await svc.disconnect();
      expect(tokenRevoke).toHaveBeenCalledWith('http://192.168.1.50:8123', 'ha-refresh-456');
      expect(fs.existsSync(credPath)).toBe(false);
      const authDisconnected = await svc.getAuth();
      expect(authDisconnected.configured).toBe(false);
    } finally {
      await svc.stopPairing();
    }
  });

  it('auto-expires pairing session cleanly after timeout', async () => {
    const svc = createDrawerService({
      dataDir: tmpDir,
      host: '127.0.0.1',
      lanIp: '127.0.0.1',
      pairingTimeoutMs: 60,
    });

    const status = await svc.startPairing();
    expect(status.active).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 140));
    const after = await svc.getPairingStatus();
    expect(after.active).toBe(false);
    expect(after.phase).toBe('expired');
  });

  it('shares dashboard payloads and preserves other settings', async () => {
    const svc = createDrawerService({ dataDir: tmpDir });
    await svc.saveSettings({ idleTimeoutSeconds: 30 });
    expect(await svc.saveDashboard({ urlPath: 'tv' })).toEqual({
      dashboardUrlPath: 'tv',
      idleTimeoutSeconds: 30,
    });
    expect((await svc.getAuth()).settings.dashboardUrlPath).toBe('tv');
    expect((await svc.saveDashboard({ urlPath: null })).dashboardUrlPath).toBeNull();
  });

  it('distinguishes absent, malformed and unreadable credentials without exposing contents', async () => {
    const svc = createDrawerService({ dataDir: tmpDir });
    const file = path.join(tmpDir, 'credentials.json');
    expect((await svc.getAuth()).configured).toBe(false);
    fs.writeFileSync(file, 'secret-invalid-json');
    await expect(svc.getAuth()).rejects.toThrow(/^Saved credentials are invalid. Pair again\.$/);
    fs.writeFileSync(file, '{}');
    await expect(svc.getAuth()).rejects.toThrow('invalid');
    expect((await svc.disconnect()).warning).toContain('locally');
    fs.mkdirSync(file);
    await expect(svc.getAuth()).rejects.toThrow('Could not read');
  });

  function seedExpiredCredentials() {
    fs.writeFileSync(
      path.join(tmpDir, 'credentials.json'),
      JSON.stringify({
        haUrl: 'http://ha.invalid',
        accessToken: 'expired',
        refreshToken: 'test',
        expiresAt: 1,
      }),
    );
  }

  it('refreshes before use, coalesces concurrent requests and reports failed revocation', async () => {
    seedExpiredCredentials();
    const tokenExchange = vi.fn().mockResolvedValue({ access_token: 'fresh' });
    const svc = createDrawerService({
      dataDir: tmpDir,
      tokenExchange,
      tokenRevoke: vi.fn().mockRejectedValue(new Error('offline')),
    });
    const results = await Promise.all([svc.getAuth(), svc.getAuth()]);
    expect(tokenExchange).toHaveBeenCalledTimes(1);
    expect(results.map((result) => result.accessToken)).toEqual(['fresh', 'fresh']);
    expect((await svc.disconnect()).warning).toContain('revocation failed');
    expect((await svc.getAuth()).configured).toBe(false);
  });

  it('prevents an in-flight refresh from undoing disconnect', async () => {
    seedExpiredCredentials();
    let resolve!: (value: object) => void;
    const tokenExchange = () =>
      new Promise((done) => {
        resolve = done;
      });
    const svc = createDrawerService({ dataDir: tmpDir, tokenExchange, tokenRevoke: vi.fn() });
    const result = svc.refreshToken();
    await Promise.resolve();
    await svc.disconnect();
    resolve({ access_token: 'late' });
    await expect(result).rejects.toThrow('Credentials changed');
    expect((await svc.getAuth()).configured).toBe(false);
  });

  it('discards a late OAuth response when a new QR replaces the session', async () => {
    let resolve!: (value: object) => void;
    const tokenExchange = vi.fn(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const fetchDashboards = vi.fn();
    const svc = createDrawerService({
      dataDir: tmpDir,
      lanIp: '127.0.0.1',
      host: '127.0.0.1',
      tokenExchange,
      fetchDashboards,
    });
    try {
      const url = new URL((await svc.startPairing()).pairUrl!);
      const start = await fetch(url.origin + '/start-oauth', {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({
          n: url.searchParams.get('n')!,
          ha_url: 'http://example.invalid',
        }),
      });
      const state = new URL(start.headers.get('location')!).searchParams.get('state');
      const old = fetch(url.origin + '/auth/callback?code=test&state=' + state).catch(() => null);
      await vi.waitFor(() => expect(tokenExchange).toHaveBeenCalled());
      const next = await svc.startPairing();
      resolve({ access_token: 'late' });
      await old;
      expect(fetchDashboards).not.toHaveBeenCalled();
      expect(await svc.getPairingStatus()).toEqual(next);
      expect((await svc.getAuth()).configured).toBe(false);
    } finally {
      await svc.stopPairing();
    }
  });
});
