import { createSignal, createStore, reconcile } from 'solid-js';
import type { HassEntitiesMap, LovelaceDashboardMeta, ParsedDashboard } from './types/ha';
import type { DrawerSettings, IdleTimeoutSeconds, PairingStatus } from './types/service';
import { isWebOsRuntime, serviceBridge } from './bridge/service-bridge';
import { createPairingController } from './bridge/pairing';
import type { ServiceCallPayload } from './ha/actions';
import { parseLovelaceConfig } from './ha/lovelace';
import { createSliders } from './ha/sliders';
import { createLiveDashboard } from './ha/live-dashboard';
import {
  cacheServer,
  clearDashboardCache,
  readDashboardCache,
  writeDashboardCache,
} from './ha/dashboard-cache';
import { applyCompressedEntitiesEvent, type HaConnectionStatus } from './ha/ws-client';

export type ScreenMode = 'loading' | 'pairing' | 'dashboard';

function resolveInitialDevMode(): 'fixture' | 'live' | 'auto' {
  if (!import.meta.env.DEV || isWebOsRuntime()) {
    return 'live';
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('live') === '1') return 'live';
  if (params.get('fixture') === '1') return 'fixture';
  return 'auto';
}

export function createDrawerSession(ui: {
  reset: () => void;
  closeSettings: () => void;
  dashboardReady: () => void;
}) {
  const mode = resolveInitialDevMode();
  const initial = mode === 'fixture' ? null : readDashboardCache();
  const [preview, setPreview] = createSignal(initial);
  const [activeViewIndex, setActiveViewIndex] = createSignal(initial?.viewIndex ?? 0);
  const [screen, setScreen] = createSignal<ScreenMode>(initial ? 'dashboard' : 'loading');
  const [fixtureMode, setFixtureMode] = createSignal(false);
  const [haUrl, setHaUrl] = createSignal<string | undefined>(undefined);
  const [wsStatus, setWsStatus] = createSignal<HaConnectionStatus>('disconnected');
  const [errorBanner, setErrorBanner] = createSignal<string | null>(null);

  const [settings, setSettings] = createSignal<DrawerSettings>({
    dashboardUrlPath: initial?.path ?? null,
    idleTimeoutSeconds: 60,
  });

  const [dashboards, setDashboards] = createSignal<LovelaceDashboardMeta[]>([
    { url_path: null, title: 'Overview' },
  ]);
  const [parsedDashboard, setParsedDashboard] = createSignal<ParsedDashboard | null>(null);
  const [pairingStatus, setPairingStatus] = createSignal<PairingStatus>({
    active: false,
    phase: 'idle',
  });

  const [entities, setEntities] = createStore<HassEntitiesMap>({});

  let wsClient: ReturnType<typeof createLiveDashboard> | null = null;
  let cacheTimer: ReturnType<typeof setTimeout> | undefined;
  let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

  function savePreview() {
    clearTimeout(cacheTimer);
    cacheTimer = undefined;
    const dashboard = parsedDashboard();
    const server = haUrl();
    if (!wsClient || !dashboard || !server || preview()) return;
    writeDashboardCache({
      server,
      path: settings().dashboardUrlPath,
      viewIndex: activeViewIndex(),
      dashboard,
      entities,
    });
  }

  function schedulePreview(delay = 2000) {
    cacheTimer ??= setTimeout(savePreview, delay);
  }

  function selectView(index: number) {
    setActiveViewIndex(index);
    if (wsClient && !preview()) schedulePreview();
  }

  function discardPreview() {
    clearTimeout(cacheTimer);
    cacheTimer = undefined;
    setPreview(null);
    clearDashboardCache();
  }

  const sliders = createSliders({
    entities,
    offline: fixtureMode,
    write(entity) {
      setEntities((draft) => {
        draft[entity.entity_id] = entity;
      });
    },
    send: (payload) => wsClient?.callService(payload) ?? Promise.reject(new Error('Disconnected')),
    onError: setErrorBanner,
  });

  const cleanupWs = () => {
    clearTimeout(snapshotTimer);
    clearTimeout(cacheTimer);
    cacheTimer = undefined;
    wsClient?.disconnect();
    wsClient = null;
    setWsStatus('disconnected');
  };

  let modeVersion = 0;
  let fixtureMod: typeof import('./fixtures/demo-dashboard') | null = null;

  function resetDashboard() {
    clearTimeout(snapshotTimer);
    sliders.reset();
    setParsedDashboard(null);
    setEntities(reconcile({}));
    setErrorBanner(null);
    ui.reset();
  }

  function showDashboard(dashboard: ParsedDashboard) {
    const previousIndex = activeViewIndex();
    const previous = preview()?.dashboard.views[previousIndex];
    const index = previous
      ? dashboard.views.findIndex((view) =>
          previous.path ? view.path === previous.path : view.title === previous.title,
        )
      : -1;
    setPreview(null);
    setActiveViewIndex(Math.max(0, index));
    setParsedDashboard(dashboard);
    setScreen('dashboard');
    if (index !== previousIndex) ui.dashboardReady();
  }

  function switchMode(next: ScreenMode) {
    modeVersion++;
    cleanupWs();
    resetDashboard();
    setPreview(null);
    ui.closeSettings();
    setFixtureMode(false);
    setScreen(next);
  }

  const loadFixtureDashboard = async (urlPath: string | null) => {
    if (!import.meta.env.DEV) return;
    const version = ++modeVersion;
    pairing.stop();
    setPreview(null);
    sliders.reset();
    cleanupWs();
    if (!fixtureMod) {
      fixtureMod = await import('./fixtures/demo-dashboard');
    }
    if (version !== modeVersion) return;
    ui.reset();
    ui.closeSettings();
    setFixtureMode(true);
    setHaUrl(undefined);
    setErrorBanner(null);
    setDashboards(fixtureMod.FIXTURE_DASHBOARDS);
    setSettings((prev) => ({ ...prev, dashboardUrlPath: urlPath }));

    const key = urlPath ?? '__default__';
    const raw =
      fixtureMod.FIXTURE_LOVELACE_CONFIGS[key] ??
      fixtureMod.FIXTURE_LOVELACE_CONFIGS['__default__'];
    setEntities(reconcile(fixtureMod.createInitialFixtureEntities()));
    if (raw) showDashboard(parseLovelaceConfig(raw));
  };

  const showConnectionError = (message: string) => {
    setErrorBanner(message);
    setScreen('dashboard');
  };

  const pairing = createPairingController(serviceBridge, setPairingStatus, (auth) => {
    if (!auth.haUrl || !auth.accessToken) return;
    const cached = preview();
    if (
      !cached ||
      cached.server !== cacheServer(auth.haUrl) ||
      cached.path !== auth.settings.dashboardUrlPath
    ) {
      if (cached) discardPreview();
      switchMode('loading');
    }
    setSettings(auth.settings);
    setHaUrl(auth.haUrl);
    setDashboards([{ url_path: null, title: 'Overview' }]);

    // Subscription events can arrive on either side of the service reply.
    // Keep the preview separate until we have both layout and fresh values.
    let receivedSnapshot = false;
    let waiting: ParsedDashboard | undefined;
    function publish(dashboard: ParsedDashboard) {
      clearTimeout(snapshotTimer);
      waiting = undefined;
      showDashboard(dashboard);
      schedulePreview(0);
    }
    wsClient = createLiveDashboard({
      haUrl: auth.haUrl,
      accessToken: auth.accessToken,
      path: auth.settings.dashboardUrlPath,
      expiresAt: auth.expiresAt,
      refreshToken: serviceBridge.refreshToken,
      onStatusChange: setWsStatus,
      onList: setDashboards,
      onReset() {
        receivedSnapshot = false;
        waiting = undefined;
        resetDashboard();
      },
      onReady(dashboard) {
        if (!preview() || receivedSnapshot || !dashboard.entityIds.length)
          return publish(dashboard);
        waiting = dashboard;
        // A dashboard with only missing entities may send no initial event.
        snapshotTimer = setTimeout(() => publish(dashboard), 1500);
      },
      onEntities(event) {
        setEntities((draft) => {
          applyCompressedEntitiesEvent(draft, event);
          sliders.sync(draft);
        });
        receivedSnapshot = true;
        if (waiting) publish(waiting);
        else if (parsedDashboard()) schedulePreview();
      },
      onError(message, reason) {
        if (reason !== 'connection') discardPreview();
        showConnectionError(message);
      },
    });
    wsClient.start();
  });

  function enterPairingFlow() {
    discardPreview();
    switchMode('pairing');
    return pairing.start();
  }

  function bootLiveOrPairing(demoFallback = false) {
    if (!preview()) switchMode('loading');
    return pairing.boot(
      () => {
        if (!demoFallback) return void enterPairingFlow();
        discardPreview();
        void loadFixtureDashboard(null);
      },
      (message) =>
        demoFallback && !preview() ? void loadFixtureDashboard(null) : showConnectionError(message),
    );
  }

  const executeServiceCall = (payload: ServiceCallPayload) => {
    if (fixtureMode() && fixtureMod) {
      const target = payload.target?.entity_id;
      const targetIds = typeof target === 'string' ? [target] : target;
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

    if (wsClient && !preview()) {
      sliders.flush();
      void wsClient.callService(payload).catch((err) => {
        setErrorBanner(err instanceof Error ? err.message : 'Service call failed');
      });
    }
  };

  const selectDashboard = async (urlPath: string | null) => {
    setSettings((prev) => ({ ...prev, dashboardUrlPath: urlPath }));
    ui.closeSettings();
    if (fixtureMode()) {
      await loadFixtureDashboard(urlPath);
      return;
    }
    const version = modeVersion;
    discardPreview();
    sliders.flush();
    const loading = wsClient?.load(urlPath);
    try {
      await serviceBridge.saveDashboard(urlPath);
    } catch {
      if (version === modeVersion) setErrorBanner('Could not save dashboard selection.');
    }
    if (version !== modeVersion) return;
    if (loading) await loading;
    else await bootLiveOrPairing();
  };

  const setIdleTimeout = async (seconds: IdleTimeoutSeconds) => {
    setSettings((prev) => ({ ...prev, idleTimeoutSeconds: seconds }));
    if (!fixtureMode()) {
      try {
        const updated = await serviceBridge.saveSettings({ idleTimeoutSeconds: seconds });
        setSettings(updated);
      } catch {
        // Keep the local timeout for this session.
      }
    }
  };

  const disconnect = async () => {
    let warning: string | undefined;
    if (!fixtureMode()) {
      pairing.stop();
      discardPreview();
      sliders.reset();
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

  function start() {
    return mode === 'fixture' ? loadFixtureDashboard(null) : bootLiveOrPairing(mode === 'auto');
  }

  function flush() {
    sliders.flush();
    if (cacheTimer !== undefined) savePreview();
  }

  function dispose() {
    if (cacheTimer !== undefined) savePreview();
    modeVersion++;
    pairing.stop();
    sliders.reset();
    cleanupWs();
  }

  return {
    screen,
    fixtureMode,
    settings,
    dashboards,
    preview,
    parsedDashboard: () => preview()?.dashboard ?? parsedDashboard(),
    activeViewIndex,
    selectView,
    flush,
    pairingStatus,
    haUrl,
    wsStatus,
    errorBanner,
    entities: sliders.entities,
    sliders,
    start,
    dispose,
    stopPairing: pairing.stop,
    enterPairingFlow,
    bootLiveOrPairing,
    loadFixtureDashboard,
    executeServiceCall,
    selectDashboard,
    setIdleTimeout,
    disconnect,
  };
}
