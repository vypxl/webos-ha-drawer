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
  payload: ServiceCallPayload;
  original: HassEntityState;
  value: number;
};

export function createSliders(options: {
  entities: HassEntitiesMap;
  write: (entity: HassEntityState) => void;
  offline: () => boolean;
  send: (payload: ServiceCallPayload) => Promise<void>;
  onError: (message: string) => void;
}) {
  const queued = new Map<string, Change>();
  const inFlight = new Map<string, Change>();

  function send(id: string, change: Change) {
    clearTimeout(change.timer);
    queued.delete(id);
    inFlight.set(id, change);
    void options
      .send(change.payload)
      .catch((error) => {
        if (inFlight.get(id) !== change || queued.has(id)) return;
        const entity = options.entities[id];
        if (entity && getSliderInfo(entity).value === change.value) options.write(change.original);
        options.onError(error instanceof Error ? error.message : 'Slider update failed.');
      })
      .finally(() => {
        if (inFlight.get(id) === change) inFlight.delete(id);
      });
  }

  function set(id: string, value: number) {
    const entity = options.entities[id];
    if (!entity || !Number.isFinite(value)) return;
    const payload = buildSliderServiceCall(entity, value);
    if (!payload) return;
    const previous = queued.get(id);
    const original = previous?.original ?? { ...entity, attributes: { ...entity.attributes } };
    options.write(applyOptimisticSliderUpdate(entity, value));
    if (options.offline()) return;
    clearTimeout(previous?.timer);
    const change: Change = {
      original,
      payload,
      value,
      timer: setTimeout(() => send(id, change), 120),
    };
    queued.set(id, change);
  }

  function step(id: string, delta: 1 | -1, overrides?: SliderOverrides) {
    const info = getSliderInfo(options.entities[id], overrides);
    if (!info.supported) return;
    const current = queued.get(id)?.value ?? info.value;
    const value = Number((current + delta * info.step).toFixed(4));
    set(id, Math.max(info.min, Math.min(info.max, value)));
  }

  function flush() {
    for (const [id, change] of queued) send(id, change);
  }

  function reset() {
    for (const change of queued.values()) clearTimeout(change.timer);
    queued.clear();
    inFlight.clear();
  }

  return { set, step, flush, reset };
}
