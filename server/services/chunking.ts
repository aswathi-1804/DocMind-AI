import crypto from 'node:crypto';
import type { ChunkStrategy } from '../config.ts';
import type { ExtractedPage } from './documentLoader.ts';

export interface ChunkConfig {
  strategy: ChunkStrategy;
  chunkSize: number;
  chunkOverlap: number;
  minChunkSize: number;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  pageNumber: number;
  sectionTitle: string | null;
  text: string;
  charCount: number;
  tokenEstimate: number;
  strategy: ChunkStrategy;
  chunkSize: number;
  chunkOverlap: number;
  startOffset: number;
  endOffset: number;
  metadata: Record<string, unknown>;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function splitFixed(text: string, chunkSize: number, chunkOverlap: number): Array<{ text: string; start: number; end: number }> {
  const safeSize = Math.max(100, chunkSize);
  const safeOverlap = Math.min(Math.max(0, chunkOverlap), Math.floor(safeSize * 0.6));
  const step = Math.max(1, safeSize - safeOverlap);
  const segments: Array<{ text: string; start: number; end: number }> = [];

  let start = 0;
  while (start < text.length) {
    const end = Math.min(text.length, start + safeSize);
    const slice = text.slice(start, end).trim();
    if (slice.length > 0) {
      segments.push({ text: slice, start, end });
    }
    if (end >= text.length) break;
    start += step;
  }
  return segments;
}

function splitParagraph(
  text: string,
  chunkSize: number,
  chunkOverlap: number
): Array<{ text: string; start: number; end: number }> {
  const safeSize = Math.max(100, chunkSize);
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const segments: Array<{ text: string; start: number; end: number }> = [];

  let buffer = '';
  let bufferStart = 0;
  let cursor = 0;

  for (const para of paragraphs) {
    const paraStart = text.indexOf(para, cursor);
    const effectiveStart = paraStart >= 0 ? paraStart : cursor;
    cursor = effectiveStart + para.length;

    if (para.length > safeSize) {
      if (buffer.trim()) {
        segments.push({
          text: buffer.trim(),
          start: bufferStart,
          end: bufferStart + buffer.length,
        });
        buffer = '';
      }
      const subParts = splitFixed(para, safeSize, chunkOverlap);
      for (const part of subParts) {
        segments.push({
          text: part.text,
          start: effectiveStart + part.start,
          end: effectiveStart + part.end,
        });
      }
      bufferStart = cursor;
      continue;
    }

    if (!buffer) {
      buffer = para;
      bufferStart = effectiveStart;
    } else if (buffer.length + 2 + para.length <= safeSize) {
      buffer += '\n\n' + para;
    } else {
      segments.push({
        text: buffer.trim(),
        start: bufferStart,
        end: bufferStart + buffer.length,
      });
      const overlapTail = chunkOverlap > 0 ? buffer.slice(-Math.min(chunkOverlap, buffer.length)).trim() : '';
      buffer = overlapTail && overlapTail.length + 2 + para.length <= safeSize ? `${overlapTail}\n\n${para}` : para;
      bufferStart = effectiveStart;
    }
  }

  if (buffer.trim()) {
    segments.push({
      text: buffer.trim(),
      start: bufferStart,
      end: bufferStart + buffer.length,
    });
  }

  return segments;
}

const RECURSIVE_SEPARATORS = ['\n\n', '\n', '. ', '! ', '? ', '; ', ', ', ' ', ''];

function recursiveSplitRaw(text: string, chunkSize: number, sepIndex = 0): string[] {
  if (text.length <= chunkSize) return [text];
  if (sepIndex >= RECURSIVE_SEPARATORS.length) {
    const hard: string[] = [];
    for (let i = 0; i < text.length; i += chunkSize) {
      hard.push(text.slice(i, i + chunkSize));
    }
    return hard;
  }

  const sep = RECURSIVE_SEPARATORS[sepIndex];
  const parts = sep === '' ? [...text] : text.split(sep);
  if (parts.length <= 1) {
    return recursiveSplitRaw(text, chunkSize, sepIndex + 1);
  }

  const merged: string[] = [];
  let current = '';

  for (let i = 0; i < parts.length; i++) {
    const piece = sep && i < parts.length - 1 && sep !== '\n\n' && sep !== '\n' && sep !== ' '
      ? parts[i] + sep.trimEnd()
      : parts[i];
    const joiner = current ? (sep === '\n\n' ? '\n\n' : sep === '\n' ? '\n' : sep ? ' ' : '') : '';

    if (piece.length > chunkSize) {
      if (current.trim()) {
        merged.push(current.trim());
        current = '';
      }
      merged.push(...recursiveSplitRaw(piece, chunkSize, sepIndex + 1));
    } else if ((current + joiner + piece).length <= chunkSize) {
      current = current + joiner + piece;
    } else {
      if (current.trim()) merged.push(current.trim());
      current = piece;
    }
  }

  if (current.trim()) merged.push(current.trim());
  return merged;
}

function splitRecursive(
  text: string,
  chunkSize: number,
  chunkOverlap: number
): Array<{ text: string; start: number; end: number }> {
  const safeSize = Math.max(100, chunkSize);
  const safeOverlap = Math.min(Math.max(0, chunkOverlap), Math.floor(safeSize * 0.5));
  const rawParts = recursiveSplitRaw(text, safeSize);

  const segments: Array<{ text: string; start: number; end: number }> = [];
  let cursor = 0;

  for (let i = 0; i < rawParts.length; i++) {
    let chunkText = rawParts[i].trim();
    if (!chunkText) continue;

    if (i > 0 && safeOverlap > 0 && segments.length > 0) {
      const prev = segments[segments.length - 1].text;
      const tail = prev.slice(-Math.min(safeOverlap, prev.length)).trim();
      const firstSpace = tail.indexOf(' ');
      const cleanTail = firstSpace > 0 && tail.length > 20 ? tail.slice(firstSpace + 1) : tail;
      if (cleanTail && chunkText.length + cleanTail.length + 1 <= safeSize * 1.25) {
        chunkText = `${cleanTail} ${chunkText}`;
      }
    }

    const pos = text.indexOf(rawParts[i].slice(0, 30), Math.max(0, cursor - safeOverlap));
    const start = pos >= 0 ? pos : cursor;
    const end = Math.min(text.length, start + rawParts[i].length);
    cursor = end;

    segments.push({ text: chunkText, start, end });
  }

  return segments;
}

export function chunkDocumentPages(
  documentId: string,
  documentName: string,
  pages: ExtractedPage[],
  config: ChunkConfig
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  let chunkIndex = 0;
  let globalOffset = 0;

  for (const page of pages) {
    const pageText = page.text.trim();
    if (!pageText) continue;

    let rawSegments: Array<{ text: string; start: number; end: number }>;
    if (config.strategy === 'fixed') {
      rawSegments = splitFixed(pageText, config.chunkSize, config.chunkOverlap);
    } else if (config.strategy === 'paragraph') {
      rawSegments = splitParagraph(pageText, config.chunkSize, config.chunkOverlap);
    } else {
      rawSegments = splitRecursive(pageText, config.chunkSize, config.chunkOverlap);
    }

    // Merge trailing/tiny segments below minChunkSize into adjacent segment on the same page
    const mergedSegments: Array<{ text: string; start: number; end: number }> = [];
    for (const seg of rawSegments) {
      if (
        mergedSegments.length > 0 &&
        seg.text.length < config.minChunkSize &&
        mergedSegments[mergedSegments.length - 1].text.length + seg.text.length + 1 <= config.chunkSize * 1.4
      ) {
        const last = mergedSegments[mergedSegments.length - 1];
        last.text = `${last.text}\n${seg.text}`.trim();
        last.end = seg.end;
      } else {
        mergedSegments.push({ ...seg });
      }
    }

    for (const seg of mergedSegments) {
      if (seg.text.length < Math.min(20, config.minChunkSize) && mergedSegments.length > 1) {
        continue;
      }
      const chunkId = `${documentId}_c${String(chunkIndex).padStart(4, '0')}_${crypto
        .createHash('sha1')
        .update(`${documentId}:${chunkIndex}:${seg.text.slice(0, 64)}`)
        .digest('hex')
        .slice(0, 6)}`;

      chunks.push({
        id: chunkId,
        documentId,
        documentName,
        chunkIndex,
        pageNumber: page.pageNumber,
        sectionTitle: page.sectionTitle ?? null,
        text: seg.text,
        charCount: seg.text.length,
        tokenEstimate: estimateTokens(seg.text),
        strategy: config.strategy,
        chunkSize: config.chunkSize,
        chunkOverlap: config.chunkOverlap,
        startOffset: globalOffset + seg.start,
        endOffset: globalOffset + seg.end,
        metadata: {
          pageNumber: page.pageNumber,
          sectionTitle: page.sectionTitle ?? null,
          strategy: config.strategy,
        },
      });
      chunkIndex++;
    }

    globalOffset += pageText.length + 2;
  }

  return chunks;
}

export function compareChunkingStrategies(
  documentId: string,
  documentName: string,
  pages: ExtractedPage[],
  chunkSize: number,
  chunkOverlap: number,
  minChunkSize: number
) {
  const strategies: ChunkStrategy[] = ['fixed', 'paragraph', 'recursive'];
  return strategies.map((strategy) => {
    const generated = chunkDocumentPages(documentId, documentName, pages, {
      strategy,
      chunkSize,
      chunkOverlap,
      minChunkSize,
    });
    const lengths = generated.map((c) => c.charCount);
    const avgChars = lengths.length ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length) : 0;
    const minChars = lengths.length ? Math.min(...lengths) : 0;
    const maxChars = lengths.length ? Math.max(...lengths) : 0;

    return {
      strategy,
      chunkCount: generated.length,
      avgChars,
      minChars,
      maxChars,
      totalTokensEstimate: generated.reduce((acc, c) => acc + c.tokenEstimate, 0),
      previewChunks: generated.slice(0, 8),
    };
  });
}
