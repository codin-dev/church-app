import { api } from './api';
import { ApiResponse } from '@/types';

export type EventType = 'baptism' | 'blessing' | 'wedding' | 'ordination' | 'funeral';

export interface Event {
  id: number;
  event_type: EventType;
  event_date: string;
  description?: string | null;

  // Botez (Baptism) fields
  baptism_names?: string | null;
  baptism_count?: number | null;

  // Binecuvântare (Blessing) fields
  blessing_parents_names?: string | null;
  blessing_child_name?: string | null;
  blessing_child_birthdate?: string | null;

  // Nuntă (Wedding) fields
  wedding_bride_name?: string | null;
  wedding_groom_name?: string | null;

  // Ordinare (Ordination) fields
  ordination_person_name?: string | null;
  ordination_role?: string | null;

  // Înmormântare (Funeral) fields
  funeral_deceased_name?: string | null;

  // Common fields
  officiating_ministers?: string | null;

  // Audit fields
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface EventStatistics {
  year: number;
  baptisms: number;
  blessings: number;
  weddings: number;
  ordinations: number;
  funerals: number;
  total: number;
}

export interface EventFilters {
  year?: number;
  eventType?: EventType;
}

export interface CreateEventRequest {
  event_type: EventType;
  event_date: string;
  description?: string;
  baptism_names?: string;
  baptism_count?: number;
  blessing_parents_names?: string;
  blessing_child_name?: string;
  blessing_child_birthdate?: string;
  wedding_bride_name?: string;
  wedding_groom_name?: string;
  ordination_person_name?: string;
  ordination_role?: string;
  funeral_deceased_name?: string;
  officiating_ministers?: string;
}

export const eventApi = {
  // Get all events with optional filters
  getAll: async (filters?: EventFilters): Promise<ApiResponse<Event[]>> => {
    const params = new URLSearchParams();
    if (filters?.year) params.append('year', filters.year.toString());
    if (filters?.eventType) params.append('eventType', filters.eventType);

    const queryString = params.toString();
    return api.get(`/events${queryString ? `?${queryString}` : ''}`);
  },

  // Get event by ID
  getById: async (id: number): Promise<ApiResponse<Event>> => {
    return api.get(`/events/${id}`);
  },

  // Create new event
  create: async (data: CreateEventRequest): Promise<ApiResponse<Event>> => {
    return api.post('/events', data);
  },

  // Update event
  update: async (id: number, data: Partial<CreateEventRequest>): Promise<ApiResponse<Event>> => {
    return api.put(`/events/${id}`, data);
  },

  // Delete event
  delete: async (id: number): Promise<ApiResponse<void>> => {
    return api.delete(`/events/${id}`);
  },

  // Get statistics for a specific year
  getStatistics: async (year: number): Promise<ApiResponse<EventStatistics>> => {
    return api.get(`/events/statistics/${year}`);
  },

  // Get available years with events
  getAvailableYears: async (): Promise<ApiResponse<number[]>> => {
    return api.get('/events/years');
  },
};
