import { HaWsClient, type HaWsClientOptions, type HaConnectionStatus } from './ws-client';
import { parseLovelaceConfig } from './lovelace';
import type { LovelaceDashboardMeta, ParsedDashboard } from '../types/ha';

interface DashboardOptions extends HaWsClientOptions {
  path: string | null;
  onStatusChange: (status: HaConnectionStatus) => void;
  onList: (list: LovelaceDashboardMeta[]) => void;
  onReset: () => void;
  onEntities: (event: unknown) => void;
  onReady: (dashboard: ParsedDashboard) => void;
  onError: (message: string, reason: 'connection' | 'auth' | 'dashboard') => void;
}

// Each authenticated socket gets a fresh config and subscription, including
// reconnects where the previous connection failed before its initial snapshot.
export function createLiveDashboard(options: DashboardOptions) {
  let path = options.path;
  let generation = 0;
  let disposed = false;
  let unsubscribe: (() => void) | undefined;
  const client = new HaWsClient({
    ...options,
    onStatusChange(status) {
      if (disposed) return;
      options.onStatusChange(status);
      if (status === 'connected') {
        void load(path);
        void client
          .listDashboards()
          .then((list) => {
            if (!disposed) options.onList(list);
          })
          .catch(() => {
            /* The saved dashboard is independent of discovery. */
          });
      } else if (status === 'reconnecting' || status === 'auth_failed') {
        generation++;
        options.onReset();
        options.onError(
          status === 'auth_failed'
            ? 'Authorization failed. Pair again in Settings.'
            : 'Connection lost. Retrying…',
          status === 'auth_failed' ? 'auth' : 'connection',
        );
      }
    },
  });

  async function load(nextPath: string | null) {
    path = nextPath;
    const request = ++generation;
    unsubscribe?.();
    unsubscribe = undefined;
    options.onReset();
    try {
      const raw = await client.fetchLovelaceConfig(path);
      if (request !== generation) return;
      const dashboard = parseLovelaceConfig(raw);
      const stop = await client.subscribeEntities(dashboard.entityIds, (event) => {
        if (request === generation) options.onEntities(event);
      });
      if (request !== generation) {
        stop();
        return;
      }
      unsubscribe = stop;
      options.onReady(dashboard);
    } catch (error) {
      if (request === generation)
        options.onError(
          error instanceof Error ? error.message : 'Dashboard unavailable.',
          'dashboard',
        );
    }
  }

  return {
    start() {
      void client.connect().catch((error) => {
        if (!disposed && client.getStatus() === 'connecting')
          options.onError(error.message, 'connection');
      });
    },
    load,
    callService: client.callService.bind(client),
    disconnect() {
      disposed = true;
      generation++;
      client.disconnect();
    },
  };
}
