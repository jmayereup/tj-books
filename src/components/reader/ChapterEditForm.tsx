import {
  AlertCircle,
  ChevronDown,
  X as CloseIcon,
  Loader2,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AI_MODELS, FRONTIER_LATEST_MODELS } from '../../constants/models';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
// Firestore import removed to operate in-memory
import {
  buildEditionKey,
  CEFR_LEVELS,
  type Chapter,
  type ChapterQuestions,
  GENRES,
  getLineHeightMultiplier,
  hasChapterQuestions,
  type Story,
  SUPPORTED_LANGUAGES,
  type VocabularyTerm,
  WRITING_TYPE_GENRES,
} from '../../types';
import { buildApiHeaders } from '../../utils/modelUtils';
import { canOverrideConversionDefaults } from '../../utils/permissionUtils';

interface ChapterEditFormProps {
  story: Story;
  activeChapter: Chapter;
  activeChapterIndex: number;
  fontSize: number;
  customOpenRouterKey?: string;
  onStoryUpdated?: (story: Story) => void;
  onSaveStory?: (story?: Story) => Promise<any>;
  onShowAlert?: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
  onClose: () => void;
}

export default function ChapterEditForm({
  story,
  activeChapter,
  activeChapterIndex,
  fontSize,
  customOpenRouterKey,
  onStoryUpdated,
  onSaveStory,
  onShowAlert,
  onClose,
}: ChapterEditFormProps) {
  const { currentUser } = useAuthStore();
  const [editStoryTitle, setEditStoryTitle] = useState<string>('');
  const [editStoryDescription, setEditStoryDescription] = useState<string>('');
  const [editCefrLevel, setEditCefrLevel] = useState<string>('A1');
  const [editGenre, setEditGenre] = useState<string>('adventure');
  const [editTitle, setEditTitle] = useState<string>('');
  const [editContent, setEditContent] = useState<string>('');
  const [editVocabulary, setEditVocabulary] = useState<VocabularyTerm[]>([]);
  const [editQuestions, setEditQuestions] = useState<ChapterQuestions>({
    trueFalse: [],
    shortAnswer: [],
  });
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isGeneratingGlossary, setIsGeneratingGlossary] =
    useState<boolean>(false);
  const [glossaryError, setGlossaryError] = useState<string | null>(null);
  const [isGeneratingQuestions, setIsGeneratingQuestions] =
    useState<boolean>(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const { translationTargetLanguage, defaultStoryModel, readerLineSpacing } =
    useUIStore();
  const isThai = (story.language || '').toLowerCase().includes('thai');
  const editLineHeight = getLineHeightMultiplier(readerLineSpacing, isThai);
  const [selectedModel, setSelectedModel] = useState<string>(
    defaultStoryModel || '~deepseek/deepseek-flash-latest',
  );
  const isConvertedStory = Boolean(story.sourceStoryId);
  const canOverrideConvertedGlossary = canOverrideConversionDefaults(
    currentUser?.isAdmin === true,
    customOpenRouterKey,
  );
  const [selectedGlossaryLanguage, setSelectedGlossaryLanguage] =
    useState<string>(
      isConvertedStory
        ? story.language
        : translationTargetLanguage || 'English',
    );

  useEffect(() => {
    setSelectedGlossaryLanguage(
      isConvertedStory
        ? story.language
        : translationTargetLanguage || 'English',
    );
  }, [isConvertedStory, story.language, translationTargetLanguage]);

  useEffect(() => {
    if (customOpenRouterKey && defaultStoryModel) {
      setSelectedModel(defaultStoryModel);
    }
  }, [customOpenRouterKey, defaultStoryModel]);

  // Sync state if activeChapter changes
  useEffect(() => {
    setEditStoryTitle(story.title);
    setEditStoryDescription(story.description || '');
    setEditCefrLevel(story.cefrLevel || 'A1');
    setEditGenre(story.genre || 'adventure');
    setEditTitle(activeChapter.title);
    setEditContent(activeChapter.content);
    setEditVocabulary(activeChapter.vocabulary || []);
    setEditQuestions({
      trueFalse: (activeChapter.questions?.trueFalse || []).map((tf) => ({
        ...tf,
      })),
      shortAnswer: (activeChapter.questions?.shortAnswer || []).map((sa) => ({
        ...sa,
      })),
    });
    setQuestionsError(null);
  }, [activeChapter, story.title, story.description, story.cefrLevel, story.genre]);

  const isBilingualLevel =
    story.cefrLevel === 'Pre-A1' || story.cefrLevel === 'A1';

  const handleGenerateQuestionsFromContent = async (modelId?: string) => {
    if (!editContent.trim()) {
      if (onShowAlert) {
        onShowAlert(
          'Empty Content',
          'Please enter some chapter content first before generating questions.',
          'warning',
        );
      } else {
        alert('Please enter some chapter content first.');
      }
      return;
    }

    setIsGeneratingQuestions(true);
    setQuestionsError(null);
    try {
      const headers = buildApiHeaders(customOpenRouterKey);
      const activeModel =
        modelId ||
        useUIStore.getState().defaultGlossaryModel ||
        '~deepseek/deepseek-flash-latest';

      const response = await fetch('/api/stories/generate-questions', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterNumber: activeChapter.chapterNumber,
          title: editTitle.trim() || activeChapter.title,
          content: editContent.trim(),
          language: story.language,
          cefrLevel: story.cefrLevel,
          genre: story.genre,
          translationLanguage: isBilingualLevel
            ? story.translationLanguage ||
              useUIStore.getState().translationTargetLanguage ||
              'English'
            : undefined,
          model: activeModel,
          userId: currentUser?.uid,
          userEmail: currentUser?.email,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          errorData.error ||
            `Failed to generate questions (status ${response.status}).`,
        );
      }

      const data = await response.json();
      if (data.error) throw new Error(data.error);
      if (data.questions) {
        setEditQuestions({
          trueFalse: Array.isArray(data.questions.trueFalse)
            ? data.questions.trueFalse
            : [],
          shortAnswer: Array.isArray(data.questions.shortAnswer)
            ? data.questions.shortAnswer
            : [],
        });
        setQuestionsError(null);
      }
    } catch (err: any) {
      console.error(err);
      setQuestionsError(
        err.message || 'An error occurred while generating questions.',
      );
    } finally {
      setIsGeneratingQuestions(false);
    }
  };

  const handleGenerateGlossaryFromContent = async (
    modelId?: string,
    translationLang?: string,
  ) => {
    if (!editContent.trim()) {
      if (onShowAlert) {
        onShowAlert(
          'Empty Content',
          'Please enter some chapter content first before generating a glossary.',
          'warning',
        );
      } else {
        alert('Please enter some chapter content first.');
      }
      return;
    }

    setIsGeneratingGlossary(true);
    setGlossaryError(null);
    try {
      const headers = buildApiHeaders(customOpenRouterKey);

      const activeModel = modelId || selectedModel;

      const response = await fetch('/api/stories/generate-glossary', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          content: editContent.trim(),
          language: story.language,
          cefrLevel: story.cefrLevel,
          model: activeModel,
          userId: currentUser?.uid,
          userEmail: currentUser?.email,
          translationLanguage:
            isConvertedStory && !canOverrideConvertedGlossary
              ? story.language
              : translationLang ||
                (isConvertedStory
                  ? story.language
                  : story.translationLanguage ||
                    useUIStore.getState().translationTargetLanguage ||
                    'English'),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          errorData.error ||
            `Failed to generate glossary (status ${response.status}).`,
        );
      }

      const data = await response.json();
      if (data.vocabulary) {
        setEditVocabulary(data.vocabulary);
        setGlossaryError(null);
      }
    } catch (err: any) {
      console.error(err);
      setGlossaryError(
        err.message || 'An error occurred while generating the glossary.',
      );
    } finally {
      setIsGeneratingGlossary(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editStoryTitle.trim()) {
      if (onShowAlert) {
        onShowAlert(
          'Required Fields',
          'Story title cannot be empty.',
          'warning',
        );
      } else {
        alert('Story title cannot be empty.');
      }
      return;
    }
    if (!editTitle.trim() || !editContent.trim()) {
      if (onShowAlert) {
        onShowAlert(
          'Required Fields',
          'Title and content cannot be empty.',
          'warning',
        );
      } else {
        alert('Title and content cannot be empty.');
      }
      return;
    }

    setIsSaving(true);
    try {
      const cleanedTrueFalse = editQuestions.trueFalse
        .map((tf) => ({
          statement: tf.statement.trim(),
          answer: Boolean(tf.answer),
          ...(tf.explanation?.trim()
            ? { explanation: tf.explanation.trim() }
            : {}),
          ...(tf.translation?.trim()
            ? { translation: tf.translation.trim() }
            : {}),
        }))
        .filter((tf) => tf.statement.length > 0);
      const cleanedShortAnswer = editQuestions.shortAnswer
        .map((sa) => ({
          question: sa.question.trim(),
          suggestedAnswer: sa.suggestedAnswer.trim(),
          ...(sa.translation?.trim()
            ? { translation: sa.translation.trim() }
            : {}),
        }))
        .filter((sa) => sa.question.length > 0);
      const cleanedQuestions: ChapterQuestions = {
        trueFalse: cleanedTrueFalse,
        shortAnswer: cleanedShortAnswer,
      };

      const updatedChapter: Chapter = {
        ...activeChapter,
        title: editTitle.trim(),
        content: editContent.trim(),
        vocabulary: editVocabulary,
        questions: hasChapterQuestions(cleanedQuestions)
          ? cleanedQuestions
          : undefined,
      };
      const updatedChapters = story.chapters ? [...story.chapters] : [];
      updatedChapters[activeChapterIndex] = updatedChapter;

      const updatedStory: Story = {
        ...story,
        title: editStoryTitle.trim(),
        description: editStoryDescription.trim(),
        cefrLevel: editCefrLevel,
        genre: editGenre,
        chapters: updatedChapters,
        isUnsaved: false,
      };
      if (
        story.editionGroupId &&
        story.editionKey &&
        editCefrLevel !== story.cefrLevel
      ) {
        updatedStory.editionKey = buildEditionKey(
          story.editionGroupId,
          story.language,
          editCefrLevel,
          story.translationLanguage,
        );
      }

      if (onStoryUpdated) {
        onStoryUpdated(updatedStory);
      }

      if (onSaveStory) {
        await onSaveStory(updatedStory);
      }

      onClose();
    } catch (err: any) {
      console.error('Failed to save chapter edits:', err);
      if (onShowAlert) {
        onShowAlert(
          'Save Failed',
          `Failed to save changes: ${err.message}`,
          'error',
        );
      } else {
        alert(`Failed to save changes: ${err.message}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 select-text mb-6 font-sans">
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted mb-1.5">
          Overall Story Title
        </label>
        <input
          type="text"
          value={editStoryTitle}
          onChange={(e) => setEditStoryTitle(e.target.value)}
          className="w-full text-lg font-medium bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-1.5 font-serif"
          placeholder="Story Title"
        />
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted mb-1.5">
          Overall Story Description
        </label>
        <textarea
          value={editStoryDescription}
          onChange={(e) => setEditStoryDescription(e.target.value)}
          rows={3}
          className="w-full text-sm bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-1.5 font-sans resize-y leading-relaxed"
          placeholder="Story Description"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="chapter-edit-cefr"
            className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
          >
            CEFR Level
          </label>
          <select
            id="chapter-edit-cefr"
            value={editCefrLevel}
            onChange={(e) => setEditCefrLevel(e.target.value)}
            className="w-full text-xs font-semibold px-3 py-2 bg-tj-bg-recessed border border-tj-border-main rounded-lg text-tj-text-main focus:border-tj-primary focus:outline-none cursor-pointer"
          >
            {CEFR_LEVELS.map((lvl) => (
              <option key={lvl.code} value={lvl.code}>
                {lvl.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="chapter-edit-genre"
            className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
          >
            Category / Genre
          </label>
          <select
            id="chapter-edit-genre"
            value={editGenre}
            onChange={(e) => setEditGenre(e.target.value)}
            className="w-full text-xs font-semibold px-3 py-2 bg-tj-bg-recessed border border-tj-border-main rounded-lg text-tj-text-main focus:border-tj-primary focus:outline-none cursor-pointer"
          >
            {editGenre && !GENRES.some((g) => g.id === editGenre) && (
              <option value={editGenre}>{editGenre}</option>
            )}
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
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted mb-1.5">
          Chapter Title
        </label>
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="w-full text-lg font-medium bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-1.5 font-serif"
          placeholder="Chapter Title"
        />
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted mb-1.5">
          Chapter Content
        </label>
        <textarea
          value={editContent}
          onChange={(e) => setEditContent(e.target.value)}
          rows={12}
          style={{ fontSize: `${fontSize}px`, lineHeight: editLineHeight }}
          className={`w-full p-2 bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all resize-y font-serif`}
          placeholder="Chapter narrative content..."
        />
      </div>

      {/* Glossary Editor inside Chapter editing */}
      <div className="pt-4 border-t border-tj-border-main space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-sans">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted">
            Chapter Glossary Review ({editVocabulary.length} terms)
          </label>
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                value={selectedGlossaryLanguage}
                disabled={isConvertedStory && !canOverrideConvertedGlossary}
                title={
                  isConvertedStory && !canOverrideConvertedGlossary
                    ? 'Only Admin or BYOK users can override glossary language for converted books'
                    : undefined
                }
                onChange={(e) => setSelectedGlossaryLanguage(e.target.value)}
                className="pl-2 pr-7 py-1.5 bg-white dark:bg-slate-900 border border-tj-border-main rounded text-xs font-semibold text-tj-text-main focus:outline-none focus:ring-1 focus:ring-tj-primary cursor-pointer appearance-none disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.name}>
                    {lang.flag} {lang.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-tj-text-muted pointer-events-none" />
            </div>
            <button
              type="button"
              disabled={isGeneratingGlossary}
              onClick={() =>
                handleGenerateGlossaryFromContent(
                  undefined,
                  selectedGlossaryLanguage,
                )
              }
              className="flex items-center gap-1.5 px-3 py-1.5 bg-tj-primary-light hover:bg-tj-primary-border text-tj-primary font-semibold rounded text-xs cursor-pointer border border-tj-border-main transition-all disabled:opacity-50"
            >
              {isGeneratingGlossary ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating Glossary...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {editVocabulary.length > 0
                      ? 'Regenerate Glossary'
                      : 'Generate Glossary with AI'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {glossaryError && (
          <div className="p-3.5 bg-rose-50 dark:bg-rose-955/20 border border-rose-200 dark:border-rose-900/30 rounded-xl space-y-3 font-sans">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  Glossary Generation Failed
                </p>
                <p className="text-[10px] text-tj-text-muted mt-0.5 leading-relaxed">
                  {glossaryError}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-rose-100 dark:border-rose-900/20">
              <div className="flex-1 space-y-1">
                <select
                  value={selectedModel}
                  disabled={!!customOpenRouterKey}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-tj-border-main bg-tj-bg-recessed text-tj-text-main focus:outline-none cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  {customOpenRouterKey && (
                    <option value={selectedModel}>
                      {FRONTIER_LATEST_MODELS.find(
                        (m) => m.id === selectedModel,
                      )?.name ||
                        AI_MODELS.find((m) => m.id === selectedModel)?.name ||
                        selectedModel}{' '}
                      (BYOK Default Model)
                    </option>
                  )}
                  <option value="~deepseek/deepseek-flash-latest">
                    DeepSeek Flash Latest
                  </option>
                  <option value="nousresearch/hermes-3-llama-3.1-405b">
                    Hermes 3 405B
                  </option>
                </select>
                {customOpenRouterKey && (
                  <p className="text-[10px] text-tj-text-muted">
                    🔒 Model locked to custom default model set in Settings.
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isGeneratingGlossary}
                onClick={() =>
                  handleGenerateGlossaryFromContent(
                    selectedModel,
                    selectedGlossaryLanguage,
                  )
                }
                className="px-4 py-2 bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-xs font-bold rounded-lg cursor-pointer transition-all disabled:opacity-50 shrink-0 border-0 flex items-center justify-center gap-1.5"
              >
                {isGeneratingGlossary && (
                  <Loader2 className="w-3 h-3 animate-spin" />
                )}
                <span>Retry with Selected Model</span>
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[300px] overflow-y-auto p-1 border border-tj-border-main rounded bg-tj-bg-main/50">
          {editVocabulary.map((vocab, index) => (
            <div
              key={index}
              className="p-3 rounded border border-tj-border-main bg-tj-bg-card space-y-2 relative group"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1">
                  <input
                    type="text"
                    value={vocab.word}
                    onChange={(e) => {
                      const updated = [...editVocabulary];
                      updated[index] = {
                        ...vocab,
                        word: e.target.value,
                      };
                      setEditVocabulary(updated);
                    }}
                    className="w-full text-xs bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-0.5"
                    placeholder="Word"
                  />
                </div>
                <div className="w-full sm:w-24">
                  <input
                    type="text"
                    value={vocab.partOfSpeech}
                    onChange={(e) => {
                      const updated = [...editVocabulary];
                      updated[index] = {
                        ...vocab,
                        partOfSpeech: e.target.value,
                      };
                      setEditVocabulary(updated);
                    }}
                    className="w-full text-xs bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-0.5"
                    placeholder="POS (Noun, etc.)"
                  />
                </div>
                <div className="flex-1">
                  <input
                    type="text"
                    value={vocab.transliteration || ''}
                    onChange={(e) => {
                      const updated = [...editVocabulary];
                      updated[index] = {
                        ...vocab,
                        transliteration: e.target.value,
                      };
                      setEditVocabulary(updated);
                    }}
                    className="w-full text-xs bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-0.5"
                    placeholder="Transliteration / Pronunciation"
                  />
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={vocab.definition}
                  onChange={(e) => {
                    const updated = [...editVocabulary];
                    updated[index] = {
                      ...vocab,
                      definition: e.target.value,
                    };
                    setEditVocabulary(updated);
                  }}
                  className="w-full text-xs bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all px-1 py-0.5"
                  placeholder="English Definition"
                />
              </div>

              <div>
                <textarea
                  value={vocab.contextSentence}
                  onChange={(e) => {
                    const updated = [...editVocabulary];
                    updated[index] = {
                      ...vocab,
                      contextSentence: e.target.value,
                    };
                    setEditVocabulary(updated);
                  }}
                  rows={2}
                  className="w-full text-[10px] bg-transparent border border-transparent border-b-tj-border-main focus:border-tj-primary focus:rounded focus:outline-none focus:ring-0 transition-all p-1 resize-none leading-tight"
                  placeholder="Context Sentence"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditVocabulary(
                    editVocabulary.filter((_, i) => i !== index),
                  );
                }}
                className="absolute top-1.5 right-1.5 p-1 text-tj-error hover:bg-tj-error-light rounded transition-colors cursor-pointer"
                title="Delete term"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}

          {editVocabulary.length === 0 && (
            <div className="col-span-full py-6 text-center text-xs text-tj-text-muted">
              No glossary terms. Click generate above or add one manually below.
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditVocabulary([
              ...editVocabulary,
              {
                word: '',
                partOfSpeech: 'Noun',
                definition: '',
                contextSentence: '',
                transliteration: '',
              },
            ]);
          }}
          className="w-full py-2 border border-dashed border-tj-border-main hover:bg-tj-primary-light text-tj-text-muted text-xs font-semibold rounded transition-all cursor-pointer bg-transparent"
        >
          + Add Glossary Term
        </button>
      </div>

      {/* Comprehension Questions Editor inside Chapter editing */}
      <div className="pt-4 border-t border-tj-border-main space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-sans">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-tj-text-muted">
            Chapter Comprehension Questions ({editQuestions.trueFalse.length}{' '}
            T/F, {editQuestions.shortAnswer.length} SA)
          </label>
          <button
            type="button"
            disabled={isGeneratingQuestions}
            onClick={() => handleGenerateQuestionsFromContent()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-tj-primary-light hover:bg-tj-primary-border text-tj-primary font-semibold rounded text-xs cursor-pointer border border-tj-border-main transition-all disabled:opacity-50"
          >
            {isGeneratingQuestions ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating Questions...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {hasChapterQuestions(editQuestions)
                    ? 'Regenerate Questions'
                    : 'Generate Questions with AI'}
                </span>
              </>
            )}
          </button>
        </div>

        {questionsError && (
          <div className="p-3 bg-tj-error-light border border-tj-error/30 rounded-xl text-xs text-tj-error font-sans">
            {questionsError}
          </div>
        )}

        {/* True/False Items */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-tj-text-muted">
              True or False
            </span>
            <button
              type="button"
              onClick={() =>
                setEditQuestions((prev) => ({
                  ...prev,
                  trueFalse: [
                    ...prev.trueFalse,
                    { statement: '', answer: true, explanation: '' },
                  ],
                }))
              }
              className="text-[11px] font-semibold text-tj-primary hover:underline bg-transparent border-0 cursor-pointer"
            >
              + Add True/False
            </button>
          </div>
          {editQuestions.trueFalse.map((tf, index) => (
            <div
              key={`edit-tf-${index}`}
              className="p-3 rounded-lg border border-tj-border-main bg-tj-bg-card space-y-2 relative"
            >
              <div className="flex flex-col sm:flex-row gap-2 pr-7">
                <input
                  type="text"
                  value={tf.statement}
                  onChange={(e) => {
                    const updated = [...editQuestions.trueFalse];
                    updated[index] = { ...tf, statement: e.target.value };
                    setEditQuestions((prev) => ({
                      ...prev,
                      trueFalse: updated,
                    }));
                  }}
                  className="flex-1 text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none"
                  placeholder="True/False statement..."
                />
                <select
                  value={tf.answer ? 'true' : 'false'}
                  onChange={(e) => {
                    const updated = [...editQuestions.trueFalse];
                    updated[index] = {
                      ...tf,
                      answer: e.target.value === 'true',
                    };
                    setEditQuestions((prev) => ({
                      ...prev,
                      trueFalse: updated,
                    }));
                  }}
                  className="w-full sm:w-28 text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none cursor-pointer"
                >
                  <option value="true">True</option>
                  <option value="false">False</option>
                </select>
              </div>
              <input
                type="text"
                value={tf.explanation || ''}
                onChange={(e) => {
                  const updated = [...editQuestions.trueFalse];
                  updated[index] = { ...tf, explanation: e.target.value };
                  setEditQuestions((prev) => ({
                    ...prev,
                    trueFalse: updated,
                  }));
                }}
                className="w-full text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none"
                placeholder="Brief explanation (optional)"
              />
              {isBilingualLevel && (
                <input
                  type="text"
                  value={tf.translation || ''}
                  onChange={(e) => {
                    const updated = [...editQuestions.trueFalse];
                    updated[index] = { ...tf, translation: e.target.value };
                    setEditQuestions((prev) => ({
                      ...prev,
                      trueFalse: updated,
                    }));
                  }}
                  className="w-full text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none"
                  placeholder="Translation (optional for Pre-A1 / A1)"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  setEditQuestions((prev) => ({
                    ...prev,
                    trueFalse: prev.trueFalse.filter((_, i) => i !== index),
                  }))
                }
                className="absolute top-2 right-2 p-1 text-tj-error hover:bg-tj-error-light rounded transition-colors cursor-pointer bg-transparent border-0"
                title="Delete True/False question"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Short Answer Items */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-tj-text-muted">
              Short Answer
            </span>
            <button
              type="button"
              onClick={() =>
                setEditQuestions((prev) => ({
                  ...prev,
                  shortAnswer: [
                    ...prev.shortAnswer,
                    { question: '', suggestedAnswer: '' },
                  ],
                }))
              }
              className="text-[11px] font-semibold text-tj-primary hover:underline bg-transparent border-0 cursor-pointer"
            >
              + Add Short Answer
            </button>
          </div>
          {editQuestions.shortAnswer.map((sa, index) => (
            <div
              key={`edit-sa-${index}`}
              className="p-3 rounded-lg border border-tj-border-main bg-tj-bg-card space-y-2 relative"
            >
              <div className="pr-7">
                <input
                  type="text"
                  value={sa.question}
                  onChange={(e) => {
                    const updated = [...editQuestions.shortAnswer];
                    updated[index] = { ...sa, question: e.target.value };
                    setEditQuestions((prev) => ({
                      ...prev,
                      shortAnswer: updated,
                    }));
                  }}
                  className="w-full text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none"
                  placeholder="Short answer question..."
                />
              </div>
              <textarea
                rows={2}
                value={sa.suggestedAnswer}
                onChange={(e) => {
                  const updated = [...editQuestions.shortAnswer];
                  updated[index] = { ...sa, suggestedAnswer: e.target.value };
                  setEditQuestions((prev) => ({
                    ...prev,
                    shortAnswer: updated,
                  }));
                }}
                className="w-full text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none resize-y"
                placeholder="Suggested answer..."
              />
              {isBilingualLevel && (
                <input
                  type="text"
                  value={sa.translation || ''}
                  onChange={(e) => {
                    const updated = [...editQuestions.shortAnswer];
                    updated[index] = { ...sa, translation: e.target.value };
                    setEditQuestions((prev) => ({
                      ...prev,
                      shortAnswer: updated,
                    }));
                  }}
                  className="w-full text-xs bg-tj-bg-recessed border border-tj-border-main rounded px-2 py-1.5 text-tj-text-main focus:border-tj-primary focus:outline-none"
                  placeholder="Translation (optional for Pre-A1 / A1)"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  setEditQuestions((prev) => ({
                    ...prev,
                    shortAnswer: prev.shortAnswer.filter((_, i) => i !== index),
                  }))
                }
                className="absolute top-2 right-2 p-1 text-tj-error hover:bg-tj-error-light rounded transition-colors cursor-pointer bg-transparent border-0"
                title="Delete short answer question"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {!hasChapterQuestions(editQuestions) && (
          <div className="py-4 text-center text-xs text-tj-text-muted border border-dashed border-tj-border-main rounded-lg">
            No comprehension questions. Click generate above or add one
            manually.
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 pt-4 border-t border-tj-border-main">
        <button
          disabled={isSaving}
          onClick={handleSaveEdit}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-tj-bg-main bg-tj-primary hover:bg-tj-primary-hover rounded shadow-none disabled:opacity-50 transition-all cursor-pointer border-0"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              <span>Save Changes</span>
            </>
          )}
        </button>

        <button
          disabled={isSaving}
          onClick={onClose}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-tj-text-muted hover:text-tj-text-main bg-tj-primary-light hover:bg-tj-primary-border border border-tj-border-main rounded transition-all cursor-pointer"
        >
          <CloseIcon className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>
      </div>
    </div>
  );
}
