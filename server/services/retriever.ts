import { getStoredSettings } from '../database.ts';
import { generateQueryEmbedding } from './embeddings.ts';
import { searchVectors } from './vectorStore.ts';
import { rerankChunks } from './reranker.ts';
import type { RerankedChunk } from './reranker.ts';

export interface RetrievalRequest {
  query: string;
  topK?: number;
  similarityThreshold?: number;
  documentIds?: string[];
  strategyFilter?: string;
  minPage?: number;
  maxPage?: number;
  useHybridRerank?: boolean;
}

export interface RetrievalResponse {
  query: string;
  results: RerankedChunk[];
  embeddingLatencyMs: number;
  retrievalLatencyMs: number;
  embeddingModel: string;
  vectorBackend: string;
}

export async function retrieveRelevantChunks(req: RetrievalRequest): Promise<RetrievalResponse> {
  const settings = getStoredSettings();
  const topK = req.topK ?? settings.topK;
  const similarityThreshold = req.similarityThreshold ?? settings.similarityThreshold;
  const useHybrid = req.useHybridRerank ?? settings.useHybridRerank;

  const queryEmbedding = await generateQueryEmbedding(req.query, settings.embeddingModel);

  const searchRes = await searchVectors({
    queryVector: queryEmbedding.vector,
    topK: useHybrid ? Math.min(25, topK * 2) : topK,
    similarityThreshold,
    documentIds: req.documentIds,
    strategyFilter: req.strategyFilter,
    minPage: req.minPage,
    maxPage: req.maxPage,
    backend: settings.vectorStoreBackend,
    qdrantCollection: settings.qdrantCollection,
  });

  const reranked = rerankChunks(req.query, searchRes.results, useHybrid).slice(0, topK);

  return {
    query: req.query,
    results: reranked,
    embeddingLatencyMs: queryEmbedding.latencyMs,
    retrievalLatencyMs: searchRes.retrievalLatencyMs,
    embeddingModel: queryEmbedding.model,
    vectorBackend: settings.vectorStoreBackend,
  };
}
