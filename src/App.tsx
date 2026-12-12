import {
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  untrack,
} from 'solid-js';
import { isWebOsRuntime } from './bridge/service-bridge';
import { createDrawerSession, type ScreenMode } from './drawer-session';
import { createActionController } from './ha/action-controller';
import { normalizePopupHash } from './ha/lovelace';
import { ConfirmationView } from './components/ConfirmationView';
import { createRemote } from './nav/remote';
import {
  buildDashboardFocusMap,
  focusMapFor,
  buildPopupFocusMap,
  buildSettingsFocusMap,
  type DashboardFocusCallbacks,
  type FocusMapResult,
} from './nav/layout-focus';
import type { CardRenderContext } from './components/BubbleCard';
import { CardList } from './components/CardRenderer';
import { MdiIcon } from './components/MdiIcon';
import { PairingView } from './components/PairingView';
import { PopupView } from './components/PopupView';
import { SettingsView } from './components/SettingsView';
import { TvSimulator } from './components/TvSimulator';
import { ViewTabs } from './components/ViewTabs';

export function App() {
  const isDevSimulator = import.meta.env.DEV && !isWebOsRuntime();

  const [overlayClosed, setOverlayClosed] = createSignal(false);
  const [lastRemoteKey, setLastRemoteKey] = createSignal<string | null>(null);

  let drawerBody: HTMLElement | undefined;

  const [popupStack, setPopupStack] = createSignal<string[]>([]);
  const [settingsOpen, setSettingsOpen] = createSignal(false);

  let idleCloseTimer: ReturnType<typeof setTimeout> | null = null;

  const session = createDrawerSession({
    reset() {
      cancelPrompt();
      setPopupStack([]);
    },
    closeSettings: () => setSettingsOpen(false),
    dashboardReady() {
      if (!settingsOpen()) setFocusedId(null);
    },
  });
  const {
    screen,
    fixtureMode,
    settings,
    parsedDashboard,
    errorBanner,
    entities,
    sliders,
    activeViewIndex,
    preview,
  } = session;

  const closeOverlay = () => {
    session.flush();
    cancelPrompt();
    if (isDevSimulator) {
      setOverlayClosed(true);
      return;
    }
    session.stopPairing();
    window.close();
  };

  const scheduleIdleTimer = (sec: number, scr: ScreenMode, closed: boolean) => {
    if (idleCloseTimer !== null) {
      clearTimeout(idleCloseTimer);
      idleCloseTimer = null;
    }
    if (sec > 0 && !closed && scr === 'dashboard') {
      idleCloseTimer = setTimeout(() => {
        idleCloseTimer = null;
        closeOverlay();
      }, sec * 1000);
    }
  };

  const resetIdleTimer = () => {
    scheduleIdleTimer(
      untrack(settings).idleTimeoutSeconds,
      untrack(screen),
      untrack(overlayClosed),
    );
  };

  const openPopup = (rawHash: string) => {
    const normalized = normalizePopupHash(rawHash);
    const dash = parsedDashboard();
    if (!dash || !dash.popups[normalized]) return;
    setPopupStack((prev) => [...prev, normalized]);
    setFocusedId('popup:back');
  };

  const {
    prompt,
    cancelPrompt,
    acceptPrompt,
    triggerAction,
    handleCoverCommand,
    handleSelectCycle,
  } = createActionController({
    entities,
    execute: session.executeServiceCall,
    activity: resetIdleTimer,
    openPopup,
    focus: (id) => setFocusedId(id),
  });

  const activeView = createMemo(() => {
    const dash = parsedDashboard();
    if (!dash || dash.views.length === 0) return undefined;
    return dash.views[activeViewIndex()] ?? dash.views[0];
  });

  const activePopup = createMemo(() => {
    const stack = popupStack();
    const hash = stack[stack.length - 1];
    if (!hash) return undefined;
    return parsedDashboard()?.popups[hash];
  });

  const dashboardCallbacks: DashboardFocusCallbacks = {
    onSelectView: (idx) => {
      setFocusedId('tab:' + idx);
      if (idx === activeViewIndex()) return;
      session.selectView(idx);
      if (drawerBody) drawerBody.scrollTop = 0;
    },
    onTriggerAction: (...args) => {
      if (!preview()) triggerAction(...args);
    },
    onOpenPopup: openPopup,
    onStepSlider: (...args) => {
      if (!preview()) sliders.step(...args);
    },
    onCoverCommand: handleCoverCommand,
    onSelectCycle: handleSelectCycle,
    onOpenSettings: () => {
      setSettingsOpen(true);
      setFocusedId('settings:back');
    },
  };

  const focusMap = createMemo<FocusMapResult>(() => {
    if (screen() === 'loading') {
      return focusMapFor([]);
    }
    if (screen() === 'pairing') {
      return focusMapFor([
        [
          { id: 'pairing:retry', onTap: () => void session.enterPairingFlow() },
          ...(isDevSimulator
            ? [{ id: 'pairing:fixture', onTap: () => void session.loadFixtureDashboard(null) }]
            : []),
        ],
      ]);
    }
    if (prompt()) {
      return focusMapFor([
        [
          { id: 'confirm:cancel', onTap: cancelPrompt },
          { id: 'confirm:accept', onTap: acceptPrompt },
        ],
      ]);
    }
    if (settingsOpen()) {
      return buildSettingsFocusMap(session.dashboards(), {
        onBack: () => setSettingsOpen(false),
        onSelectDashboard: (urlPath) => void session.selectDashboard(urlPath),
        onSelectIdleTimeout: (sec) => void session.setIdleTimeout(sec),
        onReconnect: () => void session.enterPairingFlow(),
        onDisconnect: () => void session.disconnect(),
      });
    }
    const popup = activePopup();
    if (popup) {
      return buildPopupFocusMap(popup, {
        ...dashboardCallbacks,
        onBack: () => setPopupStack((prev) => prev.slice(0, -1)),
      });
    }
    return buildDashboardFocusMap(parsedDashboard()?.views ?? [], activeView(), dashboardCallbacks);
  });

  createEffect(
    () => [settings().idleTimeoutSeconds, screen(), overlayClosed()] as const,
    ([sec, scr, closed]) => {
      scheduleIdleTimer(sec, scr, closed);
    },
  );

  const handleBackKey = () => {
    if (prompt()) return cancelPrompt();
    if (settingsOpen()) {
      setSettingsOpen(false);
      return;
    }
    if (popupStack().length > 0) {
      setPopupStack((prev) => prev.slice(0, -1));
      return;
    }
    closeOverlay();
  };

  const {
    focusedId,
    focus: setFocusedId,
    hover,
    click,
  } = createRemote({
    map: focusMap,
    closed: overlayClosed,
    reopen: () => setOverlayClosed(false),
    back: handleBackKey,
    activity: resetIdleTimer,
    onKey: setLastRemoteKey,
  });

  onSettled(() => {
    void session.start();
    window.addEventListener('pagehide', session.flush);
    return () => {
      session.dispose();
      if (idleCloseTimer !== null) clearTimeout(idleCloseTimer);
      window.removeEventListener('pagehide', session.flush);
    };
  });

  const renderContext: CardRenderContext = {
    get entities() {
      return preview()?.entities ?? entities;
    },
    get focusedId() {
      return focusedId();
    },
    onSetSliderValue: (id, value) => {
      if (!preview()) sliders.set(id, value);
    },
  };

  const statusBadge = createMemo<{ text: string; tone: 'ok' | 'warn' | 'error' } | null>(() => {
    if (errorBanner()) return { text: 'Error', tone: 'error' };
    if (fixtureMode()) return { text: 'Demo', tone: 'ok' };
    if (screen() === 'pairing') return { text: 'Setup', tone: 'warn' };
    const st = session.wsStatus();
    if (preview() || st === 'connecting' || st === 'reconnecting')
      return { text: 'Syncing', tone: 'warn' };
    if (st === 'auth_failed') return { text: 'Auth', tone: 'error' };
    return null;
  });

  const showDashboardControls = () =>
    screen() === 'dashboard' && !prompt() && !settingsOpen() && !activePopup();

  const drawerContent = (
    <div class="overlay-root">
      <aside
        onClick={click}
        onMouseOver={hover}
        class="drawer-shell"
        aria-label="Home Assistant Drawer"
        data-testid="ha-drawer"
      >
        <header class="drawer-header">
          <div class="drawer-topbar">
            <div class="drawer-title-group">
              <MdiIcon icon="mdi:home" size={22} />
              <div class="drawer-title">
                {screen() === 'pairing'
                  ? 'HA Drawer Setup'
                  : (parsedDashboard()?.title ?? 'Home Assistant')}
              </div>
            </div>
            <Show when={statusBadge()}>
              {(badge) => (
                <span
                  class={`drawer-badge ${
                    badge().tone === 'warn'
                      ? 'drawer-badge--warn'
                      : badge().tone === 'error'
                        ? 'drawer-badge--error'
                        : ''
                  }`}
                >
                  {badge().text}
                </span>
              )}
            </Show>
            <Show when={showDashboardControls()}>
              <button
                type="button"
                class={`header-gear-btn ${focusedId() === 'header:gear' ? 'is-focused' : ''}`}
                data-focus-id="header:gear"
                aria-label="Open Settings"
              >
                <MdiIcon icon="mdi:cog" size={22} />
              </button>
            </Show>
          </div>

          <Show when={showDashboardControls() && (parsedDashboard()?.views.length ?? 0) > 1}>
            <ViewTabs
              views={parsedDashboard()?.views ?? []}
              activeIndex={activeViewIndex()}
              focusedId={focusedId()}
            />
          </Show>
        </header>

        <main
          class="drawer-body"
          ref={(el) => {
            drawerBody = el;
          }}
        >
          <Show when={errorBanner()}>
            {(msg) => (
              <div class="settings-option settings-option--danger" role="alert">
                <span>{msg()}</span>
              </div>
            )}
          </Show>

          <Switch>
            <Match when={screen() === 'loading'}>
              <div class="pairing-panel">
                <p class="pairing-copy">Connecting to Home Assistant…</p>
              </div>
            </Match>

            <Match when={screen() === 'pairing'}>
              <PairingView
                status={session.pairingStatus()}
                focusedId={focusedId()}
                showFixture={isDevSimulator}
              />
            </Match>

            <Match when={prompt()}>
              {(question) => <ConfirmationView question={question()} focusedId={focusedId()} />}
            </Match>
            <Match when={settingsOpen()}>
              <SettingsView
                settings={settings()}
                dashboards={session.dashboards()}
                haUrl={session.haUrl()}
                fixtureMode={fixtureMode()}
                focusedId={focusedId()}
              />
            </Match>

            <Match when={activePopup()}>
              {(popup) => <PopupView popup={popup()} ctx={renderContext} />}
            </Match>

            <Match when={activeView()}>
              {(view) => <CardList cards={view().cards} ctx={renderContext} />}
            </Match>
          </Switch>
        </main>
      </aside>
    </div>
  );

  if (isDevSimulator) {
    return (
      <TvSimulator
        fixtureMode={fixtureMode()}
        overlayClosed={overlayClosed()}
        lastRemoteKey={lastRemoteKey()}
        onToggleFixtureMode={(useFixture) => {
          setOverlayClosed(false);
          if (useFixture) {
            void session.loadFixtureDashboard(null);
          } else {
            void session.bootLiveOrPairing();
          }
        }}
        onReopenOverlay={() => {
          setOverlayClosed(false);
          resetIdleTimer();
        }}
      >
        {drawerContent}
      </TvSimulator>
    );
  }

  return drawerContent;
}
