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
    saveDashboard: (urlPath: string | null) => Promise<{ dashboardUrlPath: string | null }>;
    saveSettings: (
      partial: Record<string, unknown>,
    ) => Promise<{ dashboardUrlPath: string | null; idleTimeoutSeconds: number }>;
    disconnect: () => Promise<{ ok: boolean }>;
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

      // 1. Start pairing server
      const status = await svc.startPairing();
      expect(status.active).toBe(true);
      expect(status.phase).toBe('waiting_for_phone');
      expect(status.pairUrl).toBeDefined();

      const pairUrl = new URL(status.pairUrl!);
      const nonce = pairUrl.searchParams.get('n')!;
      expect(nonce.length).toBeGreaterThan(10);

      // Rejects wrong nonce
      const badPairResp = await fetch(`${pairUrl.origin}/pair?n=wrong`);
      expect(badPairResp.status).toBe(403);

      // 2. Load phone setup page
      const pairPageResp = await fetch(pairUrl.toString());
      expect(pairPageResp.status).toBe(200);
      expect(await pairPageResp.text()).toContain('Home Assistant');

      // 3. Submit invalid HA URL with credentials -> 400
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

      // 4. Submit valid HA URL -> 302 redirect to HA authorize with PKCE S256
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

      // 5. Reject mismatched OAuth state
      const badStateResp = await fetch(
        `${pairUrl.origin}/auth/callback?code=authcode&state=tampered`,
      );
      expect(badStateResp.status).toBe(403);

      // 6. Valid callback exchanges code, persists 0600 credentials, renders dashboard list
      const cbResp = await fetch(
        `${pairUrl.origin}/auth/callback?code=authcode&state=${encodeURIComponent(state)}`,
      );
      expect(cbResp.status).toBe(200);
      const cbHtml = await cbResp.text();
      expect(cbHtml).toContain('Living Room TV');
      expect(tokenExchange).toHaveBeenCalledWith(
        'http://192.168.1.50:8123',
        expect.objectContaining({
          grant_type: 'authorization_code',
          code: 'authcode',
          client_id: `${pairUrl.origin}/`,
        }),
      );

      // Check 0600 file permissions on credentials.json
      const credPath = path.join(tmpDir, 'credentials.json');
      expect(fs.existsSync(credPath)).toBe(true);
      const stat = fs.statSync(credPath);
      expect(stat.mode & 0o777).toBe(0o600);

      // 7. Select dashboard -> shuts down pairing server and marks paired
      const pickResp = await fetch(`${pairUrl.origin}/select-dashboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          n: nonce,
          url_path: 'tv-living-room',
        }),
      });
      expect(pickResp.status).toBe(200);

      const pairedStatus = await svc.getPairingStatus();
      expect(pairedStatus.phase).toBe('paired');

      const authAfter = await svc.getAuth();
      expect(authAfter.configured).toBe(true);
      expect(authAfter.haUrl).toBe('http://192.168.1.50:8123');
      expect(authAfter.accessToken).toBe('ha-access-123');
      expect(authAfter.settings.dashboardUrlPath).toBe('tv-living-room');

      // 8. Refresh token works
      tokenExchange.mockResolvedValueOnce({
        access_token: 'ha-access-refreshed',
        expires_in: 1800,
      });
      const refreshed = await svc.refreshToken();
      expect(refreshed.accessToken).toBe('ha-access-refreshed');

      // 9. Disconnect revokes refresh token and clears credentials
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
});
