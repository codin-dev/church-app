import { Response } from 'express';
import { streamText, stepCountIs, type UIMessage, convertToModelMessages, type ToolSet } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { pool } from '../config/database';
import { openSecret } from '../utils/secretBox';

/**
 * Creates a custom fetch that replaces x-api-key with Bearer auth
 * for Claude OAuth tokens (from `claude setup-token`).
 */
function createOAuthFetch(oauthToken: string): typeof globalThis.fetch {
  return async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
    const headers = new Headers(init?.headers || {});
    headers.set('authorization', `Bearer ${oauthToken}`);
    headers.delete('x-api-key');
    // Merge oauth beta flag into existing anthropic-beta header
    const existingBeta = headers.get('anthropic-beta') || '';
    const betaFlags = existingBeta ? existingBeta.split(',').map((s) => s.trim()) : [];
    if (!betaFlags.includes('oauth-2025-04-20')) {
      betaFlags.push('oauth-2025-04-20');
    }
    headers.set('anthropic-beta', betaFlags.join(','));
    return globalThis.fetch(input, { ...init, headers });
  };
}

function isOAuthToken(apiKey: string): boolean {
  return apiKey.startsWith('sk-ant-oat');
}

function getModel(provider: string, model: string, apiKey: string) {
  switch (provider) {
    case 'anthropic': {
      const opts: Record<string, unknown> = isOAuthToken(apiKey)
        ? { apiKey: 'oauth', fetch: createOAuthFetch(apiKey) }
        : { apiKey };
      return createAnthropic(opts as Parameters<typeof createAnthropic>[0])(model);
    }
    case 'openai':
      return createOpenAI({ apiKey })(model);
    case 'google':
      return createGoogleGenerativeAI({ apiKey })(model);
    default: {
      const defaultOpts: Record<string, unknown> = isOAuthToken(apiKey)
        ? { apiKey: 'oauth', fetch: createOAuthFetch(apiKey) }
        : { apiKey };
      return createAnthropic(defaultOpts as Parameters<typeof createAnthropic>[0])(model);
    }
  }
}

/** The assistant's provider, model and key in clear, as saved in Settings (empty key if none) */
export async function readAISettings(): Promise<{
  provider: string;
  model: string;
  apiKey: string;
}> {
  const result = await pool.query(
    "SELECT setting_key, setting_value FROM church_settings WHERE setting_key IN ('ai_provider', 'ai_model', 'ai_api_key')"
  );

  const settings: Record<string, string> = {};
  for (const row of result.rows) {
    settings[row.setting_key] = row.setting_value;
  }

  const provider = settings['ai_provider'] || 'anthropic';
  const model = settings['ai_model'] || 'claude-sonnet-4-5-20250514';
  let apiKey = '';
  try {
    apiKey = openSecret(settings['ai_api_key'] || '');
  } catch {
    // The encryption key changed since the AI key was saved: treat it as not set
  }

  return { provider, model, apiKey };
}

async function getAISettings(): Promise<{
  provider: string;
  model: string;
  apiKey: string;
}> {
  const { provider, model, apiKey } = await readAISettings();

  if (!apiKey) {
    throw new Error(
      'Cheia API pentru AI nu este configurată. Accesați Setări > AI pentru a o configura.'
    );
  }

  return { provider, model, apiKey };
}

export interface StreamChatOptions {
  systemPrompt: string;
  messages: UIMessage[];
  tools?: ToolSet;
  maxSteps?: number;
  maxHistoryMessages?: number;
}

export class AIChatService {
  async streamChat(res: Response, options: StreamChatOptions): Promise<void> {
    const { systemPrompt, messages, tools, maxSteps = 10, maxHistoryMessages = 10 } = options;

    const aiSettings = await getAISettings();
    const model = getModel(aiSettings.provider, aiSettings.model, aiSettings.apiKey);

    const trimmedMessages = messages.slice(-maxHistoryMessages);
    const modelMessages = await convertToModelMessages(trimmedMessages);

    const result = streamText({
      model,
      system: systemPrompt,
      messages: modelMessages,
      ...(tools ? { tools, stopWhen: stepCountIs(maxSteps) } : {}),
    });

    result.pipeUIMessageStreamToResponse(res);
  }

  async getHistory(module: string, contextId: string | null): Promise<Array<{ id: number; role: string; content: string; created_at: Date }>> {
    const query = contextId
      ? 'SELECT id, role, content, created_at FROM ai_chat_messages WHERE module = $1 AND context_id = $2 ORDER BY created_at ASC'
      : 'SELECT id, role, content, created_at FROM ai_chat_messages WHERE module = $1 AND context_id IS NULL ORDER BY created_at ASC';
    const params = contextId ? [module, contextId] : [module];
    const result = await pool.query(query, params);
    return result.rows;
  }

  async saveMessage(module: string, contextId: string | null, role: string, content: string): Promise<void> {
    await pool.query(
      'INSERT INTO ai_chat_messages (module, context_id, role, content) VALUES ($1, $2, $3, $4)',
      [module, contextId, role, content]
    );
  }

  async clearHistory(module: string, contextId: string | null): Promise<void> {
    const query = contextId
      ? 'DELETE FROM ai_chat_messages WHERE module = $1 AND context_id = $2'
      : 'DELETE FROM ai_chat_messages WHERE module = $1 AND context_id IS NULL';
    const params = contextId ? [module, contextId] : [module];
    await pool.query(query, params);
  }
}
