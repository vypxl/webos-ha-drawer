'use strict';

const Service = require('webos-service');
const { createDrawerService } = require('./core');

const service = new Service(require('./services.json').id);
for (const [name, handler] of Object.entries(createDrawerService())) {
  service.register(name, async (message) => {
    try {
      const result = await handler(message.payload ?? {});
      message.respond({ returnValue: true, ...result });
    } catch (err) {
      message.respond({
        returnValue: false,
        errorCode: -1,
        errorText: err.message || 'Service method failed.',
      });
    }
  });
}
