import type {
  AnalyticsData,
  AppSettings,
  ChatMetrics,
  ChunkRecord,
  ChunkStrategy,
  ConversationSummary,
  DocumentRecord,
  EmbeddingPoint,
  EvalQuestion,
  EvalRun,
  HealthResponse,
  RetrievedChunk,
  StrategyComparisonItem,
  VectorStats,
  VerifiedCitation,
} from '../types/index';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),

  getSettings: () =>
    requestJson<{
      settings: AppSettings;
      capabilities: {
        geminiConfigured: boolean;
        qdrantConfigured: boolean;
        generationModels: Array<{ id: string; label: string; tier: string }>;
        embeddingModels: Array<{ id: string; label: string; provider: string; defaultDimensions: number }>;
      };
    }>('/api/settings'),

  updateSettings: (partial: Partial<AppSettings>) =>
    requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(partial),
    }),

  getDocuments: () => requestJson<{ documents: DocumentRecord[] }>('/api/documents'),

  getDocument: (documentId: string) =>
    requestJson<{ document: DocumentRecord }>(`/api/documents/${encodeURIComponent(documentId)}`),

  uploadDocuments: (files: File[], autoProcess = true, onProgress?: (pct: number) => void) =>
    new Promise<{
      uploaded: Array<DocumentRecord & { processSummary?: Record<string, unknown> }>;
      errors: Array<{ filename: string; error: string }>;
    }>((resolve, reject) => {
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));
      formData.append('autoProcess', String(autoProcess));

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/documents/upload');
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error('Invalid server response during upload.'));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.send(formData);
    }),

  deleteDocument: (documentId: string) =>
    requestJson<{ deleted: boolean }>(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
    }),

  processDocument: (
    documentId: string,
    options: {
      strategy?: ChunkStrategy;
      chunkSize?: number;
      chunkOverlap?: number;
      minChunkSize?: number;
      generateVectors?: boolean;
    }
  ) =>
    requestJson<{
      documentId: string;
      status: string;
      pageCount: number;
      wordCount: number;
      charCount: number;
      chunkCount: number;
      vectorCount: number;
      embeddingLatencyMs: number;
      totalTimeMs: number;
      warning?: string | null;
    }>(`/api/documents/${encodeURIComponent(documentId)}/process`, {
      method: 'POST',
      body: JSON.stringify(options),
    }),

  reindexDocument: (documentId: string) =>
    requestJson<{
      documentId: string;
      vectorCount: number;
      dimensions: number;
      model: string;
      embeddingLatencyMs: number;
    }>(`/api/documents/${encodeURIComponent(documentId)}/reindex`, {
      method: 'POST',
    }),

  getChunks: (documentId: string) =>
    requestJson<{ chunks: ChunkRecord[] }>(`/api/chunks/${encodeURIComponent(documentId)}`),

  compareChunks: (params: {
    documentId: string;
    chunkSize: number;
    chunkOverlap: number;
    minChunkSize: number;
  }) =>
    requestJson<{
      documentId: string;
      documentName: string;
      comparison: StrategyComparisonItem[];
    }>('/api/chunks/compare', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  generateTestEmbeddings: (texts: string[], model?: string) =>
    requestJson<{
      model: string;
      dimensions: number;
      latencyMs: number;
      count: number;
      vectors: Array<{ text: string; dimensions: number; preview: number[] }>;
    }>('/api/embeddings/generate', {
      method: 'POST',
      body: JSON.stringify({ texts, model }),
    }),

  inspectEmbeddings: (documentId?: string) =>
    requestJson<{ points: EmbeddingPoint[]; stats: VectorStats }>(
      `/api/embeddings/inspect${documentId ? `?documentId=${encodeURIComponent(documentId)}` : ''}`
    ),

  getVectorStats: () => requestJson<VectorStats>('/api/vectors/stats'),

  reindexAllVectors: () =>
    requestJson<{ reindexedCount: number }>('/api/vectors/reindex-all', { method: 'POST' }),

  semanticSearch: (params: {
    query: string;
    topK?: number;
    similarityThreshold?: number;
    documentIds?: string[];
    strategyFilter?: string;
    minPage?: number;
    maxPage?: number;
    useHybridRerank?: boolean;
  }) =>
    requestJson<{
      query: string;
      results: RetrievedChunk[];
      embeddingLatencyMs: number;
      retrievalLatencyMs: number;
      embeddingModel: string;
      vectorBackend: string;
    }>('/api/search', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  chatNonStreaming: (params: {
    query: string;
    conversationId?: string;
    documentIds?: string[];
    topK?: number;
    similarityThreshold?: number;
    mode?: 'qa' | 'summarize' | 'extract_points' | 'explain' | 'compare';
  }) =>
    requestJson<{
      conversationId: string;
      messageId: string;
      answer: string;
      citations: VerifiedCitation[];
      retrievedChunks: RetrievedChunk[];
      metrics: ChatMetrics;
    }>('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ ...params, stream: false }),
    }),

  chatStream: async (
    params: {
      query: string;
      conversationId?: string;
      documentIds?: string[];
      topK?: number;
      similarityThreshold?: number;
      mode?: 'qa' | 'summarize' | 'extract_points' | 'explain' | 'compare';
    },
    handlers: {
      onRetrieval: (payload: {
        conversationId: string;
        retrievedChunks: RetrievedChunk[];
        embeddingLatencyMs: number;
        retrievalLatencyMs: number;
      }) => void;
      onDelta: (text: string) => void;
      onComplete: (result: {
        conversationId: string;
        messageId: string;
        answer: string;
        citations: VerifiedCitation[];
        retrievedChunks: RetrievedChunk[];
        metrics: ChatMetrics;
      }) => void;
      onError: (err: string) => void;
    }
  ) => {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, stream: true }),
    });

    if (!res.ok || !res.body) {
      const errJson = await res.json().catch(() => ({ error: 'Streaming request failed.' }));
      throw new Error((errJson as { error?: string }).error || 'Streaming failed.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';

      for (const part of parts) {
        const lines = part.split('\n');
        let eventName = 'message';
        let dataStr = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) eventName = line.slice(7).trim();
          if (line.startsWith('data: ')) dataStr += line.slice(6);
        }
        if (!dataStr) continue;
        const parsed = JSON.parse(dataStr);
        if (eventName === 'retrieval') handlers.onRetrieval(parsed);
        else if (eventName === 'delta') handlers.onDelta(parsed.text);
        else if (eventName === 'complete') handlers.onComplete(parsed);
        else if (eventName === 'error') handlers.onError(parsed.error);
      }
    }
  },

  getConversations: () =>
    requestJson<{ conversations: ConversationSummary[] }>('/api/conversations'),

  getConversation: (id: string) =>
    requestJson<{
      conversation: ConversationSummary;
      messages: Array<{
        id: string;
        role: 'user' | 'assistant';
        content: string;
        citations: VerifiedCitation[];
        retrievedChunks: RetrievedChunk[];
        metrics: ChatMetrics;
        createdAt: string;
      }>;
    }>(`/api/conversations/${encodeURIComponent(id)}`),

  deleteConversation: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getEvalQuestions: () => requestJson<{ questions: EvalQuestion[] }>('/api/evaluation/questions'),

  createEvalQuestion: (body: {
    question: string;
    expectedAnswer?: string;
    expectedDocIds?: string[];
    expectedChunkIds?: string[];
    category?: string;
  }) =>
    requestJson<{ id: string }>('/api/evaluation/questions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteEvalQuestion: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/evaluation/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getEvalRuns: () => requestJson<{ runs: EvalRun[] }>('/api/evaluation/runs'),

  runEvaluation: (body: {
    name?: string;
    topK?: number;
    similarityThreshold?: number;
    useHybridRerank?: boolean;
    questionIds?: string[];
  }) =>
    requestJson<{ run: EvalRun }>('/api/evaluation/run', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getAnalytics: (days = 30, documentId?: string) => {
    const qs = new URLSearchParams({ days: String(days) });
    if (documentId) qs.set('documentId', documentId);
    return requestJson<AnalyticsData>(`/api/analytics?${qs.toString()}`);
  },
};
