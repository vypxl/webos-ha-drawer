import type { Prompt } from '../ha/action-controller';

export function ConfirmationView(props: { question: Prompt; focusedId: string | null }) {
  return (
    <div
      class="settings-group"
      role="alertdialog"
      aria-modal="true"
      aria-label={props.question.title}
    >
      <h2>{props.question.title}</h2>
      <p>{props.question.text}</p>
      <div class="pairing-actions">
        <button
          type="button"
          data-focus-id="confirm:cancel"
          class={
            props.focusedId === 'confirm:cancel' ? 'secondary-btn is-focused' : 'secondary-btn'
          }
        >
          {props.question.cancel}
        </button>
        <button
          type="button"
          data-focus-id="confirm:accept"
          class={props.focusedId === 'confirm:accept' ? 'primary-btn is-focused' : 'primary-btn'}
        >
          {props.question.accept}
        </button>
      </div>
    </div>
  );
}
