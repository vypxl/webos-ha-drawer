import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
import type { ServiceBridge } from '../src/types/service';

type Handler = (payload: Record<string, unknown>) => Promise<object>;
interface CoreModule {
  createDrawerService: () => Record<keyof ServiceBridge, Handler>;
}

const MAX_BODY_BYTES = 65536;

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          resolve(parsed as Record<string, unknown>);
          return;
        }
        reject(new Error('JSON payload must be an object.'));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

function sendJson(res: ServerResponse, statusCode: number, body: Record<string, unknown>): void {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

export function devServicePlugin(): Plugin {
  return {
    name: 'webos-ha-drawer-dev-service',
    apply: 'serve',
    configureServer(server) {
      const require = createRequire(import.meta.url);
      const { createDrawerService } = require('../service/core.js') as CoreModule;
      const service = createDrawerService();
      const methods = new Map(Object.entries(service));

      server.httpServer?.on('close', () => {
        void service.stopPairing({});
      });

      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '';
        const match = /^\/__luna\/([a-zA-Z0-9_]+)(?:\?.*)?$/.exec(rawUrl);
        if (!match) {
          next();
          return;
        }

        if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
          sendJson(res, 405, {
            returnValue: false,
            errorText: 'Method not allowed; use POST.',
          });
          return;
        }

        const methodName = match[1] ?? '';

        const handler = methods.get(methodName);
        if (!handler) {
          sendJson(res, 404, {
            returnValue: false,
            errorText: `Unknown service method: ${methodName}`,
          });
          return;
        }

        void readJsonBody(req)
          .then(handler)
          .then((result) => {
            sendJson(res, 200, { returnValue: true, ...result });
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Service call failed.';
            sendJson(res, 400, {
              returnValue: false,
              errorText: message,
            });
          });
      });
    },
  };
}
