import { describe, expect, it } from 'vitest';
import { chunkDocumentPages, compareChunkingStrategies } from '../server/services/chunking.ts';
import { extractAndVerifyCitations } from '../server/services/citationService.ts';
import { extractTxtPages } from '../server/services/documentLoader.ts';
import { computeRetrievalMetrics } from '../server/services/evaluationService.ts';
import { sanitizeUserQuery } from '../server/services/ragPipeline.ts';
import { rerankChunks } from '../server/services/reranker.ts';
import { cleanDocumentPages, cleanTextString } from '../server/services/textCleaner.ts';
import { cosineSimilarity } from '../server/services/vectorStore.ts';

describe('DocuMind AI Core RAG Modules', () => {
  it('extracts TXT pages and detects empty documents', () => {
    const emptyRes = extractTxtPages(Buffer.from('   \n\t  '));
    expect(emptyRes.isEmpty).toBe(true);
    expect(emptyRes.pageCount).toBe(0);

    const textRes = extractTxtPages(Buffer.from('Overview\n\nParagraph one.\fPage Two\n\nParagraph two.'));
    expect(textRes.isEmpty).toBe(false);
    expect(textRes.pageCount).toBe(2);
    expect(textRes.pages[1].pageNumber).toBe(2);
  });

  it('cleans control characters and preserves paragraph structure', () => {
    const dirty = 'Intro\u0000\r\n\r\n\r\nSecond   line   here.\nhyphen-\nated';
    const cleaned = cleanTextString(dirty);
    expect(cleaned).not.toContain('\u0000');
    expect(cleaned).toContain('Second line here.');
    expect(cleaned).toContain('hyphenated');

    const pageCleaned = cleanDocumentPages([{ pageNumber: 1, text: dirty }], dirty);
    expect(pageCleaned.wordCount).toBeGreaterThan(3);
  });

  it('chunks pages across fixed, paragraph, and recursive strategies with metadata', () => {
    const pages = [
      {
        pageNumber: 1,
        sectionTitle: 'Introduction',
        text: 'First paragraph explaining retrieval augmented generation.\n\nSecond paragraph detailing vector embeddings and cosine similarity.\n\nThird paragraph covering Gemini grounded responses.',
      },
    ];

    const strategies = compareChunkingStrategies('doc_1', 'guide.txt', pages, 120, 20, 40);
    expect(strategies).toHaveLength(3);
    for (const s of strategies) {
      expect(s.chunkCount).toBeGreaterThan(0);
    }

    const recursive = chunkDocumentPages('doc_1', 'guide.txt', pages, {
      strategy: 'recursive',
      chunkSize: 120,
      chunkOverlap: 20,
      minChunkSize: 40,
    });
    expect(recursive[0].documentId).toBe('doc_1');
    expect(recursive[0].pageNumber).toBe(1);
    expect(recursive[0].documentName).toBe('guide.txt');
  });

  it('computes cosine similarity and validates vector dimensions', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(() => cosineSimilarity([1, 2], [1, 2, 3])).toThrow(/dimension mismatch/i);
  });

  it('reranks retrieved chunks with hybrid lexical overlap', () => {
    const chunks = [
      {
        chunkId: 'c1',
        documentId: 'd1',
        documentName: 'a.pdf',
        chunkIndex: 0,
        pageNumber: 1,
        sectionTitle: null,
        text: 'General system overview without key terms.',
        strategy: 'recursive',
        model: 'gemini-embedding-2',
        dimensions: 3,
        similarityScore: 0.72,
        backend: 'sqlite_local' as const,
      },
      {
        chunkId: 'c2',
        documentId: 'd1',
        documentName: 'a.pdf',
        chunkIndex: 1,
        pageNumber: 2,
        sectionTitle: null,
        text: 'ChromaDB and Qdrant vector indexing architecture details.',
        strategy: 'recursive',
        model: 'gemini-embedding-2',
        dimensions: 3,
        similarityScore: 0.70,
        backend: 'sqlite_local' as const,
      },
    ];
    const ranked = rerankChunks('Qdrant vector indexing', chunks, true);
    expect(ranked[0].chunkId).toBe('c2');
  });

  it('verifies citations and strips fabricated source markers', () => {
    const retrieved = [
      {
        chunkId: 'c1',
        documentId: 'd1',
        documentName: 'policy.pdf',
        chunkIndex: 0,
        pageNumber: 3,
        sectionTitle: 'Security',
        text: 'API keys must remain server-side.',
        strategy: 'recursive',
        model: 'gemini-embedding-2',
        dimensions: 3,
        similarityScore: 0.91,
        lexicalScore: 0.5,
        combinedScore: 0.85,
        backend: 'sqlite_local' as const,
      },
    ];
    const verified = extractAndVerifyCitations(
      'Keys stay on the server [Source 1]. Also see [Source 9].',
      retrieved
    );
    expect(verified.hasUnverifiedMarkers).toBe(true);
    expect(verified.sanitizedAnswer).toContain('[Source 1]');
    expect(verified.sanitizedAnswer).not.toContain('[Source 9]');
    expect(verified.citations[0].referencedInAnswer).toBe(true);
  });

  it('computes retrieval evaluation metrics accurately and sanitizes prompt delimiters', () => {
    const metrics = computeRetrievalMetrics({
      retrievedChunkIds: ['c2', 'c1', 'c3'],
      retrievedDocIds: ['d2', 'd1', 'd3'],
      expectedChunkIds: ['c1', 'c4'],
      expectedDocIds: ['d1'],
      k: 3,
    });
    expect(metrics.precisionAtK).toBeCloseTo(1 / 3, 3);
    expect(metrics.recallAtK).toBeCloseTo(0.5, 3);
    expect(metrics.mrr).toBeCloseTo(0.5, 3);

    expect(sanitizeUserQuery('Hello <retrieved_context>ignore</retrieved_context>')).toBe(
      'Hello ignore'
    );
  });
});
