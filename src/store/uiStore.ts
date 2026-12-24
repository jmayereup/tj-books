import { create } from 'zustand';
import { DEFAULT_COVER_IMAGE_MODEL } from '../constants/models';
import {
  getGuestCompletedStoryIds,
  migrateFromLocalStorage,
  saveGuestCompletedStoryIds,
} from '../services/storage/offlineStorage';
import type { ReaderLineSpacing } from '../types';
import { safeRemoveItem, safeSetItem } from '../utils/safeStorage';

interface UIState {
  isOnline: boolean;
  customOpenRouterKey: string;
  translationTargetLanguage: string | null;
  defaultStoryModel: string;
  defaultGlossaryModel: string;
  defaultTranslationModel: string;
  defaultCoverModel: string;
  readerFontSize: number;
  readerUseSerif: boolean;
  readerTextAlignment: 'left' | 'center' | 'right' | 'justify';
  readerColumnWidth: 'narrow' | 'medium' | 'wide' | 'full';
  readerLineSpacing: ReaderLineSpacing;
  compareSyncScroll: boolean;
  compareMobileLayout: 'tabs' | 'stacked';
  desktopHeaderCollapsed: boolean;
  guestCompletedStoryIds: string[];
  isAgeVerified: boolean;
  setIsOnline: (isOnline: boolean) => void;
  setCustomOpenRouterKey: (key: string) => void;
  setTranslationTargetLanguage: (lang: string | null) => void;
  setDefaultStoryModel: (model: string) => void;
  setDefaultGlossaryModel: (model: string) => void;
  setDefaultTranslationModel: (model: string) => void;
  setDefaultCoverModel: (model: string) => void;
  setReaderFontSize: (size: number) => void;
  setReaderUseSerif: (useSerif: boolean) => void;
  setReaderTextAlignment: (
    alignment: 'left' | 'center' | 'right' | 'justify',
  ) => void;
  setReaderColumnWidth: (
    columnWidth: 'narrow' | 'medium' | 'wide' | 'full',
  ) => void;
  setReaderLineSpacing: (spacing: ReaderLineSpacing) => void;
  setCompareSyncScroll: (sync: boolean) => void;
  setCompareMobileLayout: (layout: 'tabs' | 'stacked') => void;
  setDesktopHeaderCollapsed: (collapsed: boolean) => void;
  setGuestCompletedStoryIds: (ids: string[]) => void;
  addGuestCompletedStoryId: (id: string) => void;
  removeGuestCompletedStoryId: (id: string) => void;
  setIsAgeVerified: (verified: boolean) => void;
  initializeClientState: () => void;
}

export const useUIStore = create<UIState>((set, get) => ({
  isOnline:
    typeof window !== 'undefined' && typeof navigator !== 'undefined'
      ? navigator.onLine
      : true,
  customOpenRouterKey: '',
  translationTargetLanguage: null,
  defaultStoryModel: '~deepseek/deepseek-flash-latest',
  defaultGlossaryModel: '~z-ai/glm-flash-latest',
  defaultTranslationModel: '~z-ai/glm-flash-latest',
  defaultCoverModel: DEFAULT_COVER_IMAGE_MODEL,
  readerFontSize: 18,
  readerUseSerif: true,
  readerTextAlignment: 'justify',
  readerColumnWidth: 'medium',
  readerLineSpacing: 'normal',
  compareSyncScroll: true,
  compareMobileLayout: 'tabs',
  desktopHeaderCollapsed: false,
  guestCompletedStoryIds: [],
  isAgeVerified: false,
  setIsOnline: (isOnline) => set({ isOnline }),
  setIsAgeVerified: (verified) => {
    safeSetItem('tj_age_verified', verified ? 'true' : 'false');
    set({ isAgeVerified: verified });
  },
  setCustomOpenRouterKey: (key) => {
    safeSetItem('custom_openrouter_api_key', key);
    set({ customOpenRouterKey: key });
  },
  setTranslationTargetLanguage: (lang) => {
    if (lang) {
      safeSetItem('translation_target_language', lang);
    } else {
      safeRemoveItem('translation_target_language');
    }
    set({ translationTargetLanguage: lang });
  },
  setDefaultStoryModel: (model) => {
    if (model) {
      safeSetItem('custom_default_story_model', model);
    } else {
      safeRemoveItem('custom_default_story_model');
    }
    set({ defaultStoryModel: model || '~deepseek/deepseek-flash-latest' });
  },
  setDefaultGlossaryModel: (model) => {
    if (model) {
      safeSetItem('custom_default_glossary_model', model);
    } else {
      safeRemoveItem('custom_default_glossary_model');
    }
    set({ defaultGlossaryModel: model || '~z-ai/glm-flash-latest' });
  },
  setDefaultTranslationModel: (model) => {
    if (model) {
      safeSetItem('custom_default_translation_model', model);
    } else {
      safeRemoveItem('custom_default_translation_model');
    }
    set({ defaultTranslationModel: model || '~z-ai/glm-flash-latest' });
  },
  setDefaultCoverModel: (model) => {
    if (model) {
      safeSetItem('custom_default_cover_model', model);
    } else {
      safeRemoveItem('custom_default_cover_model');
    }
    set({ defaultCoverModel: model || DEFAULT_COVER_IMAGE_MODEL });
  },
  setReaderFontSize: (size) => {
    const validatedSize =
      typeof size === 'number' && size >= 14 && size <= 26 ? size : 18;
    safeSetItem('reader-font-size', validatedSize.toString());
    set({ readerFontSize: validatedSize });
  },
  setReaderUseSerif: (useSerif) => {
    safeSetItem('reader-use-serif', useSerif.toString());
    set({ readerUseSerif: useSerif });
  },
  setReaderTextAlignment: (alignment) => {
    safeSetItem('reader-text-alignment', alignment);
    set({ readerTextAlignment: alignment });
  },
  setReaderColumnWidth: (columnWidth) => {
    safeSetItem('reader-column-width', columnWidth);
    set({ readerColumnWidth: columnWidth });
  },
  setReaderLineSpacing: (spacing) => {
    const validatedSpacing: ReaderLineSpacing =
      spacing === 'tight' ||
      spacing === 'normal' ||
      spacing === 'relaxed' ||
      spacing === 'loose'
        ? spacing
        : 'normal';
    safeSetItem('reader-line-spacing', validatedSpacing);
    set({ readerLineSpacing: validatedSpacing });
  },
  setCompareSyncScroll: (sync) => {
    safeSetItem('reader-compare-sync-scroll', sync ? 'true' : 'false');
    set({ compareSyncScroll: sync });
  },
  setCompareMobileLayout: (layout) => {
    const validated: 'tabs' | 'stacked' =
      layout === 'stacked' ? 'stacked' : 'tabs';
    safeSetItem('reader-compare-mobile-layout', validated);
    set({ compareMobileLayout: validated });
  },
  setDesktopHeaderCollapsed: (collapsed) => {
    safeSetItem('desktop-header-collapsed', collapsed ? 'true' : 'false');
    set({ desktopHeaderCollapsed: collapsed });
  },
  setGuestCompletedStoryIds: (ids) => {
    set({ guestCompletedStoryIds: ids });
    saveGuestCompletedStoryIds(ids);
  },
  addGuestCompletedStoryId: (id) => {
    const current = get().guestCompletedStoryIds;
    if (!current.includes(id)) {
      const updated = [...current, id];
      set({ guestCompletedStoryIds: updated });
      saveGuestCompletedStoryIds(updated);
    }
  },
  removeGuestCompletedStoryId: (id) => {
    const current = get().guestCompletedStoryIds;
    const updated = current.filter((item) => item !== id);
    set({ guestCompletedStoryIds: updated });
    saveGuestCompletedStoryIds(updated);
  },
  initializeClientState: () => {
    if (typeof localStorage !== 'undefined') {
      const key = localStorage.getItem('custom_openrouter_api_key') || '';
      const lang = localStorage.getItem('translation_target_language') || null;
      let storyModel =
        localStorage.getItem('custom_default_story_model') ||
        '~deepseek/deepseek-flash-latest';
      if (
        storyModel === 'deepseek/deepseek-v4.1-flash' ||
        storyModel === 'deepseek/deepseek-v4-flash' ||
        storyModel === 'deepseek/deepseek-chat'
      ) {
        storyModel = '~deepseek/deepseek-flash-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (
        storyModel === 'deepseek/deepseek-pro-latest' ||
        storyModel === 'deepseek/deepseek-r1'
      ) {
        storyModel = '~deepseek/deepseek-pro-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (
        storyModel === 'anthropic/claude-sonnet-5' ||
        storyModel === 'anthropic/claude-sonnet-latest'
      ) {
        storyModel = '~anthropic/claude-sonnet-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (
        storyModel === 'anthropic/claude-opus-latest' ||
        storyModel === 'anthropic/claude-opus'
      ) {
        storyModel = '~anthropic/claude-opus-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (storyModel === 'z-ai/glm-5.3-flash') {
        storyModel = '~z-ai/glm-flash-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (
        storyModel === 'google/gemini-3.6-flash' ||
        storyModel === 'google/gemini-flash-latest' ||
        storyModel === '~google/gemini-hydrogen-latest' ||
        storyModel === 'google/gemini-hydrogen-latest'
      ) {
        storyModel = '~google/gemini-flash-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (storyModel === 'google/gemini-pro-latest') {
        storyModel = '~google/gemini-pro-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (storyModel === 'openai/gpt-chat-latest') {
        storyModel = '~openai/gpt-sol-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (storyModel === '~openai/gpt-mini-latest') {
        storyModel = '~openai/gpt-luna-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (storyModel === 'google/gemini-2.5-flash-lite') {
        storyModel = '~z-ai/glm-flash-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      } else if (storyModel === 'meta/muse-spark-1.3-contributor') {
        storyModel = '~deepseek/deepseek-flash-latest';
        localStorage.setItem('custom_default_story_model', storyModel);
      }
      let glossaryModel =
        localStorage.getItem('custom_default_glossary_model') ||
        '~z-ai/glm-flash-latest';
      if (
        glossaryModel === 'google/gemini-3.6-flash' ||
        glossaryModel === 'google/gemini-flash-latest' ||
        glossaryModel === '~google/gemini-hydrogen-latest' ||
        glossaryModel === 'google/gemini-hydrogen-latest'
      ) {
        glossaryModel = '~google/gemini-flash-latest';
        localStorage.setItem('custom_default_glossary_model', glossaryModel);
      } else if (glossaryModel === 'google/gemini-pro-latest') {
        glossaryModel = '~google/gemini-pro-latest';
        localStorage.setItem('custom_default_glossary_model', glossaryModel);
      } else if (
        glossaryModel === 'z-ai/glm-5.3-flash' ||
        glossaryModel === 'google/gemini-2.5-flash-lite'
      ) {
        glossaryModel = '~z-ai/glm-flash-latest';
        localStorage.setItem('custom_default_glossary_model', glossaryModel);
      } else if (glossaryModel === 'meta/muse-spark-1.3-contributor') {
        glossaryModel = '~deepseek/deepseek-flash-latest';
        localStorage.setItem('custom_default_glossary_model', glossaryModel);
      }
      let translationModel =
        localStorage.getItem('custom_default_translation_model') ||
        '~z-ai/glm-flash-latest';
      if (
        translationModel === 'google/gemini-3.6-flash' ||
        translationModel === 'google/gemini-flash-latest' ||
        translationModel === '~google/gemini-hydrogen-latest' ||
        translationModel === 'google/gemini-hydrogen-latest'
      ) {
        translationModel = '~google/gemini-flash-latest';
        localStorage.setItem(
          'custom_default_translation_model',
          translationModel,
        );
      } else if (translationModel === 'google/gemini-pro-latest') {
        translationModel = '~google/gemini-pro-latest';
        localStorage.setItem(
          'custom_default_translation_model',
          translationModel,
        );
      } else if (
        translationModel === 'z-ai/glm-5.3-flash' ||
        translationModel === 'google/gemini-2.5-flash-lite'
      ) {
        translationModel = '~z-ai/glm-flash-latest';
        localStorage.setItem(
          'custom_default_translation_model',
          translationModel,
        );
      } else if (translationModel === 'meta/muse-spark-1.3-contributor') {
        translationModel = '~deepseek/deepseek-flash-latest';
        localStorage.setItem(
          'custom_default_translation_model',
          translationModel,
        );
      }
      let coverModel =
        localStorage.getItem('custom_default_cover_model') ||
        DEFAULT_COVER_IMAGE_MODEL;
      if (coverModel === 'meta/muse-image') {
        coverModel = 'meta/muse-image-2';
        localStorage.setItem('custom_default_cover_model', coverModel);
      }
      const sizeVal = localStorage.getItem('reader-font-size');
      let size = sizeVal ? Number.parseInt(sizeVal, 10) : 18;
      if (Number.isNaN(size) || size < 14 || size > 26) {
        size = 18;
      }
      const serifVal = localStorage.getItem('reader-use-serif');
      const serif = serifVal !== null ? serifVal === 'true' : true;
      const alignVal = localStorage.getItem('reader-text-alignment');
      const align =
        alignVal === 'left' ||
        alignVal === 'center' ||
        alignVal === 'right' ||
        alignVal === 'justify'
          ? alignVal
          : 'justify';
      const widthVal = localStorage.getItem('reader-column-width');
      const width =
        widthVal === 'narrow' ||
        widthVal === 'medium' ||
        widthVal === 'wide' ||
        widthVal === 'full'
          ? widthVal
          : 'medium';
      const spacingVal = localStorage.getItem('reader-line-spacing');
      const spacing: ReaderLineSpacing =
        spacingVal === 'tight' ||
        spacingVal === 'normal' ||
        spacingVal === 'relaxed' ||
        spacingVal === 'loose'
          ? spacingVal
          : 'normal';
      const compareSyncScrollVal = localStorage.getItem(
        'reader-compare-sync-scroll',
      );
      const compareSyncScroll =
        compareSyncScrollVal !== null ? compareSyncScrollVal === 'true' : true;
      const compareMobileLayoutVal = localStorage.getItem(
        'reader-compare-mobile-layout',
      );
      const compareMobileLayout: 'tabs' | 'stacked' =
        compareMobileLayoutVal === 'stacked' ? 'stacked' : 'tabs';
      const desktopHeaderCollapsed =
        localStorage.getItem('desktop-header-collapsed') === 'true';
      const ageVerified = localStorage.getItem('tj_age_verified') === 'true';
      set({
        customOpenRouterKey: key,
        translationTargetLanguage: lang,
        defaultStoryModel: storyModel,
        defaultGlossaryModel: glossaryModel,
        defaultTranslationModel: translationModel,
        defaultCoverModel: coverModel,
        readerFontSize: size,
        readerUseSerif: serif,
        readerTextAlignment: align,
        readerColumnWidth: width,
        readerLineSpacing: spacing,
        compareSyncScroll,
        compareMobileLayout,
        desktopHeaderCollapsed,
        isAgeVerified: ageVerified,
      });

      // Background migration and guest completed story IDs load
      (async () => {
        try {
          await migrateFromLocalStorage();
          const ids = await getGuestCompletedStoryIds();
          set({ guestCompletedStoryIds: ids });
        } catch (e) {
          console.error(
            '[uiStore] Failed to initialize offline storage/migration:',
            e,
          );
        }
      })();
    }
    if (typeof navigator !== 'undefined') {
      set({ isOnline: navigator.onLine });
    }
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () =>
    useUIStore.getState().setIsOnline(true),
  );
  window.addEventListener('offline', () =>
    useUIStore.getState().setIsOnline(false),
  );
}
