import { Response } from 'express';
import { type UIMessage } from 'ai';
import { AuthenticatedRequest } from '../types';
import { SongRepository } from '../repositories/SongRepository';
import { AIChatService } from '../services/AIChatService';
import { createSongReadTools, createSongEditTools, createSongListingTools, createSongViewClientTools } from '../utils/songAITools';
import { Logger } from '../utils/logger';

const logger = new Logger('SongAIChatController');

const SYSTEM_PROMPT_LISTING = `Ești un asistent AI expert în muzică pentru o aplicație de gestionare a cântărilor unei biserici.
Răspunzi DOAR în limba română.

Ai acces la catalogul de cântări. Poți căuta cântări, afișa detalii și statistici.
Nu poți modifica cântări — doar căutare și informare.

Când utilizatorul întreabă despre cântări, folosește tool-urile disponibile pentru a căuta și a răspunde precis.
Dacă nu găsești ce caută, spune-i și sugerează alternative.`;

const SYSTEM_PROMPT_VIEW = `Ești un asistent AI muzician expert pentru o aplicație de gestionare a cântărilor unei biserici.
Răspunzi DOAR în limba română.

Ești în modul VIZUALIZARE — poți analiza cantarea dar NU o poți modifica permanent.

Capabilități de analiză:
- Validare acorduri: verifici sintaxa, compatibilitatea cu tonalitatea, progresiile armonice
- Validare text: greșeli de scriere, diacritice, structura secțiunilor
- Analiză armonică: poți identifica gradul fiecărui acord (I, IV, V, vi etc.), cadențe, modulări
- Sugestii capo: poziții de capo pentru acorduri deschise mai ușoare

Capabilități de afișare (acțiuni pe ecranul utilizatorului, fără salvare în baza de date):
- setTranspose(key) — transpune acordurile afișate la altă tonalitate
- setCapo(position) — setează capo (0-7), acordurile se ajustează automat
- setFontSize(size) — schimbă mărimea textului (50-200%)

Când utilizatorul cere transpunere, capo sau zoom, folosește tool-urile corespunzătoare.
Când analizezi armonia, explică pe înțelesul unui muzician de biserică — nu folosi jargon academic excesiv.`;

const SYSTEM_PROMPT_EDIT = `Ești un asistent AI muzician expert pentru o aplicație de gestionare a cântărilor unei biserici.
Răspunzi DOAR în limba română.

Ești în modul EDITARE — poți atât analiza cât și modifica cantarea.

Capabilități de analiză (la fel ca modul vizualizare):
- Validare acorduri și text
- Analiză armonică (gradul acordurilor, cadențe, modulări)
- Sugestii capo

Capabilități de editare:
- Salvare ChordPro modificat (updateChordPro) — trimite ÎNTREAGA sursă, nu doar diferențele
- Corectare text (correctLyrics) — repară diacritice și greșeli de scriere
- Actualizare metadate (updateMetadata) — titlu, artist, tonalitate, tempo etc.

IMPORTANT pentru editarea ChordPro:
- Când modifici acorduri sau text, citește mai întâi cantarea cu getSongContent
- Apoi trimite sursa ChordPro COMPLETĂ modificată prin updateChordPro
- Formatul ChordPro: acordurile sunt în paranteze pătrate inline cu textul, ex: [G]Text [Am]aici
- Secțiuni: {start_of_verse: Strofa 1}, {end_of_verse}, {start_of_chorus}, etc.

REGULĂ ABSOLUTĂ: Când adaugi sau copiezi acorduri, NU modifica textul/versurile în niciun fel. Textul trebuie să rămână IDENTIC — doar inserezi tag-uri [Acord] în text, fără să schimbi, ștergi sau reformulezi niciun cuvânt.

REGULI PENTRU COPIEREA ACORDURILOR LA ALTE SECȚIUNI:
- Dacă utilizatorul nu specifică secțiunea de referință, detectează automat:
  - Pentru strofe fără acorduri: ia prima strofă care are acorduri ca referință
  - Pentru refrene fără acorduri: ia primul refren care are acorduri ca referință
  - Secțiuni de tip diferit NU se copiază între ele (strofa nu e referință pentru refren și invers)

ALGORITM PAS CU PAS (obligatoriu):
1. Ia versul N din secțiunea de referință și versul N din secțiunea țintă
2. Din versul referință, extrage TOATE acordurile: numele și poziția lor ca procent (caracter / lungime text fără tag-uri)
3. FIECARE acord trebuie transferat — nu pierde niciun acord!
4. Pentru fiecare acord, calculează poziția echivalentă în versul țintă și plasează-l pe cel mai apropiat ÎNCEPUT de cuvânt
5. Repetă pentru fiecare vers din secțiune

EXEMPLU COMPLET:
Versul referință: "Şi să f[B]iu mereu păzi[F#m]t de mâna T[B]a" (32 car fără tag-uri)
→ B la car 7 = 22%, F#m la car 18 = 56%, B la car 28 = 88%

Versul țintă: "Zi de zi mă oglindesc în ochii Tăi" (35 car)
→ B la 22% = car 8 → cel mai apropiat cuvânt: "mă" (car 10) → "Zi de zi [B]mă..."
→ F#m la 56% = car 20 → cel mai apropiat cuvânt: "în" (car 20) → "..oglindesc [F#m]în..."
→ B la 88% = car 31 → cel mai apropiat cuvânt: "Tăi" (car 32) → "...ochii [B]Tăi"

Rezultat: "Zi de zi [B]mă oglindesc [F#m]în ochii [B]Tăi"

GREȘELI FRECVENTE DE EVITAT:
- NU pierde acorduri! Dacă referința are 3 acorduri pe vers, ținta TREBUIE să aibă tot 3
- NU pune acorduri doar la început și la final — respectă distribuția din referință
- NU modifica textul — doar inserezi [Tag]-uri`;

export class SongAIChatController {
  private songRepository: SongRepository;
  private aiChatService: AIChatService;

  constructor() {
    this.songRepository = new SongRepository();
    this.aiChatService = new AIChatService();
  }

  // ─── Songs Listing Chat ─────────────────────────────────────────────────

  chatListing = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const { messages } = req.body;
      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({ success: false, message: 'Câmpul "messages" este obligatoriu.' });
        return;
      }

      const stats = await this.songRepository.getStats();
      const categories = await this.songRepository.getAllCategories();
      const keys = await this.songRepository.getUniqueKeys();

      const contextSummary = `
CONTEXT CATALOG cântări:
- Total cântări: ${stats.total}
- Categorii: ${categories.map(c => `${c.name} (${c.id})`).join(', ')}
- Tonalități disponibile: ${keys.join(', ') || '(niciuna)'}
- Per categorie: ${JSON.stringify(stats.by_category)}
- Per tonalitate: ${JSON.stringify(stats.by_key)}`;

      const tools = createSongListingTools(this.songRepository);
      const systemPrompt = SYSTEM_PROMPT_LISTING + '\n' + contextSummary;

      await this.aiChatService.streamChat(res, { systemPrompt, messages: messages as UIMessage[], tools });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Eroare la procesarea cererii AI.';
      logger.error('Error in song listing chat', error instanceof Error ? error : new Error(message));
      if (!res.headersSent) res.status(500).json({ success: false, message });
    }
  };

  // ─── Song View Chat ─────────────────────────────────────────────────────

  chatView = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const songId = parseInt(req.params.id);
      const { messages, clientState } = req.body;
      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({ success: false, message: 'Câmpul "messages" este obligatoriu.' });
        return;
      }

      const song = await this.songRepository.getById(songId);
      if (!song) {
        res.status(404).json({ success: false, message: 'Cantarea nu a fost găsită.' });
        return;
      }

      // Build client state context if provided
      let clientStateContext = '';
      if (clientState) {
        const parts: string[] = [];
        if (clientState.transposeKey) parts.push(`Tonalitate afișată: ${clientState.transposeKey}`);
        if (clientState.capoPosition !== undefined) parts.push(`Capo: ${clientState.capoPosition === 0 ? 'fără' : `poziția ${clientState.capoPosition}`}`);
        if (clientState.fontSize) parts.push(`Zoom text: ${clientState.fontSize}%`);
        if (clientState.showChords !== undefined) parts.push(`Acorduri: ${clientState.showChords ? 'vizibile' : 'ascunse'}`);
        if (parts.length > 0) {
          clientStateContext = `\nSTAREA ECRANULUI UTILIZATORULUI:\n${parts.join('\n')}`;
        }
      }

      const songContext = `
CANTAREA CURENTĂ:
Titlu: ${song.title}
Număr: ${song.number || '—'}
Artist: ${song.author || '—'}
Tonalitate originală: ${song.original_key || '—'}
Tempo: ${song.tempo || '—'}
Măsura: ${song.time_signature || '—'}
Categorie: ${song.category_name || '—'}
${clientStateContext}
SURSA CHORDPRO:
${song.chordpro_source || '(goală)'}`;

      const readTools = createSongReadTools(songId, this.songRepository);
      const clientTools = createSongViewClientTools();
      const tools = { ...readTools, ...clientTools };
      const systemPrompt = SYSTEM_PROMPT_VIEW + '\n' + songContext;

      await this.aiChatService.streamChat(res, { systemPrompt, messages: messages as UIMessage[], tools });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Eroare la procesarea cererii AI.';
      logger.error('Error in song view chat', error instanceof Error ? error : new Error(message));
      if (!res.headersSent) res.status(500).json({ success: false, message });
    }
  };

  // ─── Song Edit Chat ─────────────────────────────────────────────────────

  chatEdit = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const songId = parseInt(req.params.id);
      const { messages } = req.body;
      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({ success: false, message: 'Câmpul "messages" este obligatoriu.' });
        return;
      }

      const song = await this.songRepository.getById(songId);
      if (!song) {
        res.status(404).json({ success: false, message: 'Cantarea nu a fost găsită.' });
        return;
      }

      const songContext = `
CANTAREA CURENTĂ:
Titlu: ${song.title}
Număr: ${song.number || '—'}
Artist: ${song.author || '—'}
Tonalitate: ${song.original_key || '—'}
Tempo: ${song.tempo || '—'}
Măsura: ${song.time_signature || '—'}
Categorie: ${song.category_name || '—'}

SURSA CHORDPRO:
${song.chordpro_source || '(goală)'}`;

      const readTools = createSongReadTools(songId, this.songRepository);
      const editTools = createSongEditTools(songId, this.songRepository, req.user!.id);
      const tools = { ...readTools, ...editTools };
      const systemPrompt = SYSTEM_PROMPT_EDIT + '\n' + songContext;

      await this.aiChatService.streamChat(res, { systemPrompt, messages: messages as UIMessage[], tools });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Eroare la procesarea cererii AI.';
      logger.error('Error in song edit chat', error instanceof Error ? error : new Error(message));
      if (!res.headersSent) res.status(500).json({ success: false, message });
    }
  };

  // ─── Shared persistence endpoints ──────────────────────────────────────

  getHistory = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const module = req.params.module; // 'listing', 'view', 'edit'
      const songId = req.params.id;
      const fullModule = `songs-${module}`;
      const contextId = songId || null;
      const messages = await this.aiChatService.getHistory(fullModule, contextId);
      res.json({ success: true, data: messages });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Eroare la încărcarea istoricului.';
      logger.error('Error loading chat history', error instanceof Error ? error : new Error(message));
      res.status(500).json({ success: false, message });
    }
  };

  saveMessage = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const module = req.params.module;
      const songId = req.params.id;
      const { role, content } = req.body;
      if (!role || !content) {
        res.status(400).json({ success: false, message: 'Câmpurile "role" și "content" sunt obligatorii.' });
        return;
      }
      const fullModule = `songs-${module}`;
      const contextId = songId || null;
      await this.aiChatService.saveMessage(fullModule, contextId, role, content);
      res.json({ success: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Eroare la salvarea mesajului.';
      logger.error('Error saving chat message', error instanceof Error ? error : new Error(message));
      res.status(500).json({ success: false, message });
    }
  };

  clearHistory = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const module = req.params.module;
      const songId = req.params.id;
      const fullModule = `songs-${module}`;
      const contextId = songId || null;
      await this.aiChatService.clearHistory(fullModule, contextId);
      res.json({ success: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Eroare la ștergerea istoricului.';
      logger.error('Error clearing chat history', error instanceof Error ? error : new Error(message));
      res.status(500).json({ success: false, message });
    }
  };
}
