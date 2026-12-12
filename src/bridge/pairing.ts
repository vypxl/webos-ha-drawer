import type { AuthState, PairingStatus, ServiceBridge } from '../types/service';

export function createPairingController(
  bridge: ServiceBridge,
  onStatus: (status: PairingStatus) => void,
  onAuth: (auth: AuthState) => void,
) {
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = false;
  function stop() {
    run++;
    clearTimeout(timer);
    if (active) void bridge.stopPairing().catch(() => {});
    active = false;
  }
  async function start() {
    const id = ++run;
    clearTimeout(timer);
    active = true;
    onStatus({ active: false, phase: 'idle' });
    async function poll(first = false) {
      try {
        const status = await (first ? bridge.startPairing() : bridge.getPairingStatus());
        if (id !== run) return;
        onStatus(status);
        active = status.active;
        if (status.phase === 'paired') {
          const auth = await bridge.getAuth();
          if (id !== run) return;
          if (!auth.configured || !auth.haUrl || !auth.accessToken)
            throw new Error('No paired Home Assistant credentials.');
          onAuth(auth);
        } else if (status.active && status.phase !== 'error') {
          timer = setTimeout(() => void poll(), 1200);
        }
      } catch (error) {
        if (id === run)
          onStatus({
            active: false,
            phase: 'error',
            error: error instanceof Error ? error.message : 'Pairing failed.',
          });
      }
    }
    await poll(true);
  }

  async function boot(onMissing: () => void, onFailure: (message: string) => void) {
    stop();
    const id = run;
    try {
      const auth = await bridge.getAuth();
      if (id !== run) return;
      if (auth.configured && auth.haUrl && auth.accessToken) onAuth(auth);
      else onMissing();
    } catch (error) {
      if (id === run)
        onFailure(error instanceof Error ? error.message : 'Could not load saved credentials.');
    }
  }
  return { start, boot, stop };
}
