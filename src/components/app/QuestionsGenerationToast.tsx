import { AlertCircle, RotateCcw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { AI_MODELS, FRONTIER_LATEST_MODELS } from '../../constants/models';
import { useUIStore } from '../../store/uiStore';

interface QuestionsGenerationToastProps {
  isGeneratingQuestions: boolean;
  questionsLogs: string[];
  questionsStatus: string;
  handleCancelQuestions: () => void;
  questionsError: string | null;
  onRetry: (modelId: string) => void;
  onDismiss: () => void;
}

const FALLBACK_MODELS = [
  { id: '~z-ai/glm-flash-latest', name: 'Z.AI: GLM Flash Latest' },
  { id: '~deepseek/deepseek-flash-latest', name: 'DeepSeek Flash Latest' },
];

export default function QuestionsGenerationToast({
  isGeneratingQuestions,
  questionsLogs,
  questionsStatus,
  handleCancelQuestions,
  questionsError,
  onRetry,
  onDismiss,
}: QuestionsGenerationToastProps) {
  const { customOpenRouterKey, defaultGlossaryModel } = useUIStore();
  const [selectedModel, setSelectedModel] = useState(
    defaultGlossaryModel || '~z-ai/glm-flash-latest',
  );

  useEffect(() => {
    if (customOpenRouterKey && defaultGlossaryModel) {
      setSelectedModel(defaultGlossaryModel);
    }
  }, [customOpenRouterKey, defaultGlossaryModel]);

  const byokModelName =
    FRONTIER_LATEST_MODELS.find((m) => m.id === selectedModel)?.name ||
    AI_MODELS.find((m) => m.id === selectedModel)?.name ||
    selectedModel;

  return (
    <AnimatePresence>
      {isGeneratingQuestions && (
        <motion.div
          initial={{ opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 50, scale: 0.95 }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="fixed bottom-4 right-4 left-4 md:left-auto md:max-w-sm z-50 p-5 bg-tj-bg-card/95 backdrop-blur-md border border-tj-border-main rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] text-tj-text-main flex flex-col gap-3.5 select-text font-sans"
        >
          {questionsError ? (
            <>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-tj-error-light text-tj-error rounded-xl shrink-0">
                    <AlertCircle className="w-4 h-4 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold tracking-tight text-tj-error">
                      Question Gen Failed
                    </h4>
                    <p className="text-[10px] text-tj-text-muted mt-0.5 font-medium leading-relaxed max-w-[240px] break-words">
                      {questionsError}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="p-1 text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed rounded-full cursor-pointer transition-colors border-0 bg-transparent"
                  title="Dismiss toast"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="questions-fallback-model-select"
                  className="block text-[9px] font-bold text-tj-text-muted uppercase tracking-widest"
                >
                  Choose Fallback Model
                </label>
                <select
                  id="questions-fallback-model-select"
                  value={selectedModel}
                  disabled={!!customOpenRouterKey}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main focus:border-tj-primary focus:outline-none cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  {customOpenRouterKey && (
                    <option value={selectedModel}>
                      {byokModelName} (BYOK Default Model)
                    </option>
                  )}
                  {FALLBACK_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {customOpenRouterKey && (
                  <p className="text-[10px] text-tj-text-muted">
                    Locked to custom default model set in Settings.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRetry(selectedModel)}
                  className="flex-1 py-2.5 px-3 bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main font-bold text-xs rounded-xl cursor-pointer transition-colors flex items-center justify-center gap-1.5 border-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Generation</span>
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="py-2.5 px-3 bg-tj-primary-light hover:bg-tj-primary-border text-tj-text-main font-semibold text-xs rounded-xl cursor-pointer transition-colors border border-tj-border-main"
                >
                  Dismiss
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-tj-primary-light text-tj-primary rounded-xl shrink-0">
                    <div className="w-4 h-4 border-2 border-tj-primary/20 border-t-tj-primary rounded-full animate-spin" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold tracking-tight">
                      Generating Chapter Questions
                    </h4>
                    <p className="text-[10px] text-tj-text-muted mt-0.5 font-medium">
                      {questionsStatus || 'Creating comprehension questions...'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelQuestions}
                  className="p-1 text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed rounded-full cursor-pointer transition-colors border-0 bg-transparent"
                  title="Cancel generation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {questionsLogs.length > 0 && (
                <div className="bg-tj-bg-recessed border border-tj-border-main p-3 rounded-xl font-mono text-[9px] text-tj-text-muted max-h-32 overflow-y-auto space-y-1">
                  {questionsLogs.map((log, idx) => (
                    <p key={idx} className="flex gap-1.5 leading-relaxed">
                      <span className="text-tj-primary">►</span>
                      <span>{log}</span>
                    </p>
                  ))}
                </div>
              )}

              <p className="text-[10px] text-tj-text-muted italic select-none">
                You can continue reading the story while generation is in
                progress.
              </p>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
