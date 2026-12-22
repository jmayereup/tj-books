import { Brain, Check, Cpu, Key, Sparkles, X, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import {
  AI_MODELS,
  FREE_MODEL_IDS,
  FRONTIER_LATEST_MODELS,
  isMuseModel,
  MODEL_PRICES_LAST_UPDATED,
} from '../../constants/models';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { getModelThinkingSupport } from '../../utils/modelUtils';

interface ModelSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedModel: string;
  language: string;
}

const MODEL_DETAILS: Record<
  string,
  {
    verdict: string;
    languages: string;
  }
> = {
  '~z-ai/glm-flash-latest': {
    verdict:
      'Free high-speed multimodal reasoning model from Z.ai. Delivers efficient generation, factual clarity, structured explanations, and responsive chapter creation.',
    languages: 'Non-Fiction (all supported languages)',
  },
  'z-ai/glm-5.3-flash': {
    verdict:
      'Free high-speed multimodal reasoning model from Z.ai. Delivers efficient generation, factual clarity, structured explanations, and responsive chapter creation.',
    languages: 'Non-Fiction (all supported languages)',
  },
  'meta/muse-spark-1.3-contributor': {
    verdict:
      'Free tier high-speed multimodal reasoning model from Meta. Delivers structured long-horizon narrative tracking and creative chapter creation. (Note: Meta may retain prompts and completions on contributor endpoints to improve models).',
    languages: 'Fiction & narrative storytelling',
  },
  'meta/muse-spark-1.3': {
    verdict:
      'Meta flagship frontier reasoning model for BYOK users. Superior long-horizon coherence, complex narrative pacing, expressive character voice, and creative fiction.',
    languages: 'Fiction & complex narrative storytelling',
  },
  '~deepseek/deepseek-flash-latest': {
    verdict:
      'High-speed, cost-efficient multimodal reasoning model always redirecting to the latest DeepSeek Flash release. Superior prose, character voice, and plot consistency.',
    languages: 'All supported languages',
  },
  '~deepseek/deepseek-pro-latest': {
    verdict:
      'Flagship frontier reasoning model always redirecting to the latest DeepSeek Pro release. Exceptional depth, nuanced character voice, and complex narrative architecture.',
    languages: 'All supported languages',
  },
  'xiaomi/mimo-v2.6-pro': {
    verdict:
      'Flagship foundation model developed by Xiaomi. Highly capable reasoning, creative narrative depth, and superior character voice.',
    languages: 'All supported languages',
  },
  'nousresearch/hermes-3-llama-3.1-405b': {
    verdict:
      'Frontier 405B open-weights model fine-tuned by Nous Research. Exceptional creative writing, roleplaying, reasoning, and complex narrative capabilities.',
    languages: 'All supported languages',
  },
  '~anthropic/claude-opus-latest': {
    verdict:
      'Anthropic flagship frontier reasoning model. Unmatched nuance, literary prose quality, deep worldbuilding, and superior dialogue.',
    languages: 'All supported languages',
  },
  '~anthropic/claude-sonnet-latest': {
    verdict:
      'High-intelligence frontier reasoning model from Anthropic. Exceptional creative writing, character voice, and narrative consistency.',
    languages: 'All supported languages',
  },
  '~openai/gpt-sol-latest': {
    verdict:
      'OpenAI flagship reasoning model balancing speed and frontier intelligence. Superior long-horizon coherence and narrative depth.',
    languages: 'All supported languages',
  },
  '~openai/gpt-terra-latest': {
    verdict:
      'OpenAI frontier heavy reasoning model. Deep analytical capability, complex plot architectures, and intricate creative prose.',
    languages: 'All supported languages',
  },
  '~openai/gpt-luna-latest': {
    verdict:
      'Fast, cost-efficient multimodal reasoning model from OpenAI. Highly responsive chapter pacing and clean pedagogical explanations.',
    languages: 'All supported languages',
  },
  '~google/gemini-flash-latest': {
    verdict:
      'Fast, versatile multimodal reasoning model always redirecting to the latest Google Gemini Flash release. Great balance of speed, clarity, and narrative flow.',
    languages: 'All supported languages',
  },
  '~google/gemini-neon-latest': {
    verdict:
      'High-intelligence frontier reasoning model always redirecting to the latest Google Gemini Neon release. Rich narrative depth, strong coherence, and nuanced prose.',
    languages: 'All supported languages',
  },
  '~google/gemini-pro-latest': {
    verdict:
      'Flagship frontier reasoning model always redirecting to the latest Google Gemini Pro release. Exceptional narrative depth, complex plot coherence, and nuanced literary prose.',
    languages: 'All supported languages',
  },
};

export default function ModelSelectionModal({
  isOpen,
  onClose,
  selectedModel,
}: ModelSelectionModalProps) {
  const customOpenRouterKey = useUIStore((state) => state.customOpenRouterKey);
  const currentUser = useAuthStore((state) => state.currentUser);
  const isAdmin = currentUser?.isAdmin === true;
  const hasKey = !!customOpenRouterKey;
  const isFreeTier = !isAdmin && !hasKey;

  if (!isOpen) return null;

  const isFreeModelLocal = (id: string) =>
    FREE_MODEL_IDS.has(id) || id.endsWith(':free');

  const modelsToDisplay: Array<{
    id: string;
    name: string;
    category: 'pro' | 'flash' | 'thinking';
    inputCost1M: number;
    outputCost1M: number;
    maxOutputTokens?: number;
    requiresAgeVerification?: boolean;
    bestFor?: string;
  }> = (
    isFreeTier
      ? AI_MODELS.filter((m) => isFreeModelLocal(m.id))
      : FRONTIER_LATEST_MODELS.map((fm) => {
          const aiMatch = AI_MODELS.find((m) => m.id === fm.id);
          return aiMatch ? { ...fm, ...aiMatch } : fm;
        })
  )
    .slice()
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-2xl bg-tj-bg-card rounded-2xl border border-tj-border-main p-6 shadow-2xl relative space-y-5 overflow-hidden text-tj-text-main flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-tj-border-main pb-3 shrink-0">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-tj-primary" />
            <div>
              <h3 className="text-base font-bold text-tj-text-main font-sans">
                Model Information
              </h3>
              <p className="text-[10px] text-tj-text-muted">
                Pricing last updated: {MODEL_PRICES_LAST_UPDATED}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-tj-bg-recessed rounded-full text-tj-text-muted hover:text-tj-text-main cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Area */}
        <div className="space-y-4 text-xs font-sans text-tj-text-main overflow-y-auto pr-1 flex-1">
          <p className="leading-relaxed text-tj-text-muted">
            {!isAdmin && !hasKey
              ? 'Choose between free AI models for story generation: GLM Flash Latest (best for non-fiction) and Muse Spark 1.3 Contributor (best for fiction). To unlock all frontier models (Muse Spark 1.3, DeepSeek Flash Latest, Xiaomi MiMo-V2.6-Pro, Hermes 3, Claude, Gemini, GPT), configure your own OpenRouter API key in Settings.'
              : 'Select an AI model for story generation. Standard Flash models are cost-efficient and fast, while Pro models offer deep narrative nuances and high structural complexity.'}
          </p>

          <div className="space-y-3">
            {modelsToDisplay.map((model) => {
              const details = MODEL_DETAILS[model.id] || {
                verdict: `A capable ${model.category === 'pro' ? 'professional-grade' : 'fast and economical'} model.`,
                languages: 'All supported languages',
              };

              const isSelected = selectedModel === model.id;

              return (
                <div
                  key={model.id}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'border-tj-primary bg-tj-primary-light/10 dark:bg-tj-primary-light/5 ring-1 ring-tj-primary/20'
                      : 'border-tj-border-main bg-slate-50/50 dark:bg-slate-800/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4 mb-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-tj-text-main text-sm">
                          {model.name}
                        </h4>
                        {isSelected && (
                          <span className="flex items-center gap-1 text-[9px] font-bold text-tj-primary bg-tj-primary-light dark:bg-tj-primary-light/25 px-1.5 py-0.5 rounded-full">
                            <Check className="w-2.5 h-2.5" /> Currently Selected
                          </span>
                        )}
                        <span
                          className={`text-[9px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                            model.category === 'pro'
                              ? 'bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400'
                              : 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          {model.category}
                        </span>
                        {(model.requiresAgeVerification ||
                          isMuseModel(model.id)) && (
                          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300">
                            18+ Required
                          </span>
                        )}
                        {isFreeTier && model.bestFor && (
                          <span
                            className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                              model.bestFor.includes('Non-Fiction')
                                ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300'
                            }`}
                          >
                            {model.bestFor}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-tj-text-muted mt-0.5 font-mono">
                        ID: {model.id}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-semibold text-tj-text-main">
                        ${model.inputCost1M.toFixed(3)} in / $
                        {model.outputCost1M.toFixed(3)} out (per 1M)
                      </p>
                      {model.maxOutputTokens && (
                        <p className="text-[9px] text-tj-text-muted mt-0.5">
                          Max Output: {model.maxOutputTokens.toLocaleString()}{' '}
                          tokens
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="text-tj-text-muted leading-relaxed mb-2.5 pl-0.5">
                    {details.verdict}
                  </p>

                  <div className="flex items-center gap-4 flex-wrap pt-2 border-t border-tj-border-main/50 text-[10px]">
                    <div className="flex items-center gap-1 text-tj-text-muted">
                      <Sparkles className="w-3.5 h-3.5 text-tj-primary" />
                      <span>
                        {isFreeTier ? 'Best for: ' : 'Focus: '}
                        <strong className="text-tj-text-main">
                          {isFreeTier
                            ? details.languages
                            : 'All supported languages'}
                        </strong>
                      </span>
                    </div>

                    {getModelThinkingSupport(model.id).supportsThinking && (
                      <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <Brain className="w-3.5 h-3.5" />
                        <span>Supports Reasoning</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-tj-border-main shrink-0">
          <span className="text-[10px] text-tj-text-muted">
            Rates per 1M tokens verified: {MODEL_PRICES_LAST_UPDATED}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs text-tj-bg-main bg-tj-primary hover:bg-tj-primary-hover font-bold rounded-xl cursor-pointer transition-all shadow-none border-0"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
}
