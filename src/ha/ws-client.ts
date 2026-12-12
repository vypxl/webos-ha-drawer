import { normalizeDashboards, toWebSocketUrl } from '../../service/ha.mjs';
import type {
  HassEntitiesMap,
  HassEntityState,
  LovelaceDashboardMeta,
  RawLovelaceConfig,
} from '../types/ha';
import type { ServiceCallPayload } from './actions';

export type HaConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'auth_failed';

export interface HaWsClientOptions {
  haUrl: string;
  accessToken: string;
  expiresAt?: number;
  refreshToken?: () => Promise<{ accessToken?: string; expiresAt?: number }>;
  onStatusChange?: (status: HaConnectionStatus) => void;
  WebSocketImpl?: typeof WebSocket;
}

interface PendingCommand {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toIsoTimestamp(raw: unknown): string | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw * 1000).toISOString();
  }
  if (typeof raw === 'string' && raw.length > 0) {
    return raw;
  }
  return undefined;
}

/**
 * Apply a Home Assistant `subscribe_entities` compressed event
 * (`{ a, c, r }`) directly to a writable store draft.
 */
export function applyCompressedEntitiesEvent(
  next: HassEntitiesMap,
  event: unknown,
): HassEntitiesMap {
  if (!isRecord(event)) {
    return next;
  }

  const added = isRecord(event.a) ? event.a : undefined;
  const changed = isRecord(event.c) ? event.c : undefined;
  const removed = Array.isArray(event.r) ? event.r : undefined;

  if (!added && !changed && !removed) {
    return next;
  }

  if (added) {
    for (const [entityId, rawEntry] of Object.entries(added)) {
      if (!isRecord(rawEntry)) {
        continue;
      }
      const lc = toIsoTimestamp(rawEntry.lc);
      const lu = toIsoTimestamp(rawEntry.lu) ?? lc;
      const attrs = isRecord(rawEntry.a) ? { ...rawEntry.a } : {};
      next[entityId] = {
        entity_id: entityId,
        state: rawEntry.s !== undefined ? String(rawEntry.s) : 'unknown',
        attributes: attrs,
        ...(lc ? { last_changed: lc } : {}),
        ...(lu ? { last_updated: lu } : {}),
      };
    }
  }

  if (changed) {
    for (const [entityId, diff] of Object.entries(changed)) {
      if (!isRecord(diff)) {
        continue;
      }
      const prev: HassEntityState = next[entityId] ?? {
        entity_id: entityId,
        state: 'unknown',
        attributes: {},
      };
      const attributes: Record<string, unknown> = { ...prev.attributes };

      const minus = isRecord(diff['-']) ? diff['-'] : undefined;
      if (minus && Array.isArray(minus.a)) {
        for (const attrKey of minus.a) {
          if (typeof attrKey === 'string') {
            delete attributes[attrKey];
          }
        }
      }

      let state = prev.state;
      let lastChanged = prev.last_changed;
      let lastUpdated = prev.last_updated;

      const plus = isRecord(diff['+']) ? diff['+'] : undefined;
      if (plus) {
        if (plus.s !== undefined) {
          state = String(plus.s);
        }
        if (isRecord(plus.a)) {
          Object.assign(attributes, plus.a);
        }
        const nextLc = toIsoTimestamp(plus.lc);
        const nextLu = toIsoTimestamp(plus.lu);
        if (nextLc) {
          lastChanged = nextLc;
          if (!nextLu) {
            lastUpdated = nextLc;
          }
        }
        if (nextLu) {
          lastUpdated = nextLu;
        }
      }

      next[entityId] = {
        entity_id: entityId,
        state,
        attributes,
        ...(lastChanged ? { last_changed: lastChanged } : {}),
        ...(lastUpdated ? { last_updated: lastUpdated } : {}),
      };
    }
  }

  if (removed) {
    for (const entityId of removed) {
      if (typeof entityId === 'string') {
        delete next[entityId];
      }
    }
  }

  return next;
}

const BASE_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const noop = (): void => {};

/**
 * Strictly event-driven Home Assistant WebSocket client with zero polling timers,
 * automatic token refresh on `auth_invalid`, and exponential-backoff reconnect.
 */
export class HaWsClient {
  private readonly wsUrl: string;
  private accessToken: string;
  private expiresAt?: number;
  private readonly refreshToken?: HaWsClientOptions['refreshToken'];
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private readonly onStatusChange?: (status: HaConnectionStatus) => void;
  private readonly WebSocketCtor: typeof WebSocket;

  private ws: WebSocket | null = null;
  private detachWsListeners: (() => void) | null = null;
  private status: HaConnectionStatus = 'disconnected';
  private shouldReconnect = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectPromise: Promise<void> | null = null;

  private nextCmdId = 1;
  private cancelConnect: (() => void) | null = null;
  private readonly pending = new Map<number, PendingCommand>();
  private readonly events = new Map<number, (event: unknown) => void>();

  constructor(options: HaWsClientOptions) {
    this.wsUrl = toWebSocketUrl(options.haUrl);
    this.accessToken = options.accessToken;
    this.refreshToken = options.refreshToken;
    this.expiresAt = options.expiresAt;
    this.onStatusChange = options.onStatusChange;
    this.WebSocketCtor = options.WebSocketImpl ?? WebSocket;
  }

  getStatus(): HaConnectionStatus {
    return this.status;
  }

  connect(): Promise<void> {
    if (this.status === 'connected' && this.ws?.readyState === this.WebSocketCtor.OPEN) {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.shouldReconnect = true;
    this.clearReconnectTimer();
    this.setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    const connection = this.openSocket(false).finally(() => {
      if (this.connectPromise === connection) {
        this.connectPromise = null;
        this.cancelConnect = null;
      }
    });
    this.connectPromise = connection;
    return connection;
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;

    this.cancelConnect?.();
    this.cancelConnect = null;
    this.connectPromise = null;
    const activeWs = this.ws;
    this.ws = null;
    this.detachWsListeners?.();
    this.detachWsListeners = null;
    if (activeWs) {
      try {
        activeWs.close();
      } catch {
        // Ignore close errors on already closing sockets
      }
    }

    this.rejectAllPending(new Error('WebSocket disconnected'));
    this.events.clear();
    this.setStatus('disconnected');
  }

  async listDashboards(): Promise<LovelaceDashboardMeta[]> {
    const raw = await this.sendCommand<unknown>({ type: 'lovelace/dashboards/list' });
    return normalizeDashboards(raw);
  }

  async fetchLovelaceConfig(urlPath: string | null): Promise<RawLovelaceConfig> {
    const command: Record<string, unknown> = { type: 'lovelace/config' };
    if (urlPath !== null && urlPath.trim().length > 0) {
      command.url_path = urlPath;
    }
    const result = await this.sendCommand<unknown>(command);
    if (!isRecord(result)) {
      return { views: [] };
    }
    return result as RawLovelaceConfig;
  }

  async subscribeEntities(
    entityIds: string[],
    onEvent: (event: unknown) => void,
  ): Promise<() => void> {
    if (!entityIds.length) return noop;
    const socket = this.ws;
    let id = -1;
    try {
      await this.sendCommand({ type: 'subscribe_entities', entity_ids: entityIds }, (assigned) => {
        id = assigned;
        this.events.set(id, onEvent);
      });
    } catch (error) {
      if (socket === this.ws) this.events.delete(id);
      throw error;
    }
    return () => {
      if (socket !== this.ws || !this.events.delete(id)) return;
      void this.sendCommand({ type: 'unsubscribe_events', subscription: id }).catch(noop);
    };
  }

  async callService(payload: ServiceCallPayload): Promise<void> {
    const command: Record<string, unknown> = {
      type: 'call_service',
      domain: payload.domain,
      service: payload.service,
    };
    if (payload.serviceData && Object.keys(payload.serviceData).length > 0) {
      command.service_data = payload.serviceData;
    }
    if (payload.target) {
      command.target = payload.target;
    }
    await this.sendCommand<unknown>(command);
  }

  private setStatus(next: HaConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange?.(next);
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private rejectAllPending(error: Error): void {
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }

  // A long-lived overlay may outlast the token used for its handshake.
  // Refresh once near expiry so a later reconnect can authenticate immediately.
  private scheduleRefresh(ws: WebSocket) {
    clearTimeout(this.refreshTimer);
    const refresh = this.refreshToken;
    if (!refresh || !this.expiresAt) return;
    const lifetime = this.expiresAt - Date.now();
    if (lifetime <= 0) return;
    const delay = Math.max(lifetime - 60000, lifetime / 2);
    this.refreshTimer = setTimeout(
      async () => {
        try {
          const next = await refresh();
          if (this.ws !== ws || !next.accessToken) return;
          this.accessToken = next.accessToken;
          this.expiresAt = next.expiresAt;
          this.scheduleRefresh(ws);
        } catch {
          // Keep the authenticated socket usable. auth_invalid retries if needed.
        }
      },
      Math.min(delay, 2147483647),
    );
  }

  private openSocket(retriedAuth: boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new this.WebSocketCtor(this.wsUrl);
      this.ws = ws;
      this.nextCmdId = 1;
      this.events.clear();

      const timeout = setTimeout(() => ws.close(), 15000);
      this.cancelConnect = () => rejectOnce(new Error('WebSocket disconnected'));
      const resolveOnce = (): void => {
        if (!settled) {
          clearTimeout(timeout);
          settled = true;
          resolve();
        }
      };

      const rejectOnce = (error: Error): void => {
        if (!settled) {
          clearTimeout(timeout);
          settled = true;
          reject(error);
        }
      };

      const handleMessage = (event: MessageEvent): void => {
        if (this.ws !== ws) {
          return;
        }
        let msg: unknown;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!isRecord(msg) || typeof msg.type !== 'string') {
          return;
        }

        if (msg.type === 'auth_required') {
          ws.send(JSON.stringify({ type: 'auth', access_token: this.accessToken }));
          return;
        }

        if (msg.type === 'auth_ok') {
          this.reconnectAttempt = 0;
          this.scheduleRefresh(ws);
          this.setStatus('connected');
          resolveOnce();

          return;
        }

        if (msg.type === 'auth_invalid') {
          const message =
            typeof msg.message === 'string' ? msg.message : 'Invalid Home Assistant access token';
          clearTimeout(timeout);
          detach();
          try {
            ws.close();
          } catch {
            // Ignore close errors
          }
          if (this.ws === ws) {
            this.ws = null;
          }

          if (!retriedAuth && this.refreshToken) {
            void this.refreshToken()
              .then((refreshedToken) => {
                if (settled) return;
                if (refreshedToken.accessToken && this.shouldReconnect) {
                  this.accessToken = refreshedToken.accessToken;
                  this.expiresAt = refreshedToken.expiresAt;
                  return this.openSocket(true).then(resolveOnce, rejectOnce);
                }
                this.shouldReconnect = false;
                this.setStatus('auth_failed');
                rejectOnce(new Error(message));
              })
              .catch((err: unknown) => {
                if (settled) return;
                this.shouldReconnect = false;
                this.setStatus('auth_failed');
                rejectOnce(err instanceof Error ? err : new Error(message));
              });
            return;
          }

          this.shouldReconnect = false;
          this.setStatus('auth_failed');
          rejectOnce(new Error(message));
          return;
        }

        if (msg.type === 'result' && typeof msg.id === 'number') {
          const pending = this.pending.get(msg.id);
          if (!pending) {
            return;
          }
          this.pending.delete(msg.id);
          if (msg.success === true) {
            pending.resolve(msg.result);
          } else {
            const errObj = isRecord(msg.error) ? msg.error : undefined;
            const errMsg =
              errObj && typeof errObj.message === 'string'
                ? errObj.message
                : 'Home Assistant command failed';
            pending.reject(new Error(errMsg));
          }
          return;
        }

        if (msg.type === 'event' && typeof msg.id === 'number') {
          this.events.get(msg.id)?.(msg.event);
        }
      };

      const handleClose = (): void => {
        detach();
        if (this.ws !== ws) {
          return;
        }
        this.ws = null;
        this.events.clear();
        this.rejectAllPending(new Error('Home Assistant WebSocket closed'));

        if (!settled) {
          rejectOnce(new Error('Failed to connect to Home Assistant WebSocket'));
        }

        if (this.shouldReconnect) {
          this.scheduleReconnect();
        } else if (this.status !== 'auth_failed') {
          this.setStatus('disconnected');
        }
      };

      const detach = (): void => {
        ws.removeEventListener('message', handleMessage);
        ws.removeEventListener('error', noop);
        ws.removeEventListener('close', handleClose);
        if (this.detachWsListeners === detach) {
          clearTimeout(this.refreshTimer);
          this.detachWsListeners = null;
        }
      };

      this.detachWsListeners = detach;
      ws.addEventListener('message', handleMessage);
      ws.addEventListener('error', noop);
      ws.addEventListener('close', handleClose);
    });
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    const delay = Math.min(
      BASE_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempt,
      MAX_RECONNECT_DELAY_MS,
    );
    this.reconnectAttempt += 1;
    this.setStatus('reconnecting');

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.shouldReconnect) {
        return;
      }
      void this.connect().catch(() => {
        // Reconnect retry is scheduled in onclose when shouldReconnect remains true
      });
    }, delay);
  }

  private sendCommand<T>(
    message: Record<string, unknown>,
    onAssignedId?: (id: number) => void,
  ): Promise<T> {
    const ws = this.ws;
    if (!ws || this.status !== 'connected' || ws.readyState !== this.WebSocketCtor.OPEN) {
      return Promise.reject(new Error('Home Assistant WebSocket is not connected'));
    }

    const id = this.nextCmdId++;
    onAssignedId?.(id);

    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Home Assistant command timed out.'));
        if (this.ws === ws) ws.close();
      }, 15000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value as T);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      });
      try {
        ws.send(JSON.stringify({ id, ...message }));
      } catch (err: unknown) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error('Failed to send WebSocket command'));
      }
    });
  }
}
