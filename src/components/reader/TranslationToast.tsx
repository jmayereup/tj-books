import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { getLanguageCodeFromName } from '../../types';
import ToastCollapsedBar from './toast/ToastCollapsedBar';
import ToastExpandedContent from './toast/ToastExpandedContent';
import type { TranslationToastProps } from './toast/types';

export type { TranslationToastProps } from './toast/types';

export default function TranslationToast({
  selectedWord,
  setSelectedWord,
  isDrawerOpen,
  onOpenDrawer,
  onCollapseDrawer,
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
  selectionSource = null,
  canHighlight = true,
  onPreserveSelectionForEdit,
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

  const wordCount = selectedWordRange
    ? Math.abs(selectedWordRange[1] - selectedWordRange[0]) + 1
    : selectedWord?.word
      ? selectedWord.word.trim().split(/\s+/).filter(Boolean).length
      : 1;

  return (
    <AnimatePresence>
      {selectedWord && !isDrawerOpen && (
        <motion.div
          key="collapsed-pill"
          data-selection-ui="true"
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[min(94vw,460px)] bg-tj-bg-card/95 backdrop-blur-md border border-tj-border-main shadow-[0_12px_32px_rgba(0,0,0,0.2)] rounded-2xl px-2.5 py-2 flex flex-col gap-1.5 select-none"
        >
          <ToastCollapsedBar
            selectedWord={selectedWord}
            wordCount={wordCount}
            languageCode={languageCode}
            selectionSource={selectionSource}
            canHighlight={canHighlight}
            activeHighlight={activeHighlight}
            currentUser={currentUser}
            isOnline={isOnline}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onNavigatePrev={onNavigatePrev}
            onNavigateNext={onNavigateNext}
            onSelectHighlightColor={onSelectHighlightColor}
            onSaveHighlightNote={onSaveHighlightNote}
            onDeleteHighlight={onDeleteHighlight}
            onPlayWord={handlePlayWord}
            onResumeChapterFromWord={onResumeChapterFromWord}
            onTranslate={() => onOpenDrawer({ autoFetch: true })}
            onExpand={() => onOpenDrawer({ autoFetch: false })}
            onDismiss={onClose}
            onOpenAuth={onOpenAuth}
            onPreserveSelectionForEdit={onPreserveSelectionForEdit}
          />
        </motion.div>
      )}

      {selectedWord && isDrawerOpen && (
        <motion.div
          key="expanded-drawer"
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
            if (info.offset.y > 150 || info.velocity.y > 450) {
              onClose();
            } else if (info.offset.y > 40 || info.velocity.y > 180) {
              if (onCollapseDrawer) {
                onCollapseDrawer();
              } else {
                onClose();
              }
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
