import type { AuthState, DrawerSettings, PairingStatus, ServiceBridge } from '../types/service';
import { id as serviceId } from '../../service/services.json';

interface WebOsServiceError {
  errorCode?: number;
  errorText?: string;
}

interface WebOsServiceRequestOptions {
  method: string;
  parameters?: Record<string, unknown>;
  onSuccess?: (response: Record<string, unknown>) => void;
  onFailure?: (error: WebOsServiceError) => void;
}

interface WebOsGlobal {
  service?: {
    request?: (uri: string, options: WebOsServiceRequestOptions) => void;
  };
}

type WindowWithWebOs = Window & {
  webOS?: WebOsGlobal;
};

const SERVICE_URI = 'luna://' + serviceId;

export function isWebOsRuntime(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const webOS = (window as WindowWithWebOs).webOS;
  return typeof webOS?.service?.request === 'function';
}

function callLunaService<T>(method: string, parameters: Record<string, unknown>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const requestFn = (window as WindowWithWebOs).webOS?.service?.request;
    if (typeof requestFn !== 'function') {
      reject(new Error('webOS Luna service API is unavailable.'));
      return;
    }

    requestFn(SERVICE_URI, {
      method,
      parameters,
      onSuccess(response) {
        if (response.returnValue === false) {
          const errText =
            typeof response.errorText === 'string' && response.errorText
              ? response.errorText
              : `Service method ${method} failed.`;
          reject(new Error(errText));
          return;
        }
        resolve(response as unknown as T);
      },
      onFailure(error) {
        reject(new Error(error.errorText || `Luna request failed for ${method}.`));
      },
    });
  });
}

async function callDevService<T>(method: string, parameters: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/__luna/${encodeURIComponent(method)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(parameters),
  });

  let data: Record<string, unknown>;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`Dev service returned invalid JSON (HTTP ${response.status}).`);
  }

  if (!response.ok || data.returnValue === false) {
    const errText =
      typeof data.errorText === 'string' && data.errorText
        ? data.errorText
        : `Dev service method ${method} failed (HTTP ${response.status}).`;
    throw new Error(errText);
  }

  return data as unknown as T;
}

function invokeService<T>(method: string, parameters: Record<string, unknown> = {}): Promise<T> {
  if (isWebOsRuntime()) {
    return callLunaService<T>(method, parameters);
  }
  if (import.meta.env.DEV) return callDevService<T>(method, parameters);
  return Promise.reject(new Error('webOS Luna service API is unavailable.'));
}

export function createServiceBridge(): ServiceBridge {
  return {
    getAuth: () => invokeService<AuthState>('getAuth'),
    refreshToken: () => invokeService<AuthState>('refreshToken'),
    startPairing: () => invokeService<PairingStatus>('startPairing'),
    getPairingStatus: () => invokeService<PairingStatus>('getPairingStatus'),
    stopPairing: () => invokeService<{ ok: boolean }>('stopPairing'),
    saveDashboard: (urlPath: string | null) =>
      invokeService<DrawerSettings>('saveDashboard', { urlPath }),
    saveSettings: (settings: Partial<DrawerSettings>) =>
      invokeService<DrawerSettings>('saveSettings', settings as Record<string, unknown>),
    disconnect: () => invokeService<{ ok: boolean; warning?: string }>('disconnect'),
  };
}

export const serviceBridge: ServiceBridge = createServiceBridge();
