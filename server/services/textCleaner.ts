import type { ExtractedPage } from './documentLoader.ts';

export interface CleanedDocumentResult {
  pages: ExtractedPage[];
  cleanedText: string;
  wordCount: number;
  charCount: number;
  stats: {
    originalChars: number;
    cleanedChars: number;
    removedChars: number;
    detectedSections: string[];
  };
}

export function cleanTextString(input: string): string {
  return input
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/([a-z])-\n([a-z])/g, '$1$2')
    .trim();
}

export function detectSectionHeading(text: string): string | undefined {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 4)) {
    if (
      line.length >= 3 &&
      line.length <= 90 &&
      !line.endsWith('.') &&
      (/^(#{1,4}\s+|(\d+\.)+\s+|[A-Z][A-Za-z0-9\s,&:-]{2,60}$)/.test(line))
    ) {
      return line.replace(/^#+\s*/, '');
    }
  }
  return undefined;
}

export function cleanDocumentPages(pages: ExtractedPage[], rawText: string): CleanedDocumentResult {
  const detectedSections: string[] = [];
  const cleanedPages: ExtractedPage[] = pages.map((page) => {
    const cleaned = cleanTextString(page.text);
    const heading = page.sectionTitle || detectSectionHeading(cleaned);
    if (heading && !detectedSections.includes(heading)) {
      detectedSections.push(heading);
    }
    return {
      pageNumber: page.pageNumber,
      text: cleaned,
      sectionTitle: heading,
    };
  });

  const cleanedText = cleanedPages
    .map((p) => p.text)
    .filter(Boolean)
    .join('\n\n');

  const words = cleanedText ? cleanedText.split(/\s+/).filter(Boolean) : [];
  const originalChars = rawText.length;
  const cleanedChars = cleanedText.length;

  return {
    pages: cleanedPages,
    cleanedText,
    wordCount: words.length,
    charCount: cleanedChars,
    stats: {
      originalChars,
      cleanedChars,
      removedChars: Math.max(0, originalChars - cleanedChars),
      detectedSections,
    },
  };
}
