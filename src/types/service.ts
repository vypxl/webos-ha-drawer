import type { LovelaceDashboardMeta } from './ha';

export const TIMEOUT_VALUES = [0, 30, 60, 120] as const;
export type IdleTimeoutSeconds = (typeof TIMEOUT_VALUES)[number];

export interface DrawerSettings {
  dashboardUrlPath: string | null;
  idleTimeoutSeconds: IdleTimeoutSeconds;
}

export interface AuthState {
  configured: boolean;
  haUrl?: string;
  accessToken?: string;
  expiresAt?: number;
  settings: DrawerSettings;
}

export type PairingPhase =
  | 'idle'
  | 'waiting_for_phone'
  | 'awaiting_oauth'
  | 'selecting_dashboard'
  | 'paired'
  | 'expired'
  | 'error';

export interface PairingStatus {
  active: boolean;
  phase: PairingPhase;
  pairUrl?: string;
  expiresAt?: number;
  haUrl?: string;
  dashboards?: LovelaceDashboardMeta[];
  error?: string;
}

export interface ServiceBridge {
  getAuth(): Promise<AuthState>;
  refreshToken(): Promise<AuthState>;
  startPairing(): Promise<PairingStatus>;
  getPairingStatus(): Promise<PairingStatus>;
  stopPairing(): Promise<{ ok: boolean }>;
  saveDashboard(urlPath: string | null): Promise<DrawerSettings>;
  saveSettings(settings: Partial<DrawerSettings>): Promise<DrawerSettings>;
  disconnect(): Promise<{ ok: boolean; warning?: string }>;
}
