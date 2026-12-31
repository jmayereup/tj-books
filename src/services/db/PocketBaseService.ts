import type {
  Chapter,
  ConsistencyAudit,
  DeletionFlag,
  GenerationLimitData,
  LookupLimitData,
  RecentlyReadItem,
  Story,
  StoryBible,
  StoryHighlight,
  UserProfileData,
  UserStreakData,
  VocabularyTerm,
} from '../../types';
import { debounce } from '../../utils/debounce';
import {
  calculateStreakFromHistory,
  getLocalTodayStr,
  getLocalYesterdayStr,
  pruneActivityHistory,
} from '../../utils/streakUtils';
import { pb } from '../pocketbase';
import type {
  IDatabaseService,
  MetadataOptions,
  ProfileUpdatePayload,
  StoryMetadataUpdate,
} from './DatabaseService';
import type {
  SavedWordsResponse,
  StoriesResponse,
  UsersResponse,
} from './pocketbase-types';

type AppUsersResponse = UsersResponse<
  any, // beginnerLessons
  string[], // bookshelf
  GenerationLimitData, // generationLimitData
  any, // personalWordBank
  any, // playlist
  RecentlyReadItem[], // recentlyRead
  VocabularyTerm[], // savedVocab
  UserStreakData // streak
>;

type AppStoriesResponse = StoriesResponse<
  Chapter[], // chapters
  any, // completedBy
  ConsistencyAudit[], // consistencyAudits
  Record<string, number>, // ratings
  StoryBible // storyBible
>;

function escapePbFilterValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function buildWordMatchFilter(userId: string, word: string): string {
  const safeUser = escapePbFilterValue(userId);
  const safeWord = escapePbFilterValue(word);
  const safeLower = escapePbFilterValue(word.toLowerCase());
  if (safeWord === safeLower) {
    return `user = "${safeUser}" && word = "${safeWord}"`;
  }
  return `user = "${safeUser}" && (word = "${safeWord}" || word = "${safeLower}")`;
}

function readPendingDeletionFlags(): DeletionFlag[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const existing = localStorage.getItem('pending_deletion_flags');
    return existing ? (JSON.parse(existing) as DeletionFlag[]) : [];
  } catch {
    return [];
  }
}

function writePendingDeletionFlags(flags: DeletionFlag[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem('pending_deletion_flags', JSON.stringify(flags));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export class PocketBaseService implements IDatabaseService {
  // ── Stories ────────────────────────────────────────────────────────────────

  async createStory(story: Story): Promise<void> {
    // Strip client-only fields (e.g., isUnsaved)
    const { isUnsaved, ...pbStory } = story as any;

    if (pbStory.isCompleted) {
      pbStory.promptNotes = '';
      pbStory.outline = '';
      delete pbStory.storyBible;
      delete pbStory.consistencyAudits;
      pbStory.toneRefreshGuidance = '';
    }

    // Clean null/undefined values for numeric & optional schema fields
    if (pbStory.thinkingBudget == null) delete pbStory.thinkingBudget;
    if (pbStory.temperature == null) delete pbStory.temperature;
    if (pbStory.storyBible == null) delete pbStory.storyBible;
    if (pbStory.consistencyAudits == null) delete pbStory.consistencyAudits;
    delete pbStory.coverModel;

    // Never wipe out an existing cover when updating or creating if the client has an empty/unset cover
    if (
      !pbStory.cover ||
      (typeof pbStory.cover === 'string' && pbStory.cover.trim() === '')
    ) {
      delete pbStory.cover;
    }

    try {
      const { id, ...updateData } = pbStory;
      await pb.collection('stories').update(pbStory.id, updateData);
    } catch (error: any) {
      if (error.status === 404) {
        // PocketBase allows explicit record ID creation if provided
        console.log(
          '[PocketBase] Creating story with id:',
          pbStory.id,
          'payload keys:',
          Object.keys(pbStory),
        );
        try {
          await pb.collection('stories').create(pbStory);
        } catch (createError: any) {
          const responseData =
            createError?.response?.data || createError?.data || {};
          if (responseData?.id?.code === 'validation_not_unique') {
            // Story was pre-created (e.g., by tj-gen during outline autosave).
            // Attempt update on pre-existing record.
            console.log(
              '[PocketBase] Story pre-exists (validation_not_unique), updating id:',
              pbStory.id,
            );
            const { id, ...updatePayload } = pbStory;
            await pb.collection('stories').update(pbStory.id, updatePayload);
            return;
          }

          console.error(
            '[PocketBase] 400 create error response:',
            JSON.stringify(
              createError?.response ?? createError?.data ?? createError,
              null,
              2,
            ),
          );
          console.error(
            '[PocketBase] Payload that failed:',
            JSON.stringify(pbStory, null, 2),
          );

          throw createError;
        }
      } else {
        throw error;
      }
    }
  }

  async fetchStory(storyId: string): Promise<Story | null> {
    try {
      const record = await pb
        .collection('stories')
        .getOne<AppStoriesResponse>(storyId);
      const storyObj = record as unknown as Story;
      try {
        const safeStory = escapePbFilterValue(storyId);
        const [comps, ratingRecords] = await Promise.all([
          pb.collection('story_completions').getFullList({
            filter: `story = "${safeStory}"`,
            fields: 'user,timesRead',
          }),
          pb.collection('story_ratings').getFullList({
            filter: `story = "${safeStory}"`,
            fields: 'user,rating',
          }),
        ]);
        const completedBy: Record<string, number> = {};
        let totalReads = 0;
        for (const c of comps) {
          totalReads += c.timesRead ?? 0;
          if (c.user) {
            completedBy[c.user] =
              (completedBy[c.user] ?? 0) + (c.timesRead ?? 0);
          }
        }
        storyObj.completedBy = completedBy;
        storyObj.totalReads = totalReads;

        const ratings: Record<string, number> = {};
        for (const r of ratingRecords) {
          if (r.user && typeof r.rating === 'number') {
            ratings[r.user] = r.rating;
          }
        }
        storyObj.ratings = ratings;
      } catch (compError) {
        console.warn(
          `[PocketBaseService] Failed to load completions/ratings for story ${storyId}:`,
          compError,
        );
      }
      return storyObj;
    } catch (error: any) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  async fetchPrivateStories(userId: string): Promise<Story[]> {
    const records = await pb
      .collection('stories')
      .getFullList<AppStoriesResponse>({
        filter: `creatorId = "${userId}" && isPublic = false`,
        sort: '-createdAt',
      });
    try {
      const safeUser = escapePbFilterValue(userId);
      const [comps, ratingRecords] = await Promise.all([
        pb.collection('story_completions').getFullList({
          filter: `user = "${safeUser}"`,
          fields: 'story,user,timesRead',
        }),
        pb.collection('story_ratings').getFullList({
          filter: `user = "${safeUser}"`,
          fields: 'story,user,rating',
        }),
      ]);
      const userCompletions: Record<string, number> = {};
      for (const c of comps) {
        if (c.story) {
          userCompletions[c.story] =
            (userCompletions[c.story] ?? 0) + (c.timesRead ?? 0);
        }
      }
      const userRatings: Record<string, number> = {};
      for (const r of ratingRecords) {
        if (r.story && typeof r.rating === 'number') {
          userRatings[r.story] = r.rating;
        }
      }
      return records.map((r: any) => ({
        ...r,
        completedBy: {
          [userId]: userCompletions[r.id] ?? 0,
        },
        totalReads: userCompletions[r.id] ?? 0,
        ratings: userRatings[r.id] ? { [userId]: userRatings[r.id] } : {},
      })) as unknown as Story[];
    } catch (compError) {
      console.warn(
        '[PocketBaseService] Failed to load completions/ratings for private stories:',
        compError,
      );
      return records as unknown as Story[];
    }
  }

  async fetchStoriesMetadata(options: MetadataOptions = {}): Promise<Story[]> {
    const params = new URLSearchParams();
    if (options.refresh) params.append('refresh', 'true');
    if (options.storyId) params.append('storyId', options.storyId);
    if (options.deleteId) params.append('deleteId', options.deleteId);
    if (options.forceAll) params.append('forceAll', 'true');

    const queryString = params.toString();
    const url = queryString
      ? `/api/stories/metadata?${queryString}`
      : '/api/stories/metadata';

    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });

    if (!response.ok) {
      throw new Error('Failed to fetch stories metadata cache.');
    }

    return response.json();
  }

  async appendChapterToStory(
    storyId: string,
    updatedChapters: Story['chapters'],
    totalChapters: number,
    creditsCharged?: number,
  ): Promise<void> {
    const isCompleted = (updatedChapters || []).length >= totalChapters;
    const updates: Record<string, any> = {
      chapters: updatedChapters,
      isCompleted,
    };
    if (creditsCharged !== undefined) {
      updates.creditsCharged = creditsCharged;
    }
    if (isCompleted) {
      updates.promptNotes = '';
      updates.outline = '';
      updates.storyBible = null;
      updates.consistencyAudits = null;
      updates.toneRefreshGuidance = '';
    }
    await pb.collection('stories').update(storyId, updates);
  }

  async updateStoryChaptersAndTitle(
    storyId: string,
    chapters: Story['chapters'],
    title?: string,
    totalChapters?: number,
    isCompleted?: boolean,
    description?: string,
    regenerationsCount?: number,
    creditsCharged?: number,
  ): Promise<void> {
    const updates: Record<string, any> = {
      chapters,
    };
    if (title !== undefined) updates.title = title;
    if (totalChapters !== undefined) updates.totalChapters = totalChapters;
    if (isCompleted !== undefined) updates.isCompleted = isCompleted;
    if (description !== undefined) updates.description = description;
    if (regenerationsCount !== undefined)
      updates.regenerationsCount = regenerationsCount;
    if (creditsCharged !== undefined) updates.creditsCharged = creditsCharged;

    if (updates.isCompleted) {
      updates.promptNotes = '';
      updates.outline = '';
      updates.storyBible = null;
      updates.consistencyAudits = null;
      updates.toneRefreshGuidance = '';
    }
    await pb.collection('stories').update(storyId, updates);
  }

  async updateStoryDescription(
    storyId: string,
    description: string,
    title?: string,
  ): Promise<void> {
    const updates: Record<string, string> = { description };
    if (title !== undefined) {
      updates.title = title;
    }
    await pb.collection('stories').update(storyId, updates);
  }

  async updateStoryMetadata(
    storyId: string,
    updates: StoryMetadataUpdate,
  ): Promise<void> {
    const payload: Record<string, string> = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined)
      payload.description = updates.description;
    if (updates.cefrLevel !== undefined) payload.cefrLevel = updates.cefrLevel;
    if (updates.genre !== undefined) payload.genre = updates.genre;
    if (updates.language !== undefined) payload.language = updates.language;
    if (updates.translationLanguage !== undefined)
      payload.translationLanguage = updates.translationLanguage;
    if (updates.editionGroupId !== undefined)
      payload.editionGroupId = updates.editionGroupId;
    if (updates.editionKey !== undefined)
      payload.editionKey = updates.editionKey;

    if (Object.keys(payload).length === 0) return;
    await pb.collection('stories').update(storyId, payload);
  }

  async updateStoryVisibility(
    storyId: string,
    isPublic: boolean,
  ): Promise<void> {
    await pb.collection('stories').update(storyId, { isPublic });
  }

  async updateStoryModel(storyId: string, model: string): Promise<void> {
    await pb.collection('stories').update(storyId, { model });
  }

  async updateStoryBible(storyId: string, bible: StoryBible): Promise<void> {
    await pb.collection('stories').update(storyId, { storyBible: bible });
  }

  async updateStoryOutline(storyId: string, outline: string): Promise<void> {
    await pb.collection('stories').update(storyId, { outline });
  }

  async updateToneRefreshGuidance(
    storyId: string,
    guidance: string,
  ): Promise<void> {
    await pb
      .collection('stories')
      .update(storyId, { toneRefreshGuidance: guidance });
  }

  async addConsistencyAudit(
    storyId: string,
    audit: ConsistencyAudit,
  ): Promise<void> {
    const record = await pb
      .collection('stories')
      .getOne<AppStoriesResponse>(storyId, { fields: 'consistencyAudits' });
    const audits = [...(record.consistencyAudits ?? []), audit];
    await pb
      .collection('stories')
      .update(storyId, { consistencyAudits: audits });
  }

  async rateStory(
    storyId: string,
    userId: string,
    rating: number,
  ): Promise<void> {
    const safeStory = escapePbFilterValue(storyId);
    const safeUser = escapePbFilterValue(userId);
    const records = await pb.collection('story_ratings').getList(1, 1, {
      filter: `story = "${safeStory}" && user = "${safeUser}"`,
    });

    if (records.items.length > 0) {
      await pb.collection('story_ratings').update(records.items[0].id, {
        rating,
      });
    } else {
      await pb.collection('story_ratings').create({
        story: storyId,
        user: userId,
        rating,
      });
    }
  }

  async incrementStoryCompletion(
    storyId: string,
    userId: string,
  ): Promise<void> {
    try {
      const records = await pb.collection('story_completions').getList(1, 1, {
        filter: `story = "${storyId}" && user = "${userId}"`,
      });

      if (records.items.length > 0) {
        const existing = records.items[0];
        const timesRead = (existing.timesRead ?? 0) + 1;
        await pb.collection('story_completions').update(existing.id, {
          timesRead,
        });
      } else {
        await pb.collection('story_completions').create({
          story: storyId,
          user: userId,
          timesRead: 1,
        });
      }
    } catch (error: any) {
      console.error(
        '[PocketBaseService] Failed to increment story completion:',
        error,
      );
      throw error;
    }
  }

  async decrementStoryCompletion(
    storyId: string,
    userId: string,
  ): Promise<void> {
    try {
      const records = await pb.collection('story_completions').getList(1, 1, {
        filter: `story = "${storyId}" && user = "${userId}"`,
      });

      if (records.items.length > 0) {
        const existing = records.items[0];
        const timesRead = (existing.timesRead ?? 0) - 1;
        if (timesRead > 0) {
          await pb.collection('story_completions').update(existing.id, {
            timesRead,
          });
        } else {
          await pb.collection('story_completions').delete(existing.id);
        }
      }
    } catch (error: any) {
      console.error(
        '[PocketBaseService] Failed to decrement story completion:',
        error,
      );
      throw error;
    }
  }

  async deleteStory(storyId: string): Promise<void> {
    await pb.collection('stories').delete(storyId);
  }

  async flagStoryForDeletion(
    flag: Omit<DeletionFlag, 'id' | 'createdAt' | 'status'>,
  ): Promise<void> {
    const recordPayload = {
      ...flag,
      createdAt: new Date().toISOString(),
      status: 'pending' as const,
    };
    try {
      await pb.collection('deletion_flags').create(recordPayload);
    } catch (_err) {
      // Local Storage fallback if collection is pending creation
      const list = readPendingDeletionFlags();
      list.push({ ...recordPayload, id: `flag_${Date.now()}` });
      writePendingDeletionFlags(list);
    }
  }

  async fetchPendingDeletionFlags(): Promise<DeletionFlag[]> {
    try {
      const records = await pb.collection('deletion_flags').getFullList({
        filter: 'status = "pending"',
        sort: '-createdAt',
      });
      return records.map((r: any) => ({
        id: r.id,
        storyId: r.storyId,
        storyTitle: r.storyTitle || 'Untitled Story',
        flaggerId: r.flaggerId,
        flaggerEmail: r.flaggerEmail,
        reason: r.reason,
        comment: r.comment,
        createdAt: r.createdAt,
        status: r.status,
      }));
    } catch (_err) {
      // Local Storage fallback
      return readPendingDeletionFlags().filter((f) => f.status === 'pending');
    }
  }

  async resolveDeletionFlag(
    flagId: string,
    action: 'approved' | 'dismissed',
    storyId?: string,
  ): Promise<void> {
    if (action === 'approved' && storyId) {
      try {
        await this.deleteStory(storyId);
      } catch (e) {
        console.error('Error deleting story during flag resolution:', e);
      }
    }
    try {
      await pb.collection('deletion_flags').update(flagId, {
        status: 'resolved',
      });
    } catch (_err) {
      // Local Storage fallback
      const list = readPendingDeletionFlags();
      if (list.length > 0) {
        const updated = list.map((f) =>
          f.id === flagId ? { ...f, status: 'resolved' as const } : f,
        );
        writePendingDeletionFlags(updated);
      }
    }
  }

  async fetchCopyrightFlaggedStories(): Promise<Story[]> {
    const records = await pb
      .collection('stories')
      .getFullList<AppStoriesResponse>({
        filter: 'copyrightFlag = true',
        sort: '-updated',
      });
    return (records as unknown as Story[]) || [];
  }

  async setStoryCopyrightFlag(
    storyId: string,
    flagged: boolean,
    reason?: string,
    source: 'admin' | 'backfill' | 'user' = 'admin',
  ): Promise<void> {
    const payload: Record<string, unknown> = {
      copyrightFlag: flagged,
      copyrightFlagSource: flagged ? source : null,
      copyrightFlagReason: flagged ? reason || null : null,
      copyrightFlaggedAt: flagged ? new Date().toISOString() : null,
    };
    if (flagged) payload.isPublic = false;
    await pb.collection('stories').update(storyId, payload);
  }

  // ── User profile ───────────────────────────────────────────────────────────

  async fetchUserProfile(userId: string): Promise<UserProfileData | null> {
    try {
      const record = await pb
        .collection('users')
        .getOne<AppUsersResponse>(userId);

      const parseJsonField = (field: any) => {
        if (field === null || field === undefined || field === '') return null;
        if (typeof field === 'object') return field;
        if (typeof field === 'string') {
          try {
            return JSON.parse(field);
          } catch (_e) {
            return null;
          }
        }
        return null;
      };

      return {
        savedVocab: [], // No longer pulled from users JSON field, handled by fetchUserVocab
        lookupLimitData: parseJsonField(record.lookupLimitData),
        bookshelf: Array.isArray(record.bookshelf)
          ? record.bookshelf
          : (parseJsonField(record.bookshelf) ?? []),
        isPaid: record.isPaid === true,
        generationLimitData: parseJsonField(record.generationLimitData),
        recentlyRead: Array.isArray(record.recentlyRead)
          ? record.recentlyRead
          : (parseJsonField(record.recentlyRead) ?? []),
        streak: parseJsonField(record.streak),
        notificationPrefs: parseJsonField(record.notificationPrefs),
        translationTargetLanguage: record.translationTargetLanguage || null,
        readerFontSize: record.readerFontSize,
        readerUseSerif: record.readerUseSerif,
      };
    } catch (error: any) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  async fetchUserVocab(userId: string): Promise<VocabularyTerm[]> {
    try {
      const records = await pb
        .collection('saved_words')
        .getFullList<SavedWordsResponse>({
          filter: `user = "${userId}"`,
          sort: '-id',
        });

      return records.map((record) => ({
        id: record.id,
        word: record.word,
        partOfSpeech: record.partOfSpeech || '',
        definition: record.definition,
        contextSentence: record.contextSentence || '',
        language: record.language || '',
        transliteration: record.transliteration || '',
        nextReviewDate: record.nextReviewDate || undefined,
        repetition: record.repetition,
        interval: record.interval,
        easeFactor: record.easeFactor,
      }));
    } catch (error: any) {
      console.error('[PocketBaseService] fetchUserVocab error:', error);
      return [];
    }
  }

  async saveWord(
    userId: string,
    term: VocabularyTerm,
  ): Promise<VocabularyTerm> {
    const payload = {
      user: userId,
      word: term.word,
      partOfSpeech: term.partOfSpeech,
      definition: term.definition,
      contextSentence: term.contextSentence,
      language: term.language,
      transliteration: term.transliteration,
      nextReviewDate: term.nextReviewDate,
      repetition: term.repetition,
      interval: term.interval,
      easeFactor: term.easeFactor,
    };

    if (term.id) {
      const updated = await pb
        .collection('saved_words')
        .update<SavedWordsResponse>(term.id, payload);
      return { ...term, id: updated.id };
    } else {
      // Check if it already exists to avoid duplicates
      const existing = await pb
        .collection('saved_words')
        .getList<SavedWordsResponse>(1, 1, {
          filter: buildWordMatchFilter(userId, term.word),
        });
      if (existing.items.length > 0) {
        const updated = await pb
          .collection('saved_words')
          .update<SavedWordsResponse>(existing.items[0].id, payload);
        return { ...term, id: updated.id };
      }
      const created = await pb
        .collection('saved_words')
        .create<SavedWordsResponse>(payload);
      return { ...term, id: created.id };
    }
  }

  async deleteWord(userId: string, wordText: string): Promise<void> {
    const existing = await pb
      .collection('saved_words')
      .getList<SavedWordsResponse>(1, 1, {
        filter: buildWordMatchFilter(userId, wordText),
      });
    if (existing.items.length > 0) {
      await pb.collection('saved_words').delete(existing.items[0].id);
    }
  }

  async saveUserLookupLimit(
    userId: string,
    data: LookupLimitData,
  ): Promise<void> {
    await pb
      .collection('users')
      .update(userId, { lookupLimitData: JSON.stringify(data) });
  }

  saveUserLookupLimitDebounced: ((
    userId: string,
    data: LookupLimitData,
  ) => void) & { flush(): void } = debounce(
    (userId: string, data: LookupLimitData) => {
      this.saveUserLookupLimit(userId, data).catch((err) => {
        console.error('Error saving user lookup limit (debounced):', err);
      });
    },
    3000,
  );

  async saveUserGenerationLimit(
    userId: string,
    data: GenerationLimitData,
  ): Promise<void> {
    await pb.collection('users').update(userId, { generationLimitData: data });
  }

  async saveUserBookshelf(userId: string, bookshelf: string[]): Promise<void> {
    await pb.collection('users').update(userId, { bookshelf });
  }

  async saveUserRecentlyRead(
    userId: string,
    recentlyRead: RecentlyReadItem[],
  ): Promise<void> {
    await pb.collection('users').update(userId, { recentlyRead });
  }

  async saveUserProfileData(
    userId: string,
    data: ProfileUpdatePayload,
  ): Promise<void> {
    const updateData: any = {};
    if (data.bookshelf !== undefined) updateData.bookshelf = data.bookshelf;
    if (data.recentlyRead !== undefined)
      updateData.recentlyRead = data.recentlyRead;
    if (data.lookupLimitData !== undefined) {
      updateData.lookupLimitData = data.lookupLimitData
        ? JSON.stringify(data.lookupLimitData)
        : null;
    }
    if (data.translationTargetLanguage !== undefined) {
      updateData.translationTargetLanguage = data.translationTargetLanguage;
    }
    if (data.readerFontSize !== undefined) {
      updateData.readerFontSize = data.readerFontSize;
    }
    if (data.readerUseSerif !== undefined) {
      updateData.readerUseSerif = data.readerUseSerif;
    }
    if (data.notificationPrefs !== undefined) {
      updateData.notificationPrefs = data.notificationPrefs;
    }

    await pb.collection('users').update(userId, updateData);
  }

  async updateStreak(userId: string, streak: UserStreakData): Promise<void> {
    await pb.collection('users').update(userId, { streak });
  }

  // ── Streaks ────────────────────────────────────────────────────────────────

  private parseStreakField(raw: unknown): UserStreakData {
    const empty: UserStreakData = {
      currentStreak: 0,
      maxStreak: 0,
      lastActiveDate: '',
      activityHistory: [],
    };
    if (!raw) return empty;
    let parsed: any = raw;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch (_e) {
        return empty;
      }
    }
    if (typeof parsed !== 'object' || parsed === null) return empty;
    return {
      currentStreak:
        typeof parsed.currentStreak === 'number' ? parsed.currentStreak : 0,
      maxStreak: typeof parsed.maxStreak === 'number' ? parsed.maxStreak : 0,
      lastActiveDate:
        typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      activityHistory: Array.isArray(parsed.activityHistory)
        ? parsed.activityHistory
        : [],
    };
  }

  getLocalTodayStr(): string {
    return getLocalTodayStr();
  }

  getLocalYesterdayStr(): string {
    return getLocalYesterdayStr();
  }

  async checkAndSyncStreakState(userId: string): Promise<UserStreakData> {
    const record = await pb
      .collection('users')
      .getOne<AppUsersResponse>(userId);

    const currentStreakData = this.parseStreakField(record.streak);

    const { currentStreak, maxStreak, lastActiveDate } =
      calculateStreakFromHistory(currentStreakData.activityHistory || [], {
        previousMaxStreak: currentStreakData.maxStreak,
        previousCurrentStreak: currentStreakData.currentStreak,
        previousLastActiveDate: currentStreakData.lastActiveDate,
      });

    const updated: UserStreakData = {
      currentStreak,
      maxStreak,
      lastActiveDate,
      activityHistory: pruneActivityHistory(
        currentStreakData.activityHistory || [],
      ),
    };

    if (
      updated.currentStreak !== currentStreakData.currentStreak ||
      updated.maxStreak !== currentStreakData.maxStreak ||
      updated.lastActiveDate !== currentStreakData.lastActiveDate ||
      (updated.activityHistory?.length ?? 0) !==
        (currentStreakData.activityHistory?.length ?? 0)
    ) {
      await pb.collection('users').update(userId, { streak: updated });
    }
    return updated;
  }

  async recordDailyActivity(userId: string): Promise<UserStreakData> {
    const record = await pb
      .collection('users')
      .getOne<AppUsersResponse>(userId);
    const todayStr = this.getLocalTodayStr();

    const currentStreakData = this.parseStreakField(record.streak);

    const history = [...(currentStreakData.activityHistory || [])];
    if (!history.includes(todayStr)) {
      history.push(todayStr);
    }

    const { currentStreak, maxStreak, lastActiveDate } =
      calculateStreakFromHistory(history, {
        previousMaxStreak: currentStreakData.maxStreak,
        previousCurrentStreak: currentStreakData.currentStreak,
        previousLastActiveDate: currentStreakData.lastActiveDate,
      });

    const updated: UserStreakData = {
      currentStreak,
      maxStreak,
      lastActiveDate,
      activityHistory: pruneActivityHistory(history),
    };

    await pb.collection('users').update(userId, { streak: updated });
    return updated;
  }

  async syncStreakWithOfflineDates(
    userId: string,
    offlineDates: string[],
  ): Promise<UserStreakData> {
    const record = await pb
      .collection('users')
      .getOne<AppUsersResponse>(userId);

    const currentStreakData = this.parseStreakField(record.streak);

    const combinedHistory = [
      ...(currentStreakData.activityHistory || []),
      ...offlineDates,
    ];

    const { currentStreak, maxStreak, lastActiveDate } =
      calculateStreakFromHistory(combinedHistory, {
        previousMaxStreak: currentStreakData.maxStreak,
        previousCurrentStreak: currentStreakData.currentStreak,
        previousLastActiveDate: currentStreakData.lastActiveDate,
      });

    const updated: UserStreakData = {
      currentStreak,
      maxStreak,
      lastActiveDate,
      activityHistory: pruneActivityHistory(combinedHistory),
    };

    await pb.collection('users').update(userId, { streak: updated });
    return updated;
  }

  // ── Highlights & Notes ────────────────────────────────────────────────────

  async fetchAllUserHighlights(userId: string): Promise<StoryHighlight[]> {
    try {
      const records = await pb.collection('story_highlights').getFullList({
        filter: `user = "${userId}"`,
        sort: '-created',
      });
      return records.map((r: any) => ({
        id: r.id,
        user: r.user,
        story: r.story,
        chapterIndex: r.chapterIndex ?? 0,
        paragraphIndex: r.paragraphIndex ?? 0,
        startOffset: r.startOffset ?? 0,
        endOffset: r.endOffset ?? 0,
        text: r.text || '',
        color: r.color || 'yellow',
        note: r.note || '',
        created: r.created,
        updated: r.updated,
      }));
    } catch (err: any) {
      console.error('[PocketBase] Failed to fetch all user highlights:', err);
      return [];
    }
  }

  async fetchStoryHighlights(
    userId: string,
    storyId: string,
  ): Promise<StoryHighlight[]> {
    try {
      const records = await pb.collection('story_highlights').getFullList({
        filter: `user = "${userId}" && story = "${storyId}"`,
        sort: '+chapterIndex,+paragraphIndex,+startOffset',
      });
      return records.map((r: any) => ({
        id: r.id,
        user: r.user,
        story: r.story,
        chapterIndex: r.chapterIndex,
        paragraphIndex: r.paragraphIndex,
        startOffset: r.startOffset,
        endOffset: r.endOffset,
        text: r.text,
        color: r.color,
        note: r.note || '',
        created: r.created,
        updated: r.updated,
      }));
    } catch (err: any) {
      console.error('[PocketBase] Failed to fetch highlights:', err);
      return [];
    }
  }

  async createStoryHighlight(
    userId: string,
    highlight: Omit<StoryHighlight, 'id' | 'created' | 'updated'>,
  ): Promise<StoryHighlight> {
    const payload = {
      user: userId,
      story: highlight.story,
      chapterIndex: highlight.chapterIndex,
      paragraphIndex: highlight.paragraphIndex,
      startOffset: highlight.startOffset,
      endOffset: highlight.endOffset,
      text: highlight.text,
      color: highlight.color,
      note: highlight.note || '',
    };
    const created: any = await pb
      .collection('story_highlights')
      .create(payload);
    return {
      id: created.id,
      user: created.user,
      story: created.story,
      chapterIndex: created.chapterIndex,
      paragraphIndex: created.paragraphIndex,
      startOffset: created.startOffset,
      endOffset: created.endOffset,
      text: created.text,
      color: created.color,
      note: created.note || '',
      created: created.created,
      updated: created.updated,
    };
  }

  async updateStoryHighlight(
    _userId: string,
    highlightId: string,
    updates: Partial<StoryHighlight>,
  ): Promise<StoryHighlight> {
    const payload: Record<string, any> = {};
    if (updates.color !== undefined) payload.color = updates.color;
    if (updates.note !== undefined) payload.note = updates.note;
    if (updates.text !== undefined) payload.text = updates.text;
    if (updates.startOffset !== undefined)
      payload.startOffset = updates.startOffset;
    if (updates.endOffset !== undefined) payload.endOffset = updates.endOffset;

    const updated: any = await pb
      .collection('story_highlights')
      .update(highlightId, payload);
    return {
      id: updated.id,
      user: updated.user,
      story: updated.story,
      chapterIndex: updated.chapterIndex,
      paragraphIndex: updated.paragraphIndex,
      startOffset: updated.startOffset,
      endOffset: updated.endOffset,
      text: updated.text,
      color: updated.color,
      note: updated.note || '',
      created: updated.created,
      updated: updated.updated,
    };
  }

  async deleteStoryHighlight(
    _userId: string,
    highlightId: string,
  ): Promise<void> {
    await pb.collection('story_highlights').delete(highlightId);
  }
}
