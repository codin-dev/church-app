import { api } from './api';
import { ApiResponse, MemberTag, TagRef } from '@/types';

/** Member tags (see the backend's memberTag.routes.ts for who may do what). */
export const memberTagApi = {
  list: (): Promise<ApiResponse<MemberTag[]>> => api.get('/member-tags'),
  forMember: (memberId: number): Promise<ApiResponse<TagRef[]>> => api.get(`/members/${memberId}/tags`),
  create: (name: string): Promise<ApiResponse<MemberTag>> => api.post('/member-tags', { name }),
  rename: (id: number, name: string): Promise<ApiResponse<MemberTag>> => api.put(`/member-tags/${id}`, { name }),
  remove: (id: number): Promise<ApiResponse<{ removedFrom: number }>> => api.delete(`/member-tags/${id}`),
  setForMember: (memberId: number, tagIds: number[]): Promise<ApiResponse<TagRef[]>> =>
    api.put(`/members/${memberId}/tags`, { tagIds }),
};
