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
  onTokenExpired?: () => Promise<string | null>;
  onStatusChange?: (status: HaConnectionStatus) => void;
  WebSocketImpl?: typeof WebSocket;
}

interface PendingCommand {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

interface EntitySubscription {
  key: number;
  entityIds: string[];
  onUpdate: (entities: HassEntitiesMap) => void;
  entities: HassEntitiesMap;
  wsSubId: number | null;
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
 * Pure reducer applying a Home Assistant `subscribe_entities` compressed event
 * (`{ a, c, r }`) onto the current entities map without mutating inputs.
 */
export function applyCompressedEntitiesEvent(
  current: HassEntitiesMap,
  event: unknown,
): HassEntitiesMap {
  if (!isRecord(event)) {
    return current;
  }

  const added = isRecord(event.a) ? event.a : undefined;
  const changed = isRecord(event.c) ? event.c : undefined;
  const removed = Array.isArray(event.r) ? event.r : undefined;

  if (!added && !changed && !removed) {
    return current;
  }

  const next: HassEntitiesMap = { ...current };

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

/**
 * Converts an HTTP(S) Home Assistant base URL into its `/api/websocket` endpoint URL.
 */
export function toWebSocketUrl(haUrl: string): string {
  const parsed = new URL(haUrl);
  if (parsed.protocol === 'https:') {
    parsed.protocol = 'wss:';
  } else if (parsed.protocol === 'http:') {
    parsed.protocol = 'ws:';
  } else if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    throw new Error(`Unsupported Home Assistant URL protocol: ${parsed.protocol}`);
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  parsed.pathname = `${cleanPath}/api/websocket`;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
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
  private readonly onTokenExpired?: () => Promise<string | null>;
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
  private nextSubKey = 1;
  private readonly pending = new Map<number, PendingCommand>();
  private readonly subscriptions = new Map<number, EntitySubscription>();
  private readonly subByWsId = new Map<number, EntitySubscription>();

  constructor(options: HaWsClientOptions) {
    this.wsUrl = toWebSocketUrl(options.haUrl);
    this.accessToken = options.accessToken;
    this.onTokenExpired = options.onTokenExpired;
    this.onStatusChange = options.onStatusChange;
    this.WebSocketCtor = options.WebSocketImpl ?? WebSocket;
  }

  getStatus(): HaConnectionStatus {
    return this.status;
  }

  updateAccessToken(token: string): void {
    this.accessToken = token;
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

    this.connectPromise = this.openSocket(false).finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;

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
    this.subscriptions.clear();
    this.subByWsId.clear();
    this.setStatus('disconnected');
  }

  async listDashboards(): Promise<LovelaceDashboardMeta[]> {
    const raw = await this.sendCommand<unknown>({ type: 'lovelace/dashboards/list' });
    const list: LovelaceDashboardMeta[] = [];

    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (!isRecord(item)) continue;
        const urlPath = typeof item.url_path === 'string' ? item.url_path : null;
        const title =
          typeof item.title === 'string' && item.title.trim().length > 0
            ? item.title.trim()
            : (urlPath ?? 'Overview');
        list.push({
          id: typeof item.id === 'string' ? item.id : undefined,
          url_path: urlPath,
          title,
          icon: typeof item.icon === 'string' ? item.icon : undefined,
          mode: typeof item.mode === 'string' ? item.mode : undefined,
          require_admin: typeof item.require_admin === 'boolean' ? item.require_admin : undefined,
          show_in_sidebar:
            typeof item.show_in_sidebar === 'boolean' ? item.show_in_sidebar : undefined,
        });
      }
    }

    const hasDefault = list.some((entry) => entry.url_path === null);
    if (!hasDefault) {
      list.unshift({
        url_path: null,
        title: 'Overview',
        icon: 'mdi:view-dashboard',
      });
    }
    return list;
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
    onUpdate: (entities: HassEntitiesMap) => void,
  ): Promise<() => void> {
    const uniqueIds = Array.from(
      new Set(entityIds.map((id) => id.trim()).filter((id) => id.length > 0)),
    );
    if (uniqueIds.length === 0) {
      onUpdate({});
      return () => {};
    }

    const key = this.nextSubKey++;
    const sub: EntitySubscription = {
      key,
      entityIds: uniqueIds,
      onUpdate,
      entities: {},
      wsSubId: null,
    };
    this.subscriptions.set(key, sub);

    try {
      await this.attachSubscription(sub);
    } catch (error) {
      this.subscriptions.delete(key);
      throw error;
    }

    let unsubscribed = false;
    return () => {
      if (unsubscribed) {
        return;
      }
      unsubscribed = true;
      this.subscriptions.delete(key);
      if (sub.wsSubId !== null) {
        const wsSubId = sub.wsSubId;
        this.subByWsId.delete(wsSubId);
        sub.wsSubId = null;
        if (this.status === 'connected' && this.ws?.readyState === this.WebSocketCtor.OPEN) {
          void this.sendCommand({
            type: 'unsubscribe_events',
            subscription: wsSubId,
          }).catch(() => {
            // Ignore unsubscribe failures if socket is closing
          });
        }
      }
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

  private openSocket(retriedAuth: boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new this.WebSocketCtor(this.wsUrl);
      this.ws = ws;
      this.nextCmdId = 1;
      this.subByWsId.clear();

      const resolveOnce = (): void => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const rejectOnce = (error: Error): void => {
        if (!settled) {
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
          this.setStatus('connected');
          resolveOnce();
          void this.reattachSubscriptions();
          return;
        }

        if (msg.type === 'auth_invalid') {
          const message =
            typeof msg.message === 'string' ? msg.message : 'Invalid Home Assistant access token';
          detach();
          try {
            ws.close();
          } catch {
            // Ignore close errors
          }
          if (this.ws === ws) {
            this.ws = null;
          }

          if (!retriedAuth && this.onTokenExpired) {
            void this.onTokenExpired()
              .then((refreshedToken) => {
                if (refreshedToken && this.shouldReconnect) {
                  this.accessToken = refreshedToken;
                  return this.openSocket(true).then(resolveOnce, rejectOnce);
                }
                this.shouldReconnect = false;
                this.setStatus('auth_failed');
                rejectOnce(new Error(message));
              })
              .catch((err: unknown) => {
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
          const sub = this.subByWsId.get(msg.id);
          if (!sub) {
            return;
          }
          sub.entities = applyCompressedEntitiesEvent(sub.entities, msg.event);
          sub.onUpdate(sub.entities);
        }
      };

      const handleClose = (): void => {
        detach();
        if (this.ws !== ws) {
          return;
        }
        this.ws = null;
        this.subByWsId.clear();
        for (const sub of this.subscriptions.values()) {
          sub.wsSubId = null;
        }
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
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });
      try {
        ws.send(JSON.stringify({ id, ...message }));
      } catch (err: unknown) {
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error('Failed to send WebSocket command'));
      }
    });
  }

  private async attachSubscription(sub: EntitySubscription): Promise<void> {
    sub.entities = {};
    let assignedId = -1;
    try {
      await this.sendCommand<unknown>(
        {
          type: 'subscribe_entities',
          entity_ids: sub.entityIds,
        },
        (id) => {
          assignedId = id;
          sub.wsSubId = id;
          this.subByWsId.set(id, sub);
        },
      );
    } catch (error) {
      if (assignedId !== -1) {
        this.subByWsId.delete(assignedId);
      }
      sub.wsSubId = null;
      throw error;
    }
  }

  private async reattachSubscriptions(): Promise<void> {
    for (const sub of this.subscriptions.values()) {
      if (sub.wsSubId !== null) {
        continue;
      }
      try {
        await this.attachSubscription(sub);
      } catch {
        // Subscription errors during reconnect will be retried on next reconnect
      }
    }
  }
}
