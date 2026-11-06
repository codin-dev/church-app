import { registerModule } from '@/components/ai-chat/registry';

registerModule('songs-listing', {
  modifyingTools: [],
  suggestions: ['Câte cântări avem?', 'Cântări de închinare în G', 'Cântări fără acorduri'],
  toolLabelFn: (toolName: string, args: Record<string, unknown>) => {
    switch (toolName) {
      case 'searchSongs': return `Căutare cântări: ${args.query || '...'}`;
      case 'getSongDetails': return `Detalii cantare #${args.songId}`;
      case 'getSongStats': return 'Statistici cântări';
      case 'findSimilarSongs': return 'Căutare cântări similare';
      default: return `Acțiune: ${toolName}`;
    }
  },
  chatEndpoint: () => `/songs/ai-chat/listing/chat`,
  historyEndpoint: () => `/songs/ai-chat/listing/history`,
  saveEndpoint: () => `/songs/ai-chat/listing/save`,
  clearEndpoint: () => `/songs/ai-chat/listing/history`,
});
