import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

interface ChapterGenerationToastProps {
  isGenerating: boolean;
  isAutoGenerating: boolean;
  activeJobMode?: 'initiate' | 'auto-remaining' | 'convert' | 'import-text' | null;
  generationLogs: string[];
  generationStatus: string;
  handleCancelGeneration: () => void;
}

export default function ChapterGenerationToast({
  isGenerating,
  isAutoGenerating,
  activeJobMode,
  generationLogs,
  generationStatus,
  handleCancelGeneration,
}: ChapterGenerationToastProps) {
  const isActive = isGenerating || isAutoGenerating;
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    if (!isActive) {
      setIsDismissed(false);
    }
  }, [isActive]);

  useEffect(() => {
    if (activeJobMode) {
      setIsDismissed(false);
    }
  }, [activeJobMode]);

  // Dynamically determine the header title based on status/type
  const getHeaderTitle = () => {
    if (activeJobMode === 'import-text') {
      return generationStatus.toLowerCase().includes('adapt')
        ? 'Adapting Imported Text'
        : 'Importing Text';
    }
    if (
      activeJobMode === 'convert' ||
      generationStatus.toLowerCase().includes('convert')
    ) {
      return 'Converting Book';
    }
    if (isAutoGenerating) return 'Auto-Writing Chapters';
    if (generationStatus.toLowerCase().includes('regenerat')) {
      return 'Regenerating Chapter';
    }
    if (generationLogs.some((log) => log.includes('initial'))) {
      return 'Initiating Story';
    }
    return 'Writing Chapter';
  };

  return (
    <AnimatePresence>
      {isActive && !isDismissed && (
        <motion.div
          initial={{ opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 50, scale: 0.95 }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="fixed bottom-4 right-4 left-4 md:left-auto md:max-w-sm z-50 p-5 bg-tj-bg-card/95 backdrop-blur-md border border-tj-border-main rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] text-tj-text-main flex flex-col gap-3.5 select-text font-sans"
        >
          {/* Header */}
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-tj-primary-light dark:bg-tj-primary-light/10 text-tj-primary rounded-xl shrink-0">
                <div className="w-4 h-4 border-2 border-tj-primary/20 border-t-tj-primary rounded-full animate-spin"></div>
              </div>
              <div>
                <h4 className="text-sm font-bold tracking-tight">
                  {getHeaderTitle()}
                </h4>
                <p className="text-[10px] text-tj-text-muted mt-0.5 font-medium">
                  {generationStatus || 'Processing request...'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsDismissed(true)}
              className="p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full cursor-pointer transition-colors"
              title="Dismiss (continues in background)"
              aria-label="Dismiss progress box"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Logs */}
          {generationLogs.length > 0 && (
            <div className="bg-tj-bg-recessed border border-tj-border-main p-3 rounded-xl font-mono text-[9px] text-tj-text-muted max-h-32 overflow-y-auto space-y-1">
              {generationLogs.map((log, idx) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: logs are read-only and sequential
                <p key={idx} className="flex gap-1.5 leading-relaxed">
                  <span className="text-tj-primary">►</span>
                  <span>{log}</span>
                </p>
              ))}
            </div>
          )}

          {/* Footer: background notice + explicit cancel */}
          <div className="flex items-center justify-between gap-3 pt-0.5">
            <p className="text-[10px] text-tj-text-muted italic select-none leading-snug">
              Continues on the server if you dismiss this box or leave the page.
            </p>
            <button
              type="button"
              onClick={handleCancelGeneration}
              className="px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
              title="Cancel generation"
            >
              Cancel
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
