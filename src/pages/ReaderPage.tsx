import {
  BookMarked,
  Columns2,
  Globe,
  Languages,
  Lock,
  Pencil,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import ExportPanel from '../components/app/ExportPanel';
import ReaderPanel from '../components/ReaderPanel';
import CompareBookPickerModal from '../components/reader/CompareBookPickerModal';
import GeminiEmbedReader from '../components/reader/GeminiEmbedReader';
import NonFictionDisclaimer from '../components/reader/NonFictionDisclaimer';
import ReadingSyncPrompt from '../components/reader/ReadingSyncPrompt';
import ShareStoryModal from '../components/reader/ShareStoryModal';
import SideBySideReader from '../components/reader/SideBySideReader';
import type { OpenCompareOptions } from '../hooks/useCompareStory';
import type { StoryMetadataUpdate } from '../services/db';
import type { IUser } from '../services/types';
import { useUIStore } from '../store/uiStore';
import {
  GENRES,
  type GenerationLimitData,
  getLanguageCodeFromName,
  type Story,
  type VocabularyTerm,
} from '../types';
import {
  getSiblingEditions,
  isComparableStory,
} from '../utils/editionUtils';
import { cleanMarkdownTitle } from '../utils/markdown';
import { canEditStoryMetadata } from '../utils/permissionUtils';

interface ReaderPageProps {
  currentUser: IUser | null;
  selectedStory: Story;
  setSelectedStory: (story: Story | null) => void;
  activeChapterIdx: number;
  onSelectChapter: (idx: number) => void;
  remoteReadingLocation?: {
    storyId: string;
    chapterIdx: number;
    updatedAt: number;
  } | null;
  onClearRemoteReadingLocation?: () => void;
  handleToggleStoryPrivacy: (storyId: string) => Promise<void>;
  handleToggleBookshelf: (storyId: string) => void;
  handleShareStoryLink: (targetChapterIdx?: number) => void;
  bookshelf: string[];
  showShareToast: boolean;
  showExportMenu: boolean;
  setShowExportMenu: (show: boolean) => void;
  showDocOptions: boolean;
  setShowDocOptions: (show: boolean) => void;
  showEpubLinks: boolean;
  setShowEpubLinks: (show: boolean) => void;
  copyStatus: string | null;
  isExportingEpub: boolean;
  triggerCopyPlaintext: () => void;
  triggerCopyRichText: () => void;
  handleDownloadEpub: () => void;
  isGenerating: boolean;
  isAutoGenerating: boolean;
  isAutoGenerationPaused: boolean;
  handleGenerateNextChapter: () => void;
  handleRegenerateChapter: (
    index: number,
    chapterGuidance?: string,
  ) => Promise<void>;
  handleAutoGenerateRemaining: () => void;
  handleSaveWord: (word: VocabularyTerm) => void;
  onRemoveWord?: (wordText: string) => void;
  isPaid: boolean;
  onOpenSettings: () => void;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
  showAlert: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
  generationStatus: string;
  handleCancelGeneration: () => void;
  handleRateStory: (storyId: string, rating: number) => Promise<void>;
  lookupLimitData: { count: number; date: string } | null;
  handleIncrementLookupCount: () => void | Promise<void>;
  savedVocab: VocabularyTerm[];
  onStoryUpdated: (updatedStory: Story) => void;
  handleDeleteChapter: (chapterIdx: number) => Promise<void>;
  handleSaveNewChapter: (
    title: string,
    content: string,
    vocabulary: VocabularyTerm[],
  ) => Promise<void>;
  handleDeleteStory: (bypass?: boolean) => void;
  onFlagStory?: (story: Story) => void;
  onEditMetadata?: (story: Story) => void;
  onUpdateStoryMetadata?: (
    story: Story,
    updates: StoryMetadataUpdate,
  ) => Promise<void>;
  isZenMode: boolean;
  setIsZenMode: (zen: boolean) => void;
  handleGenerateGlossary: (
    story: Story,
    modelId?: string,
    translationLanguage?: string,
    forceRegenerate?: boolean,
  ) => Promise<void>;
  handleGenerateQuestions?: (
    story: Story,
    modelId?: string,
    forceRegenerate?: boolean,
  ) => Promise<void>;
  onSaveStory: (story?: Story) => Promise<any>;
  onGenerateCover?: (
    storyId: string,
    force?: boolean,
    modelId?: string,
  ) => Promise<void>;
  onChapterFinished?: () => void;
  onStoryFinished?: (storyId: string) => void;
  onStoryUnfinished?: (storyId: string) => void;
  dirty?: boolean;
  isSyncing?: boolean;
  syncChangesToDatabase?: () => Promise<void>;
  isGeneratingCover?: boolean;
  onOpenConvertModal?: (story: Story) => void;
  onContinueConversion?: (story: Story) => Promise<void>;
  generationLimitData?: GenerationLimitData;
  allStories?: Story[];
  cachedStoryIds?: string[];
  compareStory?: Story | null;
  loadingCompareStoryId?: string | null;
  compareChapterIdx?: number;
  syncChapters?: boolean;
  onSetSyncChapters?: (sync: boolean) => void;
  onOpenCompareStory?: (
    storyOrId: Story | string,
    opts?: OpenCompareOptions,
  ) => Promise<void>;
  onCloseCompareStory?: () => void;
  onClosePrimaryKeepCompare?: () => void;
  onSwapCompareStories?: () => void;
  onSelectCompareChapter?: (idx: number) => void;
}

export default function ReaderPage({
  currentUser,
  selectedStory,
  setSelectedStory,
  activeChapterIdx,
  onSelectChapter,
  remoteReadingLocation,
  onClearRemoteReadingLocation,
  isGeneratingCover,
  handleToggleStoryPrivacy,
  handleToggleBookshelf,
  handleShareStoryLink,
  bookshelf,
  showShareToast,
  showExportMenu,
  setShowExportMenu,
  showDocOptions,
  setShowDocOptions,
  showEpubLinks,
  setShowEpubLinks,
  copyStatus,
  isExportingEpub,
  triggerCopyPlaintext,
  triggerCopyRichText,
  handleDownloadEpub,
  isGenerating,
  isAutoGenerating,
  isAutoGenerationPaused,
  handleGenerateNextChapter,
  handleRegenerateChapter,
  handleAutoGenerateRemaining,
  handleSaveWord,
  onRemoveWord,
  isPaid,
  onOpenSettings,
  onOpenAuth,
  showAlert,
  generationStatus,
  handleCancelGeneration,
  handleRateStory,
  lookupLimitData,
  handleIncrementLookupCount,
  savedVocab,
  onStoryUpdated,
  handleDeleteChapter,
  handleSaveNewChapter,
  handleDeleteStory,
  onFlagStory,
  onEditMetadata,
  onUpdateStoryMetadata,
  isZenMode,
  setIsZenMode,
  handleGenerateGlossary,
  handleGenerateQuestions,
  onSaveStory,
  onGenerateCover,
  onChapterFinished,
  onStoryFinished,
  onStoryUnfinished,
  dirty = false,
  isSyncing = false,
  syncChangesToDatabase,
  onOpenConvertModal,
  onContinueConversion,
  generationLimitData,
  allStories = [],
  cachedStoryIds = [],
  compareStory = null,
  loadingCompareStoryId = null,
  compareChapterIdx = 0,
  syncChapters = true,
  onSetSyncChapters,
  onOpenCompareStory,
  onCloseCompareStory,
  onClosePrimaryKeepCompare,
  onSwapCompareStories,
  onSelectCompareChapter,
}: ReaderPageProps) {
  const [showShareModal, setShowShareModal] = useState(false);
  const [showComparePicker, setShowComparePicker] = useState(false);
  const isOnline = useUIStore((state) => state.isOnline);

  const siblingEditions = useMemo(
    () => getSiblingEditions(selectedStory, allStories, currentUser),
    [selectedStory, allStories, currentUser],
  );

  if (
    selectedStory.sourceType === 'gemini_storybook' ||
    selectedStory.embedUrl
  ) {
    return (
      <div className="space-y-4 max-w-5xl mx-auto">
        <button
          type="button"
          onClick={() => setSelectedStory(null)}
          className="text-xs text-tj-text-muted hover:text-tj-text-main font-semibold hover:underline cursor-pointer flex items-center gap-1 px-1 py-0.5"
        >
          ← Back to Library
        </button>
        <GeminiEmbedReader
          story={selectedStory}
          currentUser={currentUser}
          bookshelf={bookshelf}
          handleToggleBookshelf={handleToggleBookshelf}
          handleToggleStoryPrivacy={handleToggleStoryPrivacy}
          handleShareStoryLink={() => handleShareStoryLink(0)}
          handleDeleteStory={() => handleDeleteStory()}
          onStoryUpdated={onStoryUpdated}
          onUpdateStoryMetadata={onUpdateStoryMetadata}
        />
      </div>
    );
  }

  const isPublicConvertible =
    selectedStory.isPublic !== false && selectedStory.copyrightFlag !== true;
  const isOwnerOrAdmin = Boolean(
    currentUser &&
      (selectedStory.creatorId === currentUser.uid ||
        currentUser.isAdmin === true),
  );
  const canConvertStory = Boolean(
    onOpenConvertModal &&
      isComparableStory(selectedStory) &&
      (selectedStory.chapters?.length ?? 0) > 0 &&
      (isPublicConvertible || isOwnerOrAdmin),
  );

  const isSideBySideActive = Boolean(
    (compareStory || loadingCompareStoryId) && onOpenCompareStory,
  );

  if (isSideBySideActive && onOpenCompareStory) {
    return (
      <SideBySideReader
        primaryStory={selectedStory}
        primaryChapterIdx={activeChapterIdx}
        onSelectPrimaryChapter={onSelectChapter}
        compareStory={compareStory}
        loadingCompareStoryId={loadingCompareStoryId}
        compareChapterIdx={compareChapterIdx}
        onSelectCompareChapter={(idx) => onSelectCompareChapter?.(idx)}
        syncChapters={syncChapters}
        onSetSyncChapters={(sync) => onSetSyncChapters?.(sync)}
        onSwapStories={() => onSwapCompareStories?.()}
        onOpenCompareStory={(story, opts) => {
          void onOpenCompareStory(story, opts);
        }}
        onCloseCompareStory={() => onCloseCompareStory?.()}
        onClosePrimaryKeepCompare={() => onClosePrimaryKeepCompare?.()}
        onExitReader={() => setSelectedStory(null)}
        allStories={allStories}
        cachedStoryIds={cachedStoryIds}
        currentUser={currentUser}
        isOnline={isOnline}
        savedVocab={savedVocab}
        onSaveWord={handleSaveWord}
        onRemoveWord={onRemoveWord}
        onOpenAuth={onOpenAuth}
        onShowAlert={showAlert}
        onContinueConversion={onContinueConversion}
        onOpenConvertModal={onOpenConvertModal}
        isZenMode={isZenMode}
        setIsZenMode={setIsZenMode}
      />
    );
  }

  return (
    <article className="space-y-6">
      {/* Detailed Title / Breadcrumb and Document Copier */}
      {!isZenMode && (
        <header className="bg-tj-bg-card p-5 rounded-2xl border border-tj-border-main shadow-sm flex flex-col gap-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedStory(null)}
                  className="text-xs text-tj-text-muted hover:text-tj-text-main font-semibold hover:underline cursor-pointer"
                >
                  ← Back
                </button>
                <span className="text-xs text-slate-300">/</span>
                <span className="text-xs font-mono font-bold bg-tj-primary-light dark:bg-tj-primary-light/10 text-tj-text-main dark:text-tj-text-main px-2 py-0.5 rounded uppercase tracking-wide">
                  {selectedStory.cefrLevel} Difficulty
                </span>
                <span className="text-[10px] text-slate-400 px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-full">
                  {selectedStory.language} Graded
                </span>
                {selectedStory.genre && (
                  <span className="text-[10px] text-tj-text-muted px-2 py-0.5 bg-tj-bg-recessed border border-tj-border-main/60 rounded-full font-medium">
                    {(
                      GENRES.find((g) => g.id === selectedStory.genre)?.label ||
                      selectedStory.genre
                    )
                      .replace(
                        /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu,
                        '',
                      )
                      .trim()}
                  </span>
                )}

                {/* Public/Private visibility badge toggle */}
                {currentUser &&
                  (selectedStory.creatorId === currentUser.uid ||
                    currentUser.isAdmin === true) &&
                  (selectedStory.copyrightFlag === true ? (
                    <span
                      className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900/50 cursor-help"
                      title={
                        selectedStory.copyrightFlagReason
                          ? `Copyright-restricted: ${selectedStory.copyrightFlagReason}. Contact admin@teacherjake.com to appeal.`
                          : 'This story was flagged as containing copyrighted material and cannot be made public. Contact admin@teacherjake.com to appeal.'
                      }
                    >
                      <ShieldAlert className="w-3 h-3" />
                      <span>Restricted</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleStoryPrivacy(selectedStory.id)}
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full flex items-center gap-1 cursor-pointer transition-all border ${
                        selectedStory.isPublic === false
                          ? 'bg-rose-50 dark:bg-rose-955/20 text-rose-705 dark:text-rose-400 border-rose-200 dark:border-rose-900/50'
                          : 'bg-emerald-50 dark:bg-emerald-955/20 text-emerald-705 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/50'
                      }`}
                      title="Toggle public/private visibility"
                    >
                      {selectedStory.isPublic === false ? (
                        <>
                          <Lock className="w-3 h-3 text-rose-500" />
                          <span>Private</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-3 h-3 text-emerald-500" />
                          <span>Public</span>
                        </>
                      )}
                    </button>
                  ))}

                {/* Edit Metadata button for creator or admin */}
                {canEditStoryMetadata(selectedStory, currentUser) &&
                  onEditMetadata && (
                    <button
                      type="button"
                      onClick={() => onEditMetadata(selectedStory)}
                      className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full flex items-center gap-1 cursor-pointer transition-all border bg-tj-bg-recessed hover:bg-tj-primary-light text-tj-text-muted hover:text-tj-primary border-tj-border-main"
                      title="Edit book metadata (title, description, CEFR level, category)"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit Info</span>
                    </button>
                  )}
              </div>

              <div className="flex items-center gap-2.5">
                <h1
                  lang={getLanguageCodeFromName(selectedStory.language)}
                  className="text-2xl font-serif font-black text-slate-900 dark:text-white leading-tight"
                >
                  {cleanMarkdownTitle(selectedStory.title)}
                </h1>

                {/* Save to Bookshelf button */}
                <button
                  type="button"
                  onClick={() => handleToggleBookshelf(selectedStory.id)}
                  className={`p-1.5 rounded-xl border transition-all cursor-pointer ${
                    bookshelf.includes(selectedStory.id)
                      ? 'bg-amber-50 dark:bg-amber-955/20 border-amber-300 dark:border-amber-900/50 text-amber-600 dark:text-amber-400'
                      : 'bg-tj-bg-card hover:bg-tj-bg-recessed border-tj-border-main text-tj-text-muted hover:text-tj-text-main'
                  }`}
                  title={
                    bookshelf.includes(selectedStory.id)
                      ? 'Remove from Bookshelf'
                      : 'Save to Bookshelf'
                  }
                >
                  <BookMarked
                    className={`w-4 h-4 ${bookshelf.includes(selectedStory.id) ? 'fill-amber-500 text-amber-500' : ''}`}
                  />
                </button>

                {/* Share Link button */}
                <button
                  type="button"
                  onClick={() => {
                    if (activeChapterIdx > 0) {
                      setShowShareModal(true);
                    } else {
                      handleShareStoryLink(0);
                    }
                  }}
                  disabled={selectedStory.copyrightFlag === true}
                  className="p-1.5 rounded-xl border bg-tj-bg-card hover:bg-tj-bg-recessed border-tj-border-main text-tj-text-muted hover:text-tj-primary dark:hover:text-tj-primary-hover transition-all cursor-pointer relative disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-tj-text-muted"
                  title={
                    selectedStory.copyrightFlag === true
                      ? 'Sharing is disabled for copyright-restricted stories'
                      : 'Copy Link to Clipboard'
                  }
                >
                  <Share2 className="w-4 h-4" />
                  <AnimatePresence>
                    {showShareToast && (
                      <motion.span
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 5, scale: 0.95 }}
                        className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-800 dark:bg-slate-900 text-white text-[10px] py-1 px-2.5 rounded-lg shadow-lg whitespace-nowrap z-50 border border-slate-700/50 dark:border-slate-800"
                      >
                        Link Copied!
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>

                {/* Open Side-by-Side button */}
                {onOpenCompareStory && (
                  <button
                    type="button"
                    onClick={() => setShowComparePicker(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-tj-bg-card hover:bg-tj-bg-recessed border-tj-border-main text-tj-text-muted hover:text-tj-text-main text-xs font-semibold transition-all cursor-pointer shrink-0"
                    title="Open another book or version side by side"
                  >
                    <Columns2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Side-by-Side</span>
                    {siblingEditions.length > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-tj-bg-recessed text-[10px] font-mono font-bold text-tj-text-main">
                        {siblingEditions.length}
                      </span>
                    )}
                  </button>
                )}

                {/* Save Story Button (if unsaved) */}
                {selectedStory.isUnsaved && (
                  <button
                    type="button"
                    onClick={() => onSaveStory(selectedStory)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer ml-1 select-none"
                    title="Save entire story draft to database"
                  >
                    <span>Save Draft</span>
                  </button>
                )}
              </div>
              {selectedStory.description && (
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 font-sans leading-relaxed max-w-2xl">
                  {selectedStory.description}
                </p>
              )}
            </div>
          </div>

          <div
            className={
              canConvertStory
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-3'
                : 'w-full'
            }
          >
            {canConvertStory && (
              <aside
                aria-label="Convert book language or level"
                className="w-full"
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-slate-50 dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 gap-3 w-full h-full">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-tj-primary-light dark:bg-tj-primary-light/10 rounded-xl text-tj-primary dark:text-tj-primary-hover shrink-0">
                      <Languages className="w-5 h-5" />
                    </div>
                    <div className="text-left select-none">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {isPublicConvertible
                          ? 'Convert or Import Version'
                          : 'Import Linked Version'}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-normal font-medium">
                        {isPublicConvertible
                          ? 'Translate, adapt, or import another version for side-by-side reading.'
                          : 'Paste or upload another version of this book for side-by-side reading.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenConvertModal?.(selectedStory)}
                    className="w-full sm:w-auto flex items-center justify-center gap-1.5 bg-tj-primary hover:bg-tj-primary-hover dark:bg-tj-primary dark:hover:bg-tj-primary-hover text-tj-bg-main dark:text-tj-bg-main py-2 px-4 rounded-xl text-xs font-semibold select-none transition-all cursor-pointer active:scale-98 shrink-0"
                  >
                    <span>
                      {isPublicConvertible ? 'Convert' : 'Import Version'}
                    </span>
                  </button>
                </div>
              </aside>
            )}

            <aside aria-label="Story download options" className="w-full">
              <ExportPanel
                selectedStory={selectedStory}
                showExportMenu={showExportMenu}
                setShowExportMenu={setShowExportMenu}
                showDocOptions={showDocOptions}
                setShowDocOptions={setShowDocOptions}
                showEpubLinks={showEpubLinks}
                setShowEpubLinks={setShowEpubLinks}
                copyStatus={copyStatus}
                isExportingEpub={isExportingEpub}
                triggerCopyPlaintext={triggerCopyPlaintext}
                triggerCopyRichText={triggerCopyRichText}
                handleDownloadEpub={handleDownloadEpub}
              />
            </aside>
          </div>
          <NonFictionDisclaimer className="mt-1" />
        </header>
      )}

      {/* Cross-device reading location sync prompt */}
      <ReadingSyncPrompt
        isOpen={
          !!remoteReadingLocation &&
          remoteReadingLocation.storyId === selectedStory.id &&
          remoteReadingLocation.chapterIdx !== activeChapterIdx
        }
        remoteChapterIdx={remoteReadingLocation?.chapterIdx ?? 0}
        currentChapterIdx={activeChapterIdx}
        totalChapters={
          selectedStory.chapters?.length || selectedStory.totalChapters
        }
        onJump={(targetIdx) => {
          onSelectChapter(targetIdx);
          onClearRemoteReadingLocation?.();
        }}
        onDismiss={() => {
          onClearRemoteReadingLocation?.();
        }}
      />

      {/* Novel reading window */}
      <ReaderPanel
        story={selectedStory}
        activeChapterIndex={activeChapterIdx}
        onSelectChapter={onSelectChapter}
        onGenerateNextChapter={handleGenerateNextChapter}
        onRegenerateChapter={handleRegenerateChapter}
        isLoadingNext={isGenerating}
        isAutoGeneratingRemaining={isAutoGenerating}
        isAutoGenerationPaused={isAutoGenerationPaused}
        onAutoGenerateAll={handleAutoGenerateRemaining}
        onSaveWord={handleSaveWord}
        onRemoveWord={onRemoveWord}
        isPaid={isPaid}
        isAdmin={currentUser?.isAdmin === true}
        onOpenSettings={onOpenSettings}
        onOpenAuth={onOpenAuth}
        onShowAlert={showAlert}
        generationStatus={generationStatus}
        onCancelGeneration={handleCancelGeneration}
        onRateStory={(rating) => handleRateStory(selectedStory.id, rating)}
        lookupLimitData={lookupLimitData}
        onIncrementLookupCount={handleIncrementLookupCount}
        savedVocab={savedVocab}
        onStoryUpdated={onStoryUpdated}
        onDeleteChapter={handleDeleteChapter}
        onAddCustomChapter={handleSaveNewChapter}
        onDeleteStory={handleDeleteStory}
        onFlagStory={onFlagStory}
        isZenMode={isZenMode}
        onToggleZen={setIsZenMode}
        onGenerateGlossary={handleGenerateGlossary}
        onGenerateQuestions={handleGenerateQuestions}
        onSaveStory={onSaveStory}
        onGenerateCover={onGenerateCover}
        onChapterFinished={onChapterFinished}
        onStoryFinished={onStoryFinished}
        onStoryUnfinished={onStoryUnfinished}
        dirty={dirty}
        isSyncing={isSyncing}
        syncChangesToDatabase={syncChangesToDatabase}
        isGeneratingCover={isGeneratingCover}
        onContinueConversion={onContinueConversion}
        generationLimitData={generationLimitData}
        onExit={() => setSelectedStory(null)}
        onOpenComparePicker={
          onOpenCompareStory ? () => setShowComparePicker(true) : undefined
        }
        siblingEditionsCount={siblingEditions.length}
      />

      {onOpenCompareStory && (
        <CompareBookPickerModal
          isOpen={showComparePicker}
          onClose={() => setShowComparePicker(false)}
          currentPrimaryStory={selectedStory}
          excludeStoryId={selectedStory.id}
          targetSide="right"
          allStories={allStories}
          cachedStoryIds={cachedStoryIds}
          isOnline={isOnline}
          currentUser={currentUser}
          onSelectBook={(book) => {
            void onOpenCompareStory(book);
          }}
          onOpenConvertModal={onOpenConvertModal}
        />
      )}

      <ShareStoryModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        storyTitle={cleanMarkdownTitle(selectedStory.title)}
        currentChapterNumber={activeChapterIdx + 1}
        currentChapterTitle={cleanMarkdownTitle(
          selectedStory.chapters?.[activeChapterIdx]?.title || '',
        )}
        onShareBeginning={() => {
          setShowShareModal(false);
          handleShareStoryLink(0);
        }}
        onShareCurrentChapter={() => {
          setShowShareModal(false);
          handleShareStoryLink(activeChapterIdx);
        }}
      />
    </article>
  );
}
