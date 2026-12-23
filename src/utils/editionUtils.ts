import type { IUser } from '../services/types';
import {
  getLanguageCodeFromName,
  type Story,
  SUPPORTED_LANGUAGES,
} from '../types';

const CEFR_ORDER: Record<string, number> = {
  'pre-a1': 0,
  a1: 1,
  a2: 2,
  b1: 3,
  b2: 4,
  c1: 5,
};

/**
 * Returns whether a story supports side-by-side chapter reading.
 * Embedded Gemini storybooks and external links lack structured chapters.
 */
export function isComparableStory(story: Story | null | undefined): boolean {
  if (!story) return false;
  if (story.sourceType === 'gemini_storybook') return false;
  if (story.embedUrl) return false;
  return true;
}

/**
 * Returns true if two stories belong to the same edition group / conversion lineage.
 */
export function isSameEditionFamily(a: Story, b: Story): boolean {
  const groupA = a.editionGroupId || a.id;
  const groupB = b.editionGroupId || b.id;
  return (
    groupA === groupB ||
    a.sourceStoryId === b.id ||
    b.sourceStoryId === a.id ||
    a.sourceStoryId === groupB ||
    b.sourceStoryId === groupA
  );
}

/**
 * Collects all unique comparable stories belonging to the same edition family
 * as `sourceStory`, filtered by visibility permissions for `currentUser`.
 */
export function getStoryEditionFamily(
  sourceStory: Story,
  allStories: Story[],
  currentUser?: IUser | null,
): Story[] {
  const groupId = sourceStory.editionGroupId || sourceStory.id;
  const seen = new Set<string>();
  const matches: Story[] = [];

  for (const s of [sourceStory, ...allStories]) {
    if (!s || seen.has(s.id)) continue;
    if (!isComparableStory(s)) continue;

    const isPublicReadable =
      s.isPublic !== false && s.copyrightFlag !== true;
    const isOwnerOrAdmin = Boolean(
      currentUser &&
        (s.creatorId === currentUser.uid || currentUser.isAdmin === true),
    );
    if (!isPublicReadable && !isOwnerOrAdmin) continue;

    const sGroup = s.editionGroupId || s.id;
    if (
      s.id === groupId ||
      sGroup === groupId ||
      s.sourceStoryId === sourceStory.id ||
      s.sourceStoryId === groupId ||
      sourceStory.sourceStoryId === s.id ||
      sourceStory.sourceStoryId === sGroup
    ) {
      seen.add(s.id);
      matches.push(s);
    }
  }

  return matches;
}

/**
 * Returns sibling editions of `sourceStory` (excluding `sourceStory` itself),
 * sorted by language name then CEFR difficulty order.
 */
export function getSiblingEditions(
  sourceStory: Story,
  allStories: Story[],
  currentUser?: IUser | null,
): Story[] {
  return getStoryEditionFamily(sourceStory, allStories, currentUser)
    .filter((s) => s.id !== sourceStory.id)
    .sort((a, b) => {
      const langCmp = (a.language || '').localeCompare(b.language || '');
      if (langCmp !== 0) return langCmp;
      const levelA = CEFR_ORDER[(a.cefrLevel || '').toLowerCase()] ?? 99;
      const levelB = CEFR_ORDER[(b.cefrLevel || '').toLowerCase()] ?? 99;
      if (levelA !== levelB) return levelA - levelB;
      return (a.translationLanguage || '').localeCompare(
        b.translationLanguage || '',
      );
    });
}

/**
 * Looks up the emoji flag for a language name or code.
 */
export function getLanguageFlag(languageName: string | undefined): string {
  if (!languageName) return '📖';
  const code = getLanguageCodeFromName(languageName);
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found?.flag || '🌐';
}

/**
 * Formats a compact edition badge string, e.g.:
 * "🇪🇸 Spanish · B1" or "🇹🇭 Thai · A1 (English)".
 */
export function formatEditionBadge(story: Story): string {
  const flag = getLanguageFlag(story.language);
  const base = `${flag} ${story.language} · ${story.cefrLevel}`;
  const lvl = (story.cefrLevel || '').toLowerCase();
  if ((lvl === 'pre-a1' || lvl === 'a1') && story.translationLanguage) {
    return `${base} (${story.translationLanguage})`;
  }
  return base;
}
