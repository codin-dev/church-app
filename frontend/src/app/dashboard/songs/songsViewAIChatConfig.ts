import { registerModule } from '@/components/ai-chat/registry';

registerModule('songs-view', {
  modifyingTools: [],
  suggestions: ['Validează acordurile', 'Transpune la A', 'Ce capo să folosesc?'],
  toolLabelFn: (toolName: string, args: Record<string, unknown>) => {
    switch (toolName) {
      case 'getSongContent': return 'Citire cantare';
      case 'validateSongChords': return 'Validare acorduri';
      case 'validateSongText': return 'Validare text';
      case 'getCapoSuggestions': return 'Sugestii capo';
      case 'setTranspose': return `Transpunere la ${args.key || '...'}`;
      case 'setCapo': return `Capo: poziția ${args.position ?? '...'}`;
      case 'setFontSize': return `Zoom text: ${args.size || '...'}%`;
      default: return `Acțiune: ${toolName}`;
    }
  },
  chatEndpoint: (contextId) => `/songs/${contextId}/ai-chat/view/chat`,
  historyEndpoint: (contextId) => `/songs/${contextId}/ai-chat/view/history`,
  saveEndpoint: (contextId) => `/songs/${contextId}/ai-chat/view/save`,
  clearEndpoint: (contextId) => `/songs/${contextId}/ai-chat/view/history`,
});
