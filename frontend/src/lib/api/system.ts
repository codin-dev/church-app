import { api } from '../api';
import type { NoticeKind, ReleaseNotice, UpdateCheck } from '../releaseNotice';

export interface VersionInfoDto {
  version: string;
  latest: string | null;
}

export async function getVersion(): Promise<VersionInfoDto> {
  const response = await api.get<VersionInfoDto>('/system/version');
  if (!response.success || !response.data) throw new Error('Versiunea nu a putut fi citită');
  return response.data;
}

export async function getReleaseNotice(): Promise<ReleaseNotice> {
  const response = await api.get<ReleaseNotice>('/system/release-notice');
  if (!response.success || !response.data) throw new Error('Noutățile nu au putut fi citite');
  return response.data;
}

export async function markReleaseNoticeSeen(kind: NoticeKind, version: string): Promise<void> {
  await api.post('/system/release-notice/seen', { kind, version });
}

/** Asks the server to read the update feed now (it does so at most once a minute). */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const response = await api.post<UpdateCheck>('/system/update-check', {});
  if (!response.success || !response.data) throw new Error('Verificarea nu a reușit');
  return response.data;
}
