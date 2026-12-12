import {
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  createStore,
  reconcile,
  untrack,
} from 'solid-js';
import type {
  HassEntitiesMap,
  LovelaceActionConfig,
  LovelaceDashboardMeta,
  ParsedDashboard,
} from './types/ha';
import type { DrawerSettings, IdleTimeoutSeconds, PairingStatus } from './types/service';
import { isWebOsRuntime, serviceBridge } from './bridge/service-bridge';
import {
  applyOptimisticSliderUpdate,
  buildClimateStepAction,
  buildCoverAction,
  buildSelectCycleAction,
  buildSliderServiceCall,
  getSliderInfo,
  resolveAction,
  type ServiceCallPayload,
  type ResolvedAction,
} from './ha/actions';
import { normalizePopupHash, parseLovelaceConfig } from './ha/lovelace';
import { createPairingController } from './bridge/pairing';
import { createLiveDashboard } from './ha/live-dashboard';
import { applyCompressedEntitiesEvent, type HaConnectionStatus } from './ha/ws-client';
import { createHoldOkController, mapKeyEvent, navigateFocus } from './nav/focus-manager';
import {
  buildDashboardFocusMap,
  buildPairingFocusMap,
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

type ScreenMode = 'loading' | 'pairing' | 'dashboard';

const SLIDER_DEBOUNCE_MS = 120;

function resolveInitialDevMode(): 'fixture' | 'live' | 'auto' {
  if (!import.meta.env.DEV || isWebOsRuntime()) {
    return 'live';
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('live') === '1') return 'live';
  if (params.get('fixture') === '1') return 'fixture';
  return 'auto';
}

export function App() {
  const isDevSimulator = import.meta.env.DEV && !isWebOsRuntime();

  const [screen, setScreen] = createSignal<ScreenMode>('loading');
  const [fixtureMode, setFixtureMode] = createSignal(false);
  const [overlayClosed, setOverlayClosed] = createSignal(false);
  const [lastRemoteKey, setLastRemoteKey] = createSignal<string | null>(null);

  const [haUrl, setHaUrl] = createSignal<string | undefined>(undefined);
  const [wsStatus, setWsStatus] = createSignal<HaConnectionStatus>('disconnected');
  const [errorBanner, setErrorBanner] = createSignal<string | null>(null);

  const [settings, setSettings] = createSignal<DrawerSettings>({
    dashboardUrlPath: null,
    idleTimeoutSeconds: 60,
  });

  const [dashboards, setDashboards] = createSignal<LovelaceDashboardMeta[]>([
    { url_path: null, title: 'Overview' },
  ]);
  const [parsedDashboard, setParsedDashboard] = createSignal<ParsedDashboard | null>(null);
  const [activeViewIndex, setActiveViewIndex] = createSignal(0);

  // Navigation stack for Bubble pop-ups + Settings overlay
  const [popupStack, setPopupStack] = createSignal<string[]>([]);
  const [settingsOpen, setSettingsOpen] = createSignal(false);

  // Pairing state
  const [pairingStatus, setPairingStatus] = createSignal<PairingStatus>({
    active: false,
    phase: 'idle',
  });

  // Fine-grained Solid 2 store for entity states (updates ONLY affected DOM bindings)
  const [entities, setEntities] = createStore<HassEntitiesMap>({});

  // Deterministic D-pad focus state
  const [focusedId, setFocusedId] = createSignal<string | null>(null);
  let preferredCol = 0;

  let wsClient: ReturnType<typeof createLiveDashboard> | null = null;
  let idleCloseTimer: ReturnType<typeof setTimeout> | null = null;
  const sliderDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const cleanupWs = () => {
    clearSliderTimers();
    wsClient?.disconnect();
    wsClient = null;
    setWsStatus('disconnected');
  };

  const clearSliderTimers = () => {
    for (const timer of sliderDebounceTimers.values()) {
      clearTimeout(timer);
    }
    sliderDebounceTimers.clear();
  };

  const closeOverlay = () => {
    cancelPrompt();
    if (isDevSimulator) {
      setOverlayClosed(true);
      return;
    }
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

  let modeVersion = 0;
  let fixtureMod: typeof import('./fixtures/demo-dashboard') | null = null;

  const loadFixtureDashboard = async (urlPath: string | null) => {
    if (!import.meta.env.DEV) return;
    const version = ++modeVersion;
    pairing.stop();
    cleanupWs();
    if (!fixtureMod) {
      fixtureMod = await import('./fixtures/demo-dashboard');
    }
    if (version !== modeVersion) return;
    cancelPrompt();
    setFixtureMode(true);
    setHaUrl(undefined);
    setErrorBanner(null);
    setDashboards(fixtureMod.FIXTURE_DASHBOARDS);
    setSettings((prev) => ({ ...prev, dashboardUrlPath: urlPath }));

    const key = urlPath ?? '__default__';
    const raw =
      fixtureMod.FIXTURE_LOVELACE_CONFIGS[key] ??
      fixtureMod.FIXTURE_LOVELACE_CONFIGS['__default__'];
    if (raw) {
      const parsed = parseLovelaceConfig(raw);
      setParsedDashboard(parsed);
      setActiveViewIndex(0);
      setPopupStack([]);
      setSettingsOpen(false);
      setFocusedId(null);
      preferredCol = 0;
    }
    setEntities(reconcile(fixtureMod.createInitialFixtureEntities()));
    setScreen('dashboard');
  };

  const showConnectionError = (message: string) => {
    setErrorBanner(message);
    setScreen('dashboard');
  };

  const pairing = createPairingController(serviceBridge, setPairingStatus, (auth) => {
    if (!auth.haUrl || !auth.accessToken) return;
    cleanupWs();
    cancelPrompt();
    setFixtureMode(false);
    setSettingsOpen(false);
    setSettings(auth.settings);
    setHaUrl(auth.haUrl);
    setScreen('loading');
    setErrorBanner(null);
    setDashboards([{ url_path: null, title: 'Overview' }]);

    wsClient = createLiveDashboard({
      haUrl: auth.haUrl,
      accessToken: auth.accessToken,
      path: auth.settings.dashboardUrlPath,
      onTokenExpired: async () => (await serviceBridge.refreshToken()).accessToken ?? null,
      onStatusChange: setWsStatus,
      onList: setDashboards,
      onReset() {
        clearSliderTimers();
        cancelPrompt();
        setParsedDashboard(null);
        setPopupStack([]);
        setEntities(reconcile({}));
        setErrorBanner(null);
      },
      onReady(dashboard) {
        if (!settingsOpen()) {
          setFocusedId(null);
          preferredCol = 0;
        }
        setParsedDashboard(dashboard);
        setActiveViewIndex(0);
        setScreen('dashboard');
      },
      onEntities(event) {
        setEntities((draft) => {
          applyCompressedEntitiesEvent(draft, event);
        });
      },
      onError: showConnectionError,
    });
    wsClient.start();
  });

  const enterPairingFlow = async () => {
    modeVersion++;
    cleanupWs();
    cancelPrompt();
    setFixtureMode(false);
    setSettingsOpen(false);
    setPopupStack([]);
    setParsedDashboard(null);
    setEntities(reconcile({}));
    setScreen('pairing');
    setErrorBanner(null);
    await pairing.start();
  };

  const bootLiveOrPairing = (demoFallback: boolean) => {
    modeVersion++;
    cleanupWs();
    cancelPrompt();
    setScreen('loading');
    setFixtureMode(false);
    setParsedDashboard(null);
    setPopupStack([]);
    setSettingsOpen(false);
    return pairing.boot(
      () => (demoFallback ? void loadFixtureDashboard(null) : void enterPairingFlow()),
      (message) => (demoFallback ? void loadFixtureDashboard(null) : showConnectionError(message)),
    );
  };

  // Dispatch HA service call (live WS or local fixture simulator)
  const executeServiceCall = (payload: ServiceCallPayload) => {
    resetIdleTimer();
    if (fixtureMode() && fixtureMod) {
      const targetIds =
        payload.target?.entity_id === undefined
          ? undefined
          : Array.isArray(payload.target.entity_id)
            ? payload.target.entity_id
            : [payload.target.entity_id];
      const next = fixtureMod.applyFixtureServiceCall(
        entities,
        payload.domain,
        payload.service,
        payload.serviceData,
        targetIds,
      );
      setEntities(reconcile(next));
      return;
    }

    if (wsClient) {
      void wsClient.callService(payload).catch((err) => {
        setErrorBanner(err instanceof Error ? err.message : 'Service call failed');
      });
    }
  };

  const openPopup = (rawHash: string) => {
    const normalized = normalizePopupHash(rawHash);
    const dash = parsedDashboard();
    if (!dash || !dash.popups[normalized]) return;
    setPopupStack((prev) => [...prev, normalized]);
    setFocusedId('popup:back');
    preferredCol = 0;
  };

  type Prompt = Extract<ResolvedAction, { type: 'confirm' }> & { entity?: string };
  const [prompt, setPrompt] = createSignal<Prompt | null>(null);
  const cancelPrompt = () => setPrompt(null);
  const acceptPrompt = () => {
    const current = prompt();
    cancelPrompt();
    if (current) triggerAction(current.action, current.entity);
  };

  const triggerAction = (action: LovelaceActionConfig | undefined, defaultEntityId?: string) => {
    resetIdleTimer();
    const id =
      typeof action?.target?.entity_id === 'string' ? action.target.entity_id : defaultEntityId;
    const currentState = id ? entities[id]?.state : undefined;
    const resolved = resolveAction(action, defaultEntityId, currentState);
    if (resolved.type === 'confirm') {
      setPrompt({ ...resolved, entity: defaultEntityId });
      setFocusedId('confirm:cancel');
      preferredCol = 0;
      return;
    }
    if (resolved.type === 'navigate') {
      if (resolved.path.startsWith('#')) {
        openPopup(resolved.path);
      }
      return;
    }
    if (resolved.type === 'service') {
      executeServiceCall(resolved.payload);
    }
  };

  const setSliderValue = (
    entityId: string,
    nextValue: number,
    _overrides?: { min?: number; max?: number; step?: number },
  ) => {
    resetIdleTimer();
    const entity = entities[entityId];
    if (!entity) return;

    const payload = buildSliderServiceCall(entity, nextValue);
    if (!payload) return;

    // Immediate optimistic update for locked 60fps feedback
    const updatedEntity = applyOptimisticSliderUpdate(entity, nextValue);
    setEntities((draft) => {
      draft[entityId] = updatedEntity;
    });

    if (fixtureMode()) {
      return;
    }

    // Debounce live WS call so rapid CH+/CH- or Left/Right steps stay smooth
    const prevTimer = sliderDebounceTimers.get(entityId);
    if (prevTimer) clearTimeout(prevTimer);
    sliderDebounceTimers.set(
      entityId,
      setTimeout(() => {
        sliderDebounceTimers.delete(entityId);
        if (wsClient) {
          void wsClient.callService(payload).catch((err) => {
            setErrorBanner(err instanceof Error ? err.message : 'Slider update failed');
          });
        }
      }, SLIDER_DEBOUNCE_MS),
    );
  };

  const stepSlider = (
    entityId: string,
    delta: 1 | -1,
    overrides?: { min?: number; max?: number; step?: number },
  ) => {
    const entity = entities[entityId];
    if (!entity) return;
    const info = getSliderInfo(entity, overrides);
    if (!info.supported) return;
    const rawNext = info.value + delta * info.step;
    const clamped = Math.max(info.min, Math.min(info.max, Number(rawNext.toFixed(2))));
    setSliderValue(entityId, clamped, overrides);
  };

  const handleClimateStep = (entityId: string, delta: 1 | -1, step?: number) => {
    const entity = entities[entityId];
    if (!entity) return;
    const effectiveStep =
      step ??
      (typeof entity.attributes.target_temp_step === 'number'
        ? entity.attributes.target_temp_step
        : 0.5);
    const payload = buildClimateStepAction(entity, delta * effectiveStep);
    executeServiceCall(payload);
  };

  const handleCoverCommand = (entityId: string, action: 'open' | 'stop' | 'close') => {
    executeServiceCall(buildCoverAction(entityId, action));
  };

  const handleSelectCycle = (entityId: string, direction: 1 | -1) => {
    const entity = entities[entityId];
    if (!entity) return;
    const payload = buildSelectCycleAction(entity, direction);
    if (payload) executeServiceCall(payload);
  };

  const handleSelectDashboard = async (urlPath: string | null) => {
    setSettings((prev) => ({ ...prev, dashboardUrlPath: urlPath }));
    setSettingsOpen(false);
    if (fixtureMode()) {
      await loadFixtureDashboard(urlPath);
      return;
    }
    const version = modeVersion;
    const loading = wsClient?.load(urlPath);
    try {
      await serviceBridge.saveDashboard(urlPath);
    } catch {
      if (version === modeVersion) setErrorBanner('Could not save dashboard selection.');
    }
    if (version !== modeVersion) return;
    if (loading) await loading;
    else await bootLiveOrPairing(false);
  };

  const handleSelectIdleTimeout = async (seconds: IdleTimeoutSeconds) => {
    setSettings((prev) => ({ ...prev, idleTimeoutSeconds: seconds }));
    if (!fixtureMode()) {
      try {
        const updated = await serviceBridge.saveSettings({ idleTimeoutSeconds: seconds });
        setSettings(updated);
      } catch {
        // Ignore persistence failure in dev/offline
      }
    }
    resetIdleTimer();
  };

  const handleDisconnect = async () => {
    let warning: string | undefined;
    if (!fixtureMode()) {
      cleanupWs();
      try {
        warning = (await serviceBridge.disconnect()).warning;
      } catch {
        setErrorBanner('Could not sign out. Please retry.');
        return;
      }
    }
    await enterPairingFlow();
    if (warning) setErrorBanner(warning);
  };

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
    entities,
    onSelectView: (idx) => {
      setActiveViewIndex(idx);
      setPopupStack([]);
    },
    onTriggerAction: triggerAction,
    onOpenPopup: openPopup,
    onStepSlider: stepSlider,
    onClimateStep: handleClimateStep,
    onCoverCommand: handleCoverCommand,
    onSelectCycle: handleSelectCycle,
    onOpenSettings: () => {
      setSettingsOpen(true);
      setFocusedId('settings:back');
      preferredCol = 0;
    },
  };

  const focusMap = createMemo<FocusMapResult>(() => {
    if (screen() === 'loading') {
      return { rows: [], handlers: new Map() };
    }
    if (screen() === 'pairing') {
      return buildPairingFocusMap({
        onRetry: () => void enterPairingFlow(),
        onUseFixture: isDevSimulator ? () => void loadFixtureDashboard(null) : undefined,
      });
    }
    if (prompt()) {
      return {
        rows: [
          {
            rowIndex: 0,
            items: [
              { id: 'confirm:cancel', row: 0, col: 0 },
              { id: 'confirm:accept', row: 0, col: 1 },
            ],
          },
        ],
        handlers: new Map([
          ['confirm:cancel', { onTap: cancelPrompt }],
          ['confirm:accept', { onTap: acceptPrompt }],
        ]),
      };
    }
    if (settingsOpen()) {
      return buildSettingsFocusMap(dashboards(), {
        onBack: () => setSettingsOpen(false),
        onSelectDashboard: (urlPath) => void handleSelectDashboard(urlPath),
        onSelectIdleTimeout: (sec) => void handleSelectIdleTimeout(sec),
        onReconnect: () => void enterPairingFlow(),
        onDisconnect: () => void handleDisconnect(),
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

  // Ensure focusedId always points to a valid item when screen/view changes
  createEffect(
    () => focusMap().rows,
    (rows) => {
      const current = untrack(focusedId);
      const exists =
        current !== null && rows.some((r) => r.items.some((item) => item.id === current));
      if (!exists) {
        const firstId = rows[0]?.items[0]?.id ?? null;
        setFocusedId(firstId);
        preferredCol = 0;
      }
    },
  );

  // Scroll newly focused item into view cleanly
  createEffect(
    () => focusedId(),
    (id) => {
      if (!id) return;
      const el = document.querySelector(`[data-focus-id="${CSS.escape(id)}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    },
  );

  // Restart idle timer when settings or screen changes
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

  onSettled(() => {
    const mode = resolveInitialDevMode();
    if (mode === 'fixture') {
      void loadFixtureDashboard(null);
    } else if (mode === 'auto') {
      void bootLiveOrPairing(true);
    } else {
      void bootLiveOrPairing(false);
    }

    const holdOk = createHoldOkController({
      holdMs: 550,
      onTap: () => {
        const id = focusedId();
        if (!id) return;
        focusMap().handlers.get(id)?.onTap();
      },
      onHold: () => {
        const id = focusedId();
        if (!id) return;
        const handler = focusMap().handlers.get(id);
        if (!handler) return;
        if (handler.onHold) {
          handler.onHold();
        } else {
          handler.onTap();
        }
      },
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (overlayClosed()) {
        if (isDevSimulator && (e.key === 'r' || e.key === 'R')) {
          setOverlayClosed(false);
        }
        return;
      }

      const key = mapKeyEvent({ key: e.key, keyCode: e.keyCode });
      if (!key) return;

      e.preventDefault();
      resetIdleTimer();
      setLastRemoteKey(key);

      if (key === 'OK') {
        holdOk.handleKeyDown(e.repeat);
        return;
      }

      if (key === 'BACK') {
        holdOk.cancel();
        handleBackKey();
        return;
      }

      const map = focusMap();
      const current = focusedId();

      if (key === 'CH_UP' || key === 'CH_DOWN') {
        if (current) {
          map.handlers.get(current)?.onStep?.(key === 'CH_UP' ? 1 : -1);
        }
        return;
      }

      if (key === 'LEFT' || key === 'RIGHT') {
        if (current) {
          const handler = map.handlers.get(current);
          if (handler?.sliderCapturesHorizontal && handler.onStep) {
            handler.onStep(key === 'RIGHT' ? 1 : -1);
            return;
          }
        }
      }

      const result = navigateFocus(map.rows, current, key, preferredCol);
      preferredCol = result.preferredCol;
      setFocusedId(result.nextId);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = mapKeyEvent({ key: e.key, keyCode: e.keyCode });
      if (key === 'OK') {
        e.preventDefault();
        holdOk.handleKeyUp();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', resetIdleTimer, { passive: true });
    window.addEventListener('wheel', resetIdleTimer, { passive: true });

    return () => {
      holdOk.cancel();
      modeVersion++;
      pairing.stop();
      cleanupWs();
      clearSliderTimers();
      if (idleCloseTimer !== null) clearTimeout(idleCloseTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', resetIdleTimer);
      window.removeEventListener('wheel', resetIdleTimer);
    };
  });

  const renderContext: CardRenderContext = {
    entities,
    get focusedId() {
      return focusedId();
    },
    onFocusItem: (id) => {
      setFocusedId(id);
      resetIdleTimer();
    },
    onTriggerAction: triggerAction,
    onOpenPopup: openPopup,
    onSetSliderValue: setSliderValue,
    onClimateStep: handleClimateStep,
    onCoverCommand: handleCoverCommand,
    onSelectCycle: handleSelectCycle,
  };

  const statusBadge = createMemo<{ text: string; tone: 'ok' | 'warn' | 'error' } | null>(() => {
    if (errorBanner()) return { text: 'Error', tone: 'error' };
    if (fixtureMode()) return { text: 'Demo', tone: 'ok' };
    if (screen() === 'pairing') return { text: 'Setup', tone: 'warn' };
    const st = wsStatus();
    if (st === 'connected') return { text: 'Live', tone: 'ok' };
    if (st === 'connecting' || st === 'reconnecting') return { text: 'Syncing', tone: 'warn' };
    if (st === 'auth_failed') return { text: 'Auth', tone: 'error' };
    return null;
  });

  const drawerContent = (
    <div class="overlay-root">
      <aside class="drawer-shell" aria-label="Home Assistant Drawer" data-testid="ha-drawer">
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
          </div>

          <Show
            when={
              screen() === 'dashboard' &&
              !prompt() &&
              !settingsOpen() &&
              !activePopup() &&
              (parsedDashboard()?.views.length ?? 0) > 1
            }
          >
            <ViewTabs
              views={parsedDashboard()?.views ?? []}
              activeIndex={activeViewIndex()}
              focusedId={focusedId()}
              onSelect={(idx) => {
                setActiveViewIndex(idx);
                setPopupStack([]);
              }}
              onFocusItem={(id) => setFocusedId(id)}
            />
          </Show>
        </header>

        <main class="drawer-body">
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
                status={pairingStatus()}
                focusedId={focusedId()}
                onRetry={() => void enterPairingFlow()}
                onFocusItem={(id) => setFocusedId(id)}
                onUseFixture={isDevSimulator ? () => void loadFixtureDashboard(null) : undefined}
              />
            </Match>

            <Match when={prompt()}>
              {(question) => (
                <div
                  class="settings-group"
                  role="alertdialog"
                  aria-modal="true"
                  aria-label={question().title}
                >
                  <h2>{question().title}</h2>
                  <p>{question().text}</p>
                  <div class="pairing-actions">
                    <button
                      type="button"
                      data-focus-id="confirm:cancel"
                      class={
                        focusedId() === 'confirm:cancel'
                          ? 'secondary-btn is-focused'
                          : 'secondary-btn'
                      }
                      onClick={cancelPrompt}
                      onMouseEnter={() => setFocusedId('confirm:cancel')}
                    >
                      {question().cancel}
                    </button>
                    <button
                      type="button"
                      data-focus-id="confirm:accept"
                      class={
                        focusedId() === 'confirm:accept' ? 'primary-btn is-focused' : 'primary-btn'
                      }
                      onClick={acceptPrompt}
                      onMouseEnter={() => setFocusedId('confirm:accept')}
                    >
                      {question().accept}
                    </button>
                  </div>
                </div>
              )}
            </Match>
            <Match when={settingsOpen()}>
              <SettingsView
                settings={settings()}
                dashboards={dashboards()}
                haUrl={haUrl()}
                fixtureMode={fixtureMode()}
                focusedId={focusedId()}
                onFocusItem={(id) => setFocusedId(id)}
                onSelectDashboard={(urlPath) => void handleSelectDashboard(urlPath)}
                onSelectIdleTimeout={(sec) => void handleSelectIdleTimeout(sec)}
                onReconnect={() => void enterPairingFlow()}
                onDisconnect={() => void handleDisconnect()}
                onBack={() => setSettingsOpen(false)}
              />
            </Match>

            <Match when={activePopup()}>
              {(popup) => (
                <PopupView
                  popup={popup()}
                  ctx={renderContext}
                  onBack={() => setPopupStack((prev) => prev.slice(0, -1))}
                />
              )}
            </Match>

            <Match when={activeView()}>
              {(view) => <CardList cards={view().cards} ctx={renderContext} />}
            </Match>
          </Switch>
        </main>

        <Show when={screen() === 'dashboard' && !prompt() && !settingsOpen() && !activePopup()}>
          <footer class="drawer-footer">
            <span class="footer-hint">OK Toggle · Hold Action · CH± Adjust · Back Close</span>
            <button
              type="button"
              class={`footer-gear-btn ${focusedId() === 'footer:gear' ? 'is-focused' : ''}`}
              data-focus-id="footer:gear"
              aria-label="Open Settings"
              onClick={() => {
                setSettingsOpen(true);
                setFocusedId('settings:back');
                preferredCol = 0;
              }}
              onMouseEnter={() => setFocusedId('footer:gear')}
            >
              <MdiIcon icon="mdi:cog" size={20} />
            </button>
          </footer>
        </Show>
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
            void loadFixtureDashboard(null);
          } else {
            void bootLiveOrPairing(false);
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
