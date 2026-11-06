import { EventRepository, EventFilters } from '../repositories/EventRepository';
import { Event, EventStatistics } from '../types';

export class EventService {
  private eventRepository: EventRepository;

  constructor() {
    this.eventRepository = new EventRepository();
  }

  async getAllEvents(filters: EventFilters = {}): Promise<Event[]> {
    return await this.eventRepository.findAll(filters);
  }

  async getEventById(id: number): Promise<Event | null> {
    return await this.eventRepository.findById(id);
  }

  async createEvent(eventData: Partial<Event>, userId: number): Promise<Event> {
    // Validate required fields based on event type
    this.validateEventData(eventData);

    return await this.eventRepository.create(eventData, userId);
  }

  async updateEvent(id: number, eventData: Partial<Event>, userId: number): Promise<Event> {
    // Validate event data if event_type is being changed
    if (eventData.event_type) {
      this.validateEventData(eventData);
    }

    return await this.eventRepository.update(id, eventData, userId);
  }

  async deleteEvent(id: number): Promise<void> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new Error('Event not found');
    }

    await this.eventRepository.delete(id);
  }

  async getStatistics(year: number): Promise<EventStatistics> {
    const stats = await this.eventRepository.getStatisticsByYear(year);
    return {
      year,
      ...stats,
    };
  }

  async getAvailableYears(): Promise<number[]> {
    return await this.eventRepository.getAvailableYears();
  }

  private validateEventData(eventData: Partial<Event>): void {
    if (!eventData.event_type) {
      throw new Error('Event type is required');
    }

    if (!eventData.event_date) {
      throw new Error('Event date is required');
    }

    // Validate type-specific required fields
    switch (eventData.event_type) {
      case 'baptism':
        if (!eventData.baptism_names) {
          throw new Error('Baptism names are required');
        }
        if (!eventData.baptism_count || eventData.baptism_count < 1) {
          throw new Error('Baptism count must be at least 1');
        }
        break;

      case 'blessing':
        if (!eventData.blessing_parents_names) {
          throw new Error('Parent names are required for blessing');
        }
        if (!eventData.blessing_child_name) {
          throw new Error('Child name is required for blessing');
        }
        if (!eventData.blessing_child_birthdate) {
          throw new Error('Child birthdate is required for blessing');
        }
        break;

      case 'wedding':
        if (!eventData.wedding_bride_name) {
          throw new Error('Bride name is required for wedding');
        }
        if (!eventData.wedding_groom_name) {
          throw new Error('Groom name is required for wedding');
        }
        break;

      case 'ordination':
        if (!eventData.ordination_person_name) {
          throw new Error('Person name is required for ordination');
        }
        if (!eventData.ordination_role) {
          throw new Error('Ordination role is required');
        }
        break;

      case 'funeral':
        if (!eventData.funeral_deceased_name) {
          throw new Error('Deceased name is required for funeral');
        }
        break;

      default:
        throw new Error('Invalid event type');
    }
  }
}
