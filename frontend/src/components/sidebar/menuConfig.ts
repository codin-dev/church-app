import type { LucideIcon } from 'lucide-react';
import type { ModuleKey } from '@/lib/modules';
import { CERTIFICATE_STAFF_PERMISSIONS } from '@/lib/access';
import {
  Bell,
  BookOpen,
  FilePen,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  Church,
  ClipboardCheck,
  ClipboardList,
  History,
  Droplet,
  FileChartColumn,
  FileLock,
  FileText,
  HandCoins,
  KeyRound,
  Landmark,
  Mail,
  Map as MapIcon,
  MapPin,
  Mic,
  Music,
  Package,
  ScrollText,
  Settings,
  ShieldCheck,
  Smartphone,
  Tag,
  User,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  UsersRound,
  Wrench,
  MessageSquareText,
} from 'lucide-react';

export interface MenuItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown when the person has this permission, or any of a list; null shows it to everyone. */
  permission: string | string[] | null;
  /** Hidden when the person has any of these (e.g. staff see the full list instead). */
  hiddenWith?: string[];
  requiresAll?: string[];
  /** Hidden while the church has this module switched off. */
  module?: ModuleKey;
  /** An address outside the app: rendered as a plain same-tab link, never as a client navigation. */
  external?: boolean;
  /** The target comes from the songs hub link request; the item is hidden until it is known. */
  songsHubLink?: boolean;
}

export interface MenuCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  items: MenuItem[];
  expandedByDefault: boolean;
  adminExpandedByDefault: boolean;
}

/** Sidebar menu structure; the sidebar filters items by permission and drops empty categories. */
export function buildMenuCategories(leaderOfThePlural = 'pastorilor'): MenuCategory[] {
  return [
    {
      id: 'account',
      label: 'Contul meu',
      icon: User,
      expandedByDefault: true,
      adminExpandedByDefault: true,
      items: [
        { href: '/dashboard/profile', label: 'Profilul meu', icon: User, permission: null },
        { href: '/dashboard/my-documents', label: 'Documentele mele', icon: FileText, permission: null },
        { href: '/dashboard/requests', label: 'Adeverințele mele', icon: ScrollText, permission: null, hiddenWith: CERTIFICATE_STAFF_PERMISSIONS },
      ],
    },
    {
      id: 'secretariat',
      label: 'Secretariat',
      icon: ClipboardList,
      expandedByDefault: false,
      adminExpandedByDefault: true,
      items: [
        { href: '/dashboard/members', label: 'Membri', icon: Users, permission: 'view_members' },
        { href: '/dashboard/registry', label: 'Registru intrare-ieșire', icon: BookOpen, permission: 'view_document_registry' },
        { href: '/dashboard/letters', label: 'Scrisori', icon: Mail, permission: 'view_letters' },
        { href: '/dashboard/community-map', label: 'Harta comunității', icon: MapIcon, permission: 'view_community_map' },
        { href: '/dashboard/community-map/address-quality', label: 'Calitatea adreselor', icon: MapPin,
          permission: 'view_map_locations', requiresAll: ['view_members', 'view_community_map'] },
        { href: '/dashboard/families', label: 'Familii', icon: UsersRound, permission: 'view_members' },
        { href: '/dashboard/registrations', label: 'Cereri de înscriere', icon: UserPlus, permission: 'view_registrations' },
        { href: '/dashboard/account-claims', label: 'Cereri de activare', icon: UserCheck, permission: 'approve_account_claims' },
        { href: '/dashboard/baptism-requests', label: 'Cereri de botez', icon: Droplet, permission: 'view_baptism_requests', module: 'baptism_requests' },
        { href: '/dashboard/requests', label: 'Cereri de adeverințe', icon: ScrollText, permission: CERTIFICATE_STAFF_PERMISSIONS },
        { href: '/dashboard/meeting-minutes', label: 'Procese verbale', icon: ClipboardCheck, permission: 'view_meeting_minutes' },
        { href: '/dashboard/reports', label: 'Rapoarte', icon: ChartColumn, permission: 'generate_reports' },
        { href: '/dashboard/secretariat-reports', label: 'Raport secretariat', icon: FileChartColumn, permission: 'view_secretariat_reports' },
        { href: '/dashboard/communication', label: 'Comunicare', icon: Mail, permission: 'send_bulk_messages' },
      ],
    },
    {
      id: 'church-life',
      label: 'Viața bisericii',
      icon: Church,
      expandedByDefault: false,
      adminExpandedByDefault: false,
      items: [
        { href: '/dashboard/agenda', label: `Agenda ${leaderOfThePlural.charAt(0).toUpperCase()}${leaderOfThePlural.slice(1)}`, icon: CalendarCheck, permission: 'view_agenda', module: 'agenda' },
        { href: '/dashboard/church-servants', label: 'Slujitori Biserică', icon: Church, permission: null },
        { href: '/dashboard/events', label: 'Evenimente', icon: CalendarDays, permission: null }, // Everyone can see, only admins can edit
        { href: '/dashboard/church-timeline', label: 'Cronologia bisericii', icon: History, permission: ['view_members', 'view_events'] },
        { href: '/dashboard/committees', label: 'Comitete', icon: Landmark, permission: 'view_committees', module: 'committees' },
        { href: '/dashboard/schedules', label: 'Programări', icon: CalendarClock, permission: 'manage_schedules', module: 'schedules' },
        { href: '/dashboard/projects', label: 'Proiecte', icon: HandCoins, permission: 'view_projects', module: 'projects' },
      ],
    },
    {
      id: 'resources',
      label: 'Resurse',
      icon: Music,
      expandedByDefault: false,
      adminExpandedByDefault: false,
      items: [
        { href: '/dashboard/settings/songs-hub', label: 'Cântări', icon: Music, permission: 'view_songs', module: 'songs', songsHubLink: true },
        { href: '/dashboard/cantari/trupe', label: 'Trupe Cântări', icon: Mic, permission: 'manage_singing_groups', module: 'songs' },
        { href: '/dashboard/cantari/programari', label: 'Programări Cântări', icon: CalendarRange, permission: 'manage_singing_groups', module: 'songs' },
        { href: '/dashboard/inventory', label: 'Inventar', icon: Package, permission: 'view_inventory', module: 'inventory' },
      ],
    },
    {
      id: 'settings',
      label: 'Setări',
      icon: Settings,
      expandedByDefault: false,
      adminExpandedByDefault: false,
      items: [
        { href: '/dashboard/settings', label: 'Setări generale', icon: Settings, permission: 'manage_settings' },
        { href: "/dashboard/settings/notifications", label: "Notificări de aprobare", icon: Bell, permission: "manage_settings" },
        { href: '/dashboard/settings/webauthn', label: 'Passkeys', icon: KeyRound, permission: 'manage_settings' },
        { href: '/dashboard/settings/sms', label: 'SMS', icon: Smartphone, permission: 'manage_settings' },
        { href: '/dashboard/settings/legal-documents', label: 'Documente legale', icon: FileLock, permission: 'manage_settings' },
        { href: '/dashboard/settings/certificate-models', label: 'Modele adeverințe', icon: FilePen, permission: 'approve_certificates' },
        { href: '/dashboard/settings/update-request-models', label: 'Modele cerere actualizare date', icon: MessageSquareText, permission: 'manage_members' },
        { href: '/dashboard/settings/letter-models', label: 'Modele scrisori', icon: Mail, permission: 'manage_letter_templates' },
        { href: '/dashboard/settings/member-tags', label: 'Etichete membri', icon: Tag, permission: 'manage_members' },
        { href: '/dashboard/settings/servant-types', label: 'Tipuri de slujitori', icon: UserCog, permission: 'manage_settings' },
        { href: '/dashboard/settings/committee-roles', label: 'Roluri în comitete', icon: Users, permission: 'manage_settings', module: 'committees' },
        { href: '/dashboard/users', label: 'Utilizatori și acces', icon: ShieldCheck, permission: 'manage_roles' },
        { href: '/dashboard/diagnostics', label: 'Diagnostice', icon: Wrench, permission: 'manage_settings' },
      ],
    },
  ];
}
