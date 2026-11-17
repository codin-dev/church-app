import { api } from './api';
import {
  ApiResponse, UpdateRequestChannel, UpdateRequestContext, UpdateRequestSendResult, UpdateRequestTemplate,
  UpdateRequestTemplateKey,
} from '@/types';
import type { TemplateField } from '@/components/ui/RichTextEditor';

type TemplateInput = { subject?: string | null; body: string };

/** Data update requests (see the backend's memberUpdateRequest.routes.ts for who may do what). */
export const updateRequestApi = {
  templates: (): Promise<ApiResponse<{ templates: UpdateRequestTemplate[]; fields: TemplateField[] }>> =>
    api.get('/member-update-request-templates'),
  saveTemplate: (key: UpdateRequestTemplateKey, input: TemplateInput): Promise<ApiResponse<void>> =>
    api.put(`/member-update-request-templates/${key}`, input),
  resetTemplate: (key: UpdateRequestTemplateKey): Promise<ApiResponse<void>> =>
    api.post(`/member-update-request-templates/${key}/reset`, {}),
  previewTemplate: (key: UpdateRequestTemplateKey, input: TemplateInput): Promise<ApiResponse<{ subject: string | null; body: string }>> =>
    api.post(`/member-update-request-templates/${key}/preview`, input),
  context: (memberId: number): Promise<ApiResponse<UpdateRequestContext>> => api.get(`/members/${memberId}/update-request`),
  send: (memberId: number, channels: UpdateRequestChannel[]): Promise<ApiResponse<UpdateRequestSendResult>> =>
    api.post(`/members/${memberId}/update-request`, { channels }),
};
