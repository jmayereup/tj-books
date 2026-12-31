/**
 * useStoryGeneration — encapsulates all story generation state and handlers.
 *
 * Extracted from App.tsx to make the component smaller and keep generation
 * logic testable in isolation.
 *
 * Owns:
 *  - isGenerating / isAutoGenerating / generationLogs / generationStatus
 *  - abortControllerRef
 *  - handleInitiateStory
 *  - handleGenerateNextChapter
 *  - handleAutoGenerateRemaining
 *  - handleCancelGeneration
 *
 * Callers supply the ambient context the handlers need (current user, API keys,
 * permission flag) via the options object, plus callbacks for side-effects that
 * belong to the parent (navigating, updating selected story/chapter index).
 */

import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CONVERSION_COVER_MODEL,
  DEFAULT_CONVERSION_GLOSSARY_MODEL,
  getDefaultConversionConfig,
} from '../constants/models';
import { createStory, dbService } from '../services/db';
import { saveStory as saveStoryToOffline } from '../services/storage/offlineStorage';
import type { IUser } from '../services/types';
import { useUIStore } from '../store/uiStore';
import {
  type Chapter,
  type ChapterQuestions,
  type GenerationLimitData,
  hasChapterQuestions,
  type Story,
} from '../types';
import {
  calculateChapterCreditCost,
  calculateInitialCreditEstimate,
  calculateRemainingCreditCost,
  isFreeModel,
  REGENERATION_CREDIT_COST,
} from '../utils/creditCalculation';
import { fetchWithRetry, sleep } from '../utils/fetchWithRetry';
import {
  buildApiHeaders,
  getModelBaseName,
  resolveActionableModel,
} from '../utils/modelUtils';
import {
  canOverrideConversionDefaults,
  checkConversionPermission,
  checkGenerationPermission,
} from '../utils/permissionUtils';
import { buildStory, generatePocketBaseId } from '../utils/storyFactory';

// ---------------------------------------------------------------------------
// Public interface
// ---------------------------------------------------------------------------

export interface StoryConfig {
  storyId?: string;
  language: string;
  cefrLevel: string;
  genre: string;
  totalChapters: number;
  promptNotes: string;
  chapterLength: number;
  storyTitle?: string;
  outline?: string;
  description?: string;
  model?: string;
  coverModel?: string;
  thinkingLevel?: string;
  thinkingBudget?: number;
  temperature?: number;
  translationLanguage?: string;
  isPublic?: boolean;
  skipChapterGeneration?: boolean;
  copyrightFlag?: boolean;
  copyrightFlagReason?: string;
  sourceType?: 'native' | 'gemini_storybook' | 'external' | 'imported_text';
  sourceStoryId?: string;
  editionGroupId?: string;
}

export type ConvertStoryResult = 'started' | 'existing' | 'failed';

export interface ConvertBookConfig {
  language: string;
  cefrLevel: string;
  translationLanguage?: string;
  chapterLength?: number;
  model?: string;
  coverModel?: string;
  generateGlossary?: boolean;
  glossaryLanguage?: string;
  glossaryModel?: string;
  thinkingLevel?: string;
  thinkingBudget?: number;
  temperature?: number;
}

export interface ImportTextConfig {
  importProcessingMode: 'as_is' | 'adjust_cefr';
  sourceLanguage: string;
  language: string;
  cefrLevel: string; // 'auto' | 'Pre-A1' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1'
  autoDetectCefr?: boolean;
  genre: string;
  storyTitle?: string;
  sourceChapters: Array<{
    chapterNumber: number;
    title: string;
    hasExplicitTitle?: boolean;
    content: string;
  }>;
  chapterLength?: number;
  model?: string;
  coverModel?: string;
  generateGlossary?: boolean;
  glossaryLanguage?: string;
  glossaryModel?: string;
  thinkingLevel?: string;
  thinkingBudget?: number;
  temperature?: number;
  translationLanguage?: string;
  isPublic?: boolean;
  linkedStoryId?: string;
  linkedEditionGroupId?: string;
  openSideBySideOnComplete?: boolean;
}

export interface GenerationOptions {
  /** Authenticated user (or null). */
  currentUser: IUser | null;
  isPaid: boolean;
  customOpenRouterKey: string;
  freeModelCount: number;
  monthlyCreditsUsed: number;
  dailyCreditsUsed?: number;
  dailyStoriesCreated?: number;
  generationLimitData?: GenerationLimitData;
  onGenerationSuccess?: (
    modelId: string,
    creditsCost: number,
    isNewStory?: boolean,
  ) => void;
  onConvertedChaptersSynced?: (chaptersAdded: number) => void;
  onConversionSynced?: (
    story: Story,
    isNewStory: boolean,
    isCompleted: boolean,
    requestedCoverModel?: string,
    openInReader?: boolean,
    autoCompareStoryId?: string,
  ) => void;
  /** Currently open story (needed for next-chapter / auto-generate). */
  selectedStory: Story | null;
  stories: Story[];
  /** Called when the hook wants to show an alert modal. */
  showAlert: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
  /** Called after a new story is created so the parent can navigate. */
  onStoryCreated: (story: Story) => void;

  /** Called inside auto-generate loop so parent's selectedStory state stays fresh. */
  onStoryUpdated: (story: Story) => void;
  /** Called when user needs to log in first. */
  onLoginRequired: () => void;
}

export interface UseStoryGenerationReturn {
  isGenerating: boolean;
  isAutoGenerating: boolean;
  isAutoGenerationPaused: boolean;
  activeJobMode: 'initiate' | 'auto-remaining' | 'convert' | 'import-text' | null;
  generationLogs: string[];
  generationStatus: string;
  isGeneratingGlossary: boolean;
  glossaryLogs: string[];
  glossaryStatus: string;
  glossaryError: string | null;
  isGeneratingQuestions: boolean;
  questionsLogs: string[];
  questionsStatus: string;
  questionsError: string | null;
  handleInitiateStory: (config: StoryConfig) => Promise<void>;
  handleImportTextStory: (config: ImportTextConfig) => Promise<void>;
  handleConvertStory: (
    sourceStory: Story,
    config: ConvertBookConfig,
  ) => Promise<ConvertStoryResult>;
  handleContinueConversion: (targetStory: Story) => Promise<void>;
  handleGenerateNextChapter: (chapterGuidance?: string) => Promise<void>;
  handleRegenerateChapter: (
    chapterIndex: number,
    chapterGuidance?: string,
  ) => Promise<void>;
  handleAutoGenerateRemaining: () => Promise<void>;
  handleGenerateGlossary: (
    story: Story,
    modelId?: string,
    translationLanguage?: string,
    forceRegenerate?: boolean,
    targetChapterNumber?: number,
  ) => Promise<void>;
  handleGenerateQuestions: (
    story: Story,
    modelId?: string,
    forceRegenerate?: boolean,
    targetChapterNumber?: number,
  ) => Promise<void>;
  handleCancelQuestions: () => void;
  handleCancelGeneration: () => void;
}

interface ServerStoryJobSnapshot {
  storyId: string;
  mode: 'initiate' | 'auto-remaining' | 'convert' | 'import-text';
  status: 'running' | 'completed' | 'failed' | 'canceled';
  statusMessage: string;
  logs: string[];
  chaptersCount: number;
  totalChapters: number;
  batchesCompleted: number;
  tokensUsed: number;
  completionTokensUsed: number;
  reasoningTokensUsed: number;
  error: string | null;
  startedAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

const JOB_POLL_INTERVAL_MS = 2500;

const sanitizeQuestions = (
  raw?: Partial<ChapterQuestions> | null,
): ChapterQuestions | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const trueFalse = Array.isArray(raw.trueFalse)
    ? raw.trueFalse
        .map((item) => ({
          statement: String(item?.statement ?? '').trim(),
          answer: Boolean(item?.answer),
          ...(item?.explanation?.trim()
            ? { explanation: item.explanation.trim() }
            : {}),
          ...(item?.translation?.trim()
            ? { translation: item.translation.trim() }
            : {}),
        }))
        .filter((item) => item.statement.length > 0)
    : [];
  const shortAnswer = Array.isArray(raw.shortAnswer)
    ? raw.shortAnswer
        .map((item) => ({
          question: String(item?.question ?? '').trim(),
          suggestedAnswer: String(item?.suggestedAnswer ?? '').trim(),
          ...(item?.translation?.trim()
            ? { translation: item.translation.trim() }
            : {}),
        }))
        .filter((item) => item.question.length > 0)
    : [];
  if (trueFalse.length === 0 && shortAnswer.length === 0) return undefined;
  return { trueFalse, shortAnswer };
};

const sanitizeChapter = (ch: Partial<Chapter>): Chapter => {
  const questions = sanitizeQuestions(ch.questions);
  return {
    chapterNumber: ch.chapterNumber ?? 1,
    title: ch.title || `Chapter ${ch.chapterNumber ?? 1}`,
    content: ch.content || '',
    vocabulary: (ch.vocabulary || []).map((v: any) => ({
      word: v?.word || '',
      partOfSpeech: v?.partOfSpeech || '',
      definition: v?.definition || '',
      contextSentence: v?.contextSentence || '',
      transliteration: v?.transliteration || '',
    })),
    summary: ch.summary || '',
    ...(questions ? { questions } : {}),
  };
};

// ---------------------------------------------------------------------------
// Hook implementation
// ---------------------------------------------------------------------------

export const useStoryGeneration = (
  opts: GenerationOptions,
): UseStoryGenerationReturn => {
  const {
    currentUser,
    isPaid,
    customOpenRouterKey,
    freeModelCount,
    monthlyCreditsUsed,
    dailyCreditsUsed = 0,
    dailyStoriesCreated = 0,
    generationLimitData,
    onGenerationSuccess,
    onConvertedChaptersSynced,
    onConversionSynced,
    selectedStory,
    stories,
    showAlert,
    onStoryCreated,

    onStoryUpdated,
    onLoginRequired,
  } = opts;

  const [isGenerating, setIsGenerating] = useState(false);
  const [isAutoGenerating, setIsAutoGenerating] = useState(false);
  const [isAutoGenerationPaused, setIsAutoGenerationPaused] = useState(false);
  const [activeJobMode, setActiveJobMode] = useState<
    'initiate' | 'auto-remaining' | 'convert' | 'import-text' | null
  >(null);
  const [generationLogs, setGenerationLogs] = useState<string[]>([]);
  const [generationStatus, setGenerationStatus] = useState<string>('');
  const [isGeneratingGlossary, setIsGeneratingGlossary] = useState(false);
  const [glossaryStatus, setGlossaryStatus] = useState<string>('');
  const [glossaryLogs, setGlossaryLogs] = useState<string[]>([]);
  const [glossaryError, setGlossaryError] = useState<string | null>(null);
  const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);
  const [questionsStatus, setQuestionsStatus] = useState<string>('');
  const [questionsLogs, setQuestionsLogs] = useState<string[]>([]);
  const [questionsError, setQuestionsError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const glossaryAbortControllerRef = useRef<AbortController | null>(null);
  const questionsAbortControllerRef = useRef<AbortController | null>(null);
  const pollAbortControllerRef = useRef<AbortController | null>(null);
  const activeJobStoryIdRef = useRef<string | null>(null);

  // Stop client-side polling and single-request fetches on unmount.
  // Intentionally does NOT cancel server-side background story jobs so they
  // finish cleanly even if the user navigates away or closes the tab.
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      glossaryAbortControllerRef.current?.abort();
      questionsAbortControllerRef.current?.abort();
      pollAbortControllerRef.current?.abort();
    };
  }, []);

  const observeServerJob = async (params: {
    storyId: string;
    mode: 'initiate' | 'auto-remaining' | 'convert' | 'import-text';
    baseStory: Story;
    initialChapterCount: number;
    isNewStory: boolean;
    requestedCoverModel?: string;
    autoCompareStoryId?: string;
  }): Promise<void> => {
    const {
      storyId,
      mode,
      baseStory,
      initialChapterCount,
      isNewStory,
      requestedCoverModel,
      autoCompareStoryId,
    } = params;

    pollAbortControllerRef.current?.abort();
    const pollController = new AbortController();
    pollAbortControllerRef.current = pollController;
    const pollSignal = pollController.signal;
    activeJobStoryIdRef.current = storyId;
    setActiveJobMode(mode);

    if (mode === 'initiate') {
      setIsGenerating(true);
    } else {
      setIsAutoGenerating(true);
    }
    setIsAutoGenerationPaused(false);

    let lastSyncedChapters = initialChapterCount;
    let hasNotifiedCreated = !isNewStory;
    let runningCreditsCharged = baseStory.creditsCharged ?? 0;
    let consecutivePollErrors = 0;

    const syncStoryFromServer = async (jobFinished = false) => {
      try {
        const freshStory = await dbService.fetchStory(storyId);
        if (!freshStory) return;

        const freshCount = freshStory.chapters?.length ?? 0;
        const deltaChapters = freshCount - lastSyncedChapters;

        if (mode === 'convert' || mode === 'import-text') {
          if (mode === 'convert' && deltaChapters > 0) {
            onConvertedChaptersSynced?.(deltaChapters);
          }
          const mergedStory: Story = {
            ...baseStory,
            ...freshStory,
            isUnsaved: false,
          };
          await saveStoryToOffline(mergedStory).catch(() => {});

          if (deltaChapters > 0 || jobFinished || !hasNotifiedCreated) {
            const wasCreated = hasNotifiedCreated;
            if (!hasNotifiedCreated && freshCount > 0) {
              hasNotifiedCreated = true;
            }
            if (freshCount > lastSyncedChapters) {
              lastSyncedChapters = freshCount;
            }
            onConversionSynced?.(
              mergedStory,
              !wasCreated && hasNotifiedCreated,
              jobFinished,
              requestedCoverModel,
              mode !== 'convert',
              !wasCreated && hasNotifiedCreated
                ? autoCompareStoryId
                : undefined,
            );
          }
          return;
        }

        if (freshCount > lastSyncedChapters) {
          let deltaCredits = 0;
          if (!isFreeModel(freshStory.model || baseStory.model)) {
            for (
              let chNum = lastSyncedChapters + 1;
              chNum <= freshCount;
              chNum++
            ) {
              const chapterCost = calculateChapterCreditCost(
                chNum,
                chNum - 1,
                freshStory.chapterLength || baseStory.chapterLength || 300,
                freshStory.model ?? baseStory.model ?? '',
                freshStory.initialCreditsEstimate ??
                  baseStory.initialCreditsEstimate,
                runningCreditsCharged,
              );
              deltaCredits += chapterCost;
              runningCreditsCharged += chapterCost;
            }
          }

          if (onGenerationSuccess) {
            onGenerationSuccess(
              freshStory.model ||
                baseStory.model ||
                '~deepseek/deepseek-flash-latest',
              deltaCredits,
              !hasNotifiedCreated,
            );
          }

          const mergedStory: Story = {
            ...baseStory,
            ...freshStory,
            creditsCharged: runningCreditsCharged,
            isUnsaved: false,
          };

          lastSyncedChapters = freshCount;
          if (!hasNotifiedCreated) {
            hasNotifiedCreated = true;
            onStoryCreated(mergedStory);
          } else {
            onStoryUpdated(mergedStory);
          }
        }
      } catch (syncErr) {
        console.warn(
          '[useStoryGeneration] Failed to sync story from PocketBase:',
          syncErr,
        );
      }
    };

    try {
      while (!pollSignal.aborted) {
        const headers = buildApiHeaders(customOpenRouterKey);
        let job: ServerStoryJobSnapshot | null = null;

        try {
          const res = await fetch(
            `/api/stories/jobs/${encodeURIComponent(storyId)}`,
            {
              method: 'GET',
              headers,
              signal: pollSignal,
            },
          );
          if (!res.ok) {
            throw new Error(`Status check failed (${res.status})`);
          }
          const data = await res.json();
          job = (data?.job as ServerStoryJobSnapshot | null) ?? null;
          consecutivePollErrors = 0;
        } catch (pollErr: unknown) {
          if (
            pollSignal.aborted ||
            (pollErr as { name?: string })?.name === 'AbortError'
          ) {
            return;
          }
          consecutivePollErrors++;
          if (consecutivePollErrors >= 6) {
            throw pollErr;
          }
          await sleep(JOB_POLL_INTERVAL_MS, pollSignal);
          continue;
        }

        if (!job) {
          // Job no longer in server memory (e.g., server restarted or expired);
          // sync whatever chapters were saved to PocketBase and stop polling.
          await syncStoryFromServer(true);
          break;
        }

        if (job.statusMessage) {
          setGenerationStatus(job.statusMessage);
        }
        if (Array.isArray(job.logs) && job.logs.length > 0) {
          setGenerationLogs(job.logs);
        }

        if (job.chaptersCount > lastSyncedChapters) {
          await syncStoryFromServer(false);
        }

        if (job.status === 'completed') {
          await syncStoryFromServer(true);
          break;
        }

        if (job.status === 'failed') {
          await syncStoryFromServer(true);
          showAlert(
            mode === 'import-text'
              ? 'Text Import Failed'
              : mode === 'convert'
                ? 'Book Conversion Interrupted'
                : mode === 'initiate'
                  ? 'Story Initiation Failed'
                  : 'Auto-Write Interrupted',
            job.error || 'Server-side generation failed.',
            'error',
          );
          break;
        }

        if (job.status === 'canceled') {
          await syncStoryFromServer(true);
          showAlert(
            mode === 'import-text'
              ? 'Text Import Canceled'
              : mode === 'convert'
                ? 'Conversion Canceled'
                : mode === 'initiate'
                  ? 'Generation Canceled'
                  : 'Auto-Write Canceled',
            mode === 'import-text'
              ? 'Text import was canceled. Any completed chapters remain saved.'
              : mode === 'convert'
                ? 'Book conversion was canceled. Any completed chapters remain saved.'
                : 'Story generation was canceled.',
            'info',
          );
          break;
        }

        await sleep(JOB_POLL_INTERVAL_MS, pollSignal);
      }
    } catch (err: unknown) {
      if (
        pollSignal.aborted ||
        (err as { name?: string })?.name === 'AbortError'
      ) {
        return;
      }
      const e = err as { message?: string };
      showAlert(
        'Connection Lost',
        `Lost connection while tracking progress (${e.message || 'network error'}). Generation will continue on the server — reopen this story to check progress.`,
        'warning',
      );
    } finally {
      if (activeJobStoryIdRef.current === storyId) {
        activeJobStoryIdRef.current = null;
      }
      if (pollAbortControllerRef.current === pollController) {
        pollAbortControllerRef.current = null;
      }
      setIsGenerating(false);
      setIsAutoGenerating(false);
      setActiveJobMode(null);
      setGenerationStatus('');
      setGenerationLogs([]);
    }
  };

  // Re-attach to any running server-side job when the user opens or reloads a story
  useEffect(() => {
    const storyId = selectedStory?.id;
    if (!storyId || !currentUser) return;
    if (activeJobStoryIdRef.current === storyId) return;

    let cancelled = false;
    const checkExistingJob = async () => {
      try {
        const headers = buildApiHeaders(customOpenRouterKey);
        const res = await fetch(
          `/api/stories/jobs/${encodeURIComponent(storyId)}`,
          { method: 'GET', headers },
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const job = data?.job as ServerStoryJobSnapshot | null;
        if (!cancelled && job && job.status === 'running') {
          void observeServerJob({
            storyId,
            mode: job.mode,
            baseStory: selectedStory,
            initialChapterCount: selectedStory.chapters?.length ?? 0,
            isNewStory: (selectedStory.chapters?.length ?? 0) === 0,
          });
        }
      } catch {
        // Ignore transient status check errors on mount
      }
    };

    void checkExistingJob();
    return () => {
      cancelled = true;
    };
  }, [selectedStory?.id, currentUser?.uid]);

  const runNarrativeMaintenance = async (
    story: Story,
    _nextChapterNum: number,
    _headers: Record<string, string>,
  ): Promise<Story> => {
    // Automated milestones are disabled to simplify story generation and avoid model confusion.
    return story;
  };

  // ---------------------------------------------------------------------------
  // Cancel helper
  // ---------------------------------------------------------------------------

  const handleCancelGeneration = () => {
    const activeJobId = activeJobStoryIdRef.current;
    if (activeJobId) {
      const headers = buildApiHeaders(customOpenRouterKey);
      void fetch(
        `/api/stories/jobs/${encodeURIComponent(activeJobId)}/cancel`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ userId: currentUser?.uid }),
        },
      ).catch((err) => {
        console.warn('[useStoryGeneration] Failed to cancel server job:', err);
      });
      activeJobStoryIdRef.current = null;
    }
    pollAbortControllerRef.current?.abort();
    pollAbortControllerRef.current = null;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setIsAutoGenerating(false);
    setIsAutoGenerationPaused(false);
    setActiveJobMode(null);
    setGenerationStatus('');
    setGenerationLogs([]);
    setIsGeneratingGlossary(false);
    setGlossaryStatus('');
    setGlossaryLogs([]);
    setGlossaryError(null);
  };

  // ---------------------------------------------------------------------------
  // Create story + generate Chapter 1
  // ---------------------------------------------------------------------------

  const handleInitiateStory = async (config: StoryConfig): Promise<void> => {
    if (!currentUser) {
      onLoginRequired();
      return;
    }

    const isAdmin = currentUser?.isAdmin === true;
    const creationDenied = checkGenerationPermission(
      config.model,
      isPaid,
      isAdmin,
      customOpenRouterKey,
      freeModelCount,
      dailyCreditsUsed,
      0,
      1,
      currentUser?.emailVerified ?? true,
      dailyStoriesCreated,
      true,
    );
    if (creationDenied) {
      showAlert(creationDenied.title, creationDenied.message, 'warning');
      return;
    }

    if (
      !isPaid &&
      !isAdmin &&
      !customOpenRouterKey &&
      config.totalChapters > 10
    ) {
      showAlert(
        'Chapter Limit Reached',
        'Free tier members are limited to a maximum of 10 chapters per story. Configure your own OpenRouter API key in Settings for longer stories.',
        'warning',
      );
      return;
    }

    const batchCount = Math.min(5, config.totalChapters);
    const freeModel = isFreeModel(config.model);
    const chapterLength = config.chapterLength || 300;

    const initialCreditsEstimate = calculateInitialCreditEstimate(
      config.totalChapters,
      chapterLength,
      config.model ?? '',
    );

    let estimatedCreditsCost = 0;
    if (!freeModel) {
      for (let i = 0; i < batchCount; i++) {
        const chNum = 1 + i;
        estimatedCreditsCost += calculateChapterCreditCost(
          chNum,
          chNum - 1,
          chapterLength,
          config.model ?? '',
          initialCreditsEstimate,
          0,
        );
      }
    }

    const denied = checkGenerationPermission(
      config.model,
      isPaid,
      isAdmin,
      customOpenRouterKey,
      freeModelCount,
      dailyCreditsUsed,
      estimatedCreditsCost,
      batchCount,
      currentUser?.emailVerified ?? true,
      dailyStoriesCreated,
      true,
    );
    if (denied) {
      showAlert(denied.title, denied.message, 'warning');
      return;
    }

    if (config.isPublic === false && !isAdmin) {
      const privateCount = stories.filter(
        (s) =>
          s.creatorId === currentUser.uid &&
          s.isPublic === false &&
          s.copyrightFlag !== true,
      ).length;
      const limit = isPaid ? 100 : 10;
      if (privateCount >= limit) {
        showAlert(
          'Private Story Limit Reached',
          `You currently have ${privateCount} elective private stories. ${isPaid ? 'Paid' : 'Free'} tier users are allowed up to ${limit} private stories at one time. Copyright-flagged stories do not count toward this limit. Please delete some private stories or make them public to generate a new private story.`,
          'warning',
        );
        return;
      }
    }

    const modelBaseName = getModelBaseName(config.model);
    setIsGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationLogs([
      'Analyzing target language guidelines...',
      `Contacting ${modelBaseName} model to draft initial ${batchCount} chapters...`,
    ]);

    // ---------------------------------------------------------------------------
    // Scratch mode: Create the story shell with an empty chapters array so the
    // user can generate chapters one-by-one from the reader.
    // ---------------------------------------------------------------------------
    if (config.skipChapterGeneration) {
      try {
        const newStoryId = config.storyId || generatePocketBaseId();
        const emptyChapter: Chapter = {
          chapterNumber: 1,
          title: 'Chapter 1',
          content: '',
          vocabulary: [],
          summary: '',
        };

        const newStory = buildStory({
          storyId: newStoryId,
          config,
          chapters: [emptyChapter],
          currentUser,
          initialCreditsEstimate,
          creditsCharged: 0,
        });
        newStory.isUnsaved = true;

        if (onGenerationSuccess) {
          onGenerationSuccess(config.model || 'openrouter/free', 0);
        }
        onStoryCreated(newStory);
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string };
        showAlert(
          'Story Creation Failed',
          e.message || 'Verification Error',
          'error',
        );
      } finally {
        setIsGenerating(false);
        setGenerationLogs([]);
      }
      return;
    }

    try {
      const newStoryId = config.storyId || generatePocketBaseId();
      const headers = buildApiHeaders(customOpenRouterKey);

      // Persist the story shell to PocketBase first so server-side generation
      // can save chapters directly even if the user navigates away or closes the tab.
      const shellStory = buildStory({
        storyId: newStoryId,
        config,
        chapters: [],
        currentUser,
        initialCreditsEstimate,
        creditsCharged: 0,
        titleOverride: config.storyTitle,
      });
      await dbService.createStory(shellStory);

      const startRes = await fetch('/api/stories/jobs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          storyId: newStoryId,
          mode: 'initiate',
          language: config.language,
          cefrLevel: config.cefrLevel,
          genre: config.genre,
          totalChapters: config.totalChapters,
          storyTitle: config.storyTitle || shellStory.title || '',
          outline: config.outline || '',
          promptNotes: config.promptNotes || '',
          previousChapters: [],
          chapterLength: config.chapterLength,
          model: config.model,
          thinkingLevel: config.thinkingLevel,
          thinkingBudget: config.thinkingBudget,
          temperature: config.temperature,
          translationLanguage:
            config.translationLanguage ||
            useUIStore.getState().translationTargetLanguage ||
            'English',
          userId: currentUser?.uid,
          userEmail: currentUser?.email,
        }),
      });

      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok || startData.error) {
        throw new Error(
          startData.error ||
            `Failed to start server-side story generation (${startRes.status})`,
        );
      }

      await observeServerJob({
        storyId: newStoryId,
        mode: 'initiate',
        baseStory: shellStory,
        initialChapterCount: 0,
        isNewStory: true,
      });
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        showAlert(
          'Generation Canceled',
          'Story generation was canceled by user.',
          'info',
        );
      } else {
        showAlert(
          'Story Initiation Failed',
          e.message || 'Verification Error',
          'error',
        );
      }
      setIsGenerating(false);
      setGenerationLogs([]);
    }
  };

  // ---------------------------------------------------------------------------
  // Import an existing full text, split into chapters with a glossary
  // ---------------------------------------------------------------------------

  const handleImportTextStory = async (
    config: ImportTextConfig,
  ): Promise<void> => {
    if (!currentUser) {
      onLoginRequired();
      return;
    }

    const isAdmin = currentUser?.isAdmin === true;
    const creationDenied = checkGenerationPermission(
      config.model,
      isPaid,
      isAdmin,
      customOpenRouterKey,
      freeModelCount,
      dailyCreditsUsed,
      0,
      1,
      currentUser?.emailVerified ?? true,
      dailyStoriesCreated,
      true,
    );
    if (creationDenied) {
      showAlert(creationDenied.title, creationDenied.message, 'warning');
      return;
    }

    if (config.isPublic === false && !isAdmin) {
      const privateCount = stories.filter(
        (s) =>
          s.creatorId === currentUser.uid &&
          s.isPublic === false &&
          s.copyrightFlag !== true,
      ).length;
      const limit = isPaid ? 100 : 10;
      if (privateCount >= limit) {
        showAlert(
          'Private Story Limit Reached',
          `You currently have ${privateCount} elective private stories. ${isPaid ? 'Paid' : 'Free'} tier users are allowed up to ${limit} private stories at one time. Copyright-flagged stories do not count toward this limit. Please delete some private stories or make them public to import a new private story.`,
          'warning',
        );
        return;
      }
    }

    setActiveJobMode('import-text');
    setIsAutoGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationStatus(
      config.importProcessingMode === 'adjust_cefr'
        ? `Preparing to adapt text to ${config.language} (${config.cefrLevel})...`
        : 'Preparing text import...',
    );
    setGenerationLogs([
      config.importProcessingMode === 'adjust_cefr'
        ? `Starting adaptation of ${config.sourceChapters.length} chapter(s) into ${config.language} (${config.cefrLevel})...`
        : `Importing ${config.sourceChapters.length} verbatim chapter(s) and preparing glossary...`,
    ]);

    try {
      const headers = buildApiHeaders(customOpenRouterKey);
      const startRes = await fetch('/api/stories/jobs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'import-text',
          importProcessingMode: config.importProcessingMode,
          sourceLanguage: config.sourceLanguage,
          language: config.language,
          cefrLevel: config.cefrLevel,
          autoDetectCefr: config.autoDetectCefr,
          genre: config.genre,
          totalChapters: config.sourceChapters.length,
          storyTitle: config.storyTitle || '',
          sourceChapters: config.sourceChapters,
          chapterLength: config.chapterLength || 450,
          targetChapterLength: config.chapterLength || 450,
          model: config.model,
          coverModel: config.coverModel,
          generateGlossary: config.generateGlossary,
          glossaryLanguage: config.glossaryLanguage,
          glossaryModel: config.glossaryModel,
          thinkingLevel: config.thinkingLevel,
          thinkingBudget: config.thinkingBudget,
          temperature: config.temperature,
          translationLanguage: config.translationLanguage,
          isPublic: config.isPublic === true,
          linkedStoryId: config.linkedStoryId,
          userId: currentUser.uid,
          userEmail: currentUser.email,
        }),
      });

      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok || startData.error) {
        throw new Error(
          startData.error ||
            `Failed to start text import (${startRes.status})`,
        );
      }

      const resolvedStoryId: string | undefined =
        startData.storyId || startData.job?.storyId;
      if (!resolvedStoryId) {
        throw new Error('Server did not return a storyId for the import job.');
      }

      const serverStory =
        (startData.story as Story | undefined) ||
        (await dbService.fetchStory(resolvedStoryId).catch(() => null));

      if (
        config.linkedStoryId &&
        config.linkedEditionGroupId &&
        serverStory?.editionGroupId !== config.linkedEditionGroupId
      ) {
        await dbService
          .updateStoryMetadata(resolvedStoryId, {
            editionGroupId: config.linkedEditionGroupId,
          })
          .catch((err) => {
            console.warn(
              '[useStoryGeneration] Fallback editionGroupId update failed:',
              err,
            );
          });
      }

      const resolvedEditionGroupId =
        serverStory?.editionGroupId ||
        (config.linkedStoryId ? config.linkedEditionGroupId : undefined);

      const baseStory: Story = serverStory
        ? {
            ...serverStory,
            editionGroupId: resolvedEditionGroupId,
            isUnsaved: false,
          }
        : buildStory({
            storyId: resolvedStoryId,
            config: {
              storyId: resolvedStoryId,
              language: config.language,
              cefrLevel: config.cefrLevel === 'auto' ? 'B1' : config.cefrLevel,
              genre: config.genre,
              totalChapters: config.sourceChapters.length,
              promptNotes: '',
              chapterLength: config.chapterLength || 450,
              storyTitle: config.storyTitle || 'Imported Text',
              model:
                config.importProcessingMode === 'as_is'
                  ? 'imported_text'
                  : config.model,
              coverModel: config.coverModel,
              translationLanguage: config.translationLanguage,
              isPublic: config.isPublic === true,
              sourceType: 'imported_text',
              editionGroupId: resolvedEditionGroupId,
            },
            chapters: [],
            currentUser,
            initialCreditsEstimate: 0,
            creditsCharged: 0,
            titleOverride: config.storyTitle || 'Imported Text',
          });

      await observeServerJob({
        storyId: resolvedStoryId,
        mode: 'import-text',
        baseStory,
        initialChapterCount: 0,
        isNewStory: true,
        requestedCoverModel: config.coverModel,
        autoCompareStoryId:
          config.openSideBySideOnComplete && config.linkedStoryId
            ? config.linkedStoryId
            : undefined,
      });
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      showAlert(
        'Text Import Failed',
        e.message || 'Failed to start text import.',
        'error',
      );
      setIsAutoGenerating(false);
      setActiveJobMode(null);
      setGenerationStatus('');
      setGenerationLogs([]);
    }
  };

  // ---------------------------------------------------------------------------
  // Convert an existing public library book to another language / CEFR level
  // ---------------------------------------------------------------------------

  const handleConvertStory = async (
    sourceStory: Story,
    config: ConvertBookConfig,
  ): Promise<ConvertStoryResult> => {
    if (!currentUser) {
      onLoginRequired();
      return 'failed';
    }

    if (
      sourceStory.isPublic === false ||
      sourceStory.copyrightFlag === true ||
      sourceStory.embedUrl ||
      sourceStory.sourceType === 'gemini_storybook'
    ) {
      showAlert(
        'Cannot Convert Book',
        'Only public, unrestricted library books can be converted.',
        'warning',
      );
      return 'failed';
    }

    const sourceChaptersCount =
      sourceStory.chapters?.length || sourceStory.chaptersCount || 0;
    if (sourceChaptersCount <= 0) {
      showAlert(
        'No Chapters Available',
        'This book has no written chapters to convert yet.',
        'warning',
      );
      return 'failed';
    }

    const isAdmin = currentUser?.isAdmin === true;
    const denied = checkConversionPermission(
      isAdmin,
      isPaid,
      customOpenRouterKey,
      generationLimitData,
    );
    if (denied) {
      showAlert(denied.title, denied.message, 'warning');
      return 'failed';
    }

    const canOverrideDefaults = canOverrideConversionDefaults(
      isAdmin,
      customOpenRouterKey,
    );
    const resolvedCoverModel = canOverrideDefaults
      ? config.coverModel || DEFAULT_CONVERSION_COVER_MODEL
      : DEFAULT_CONVERSION_COVER_MODEL;
    const isBilingual =
      config.cefrLevel === 'Pre-A1' || config.cefrLevel === 'A1';
    const resolvedTranslationLanguage = isBilingual
      ? config.translationLanguage ||
        useUIStore.getState().translationTargetLanguage ||
        'English'
      : '';
    const defaultConversion = getDefaultConversionConfig({
      targetLanguage: config.language,
      sourceLanguage: sourceStory.language,
      translationLanguage: isBilingual
        ? resolvedTranslationLanguage
        : undefined,
      isBilingual,
    });
    const resolvedModel = canOverrideDefaults
      ? config.model || defaultConversion.model
      : defaultConversion.model;
    const resolvedThinkingLevel = canOverrideDefaults
      ? config.thinkingLevel || defaultConversion.thinkingLevel
      : defaultConversion.thinkingLevel;
    const resolvedGenerateGlossary = isBilingual
      ? false
      : canOverrideDefaults && typeof config.generateGlossary === 'boolean'
        ? config.generateGlossary
        : true;
    const resolvedGlossaryLanguage = !resolvedGenerateGlossary
      ? ''
      : canOverrideDefaults && config.glossaryLanguage?.trim()
        ? config.glossaryLanguage.trim()
        : config.language;
    const resolvedGlossaryModel =
      canOverrideDefaults && config.glossaryModel?.trim()
        ? config.glossaryModel.trim()
        : DEFAULT_CONVERSION_GLOSSARY_MODEL;

    setActiveJobMode('convert');
    setIsAutoGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationStatus(
      `Preparing conversion into ${config.language} (${config.cefrLevel})...`,
    );
    setGenerationLogs([
      `Checking existing editions and starting ${config.language} (${config.cefrLevel}) conversion for "${sourceStory.title}"...`,
    ]);

    try {
      const headers = buildApiHeaders(customOpenRouterKey);
      const startRes = await fetch('/api/stories/jobs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'convert',
          resume: false,
          sourceStoryId: sourceStory.id,
          language: config.language,
          cefrLevel: config.cefrLevel,
          genre: sourceStory.genre,
          totalChapters: sourceChaptersCount,
          chapterLength:
            config.chapterLength || sourceStory.chapterLength || 300,
          targetChapterLength:
            config.chapterLength || sourceStory.chapterLength || 300,
          translationLanguage: resolvedTranslationLanguage,
          model: resolvedModel,
          coverModel: resolvedCoverModel,
          generateGlossary: resolvedGenerateGlossary,
          glossaryLanguage: resolvedGlossaryLanguage,
          glossaryModel: resolvedGlossaryModel,
          thinkingLevel: resolvedThinkingLevel,
          thinkingBudget: config.thinkingBudget,
          temperature: config.temperature,
          userId: currentUser.uid,
          userEmail: currentUser.email,
        }),
      });

      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok || startData.error) {
        throw new Error(
          startData.error ||
            `Failed to start book conversion (${startRes.status})`,
        );
      }

      if (startData.alreadyExists && startData.storyId) {
        const existingStory =
          (await dbService.fetchStory(startData.storyId).catch(() => null)) ||
          (startData.story as Story | undefined);
        if (existingStory) {
          onConversionSynced?.(existingStory, true, true, undefined, true);
        }
        showAlert(
          'Edition Already Exists',
          `An edition in ${config.language} (${config.cefrLevel}) already exists. Opening it now.`,
          'info',
        );
        setIsAutoGenerating(false);
        setActiveJobMode(null);
        setGenerationStatus('');
        setGenerationLogs([]);
        return 'existing';
      }

      const resolvedStoryId: string | undefined =
        startData.storyId || startData.job?.storyId;
      if (!resolvedStoryId) {
        throw new Error(
          'Server did not return a storyId for the conversion job.',
        );
      }

      const serverStory =
        (startData.story as Story | undefined) ||
        (await dbService.fetchStory(resolvedStoryId).catch(() => null));

      const baseStory: Story = serverStory
        ? { ...serverStory, isUnsaved: false }
        : buildStory({
            storyId: resolvedStoryId,
            config: {
              storyId: resolvedStoryId,
              language: config.language,
              cefrLevel: config.cefrLevel,
              genre: sourceStory.genre,
              totalChapters: sourceChaptersCount,
              promptNotes: '',
              chapterLength:
                config.chapterLength || sourceStory.chapterLength || 300,
              storyTitle: sourceStory.title,
              description: sourceStory.description || '',
              model: resolvedModel,
              coverModel: resolvedCoverModel,
              thinkingLevel: resolvedThinkingLevel,
              thinkingBudget: config.thinkingBudget,
              temperature: config.temperature,
              translationLanguage: resolvedTranslationLanguage,
              isPublic: true,
              sourceStoryId: sourceStory.id,
              editionGroupId: sourceStory.editionGroupId || sourceStory.id,
            },
            chapters: [],
            currentUser,
            initialCreditsEstimate: 0,
            creditsCharged: 0,
            titleOverride: sourceStory.title,
          });

      void observeServerJob({
        storyId: resolvedStoryId,
        mode: 'convert',
        baseStory,
        initialChapterCount: baseStory.chapters?.length ?? 0,
        isNewStory: true,
        requestedCoverModel: resolvedCoverModel,
      });
      return 'started';
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name !== 'AbortError') {
        showAlert(
          'Book Conversion Failed',
          e.message || 'Could not start book conversion.',
          'error',
        );
      }
      setIsAutoGenerating(false);
      setActiveJobMode(null);
      setGenerationStatus('');
      setGenerationLogs([]);
      return 'failed';
    }
  };

  // ---------------------------------------------------------------------------
  // Continue converting remaining chapters of an in-progress converted book
  // ---------------------------------------------------------------------------

  const handleContinueConversion = async (
    targetStory: Story,
  ): Promise<void> => {
    if (!currentUser) {
      onLoginRequired();
      return;
    }

    if (!targetStory.sourceStoryId) {
      showAlert(
        'Cannot Resume Conversion',
        'This book is missing its source reference.',
        'warning',
      );
      return;
    }

    const currentCount = targetStory.chapters?.length ?? 0;
    if (currentCount >= targetStory.totalChapters) {
      showAlert(
        'Conversion Complete',
        'All chapters in this book have already been converted.',
        'info',
      );
      return;
    }

    const isAdmin = currentUser?.isAdmin === true;
    const denied = checkConversionPermission(
      isAdmin,
      isPaid,
      customOpenRouterKey,
      generationLimitData,
    );
    if (denied) {
      showAlert(denied.title, denied.message, 'warning');
      return;
    }

    setActiveJobMode('convert');
    setIsAutoGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationStatus('Resuming book conversion on server...');
    setGenerationLogs([
      `Continuing conversion of "${targetStory.title}" (${currentCount}/${targetStory.totalChapters} chapters done)...`,
    ]);

    try {
      const headers = buildApiHeaders(customOpenRouterKey);
      const startRes = await fetch('/api/stories/jobs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          storyId: targetStory.id,
          mode: 'convert',
          resume: true,
          userId: currentUser.uid,
          userEmail: currentUser.email,
        }),
      });

      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok || startData.error) {
        throw new Error(
          startData.error ||
            `Failed to continue book conversion (${startRes.status})`,
        );
      }

      await observeServerJob({
        storyId: targetStory.id,
        mode: 'convert',
        baseStory: targetStory,
        initialChapterCount: currentCount,
        isNewStory: false,
      });
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name !== 'AbortError') {
        showAlert(
          'Resume Conversion Failed',
          e.message || 'Could not continue converting chapters.',
          'error',
        );
      }
      setIsAutoGenerating(false);
      setActiveJobMode(null);
      setGenerationStatus('');
      setGenerationLogs([]);
    }
  };

  // ---------------------------------------------------------------------------
  // Generate the next single chapter
  // ---------------------------------------------------------------------------

  const handleGenerateNextChapter = async (
    chapterGuidance?: string,
  ): Promise<void> => {
    if (!selectedStory) return;
    if (!currentUser) {
      showAlert(
        'Authentication Required',
        'Please log in to continue writing chapters.',
        'warning',
      );
      return;
    }

    const isAdmin = currentUser?.isAdmin === true;
    const currentChapters = selectedStory.chapters?.length ?? 0;
    const nextChapterNumber = currentChapters + 1;

    if (!isPaid && !isAdmin && !customOpenRouterKey && nextChapterNumber > 10) {
      showAlert(
        'Chapter Limit Reached',
        'Free tier members are limited to a maximum of 10 chapters per story. Configure your own OpenRouter API key in Settings to add more chapters.',
        'warning',
      );
      return;
    }

    const actualCharge = isFreeModel(selectedStory.model)
      ? 0
      : calculateChapterCreditCost(
          nextChapterNumber,
          currentChapters,
          selectedStory.chapterLength || 300,
          selectedStory.model ?? '',
          selectedStory.initialCreditsEstimate,
          selectedStory.creditsCharged,
        );

    const denied = checkGenerationPermission(
      selectedStory.model,
      isPaid,
      isAdmin,
      customOpenRouterKey,
      freeModelCount,
      dailyCreditsUsed,
      actualCharge,
      1,
      currentUser?.emailVerified ?? true,
      dailyStoriesCreated,
      false,
    );
    if (denied) {
      showAlert(denied.title, denied.message, 'warning');
      return;
    }

    setIsGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationStatus(`Writing Chapter ${nextChapterNumber}...`);

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    try {
      const headers = buildApiHeaders(customOpenRouterKey);

      // Run Narrative Maintenance milestones (Bible, Audits, Tone Refresh)
      const maintenanceStory = await runNarrativeMaintenance(
        selectedStory,
        nextChapterNumber,
        headers,
      );

      const response = await fetchWithRetry(
        '/api/stories/generate-chapter',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            storyId: maintenanceStory.id,
            language: maintenanceStory.language,
            cefrLevel: maintenanceStory.cefrLevel,
            genre: maintenanceStory.genre,
            totalChapters: maintenanceStory.totalChapters,
            chapterNumber: nextChapterNumber,
            storyTitle: maintenanceStory.title,
            outline: maintenanceStory.outline || '',
            chapterGuidance: chapterGuidance || '',
            previousChapters: maintenanceStory.chapters || [],
            promptNotes: maintenanceStory.promptNotes || '',
            chapterLength: maintenanceStory.chapterLength || 300,
            model: maintenanceStory.model,
            thinkingLevel: maintenanceStory.thinkingLevel,
            thinkingBudget: maintenanceStory.thinkingBudget,
            temperature: maintenanceStory.temperature,
            translationLanguage:
              maintenanceStory.translationLanguage ||
              useUIStore.getState().translationTargetLanguage ||
              'English',
            storyBible: maintenanceStory.storyBible || null,
            toneRefreshGuidance: maintenanceStory.toneRefreshGuidance || '',
            consistencyAudits: maintenanceStory.consistencyAudits || [],
            userId: currentUser?.uid,
            userEmail: currentUser?.email,
          }),
        },
        {
          maxRetries: 6,
          initialDelay: 4000,
          factor: 2,
          signal,
          onAttemptStart: (attempt) => {
            setGenerationStatus(
              `Writing Chapter ${nextChapterNumber} (Attempt ${attempt}/7)...`,
            );
          },
          onRetry: (attempt, remainingMs, error) => {
            const seconds = Math.ceil(remainingMs / 1000);
            setGenerationStatus(
              `Attempt ${attempt} failed: ${(error as Error).message}. Retrying in ${seconds}s...`,
            );
          },
        },
      );

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }
      const newChapter: Chapter = sanitizeChapter({
        chapterNumber: nextChapterNumber,
        title: data.chapterTitle,
        content: data.content,
        vocabulary: data.vocabulary,
        summary: data.summary,
      });
      const updatedChapters = [
        ...(maintenanceStory.chapters || []),
        newChapter,
      ].sort((a, b) => a.chapterNumber - b.chapterNumber);
      const updatedCreditsCharged =
        (maintenanceStory.creditsCharged ?? 0) + actualCharge;
      if (onGenerationSuccess) {
        onGenerationSuccess(
          maintenanceStory.model || '~deepseek/deepseek-flash-latest',
          actualCharge,
        );
      }

      onStoryUpdated({
        ...maintenanceStory,
        chapters: updatedChapters,
        isCompleted: updatedChapters.length >= maintenanceStory.totalChapters,
        creditsCharged: updatedCreditsCharged,
        isUnsaved: true,
      });
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        showAlert(
          'Generation Canceled',
          `Writing chapter ${nextChapterNumber} was canceled by user.`,
          'info',
        );
      } else {
        showAlert(
          'Generation Failed',
          `Failed to write chapter ${nextChapterNumber}: ${e.message}`,
          'error',
        );
      }
    } finally {
      setIsGenerating(false);
      setGenerationStatus('');
      abortControllerRef.current = null;
    }
  };

  // ---------------------------------------------------------------------------
  // Regenerate an existing chapter
  // ---------------------------------------------------------------------------

  const handleRegenerateChapter = async (
    chapterIndex: number,
    chapterGuidance?: string,
  ): Promise<void> => {
    if (!selectedStory) return;
    if (!currentUser) {
      showAlert(
        'Authentication Required',
        'Please log in to continue regenerating chapters.',
        'warning',
      );
      return;
    }

    const isAdmin = currentUser?.isAdmin === true;
    const chapterNumber = chapterIndex + 1;
    const regenerationsCount = selectedStory.regenerationsCount ?? 0;

    const baseCost = isFreeModel(selectedStory.model)
      ? 0
      : calculateChapterCreditCost(
          chapterNumber,
          chapterNumber - 1,
          selectedStory.chapterLength || 300,
          selectedStory.model ?? '',
          selectedStory.initialCreditsEstimate,
          selectedStory.creditsCharged,
        );

    const actualCharge = REGENERATION_CREDIT_COST;

    const denied = checkGenerationPermission(
      selectedStory.model,
      isPaid,
      isAdmin,
      customOpenRouterKey,
      freeModelCount,
      dailyCreditsUsed,
      actualCharge,
      1,
      currentUser?.emailVerified ?? true,
      dailyStoriesCreated,
      false,
    );
    if (denied) {
      showAlert(denied.title, denied.message, 'warning');
      return;
    }

    setIsGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationStatus(`Regenerating Chapter ${chapterNumber}...`);

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    try {
      const headers = buildApiHeaders(customOpenRouterKey);

      const response = await fetchWithRetry(
        '/api/stories/generate-chapter',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            storyId: selectedStory.id,
            language: selectedStory.language,
            cefrLevel: selectedStory.cefrLevel,
            genre: selectedStory.genre,
            totalChapters: selectedStory.totalChapters,
            chapterNumber: chapterNumber,
            storyTitle: selectedStory.title,
            outline: selectedStory.outline || '',
            chapterGuidance: chapterGuidance || '',
            previousChapters: (selectedStory.chapters || []).slice(
              0,
              chapterIndex,
            ),
            promptNotes: selectedStory.promptNotes || '',
            chapterLength: selectedStory.chapterLength || 300,
            model: resolveActionableModel(selectedStory.model),
            thinkingLevel: selectedStory.thinkingLevel,
            thinkingBudget: selectedStory.thinkingBudget,
            temperature: selectedStory.temperature,
            translationLanguage:
              selectedStory.translationLanguage ||
              useUIStore.getState().translationTargetLanguage ||
              'English',
            storyBible: selectedStory.storyBible || null,
            toneRefreshGuidance: selectedStory.toneRefreshGuidance || '',
            consistencyAudits: selectedStory.consistencyAudits || [],
            userId: currentUser?.uid,
            userEmail: currentUser?.email,
          }),
        },
        {
          maxRetries: 6,
          initialDelay: 4000,
          factor: 2,
          signal,
          onAttemptStart: (attempt) => {
            setGenerationStatus(
              `Regenerating Chapter ${chapterNumber} (Attempt ${attempt}/7)...`,
            );
          },
          onRetry: (attempt, remainingMs, error) => {
            const seconds = Math.ceil(remainingMs / 1000);
            setGenerationStatus(
              `Attempt ${attempt} failed: ${(error as Error).message}. Retrying in ${seconds}s...`,
            );
          },
        },
      );

      const data = await response.json();
      if (data.error) throw new Error(data.error);
      const regeneratedChapter: Chapter = sanitizeChapter({
        chapterNumber: chapterNumber,
        title: data.chapterTitle,
        content: data.content,
        vocabulary: data.vocabulary,
        summary: data.summary,
      });

      const updatedChapters = [...(selectedStory.chapters || [])];
      updatedChapters[chapterIndex] = regeneratedChapter;
      updatedChapters.sort((a, b) => a.chapterNumber - b.chapterNumber);

      const updatedRegenerationsCount =
        (selectedStory.regenerationsCount ?? 0) + 1;
      const storyTitleUpdate =
        chapterNumber === 1 && data.storyTitle ? data.storyTitle : undefined;
      if (onGenerationSuccess) {
        onGenerationSuccess(
          selectedStory.model || '~deepseek/deepseek-flash-latest',
          actualCharge,
        );
      }

      onStoryUpdated({
        ...selectedStory,
        chapters: updatedChapters,
        ...(storyTitleUpdate ? { title: storyTitleUpdate } : {}),
        regenerationsCount: updatedRegenerationsCount,
        isUnsaved: true,
      });
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        showAlert(
          'Generation Canceled',
          `Regenerating chapter ${chapterNumber} was canceled by user.`,
          'info',
        );
      } else {
        showAlert(
          'Generation Failed',
          `Failed to regenerate chapter ${chapterNumber}: ${e.message}`,
          'error',
        );
      }
    } finally {
      setIsGenerating(false);
      setGenerationStatus('');
      abortControllerRef.current = null;
    }
  };

  // ---------------------------------------------------------------------------
  // Auto-generate all remaining chapters
  // ---------------------------------------------------------------------------

  const handleAutoGenerateRemaining = async (): Promise<void> => {
    if (!selectedStory) return;
    if (!currentUser) {
      showAlert('Authentication Required', 'Please log in first.', 'warning');
      return;
    }

    const remainingChapters =
      selectedStory.totalChapters - (selectedStory.chapters?.length ?? 0);
    const currentChapters = selectedStory.chapters?.length ?? 0;
    const isAdmin = currentUser?.isAdmin === true;

    if (
      !isPaid &&
      !isAdmin &&
      !customOpenRouterKey &&
      selectedStory.totalChapters > 10
    ) {
      showAlert(
        'Chapter Limit Reached',
        'Free tier members are limited to a maximum of 10 chapters per story. Configure your own OpenRouter API key in Settings to auto-write longer stories.',
        'warning',
      );
      return;
    }

    const actualCreditsCost = isFreeModel(selectedStory.model)
      ? 0
      : calculateRemainingCreditCost(
          currentChapters,
          selectedStory.totalChapters,
          selectedStory.chapterLength || 300,
          selectedStory.model ?? '',
          selectedStory.initialCreditsEstimate,
          selectedStory.creditsCharged,
        );

    const denied = checkGenerationPermission(
      selectedStory.model,
      isPaid,
      isAdmin,
      customOpenRouterKey,
      freeModelCount,
      dailyCreditsUsed,
      actualCreditsCost,
      remainingChapters,
      currentUser?.emailVerified ?? true,
      dailyStoriesCreated,
      false,
    );
    if (denied) {
      showAlert(denied.title, denied.message, 'warning');
      return;
    }

    setIsAutoGenerating(true);
    setIsAutoGenerationPaused(false);
    setGenerationStatus('Starting server-side auto-write...');

    try {
      // Ensure the story exists in PocketBase before starting the server job
      if (selectedStory.isUnsaved) {
        await dbService.createStory(selectedStory);
      }

      const headers = buildApiHeaders(customOpenRouterKey);
      const startRes = await fetch('/api/stories/jobs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          storyId: selectedStory.id,
          mode: 'auto-remaining',
          language: selectedStory.language,
          cefrLevel: selectedStory.cefrLevel,
          genre: selectedStory.genre,
          totalChapters: selectedStory.totalChapters,
          storyTitle: selectedStory.title,
          outline: selectedStory.outline || '',
          promptNotes: selectedStory.promptNotes || '',
          previousChapters: selectedStory.chapters || [],
          chapterLength: selectedStory.chapterLength || 300,
          model: resolveActionableModel(selectedStory.model),
          thinkingLevel: selectedStory.thinkingLevel,
          thinkingBudget: selectedStory.thinkingBudget,
          temperature: selectedStory.temperature,
          translationLanguage:
            selectedStory.translationLanguage ||
            useUIStore.getState().translationTargetLanguage ||
            'English',
          userId: currentUser?.uid,
          userEmail: currentUser?.email,
        }),
      });

      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok || startData.error) {
        throw new Error(
          startData.error ||
            `Failed to start server-side auto-write (${startRes.status})`,
        );
      }

      await observeServerJob({
        storyId: selectedStory.id,
        mode: 'auto-remaining',
        baseStory: selectedStory,
        initialChapterCount: selectedStory.chapters?.length ?? 0,
        isNewStory: false,
      });
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        showAlert(
          'Auto-Write Canceled',
          'Auto-write remaining chapters was canceled by user.',
          'info',
        );
      } else {
        showAlert(
          'Auto-Write Interrupted',
          `Auto-write interrupted: ${e.message}`,
          'error',
        );
      }
      setIsAutoGenerating(false);
      setGenerationStatus('');
    }
  };

  // ---------------------------------------------------------------------------
  // Generate glossary for all completed chapters (deferred post-completion)
  // ---------------------------------------------------------------------------

  const handleGenerateGlossary = async (
    story: Story,
    modelId?: string,
    translationLanguage?: string,
    forceRegenerate: boolean = false,
    targetChapterNumber?: number,
  ): Promise<void> => {
    if (!currentUser) {
      showAlert('Authentication Required', 'Please log in first.', 'warning');
      return;
    }

    const chapters = story.chapters ?? [];
    const isBilingualStory =
      story.cefrLevel === 'A1' || story.cefrLevel === 'Pre-A1';

    let chaptersNeedingGlossary: Chapter[] = [];
    if (typeof targetChapterNumber === 'number') {
      chaptersNeedingGlossary = chapters.filter(
        (ch) => !isBilingualStory && ch.chapterNumber === targetChapterNumber,
      );
    } else if (forceRegenerate) {
      chaptersNeedingGlossary = chapters.filter((ch) => !isBilingualStory);
    } else {
      chaptersNeedingGlossary = chapters.filter(
        (ch) =>
          !isBilingualStory && (!ch.vocabulary || ch.vocabulary.length === 0),
      );
    }

    if (chaptersNeedingGlossary.length === 0) {
      showAlert(
        'Glossary Up To Date',
        'All selected chapters already have vocabulary terms.',
        'info',
      );
      return;
    }

    setIsGeneratingGlossary(true);
    setGlossaryError(null);
    setGlossaryLogs([
      `Generating glossary for ${chaptersNeedingGlossary.length} chapter(s)...`,
    ]);

    glossaryAbortControllerRef.current?.abort();
    glossaryAbortControllerRef.current = new AbortController();
    const signal = glossaryAbortControllerRef.current.signal;
    const headers = buildApiHeaders(customOpenRouterKey);

    try {
      const updatedChapters = [...chapters];
      const targetModel =
        modelId ||
        useUIStore.getState().defaultGlossaryModel ||
        '~deepseek/deepseek-flash-latest';
      const isConvertedStory = Boolean(story.sourceStoryId);
      const canOverride = canOverrideConversionDefaults(
        currentUser?.isAdmin === true,
        customOpenRouterKey,
      );
      const targetTransLang = isConvertedStory
        ? canOverride
          ? translationLanguage || story.language
          : story.language
        : translationLanguage ||
          story.translationLanguage ||
          useUIStore.getState().translationTargetLanguage ||
          'English';

      let completedCount = 0;

      if (chaptersNeedingGlossary.length === 1) {
        // Single chapter mode
        const ch = chaptersNeedingGlossary[0];
        setGlossaryStatus(
          `Generating vocabulary for Chapter ${ch.chapterNumber}...`,
        );

        const accumulatedWords = forceRegenerate
          ? []
          : updatedChapters
              .filter((c) => c.chapterNumber !== ch.chapterNumber)
              .flatMap((c) => c.vocabulary ?? [])
              .map((v) => v.word.toLowerCase().trim())
              .filter(Boolean);

        const res = await fetch('/api/stories/generate-glossary', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            storyId: story.id,
            chapterNumber: ch.chapterNumber,
            content: ch.content,
            language: story.language,
            cefrLevel: story.cefrLevel,
            existingWords: accumulatedWords,
            userId: currentUser?.uid,
            userEmail: currentUser?.email,
            model: targetModel,
            translationLanguage: targetTransLang,
          }),
        });

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(
            errorData.error ||
              `Glossary request for Chapter ${ch.chapterNumber} failed with status ${res.status}`,
          );
        }

        const data = await res.json();
        if (data.error) throw new Error(data.error);

        const vocab = data.vocabulary;
        if (vocab && Array.isArray(vocab)) {
          const chIdx = updatedChapters.findIndex(
            (c) => c.chapterNumber === ch.chapterNumber,
          );
          if (chIdx !== -1) {
            updatedChapters[chIdx] = {
              ...updatedChapters[chIdx],
              vocabulary: vocab as Chapter['vocabulary'],
            };
          }
          completedCount = 1;
          setGlossaryLogs((prev) => [
            ...prev,
            `Glossary generated for Chapter ${ch.chapterNumber} (${vocab.length} terms).`,
          ]);
        }
      } else {
        // Multi-chapter BATCH mode (1 LLM request for all chapters)
        setGlossaryStatus(
          `Generating batch vocabulary for ${chaptersNeedingGlossary.length} chapters at once...`,
        );

        const targetNums = new Set(
          chaptersNeedingGlossary.map((c) => c.chapterNumber),
        );
        const accumulatedWords = forceRegenerate
          ? []
          : updatedChapters
              .filter((c) => !targetNums.has(c.chapterNumber))
              .flatMap((c) => c.vocabulary ?? [])
              .map((v) => v.word.toLowerCase().trim())
              .filter(Boolean);

        const res = await fetch('/api/stories/generate-glossary', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            storyId: story.id,
            chapters: chaptersNeedingGlossary.map((ch) => ({
              chapterNumber: ch.chapterNumber,
              content: ch.content,
            })),
            language: story.language,
            cefrLevel: story.cefrLevel,
            existingWords: accumulatedWords,
            userId: currentUser?.uid,
            userEmail: currentUser?.email,
            model: targetModel,
            translationLanguage: targetTransLang,
          }),
        });

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(
            errorData.error ||
              `Batch glossary request failed with status ${res.status}`,
          );
        }

        const data = await res.json();
        if (data.error) throw new Error(data.error);

        const chapterVocabMap = data.chapterVocabulary || {};
        for (const ch of chaptersNeedingGlossary) {
          const vocab = chapterVocabMap[ch.chapterNumber];
          if (vocab && Array.isArray(vocab)) {
            const chIdx = updatedChapters.findIndex(
              (c) => c.chapterNumber === ch.chapterNumber,
            );
            if (chIdx !== -1) {
              updatedChapters[chIdx] = {
                ...updatedChapters[chIdx],
                vocabulary: vocab as Chapter['vocabulary'],
              };
            }
            completedCount++;
            setGlossaryLogs((prev) => [
              ...prev,
              `Glossary generated for Chapter ${ch.chapterNumber} (${vocab.length} terms).`,
            ]);
          } else {
            setGlossaryLogs((prev) => [
              ...prev,
              `[Warning] No glossary returned for Chapter ${ch.chapterNumber}.`,
            ]);
          }
        }
      }

      const isSameLanguageGlossary =
        targetTransLang.trim().toLowerCase() ===
        story.language.trim().toLowerCase();

      onStoryUpdated({
        ...story,
        chapters: [...updatedChapters],
        ...(isSameLanguageGlossary
          ? {}
          : { translationLanguage: targetTransLang }),
        isUnsaved: true,
      });

      setIsGeneratingGlossary(false);
      setGlossaryStatus('');
      setGlossaryLogs([]);
      setGlossaryError(null);

      showAlert(
        'Glossary Complete',
        `Vocabulary terms have been generated for ${completedCount} chapter(s).`,
        'info',
      );
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        showAlert(
          'Generation Canceled',
          'Glossary generation was canceled by user.',
          'info',
        );
        setIsGeneratingGlossary(false);
        setGlossaryStatus('');
        setGlossaryLogs([]);
        setGlossaryError(null);
      } else {
        setGlossaryError(
          e.message || 'An error occurred while generating the glossary.',
        );
      }
    } finally {
      glossaryAbortControllerRef.current = null;
    }
  };

  const handleCancelQuestions = () => {
    questionsAbortControllerRef.current?.abort();
    questionsAbortControllerRef.current = null;
    setIsGeneratingQuestions(false);
    setQuestionsStatus('');
    setQuestionsLogs([]);
    setQuestionsError(null);
  };

  // ---------------------------------------------------------------------------
  // Generate graded-reader comprehension questions for chapters
  // ---------------------------------------------------------------------------

  const handleGenerateQuestions = async (
    story: Story,
    modelId?: string,
    forceRegenerate: boolean = false,
    targetChapterNumber?: number,
  ): Promise<void> => {
    if (!currentUser) {
      showAlert('Authentication Required', 'Please log in first.', 'warning');
      return;
    }

    const chapters = story.chapters ?? [];
    let chaptersNeedingQuestions: Chapter[] = [];

    if (typeof targetChapterNumber === 'number') {
      chaptersNeedingQuestions = chapters.filter(
        (ch) =>
          ch.chapterNumber === targetChapterNumber &&
          Boolean(ch.content?.trim()),
      );
    } else if (forceRegenerate) {
      chaptersNeedingQuestions = chapters.filter((ch) =>
        Boolean(ch.content?.trim()),
      );
    } else {
      chaptersNeedingQuestions = chapters.filter(
        (ch) => Boolean(ch.content?.trim()) && !hasChapterQuestions(ch.questions),
      );
    }

    if (chaptersNeedingQuestions.length === 0) {
      showAlert(
        'Questions Up To Date',
        'All selected chapters already have comprehension questions.',
        'info',
      );
      return;
    }

    setIsGeneratingQuestions(true);
    setQuestionsError(null);
    setQuestionsLogs([
      `Generating comprehension questions for ${chaptersNeedingQuestions.length} chapter(s)...`,
    ]);

    questionsAbortControllerRef.current?.abort();
    questionsAbortControllerRef.current = new AbortController();
    const signal = questionsAbortControllerRef.current.signal;
    const headers = buildApiHeaders(customOpenRouterKey);

    try {
      const updatedChapters = [...chapters];
      const targetModel =
        modelId ||
        useUIStore.getState().defaultGlossaryModel ||
        '~deepseek/deepseek-flash-latest';
      const isBilingualLevel =
        story.cefrLevel === 'Pre-A1' || story.cefrLevel === 'A1';
      const targetTransLang = isBilingualLevel
        ? story.translationLanguage ||
          useUIStore.getState().translationTargetLanguage ||
          'English'
        : undefined;

      let completedCount = 0;

      if (chaptersNeedingQuestions.length === 1) {
        const ch = chaptersNeedingQuestions[0];
        setQuestionsStatus(
          `Generating questions for Chapter ${ch.chapterNumber}...`,
        );

        const res = await fetch('/api/stories/generate-questions', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            storyId: story.id,
            chapterNumber: ch.chapterNumber,
            title: ch.title,
            content: ch.content,
            language: story.language,
            cefrLevel: story.cefrLevel,
            genre: story.genre,
            translationLanguage: targetTransLang,
            userId: currentUser?.uid,
            userEmail: currentUser?.email,
            model: targetModel,
          }),
        });

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(
            errorData.error ||
              `Questions request for Chapter ${ch.chapterNumber} failed with status ${res.status}`,
          );
        }

        const data = await res.json();
        if (data.error) throw new Error(data.error);

        const sanitized = sanitizeQuestions(data.questions);
        if (sanitized) {
          const chIdx = updatedChapters.findIndex(
            (c) => c.chapterNumber === ch.chapterNumber,
          );
          if (chIdx !== -1) {
            updatedChapters[chIdx] = {
              ...updatedChapters[chIdx],
              questions: sanitized,
            };
          }
          completedCount = 1;
          setQuestionsLogs((prev) => [
            ...prev,
            `Questions generated for Chapter ${ch.chapterNumber} (${sanitized.trueFalse.length} T/F, ${sanitized.shortAnswer.length} SA).`,
          ]);
        }
      } else {
        const CHUNK_SIZE = 8;
        for (let i = 0; i < chaptersNeedingQuestions.length; i += CHUNK_SIZE) {
          const chunk = chaptersNeedingQuestions.slice(i, i + CHUNK_SIZE);
          const startCh = chunk[0].chapterNumber;
          const endCh = chunk[chunk.length - 1].chapterNumber;
          const rangeLabel =
            startCh === endCh
              ? `Chapter ${startCh}`
              : `Chapters ${startCh}–${endCh}`;

          setQuestionsStatus(`Generating questions for ${rangeLabel}...`);

          const res = await fetch('/api/stories/generate-questions', {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              storyId: story.id,
              chapters: chunk.map((ch) => ({
                chapterNumber: ch.chapterNumber,
                title: ch.title,
                content: ch.content,
              })),
              language: story.language,
              cefrLevel: story.cefrLevel,
              genre: story.genre,
              translationLanguage: targetTransLang,
              userId: currentUser?.uid,
              userEmail: currentUser?.email,
              model: targetModel,
            }),
          });

          if (!res.ok) {
            const errorData = await res.json().catch(() => ({}));
            throw new Error(
              errorData.error ||
                `Batch questions request failed with status ${res.status}`,
            );
          }

          const data = await res.json();
          if (data.error) throw new Error(data.error);

          const chapterQuestionsMap = data.chapterQuestions || {};
          for (const ch of chunk) {
            const sanitized = sanitizeQuestions(
              chapterQuestionsMap[ch.chapterNumber],
            );
            if (sanitized) {
              const chIdx = updatedChapters.findIndex(
                (c) => c.chapterNumber === ch.chapterNumber,
              );
              if (chIdx !== -1) {
                updatedChapters[chIdx] = {
                  ...updatedChapters[chIdx],
                  questions: sanitized,
                };
              }
              completedCount++;
              setQuestionsLogs((prev) => [
                ...prev,
                `Questions generated for Chapter ${ch.chapterNumber} (${sanitized.trueFalse.length} T/F, ${sanitized.shortAnswer.length} SA).`,
              ]);
            } else {
              setQuestionsLogs((prev) => [
                ...prev,
                `[Warning] No questions returned for Chapter ${ch.chapterNumber}.`,
              ]);
            }
          }
        }
      }

      onStoryUpdated({
        ...story,
        chapters: [...updatedChapters],
        isUnsaved: true,
      });

      setIsGeneratingQuestions(false);
      setQuestionsStatus('');
      setQuestionsLogs([]);
      setQuestionsError(null);

      showAlert(
        'Questions Complete',
        `Comprehension questions have been generated for ${completedCount} chapter(s).`,
        'info',
      );
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        showAlert(
          'Generation Canceled',
          'Question generation was canceled by user.',
          'info',
        );
        setIsGeneratingQuestions(false);
        setQuestionsStatus('');
        setQuestionsLogs([]);
        setQuestionsError(null);
      } else {
        setQuestionsError(
          e.message || 'An error occurred while generating chapter questions.',
        );
      }
    } finally {
      questionsAbortControllerRef.current = null;
    }
  };

  return {
    isGenerating,
    isAutoGenerating,
    isAutoGenerationPaused,
    activeJobMode,
    generationLogs,
    generationStatus,
    isGeneratingGlossary,
    glossaryStatus,
    glossaryLogs,
    glossaryError,
    isGeneratingQuestions,
    questionsStatus,
    questionsLogs,
    questionsError,
    handleInitiateStory,
    handleImportTextStory,
    handleConvertStory,
    handleContinueConversion,
    handleGenerateNextChapter,
    handleRegenerateChapter,
    handleAutoGenerateRemaining,
    handleGenerateGlossary,
    handleGenerateQuestions,
    handleCancelQuestions,
    handleCancelGeneration,
  };
};
