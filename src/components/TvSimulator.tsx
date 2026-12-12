import { Show, createSignal, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';

export type SimBackdrop = 'dark' | 'light' | 'contrast' | 'scene';

export interface TvSimulatorProps {
  fixtureMode: boolean;
  overlayClosed: boolean;
  lastRemoteKey: string | null;
  onToggleFixtureMode: (fixture: boolean) => void;
  onReopenOverlay: () => void;
  children: JSX.Element;
}

const BACKDROPS: Array<{ id: SimBackdrop; label: string }> = [
  { id: 'dark', label: 'Cinema Dark' },
  { id: 'light', label: 'Daytime Bright' },
  { id: 'contrast', label: 'High Contrast' },
  { id: 'scene', label: 'Color Scene' },
];

export function TvSimulator(props: TvSimulatorProps) {
  const [backdrop, setBackdrop] = createSignal<SimBackdrop>('dark');
  const [scale, setScale] = createSignal(0.65);

  let stageRef: HTMLDivElement | undefined;

  const updateScale = () => {
    const rect = stageRef?.getBoundingClientRect();
    const availW = Math.max(320, (rect?.width ?? window.innerWidth) - 32);
    const availH = Math.max(180, (rect?.height ?? window.innerHeight - 64) - 32);
    const next = Math.min(availW / 1920, availH / 1080, 1);
    setScale(Number(next.toFixed(4)));
  };

  onSettled(() => {
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  });

  return (
    <div class="sim-shell" data-testid="tv-simulator">
      <header class="sim-toolbar">
        <div class="sim-toolbar-group">
          <span class="sim-label">webOS TV Sim (1920×1080)</span>
          {BACKDROPS.map((b) => (
            <button
              type="button"
              class={`sim-btn ${backdrop() === b.id ? 'sim-btn--active' : ''}`}
              onClick={() => setBackdrop(b.id)}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div class="sim-toolbar-group">
          <span class="sim-label">Mode:</span>
          <button
            type="button"
            class={`sim-btn ${props.fixtureMode ? 'sim-btn--active' : ''}`}
            onClick={() => props.onToggleFixtureMode(true)}
          >
            Offline Fixture
          </button>
          <button
            type="button"
            class={`sim-btn ${!props.fixtureMode ? 'sim-btn--active' : ''}`}
            onClick={() => props.onToggleFixtureMode(false)}
          >
            Live / QR Pairing
          </button>
          <Show when={props.overlayClosed}>
            <button
              type="button"
              class="sim-btn sim-btn--active"
              onClick={() => props.onReopenOverlay()}
            >
              Reopen Overlay
            </button>
          </Show>
          <span
            class="sim-key-hud"
            title="Arrows, Enter=OK, Hold Enter=Hold, Esc=Back(461), PgUp/PgDn=CH±"
          >
            Key: {props.lastRemoteKey ?? 'Arrows · Enter · Esc(461) · PgUp/Dn'}
          </span>
        </div>
      </header>

      <div
        class="sim-stage-wrap"
        ref={(el) => {
          stageRef = el;
        }}
      >
        <div
          class="sim-tv-scaler"
          style={{
            width: `${Math.round(1920 * scale())}px`,
            height: `${Math.round(1080 * scale())}px`,
          }}
        >
          <div
            class="sim-tv-frame"
            style={{
              transform: `scale(${scale()})`,
            }}
          >
            <div class={`sim-backdrop sim-backdrop--${backdrop()}`}>
              <div class="sim-mock-tv-content">
                <h2>HDMI 1 · Apple TV 4K</h2>
                <p>
                  Mock 1920×1080 background plane — testing frosted drawer contrast at 10-foot
                  viewing distance.
                </p>
              </div>
            </div>

            <div class="sim-overlay-layer">
              <Show
                when={!props.overlayClosed}
                fallback={
                  <div class="sim-closed-banner" data-testid="overlay-closed">
                    <h2 style={{ margin: 0, 'font-size': '26px' }}>
                      Overlay Closed (window.close)
                    </h2>
                    <p style={{ margin: 0, color: 'rgba(255,255,255,0.75)', 'font-size': '16px' }}>
                      Compositor slot released cleanly for webOS 26.
                    </p>
                    <button
                      type="button"
                      class="primary-btn"
                      onClick={() => props.onReopenOverlay()}
                    >
                      Reopen Drawer Overlay
                    </button>
                  </div>
                }
              >
                {props.children}
              </Show>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
