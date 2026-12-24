import JSZip from 'jszip';
import {
  getLanguageCodeFromName,
  hasChapterQuestions,
  type Story,
} from '../types';
import { getStoryCoverUrls } from './coverUtils';
import {
  cleanMarkdownTitle,
  PARAGRAPH_SPLIT_REGEX,
  parseMarkdownParagraph,
  renderMarkdownParagraphHtml,
  renderStyledTextSegmentsHtml,
} from './markdown';
import { getModelDisplayName } from './modelUtils';
import { segmentText } from './segmenter';

function escapeXml(unsafe: string): string {
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case "'":
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return c;
    }
  });
}

// Helper to convert WebP Blob to JPEG Blob in browser using Canvas
async function convertWebPToJpeg(webpBlob: Blob): Promise<Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return webpBlob;
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(webpBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Failed to get canvas 2d context'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Canvas toBlob failed'));
          }
        },
        'image/jpeg',
        0.85,
      ); // 85% JPEG quality is optimal for size vs quality
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function generateEpub(story: Story): Promise<Blob> {
  const zip = new JSZip();
  const languageCode = getLanguageCodeFromName(story.language);
  const uuid =
    'epub-' +
    Math.random().toString(36).substring(2, 15) +
    '-' +
    Date.now().toString(36);
  const isoDate = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const isBilingual =
    !!story.translationLanguage ||
    (story.chapters ?? []).some((ch) => ch.content.includes('Translation:'));
  const stripBranding = story.isPublic === false;
  const cleanStoryTitle = cleanMarkdownTitle(story.title);

  // Attempt to load the cover image from candidate URLs (CDN R2 -> PB API proxy -> tj-gen static fallback)
  let coverBlob: Blob | null = null;
  const coverMediaType = 'image/jpeg';
  const coverExtension = 'jpg';

  const candidateUrls = getStoryCoverUrls(story);
  for (const coverUrl of candidateUrls) {
    try {
      const response = await fetch(coverUrl);
      if (response.ok) {
        const fetchedBlob = await response.blob();
        if (fetchedBlob && fetchedBlob.size > 0) {
          coverBlob = fetchedBlob;
          break;
        }
      }
    } catch (err) {
      console.warn(`Could not fetch story cover image from ${coverUrl}:`, err);
    }
  }

  if (coverBlob) {
    if (coverBlob.type !== 'image/jpeg') {
      try {
        coverBlob = await convertWebPToJpeg(coverBlob);
      } catch (convErr) {
        console.warn(
          'Could not convert cover blob to JPEG, using original blob:',
          convErr,
        );
      }
    }
  } else {
    console.warn(
      'Could not fetch story cover image from any candidate URL, generating EPUB without cover.',
    );
  }

  // 1. mimetype: Must be the absolute first file, uncompressed, with mime text
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // 2. META-INF/container.xml
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  const chaptersWithQuestions = (story.chapters ?? []).filter((ch) =>
    hasChapterQuestions(ch.questions),
  );
  const hasAnyQuestions = chaptersWithQuestions.length > 0;

  // Create chapters contents and lists
  let chaptersManifest = '';
  let chaptersSpine = '';
  let chaptersToc = '';
  let chaptersNavList = '';

  (story.chapters ?? []).forEach((chapter, index) => {
    const idx = index + 1;
    const playOrder = idx + 1;
    const cleanChapterTitle = cleanMarkdownTitle(chapter.title);
    chaptersManifest += `    <item id="chapter_${idx}" href="chapter_${idx}.html" media-type="application/xhtml+xml"/>\n`;
    chaptersSpine += `    <itemref idref="chapter_${idx}"/>\n`;
    chaptersToc += `    <navPoint id="navpoint-${idx + 1}" playOrder="${playOrder}">
      <navLabel><text>Chapter ${idx}: ${escapeXml(cleanChapterTitle)}</text></navLabel>
      <content src="chapter_${idx}.html"/>
    </navPoint>\n`;
    chaptersNavList += `      <li style="margin-bottom: 8px;"><a href="chapter_${idx}.html" class="vocab-link">Chapter ${idx}: ${escapeXml(cleanChapterTitle)}</a></li>\n`;
  });

  let nextPlayOrder = (story.chapters?.length ?? 0) + 2;
  if (hasAnyQuestions) {
    chaptersManifest += `    <item id="answers" href="answers.html" media-type="application/xhtml+xml"/>\n`;
    chaptersSpine += `    <itemref idref="answers"/>\n`;
    chaptersToc += `    <navPoint id="navpoint-${nextPlayOrder}" playOrder="${nextPlayOrder}">
      <navLabel><text>Answer Key</text></navLabel>
      <content src="answers.html"/>
    </navPoint>\n`;
    chaptersNavList += `      <li style="margin-bottom: 8px;"><a href="answers.html" class="vocab-link">Answer Key</a></li>\n`;
    nextPlayOrder += 1;
  }

  const endingPlayOrder = nextPlayOrder;
  chaptersManifest += `    <item id="ending" href="ending.html" media-type="application/xhtml+xml"/>\n`;
  chaptersSpine += `    <itemref idref="ending"/>\n`;

  // Setup cover manifest and metadata
  // Only declare the image in metadata/manifest (properties="cover-image" and meta cover)
  // so Kindle and other e-readers display the cover once without redundant HTML cover pages.
  let metadataCover = '';
  let manifestCover = '';

  if (coverBlob) {
    metadataCover = `\n    <meta name="cover" content="cover-image"/>`;
    manifestCover = `\n    <item id="cover-image" href="cover.${coverExtension}" media-type="${coverMediaType}" properties="cover-image"/>`;
  }

  // 3. OEBPS/content.opf (EPUB 3.0 package with EPUB 2 NCX and guide fallback)
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="3.0" prefix="rendition: http://www.idpf.org/vocab/rendition/#">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(cleanStoryTitle)}</dc:title>
    <dc:language>${languageCode}</dc:language>
    <dc:identifier id="BookId">urn:uuid:${uuid}</dc:identifier>
    <dc:creator>${stripBranding ? escapeXml(cleanStoryTitle || 'Anonymous') : 'Easy eBooks'}</dc:creator>
    <dc:description>${escapeXml(story.description || `Bilingual CEFR Graded reader for learning ${story.language} at ${story.cefrLevel} proficiency level.`)}</dc:description>
    <meta property="dcterms:modified">${isoDate}</meta>${metadataCover}
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="style" href="style.css" media-type="text/css"/>
    <item id="title" href="title.html" media-type="application/xhtml+xml"/>${manifestCover}
${chaptersManifest}  </manifest>
  <spine toc="ncx">
    <itemref idref="title"/>
${chaptersSpine}  </spine>
  <guide>
    <reference type="toc" title="Table of Contents" href="nav.xhtml"/>
    <reference type="text" title="Beginning" href="title.html"/>
  </guide>
</package>`,
  );

  // 4. OEBPS/nav.xhtml (EPUB 3 Navigation Document)
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${languageCode}" xml:lang="${languageCode}">
<head>
  <title>Table of Contents</title>
  <link rel="stylesheet" href="style.css" type="text/css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1 class="chapter-title">Table of Contents</h1>
    <ol class="toc-list" style="list-style-type: none; padding-left: 0;">
      <li style="margin-bottom: 8px;"><a href="title.html" class="vocab-link">Book Information</a></li>
${chaptersNavList}      <li style="margin-bottom: 8px;"><a href="ending.html" class="vocab-link">Thank You</a></li>
    </ol>
  </nav>
  <nav epub:type="landmarks" hidden="" style="display: none;">
    <h2>Landmarks</h2>
    <ol>
      <li><a epub:type="toc" href="nav.xhtml">Table of Contents</a></li>
      <li><a epub:type="bodymatter" href="title.html">Start Reading</a></li>
    </ol>
  </nav>
</body>
</html>`,
  );

  // 5. OEBPS/toc.ncx (EPUB 2 NCX for backward-compatibility)
  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE ncx PUBLIC "-//NISO//DTD NCX 2005-1//EN" "http://www.daisy.org/z3986/2005/ncx-2005-1.dtd">
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx-2005-1.dtd" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:uuid:${uuid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle>
    <text>${escapeXml(cleanStoryTitle)}</text>
  </docTitle>
  <navMap>
    <navPoint id="navpoint-1" playOrder="1">
      <navLabel><text>Book Information</text></navLabel>
      <content src="title.html"/>
    </navPoint>
${chaptersToc}    <navPoint id="navpoint-${endingPlayOrder}" playOrder="${endingPlayOrder}">
      <navLabel><text>Thank You</text></navLabel>
      <content src="ending.html"/>
    </navPoint>
  </navMap>
</ncx>`,
  );

  // 6. OEBPS/style.css
  zip.file(
    'OEBPS/style.css',
    `body {
  font-family: serif;
  margin: 15px;
  line-height: 1.6;
  color: #000000;
}
.title-container {
  text-align: center;
  padding: 40px 10px;
}
.book-title {
  font-size: 2em;
  font-weight: bold;
  color: #000000;
  margin-bottom: 8px;
}
.book-language {
  font-size: 1.25em;
  color: #000000;
  margin-bottom: 25px;
  font-style: italic;
}
.book-meta {
  font-size: 0.95em;
  color: #000000;
  margin-bottom: 20px;
}
.book-divider {
  height: 2px;
  width: 60px;
  background-color: #cbd5e1;
  margin: 20px auto;
}
.book-intro {
  font-size: 1em;
  color: #000000;
  max-width: 500px;
  margin: 20px auto 0 auto;
  line-height: 1.5;
}
.disclaimer-box {
  font-size: 0.8em;
  color: #64748b;
  margin: 20px auto 0 auto;
  max-width: 500px;
  text-align: center;
  line-height: 1.4;
}
.chapter-container {
  margin-bottom: 40px;
  page-break-after: always;
}
.chapter-title {
  font-size: 1.6em;
  font-weight: bold;
  color: #000000;
  margin-bottom: 5px;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 8px;
}
.chapter-meta {
  font-size: 0.85em;
  color: #000000;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 1px;
  margin-bottom: 20px;
}
.chapter-content {
  font-size: 1.05em;
}
.chapter-p {
  margin-bottom: 1.25em;
  text-indent: ${isBilingual ? '0' : '1.2em'};
  text-align: justify;
}
.chapter-subheading {
  font-size: 1.25em;
  font-weight: bold;
  margin-top: 1.5em;
  margin-bottom: 0.6em;
  color: #000000;
}
.chapter-blockquote {
  border-left: 3px solid #cbd5e1;
  padding-left: 14px;
  margin: 1em 0;
  font-style: italic;
  color: #334155;
}
.chapter-list-item {
  margin-bottom: 0.5em;
  padding-left: 1.25em;
  text-indent: 0;
  text-align: left;
}
.chapter-hr {
  border: none;
  border-top: 1px solid #cbd5e1;
  width: 35%;
  margin: 1.5em auto;
}
.chapter-translation-p {
  font-family: sans-serif;
  font-size: 1em;
  color: #000000;
  border-left: 2px solid #cbd5e1;
  padding-left: 12px;
  text-indent: 0;
  margin-top: -0.75em;
  margin-bottom: 1.25em;
  line-height: 1.6;
  text-align: left;
}
.glossary-title {
  font-size: 1.15em;
  font-weight: bold;
  margin-top: 35px;
  margin-bottom: 12px;
  color: #000000;
  border-top: 1px dashed #cbd5e1;
  padding-top: 18px;
}
.glossary-list {
  margin-top: 10px;
}
.glossary-item {
  margin-bottom: 10px;
  padding-left: 8px;
  border-left: 2px solid #cbd5e1;
}
.glossary-word-row {
  margin-bottom: 2px;
}
.glossary-word {
  font-weight: bold;
  color: #000000;
}
.glossary-pos {
  font-size: 0.75em;
  text-transform: uppercase;
  color: #000000;
  margin-left: 5px;
  background-color: #edf2f7;
  padding: 1px 4px;
  border-radius: 3px;
}
.glossary-definition {
  font-size: 0.9em;
  color: #000000;
}
.glossary-transliteration {
  font-size: 0.85em;
  color: #000000;
  font-style: italic;
  margin-left: 4px;
}
.glossary-context {
  font-size: 0.85em;
  color: #000000;
  font-style: italic;
  margin-top: 2px;
}
.highlight {
  border-bottom: 1px dotted #718096;
}
a.vocab-link {
  color: inherit;
  text-decoration: none;
  border: none;
}
a.vocab-link:hover {
  color: #1a0dab;
}
a.glossary-backlink {
  text-decoration: none;
  color: inherit;
}
.questions-title {
  font-size: 1.15em;
  font-weight: bold;
  margin-top: 35px;
  margin-bottom: 12px;
  color: #000000;
  border-top: 1px dashed #cbd5e1;
  padding-top: 18px;
}
.questions-section {
  margin-top: 8px;
}
.question-group-title {
  font-size: 0.9em;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-top: 14px;
  margin-bottom: 6px;
  color: #000000;
}
.question-item {
  margin-bottom: 10px;
  padding-left: 8px;
  border-left: 2px solid #cbd5e1;
}
.question-translation {
  font-family: sans-serif;
  font-size: 0.9em;
  color: #475569;
  margin-top: 3px;
}
.answer-key-link {
  display: inline-block;
  margin-top: 12px;
  font-size: 0.9em;
  font-weight: bold;
  color: #000000;
  text-decoration: underline;
}
.answer-chapter-title {
  font-size: 1.15em;
  font-weight: bold;
  margin-top: 24px;
  margin-bottom: 8px;
  border-bottom: 1px solid #cbd5e1;
  padding-bottom: 4px;
}
.answer-item {
  margin-bottom: 10px;
  padding-left: 8px;
  border-left: 2px solid #cbd5e1;
}
.answer-badge {
  font-weight: bold;
  font-size: 0.85em;
  text-transform: uppercase;
}`,
  );

  // 7. OEBPS/title.html
  zip.file(
    'OEBPS/title.html',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${languageCode}" xml:lang="${languageCode}">
<head>
  <title>${escapeXml(cleanStoryTitle)}</title>
  <link rel="stylesheet" href="style.css" type="text/css"/>
</head>
<body>
  <div class="title-container">
    <h1 class="book-title">${escapeXml(cleanStoryTitle)}</h1>
    <h2 class="book-language">${story.language} Learner Edition</h2>
    <div class="book-meta">
      <p><strong>Level:</strong> CEFR ${story.cefrLevel}</p>
      <p><strong>Total Chapters:</strong> ${story.chapters?.length ?? 0} of ${story.totalChapters}</p>
      <p><strong>Model:</strong> ${escapeXml(getModelDisplayName(story.model))}</p>
    </div>
    <div class="book-divider"></div>
    ${story.description ? `<p class="book-intro">${escapeXml(story.description)}</p>` : ''}
    <div class="disclaimer-box">
      <strong>AI Disclaimer:</strong> Generated by AI for language learning and reading practice. Facts and details have not been independently verified. Not intended as medical, legal, financial, or safety advice. Fictional characters, names, and situations do not depict or represent real living persons.
    </div>
    ${
      stripBranding
        ? ''
        : `<p class="book-intro" style="font-size: 0.9em; margin-top: 15px; color: #000000; font-style: italic;">
      I hope you enjoy this graded reader. You can find more books at <a href="https://books.teacherjake.com">books.teacherjake.com</a>. Members can even use AI to build their own graded readers.
    </p>`
    }
  </div>
</body>
</html>`,
  );

  // 8. Core individual chapter files
  (story.chapters ?? []).forEach((chapter, index) => {
    const idx = index + 1;
    const cleanChapterTitle = cleanMarkdownTitle(chapter.title);
    const occurrenceTracker: { [key: string]: number } = {};

    // Split text into lines/paragraphs safely
    const paragraphLines = chapter.content
      .split(PARAGRAPH_SPLIT_REGEX)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const paragraphsHtml = paragraphLines
      .map((p) => {
        if (p.startsWith('Translation:')) {
          const stripped = p.replace(/^Translation:\s*/i, '');
          const rendered = renderMarkdownParagraphHtml(stripped, escapeXml);
          return `      <p class="chapter-translation-p">${rendered.innerHtml}</p>`;
        }

        const parsed = parseMarkdownParagraph(p);
        if (parsed.isHorizontalRule) {
          return `      <hr class="chapter-hr"/>`;
        }
        if (!parsed.cleanText) {
          return '';
        }

        const glossaryWordsSet = new Set(
          (chapter.vocabulary || []).map((v) => v.word.toLowerCase().trim()),
        );
        const segments = segmentText(
          parsed.cleanText,
          languageCode,
          glossaryWordsSet,
        );

        let cursor = 0;
        const mappedSegments = segments.map((seg) => {
          const start = cursor;
          const end = cursor + seg.segment.length;
          cursor = end;
          const segLower = seg.segment.toLowerCase().trim();
          const vocabIndex = (chapter.vocabulary || []).findIndex(
            (v) => v.word.toLowerCase().trim() === segLower,
          );
          if (vocabIndex !== -1 && seg.isWordLike) {
            const occurrences = occurrenceTracker[segLower] || 0;
            occurrenceTracker[segLower] = occurrences + 1;
            const refId = `ref-${idx}-${vocabIndex}${occurrences > 0 ? `-occ-${occurrences}` : ''}`;
            const noteId = `note-${idx}-${vocabIndex}`;
            return {
              text: seg.segment,
              start,
              end,
              renderHtml: (escaped: string) =>
                `<a epub:type="noteref" class="vocab-link" id="${refId}" href="#${noteId}"><span class="highlight">${escaped}</span></a>`,
            };
          }
          return { text: seg.segment, start, end };
        });

        const highlightedContent = renderStyledTextSegmentsHtml(
          mappedSegments,
          parsed.ranges,
          escapeXml,
        );

        if (parsed.blockType === 'heading') {
          return `      <h2 class="chapter-subheading">${highlightedContent}</h2>`;
        }
        if (parsed.blockType === 'blockquote') {
          return `      <blockquote class="chapter-blockquote">${highlightedContent}</blockquote>`;
        }
        if (
          parsed.blockType === 'unordered_list_item' ||
          parsed.blockType === 'ordered_list_item'
        ) {
          const marker =
            parsed.blockType === 'ordered_list_item' && parsed.listMarker
              ? `${escapeXml(parsed.listMarker)} `
              : '&#8226; ';
          return `      <p class="chapter-list-item">${marker}${highlightedContent}</p>`;
        }

        return `      <p class="chapter-p">${highlightedContent}</p>`;
      })
      .filter(Boolean)
      .join('\n');

    let questionsHtml = '';
    if (hasChapterQuestions(chapter.questions) && chapter.questions) {
      const tfItems = chapter.questions.trueFalse || [];
      const saItems = chapter.questions.shortAnswer || [];
      let tfBlock = '';
      if (tfItems.length > 0) {
        const tfRows = tfItems
          .map(
            (q, qIdx) => `      <div class="question-item">
        <div><strong>${qIdx + 1}.</strong> ${escapeXml(q.statement)} <span style="font-size: 0.85em;">(&#9744; True / &#9744; False)</span></div>
        ${q.translation ? `        <div class="question-translation">${escapeXml(q.translation)}</div>` : ''}
      </div>`,
          )
          .join('\n');
        tfBlock = `    <div class="question-group-title">True or False</div>
${tfRows}`;
      }

      let saBlock = '';
      if (saItems.length > 0) {
        const saRows = saItems
          .map(
            (q, qIdx) => `      <div class="question-item">
        <div><strong>${tfItems.length + qIdx + 1}.</strong> ${escapeXml(q.question)}</div>
        ${q.translation ? `        <div class="question-translation">${escapeXml(q.translation)}</div>` : ''}
      </div>`,
          )
          .join('\n');
        saBlock = `    <div class="question-group-title">Short Answer</div>
${saRows}`;
      }

      questionsHtml = `    <section id="questions-ch-${idx}" class="questions-section">
      <div class="questions-title">Chapter ${idx} Comprehension Questions</div>
${tfBlock}
${saBlock}
      <p><a href="answers.html#answers-ch-${idx}" class="answer-key-link">Check Answers</a></p>
    </section>`;
    }

    let glossaryHtml = '';
    if (chapter.vocabulary && chapter.vocabulary.length > 0) {
      const itemsHtml = chapter.vocabulary
        .map((v, vocabIndex) => {
          const noteId = `note-${idx}-${vocabIndex}`;
          const refId = `ref-${idx}-${vocabIndex}`;
          return `      <aside epub:type="footnote" id="${noteId}" class="glossary-item">
        <div class="glossary-word-row">
          <a href="#${refId}" class="glossary-backlink">
            <span class="glossary-word">${escapeXml(v.word)}</span>
          </a>
          ${v.transliteration ? `<span class="glossary-transliteration">[${escapeXml(v.transliteration)}]</span>` : ''}
          <span class="glossary-pos">${escapeXml(v.partOfSpeech)}</span>
        </div>
        <div class="glossary-definition">${escapeXml(v.definition)}</div>
        ${v.contextSentence ? `        <div class="glossary-context">e.g. &quot;${escapeXml(v.contextSentence)}&quot;</div>` : ''}
      </aside>`;
        })
        .join('\n');

      glossaryHtml = `    <div class="glossary-title">Chapter Vocabulary Key Glossary</div>
    <div class="glossary-list">
${itemsHtml}
    </div>`;
    }

    zip.file(
      `OEBPS/chapter_${idx}.html`,
      `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${languageCode}" xml:lang="${languageCode}">
<head>
  <title>${escapeXml(cleanChapterTitle)}</title>
  <link rel="stylesheet" href="style.css" type="text/css"/>
</head>
<body>
  <div class="chapter-container">
    <h1 class="chapter-title">${escapeXml(cleanChapterTitle)}</h1>
    <div class="chapter-meta">Chapter ${idx} of ${story.chapters?.length ?? 0}</div>
    <div class="chapter-content">
${paragraphsHtml}
    </div>
${questionsHtml}
${glossaryHtml}
  </div>
</body>
</html>`,
    );
  });

  // 8b. OEBPS/answers.html (Answer Key appendix when any chapter has questions)
  if (hasAnyQuestions) {
    const answersBody = (story.chapters ?? [])
      .map((chapter, index) => {
        if (!hasChapterQuestions(chapter.questions) || !chapter.questions) {
          return '';
        }
        const idx = index + 1;
        const tfItems = chapter.questions.trueFalse || [];
        const saItems = chapter.questions.shortAnswer || [];
        const tfHtml = tfItems
          .map(
            (q, qIdx) => `      <div class="answer-item">
        <div><strong>${qIdx + 1}.</strong> <span class="answer-badge">${q.answer ? 'True' : 'False'}</span>${q.explanation ? ` — ${escapeXml(q.explanation)}` : ''}</div>
      </div>`,
          )
          .join('\n');
        const saHtml = saItems
          .map(
            (q, qIdx) => `      <div class="answer-item">
        <div><strong>${tfItems.length + qIdx + 1}. Suggested Answer:</strong> ${escapeXml(q.suggestedAnswer)}</div>
      </div>`,
          )
          .join('\n');
        return `    <section id="answers-ch-${idx}">
      <h2 class="answer-chapter-title">Chapter ${idx}: ${escapeXml(cleanMarkdownTitle(chapter.title))}</h2>
${tfHtml}
${saHtml}
      <p><a href="chapter_${idx}.html#questions-ch-${idx}" class="glossary-backlink" style="font-size: 0.85em; text-decoration: underline;">&larr; Back to Chapter ${idx} Questions</a></p>
    </section>`;
      })
      .filter(Boolean)
      .join('\n');

    zip.file(
      'OEBPS/answers.html',
      `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${languageCode}" xml:lang="${languageCode}">
<head>
  <title>Answer Key</title>
  <link rel="stylesheet" href="style.css" type="text/css"/>
</head>
<body>
  <div class="chapter-container">
    <h1 class="chapter-title">Answer Key</h1>
${answersBody}
  </div>
</body>
</html>`,
    );
  }

  // 9. OEBPS/ending.html
  zip.file(
    `OEBPS/ending.html`,
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${languageCode}" xml:lang="${languageCode}">
<head>
  <title>Thank You</title>
  <link rel="stylesheet" href="style.css" type="text/css"/>
</head>
<body>
  <div class="title-container">
    <h1 class="book-title">Thank You for Reading!</h1>
    <p class="book-intro">${
      stripBranding
        ? 'We hope you enjoyed this story.'
        : 'We hope you enjoyed this story. For more free graded readers, visit <a href="https://books.teacherjake.com">books.teacherjake.com</a>.'
    }</p>
  </div>
</body>
</html>`,
  );

  // 10. Write cover image if fetched successfully
  if (coverBlob) {
    const coverData = await coverBlob.arrayBuffer();
    zip.file(`OEBPS/cover.${coverExtension}`, coverData);
  }

  // Generate the zip binary with standard container compression
  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });
}
