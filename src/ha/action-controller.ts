import { createSignal } from 'solid-js';
import type { HassEntitiesMap, LovelaceActionConfig } from '../types/ha';
import {
  buildCoverAction,
  buildSelectCycleAction,
  resolveAction,
  type ResolvedAction,
  type ServiceCallPayload,
} from './actions';

export type Prompt = Extract<ResolvedAction, { type: 'confirm' }> & { entity?: string };

export function createActionController(options: {
  entities: HassEntitiesMap;
  execute: (payload: ServiceCallPayload) => void;
  activity: () => void;
  openPopup: (hash: string) => void;
  focus: (id: string) => void;
}) {
  const [prompt, setPrompt] = createSignal<Prompt | null>(null);
  const cancelPrompt = () => setPrompt(null);
  const acceptPrompt = () => {
    const current = prompt();
    cancelPrompt();
    if (current) triggerAction(current.action, current.entity);
  };

  const triggerAction = (action: LovelaceActionConfig | undefined, defaultEntityId?: string) => {
    options.activity();
    const id =
      typeof action?.target?.entity_id === 'string' ? action.target.entity_id : defaultEntityId;
    const currentState = id ? options.entities[id]?.state : undefined;
    const resolved = resolveAction(action, defaultEntityId, currentState);
    if (resolved.type === 'confirm') {
      setPrompt({ ...resolved, entity: defaultEntityId });
      options.focus('confirm:cancel');
      return;
    }
    if (resolved.type === 'navigate') {
      if (resolved.path.startsWith('#')) {
        options.openPopup(resolved.path);
      }
      return;
    }
    if (resolved.type === 'service') {
      options.execute(resolved.payload);
    }
  };

  const handleCoverCommand = (entityId: string, action: 'open' | 'stop' | 'close') => {
    options.activity();
    options.execute(buildCoverAction(entityId, action));
  };

  const handleSelectCycle = (entityId: string, direction: 1 | -1) => {
    const entity = options.entities[entityId];
    if (!entity) return;
    const payload = buildSelectCycleAction(entity, direction);
    if (payload) {
      options.activity();
      options.execute(payload);
    }
  };

  return {
    prompt,
    cancelPrompt,
    acceptPrompt,
    triggerAction,
    handleCoverCommand,
    handleSelectCycle,
  };
}
