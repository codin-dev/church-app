import { registerModule } from '@/components/ai-chat/registry';

registerModule('songs-edit', {
  modifyingTools: ['updateChordPro', 'correctLyrics', 'updateMetadata'],
  suggestions: ['Validează cantarea', 'Corectează textul', 'Pune acorduri la toate strofele'],
  toolLabelFn: (toolName: string) => {
    switch (toolName) {
      case 'getSongContent': return 'Citire cantare';
      case 'validateSongChords': return 'Validare acorduri';
      case 'validateSongText': return 'Validare text';
      case 'getCapoSuggestions': return 'Sugestii capo';
      case 'updateChordPro': return 'Salvare ChordPro';
      case 'correctLyrics': return 'Corectare text';
      case 'updateMetadata': return 'Actualizare metadate';
      default: return `Acțiune: ${toolName}`;
    }
  },
  chatEndpoint: (contextId) => `/songs/${contextId}/ai-chat/edit/chat`,
  historyEndpoint: (contextId) => `/songs/${contextId}/ai-chat/edit/history`,
  saveEndpoint: (contextId) => `/songs/${contextId}/ai-chat/edit/save`,
  clearEndpoint: (contextId) => `/songs/${contextId}/ai-chat/edit/history`,
});
