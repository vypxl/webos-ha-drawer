import { createMemo } from 'solid-js';
import { getIconPath } from '../icons/mdi';

export interface MdiIconProps {
  icon?: string;
  entityId?: string;
  state?: string;
  size?: number;
  class?: string;
}

export function MdiIcon(props: MdiIconProps) {
  const path = createMemo(() => getIconPath(props.icon, props.entityId, props.state));
  const size = () => props.size ?? 24;

  return (
    <svg
      class={`mdi-svg ${props.class ?? ''}`}
      width={size()}
      height={size()}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={path()} />
    </svg>
  );
}
