import type { CreateEventRequest, EventType } from './eventApi';

type EventField = keyof CreateEventRequest;

/** The fields every event type has */
const COMMON_FIELDS: EventField[] = ['event_type', 'event_date', 'description', 'officiating_ministers'];

/** The fields that belong to one event type only */
const TYPE_FIELDS: Record<EventType, EventField[]> = {
  baptism: ['baptism_names', 'baptism_count'],
  blessing: ['blessing_parents_names', 'blessing_child_name', 'blessing_child_birthdate'],
  wedding: ['wedding_bride_name', 'wedding_groom_name'],
  ordination: ['ordination_person_name', 'ordination_role'],
  funeral: ['funeral_deceased_name'],
};

/**
 * Keeps only the fields of the chosen event type, so that a baptism is never sent with
 * the empty fields of a blessing or a wedding.
 */
export function eventFormPayload(formData: Partial<CreateEventRequest>): Partial<CreateEventRequest> {
  const eventType = formData.event_type ?? 'baptism';
  const fields = [...COMMON_FIELDS, ...TYPE_FIELDS[eventType]];
  const payload: Partial<CreateEventRequest> = {};
  for (const field of fields) {
    if (formData[field] !== undefined) {
      (payload as Record<string, unknown>)[field] = formData[field];
    }
  }
  return payload;
}
