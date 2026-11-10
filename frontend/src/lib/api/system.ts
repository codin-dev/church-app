import { api } from '../api';

export async function getVersion(): Promise<string> {
  const response = await api.get<{ version: string }>('/system/version');
  if (!response.success || !response.data) throw new Error('Versiunea nu a putut fi citită');
  return response.data.version;
}
