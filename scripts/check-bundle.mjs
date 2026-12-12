// Exercise the real production SDK and app together. Only the TV's native
// bridge is simulated, so missing scripts and development fallbacks fail CI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const app = new URL('../dist/app/', import.meta.url);
const read = (path) => readFileSync(new URL(path, app), 'utf8');
const { id } = JSON.parse(read('appinfo.json'));
const service = JSON.parse(read('../service/services.json'));
assert.equal(service.id, id + '.service');

const { window } = new JSDOM(read('index.html'), {
  url: new URL('index.html', app).href,
  runScripts: 'outside-only',
});
const calls = [];
let activated = false;
window.PalmSystem = {
  identifier: id,
  activate() {
    activated = true;
  },
};
window.HTMLElement.prototype.scrollIntoView = () => {};
window.PalmServiceBridge = class {
  cancel() {}
  call(uri) {
    calls.push(uri);
    const result = uri.endsWith('/getAuth')
      ? { configured: false, settings: { idleTimeoutSeconds: 0, dashboardUrlPath: null } }
      : { active: true, phase: 'waiting_for_phone', pairUrl: 'http://127.0.0.1:1234/pair?n=demo' };
    window.queueMicrotask(() =>
      this.onservicecallback(JSON.stringify({ returnValue: true, ...result })),
    );
  }
};
try {
  for (const script of window.document.querySelectorAll('script[src]')) {
    window.eval(read(script.getAttribute('src')));
  }
  window.document.dispatchEvent(new window.Event('webOSRelaunch'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(activated, true);
  assert.deepEqual(
    calls,
    ['getAuth', 'startPairing'].map((method) => 'luna://' + service.id + '/' + method),
  );
  assert.ok(window.document.querySelector('.pairing-qr-frame svg path'));
} finally {
  window.close();
}
