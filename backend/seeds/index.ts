import type { SeedModule } from './context';
import { settingsModule } from './modules/settings';
import { membersModule } from './modules/members';
import { familiesModule } from './modules/families';
import { accountsModule } from './modules/accounts';
import { ministryModule } from './modules/ministry';
import { committeesModule } from './modules/committees';
import { eventsModule } from './modules/events';
import { agendaModule } from './modules/agenda';
import { meetingsModule } from './modules/meetings';
import { songsModule } from './modules/songs';
import { schedulesModule } from './modules/schedules';
import { singingGroupsModule } from './modules/singingGroups';
import { requestsModule } from './modules/requests';
import { registryModule } from './modules/registry';
import { inventoryModule } from './modules/inventory';
import { projectsModule } from './modules/projects';
import { communicationModule } from './modules/communication';

/**
 * Modulele de seed, în ordinea dependențelor (un modul poate folosi `ctx.ids`
 * create de cele dinaintea lui). Convenția e descrisă în README.md.
 */
export const modules: SeedModule[] = [
  settingsModule,
  membersModule,
  familiesModule,
  accountsModule,
  ministryModule,
  committeesModule,
  eventsModule,
  agendaModule,
  meetingsModule,
  songsModule,
  schedulesModule,
  singingGroupsModule,
  requestsModule,
  registryModule,
  inventoryModule,
  projectsModule,
  communicationModule,
];
