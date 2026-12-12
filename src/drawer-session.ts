import { createSignal, createStore, reconcile } from 'solid-js';
import type { HassEntitiesMap, LovelaceDashboardMeta, ParsedDashboard } from './types/ha';
import type { DrawerSettings, IdleTimeoutSeconds, PairingStatus } from './types/service';
import { isWebOsRuntime, serviceBridge } from './bridge/service-bridge';
import { createPairingController } from './bridge/pairing';
import type { ServiceCallPayload } from './ha/actions';
import { parseLovelaceConfig } from './ha/lovelace';
import { createSliders } from './ha/sliders';
import { createLiveDashboard } from './ha/live-dashboard';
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
  const [screen, setScreen] = createSignal<ScreenMode>('loading');
  const [fixtureMode, setFixtureMode] = createSignal(false);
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
  const [pairingStatus, setPairingStatus] = createSignal<PairingStatus>({
    active: false,
    phase: 'idle',
  });

  const [entities, setEntities] = createStore<HassEntitiesMap>({});

  let wsClient: ReturnType<typeof createLiveDashboard> | null = null;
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
    wsClient?.disconnect();
    wsClient = null;
    setWsStatus('disconnected');
  };

  let modeVersion = 0;
  let fixtureMod: typeof import('./fixtures/demo-dashboard') | null = null;

  function resetDashboard() {
    sliders.reset();
    setParsedDashboard(null);
    setEntities(reconcile({}));
    setErrorBanner(null);
    ui.reset();
  }

  function showDashboard(dashboard: ParsedDashboard) {
    setParsedDashboard(dashboard);
    setScreen('dashboard');
    ui.dashboardReady();
  }

  function switchMode(next: ScreenMode) {
    modeVersion++;
    cleanupWs();
    resetDashboard();
    ui.closeSettings();
    setFixtureMode(false);
    setScreen(next);
  }

  const loadFixtureDashboard = async (urlPath: string | null) => {
    if (!import.meta.env.DEV) return;
    const version = ++modeVersion;
    pairing.stop();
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
    switchMode('loading');
    setSettings(auth.settings);
    setHaUrl(auth.haUrl);
    setDashboards([{ url_path: null, title: 'Overview' }]);

    wsClient = createLiveDashboard({
      haUrl: auth.haUrl,
      accessToken: auth.accessToken,
      path: auth.settings.dashboardUrlPath,
      expiresAt: auth.expiresAt,
      refreshToken: serviceBridge.refreshToken,
      onStatusChange: setWsStatus,
      onList: setDashboards,
      onReset: resetDashboard,
      onReady: showDashboard,
      onEntities(event) {
        setEntities((draft) => {
          applyCompressedEntitiesEvent(draft, event);
          sliders.sync(draft);
        });
      },
      onError: showConnectionError,
    });
    wsClient.start();
  });

  function enterPairingFlow() {
    switchMode('pairing');
    return pairing.start();
  }

  function bootLiveOrPairing(demoFallback = false) {
    switchMode('loading');
    return pairing.boot(
      () => (demoFallback ? void loadFixtureDashboard(null) : void enterPairingFlow()),
      (message) => (demoFallback ? void loadFixtureDashboard(null) : showConnectionError(message)),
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

    if (wsClient) {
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
    const mode = resolveInitialDevMode();
    return mode === 'fixture' ? loadFixtureDashboard(null) : bootLiveOrPairing(mode === 'auto');
  }

  function dispose() {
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
    parsedDashboard,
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
