import type { HassEntityState, HassEntitiesMap } from '../types/ha';
import { getEntityRgbColor } from '../ha/actions';

export function entityFriendlyName(entities: HassEntitiesMap, entityId?: string): string {
  if (!entityId) return '';
  const ent = entities[entityId];
  const fn = ent?.attributes?.friendly_name;
  if (typeof fn === 'string' && fn.trim()) return fn;
  return entityId.split('.').slice(1).join('.').replace(/_/g, ' ');
}

export function colorStyle(entity: HassEntityState | undefined, property = '--card-rgb') {
  const rgb = getEntityRgbColor(entity);
  return rgb ? { [property]: rgb.join(', ') } : undefined;
}
