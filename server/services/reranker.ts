import type { VectorSearchResult } from './vectorStore.ts';

export interface RerankedChunk extends VectorSearchResult {
  lexicalScore: number;
  combinedScore: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'what', 'which', 'who', 'when', 'where', 'why', 'how', 'this', 'that', 'these', 'those',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

export function rerankChunks(
  query: string,
  candidates: VectorSearchResult[],
  useHybrid = true
): RerankedChunk[] {
  const queryTerms = new Set(tokenize(query));

  const scored: RerankedChunk[] = candidates.map((chunk) => {
    if (!useHybrid || queryTerms.size === 0) {
      return {
        ...chunk,
        lexicalScore: 0,
        combinedScore: chunk.similarityScore,
      };
    }

    const chunkLower = chunk.text.toLowerCase();
    let matches = 0;
    for (const term of queryTerms) {
      if (chunkLower.includes(term)) {
        matches++;
      }
    }
    const lexicalScore = Number((matches / queryTerms.size).toFixed(4));
    const combinedScore = Number((chunk.similarityScore * 0.82 + lexicalScore * 0.18).toFixed(4));

    return {
      ...chunk,
      lexicalScore,
      combinedScore,
    };
  });

  scored.sort((a, b) => b.combinedScore - a.combinedScore);
  return scored;
}
