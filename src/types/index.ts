export type NavPageId =
  | 'dashboard'
  | 'documents'
  | 'processing'
  | 'chunks'
  | 'embeddings'
  | 'vectors'
  | 'search'
  | 'chat'
  | 'inspector'
  | 'evaluation'
  | 'analytics'
  | 'settings';

export type ChunkStrategy = 'fixed' | 'paragraph' | 'recursive';
export type VectorStoreBackend = 'sqlite_local' | 'qdrant';
export type ThinkingLevel = 'low' | 'medium' | 'high';

export interface AppSettings {
  generationModel: string;
  embeddingModel: string;
  thinkingLevel: ThinkingLevel;
  streamResponses: boolean;
  vectorStoreBackend: VectorStoreBackend;
  qdrantCollection: string;
  chunkStrategy: ChunkStrategy;
  chunkSize: number;
  chunkOverlap: number;
  minChunkSize: number;
  topK: number;
  similarityThreshold: number;
  useHybridRerank: boolean;
  theme: 'light' | 'dark';
}

export interface HealthResponse {
  status: string;
  timestamp: string;
  services: {
    database: string;
    geminiConfigured: boolean;
    qdrantConfigured: boolean;
    vectorBackend: VectorStoreBackend;
  };
  models: {
    generationModel: string;
    embeddingModel: string;
  };
  counts: {
    totalDocuments: number;
    processedDocuments: number;
    indexedDocuments: number;
    failedDocuments: number;
    totalChunks: number;
    totalVectors: number;
  };
}

export interface DocumentPage {
  pageNumber: number;
  text: string;
  sectionTitle?: string;
}

export interface DocumentRecord {
  id: string;
  name: string;
  fileExt: '.pdf' | '.docx' | '.txt';
  mimeType: string;
  fileSize: number;
  fileHash: string;
  pageCount: number;
  wordCount: number;
  charCount: number;
  status: 'uploaded' | 'processing' | 'chunked' | 'indexed' | 'failed';
  errorMessage: string | null;
  processingTimeMs: number;
  createdAt: string;
  updatedAt: string;
  chunkCount: number;
  vectorCount: number;
  metadata?: Record<string, unknown>;
  rawText?: string;
  cleanedText?: string;
  pages?: DocumentPage[];
}

export interface ChunkRecord {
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
  createdAt: string;
  hasVector?: number;
  vectorDimensions?: number | null;
  vectorModel?: string | null;
}

export interface StrategyComparisonItem {
  strategy: ChunkStrategy;
  chunkCount: number;
  avgChars: number;
  minChars: number;
  maxChars: number;
  totalTokensEstimate: number;
  previewChunks: Array<{
    id: string;
    chunkIndex: number;
    pageNumber: number;
    charCount: number;
    tokenEstimate: number;
    text: string;
  }>;
}

export interface EmbeddingPoint {
  chunkId: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  pageNumber: number;
  model: string;
  dimensions: number;
  norm: number;
  createdAt: string;
  snippet: string;
  sampleValues: number[];
  x: number;
  y: number;
}

export interface VectorStats {
  totalVectors: number;
  indexedDocuments: number;
  dimensions: number;
  activeModel: string;
  storageBytes: number;
  qdrantConfigured: boolean;
  activeBackend: VectorStoreBackend;
  qdrantCollection: string;
  perDocument: Array<{
    documentId: string;
    documentName: string;
    status: string;
    vectorCount: number;
    dimensions: number | null;
    model: string | null;
    indexedAt: string | null;
  }>;
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  pageNumber: number;
  sectionTitle: string | null;
  text: string;
  strategy: string;
  model: string;
  dimensions: number;
  similarityScore: number;
  lexicalScore: number;
  combinedScore: number;
  backend: VectorStoreBackend;
}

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

export interface ChatMetrics {
  embeddingLatencyMs?: number;
  retrievalLatencyMs?: number;
  generationLatencyMs?: number;
  totalLatencyMs?: number;
  model?: string;
  topK?: number;
  retrievedCount?: number;
  avgSimilarity?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: VerifiedCitation[];
  retrievedChunks: RetrievedChunk[];
  metrics: ChatMetrics;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  documentIds: string[];
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface SourceInspectionTarget {
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkId: string;
  similarityScore?: number;
  excerpt: string;
  relatedAnswer?: string;
}

export interface EvalQuestion {
  id: string;
  question: string;
  expectedAnswer: string | null;
  expectedDocIds: string[];
  expectedChunkIds: string[];
  category: string;
  createdAt: string;
}

export interface EvalQuestionResult {
  questionId: string;
  question: string;
  expectedAnswer: string | null;
  generatedAnswer: string;
  retrievedChunkIds: string[];
  retrievedDocIds: string[];
  expectedDocIds: string[];
  expectedChunkIds: string[];
  precisionAtK: number | null;
  recallAtK: number | null;
  mrr: number | null;
  faithfulness: number | null;
  answerRelevance: number | null;
  contextRelevance: number | null;
  unsupportedClaimRate: number | null;
  judgeReasoning: string | null;
  embeddingLatencyMs: number;
  retrievalLatencyMs: number;
  generationLatencyMs: number;
  totalLatencyMs: number;
  avgSimilarity: number;
}

export interface EvalRun {
  id: string;
  name: string;
  config: {
    name: string;
    topK: number;
    similarityThreshold: number;
    useHybridRerank: boolean;
  };
  summary: {
    questionCount: number;
    referenceQuestionCount: number;
    avgPrecisionAtK: number | null;
    avgRecallAtK: number | null;
    avgMrr: number | null;
    avgFaithfulness: number | null;
    avgAnswerRelevance: number | null;
    avgContextRelevance: number | null;
    avgUnsupportedClaimRate: number | null;
    avgEmbeddingLatencyMs: number;
    avgRetrievalLatencyMs: number;
    avgGenerationLatencyMs: number;
    avgTotalLatencyMs: number;
  };
  results: EvalQuestionResult[];
  createdAt: string;
}

export interface AnalyticsData {
  overview: {
    totalDocuments: number;
    processedDocuments: number;
    indexedDocuments: number;
    failedDocuments: number;
    totalWords: number;
    totalChunks: number;
    embeddingsGenerated: number;
    totalQuestionsAsked: number;
    avgRetrievalLatencyMs: number;
    avgGenerationLatencyMs: number;
    avgEmbeddingLatencyMs: number;
    avgTotalLatencyMs: number;
    avgSimilarityScore: number;
  };
  telemetrySeries: Array<{
    date: string;
    documentsProcessed: number;
    questionsAsked: number;
    avgRetrievalMs: number | null;
    avgGenerationMs: number | null;
  }>;
  modelUsage: Array<{
    model: string;
    count: number;
    avgLatencyMs: number;
  }>;
  strategyBreakdown: Array<{
    strategy: string;
    chunkCount: number;
    avgChars: number;
  }>;
  recentUploads: Array<{
    id: string;
    name: string;
    fileExt: string;
    status: string;
    pageCount: number;
    createdAt: string;
  }>;
  recentConversations: Array<{
    id: string;
    title: string;
    updatedAt: string;
    messageCount: number;
  }>;
  evaluationHistory: Array<{
    id: string;
    name: string;
    summary: EvalRun['summary'];
    createdAt: string;
  }>;
}
