import { createStore, merge, reconcile } from 'solid-js';
import type { HassEntitiesMap, HassEntityState } from '../types/ha';
import {
  applyOptimisticSliderUpdate,
  buildSliderServiceCall,
  getSliderInfo,
  type ServiceCallPayload,
  type SliderOverrides,
} from './actions';

type Change = {
  timer: ReturnType<typeof setTimeout>;
  phase: 'queued' | 'sending' | 'accepted';
  payload: ServiceCallPayload;
  reported: HassEntityState;
  value: number;
};

export function createSliders(options: {
  entities: HassEntitiesMap;
  write: (entity: HassEntityState) => void;
  offline: () => boolean;
  send: (payload: ServiceCallPayload) => Promise<void>;
  onError: (message: string) => void;
}) {
  // Keep compressed HA diffs based on reported state, never on a local prediction.
  const [optimistic, setOptimistic] = createStore<HassEntitiesMap>({});
  const entities = merge(options.entities, optimistic);
  const pending = new Map<string, Change>();

  function clear(id: string, change: Change) {
    if (pending.get(id) !== change) return;
    clearTimeout(change.timer);
    pending.delete(id);
    setOptimistic((draft) => {
      delete draft[id];
    });
  }

  // Lights may echo an earlier brightness before or after the service reply.
  function lightConfirmed(change: Change) {
    return (
      change.phase === 'accepted' &&
      getSliderInfo(change.reported).value === Math.round(change.value)
    );
  }

  async function send(id: string, change: Change) {
    clearTimeout(change.timer);
    change.phase = 'sending';
    try {
      await options.send(change.payload);
      if (pending.get(id) !== change) return;
      change.phase = 'accepted';
      if (change.payload.domain === 'light' && lightConfirmed(change)) return clear(id, change);
      // A service result can precede the device report. Allow for slow or
      // quantized lights, but don't mask an external adjustment indefinitely.
      change.timer = setTimeout(() => clear(id, change), 1500);
    } catch (error) {
      if (pending.get(id) !== change) return;
      clear(id, change);
      options.onError(error instanceof Error ? error.message : 'Slider update failed.');
    }
  }

  function sync(updated: HassEntitiesMap) {
    for (const [id, change] of pending) {
      const reported = updated[id];
      if (reported === change.reported) continue;
      if (!reported || reported.state === 'unavailable' || reported.state === 'unknown') {
        clear(id, change);
        continue;
      }
      change.reported = reported;
      if (change.payload.domain === 'light' ? lightConfirmed(change) : change.phase !== 'queued') {
        clear(id, change);
        continue;
      }
      setOptimistic((draft) => {
        draft[id] = applyOptimisticSliderUpdate(reported, change.value);
      });
    }
  }

  function set(id: string, value: number) {
    const entity = options.entities[id];
    if (!entity || !Number.isFinite(value)) return;
    const payload = buildSliderServiceCall(entity, value);
    if (!payload) return;
    const next = applyOptimisticSliderUpdate(entity, value);
    if (options.offline()) return options.write(next);
    setOptimistic((draft) => {
      draft[id] = next;
    });
    clearTimeout(pending.get(id)?.timer);
    const change: Change = {
      reported: entity,
      phase: 'queued',
      payload,
      value,
      timer: setTimeout(() => void send(id, change), 120),
    };
    pending.set(id, change);
  }

  function step(id: string, delta: 1 | -1, overrides?: SliderOverrides) {
    const info = getSliderInfo(entities[id], overrides);
    if (!info.supported) return;
    const current = pending.get(id)?.value ?? info.value;
    const value = Number((current + delta * info.step).toFixed(4));
    set(id, Math.max(info.min, Math.min(info.max, value)));
  }

  function flush() {
    for (const [id, change] of pending) {
      if (change.phase === 'queued') void send(id, change);
    }
  }

  function reset() {
    for (const change of pending.values()) clearTimeout(change.timer);
    pending.clear();
    setOptimistic(reconcile({}));
  }

  return { entities, set, step, sync, flush, reset };
}
