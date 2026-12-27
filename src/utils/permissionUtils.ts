/**
 * Generation and conversion permission helpers.
 *
 * Free users (non-Admin, non-Paid, non-BYOK) cannot create new books from scratch,
 * but can convert existing public library books up to 10 chapters per UTC day.
 */

import { FREE_DAILY_CONVERSION_CHAPTER_LIMIT } from '../constants/models';
import type { GenerationLimitData } from '../types';

export interface PermissionDenied {
  title: string;
  message: string;
}

/**
 * Returns true if the user can create brand-new books (Admin, Paid, or BYOK).
 */
export const canCreateNewBooks = (
  isAdmin: boolean,
  isPaid: boolean,
  customOpenRouterKey: string,
): boolean => isAdmin || isPaid || Boolean(customOpenRouterKey?.trim());

/**
 * Returns true if the user can override default conversion cover/glossary settings
 * (strictly Admin or BYOK users; Free and non-BYOK Paid users cannot override).
 */
export const canOverrideConversionDefaults = (
  isAdmin: boolean,
  customOpenRouterKey?: string | null,
): boolean => isAdmin || Boolean(customOpenRouterKey?.trim());

/**
 * Returns true if the user can edit a story's metadata (Admin or story creator).
 */
export const canEditStoryMetadata = (
  story: { creatorId?: string } | null | undefined,
  currentUser: { uid: string; isAdmin?: boolean } | null | undefined,
): boolean =>
  Boolean(
    story &&
      currentUser &&
      (currentUser.isAdmin === true || story.creatorId === currentUser.uid),
  );

/**
 * Returns the number of chapters the user has converted today (UTC date).
 */
export const getDailyConvertedChaptersUsed = (
  data?: GenerationLimitData | null,
): number => {
  if (!data) return 0;
  const todayUtc = new Date().toISOString().split('T')[0];
  if (data.dailyConvertedChaptersDate === todayUtc) {
    return Number(data.dailyConvertedChapters) || 0;
  }
  return 0;
};

/**
 * Returns remaining daily converted chapters for a free user (0..10).
 */
export const getRemainingFreeConversionChapters = (
  data?: GenerationLimitData | null,
): number =>
  Math.max(
    0,
    FREE_DAILY_CONVERSION_CHAPTER_LIMIT - getDailyConvertedChaptersUsed(data),
  );

/**
 * Checks whether the current user is allowed to convert existing library books.
 * Returns null when permitted, or a { title, message } error when blocked.
 */
export const checkConversionPermission = (
  isAdmin: boolean,
  isPaid: boolean,
  customOpenRouterKey: string,
  generationLimitData?: GenerationLimitData | null,
): PermissionDenied | null => {
  if (canCreateNewBooks(isAdmin, isPaid, customOpenRouterKey)) {
    return null;
  }

  const remaining = getRemainingFreeConversionChapters(generationLimitData);
  if (remaining <= 0) {
    return {
      title: 'Daily Conversion Limit Reached',
      message:
        'Free accounts can convert up to 10 chapters per day. Come back tomorrow to convert more, or add your own OpenRouter API key in Settings for unlimited conversions.',
    };
  }

  return null;
};

/**
 * Checks whether the current user is allowed to trigger a new-book or chapter-creation call.
 *
 * Returns `null` if permitted, or a `PermissionDenied` reason if blocked.
 */
export const checkGenerationPermission = (
  _modelId: string | undefined,
  isPaid: boolean,
  isAdmin: boolean,
  customOpenRouterKey: string,
  _freeModelCount: number = 0,
  _dailyCreditsUsed: number = 0,
  _estimatedCreditsCost: number = 0,
  _chaptersToAdd: number = 0,
  _isEmailVerified: boolean = true,
  _dailyStoriesCreated: number = 0,
  _isNewStory: boolean = false,
): PermissionDenied | null => {
  // Admin, Paid, or users with their own OpenRouter API key can create new books/chapters
  if (canCreateNewBooks(isAdmin, isPaid, customOpenRouterKey)) {
    return null;
  }

  // Free non-BYOK tier: cannot create new books or write new chapters
  return {
    title: 'OpenRouter API Key Required',
    message:
      'Free accounts can convert existing library books (up to 10 chapters/day) but cannot create new books. Add your own OpenRouter API key in Settings to generate new books.',
  };
};
