// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { serviceBridge } from '../src/bridge/service-bridge';
import service from '../service/services.json';
import app from '../public/appinfo.json';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('uses the packaged Luna service and its registered method', async () => {
  const request = vi.fn((_uri: string, opts: { onSuccess: (result: object) => void }) =>
    opts.onSuccess({ returnValue: true, configured: false }),
  );
  vi.stubGlobal('window', { webOS: { service: { request } } });
  expect(service.id).toBe(app.id + '.service');
  expect(await serviceBridge.getAuth()).toMatchObject({ configured: false });
  expect(request).toHaveBeenCalledWith(
    'luna://' + service.id,
    expect.objectContaining({ method: 'getAuth' }),
  );
});

it('fails explicitly without the SDK in production', async () => {
  vi.stubEnv('DEV', false);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(serviceBridge.getAuth()).rejects.toThrow('Luna');
  expect(fetch).not.toHaveBeenCalled();
});
