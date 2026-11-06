export interface AIChatModuleConfig {
  modifyingTools: string[];
  suggestions: string[];
  toolLabelFn: (toolName: string, args: Record<string, unknown>) => string;
  chatEndpoint: (contextId?: string | null) => string;
  historyEndpoint: (contextId?: string | null) => string;
  saveEndpoint: (contextId?: string | null) => string;
  clearEndpoint: (contextId?: string | null) => string;
}

const registry: Record<string, AIChatModuleConfig> = {};

export function registerModule(name: string, config: AIChatModuleConfig): void {
  registry[name] = config;
}

export function getModuleConfig(module: string): AIChatModuleConfig {
  return registry[module] || {
    modifyingTools: [],
    suggestions: [],
    toolLabelFn: (toolName: string) => `Actiune: ${toolName}`,
    chatEndpoint: (contextId) => `/ai-chat/${module}${contextId ? `/${contextId}` : ''}/chat`,
    historyEndpoint: (contextId) => `/ai-chat/${module}${contextId ? `/${contextId}` : ''}/history`,
    saveEndpoint: (contextId) => `/ai-chat/${module}${contextId ? `/${contextId}` : ''}/save`,
    clearEndpoint: (contextId) => `/ai-chat/${module}${contextId ? `/${contextId}` : ''}/history`,
  };
}
