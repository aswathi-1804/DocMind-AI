import type { RerankedChunk } from './reranker.ts';

export interface VerifiedCitation {
  sourceIndex: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  sectionTitle: string | null;
  similarityScore: number;
  combinedScore: number;
  excerpt: string;
  referencedInAnswer: boolean;
}

export function extractAndVerifyCitations(
  answerText: string,
  retrievedChunks: RerankedChunk[]
): {
  citations: VerifiedCitation[];
  hasUnverifiedMarkers: boolean;
  sanitizedAnswer: string;
} {
  const referencedIndices = new Set<number>();
  const markerRegex = /\[Source\s+(\d+)\]/gi;
  let hasUnverifiedMarkers = false;

  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(answerText)) !== null) {
    const idx = Number(match[1]);
    if (idx >= 1 && idx <= retrievedChunks.length) {
      referencedIndices.add(idx);
    } else {
      hasUnverifiedMarkers = true;
    }
  }

  // Strip out any hallucinated [Source N] markers whose index exceeds retrievedChunks.length
  const sanitizedAnswer = answerText.replace(/\[Source\s+(\d+)\]/gi, (full, numStr) => {
    const idx = Number(numStr);
    return idx >= 1 && idx <= retrievedChunks.length ? full : '';
  });

  const citations: VerifiedCitation[] = retrievedChunks.map((chunk, i) => {
    const sourceIndex = i + 1;
    return {
      sourceIndex,
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      similarityScore: chunk.similarityScore,
      combinedScore: chunk.combinedScore,
      excerpt: chunk.text,
      referencedInAnswer: referencedIndices.has(sourceIndex),
    };
  });

  return {
    citations,
    hasUnverifiedMarkers,
    sanitizedAnswer: sanitizedAnswer.trim(),
  };
}
