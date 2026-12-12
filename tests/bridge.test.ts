// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { serviceBridge } from '../src/bridge/service-bridge';
import service from '../service/services.json';
import app from '../public/appinfo.json';
import servicePackage from '../service/package.json';
import project from '../package.json';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('keeps the webOS app, Luna service and package metadata in sync', () => {
  // Luna service names cannot contain hyphens or start a segment with a digit.
  expect(app.id).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
  expect(service.id).toBe(app.id + '.service');
  expect(service.services[0]?.name).toBe(service.id);
  expect(servicePackage.name).toBe(service.id);
  expect(servicePackage.version).toBe(app.version);
  expect(project.version).toBe(app.version);
});

it('uses the packaged Luna service and its registered method', async () => {
  const request = vi.fn((_uri: string, opts: { onSuccess: (result: object) => void }) =>
    opts.onSuccess({ returnValue: true, configured: false }),
  );
  vi.stubGlobal('window', { webOS: { service: { request } } });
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
