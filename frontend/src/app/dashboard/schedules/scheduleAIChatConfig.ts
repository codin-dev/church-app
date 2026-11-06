import { registerModule } from '@/components/ai-chat/registry';

function scheduleToolLabels(toolName: string, args: Record<string, unknown>): string {
  switch (toolName) {
    case 'swapAllSlots':
      return `Interschimb complet sloturi (memberId ${args.memberIdA} <-> memberId ${args.memberIdB})`;
    case 'swapAssignment':
      return `Interschimbare sloturi (slotId ${args.slotId1} <-> slotId ${args.slotId2})`;
    case 'setMember':
      return args.memberId !== null && args.memberId !== undefined
        ? `Asignare slotId ${args.slotId} -> memberId ${args.memberId}`
        : `Golire slotId ${args.slotId}`;
    case 'validateSchedule':
      return 'Validare reguli';
    case 'getScheduleContext':
      return 'Citire programare';
    case 'findScheduleByDate':
      return `Cautare programare (${args.date})`;
    case 'searchMembers':
      return `Cautare membri: ${args.query || '...'}`;
    case 'addToPersonPool':
      return `Adaugare in pool (memberId ${args.memberId}, roleTypeId ${args.roleTypeId})`;
    case 'manageUnavailability':
      return `${args.action === 'add' ? 'Marcare' : 'Eliminare'} indisponibilitate (memberId ${args.memberId}, ${args.date})`;
    case 'regenerateSchedule':
      return 'Regenerare programare';
    default:
      return `Actiune: ${toolName}`;
  }
}

registerModule('schedules', {
  modifyingTools: ['swapAllSlots', 'swapAssignment', 'setMember', 'regenerateSchedule', 'addToPersonPool', 'manageUnavailability'],
  suggestions: ['Cine e programat duminica?', 'Schimba-l pe X cu Y', 'Verifica regulile'],
  toolLabelFn: scheduleToolLabels,
  chatEndpoint: (contextId) => `/schedules/${contextId}/chat`,
  historyEndpoint: (contextId) => `/schedules/${contextId}/chat/history`,
  saveEndpoint: (contextId) => `/schedules/${contextId}/chat/save`,
  clearEndpoint: (contextId) => `/schedules/${contextId}/chat/history`,
});
