import { api } from '../api';
import type { HubReply } from '../songsHubSettings';

const BASE = '/songs-hub';

export const getSongsHubStatus = (): Promise<HubReply> => api.requestWithStatus<HubReply['body']>('GET', BASE);

export const connectSongsHub = (code: string): Promise<HubReply> =>
  api.requestWithStatus<HubReply['body']>('POST', `${BASE}/connect`, { code });

export const disconnectSongsHub = (): Promise<HubReply> => api.requestWithStatus<HubReply['body']>('DELETE', BASE);
