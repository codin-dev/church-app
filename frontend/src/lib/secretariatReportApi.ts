import { api } from './api';
import { API_BASE } from './apiBase';

export interface SecretariatReportListItem {
  id: number;
  year: number;
  generated_at: string;
  generated_by: number;
  generated_by_name: string;
  pptx_file_path: string | null;
}

export interface SecretariatReportData {
  year: number;
  generatedAt: string;
  summary: {
    totalMembers: number;
    totalDependents: number;
    totalFamilies: number;
  };
  memberAgeDistribution: { range: string; count: number }[];
  dependentAgeDistribution: { range: string; count: number }[];
  genderDistribution: { M: number; F: number };
  newMembers: { name: string; date: string; method: string }[];
  membersLeft: { name: string; date: string; reason: string }[];
  events: {
    baptisms: { date: string; names: string; count: number; ministers: string }[];
    blessings: { date: string; childName: string; parents: string }[];
    weddings: { date: string; bride: string; groom: string; ministers: string }[];
    ordinations: { date: string; person: string; role: string }[];
    funerals: { date: string; deceased: string; ministers: string }[];
  };
}

export interface SecretariatReport {
  id: number;
  year: number;
  report_data: SecretariatReportData;
  pptx_file_path: string | null;
  generated_at: string;
  generated_by: number;
  created_at: string;
}

export const secretariatReportApi = {
  list: async (year?: number) => {
    const params = year ? `?year=${year}` : '';
    return api.get<SecretariatReportListItem[]>(`/secretariat-reports${params}`);
  },

  getById: async (id: number) => {
    return api.get<SecretariatReport>(`/secretariat-reports/${id}`);
  },

  generate: async (year: number) => {
    return api.post<SecretariatReport>('/secretariat-reports/generate', { year });
  },

  delete: async (id: number) => {
    return api.delete<void>(`/secretariat-reports/${id}`);
  },

  getDownloadUrl: (id: number) => {
    const baseUrl = API_BASE;
    return `${baseUrl}/secretariat-reports/${id}/download`;
  },
};
