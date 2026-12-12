import { MdiIcon } from './MdiIcon';

export function ControlButton(props: {
  id: string;
  focusedId: string | null;
  label: string;
  icon: string;
  size?: number;
}) {
  return (
    <button
      type="button"
      class={`ctrl-btn ${props.focusedId === props.id ? 'is-focused' : ''}`}
      data-focus-id={props.id}
      aria-label={props.label}
    >
      <MdiIcon icon={props.icon} size={props.size ?? 20} />
    </button>
  );
}
