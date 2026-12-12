'use strict';

const Service = require('webos-service');
const { createDrawerService } = require('./core');

const SERVICE_ID = 'com.webos.ha.drawer.service';
const service = new Service(SERVICE_ID);
const drawer = createDrawerService();

/**
 * Register an async method on the Luna bus.
 * @param {string} name
 * @param {(payload: Record<string, unknown>) => Promise<Record<string, unknown>>} handler
 */
function registerMethod(name, handler) {
  service.register(name, function (message) {
    const payload = message && message.payload ? message.payload : {};
    Promise.resolve()
      .then(function () {
        return handler(payload);
      })
      .then(function (result) {
        message.respond(Object.assign({ returnValue: true }, result));
      })
      .catch(function (err) {
        message.respond({
          returnValue: false,
          errorCode: -1,
          errorText: err && err.message ? err.message : 'Service method failed.',
        });
      });
  });
}

registerMethod('getAuth', function () {
  return drawer.getAuth();
});

registerMethod('refreshToken', function () {
  return drawer.refreshToken();
});

registerMethod('startPairing', function () {
  return drawer.startPairing();
});

registerMethod('getPairingStatus', function () {
  return drawer.getPairingStatus();
});

registerMethod('stopPairing', function () {
  return drawer.stopPairing();
});

registerMethod('saveDashboard', function (payload) {
  const urlPath =
    payload && Object.prototype.hasOwnProperty.call(payload, 'urlPath') ? payload.urlPath : null;
  return drawer.saveDashboard(urlPath);
});

registerMethod('saveSettings', function (payload) {
  return drawer.saveSettings(payload);
});

registerMethod('disconnect', function () {
  return drawer.disconnect();
});
