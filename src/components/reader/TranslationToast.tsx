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
          initial={{ opacity: 0, y: '100%' }}
          animate={{ opacity: 1, y: 0 }}
          exit={{
            opacity: 0,
            y: '100%',
            transition: { duration: 0.18, ease: [0.4, 0, 1, 1] },
          }}
          transition={{ type: 'spring', damping: 28, stiffness: 260 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.45, bottom: 0.6 }}
          onDragEnd={(_event, info) => {
            if (info.offset.y < -25 || info.velocity.y < -150) {
              onOpenDrawer({ autoFetch: false });
            } else if (info.offset.y > 50 || info.velocity.y > 240) {
              onClose();
            }
          }}
          className="fixed bottom-0 left-0 right-0 z-50 w-full flex flex-col bg-tj-bg-card/95 dark:bg-tj-bg-card/95 backdrop-blur-md border-t border-tj-border-main shadow-[0_-10px_25px_-5px_rgba(0,0,0,0.1),0_-8px_10px_-6px_rgba(0,0,0,0.1)] select-none touch-pan-x"
        >
          {/* Clickable top grab handle indicator to expand */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrawer({ autoFetch: false });
            }}
            className="w-full flex items-center justify-center pt-2 pb-1.5 cursor-pointer group shrink-0"
            title="Tap or swipe up to expand details"
            aria-label="Expand translation drawer"
          >
            <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600 transition-colors group-hover:bg-tj-primary" />
          </button>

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
