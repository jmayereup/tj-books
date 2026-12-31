import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  Languages,
  Link2,
  Lock,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AI_MODELS,
  DEFAULT_CONVERSION_GLOSSARY_MODEL,
} from '../../constants/models';
import type { ImportTextConfig } from '../../hooks/useStoryGeneration';
import type { IUser } from '../../services/types';
import {
  CEFR_LEVELS,
  type Story,
  SUPPORTED_LANGUAGES,
  WRITING_TYPE_GENRES,
} from '../../types';
import { extractClipboardText } from '../../utils/clipboardText';
import { formatEditionBadge } from '../../utils/editionUtils';
import { PARAGRAPH_SPLIT_REGEX, stripMarkdown } from '../../utils/markdown';
import { getModelThinkingSupport } from '../../utils/modelUtils';
import { getRecommendedWordCount } from '../../utils/storyEstimation';
import {
  MAX_IMPORT_CHAPTERS,
  MAX_IMPORT_CHARS,
  MAX_IMPORT_WORDS,
  type SplitStrategy,
  splitTextIntoChapters,
} from '../../utils/textChapterSplitter';
import StoryBookCover from '../library/StoryBookCover';
import CefrLevelSelector from './CefrLevelSelector';
import LanguageSelector from './LanguageSelector';
import LinkExistingBookModal from './LinkExistingBookModal';
import ModelSettingsCard from './ModelSettingsCard';
import { getCefrBadgeStyle } from './storyConfigConstants';

const AS_IS_CEFR_OPTIONS = ['auto', 'A1', 'A2', 'B1', 'B2', 'C1'];

interface ImportTextFormProps {
  sourceLanguage: string;
  onSourceLanguageChange: (langCode: string) => void;
  sortedLanguages: typeof SUPPORTED_LANGUAGES;
  genre: string;
  onGenreChange: (genre: string) => void;
  selectedModel: string;
  onModelSelectChange: (modelId: string) => void;
  selectedCoverModel: string;
  onCoverModelSelectChange: (coverModelId: string) => void;
  thinkingOption: string;
  onThinkingOptionChange: (opt: string) => void;
  temperature: number;
  onTemperatureChange: (temp: number) => void;
  translationTargetLanguage: string | null;
  onTranslationTargetLanguageChange: (lang: string) => void;
  isByokActive: boolean;
  isAdmin: boolean;
  currentUser: IUser | null;
  hasCreationAccess: boolean;
  isLoading: boolean;
  onShowDefaultModelInfo: () => void;
  onLogin?: (mode?: 'signin' | 'signup') => void;
  stories?: Story[];
  lockedLinkedStory?: Story | null;
  privateStoriesLoading?: boolean;
  onRefreshPrivateStories?: () => void;
  onSubmit: (config: ImportTextConfig) => void;
}

export default function ImportTextForm({
  sourceLanguage,
  onSourceLanguageChange,
  sortedLanguages,
  genre,
  onGenreChange,
  selectedModel,
  onModelSelectChange,
  selectedCoverModel,
  onCoverModelSelectChange,
  thinkingOption,
  onThinkingOptionChange,
  temperature,
  onTemperatureChange,
  translationTargetLanguage,
  onTranslationTargetLanguageChange,
  isByokActive,
  isAdmin,
  currentUser,
  hasCreationAccess,
  isLoading,
  onShowDefaultModelInfo,
  onLogin,
  stories = [],
  lockedLinkedStory = null,
  privateStoriesLoading,
  onRefreshPrivateStories,
  onSubmit,
}: ImportTextFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [rawText, setRawText] = useState('');
  const [bookTitle, setBookTitle] = useState('');
  const [processingMode, setProcessingMode] = useState<'as_is' | 'adjust_cefr'>(
    'as_is',
  );
  const [asIsCefrLevel, setAsIsCefrLevel] = useState<string>('auto');
  const [targetCefrLevel, setTargetCefrLevel] = useState<string>('B1');
  const [alsoTranslate, setAlsoTranslate] = useState(false);
  const [targetLangCode, setTargetLangCode] = useState<string>(() => {
    return sourceLanguage === 'en' ? 'es' : 'en';
  });
  const [isSourceLangCollapsed, setIsSourceLangCollapsed] = useState(true);
  const [isTargetLangCollapsed, setIsTargetLangCollapsed] = useState(true);
  const [pacingMode, setPacingMode] = useState<'original' | 'cefr'>('original');

  const [splitStrategy, setSplitStrategy] =
    useState<SplitStrategy>('auto_headings');
  const [targetWordsPerChapter, setTargetWordsPerChapter] = useState(500);
  const [targetChapterCount, setTargetChapterCount] = useState(5);
  const [showPreview, setShowPreview] = useState(true);
  const [titleOverrides, setTitleOverrides] = useState<Record<number, string>>(
    {},
  );

  // Glossary option: 'same' | 'none' | <language name>
  const [glossaryOption, setGlossaryOption] = useState<string>('same');
  // Default to PRIVATE (true) per user preference
  const [isPrivate, setIsPrivate] = useState(true);
  const [linkedStory, setLinkedStory] = useState<Story | null>(null);
  const [showLinkBookModal, setShowLinkBookModal] = useState(false);
  const [openSideBySideOnComplete, setOpenSideBySideOnComplete] =
    useState(true);
  const [formError, setFormError] = useState('');
  const effectiveLinkedStory = lockedLinkedStory ?? linkedStory;

  // Keep targetLangCode different from sourceLanguage when alsoTranslate toggles on
  useEffect(() => {
    if (alsoTranslate && targetLangCode === sourceLanguage) {
      const fallback =
        SUPPORTED_LANGUAGES.find((l) => l.code !== sourceLanguage)?.code ||
        'en';
      setTargetLangCode(fallback);
    }
  }, [alsoTranslate, sourceLanguage, targetLangCode]);

  const sourceLanguageName =
    SUPPORTED_LANGUAGES.find((l) => l.code === sourceLanguage)?.name ||
    'English';
  const effectiveTargetLangCode =
    processingMode === 'adjust_cefr' && alsoTranslate
      ? targetLangCode
      : sourceLanguage;
  const targetLanguageName =
    SUPPORTED_LANGUAGES.find((l) => l.code === effectiveTargetLangCode)?.name ||
    sourceLanguageName;

  const isBilingualTarget =
    processingMode === 'adjust_cefr' &&
    (targetCefrLevel === 'Pre-A1' || targetCefrLevel === 'A1');

  const splitResult = useMemo(() => {
    return splitTextIntoChapters(rawText, {
      strategy: splitStrategy,
      targetWordsPerChapter,
      targetChapterCount,
      language: sourceLanguage,
    });
  }, [
    rawText,
    splitStrategy,
    targetWordsPerChapter,
    targetChapterCount,
    sourceLanguage,
  ]);

  const avgChunkWords = useMemo(() => {
    if (splitResult.chapters.length === 0) return 450;
    return Math.max(
      100,
      Math.round(splitResult.totalWords / splitResult.chapters.length),
    );
  }, [splitResult]);

  const resolvedChapterLength =
    processingMode === 'adjust_cefr' && pacingMode === 'cefr'
      ? getRecommendedWordCount(targetCefrLevel)
      : avgChunkWords;

  const charCount = rawText.length;
  const isOverCharLimit = charCount > MAX_IMPORT_CHARS;
  const isOverWordLimit = splitResult.totalWords > MAX_IMPORT_WORDS;
  const isOverChapterLimit = splitResult.chapters.length > MAX_IMPORT_CHAPTERS;
  const linkedChaptersCount = effectiveLinkedStory
    ? (effectiveLinkedStory.chaptersCount ??
      effectiveLinkedStory.chapters?.length ??
      effectiveLinkedStory.totalChapters ??
      0)
    : 0;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError('File is too large. Please upload a text file under 2 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawText(content);
      setTitleOverrides({});
      setFormError('');
      if (!bookTitle.trim() && file.name) {
        const cleanedName = file.name
          .replace(/\.(txt|md|markdown)$/i, '')
          .trim();
        if (cleanedName) setBookTitle(cleanedName);
      }
    };
    reader.onerror = () => {
      setFormError('Failed to read the selected file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTextareaPaste = (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
  ) => {
    const rawPlain = e.clipboardData.getData('text/plain');
    const rawHtml = e.clipboardData.getData('text/html');
    const { text: processed, usedHtml } = extractClipboardText(
      rawPlain,
      rawHtml,
    );
    const normalizedRaw = rawPlain.replace(/\r\n/g, '\n');

    if (!usedHtml && processed === normalizedRaw) {
      return;
    }

    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart ?? rawText.length;
    const end = target.selectionEnd ?? rawText.length;
    const nextValue = rawText.slice(0, start) + processed + rawText.slice(end);
    setRawText(nextValue);
    if (formError) setFormError('');

    const nextCursor = start + processed.length;
    requestAnimationFrame(() => {
      target.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!rawText.trim() || splitResult.chapters.length === 0) {
      setFormError('Please paste or upload some text to import.');
      return;
    }
    if (isOverCharLimit) {
      setFormError(
        `Text exceeds ${MAX_IMPORT_CHARS.toLocaleString()} characters. Please split it into smaller books.`,
      );
      return;
    }
    if (isOverWordLimit) {
      setFormError(
        `Text exceeds ${MAX_IMPORT_WORDS.toLocaleString()} words. Please split it into smaller books.`,
      );
      return;
    }
    if (isOverChapterLimit) {
      setFormError(
        `Text produced more than ${MAX_IMPORT_CHAPTERS} chapters. Increase words per chapter or reduce chapter count.`,
      );
      return;
    }

    const preparedChapters = splitResult.chapters.map((ch) => {
      const override = titleOverrides[ch.chapterNumber];
      const finalTitle =
        override !== undefined ? override.trim() : ch.title.trim();
      const hasExplicitTitle =
        override !== undefined
          ? Boolean(override.trim())
          : ch.hasExplicitTitle && Boolean(ch.title.trim());
      return {
        chapterNumber: ch.chapterNumber,
        title: finalTitle,
        hasExplicitTitle,
        content: ch.content,
      };
    });

    let finalThinkingLevel: string | undefined;
    let finalThinkingBudget: number | undefined;
    const thinkingSupport = getModelThinkingSupport(selectedModel);
    if (thinkingSupport.type === 'simple') {
      if (thinkingOption !== 'disabled') {
        finalThinkingLevel = 'low';
        finalThinkingBudget = 2048;
      } else {
        finalThinkingLevel = 'disabled';
        finalThinkingBudget = 0;
      }
    } else if (thinkingSupport.type === 'level') {
      finalThinkingLevel = thinkingOption;
      finalThinkingBudget = thinkingOption !== 'disabled' ? 2048 : 0;
    } else if (thinkingSupport.type === 'budget') {
      if (thinkingOption === 'disabled') {
        finalThinkingBudget = 0;
        finalThinkingLevel = 'disabled';
      } else if (thinkingOption === 'low') {
        finalThinkingBudget = 2048;
        finalThinkingLevel = 'low';
      } else if (thinkingOption === 'medium') {
        finalThinkingBudget = 2048;
        finalThinkingLevel = 'medium';
      } else if (thinkingOption === 'high') {
        finalThinkingBudget = 4096;
        finalThinkingLevel = 'high';
      } else if (thinkingOption === 'dynamic') {
        finalThinkingBudget = -1;
      }
    }

    const currentModelObj = AI_MODELS.find((m) => m.id === selectedModel);
    const supportsTemp = currentModelObj?.supportsTemperature ?? true;
    const isThinkingActive = thinkingOption !== 'disabled';
    const finalTemperature =
      supportsTemp && !isThinkingActive ? temperature : undefined;

    const generateGlossary = isBilingualTarget
      ? false
      : glossaryOption !== 'none';
    const glossaryLanguage = !generateGlossary
      ? undefined
      : glossaryOption === 'same'
        ? targetLanguageName
        : glossaryOption;

    onSubmit({
      importProcessingMode: processingMode,
      sourceLanguage: sourceLanguageName,
      language: targetLanguageName,
      cefrLevel: processingMode === 'as_is' ? asIsCefrLevel : targetCefrLevel,
      autoDetectCefr: processingMode === 'as_is' && asIsCefrLevel === 'auto',
      genre,
      storyTitle:
        bookTitle.trim() || splitResult.detectedBookTitle || undefined,
      sourceChapters: preparedChapters,
      chapterLength: resolvedChapterLength,
      model: processingMode === 'as_is' ? undefined : selectedModel,
      coverModel: selectedCoverModel,
      generateGlossary,
      glossaryLanguage,
      glossaryModel: DEFAULT_CONVERSION_GLOSSARY_MODEL,
      thinkingLevel: finalThinkingLevel,
      thinkingBudget: finalThinkingBudget,
      temperature: finalTemperature,
      translationLanguage: isBilingualTarget
        ? translationTargetLanguage || 'English'
        : undefined,
      isPublic: !isPrivate,
      linkedStoryId: effectiveLinkedStory?.id,
      linkedEditionGroupId: effectiveLinkedStory
        ? effectiveLinkedStory.editionGroupId || effectiveLinkedStory.id
        : undefined,
      openSideBySideOnComplete: Boolean(
        effectiveLinkedStory && openSideBySideOnComplete,
      ),
    });
  };

  const submitLabel = () => {
    const chCount = splitResult.chapters.length;
    const chSuffix = chCount > 0 ? ` (${chCount} Ch)` : '';
    if (isLoading) return 'Starting Import...';
    if (processingMode === 'as_is') {
      return glossaryOption === 'none'
        ? `Import Text${chSuffix}`
        : `Import & Generate Glossary${chSuffix}`;
    }
    if (alsoTranslate) {
      return isBilingualTarget
        ? `Translate & Adapt to ${targetLanguageName} ${targetCefrLevel}${chSuffix}`
        : `Translate to ${targetLanguageName} ${targetCefrLevel}${chSuffix}`;
    }
    return isBilingualTarget
      ? `Adapt to ${targetCefrLevel} Bilingual${chSuffix}`
      : glossaryOption === 'none'
        ? `Adapt to ${targetCefrLevel}${chSuffix}`
        : `Adapt to ${targetCefrLevel} & Glossary${chSuffix}`;
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Processing Mode Toggle */}
      <div className="space-y-2">
        <span className="text-sm font-medium text-tj-text-main block">
          Processing Mode
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setProcessingMode('as_is')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
              processingMode === 'as_is'
                ? 'border-tj-primary bg-tj-primary-light dark:bg-tj-primary-light/10 ring-2 ring-tj-primary/20'
                : 'border-tj-border-main hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-tj-text-main">
              <FileText className="w-4 h-4 text-tj-primary shrink-0" />
              <span>Keep Text As Is</span>
            </div>
            <p className="text-[11px] text-tj-text-muted mt-1 leading-snug">
              Splits your exact text into chapters verbatim and adds a
              vocabulary glossary.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setProcessingMode('adjust_cefr')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
              processingMode === 'adjust_cefr'
                ? 'border-tj-primary bg-tj-primary-light dark:bg-tj-primary-light/10 ring-2 ring-tj-primary/20'
                : 'border-tj-border-main hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-tj-text-main">
              <Sparkles className="w-4 h-4 text-tj-primary shrink-0" />
              <span>Adjust to CEFR Level</span>
            </div>
            <p className="text-[11px] text-tj-text-muted mt-1 leading-snug">
              Rewrites (and optionally translates) each chapter to a target CEFR
              level with a glossary.
            </p>
          </button>
        </div>
      </div>

      {/* Source Text Input + File Upload */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="import-text-textarea"
            className="text-sm font-medium text-tj-text-main"
          >
            Full Text <span className="text-red-500">*</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 rounded-lg border border-tj-border-main bg-tj-bg-recessed hover:bg-tj-primary/10 hover:border-tj-primary/40 text-xs font-semibold text-tj-text-main flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-tj-primary" />
              <span>Upload .txt / .md</span>
            </button>
            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setTitleOverrides({});
                  setFormError('');
                }}
                className="px-2 py-1 rounded-lg border border-tj-border-main hover:bg-rose-500/10 hover:text-rose-600 text-xs text-tj-text-muted flex items-center gap-1 cursor-pointer transition-colors"
                title="Clear text"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        <textarea
          id="import-text-textarea"
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (formError) setFormError('');
          }}
          onPaste={handleTextareaPaste}
          rows={10}
          placeholder="Paste your story, article, or book text here. Headings like 'Chapter 1', '# Title', or '***' will be detected automatically."
          className="w-full p-3.5 rounded-xl border border-tj-border-main bg-tj-bg-card text-tj-text-main text-sm placeholder:text-tj-text-muted/50 focus:border-tj-primary focus:outline-none focus:ring-1 focus:ring-tj-primary resize-y font-sans leading-relaxed"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-tj-text-muted">
          <span
            className={
              isOverWordLimit || isOverCharLimit
                ? 'text-rose-600 dark:text-rose-400 font-bold'
                : ''
            }
          >
            {splitResult.totalWords.toLocaleString()} words ·{' '}
            {charCount.toLocaleString()} chars
          </span>
          <span>
            Max {MAX_IMPORT_WORDS.toLocaleString()} words /{' '}
            {MAX_IMPORT_CHAPTERS} chapters
          </span>
        </div>
      </div>

      {/* Optional Book Title */}
      <div className="space-y-1.5">
        <label
          htmlFor="import-book-title"
          className="text-sm font-medium text-tj-text-main block"
        >
          Book Title{' '}
          <span className="text-xs font-normal text-tj-text-muted">
            (Optional — AI will suggest one if left blank)
          </span>
        </label>
        <input
          id="import-book-title"
          type="text"
          value={bookTitle}
          onChange={(e) => setBookTitle(e.target.value)}
          placeholder={
            splitResult.detectedBookTitle ||
            effectiveLinkedStory?.title ||
            'e.g., The Old Man and the Sea'
          }
          className="w-full px-3.5 py-2.5 rounded-xl border border-tj-border-main bg-tj-bg-card text-tj-text-main text-sm focus:border-tj-primary focus:outline-none focus:ring-1 focus:ring-tj-primary"
        />
      </div>

      {/* Link to Existing Book (Optional) */}
      <div className="space-y-2">
        <span className="text-sm font-medium text-tj-text-main block">
          {lockedLinkedStory
            ? 'Linked Book for Side-by-Side Reading'
            : (
              <>
                Link to Existing Book{' '}
                <span className="text-xs font-normal text-tj-text-muted">
                  (Optional)
                </span>
              </>
            )}
        </span>
        {lockedLinkedStory ? (
          <div className="p-3.5 rounded-2xl border border-tj-primary/30 bg-tj-primary-light/30 dark:bg-tj-primary-light/10 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <div className="p-1.5 rounded-lg bg-tj-bg-card border border-tj-border-main text-tj-primary shrink-0 mt-0.5">
                <Link2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-tj-text-main leading-relaxed">
                  This import will be linked to{' '}
                  <strong className="font-serif">
                    “{lockedLinkedStory.title}”
                  </strong>{' '}
                  for side-by-side reading.
                </p>
                <p className="text-[11px] font-mono text-tj-text-muted mt-0.5">
                  {formatEditionBadge(lockedLinkedStory)} ·{' '}
                  {linkedChaptersCount}/{lockedLinkedStory.totalChapters} ch
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-tj-text-main cursor-pointer select-none pt-1 border-t border-tj-border-main/50">
              <input
                type="checkbox"
                checked={openSideBySideOnComplete}
                onChange={(e) => setOpenSideBySideOnComplete(e.target.checked)}
                className="rounded border-tj-border-main accent-tj-primary cursor-pointer"
              />
              <span>Open side-by-side when import is ready</span>
            </label>
          </div>
        ) : !linkedStory ? (
          <div className="p-3.5 rounded-2xl border border-tj-border-main bg-tj-bg-recessed/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-tj-bg-card border border-tj-border-main text-tj-primary shrink-0">
                <Link2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-tj-text-main">
                  Link for Side-by-Side Reading
                </p>
                <p className="text-[11px] text-tj-text-muted mt-0.5 leading-snug">
                  Link this import to an existing book so you can read them side
                  by side with synced chapters.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (currentUser) {
                  onRefreshPrivateStories?.();
                }
                setShowLinkBookModal(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-tj-border-main bg-tj-bg-card hover:bg-tj-primary/10 hover:border-tj-primary/40 text-xs font-semibold text-tj-text-main shrink-0 cursor-pointer transition-colors"
            >
              Choose Book…
            </button>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl border border-tj-primary/30 bg-tj-primary-light/30 dark:bg-tj-primary-light/10 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-14 rounded-md overflow-hidden shrink-0 border border-tj-border-main bg-tj-bg-recessed">
                <StoryBookCover story={linkedStory} size="compact" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-serif font-bold text-tj-text-main truncate max-w-full">
                    {linkedStory.title}
                  </p>
                  {linkedStory.isPublic === false && (
                    <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                      <Lock className="w-2.5 h-2.5" />
                      Private
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-tj-text-muted">
                  <span className="px-1.5 py-0.5 rounded bg-tj-bg-card border border-tj-border-main text-tj-text-main font-semibold">
                    {formatEditionBadge(linkedStory)}
                  </span>
                  <span>
                    {linkedChaptersCount}/{linkedStory.totalChapters} ch
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (currentUser) {
                      onRefreshPrivateStories?.();
                    }
                    setShowLinkBookModal(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-tj-bg-recessed text-xs font-semibold text-tj-text-main cursor-pointer transition-colors"
                >
                  Change
                </button>
                <button
                  type="button"
                  onClick={() => setLinkedStory(null)}
                  className="p-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-rose-500/10 hover:text-rose-600 text-tj-text-muted cursor-pointer transition-colors"
                  title="Unlink book"
                  aria-label="Unlink book"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-tj-text-main cursor-pointer select-none pt-1 border-t border-tj-border-main/50">
              <input
                type="checkbox"
                checked={openSideBySideOnComplete}
                onChange={(e) => setOpenSideBySideOnComplete(e.target.checked)}
                className="rounded border-tj-border-main accent-tj-primary cursor-pointer"
              />
              <span>Open side-by-side when import is ready</span>
            </label>
          </div>
        )}
      </div>

      {/* Source Language Selector */}
      <LanguageSelector
        selectedLanguage={sourceLanguage}
        onLanguageChange={onSourceLanguageChange}
        sortedLanguages={sortedLanguages}
        isCollapsed={isSourceLangCollapsed}
        onToggleCollapsed={setIsSourceLangCollapsed}
        label={
          processingMode === 'adjust_cefr' && alsoTranslate
            ? 'Source Text Language'
            : 'Text Language'
        }
      />

      {/* One-Step Translate Option (Adjust to CEFR mode only) */}
      {processingMode === 'adjust_cefr' && (
        <div className="p-3.5 rounded-2xl bg-tj-bg-recessed/50 border border-tj-border-main space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
            <div className="flex items-center gap-2.5">
              <Languages className="w-4 h-4 text-tj-primary shrink-0" />
              <div>
                <span className="text-xs font-semibold text-tj-text-main block">
                  Also translate to another language
                </span>
                <span className="text-[11px] text-tj-text-muted block">
                  Translate and adapt to your chosen CEFR level in one step.
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={alsoTranslate}
              onChange={(e) => setAlsoTranslate(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-tj-primary shrink-0 relative" />
          </label>

          {alsoTranslate && (
            <LanguageSelector
              selectedLanguage={targetLangCode}
              onLanguageChange={setTargetLangCode}
              sortedLanguages={sortedLanguages}
              isCollapsed={isTargetLangCollapsed}
              onToggleCollapsed={setIsTargetLangCollapsed}
              label="Target Book Language"
            />
          )}
        </div>
      )}

      {/* CEFR Level Section */}
      {processingMode === 'as_is' ? (
        <div className="space-y-2.5">
          <span className="text-sm font-medium text-tj-text-main block">
            CEFR Level Tag
          </span>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {AS_IS_CEFR_OPTIONS.map((lvl) => {
              const isSelected = asIsCefrLevel === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setAsIsCefrLevel(lvl)}
                  className={`p-2.5 border rounded-xl text-center transition-all cursor-pointer font-mono font-bold text-xs tracking-wide ${
                    isSelected
                      ? lvl === 'auto'
                        ? 'border-tj-primary bg-tj-primary text-tj-bg-main ring-2 ring-tj-primary/20'
                        : `${getCefrBadgeStyle(lvl)} border-tj-primary ring-2 ring-tj-primary/20`
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-tj-bg-card text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {lvl === 'auto' ? 'Auto' : lvl}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-tj-text-muted leading-relaxed">
            {asIsCefrLevel === 'auto'
              ? 'AI will estimate the CEFR difficulty for library tagging and glossary selection. Your text wording will not be changed.'
              : `${CEFR_LEVELS.find((l) => l.code === asIsCefrLevel)?.name || asIsCefrLevel} — used for library tagging and glossary difficulty. Your text wording will not be changed.`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <CefrLevelSelector
            cefrLevel={targetCefrLevel}
            onLevelChange={setTargetCefrLevel}
            language={effectiveTargetLangCode}
            translationTargetLanguage={translationTargetLanguage}
            onTranslationTargetLanguageChange={
              onTranslationTargetLanguageChange
            }
          />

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
                <div className="text-xs font-bold">
                  Match source chunk length
                </div>
                <div className="text-[11px] text-tj-text-muted mt-0.5">
                  ~{avgChunkWords} words / chapter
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
        </div>
      )}

      {/* Chapter Splitting Controls & Live Preview */}
      <div className="p-4 rounded-2xl bg-tj-bg-recessed/50 border border-tj-border-main space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-tj-text-main">
            Chapter Splitting
          </span>
          {rawText.trim() && (
            <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-tj-primary/10 text-tj-primary">
              {splitResult.chapters.length} chapter
              {splitResult.chapters.length === 1 ? '' : 's'} · ~{avgChunkWords}{' '}
              words/ch
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'auto_headings', label: 'Detect Headings' },
              { id: 'word_count', label: 'By Word Count' },
              { id: 'chapter_count', label: 'By Chapter Count' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setSplitStrategy(opt.id);
                setTitleOverrides({});
              }}
              className={`py-2 px-2.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                splitStrategy === opt.id
                  ? 'border-tj-primary bg-tj-primary text-tj-bg-main shadow-xs'
                  : 'border-tj-border-main bg-tj-bg-card text-tj-text-muted hover:text-tj-text-main'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {splitStrategy === 'auto_headings' &&
          rawText.trim() &&
          splitResult.detectedHeadingsCount < 2 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              No chapter headings detected — falling back to ~
              {targetWordsPerChapter} words per chapter.
            </p>
          )}

        {effectiveLinkedStory &&
          rawText.trim() &&
          linkedChaptersCount > 0 &&
          splitResult.chapters.length !== linkedChaptersCount && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-tj-bg-card border border-tj-border-main text-[11px]">
              <span className="text-tj-text-muted">
                Linked book has{' '}
                <strong className="text-tj-text-main">
                  {linkedChaptersCount} chapter
                  {linkedChaptersCount === 1 ? '' : 's'}
                </strong>{' '}
                (this import currently splits into{' '}
                {splitResult.chapters.length}).
              </span>
              {linkedChaptersCount <= MAX_IMPORT_CHAPTERS && (
                <button
                  type="button"
                  onClick={() => {
                    setSplitStrategy('chapter_count');
                    setTargetChapterCount(linkedChaptersCount);
                    setTitleOverrides({});
                  }}
                  className="px-2.5 py-1 rounded-lg bg-tj-primary/10 hover:bg-tj-primary/20 text-tj-primary font-semibold cursor-pointer transition-colors shrink-0"
                >
                  Match {linkedChaptersCount} chapters
                </button>
              )}
            </div>
          )}

        {(splitStrategy === 'word_count' ||
          (splitStrategy === 'auto_headings' &&
            splitResult.usedStrategy === 'word_count')) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="import-words-slider"
                className="font-medium text-tj-text-main"
              >
                Target words per chapter
              </label>
              <span className="font-mono font-bold text-tj-primary">
                {targetWordsPerChapter} words
              </span>
            </div>
            <input
              id="import-words-slider"
              type="range"
              min={200}
              max={1500}
              step={50}
              value={targetWordsPerChapter}
              onChange={(e) => {
                setTargetWordsPerChapter(Number(e.target.value));
                setTitleOverrides({});
              }}
              className="w-full accent-tj-primary cursor-pointer"
            />
          </div>
        )}

        {splitStrategy === 'chapter_count' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="import-chapters-slider"
                className="font-medium text-tj-text-main"
              >
                Target number of chapters
              </label>
              <span className="font-mono font-bold text-tj-primary">
                {targetChapterCount} chapter
                {targetChapterCount === 1 ? '' : 's'}
              </span>
            </div>
            <input
              id="import-chapters-slider"
              type="range"
              min={1}
              max={MAX_IMPORT_CHAPTERS}
              step={1}
              value={targetChapterCount}
              onChange={(e) => {
                setTargetChapterCount(Number(e.target.value));
                setTitleOverrides({});
              }}
              className="w-full accent-tj-primary cursor-pointer"
            />
          </div>
        )}

        {/* Live Chapter Preview */}
        {splitResult.chapters.length > 0 && (
          <div className="pt-1 border-t border-tj-border-main/60">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="w-full flex items-center justify-between py-1 text-xs font-semibold text-tj-text-main cursor-pointer"
            >
              <span>Preview Chapters ({splitResult.chapters.length})</span>
              {showPreview ? (
                <ChevronUp className="w-4 h-4 text-tj-text-muted" />
              ) : (
                <ChevronDown className="w-4 h-4 text-tj-text-muted" />
              )}
            </button>

            {showPreview && (
              <div className="mt-2 max-h-60 overflow-y-auto space-y-2 pr-1">
                {splitResult.chapters.map((ch) => {
                  const titleValue =
                    titleOverrides[ch.chapterNumber] !== undefined
                      ? titleOverrides[ch.chapterNumber]
                      : ch.title;
                  const plainSnippet = stripMarkdown(ch.content)
                    .replace(/\s+/g, ' ')
                    .trim();
                  const snippet = plainSnippet.slice(0, 110);
                  const paraCount = ch.content
                    .split(PARAGRAPH_SPLIT_REGEX)
                    .filter((p) => p.trim().length > 0).length;
                  return (
                    <div
                      key={ch.chapterNumber}
                      className="p-2.5 rounded-xl bg-tj-bg-card border border-tj-border-main space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-tj-bg-recessed text-tj-text-muted shrink-0">
                          Ch {ch.chapterNumber}
                        </span>
                        <input
                          type="text"
                          value={titleValue}
                          onChange={(e) =>
                            setTitleOverrides((prev) => ({
                              ...prev,
                              [ch.chapterNumber]: e.target.value,
                            }))
                          }
                          placeholder="Auto-generate title"
                          className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-tj-border-main bg-tj-bg-recessed/50 text-xs text-tj-text-main focus:border-tj-primary focus:outline-none"
                        />
                        <span
                          className="text-[10px] font-mono text-tj-text-muted shrink-0"
                          title={`${paraCount} paragraph${paraCount === 1 ? '' : 's'}`}
                        >
                          {ch.wordCount}w · {paraCount}¶
                        </span>
                      </div>
                      <p className="text-[11px] text-tj-text-muted truncate">
                        {snippet}
                        {plainSnippet.length > 110 ? '…' : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Genre Selector */}
      <div className="space-y-1.5">
        <label
          htmlFor="import-genre-select"
          className="text-sm font-medium text-tj-text-main block"
        >
          Genre / Category
        </label>
        <select
          id="import-genre-select"
          value={genre}
          onChange={(e) => onGenreChange(e.target.value)}
          className="w-full p-2.5 rounded-xl border border-tj-border-main bg-tj-bg-card text-tj-text-main text-sm focus:border-tj-primary focus:outline-none cursor-pointer"
        >
          <optgroup label="Narrative / Fiction">
            {WRITING_TYPE_GENRES.narrative.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Expository / Non-Fiction">
            {WRITING_TYPE_GENRES.expository.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Analytical">
            {WRITING_TYPE_GENRES.analytical.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Descriptive">
            {WRITING_TYPE_GENRES.descriptive.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* Glossary Language Selector (hidden for bilingual Pre-A1 / A1 adaptations) */}
      {!isBilingualTarget && (
        <div className="space-y-1.5">
          <label
            htmlFor="import-glossary-select"
            className="text-sm font-medium text-tj-text-main block"
          >
            Vocabulary Glossary
          </label>
          <select
            id="import-glossary-select"
            value={glossaryOption}
            onChange={(e) => setGlossaryOption(e.target.value)}
            className="w-full p-2.5 rounded-xl border border-tj-border-main bg-tj-bg-card text-tj-text-main text-sm focus:border-tj-primary focus:outline-none cursor-pointer"
          >
            <option value="same">
              Same as book ({targetLanguageName}) — Monolingual definitions
            </option>
            {translationTargetLanguage &&
              translationTargetLanguage.toLowerCase() !==
                targetLanguageName.toLowerCase() && (
                <option value={translationTargetLanguage}>
                  {translationTargetLanguage} (Your translation language)
                </option>
              )}
            <option value="none">Skip glossary generation</option>
            <optgroup label="Glossary definition language">
              {sortedLanguages.map((lang) => (
                <option key={lang.code} value={lang.name}>
                  {lang.flag} {lang.name}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      )}

      {/* Model & Cover Settings */}
      <ModelSettingsCard
        selectedModel={selectedModel}
        onModelSelectChange={onModelSelectChange}
        selectedCoverModel={selectedCoverModel}
        onCoverModelSelectChange={onCoverModelSelectChange}
        thinkingOption={thinkingOption}
        onThinkingOptionChange={onThinkingOptionChange}
        temperature={temperature}
        onTemperatureChange={onTemperatureChange}
        isByokActive={isByokActive}
        isAdmin={isAdmin}
        currentUser={currentUser}
        onShowDefaultModelInfo={onShowDefaultModelInfo}
        onLogin={onLogin}
        lockedWritingModelLabel={
          processingMode === 'as_is' ? 'Imported Text' : undefined
        }
      />

      {/* Private Story Toggle (Default ON) */}
      <div className="flex items-center justify-between p-4 rounded-xl border border-tj-border-main bg-tj-bg-recessed/50">
        <div>
          <label
            htmlFor="import-private-toggle"
            className="text-sm font-semibold text-tj-text-main flex items-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4 text-tj-primary" />
            Private Story
          </label>
          <p className="text-[11px] text-tj-text-muted mt-0.5 leading-snug">
            Recommended for imported texts. Copyrighted or explicit material is
            automatically kept private.
          </p>
        </div>
        <button
          id="import-private-toggle"
          type="button"
          onClick={() => setIsPrivate((prev) => !prev)}
          aria-pressed={isPrivate}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
            isPrivate ? 'bg-tj-primary' : 'bg-slate-300 dark:bg-slate-600'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              isPrivate ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Inline Validation Error */}
      {formError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Submit Button */}
      <button
        type="submit"
        disabled={
          isLoading ||
          !hasCreationAccess ||
          !rawText.trim() ||
          splitResult.chapters.length === 0 ||
          isOverCharLimit ||
          isOverWordLimit ||
          isOverChapterLimit
        }
        className="w-full py-3.5 px-6 rounded-xl bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {processingMode === 'as_is' ? (
          <FileText className="w-4 h-4" />
        ) : (
          <Sparkles className="w-4 h-4" />
        )}
        <span>{submitLabel()}</span>
      </button>

      {!lockedLinkedStory && (
        <LinkExistingBookModal
          isOpen={showLinkBookModal}
          onClose={() => setShowLinkBookModal(false)}
          allStories={stories}
          currentUser={currentUser}
          selectedStoryId={linkedStory?.id ?? null}
          privateStoriesLoading={privateStoriesLoading}
          onRefreshPrivateStories={onRefreshPrivateStories}
          onSelectBook={(story) => setLinkedStory(story)}
        />
      )}
    </form>
  );
}
