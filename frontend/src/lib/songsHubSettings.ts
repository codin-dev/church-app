export const CONFIRM_DISCONNECT =
  'Oamenii bisericii nu vor mai putea intra în biblioteca de cântări cu contul de aici. Continui?';
export const CONNECT_ERROR = 'Conectarea nu a reușit. Încearcă din nou.';
export const LOAD_ERROR = 'Nu am putut încărca starea conexiunii. Încearcă din nou.';

export interface HubStatus {
  connected: boolean;
  hubName?: string;
  hubUrl?: string;
  connectedAt?: string;
}

export interface HubReply {
  status: number;
  body: { success?: boolean; message?: string; data?: HubStatus };
}

export type StatusState =
  | { kind: 'unavailable' }
  | { kind: 'ready'; status: HubStatus }
  | { kind: 'error'; message: string };

/** 404 means the songs hub is switched off on the server: the page and the settings entry do not exist */
export function interpretStatusReply(reply: HubReply): StatusState {
  if (reply.status === 404) return { kind: 'unavailable' };
  if (reply.status >= 200 && reply.status < 300 && reply.body.data) return { kind: 'ready', status: reply.body.data };
  return { kind: 'error', message: reply.body.message || LOAD_ERROR };
}

export type ConnectOutcome = { ok: true; status: HubStatus } | { ok: false; message: string };

/** Used for connect and disconnect: both answer the new status, or an error with a Romanian message */
export function interpretConnectReply(reply: HubReply): ConnectOutcome {
  if (reply.status >= 200 && reply.status < 300 && reply.body.data) return { ok: true, status: reply.body.data };
  return { ok: false, message: reply.body.message || CONNECT_ERROR };
}

export function connectedLabel(hubName: string | undefined): string {
  return `Conectat la ${hubName?.trim() || 'biblioteca de cântări'}`;
}

/** "din 17 noiembrie 2026"; empty when the date is missing or invalid. `timeZone` is for tests only */
export function connectedSince(connectedAt: string | undefined, timeZone?: string): string {
  if (!connectedAt) return '';
  const date = new Date(connectedAt);
  if (Number.isNaN(date.getTime())) return '';
  const formatted = date.toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone });
  return `din ${formatted}`;
}

export interface StatusView {
  showCodeField: boolean;
  showDisconnect: boolean;
  connectedLabel: string | null;
  connectedSince: string;
}

export function describeStatus(status: HubStatus, timeZone?: string): StatusView {
  if (!status.connected) return { showCodeField: true, showDisconnect: false, connectedLabel: null, connectedSince: '' };
  return {
    showCodeField: false,
    showDisconnect: true,
    connectedLabel: connectedLabel(status.hubName),
    connectedSince: connectedSince(status.connectedAt, timeZone),
  };
}
