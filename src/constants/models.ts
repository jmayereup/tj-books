import { SUPPORTED_LANGUAGES } from '../types';

/**
 * AI model definitions shared across StoryConfigForm (UI) and App.tsx (display logic).
 * Moving these here prevents two sources of truth for model IDs and pricing.
 */

export interface AIModelOption {
  id: string;
  name: string;
  inputCost1M: number;
  outputCost1M: number;
  category: 'pro' | 'flash' | 'thinking';
  supportsThinkingLevel: boolean;
  supportsThinkingBudget: boolean;
  supportsTemperature: boolean;
  maxOutputTokens?: number;
  requiresAgeVerification?: boolean;
  bestFor?: string;
}

/** Legacy alias */
export type GeminiModelOption = AIModelOption;

/** Check if a model is a Meta Muse model that requires basic age verification */
export function isMuseModel(modelId?: string | null): boolean {
  if (!modelId) return false;
  return modelId.toLowerCase().includes('muse');
}

export const AI_MODELS: AIModelOption[] = [
  {
    id: '~deepseek/deepseek-flash-latest',
    name: 'DeepSeek Flash Latest',
    inputCost1M: 0.036,
    outputCost1M: 0.5,
    category: 'flash',
    supportsThinkingLevel: true,
    supportsThinkingBudget: false,
    supportsTemperature: true,
    maxOutputTokens: 16384,
  },
  {
    id: '~deepseek/deepseek-pro-latest',
    name: 'DeepSeek Pro Latest',
    inputCost1M: 0.0999,
    outputCost1M: 8.0,
    category: 'pro',
    supportsThinkingLevel: true,
    supportsThinkingBudget: false,
    supportsTemperature: true,
    maxOutputTokens: 16384,
  },
  {
    id: '~z-ai/glm-flash-latest',
    name: 'GLM Flash Latest',
    inputCost1M: 0.047,
    outputCost1M: 0.0729,
    category: 'flash',
    supportsThinkingLevel: true,
    supportsThinkingBudget: false,
    supportsTemperature: true,
    maxOutputTokens: 16384,
    bestFor: 'Best for Non-Fiction',
  },
  {
    id: 'nousresearch/hermes-3-llama-3.1-405b',
    name: 'Hermes 3 405B',
    inputCost1M: 1.0,
    outputCost1M: 1.0,
    category: 'pro',
    supportsThinkingLevel: false,
    supportsThinkingBudget: false,
    supportsTemperature: true,
    maxOutputTokens: 16384,
  },
  {
    id: 'meta/muse-spark-1.3',
    name: 'Muse Spark 1.3',
    inputCost1M: 1.25,
    outputCost1M: 4.25,
    category: 'pro',
    supportsThinkingLevel: true,
    supportsThinkingBudget: false,
    supportsTemperature: true,
    maxOutputTokens: 16384,
    requiresAgeVerification: true,
  },
  {
    id: 'xiaomi/mimo-v2.6-pro',
    name: 'Xiaomi: MiMo-V2.6-Pro',
    inputCost1M: 0.435,
    outputCost1M: 0.87,
    category: 'pro',
    supportsThinkingLevel: true,
    supportsThinkingBudget: false,
    supportsTemperature: true,
    maxOutputTokens: 16384,
  },
];

/** IDs of models that are always free to use (no contributor approval needed). */
export const FREE_MODEL_IDS = new Set<string>([
  '~z-ai/glm-flash-latest',
  'z-ai/glm-5.3-flash',
]);

/** Default model used for converting common-language books. */
export const DEFAULT_CONVERSION_MODEL_COMMON = '~openai/gpt-luna-latest';

/** Default model used for converting less-common-language books. */
export const DEFAULT_CONVERSION_MODEL_LESS_COMMON =
  '~google/gemini-flash-latest';

/** Default thinking level for common-language conversions (chapters). */
export const DEFAULT_CONVERSION_THINKING_COMMON = 'medium';

/** Default thinking level for less-common-language conversions (chapters). */
export const DEFAULT_CONVERSION_THINKING_LESS_COMMON = 'low';

/** Safe fallback default model used for converting existing library books. */
export const DEFAULT_CONVERSION_MODEL = DEFAULT_CONVERSION_MODEL_LESS_COMMON;

/** ISO codes of common high-resource languages routed to GPT Luna Latest. */
export const COMMON_CONVERSION_LANGUAGE_CODES = new Set<string>([
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'ja',
  'zh',
  'ko',
  'ru',
]);

export interface DefaultConversionConfig {
  model: string;
  thinkingLevel: 'low' | 'medium';
  tier: 'common' | 'less_common';
}

function resolveStrictLanguageCode(lang?: string | null): string | null {
  if (!lang) return null;
  const normalized = lang.trim().toLowerCase();
  if (!normalized) return null;
  const match = SUPPORTED_LANGUAGES.find(
    (l) =>
      l.code.toLowerCase() === normalized ||
      l.name.toLowerCase() === normalized ||
      l.nativeName.toLowerCase() === normalized,
  );
  return match ? match.code.toLowerCase() : null;
}

/**
 * Resolves the default conversion model and thinking level for a language pair.
 * Uses the common tier ONLY when every non-empty involved language strictly
 * matches a code in COMMON_CONVERSION_LANGUAGE_CODES.
 */
export function getDefaultConversionConfig(params?: {
  targetLanguage?: string | null;
  sourceLanguage?: string | null;
  translationLanguage?: string | null;
  isBilingual?: boolean;
}): DefaultConversionConfig {
  const candidates: string[] = [];
  if (params?.targetLanguage?.trim()) {
    candidates.push(params.targetLanguage.trim());
  }
  if (params?.sourceLanguage?.trim()) {
    candidates.push(params.sourceLanguage.trim());
  }
  if (params?.isBilingual !== false && params?.translationLanguage?.trim()) {
    candidates.push(params.translationLanguage.trim());
  }

  if (candidates.length === 0) {
    return {
      model: DEFAULT_CONVERSION_MODEL_LESS_COMMON,
      thinkingLevel: DEFAULT_CONVERSION_THINKING_LESS_COMMON,
      tier: 'less_common',
    };
  }

  const allCommon = candidates.every((lang) => {
    const code = resolveStrictLanguageCode(lang);
    return code !== null && COMMON_CONVERSION_LANGUAGE_CODES.has(code);
  });

  if (allCommon) {
    return {
      model: DEFAULT_CONVERSION_MODEL_COMMON,
      thinkingLevel: DEFAULT_CONVERSION_THINKING_COMMON,
      tier: 'common',
    };
  }

  return {
    model: DEFAULT_CONVERSION_MODEL_LESS_COMMON,
    thinkingLevel: DEFAULT_CONVERSION_THINKING_LESS_COMMON,
    tier: 'less_common',
  };
}

export function getDefaultConversionModel(params?: {
  targetLanguage?: string | null;
  sourceLanguage?: string | null;
  translationLanguage?: string | null;
  isBilingual?: boolean;
}): string {
  return getDefaultConversionConfig(params).model;
}

/** Default cover image model used for converted library books unless overridden by Admin/BYOK. */
export const DEFAULT_CONVERSION_COVER_MODEL = 'meta/muse-image-2';

/** Default glossary model used for converted library books unless overridden by Admin/BYOK. */
export const DEFAULT_CONVERSION_GLOSSARY_MODEL = '~z-ai/glm-flash-latest';

/** Maximum number of chapters a free-tier user can convert per UTC day. */
export const FREE_DAILY_CONVERSION_CHAPTER_LIMIT = 10;

/** Date when OpenRouter token rates were last verified/updated */
export const MODEL_PRICES_LAST_UPDATED = 'November 22, 2026';

export interface FrontierModelOption {
  id: string;
  name: string;
  category: 'pro' | 'flash';
  inputCost1M: number;
  outputCost1M: number;
  requiresAgeVerification?: boolean;
}

/** Formats a concise input/output rate indicator per 1M tokens based on OpenRouter rates */
export const formatModelPriceIndicator = (
  inputCost1M?: number,
  outputCost1M?: number,
): string => {
  if (inputCost1M === undefined || outputCost1M === undefined) return '';
  const fmt = (val: number) => {
    if (val < 0.01) return `$${val.toFixed(3)}`;
    if (val < 0.1) return `$${val.toFixed(3).replace(/0$/, '')}`;
    return `$${val.toFixed(2)}`;
  };
  return `(${fmt(inputCost1M)} / ${fmt(outputCost1M)} / 1M)`;
};

/** Curated frontier & latest models for BYOK story generation selection with OpenRouter rates */
export const FRONTIER_LATEST_MODELS: FrontierModelOption[] = [
  {
    id: '~anthropic/claude-opus-latest',
    name: 'Anthropic: Claude Opus Latest',
    category: 'pro',
    inputCost1M: 4.0,
    outputCost1M: 20.0,
  },
  {
    id: '~anthropic/claude-sonnet-latest',
    name: 'Anthropic: Claude Sonnet Latest',
    category: 'pro',
    inputCost1M: 2.0,
    outputCost1M: 10.0,
  },
  {
    id: '~deepseek/deepseek-flash-latest',
    name: 'DeepSeek: DeepSeek Flash Latest',
    category: 'flash',
    inputCost1M: 0.036,
    outputCost1M: 0.5,
  },
  {
    id: '~deepseek/deepseek-pro-latest',
    name: 'DeepSeek: DeepSeek Pro Latest',
    category: 'pro',
    inputCost1M: 0.0999,
    outputCost1M: 8.0,
  },
  {
    id: '~google/gemini-flash-latest',
    name: 'Google: Gemini Flash Latest',
    category: 'flash',
    inputCost1M: 1.5,
    outputCost1M: 7.5,
  },
  {
    id: '~google/gemini-neon-latest',
    name: 'Google: Gemini Neon Latest',
    category: 'pro',
    inputCost1M: 3.0,
    outputCost1M: 15.0,
  },
  {
    id: '~google/gemini-pro-latest',
    name: 'Google: Gemini Pro Latest',
    category: 'pro',
    inputCost1M: 4.0,
    outputCost1M: 20.0,
  },
  {
    id: 'meta/muse-spark-1.3',
    name: 'Meta: Muse Spark 1.3',
    category: 'pro',
    inputCost1M: 1.25,
    outputCost1M: 4.25,
    requiresAgeVerification: true,
  },
  {
    id: 'moonshotai/kimi-k2.5',
    name: 'MoonshotAI: Kimi K2.5',
    category: 'pro',
    inputCost1M: 0.5,
    outputCost1M: 2.5,
  },
  {
    id: '~moonshotai/kimi-latest',
    name: 'MoonshotAI: Kimi Latest',
    category: 'pro',
    inputCost1M: 0.1824,
    outputCost1M: 11.0055,
  },
  {
    id: 'nousresearch/hermes-3-llama-3.1-405b',
    name: 'Nous: Hermes 3 405B',
    category: 'pro',
    inputCost1M: 1.0,
    outputCost1M: 1.0,
  },
  {
    id: '~openai/gpt-luna-latest',
    name: 'OpenAI: GPT Luna Latest',
    category: 'flash',
    inputCost1M: 0.1,
    outputCost1M: 0.5,
  },
  {
    id: '~openai/gpt-sol-latest',
    name: 'OpenAI: GPT Sol Latest',
    category: 'pro',
    inputCost1M: 2.0,
    outputCost1M: 10.0,
  },
  {
    id: '~openai/gpt-terra-latest',
    name: 'OpenAI: GPT Terra Latest',
    category: 'pro',
    inputCost1M: 1.0,
    outputCost1M: 5.0,
  },
  {
    id: '~x-ai/grok-latest',
    name: 'xAI: Grok Latest',
    category: 'pro',
    inputCost1M: 2.0,
    outputCost1M: 6.0,
  },
  {
    id: 'xiaomi/mimo-v2.6-pro',
    name: 'Xiaomi: MiMo-V2.6-Pro',
    category: 'pro',
    inputCost1M: 0.435,
    outputCost1M: 0.87,
  },
  {
    id: '~z-ai/glm-flash-latest',
    name: 'Z-AI: GLM Flash Latest',
    category: 'flash',
    inputCost1M: 0.047,
    outputCost1M: 0.0729,
  },
  {
    id: '~z-ai/glm-latest',
    name: 'Z-AI: GLM Latest',
    category: 'pro',
    inputCost1M: 0.0699,
    outputCost1M: 1.4,
  },
];

/** Legacy alias for backward compatibility */
export const GEMINI_MODELS = AI_MODELS;

export interface CoverModelOption {
  id: string;
  name: string;
  costPerImage?: number;
  inputCost1M?: number;
  outputCost1M?: number;
  requiresAgeVerification?: boolean;
}

export const COVER_IMAGE_MODELS: CoverModelOption[] = [
  {
    id: 'meta/muse-image-2',
    name: 'Meta: Muse Image 2',
    costPerImage: 0.01,
    requiresAgeVerification: true,
  },
  {
    id: 'google/gemini-3.1-flash-lite-image',
    name: 'Gemini 3.1 Flash Lite Image',
    inputCost1M: 0.25,
    outputCost1M: 1.5,
  },
];

export const DEFAULT_COVER_IMAGE_MODEL = 'meta/muse-image-2';

export const formatCoverModelPriceIndicator = (
  model: CoverModelOption,
): string => {
  if (model.costPerImage !== undefined) {
    return `($${model.costPerImage.toFixed(2)} / img)`;
  }
  return formatModelPriceIndicator(model.inputCost1M, model.outputCost1M);
};
