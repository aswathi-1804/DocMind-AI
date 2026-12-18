import { getGeminiClient, withRetry } from './llmService.ts';

export interface EmbeddingBatchResult {
  embeddings: number[][];
  model: string;
  dimensions: number;
  latencyMs: number;
}

export function computeVectorNorm(vec: number[]): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

export function validateEmbeddingCompatibility(vecA: number[], vecB: number[]): void {
  if (vecA.length === 0 || vecB.length === 0) {
    throw new Error('Cannot compare empty embedding vectors.');
  }
  if (vecA.length !== vecB.length) {
    throw new Error(
      `Embedding dimension mismatch (${vecA.length} vs ${vecB.length}). Re-index documents with the active embedding model.`
    );
  }
}

export async function generateEmbeddings(
  texts: string[],
  model = 'gemini-embedding-2'
): Promise<EmbeddingBatchResult> {
  if (texts.length === 0) {
    return { embeddings: [], model, dimensions: 0, latencyMs: 0 };
  }

  const ai = getGeminiClient();
  const started = performance.now();
  const allEmbeddings: number[][] = [];
  const batchSize = 16;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await withRetry(() =>
      ai.models.embedContent({
        model,
        contents: batch,
      })
    );

    const batchVectors = (response.embeddings ?? []).map((item) => item.values ?? []);
    if (batchVectors.length !== batch.length) {
      throw new Error(
        `Embedding API returned ${batchVectors.length} vectors for a batch of ${batch.length} texts.`
      );
    }
    for (const vec of batchVectors) {
      if (!Array.isArray(vec) || vec.length === 0) {
        throw new Error('Embedding API returned an empty vector.');
      }
      allEmbeddings.push(vec);
    }
  }

  const dimensions = allEmbeddings[0]?.length ?? 0;
  for (const vec of allEmbeddings) {
    if (vec.length !== dimensions) {
      throw new Error('Inconsistent vector dimensions returned within embedding batch.');
    }
  }

  return {
    embeddings: allEmbeddings,
    model,
    dimensions,
    latencyMs: Math.round(performance.now() - started),
  };
}

export async function generateQueryEmbedding(
  query: string,
  model = 'gemini-embedding-2'
): Promise<{ vector: number[]; dimensions: number; latencyMs: number; model: string }> {
  const res = await generateEmbeddings([query], model);
  return {
    vector: res.embeddings[0],
    dimensions: res.dimensions,
    latencyMs: res.latencyMs,
    model: res.model,
  };
}

export function projectVectorTo2D(vec: number[]): { x: number; y: number } {
  if (vec.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (let i = 0; i < vec.length; i++) {
    const angle1 = (i * 2.399963229728653) % (Math.PI * 2);
    const angle2 = (i * 1.199981614864326) % (Math.PI * 2);
    x += vec[i] * Math.cos(angle1);
    y += vec[i] * Math.sin(angle2);
  }
  const scale = 1 / Math.sqrt(vec.length);
  return {
    x: Number((x * scale * 10).toFixed(4)),
    y: Number((y * scale * 10).toFixed(4)),
  };
}
