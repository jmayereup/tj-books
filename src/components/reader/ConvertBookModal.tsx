import {
  AlertCircle,
  BookOpenText,
  Columns2,
  FileText,
  Globe,
  KeyRound,
  Languages,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DEFAULT_CONVERSION_COVER_MODEL,
  DEFAULT_CONVERSION_MODEL,
  DEFAULT_COVER_IMAGE_MODEL,
  FREE_DAILY_CONVERSION_CHAPTER_LIMIT,
  getDefaultConversionConfig,
  isMuseModel,
} from '../../constants/models';
import type {
  ConvertBookConfig,
  ConvertStoryResult,
  ImportTextConfig,
} from '../../hooks/useStoryGeneration';
import type { IUser } from '../../services/types';
import { useUIStore } from '../../store/uiStore';
import {
  buildEditionKey,
  type GenerationLimitData,
  getLanguageCodeFromName,
  type Story,
  SUPPORTED_LANGUAGES,
} from '../../types';
import {
  getStoryEditionFamily,
  isComparableStory,
} from '../../utils/editionUtils';
import {
  getModelDisplayName,
  getModelThinkingSupport,
} from '../../utils/modelUtils';
import {
  canCreateNewBooks,
  canOverrideConversionDefaults,
  getRemainingFreeConversionChapters,
} from '../../utils/permissionUtils';
import {
  calculateConversionEstimatedUsage,
  getRecommendedWordCount,
} from '../../utils/storyEstimation';
import CefrLevelSelector from '../creator/CefrLevelSelector';
import ImportTextForm from '../creator/ImportTextForm';
import LanguageSelector from '../creator/LanguageSelector';
import ModelSelectionModal from '../creator/ModelSelectionModal';
import ModelSettingsCard from '../creator/ModelSettingsCard';

interface ConvertBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceStory: Story | null;
  allStories: Story[];
  currentUser: IUser | null;
  isPaid: boolean;
  generationLimitData: GenerationLimitData;
  onConvert: (
    sourceStory: Story,
    config: ConvertBookConfig,
  ) => Promise<ConvertStoryResult>;
  onImportText?: (config: ImportTextConfig) => Promise<void> | void;
  isImporting?: boolean;
  onOpenExistingStory: (story: Story) => void;
  onOpenSideBySide?: (sourceStory: Story, existingEdition: Story) => void;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
  onOpenSettings?: () => void;
}

export default function ConvertBookModal({
  isOpen,
  onClose,
  sourceStory,
  allStories,
  currentUser,
  isPaid,
  generationLimitData,
  onConvert,
  onImportText,
  isImporting = false,
  onOpenExistingStory,
  onOpenSideBySide,
  onOpenAuth,
  onOpenSettings,
}: ConvertBookModalProps) {
  const customOpenRouterKey = useUIStore((state) => state.customOpenRouterKey);
  const defaultStoryModel = useUIStore((state) => state.defaultStoryModel);
  const defaultCoverModel = useUIStore((state) => state.defaultCoverModel);
  const isAgeVerified = useUIStore((state) => state.isAgeVerified);
  const storeTranslationLang = useUIStore(
    (state) => state.translationTargetLanguage,
  );
  const setStoreTranslationLang = useUIStore(
    (state) => state.setTranslationTargetLanguage,
  );

  const isAdmin = currentUser?.isAdmin === true;
  const isByokActive = Boolean(currentUser && customOpenRouterKey?.trim());
  const isPublicConvertible = Boolean(
    sourceStory &&
      sourceStory.isPublic !== false &&
      sourceStory.copyrightFlag !== true,
  );
  const hasUnlimitedAccess = canCreateNewBooks(
    isAdmin,
    isPaid,
    customOpenRouterKey,
  );
  const canOverrideDefaults = canOverrideConversionDefaults(
    isAdmin,
    customOpenRouterKey,
  );

  const [activeMode, setActiveMode] = useState<'convert' | 'import'>('convert');
  const [targetLangCode, setTargetLangCode] = useState<string>('en');
  const [isLangCollapsed, setIsLangCollapsed] = useState<boolean>(true);
  const [targetCefrLevel, setTargetCefrLevel] = useState<string>('B1');
  const [translationLang, setTranslationLang] = useState<string>(
    storeTranslationLang || 'English',
  );
  const [pacingMode, setPacingMode] = useState<'original' | 'cefr'>('original');
  const [selectedModel, setSelectedModel] = useState<string>(
    DEFAULT_CONVERSION_MODEL,
  );
  const [selectedCoverModel, setSelectedCoverModel] = useState<string>(
    DEFAULT_CONVERSION_COVER_MODEL,
  );
  const [glossaryOption, setGlossaryOption] = useState<string>('same');
  const [thinkingOption, setThinkingOption] = useState<string>('low');
  const [hasManualModelOverride, setHasManualModelOverride] =
    useState<boolean>(false);
  const [hasManualThinkingOverride, setHasManualThinkingOverride] =
    useState<boolean>(false);
  const [temperature, setTemperature] = useState<number>(0.6);
  const [importSourceLang, setImportSourceLang] = useState<string>('en');
  const [importGenre, setImportGenre] = useState<string>('adventure');
  const [importModel, setImportModel] = useState<string>(
    '~z-ai/glm-flash-latest',
  );
  const [importCoverModel, setImportCoverModel] = useState<string>('generic');
  const [importThinkingOption, setImportThinkingOption] = useState<string>(
    () => getModelThinkingSupport('~z-ai/glm-flash-latest').defaultOption,
  );
  const [importTemperature, setImportTemperature] = useState<number>(0.8);
  const [showModelInfo, setShowModelInfo] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Initialize defaults when opening for a sourceStory
  useEffect(() => {
    if (!isOpen || !sourceStory) return;
    const sourceCode = getLanguageCodeFromName(sourceStory.language);
    const preferredUserCode = storeTranslationLang
      ? getLanguageCodeFromName(storeTranslationLang)
      : 'en';
    const fallbackCode =
      preferredUserCode !== sourceCode
        ? preferredUserCode
        : sourceCode !== 'en'
          ? 'en'
          : 'es';
    const initialTargetName =
      SUPPORTED_LANGUAGES.find((l) => l.code === fallbackCode)?.name ||
      'English';
    const initialLevel = sourceStory.cefrLevel || 'B1';
    const initialTranslationLang =
      storeTranslationLang || (fallbackCode === 'en' ? 'Spanish' : 'English');
    const initialIsBilingual =
      initialLevel === 'Pre-A1' || initialLevel === 'A1';
    const initialDefaults = getDefaultConversionConfig({
      targetLanguage: initialTargetName,
      sourceLanguage: sourceStory.language,
      translationLanguage: initialIsBilingual
        ? initialTranslationLang
        : undefined,
      isBilingual: initialIsBilingual,
    });
    const publicConvertible =
      sourceStory.isPublic !== false && sourceStory.copyrightFlag !== true;
    const initialImportModel =
      isByokActive || isAdmin
        ? defaultStoryModel &&
          (!isMuseModel(defaultStoryModel) || isAgeVerified)
          ? defaultStoryModel
          : '~deepseek/deepseek-flash-latest'
        : '~z-ai/glm-flash-latest';
    const initialImportCoverModel =
      isByokActive || isAdmin
        ? defaultCoverModel &&
          (!isMuseModel(defaultCoverModel) || isAgeVerified)
          ? defaultCoverModel
          : DEFAULT_COVER_IMAGE_MODEL &&
              (!isMuseModel(DEFAULT_COVER_IMAGE_MODEL) || isAgeVerified)
            ? DEFAULT_COVER_IMAGE_MODEL
            : 'google/gemini-3.1-flash-lite-image'
        : 'generic';

    setActiveMode(publicConvertible ? 'convert' : 'import');
    setTargetLangCode(fallbackCode);
    setIsLangCollapsed(true);
    setTargetCefrLevel(initialLevel);
    setTranslationLang(initialTranslationLang);
    setPacingMode('original');
    setSelectedModel(initialDefaults.model);
    setSelectedCoverModel(DEFAULT_CONVERSION_COVER_MODEL);
    setGlossaryOption('same');
    setThinkingOption(initialDefaults.thinkingLevel);
    setHasManualModelOverride(false);
    setHasManualThinkingOverride(false);
    setTemperature(0.6);
    setImportSourceLang(fallbackCode);
    setImportGenre(sourceStory.genre || 'adventure');
    setImportModel(initialImportModel);
    setImportCoverModel(initialImportCoverModel);
    setImportThinkingOption(
      getModelThinkingSupport(initialImportModel).defaultOption,
    );
    setImportTemperature(
      sourceStory.genre === 'nonfiction' || sourceStory.genre === 'historical'
        ? 0.5
        : 0.8,
    );
    setIsSubmitting(false);
  }, [
    isOpen,
    sourceStory,
    storeTranslationLang,
    isByokActive,
    isAdmin,
    defaultStoryModel,
    defaultCoverModel,
    isAgeVerified,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !showModelInfo) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, showModelInfo, onClose]);

  const sortedLanguages = useMemo(() => {
    return [...SUPPORTED_LANGUAGES].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, []);

  const targetLanguageName = useMemo(() => {
    return (
      SUPPORTED_LANGUAGES.find((l) => l.code === targetLangCode)?.name ||
      'English'
    );
  }, [targetLangCode]);

  const isBilingual = targetCefrLevel === 'Pre-A1' || targetCefrLevel === 'A1';

  const defaultConversionConfig = useMemo(
    () =>
      getDefaultConversionConfig({
        targetLanguage: targetLanguageName,
        sourceLanguage: sourceStory?.language,
        translationLanguage: isBilingual ? translationLang : undefined,
        isBilingual,
      }),
    [targetLanguageName, sourceStory?.language, isBilingual, translationLang],
  );

  // Sync default model & thinking level when involved languages change unless overridden
  useEffect(() => {
    if (!isOpen) return;
    if (!canOverrideDefaults || !hasManualModelOverride) {
      setSelectedModel(defaultConversionConfig.model);
    }
    if (!canOverrideDefaults || !hasManualThinkingOverride) {
      setThinkingOption(defaultConversionConfig.thinkingLevel);
    }
  }, [
    isOpen,
    canOverrideDefaults,
    hasManualModelOverride,
    hasManualThinkingOverride,
    defaultConversionConfig.model,
    defaultConversionConfig.thinkingLevel,
  ]);

  // Ensure translation language differs from target language when bilingual
  useEffect(() => {
    if (!isBilingual) return;
    if (translationLang.toLowerCase() === targetLanguageName.toLowerCase()) {
      const next =
        SUPPORTED_LANGUAGES.find(
          (l) => l.name.toLowerCase() !== targetLanguageName.toLowerCase(),
        )?.name || 'English';
      setTranslationLang(next);
    }
  }, [isBilingual, targetLanguageName, translationLang]);

  const sourceChaptersCount = sourceStory
    ? sourceStory.chapters?.length || sourceStory.chaptersCount || 0
    : 0;
  const avgChapterWords = useMemo(() => {
    if (!sourceStory) return 300;
    if (sourceStory.wordCount && sourceChaptersCount > 0) {
      return Math.max(
        120,
        Math.round(sourceStory.wordCount / sourceChaptersCount),
      );
    }
    return sourceStory.chapterLength || 300;
  }, [sourceStory, sourceChaptersCount]);

  const resolvedChapterLength =
    pacingMode === 'cefr'
      ? getRecommendedWordCount(targetCefrLevel)
      : avgChapterWords;

  const isIdenticalToSource = useMemo(() => {
    if (!sourceStory) return false;
    const sameLang =
      sourceStory.language.toLowerCase() === targetLanguageName.toLowerCase();
    const sameLevel =
      sourceStory.cefrLevel.toLowerCase() === targetCefrLevel.toLowerCase();
    if (!sameLang || !sameLevel) return false;
    if (!isBilingual) return true;
    const srcTrans = (
      sourceStory.translationLanguage || 'English'
    ).toLowerCase();
    return srcTrans === (translationLang || 'English').toLowerCase();
  }, [
    sourceStory,
    targetLanguageName,
    targetCefrLevel,
    isBilingual,
    translationLang,
  ]);

  const familyStories = useMemo(() => {
    if (!sourceStory) return [];
    return getStoryEditionFamily(sourceStory, allStories, currentUser).filter(
      (s) => s.isPublic !== false && s.copyrightFlag !== true,
    );
  }, [allStories, sourceStory, currentUser]);

  const existingLevelsForTargetLang = useMemo(() => {
    const levels = new Set<string>();
    const targetLangLower = targetLanguageName.toLowerCase();
    const targetTransLower = (translationLang || 'English').toLowerCase();
    for (const s of familyStories) {
      if (s.language.toLowerCase() !== targetLangLower) continue;
      const lvlUpper = s.cefrLevel.toUpperCase();
      const sIsBilingual = lvlUpper === 'PRE-A1' || lvlUpper === 'A1';
      if (sIsBilingual) {
        const sTransLower = (s.translationLanguage || 'English').toLowerCase();
        if (sTransLower !== targetTransLower) continue;
      }
      levels.add(s.cefrLevel);
    }
    return levels;
  }, [familyStories, targetLanguageName, translationLang]);

  const existingEdition = useMemo(() => {
    if (!sourceStory) return null;
    const groupId = sourceStory.editionGroupId || sourceStory.id;
    const desiredKey = buildEditionKey(
      groupId,
      targetLanguageName,
      targetCefrLevel,
      isBilingual ? translationLang : '',
    );
    return (
      familyStories.find((s) => {
        if (s.id === sourceStory.id) return false;
        if (s.editionKey && s.editionKey === desiredKey) return true;
        return (
          buildEditionKey(
            groupId,
            s.language,
            s.cefrLevel,
            s.translationLanguage,
          ) === desiredKey
        );
      }) || null
    );
  }, [
    familyStories,
    sourceStory,
    targetLanguageName,
    targetCefrLevel,
    isBilingual,
    translationLang,
  ]);

  const remainingFreeChapters =
    getRemainingFreeConversionChapters(generationLimitData);
  const isFreeLimitReached = !hasUnlimitedAccess && remainingFreeChapters <= 0;
  const chaptersThisRun = hasUnlimitedAccess
    ? sourceChaptersCount
    : Math.min(sourceChaptersCount, remainingFreeChapters);

  const byokEst = useMemo(() => {
    const activeModel = canOverrideDefaults
      ? selectedModel
      : defaultConversionConfig.model;
    const activeThinking = canOverrideDefaults
      ? thinkingOption
      : defaultConversionConfig.thinkingLevel;
    return calculateConversionEstimatedUsage(
      sourceChaptersCount || 1,
      resolvedChapterLength,
      activeModel,
      isBilingual,
      activeThinking,
    );
  }, [
    sourceChaptersCount,
    resolvedChapterLength,
    canOverrideDefaults,
    selectedModel,
    defaultConversionConfig.model,
    defaultConversionConfig.thinkingLevel,
    thinkingOption,
    isBilingual,
  ]);

  if (!isOpen || !sourceStory || typeof document === 'undefined') {
    return null;
  }

  const handleModelSelectChange = (modelId: string) => {
    setHasManualModelOverride(true);
    setSelectedModel(modelId);
    if (!hasManualThinkingOverride) {
      if (modelId === defaultConversionConfig.model) {
        setThinkingOption(defaultConversionConfig.thinkingLevel);
      } else {
        const support = getModelThinkingSupport(modelId);
        setThinkingOption(support.defaultOption);
      }
    }
  };

  const handleThinkingOptionChange = (opt: string) => {
    setHasManualThinkingOverride(true);
    setThinkingOption(opt);
  };

  const handleSubmit = async () => {
    if (!currentUser) {
      onOpenAuth?.('signin');
      return;
    }
    if (
      isIdenticalToSource ||
      existingEdition ||
      isFreeLimitReached ||
      isSubmitting
    )
      return;

    setIsSubmitting(true);
    try {
      const resolvedModel = canOverrideDefaults
        ? selectedModel
        : defaultConversionConfig.model;
      const thinkingSupport = getModelThinkingSupport(resolvedModel);
      const resolvedThinkingLevel =
        canOverrideDefaults && thinkingSupport.supportsThinking
          ? thinkingOption
          : defaultConversionConfig.thinkingLevel;

      const result = await onConvert(sourceStory, {
        language: targetLanguageName,
        cefrLevel: targetCefrLevel,
        translationLanguage: isBilingual ? translationLang : undefined,
        chapterLength: resolvedChapterLength,
        model: resolvedModel,
        coverModel: canOverrideDefaults
          ? selectedCoverModel
          : DEFAULT_CONVERSION_COVER_MODEL,
        generateGlossary: isBilingual
          ? false
          : canOverrideDefaults
            ? glossaryOption !== 'none'
            : true,
        glossaryLanguage:
          isBilingual || (canOverrideDefaults && glossaryOption === 'none')
            ? undefined
            : canOverrideDefaults && glossaryOption !== 'same'
              ? glossaryOption
              : targetLanguageName,
        thinkingLevel: resolvedThinkingLevel,
        thinkingBudget:
          canOverrideDefaults && thinkingSupport.type === 'budget'
            ? thinkingSupport.defaultBudget
            : undefined,
        temperature:
          canOverrideDefaults && thinkingOption === 'disabled'
            ? temperature
            : undefined,
      });
      if (result === 'started' || result === 'existing') {
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop click closes modal */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Backdrop click closes modal */}
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          onClick={(e) => e.stopPropagation()}
          className="bg-tj-bg-card border border-tj-border-main rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden text-tj-text-main"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 p-5 border-b border-tj-border-main">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-tj-primary/10 text-tj-primary shrink-0">
                {activeMode === 'import' ? (
                  <FileText className="w-5 h-5" />
                ) : (
                  <Languages className="w-5 h-5" />
                )}
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  {!isPublicConvertible
                    ? 'Import Linked Version'
                    : onImportText
                      ? 'Convert or Import Version'
                      : 'Convert Book to Another Language or Level'}
                </h2>
                <p className="text-xs text-tj-text-muted mt-0.5">
                  {!isPublicConvertible
                    ? 'Paste or upload another version of this book for side-by-side reading.'
                    : onImportText
                      ? 'Create an AI adaptation or import your own text linked for side-by-side reading.'
                      : 'Creates a new public edition in the library with adapted vocabulary and grammar.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Source Book Summary */}
            <div className="p-3.5 rounded-xl bg-tj-bg-recessed border border-tj-border-main flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-wider text-tj-text-muted font-bold block">
                  Source Book
                </span>
                <p className="text-sm font-serif font-bold truncate">
                  {sourceStory.title}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono shrink-0">
                <span className="px-2 py-0.5 rounded bg-tj-primary-light dark:bg-tj-primary-light/10 border border-tj-border-main font-bold uppercase">
                  {sourceStory.language} · {sourceStory.cefrLevel}
                </span>
                <span className="text-tj-text-muted font-semibold">
                  {sourceChaptersCount}{' '}
                  {sourceChaptersCount === 1 ? 'ch' : 'ch'}
                </span>
              </div>
            </div>

            {/* Mode Toggle (AI Convert vs Import Version) */}
            {isPublicConvertible && onImportText && (
              <div className="flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60 gap-1">
                <button
                  type="button"
                  onClick={() => setActiveMode('convert')}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeMode === 'convert'
                      ? 'bg-white dark:bg-slate-700 text-tj-primary dark:text-tj-primary-hover shadow-xs border border-slate-200/50 dark:border-slate-600/50'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Languages className="w-4 h-4 shrink-0" />
                  <span>AI Convert</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('import')}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeMode === 'import'
                      ? 'bg-white dark:bg-slate-700 text-tj-primary dark:text-tj-primary-hover shadow-xs border border-slate-200/50 dark:border-slate-600/50'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>Import Version</span>
                </button>
              </div>
            )}

            {activeMode === 'import' && onImportText ? (
              <div className="space-y-4">
                {!currentUser ? (
                  <div className="p-4 rounded-xl bg-tj-primary-light/60 dark:bg-slate-800/60 border border-tj-primary-border/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs">
                      <Lock className="w-4 h-4 text-tj-primary shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Sign in to import a version</p>
                        <p className="text-tj-text-muted mt-0.5">
                          Sign in to paste or upload your own text linked to
                          this book.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenAuth?.('signup')}
                        className="px-3.5 py-1.5 rounded-xl bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-xs font-bold cursor-pointer"
                      >
                        Sign Up Free
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenAuth?.('signin')}
                        className="px-3.5 py-1.5 rounded-xl border border-tj-border-main text-xs font-bold cursor-pointer"
                      >
                        Sign In
                      </button>
                    </div>
                  </div>
                ) : !hasUnlimitedAccess ? (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-amber-900 dark:text-amber-200">
                          Importing Texts Requires an OpenRouter API Key
                        </p>
                        <p className="text-amber-800/90 dark:text-amber-200/80 mt-0.5 leading-relaxed">
                          Add your own OpenRouter API key in Settings to import
                          texts linked to this book
                          {isPublicConvertible
                            ? ', or switch to AI Convert for free daily conversions.'
                            : '.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main font-bold text-[11px] cursor-pointer"
                        >
                          Open Settings
                        </button>
                      )}
                      {isPublicConvertible && (
                        <button
                          type="button"
                          onClick={() => setActiveMode('convert')}
                          className="px-3 py-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-tj-bg-recessed text-tj-text-main font-semibold text-[11px] cursor-pointer"
                        >
                          Switch to AI Convert
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}

                <ImportTextForm
                  lockedLinkedStory={sourceStory}
                  sourceLanguage={importSourceLang}
                  onSourceLanguageChange={setImportSourceLang}
                  sortedLanguages={sortedLanguages}
                  genre={importGenre}
                  onGenreChange={setImportGenre}
                  selectedModel={importModel}
                  onModelSelectChange={(modelId) => {
                    setImportModel(modelId);
                    setImportThinkingOption(
                      getModelThinkingSupport(modelId).defaultOption,
                    );
                  }}
                  selectedCoverModel={importCoverModel}
                  onCoverModelSelectChange={setImportCoverModel}
                  thinkingOption={importThinkingOption}
                  onThinkingOptionChange={setImportThinkingOption}
                  temperature={importTemperature}
                  onTemperatureChange={setImportTemperature}
                  translationTargetLanguage={storeTranslationLang}
                  onTranslationTargetLanguageChange={setStoreTranslationLang}
                  isByokActive={isByokActive}
                  isAdmin={isAdmin}
                  currentUser={currentUser}
                  hasCreationAccess={hasUnlimitedAccess}
                  isLoading={isSubmitting || isImporting}
                  onShowDefaultModelInfo={() => setShowModelInfo(true)}
                  onLogin={onOpenAuth}
                  onSubmit={async (cfg) => {
                    if (!onImportText || isSubmitting) return;
                    setIsSubmitting(true);
                    try {
                      await onImportText(cfg);
                      onClose();
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                />
              </div>
            ) : (
              <>
            {/* Public Library Notice */}
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                All converted books are published to the public Library so
                everyone can read and filter them by language and level.
              </span>
            </div>

            {/* Existing Edition Callout */}
            {existingEdition && (
              <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-bold text-sky-900 dark:text-sky-200">
                    An edition in {existingEdition.language} (
                    {existingEdition.cefrLevel}) already exists!
                  </p>
                  <p className="text-sky-800/80 dark:text-sky-300/80">
                    “{existingEdition.title}” (
                    {existingEdition.chaptersCount ??
                      existingEdition.chapters?.length ??
                      0}
                    /{existingEdition.totalChapters} chapters converted)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenSideBySide &&
                    isComparableStory(sourceStory) &&
                    isComparableStory(existingEdition) && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSideBySide(sourceStory, existingEdition);
                        }}
                        className="px-3.5 py-2 rounded-xl border border-sky-500/40 bg-tj-bg-card hover:bg-sky-500/10 text-sky-900 dark:text-sky-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                        <span>Open Side-by-Side</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenExistingStory(existingEdition);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <BookOpenText className="w-3.5 h-3.5" />
                    <span>
                      {existingEdition.isCompleted
                        ? 'Open Existing Book'
                        : 'Open & Continue Converting'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Target Language */}
            <LanguageSelector
              selectedLanguage={targetLangCode}
              onLanguageChange={setTargetLangCode}
              sortedLanguages={sortedLanguages}
              isCollapsed={isLangCollapsed}
              onToggleCollapsed={setIsLangCollapsed}
              label="Target Language"
            />

            {/* Target CEFR Level */}
            <CefrLevelSelector
              cefrLevel={targetCefrLevel}
              onLevelChange={setTargetCefrLevel}
              language={targetLangCode}
              translationTargetLanguage={translationLang}
              onTranslationTargetLanguageChange={(lang) => {
                setTranslationLang(lang);
                setStoreTranslationLang(lang);
              }}
              existingLevels={existingLevelsForTargetLang}
            />

            {/* Chapter Length Pacing */}
            <div className="space-y-2">
              <span className="text-sm font-medium text-tj-text-main block">
                Chapter Length Pacing
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPacingMode('original')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    pacingMode === 'original'
                      ? 'border-tj-primary bg-tj-primary-light dark:bg-tj-primary-light/10 ring-2 ring-tj-primary/20'
                      : 'border-tj-border-main hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-bold">Match original pacing</div>
                  <div className="text-[11px] text-tj-text-muted mt-0.5">
                    ~{avgChapterWords} words / chapter
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPacingMode('cefr')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    pacingMode === 'cefr'
                      ? 'border-tj-primary bg-tj-primary-light dark:bg-tj-primary-light/10 ring-2 ring-tj-primary/20'
                      : 'border-tj-border-main hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-bold">
                    Adjust for {targetCefrLevel} level
                  </div>
                  <div className="text-[11px] text-tj-text-muted mt-0.5">
                    ~{getRecommendedWordCount(targetCefrLevel)} words / chapter
                  </div>
                </button>
              </div>
            </div>

            {/* Model & Quota Section */}
            {!currentUser ? (
              <div className="p-4 rounded-xl bg-tj-primary-light/60 dark:bg-slate-800/60 border border-tj-primary-border/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs">
                  <Lock className="w-4 h-4 text-tj-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Sign in to convert books</p>
                    <p className="text-tj-text-muted mt-0.5">
                      Free accounts can convert up to{' '}
                      {FREE_DAILY_CONVERSION_CHAPTER_LIMIT} chapters per day.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenAuth?.('signup')}
                    className="px-3.5 py-1.5 rounded-xl bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-xs font-bold cursor-pointer"
                  >
                    Sign Up Free
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth?.('signin')}
                    className="px-3.5 py-1.5 rounded-xl border border-tj-border-main text-xs font-bold cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              </div>
            ) : hasUnlimitedAccess ? (
              <div className="space-y-3">
                <ModelSettingsCard
                  selectedModel={selectedModel}
                  onModelSelectChange={handleModelSelectChange}
                  selectedCoverModel={selectedCoverModel}
                  onCoverModelSelectChange={setSelectedCoverModel}
                  thinkingOption={thinkingOption}
                  onThinkingOptionChange={handleThinkingOptionChange}
                  temperature={temperature}
                  onTemperatureChange={setTemperature}
                  isByokActive={isByokActive}
                  isAdmin={isAdmin}
                  currentUser={currentUser}
                  onShowDefaultModelInfo={() => setShowModelInfo(true)}
                  lockedWritingModelLabel={
                    !canOverrideDefaults
                      ? `${getModelDisplayName(defaultConversionConfig.model)} (Default — Admin/BYOK to override)`
                      : undefined
                  }
                  lockedCoverModelLabel={
                    !canOverrideDefaults
                      ? 'Meta: Muse Image (Default — Admin/BYOK to override)'
                      : undefined
                  }
                />
                {!isBilingual && (
                  <div className="p-3.5 rounded-2xl bg-tj-bg-recessed/50 border border-tj-border-main space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="convert-glossary-select"
                        className="text-xs font-semibold text-tj-text-main"
                      >
                        Vocabulary Glossary
                      </label>
                      {!canOverrideDefaults && (
                        <span className="text-[10px] text-tj-text-muted">
                          Default (Admin/BYOK to override)
                        </span>
                      )}
                    </div>
                    {canOverrideDefaults ? (
                      <select
                        id="convert-glossary-select"
                        value={glossaryOption}
                        onChange={(e) => setGlossaryOption(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-tj-border-main bg-tj-bg-card text-tj-text-main text-sm focus:border-tj-primary focus:outline-none cursor-pointer"
                      >
                        <option value="same">
                          Same as story ({targetLanguageName}) — Default
                        </option>
                        <option value="none">Skip glossary generation</option>
                        <optgroup label="Override glossary language">
                          {sortedLanguages.map((lang) => (
                            <option key={lang.code} value={lang.name}>
                              {lang.flag} {lang.name}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    ) : (
                      <>
                        <select
                          id="convert-glossary-select"
                          value="same"
                          disabled
                          className="w-full p-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main text-sm opacity-80 cursor-not-allowed"
                        >
                          <option value="same">
                            Same as story ({targetLanguageName}) — Default
                          </option>
                        </select>
                        <p className="text-[11px] text-tj-text-muted">
                          Only Admin or BYOK users can override default cover
                          and glossary settings.
                        </p>
                      </>
                    )}
                  </div>
                )}
                {isByokActive && (
                  <p className="text-[11px] text-tj-text-muted px-1">
                    Estimated BYOK cost for {sourceChaptersCount} chapters using{' '}
                    <strong>{getModelDisplayName(selectedModel)}</strong>: ~ $
                    {byokEst.totalCost.toFixed(3)} (~
                    {byokEst.totalTokens.toLocaleString()} tokens).
                  </p>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-tj-bg-recessed border border-tj-border-main space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold">
                    <Sparkles className="w-4 h-4 text-tj-primary" />
                    <span>
                      Model:{' '}
                      <strong>
                        {getModelDisplayName(defaultConversionConfig.model)}
                      </strong>
                      <span className="text-tj-text-muted font-normal">
                        {' '}
                        · {defaultConversionConfig.thinkingLevel} thinking
                      </span>
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold ${
                      isFreeLimitReached
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : 'bg-tj-primary/10 text-tj-primary'
                    }`}
                  >
                    {remainingFreeChapters} /{' '}
                    {FREE_DAILY_CONVERSION_CHAPTER_LIMIT} chapters left today
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-tj-text-muted pt-0.5">
                  <span>
                    Cover:{' '}
                    <strong className="text-tj-text-main">
                      Meta: Muse Image
                    </strong>
                  </span>
                  <span>
                    Glossary:{' '}
                    <strong className="text-tj-text-main">
                      {isBilingual
                        ? 'Inline bilingual translations'
                        : `${targetLanguageName} (same as story)`}
                    </strong>
                  </span>
                </div>

                {isFreeLimitReached ? (
                  <div className="text-xs text-rose-600 dark:text-rose-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <span>
                      You have used today&apos;s{' '}
                      {FREE_DAILY_CONVERSION_CHAPTER_LIMIT}-chapter conversion
                      allowance. Come back tomorrow or add your own OpenRouter
                      key in Settings.
                    </span>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSettings();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-tj-primary text-tj-bg-main font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Open Settings
                      </button>
                    )}
                  </div>
                ) : sourceChaptersCount > remainingFreeChapters ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                    This book has {sourceChaptersCount} chapters. Today&apos;s
                    run will convert Chapters 1–{remainingFreeChapters} and
                    publish the book; you (tomorrow) or another reader can
                    convert the remaining{' '}
                    {sourceChaptersCount - remainingFreeChapters} chapters.
                  </p>
                ) : (
                  <p className="text-xs text-tj-text-muted">
                    All {sourceChaptersCount} chapter
                    {sourceChaptersCount === 1 ? '' : 's'} fit within your
                    remaining daily allowance.
                  </p>
                )}
              </div>
            )}

            {isIdenticalToSource && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Choose a different target language, CEFR level, or translation
                  language than the source book.
                </span>
              </div>
            )}
              </>
            )}
          </div>

          {/* Footer (AI Convert mode only; ImportTextForm renders its own submit button) */}
          {activeMode === 'convert' && (
          <div className="flex items-center justify-end gap-2.5 p-4 border-t border-tj-border-main bg-tj-bg-recessed/40">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-tj-border-main text-xs font-semibold text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {existingEdition && !isIdenticalToSource ? (
              <>
                {onOpenSideBySide &&
                  isComparableStory(sourceStory) &&
                  isComparableStory(existingEdition) && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSideBySide(sourceStory, existingEdition);
                      }}
                      className="px-4 py-2 rounded-xl border border-sky-500/40 bg-tj-bg-card hover:bg-sky-500/10 text-sky-900 dark:text-sky-200 text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
                    >
                      <Columns2 className="w-4 h-4" />
                      <span>Open Side-by-Side</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExistingStory(existingEdition);
                  }}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-2 shadow-sm"
                >
                  <BookOpenText className="w-4 h-4" />
                  <span>
                    {existingEdition.isCompleted
                      ? 'Open Existing Book'
                      : 'Open In-Progress Edition'}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={
                  isSubmitting ||
                  !currentUser ||
                  isIdenticalToSource ||
                  isFreeLimitReached ||
                  sourceChaptersCount === 0
                }
                onClick={handleSubmit}
                className="px-5 py-2 rounded-xl bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-sm"
              >
                <Languages className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Starting Conversion...'
                    : chaptersThisRun < sourceChaptersCount
                      ? `Convert First ${chaptersThisRun} Chapters`
                      : `Convert Book (${sourceChaptersCount} Ch)`}
                </span>
              </button>
            )}
          </div>
          )}
        </motion.div>

        <ModelSelectionModal
          isOpen={showModelInfo}
          onClose={() => setShowModelInfo(false)}
          selectedModel={activeMode === 'import' ? importModel : selectedModel}
          language={activeMode === 'import' ? importSourceLang : targetLangCode}
        />
      </div>
    </AnimatePresence>,
    document.body,
  );
}
