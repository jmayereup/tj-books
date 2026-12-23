import { Check, Eye, EyeOff, Volume2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
  type ChapterQuestions as ChapterQuestionsType,
  getLanguageCodeFromName,
  hasChapterQuestions,
} from '../../types';

interface ChapterQuestionsProps {
  questions?: ChapterQuestionsType;
  chapterNumber: number;
  language: string;
  cefrLevel: string;
  showBilingual?: boolean;
  handlePlayWord?: (text: string) => void;
  fontSize: number;
  isZenMode?: boolean;
  activeChapterIndex?: number;
  onSelectChapter?: (index: number) => void;
  totalChapters?: number;
}

export default function ChapterQuestions({
  questions,
  chapterNumber,
  language,
  cefrLevel,
  showBilingual = false,
  handlePlayWord,
  fontSize,
  isZenMode = false,
  activeChapterIndex,
  onSelectChapter,
  totalChapters,
}: ChapterQuestionsProps) {
  const [tfSelections, setTfSelections] = useState<
    Record<number, boolean | null>
  >({});
  const [showTfAnswers, setShowTfAnswers] = useState(false);
  const [shortAnswerDrafts, setShortAnswerDrafts] = useState<
    Record<number, string>
  >({});
  const [showSuggestedAnswers, setShowSuggestedAnswers] = useState(false);

  // Reset ephemeral learner state when switching chapters or updating questions
  useEffect(() => {
    setTfSelections({});
    setShowTfAnswers(false);
    setShortAnswerDrafts({});
    setShowSuggestedAnswers(false);
  }, [chapterNumber, questions]);

  if (!hasChapterQuestions(questions) || !questions) return null;

  const langCode = getLanguageCodeFromName(language);
  const trueFalseItems = questions.trueFalse || [];
  const shortAnswerItems = questions.shortAnswer || [];
  const textSize = Math.max(13, fontSize - 2);
  const smallTextSize = Math.max(11, fontSize - 4);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      drag={isZenMode ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.2}
      onDragEnd={(_event, info) => {
        if (
          !isZenMode ||
          !onSelectChapter ||
          activeChapterIndex === undefined ||
          totalChapters === undefined
        )
          return;
        const swipeThreshold = 80;
        if (info.offset.x < -swipeThreshold) {
          if (activeChapterIndex < totalChapters - 1) {
            onSelectChapter(activeChapterIndex + 1);
          }
        } else if (info.offset.x > swipeThreshold) {
          if (activeChapterIndex > 0) {
            onSelectChapter(activeChapterIndex - 1);
          }
        }
      }}
      className="mt-10 pt-8 border-t border-tj-border-main space-y-6 select-text"
      aria-label={`Chapter ${chapterNumber} Comprehension Questions`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-semibold text-tj-text-main font-sans text-xs uppercase tracking-wider flex items-center gap-2">
          <span className="w-2.5 h-2.5 bg-tj-primary rounded-full" />
          Chapter {chapterNumber} Comprehension Questions
        </h3>
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-tj-primary-light text-tj-text-main border border-tj-border-main">
          {cefrLevel}
        </span>
      </div>

      {/* Part 1: True or False */}
      {trueFalseItems.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h4 className="font-sans text-xs font-bold text-tj-text-muted uppercase tracking-wider">
              True or False
            </h4>
            <button
              type="button"
              onClick={() => setShowTfAnswers((prev) => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-sans bg-tj-primary-light hover:bg-tj-primary-border text-tj-text-main border border-tj-border-main transition-colors cursor-pointer print:hidden"
            >
              {showTfAnswers ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide Answers</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show Answers</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-3">
            {trueFalseItems.map((item, idx) => {
              const userChoice = tfSelections[idx] ?? null;
              const isCorrect =
                showTfAnswers && userChoice !== null && userChoice === item.answer;
              const isWrong =
                showTfAnswers && userChoice !== null && userChoice !== item.answer;

              return (
                <div
                  key={`tf-${idx}`}
                  className="p-4 rounded-xl bg-tj-bg-card border border-tj-border-main space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <p
                        lang={langCode}
                        className="font-serif text-tj-text-main leading-relaxed"
                        style={{ fontSize: `${textSize}px` }}
                      >
                        <span className="font-sans font-bold text-tj-text-muted mr-2">
                          {idx + 1}.
                        </span>
                        {item.statement}
                      </p>
                      {showBilingual && item.translation && (
                        <p
                          className="font-sans text-tj-text-muted pl-5 border-l-2 border-tj-border-main leading-relaxed"
                          style={{ fontSize: `${smallTextSize}px` }}
                        >
                          {item.translation}
                        </p>
                      )}
                    </div>
                    {handlePlayWord && (
                      <button
                        type="button"
                        onClick={() => handlePlayWord(item.statement)}
                        className="p-1.5 rounded-lg text-tj-text-muted hover:text-tj-primary hover:bg-tj-bg-recessed transition-colors cursor-pointer border-0 bg-transparent shrink-0 print:hidden"
                        title="Listen to statement"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Optional self-check True / False buttons */}
                  <div className="flex items-center justify-between gap-3 flex-wrap pt-1 print:hidden">
                    <div className="flex items-center gap-2">
                      {([true, false] as const).map((option) => {
                        const isSelected = userChoice === option;
                        let btnClass =
                          'bg-tj-bg-recessed text-tj-text-muted border-tj-border-main hover:border-tj-primary hover:text-tj-text-main';

                        if (showTfAnswers) {
                          if (option === item.answer) {
                            btnClass =
                              'bg-tj-success-light text-tj-success border-tj-success/40 font-bold';
                          } else if (isSelected && option !== item.answer) {
                            btnClass =
                              'bg-tj-error-light text-tj-error border-tj-error/40 font-bold';
                          }
                        } else if (isSelected) {
                          btnClass =
                            'bg-tj-primary text-tj-bg-main border-tj-primary font-bold';
                        }

                        return (
                          <button
                            key={String(option)}
                            type="button"
                            onClick={() =>
                              setTfSelections((prev) => ({
                                ...prev,
                                [idx]: prev[idx] === option ? null : option,
                              }))
                            }
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-sans border transition-all cursor-pointer ${btnClass}`}
                          >
                            {option ? 'True' : 'False'}
                          </button>
                        );
                      })}
                    </div>

                    {showTfAnswers && (
                      <div className="flex items-center gap-1.5 text-xs font-sans font-bold">
                        {isCorrect && (
                          <span className="inline-flex items-center gap-1 text-tj-success">
                            <Check className="w-3.5 h-3.5" />
                            Correct
                          </span>
                        )}
                        {isWrong && (
                          <span className="inline-flex items-center gap-1 text-tj-error">
                            <X className="w-3.5 h-3.5" />
                            Incorrect
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-tj-bg-recessed border border-tj-border-main text-tj-text-main">
                          Answer: {item.answer ? 'True' : 'False'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Revealed explanation */}
                  <AnimatePresence>
                    {showTfAnswers && item.explanation && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-1 p-3 rounded-lg bg-tj-bg-recessed border border-tj-border-main flex items-start justify-between gap-2">
                          <p
                            lang={langCode}
                            className="font-sans text-tj-text-main leading-relaxed"
                            style={{ fontSize: `${smallTextSize}px` }}
                          >
                            {item.explanation}
                          </p>
                          {handlePlayWord && (
                            <button
                              type="button"
                              onClick={() => handlePlayWord(item.explanation!)}
                              className="p-1 rounded text-tj-text-muted hover:text-tj-primary transition-colors cursor-pointer border-0 bg-transparent shrink-0 print:hidden"
                              title="Listen to explanation"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Part 2: Short Answer */}
      {shortAnswerItems.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h4 className="font-sans text-xs font-bold text-tj-text-muted uppercase tracking-wider">
              Short Answer
            </h4>
            <button
              type="button"
              onClick={() => setShowSuggestedAnswers((prev) => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-sans bg-tj-primary-light hover:bg-tj-primary-border text-tj-text-main border border-tj-border-main transition-colors cursor-pointer print:hidden"
            >
              {showSuggestedAnswers ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>
                    {shortAnswerItems.length > 1
                      ? 'Hide Suggested Answers'
                      : 'Hide Suggested Answer'}
                  </span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {shortAnswerItems.length > 1
                      ? 'Show Suggested Answers'
                      : 'Show Suggested Answer'}
                  </span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-3">
            {shortAnswerItems.map((item, idx) => {
              const displayNumber = trueFalseItems.length + idx + 1;
              return (
                <div
                  key={`sa-${idx}`}
                  className="p-4 rounded-xl bg-tj-bg-card border border-tj-border-main space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <p
                        lang={langCode}
                        className="font-serif text-tj-text-main leading-relaxed"
                        style={{ fontSize: `${textSize}px` }}
                      >
                        <span className="font-sans font-bold text-tj-text-muted mr-2">
                          {displayNumber}.
                        </span>
                        {item.question}
                      </p>
                      {showBilingual && item.translation && (
                        <p
                          className="font-sans text-tj-text-muted pl-5 border-l-2 border-tj-border-main leading-relaxed"
                          style={{ fontSize: `${smallTextSize}px` }}
                        >
                          {item.translation}
                        </p>
                      )}
                    </div>
                    {handlePlayWord && (
                      <button
                        type="button"
                        onClick={() => handlePlayWord(item.question)}
                        className="p-1.5 rounded-lg text-tj-text-muted hover:text-tj-primary hover:bg-tj-bg-recessed transition-colors cursor-pointer border-0 bg-transparent shrink-0 print:hidden"
                        title="Listen to question"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Optional practice scratchpad */}
                  <textarea
                    rows={2}
                    value={shortAnswerDrafts[idx] ?? ''}
                    onChange={(e) =>
                      setShortAnswerDrafts((prev) => ({
                        ...prev,
                        [idx]: e.target.value,
                      }))
                    }
                    lang={langCode}
                    placeholder="Write your answer to practice (optional)..."
                    className="w-full p-3 rounded-xl bg-tj-bg-recessed border border-tj-border-main text-tj-text-main placeholder:text-tj-text-muted/70 font-sans text-sm focus:border-tj-primary focus:outline-none resize-y leading-relaxed print:hidden"
                  />

                  {/* Revealed suggested answer */}
                  <AnimatePresence>
                    {showSuggestedAnswers && item.suggestedAnswer && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="p-3.5 rounded-xl bg-tj-bg-recessed border border-tj-border-main space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-tj-text-muted">
                              Suggested Answer
                            </span>
                            {handlePlayWord && (
                              <button
                                type="button"
                                onClick={() =>
                                  handlePlayWord(item.suggestedAnswer)
                                }
                                className="p-1 rounded text-tj-text-muted hover:text-tj-primary transition-colors cursor-pointer border-0 bg-transparent shrink-0 print:hidden"
                                title="Listen to suggested answer"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <p
                            lang={langCode}
                            className="font-serif text-tj-text-main leading-relaxed"
                            style={{ fontSize: `${smallTextSize + 1}px` }}
                          >
                            {item.suggestedAnswer}
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </motion.section>
  );
}
