import { WifiOff } from 'lucide-react';
import StoryConfigForm from '../components/StoryConfigForm';
import type { ImportTextConfig } from '../hooks/useStoryGeneration';
import type { GenerationLimitData } from '../services/db';
import type { IUser } from '../services/types';
import type { Story } from '../types';

interface CreateStoryConfig {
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
}

interface CreatePageProps {
  isOnline: boolean;
  handleInitiateStory: (config: CreateStoryConfig) => void;
  handleImportTextStory?: (config: ImportTextConfig) => void;
  isGenerating: boolean;
  currentUser: IUser | null;
  isPaid: boolean;
  generationLimitData: GenerationLimitData;
  onLogin?: (mode?: 'signin' | 'signup') => void;
  onOpenSettings?: () => void;
  onBrowseLibrary?: () => void;
  stories?: Story[];
  privateStoriesLoading?: boolean;
  onRefreshPrivateStories?: () => void;
}

export default function CreatePage({
  isOnline,
  handleInitiateStory,
  handleImportTextStory,
  isGenerating,
  currentUser,
  isPaid,
  generationLimitData,
  onLogin,
  onOpenSettings,
  onBrowseLibrary,
  stories,
  privateStoriesLoading,
  onRefreshPrivateStories,
}: CreatePageProps) {
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {!isOnline ? (
        <div className="bg-tj-bg-card p-12 rounded-lg border border-tj-border-main text-center space-y-4 shadow-none">
          <WifiOff
            className="w-12 h-12 text-tj-text-muted/50 mx-auto"
            strokeWidth={1.5}
          />
          <div>
            <h4 className="text-tj-text-main font-serif font-extrabold text-base">
              Generation Offline
            </h4>
            <p className="text-xs text-tj-text-muted max-w-sm mx-auto mt-1 leading-relaxed">
              Creating new custom stories requires an active internet connection
              to contact the AI model generators. Please connect to the internet
              to start drafting.
            </p>
          </div>
        </div>
      ) : (
        <StoryConfigForm
          onSubmit={handleInitiateStory}
          onImportText={handleImportTextStory}
          isLoading={isGenerating}
          isAdmin={currentUser?.isAdmin === true}
          isPaid={isPaid}
          freeModelCount={generationLimitData.freeModelCount ?? 0}
          monthlyCreditsUsed={generationLimitData.monthlyCreditsUsed ?? 0}
          dailyCreditsUsed={generationLimitData.dailyCreditsUsed ?? 0}
          dailyStoriesCreated={generationLimitData.dailyStoriesCreated ?? 0}
          onLogin={onLogin}
          onOpenSettings={onOpenSettings}
          onBrowseLibrary={onBrowseLibrary}
          stories={stories}
          privateStoriesLoading={privateStoriesLoading}
          onRefreshPrivateStories={onRefreshPrivateStories}
        />
      )}
    </div>
  );
}
