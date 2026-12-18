import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import { ALLOWED_EXTENSIONS, UPLOADS_DIR } from '../config.ts';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  sectionTitle?: string;
}

export interface DocumentExtractionResult {
  pages: ExtractedPage[];
  rawText: string;
  pageCount: number;
  metadata: Record<string, unknown>;
  isEmpty: boolean;
}

export function computeFileHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function resolveSafeUploadPath(storedFilename: string): string {
  const safeName = path.basename(storedFilename);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid file path detected.');
  }
  return resolved;
}

export function validateExtension(originalName: string): '.pdf' | '.docx' | '.txt' {
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    throw new Error(`Unsupported file format "${ext || 'unknown'}". Allowed formats: PDF, DOCX, TXT.`);
  }
  return ext as '.pdf' | '.docx' | '.txt';
}

export async function extractPdfPages(buffer: Buffer): Promise<DocumentExtractionResult> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const uint8 = new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data: uint8,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;

  let pdfMeta: Record<string, unknown> = {};
  try {
    const meta = await pdfDoc.getMetadata();
    pdfMeta = {
      info: meta.info ?? {},
      pdfFormatVersion: (meta.info as Record<string, unknown> | undefined)?.PDFFormatVersion ?? null,
    };
  } catch {
    pdfMeta = {};
  }

  const pages: ExtractedPage[] = [];
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
      const y = Array.isArray(textItem.transform) ? textItem.transform[5] : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = textItem.str;
      } else {
        currentLine += (currentLine && !currentLine.endsWith(' ') && !textItem.str.startsWith(' ') ? ' ' : '') + textItem.str;
      }

      if (textItem.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      }
      lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const pageText = lines.join('\n').trim();
    const firstHeading = lines.find((line) => line.length >= 3 && line.length <= 90 && !line.endsWith('.'));
    pages.push({
      pageNumber: i,
      text: pageText,
      sectionTitle: firstHeading,
    });
  }

  const rawText = pages.map((p) => p.text).filter(Boolean).join('\n\n');
  return {
    pages,
    rawText,
    pageCount: pdfDoc.numPages,
    metadata: { ...pdfMeta, extractor: 'pdfjs-dist' },
    isEmpty: rawText.trim().length === 0,
  };
}

export async function extractDocxPages(buffer: Buffer): Promise<DocumentExtractionResult> {
  const result = await mammoth.extractRawText({ buffer });
  const rawText = (result.value ?? '').trim();
  const messages = result.messages ?? [];

  if (!rawText) {
    return {
      pages: [],
      rawText: '',
      pageCount: 0,
      metadata: { extractor: 'mammoth', warnings: messages.map((m) => m.message) },
      isEmpty: true,
    };
  }

  const paragraphs = rawText.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const charsPerVirtualPage = 2400;
  const pages: ExtractedPage[] = [];
  let currentText = '';
  let pageNumber = 1;

  for (const para of paragraphs) {
    if (currentText.length + para.length > charsPerVirtualPage && currentText.length > 0) {
      const firstLine = currentText.split('\n')[0];
      pages.push({
        pageNumber,
        text: currentText.trim(),
        sectionTitle: firstLine && firstLine.length <= 90 ? firstLine : undefined,
      });
      pageNumber++;
      currentText = para;
    } else {
      currentText += (currentText ? '\n\n' : '') + para;
    }
  }

  if (currentText.trim()) {
    const firstLine = currentText.split('\n')[0];
    pages.push({
      pageNumber,
      text: currentText.trim(),
      sectionTitle: firstLine && firstLine.length <= 90 ? firstLine : undefined,
    });
  }

  return {
    pages,
    rawText,
    pageCount: pages.length,
    metadata: {
      extractor: 'mammoth',
      pageModel: 'estimated_section_pages',
      warnings: messages.map((m) => m.message),
    },
    isEmpty: false,
  };
}

export function extractTxtPages(buffer: Buffer): DocumentExtractionResult {
  const rawText = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!rawText) {
    return {
      pages: [],
      rawText: '',
      pageCount: 0,
      metadata: { extractor: 'utf8-text' },
      isEmpty: true,
    };
  }

  const explicitPages = rawText.split(/\f+/);
  const pages: ExtractedPage[] = [];

  if (explicitPages.length > 1) {
    explicitPages.forEach((content, idx) => {
      const trimmed = content.trim();
      if (trimmed) {
        const firstLine = trimmed.split('\n')[0];
        pages.push({
          pageNumber: idx + 1,
          text: trimmed,
          sectionTitle: firstLine && firstLine.length <= 90 ? firstLine : undefined,
        });
      }
    });
  } else {
    const paragraphs = rawText.split(/\n{2,}/);
    const charsPerPage = 2400;
    let current = '';
    let pageNum = 1;
    for (const para of paragraphs) {
      if (current.length + para.length > charsPerPage && current.length > 0) {
        const firstLine = current.trim().split('\n')[0];
        pages.push({
          pageNumber: pageNum++,
          text: current.trim(),
          sectionTitle: firstLine && firstLine.length <= 90 ? firstLine : undefined,
        });
        current = para;
      } else {
        current += (current ? '\n\n' : '') + para;
      }
    }
    if (current.trim()) {
      const firstLine = current.trim().split('\n')[0];
      pages.push({
        pageNumber: pageNum,
        text: current.trim(),
        sectionTitle: firstLine && firstLine.length <= 90 ? firstLine : undefined,
      });
    }
  }

  return {
    pages,
    rawText,
    pageCount: pages.length,
    metadata: { extractor: 'utf8-text', encoding: 'utf-8' },
    isEmpty: pages.length === 0,
  };
}

export async function loadAndExtractDocument(
  filePath: string,
  fileExt: '.pdf' | '.docx' | '.txt'
): Promise<DocumentExtractionResult> {
  const buffer = await fs.readFile(filePath);
  if (fileExt === '.pdf') {
    return extractPdfPages(buffer);
  }
  if (fileExt === '.docx') {
    return extractDocxPages(buffer);
  }
  return extractTxtPages(buffer);
}
