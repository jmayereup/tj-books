import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { getLanguageCodeFromName } from '../../types';
import ToastExpandedContent from './toast/ToastExpandedContent';
import type { TranslationToastProps } from './toast/types';

export type { TranslationToastProps } from './toast/types';

export default function TranslationToast({
  selectedWord,
  setSelectedWord,
  isOpen,
  onClose,
  story,
  currentUser,
  handleFetchTranslation,
  handleSaveWordRecord,
  handlePlayWord,
  isSaved = false,
  handleRemoveWordRecord,
  isOnline = true,
  hasPrev,
  hasNext,
  onNavigatePrev,
  onNavigateNext,
  selectedWordRange = null,
  activeHighlight,
  onSelectHighlightColor,
  onSaveHighlightNote,
  onDeleteHighlight,
  autoPlayWord = true,
  setAutoPlayWord,
  onResumeChapterFromWord,
  onOpenAuth,
}: TranslationToastProps) {
  const dragControls = useDragControls();

  const languageCode = story?.language
    ? getLanguageCodeFromName(story.language)
    : 'en';

  return (
    <AnimatePresence>
      {selectedWord && isOpen && (
        <motion.div
          layout
          data-selection-ui="true"
          initial={{ opacity: 0, y: '100%' }}
          animate={{ opacity: 1, y: 0 }}
          exit={{
            opacity: 0,
            y: '100%',
            transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
          }}
          transition={{ type: 'spring', damping: 28, stiffness: 240 }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed bottom-0 left-0 right-0 z-50 w-full flex flex-col max-h-[50dvh] phone-landscape:max-h-[72dvh] bg-tj-bg-card/95 dark:bg-tj-bg-card/95 backdrop-blur-md border-t border-tj-border-main shadow-[0_-10px_25px_-5px_rgba(0,0,0,0.1),0_-8px_10px_-6px_rgba(0,0,0,0.1)] select-text touch-pan-x"
          drag="y"
          dragControls={dragControls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.8 }}
          onDragEnd={(_event, info) => {
            if (info.offset.y > 90 || info.velocity.y > 320) {
              onClose();
            }
          }}
        >
          {/* Top drag handle indicator */}
          <div
            className="w-full flex items-center justify-center pt-2 pb-1 cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
            onPointerDown={(e) => {
              dragControls.start(e);
            }}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600 transition-colors hover:bg-tj-primary" />
          </div>

          <ToastExpandedContent
            selectedWord={selectedWord}
            languageCode={languageCode}
            currentUser={currentUser}
            isOnline={isOnline}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onNavigatePrev={onNavigatePrev}
            onNavigateNext={onNavigateNext}
            onPlayWord={handlePlayWord}
            onClose={onClose}
            onResumeChapterFromWord={onResumeChapterFromWord}
            autoPlayWord={autoPlayWord}
            setAutoPlayWord={setAutoPlayWord}
            selectedWordRange={selectedWordRange}
            activeHighlight={activeHighlight}
            onSelectHighlightColor={onSelectHighlightColor}
            onSaveHighlightNote={onSaveHighlightNote}
            onDeleteHighlight={onDeleteHighlight}
            onOpenAuth={onOpenAuth}
            onChangeWord={setSelectedWord}
            handleFetchTranslation={handleFetchTranslation}
            handleSaveWordRecord={handleSaveWordRecord}
            isSaved={isSaved}
            handleRemoveWordRecord={handleRemoveWordRecord}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
