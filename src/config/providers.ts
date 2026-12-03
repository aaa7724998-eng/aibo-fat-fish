import type { AppSettings, ProviderId, ProviderMeta } from '../types/fish'

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini（免費額度優先）',
    shortName: 'Gemini',
    tier: 'primary',
    description: '支援多模態看圖、原生工具呼叫與免費額度，最適合手機高頻養魚聊天',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    keyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
    models: [
      {
        id: 'gemini-2.5-flash-lite',
        label: 'Gemini 2.5 Flash-Lite',
        tagline: '最輕快省額度 · 高 RPD 日常聊天首選',
        freeRpd: 500,
        freeRpm: 15,
      },
      {
        id: 'gemini-2.5-flash',
        label: 'Gemini 2.5 Flash',
        tagline: '均衡主力 · 人設語感與多模態看圖表現佳',
        freeRpd: 250,
        freeRpm: 10,
      },
      {
        id: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash-Lite',
        tagline: '次世代輕量模型 · 長對話流暢自然',
        freeRpd: 500,
        freeRpm: 15,
      },
      {
        id: 'gemma-4-26b-a4b-it',
        label: 'Gemma 4 26B (MoE)',
        tagline: '超高免費配額 · 適合大量實驗個性參數',
        freeRpd: 14400,
        freeRpm: 30,
      },
    ],
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek 官方 API',
    shortName: 'DeepSeek',
    tier: 'advanced',
    description: '正宗藍色大肥魚大腦，R1 / Reasoner 支援原生 reasoning_content 內心戲',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    models: [
      {
        id: 'deepseek-chat',
        label: 'DeepSeek-V3 (deepseek-chat)',
        tagline: '靈活幽默 · 中文吐槽與玩梗感極強',
      },
      {
        id: 'deepseek-reasoner',
        label: 'DeepSeek-R1 (deepseek-reasoner)',
        tagline: '原生思考鏈內心戲 · 偷看大肥魚真實在想啥',
      },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI / 相容端點',
    shortName: 'OpenAI',
    tier: 'advanced',
    description: '支援 GPT 系列，也可改 Base URL 串 OpenRouter、Groq、Ollama 或自架代理',
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    models: [
      {
        id: 'gpt-4o-mini',
        label: 'GPT-4o mini',
        tagline: '快速穩定 · 支援看圖與記憶工具呼叫',
      },
      {
        id: 'gpt-4o',
        label: 'GPT-4o',
        tagline: '多模態主力 · 細膩語氣與長文本',
      },
    ],
  },
  claude: {
    id: 'claude',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    tier: 'advanced',
    description: '文筆細膩、角色扮演自然不油膩（瀏覽器直連需開啟對應 CORS 代理或端點）',
    defaultBaseUrl: 'https://api.anthropic.com',
    keyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    models: [
      {
        id: 'claude-3-5-haiku-latest',
        label: 'Claude 3.5 Haiku',
        tagline: '回應快 · 日常吐槽與朋友圈動態好用',
      },
      {
        id: 'claude-sonnet-4-20250514',
        label: 'Claude Sonnet 4',
        tagline: '高度擬真角色語感與深度交流',
      },
    ],
  },
}

export const PRIMARY_PROVIDERS: ProviderMeta[] = [PROVIDERS.gemini]
export const ADVANCED_PROVIDERS: ProviderMeta[] = [
  PROVIDERS.deepseek,
  PROVIDERS.openai,
  PROVIDERS.claude,
]
export const ALL_PROVIDERS: ProviderMeta[] = [...PRIMARY_PROVIDERS, ...ADVANCED_PROVIDERS]

export const DEFAULT_SETTINGS: AppSettings = {
  activeProvider: 'gemini',
  providers: {
    gemini: {
      apiKey: '',
      baseUrl: PROVIDERS.gemini.defaultBaseUrl,
      selectedModel: 'gemini-2.5-flash-lite',
      customModel: '',
    },
    deepseek: {
      apiKey: '',
      baseUrl: PROVIDERS.deepseek.defaultBaseUrl,
      selectedModel: 'deepseek-chat',
      customModel: '',
    },
    openai: {
      apiKey: '',
      baseUrl: PROVIDERS.openai.defaultBaseUrl,
      selectedModel: 'gpt-4o-mini',
      customModel: '',
    },
    claude: {
      apiKey: '',
      baseUrl: PROVIDERS.claude.defaultBaseUrl,
      selectedModel: 'claude-3-5-haiku-latest',
      customModel: '',
    },
  },
  temperature: 0.82,
  theme: 'system',
  live2dEnabled: true,
  showInnerOsByDefault: false,
  notificationsEnabled: true,
  backgroundMemoryExtraction: true,
  ttsEnabled: true,
  ttsAutoSpeak: false,
  ttsRate: 1.06,
  ttsPitch: 1.12,
}

export function getActiveModelId(settings: AppSettings, providerId = settings.activeProvider): string {
  const cfg = settings.providers[providerId]
  return cfg.customModel.trim() || cfg.selectedModel
}

export function hasActiveApiKey(settings: AppSettings): boolean {
  return settings.providers[settings.activeProvider].apiKey.trim().length > 0
}
