import { Bird, Droplet, Hand, HandHeart, Heart, type LucideIcon } from 'lucide-react';
import { Event, EventType } from '@/lib/eventApi';

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  baptism: 'Botezuri',
  blessing: 'Binecuvântări',
  wedding: 'Nunți',
  ordination: 'Ordinări',
  funeral: 'Înmormântări',
};

export const EVENT_TYPE_ICONS: Record<EventType, LucideIcon> = {
  baptism: Droplet,
  blessing: HandHeart,
  wedding: Heart,
  ordination: Hand,
  funeral: Bird,
};

/** Headline + people line for an event, worded per type. */
export function getEventDisplayInfo(event: Event): { title: string; subtitle?: string | null } {
  switch (event.event_type) {
    case 'baptism':
      return {
        title: `${event.baptism_count} ${event.baptism_count === 1 ? 'Botez' : 'Botezuri'}`,
        subtitle: event.baptism_names,
      };
    case 'blessing':
      return {
        title: `Binecuvântare: ${event.blessing_child_name}`,
        subtitle: `Părinți: ${event.blessing_parents_names}`,
      };
    case 'wedding':
      return {
        title: 'Nuntă',
        subtitle: `${event.wedding_groom_name} & ${event.wedding_bride_name}`,
      };
    case 'ordination':
      return { title: `Ordinare ${event.ordination_role}`, subtitle: event.ordination_person_name };
    case 'funeral':
      return { title: 'Înmormântare', subtitle: event.funeral_deceased_name };
    default:
      return { title: 'Eveniment' };
  }
}

/** Design system date format: 15.10.2026 */
export const formatEventDate = (dateString: string) =>
  new Date(dateString).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });
