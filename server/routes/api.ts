import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import {
  EMBEDDING_MODELS,
  GENERATION_MODELS,
  MAX_FILE_SIZE_BYTES,
  UPLOADS_DIR,
} from '../config.ts';
import type { AppSettings, ChunkStrategy } from '../config.ts';
import { db, getStoredSettings, saveStoredSettings } from '../database.ts';
import { compareChunkingStrategies } from '../services/chunking.ts';
import {
  computeFileHash,
  resolveSafeUploadPath,
  validateExtension,
} from '../services/documentLoader.ts';
import {
  getDocumentPages,
  processDocumentPipeline,
  reindexDocumentVectors,
  removeDocumentCompletely,
} from '../services/documentProcessor.ts';
import { generateEmbeddings } from '../services/embeddings.ts';
import { runRagEvaluation } from '../services/evaluationService.ts';
import { isGeminiConfigured } from '../services/llmService.ts';
import { runRagPipeline, streamRagPipeline } from '../services/ragPipeline.ts';
import { retrieveRelevantChunks } from '../services/retriever.ts';
import {
  getEmbeddingPreviewAnd2DPoints,
  getVectorCollectionStats,
  isQdrantConfigured,
} from '../services/vectorStore.ts';

export const apiRouter = express.Router();

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI rate limit reached. Please wait a few seconds before sending another request.' },
});

apiRouter.use(generalLimiter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 10,
  },
});

apiRouter.get('/health', (_req, res) => {
  try {
    const docStats = db
      .prepare(
        `SELECT
          COUNT(*) as totalDocuments,
          SUM(CASE WHEN status IN ('chunked', 'indexed') THEN 1 ELSE 0 END) as processedDocuments,
          SUM(CASE WHEN status = 'indexed' THEN 1 ELSE 0 END) as indexedDocuments,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failedDocuments
        FROM documents`
      )
      .get() as Record<string, number>;

    const chunkCount = (db.prepare('SELECT COUNT(*) as c FROM chunks').get() as { c: number }).c;
    const vectorCount = (db.prepare('SELECT COUNT(*) as c FROM vectors').get() as { c: number }).c;
    const settings = getStoredSettings();

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      services: {
        database: 'connected',
        geminiConfigured: isGeminiConfigured(),
        qdrantConfigured: isQdrantConfigured(),
        vectorBackend: settings.vectorStoreBackend,
      },
      models: {
        generationModel: settings.generationModel,
        embeddingModel: settings.embeddingModel,
      },
      counts: {
        totalDocuments: docStats.totalDocuments ?? 0,
        processedDocuments: docStats.processedDocuments ?? 0,
        indexedDocuments: docStats.indexedDocuments ?? 0,
        failedDocuments: docStats.failedDocuments ?? 0,
        totalChunks: chunkCount,
        totalVectors: vectorCount,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Health check failed.' });
  }
});

apiRouter.get('/settings', (_req, res) => {
  const settings = getStoredSettings();
  res.json({
    settings,
    capabilities: {
      geminiConfigured: isGeminiConfigured(),
      qdrantConfigured: isQdrantConfigured(),
      generationModels: GENERATION_MODELS,
      embeddingModels: EMBEDDING_MODELS,
    },
  });
});

apiRouter.put('/settings', (req, res) => {
  try {
    const body = req.body as Partial<AppSettings>;
    const sanitized: Partial<AppSettings> = {};

    if (typeof body.generationModel === 'string' && GENERATION_MODELS.some((m) => m.id === body.generationModel)) {
      sanitized.generationModel = body.generationModel;
    }
    if (typeof body.embeddingModel === 'string' && EMBEDDING_MODELS.some((m) => m.id === body.embeddingModel)) {
      sanitized.embeddingModel = body.embeddingModel;
    }
    if (body.thinkingLevel === 'low' || body.thinkingLevel === 'medium' || body.thinkingLevel === 'high') {
      sanitized.thinkingLevel = body.thinkingLevel;
    }
    if (typeof body.streamResponses === 'boolean') {
      sanitized.streamResponses = body.streamResponses;
    }
    if (body.vectorStoreBackend === 'sqlite_local' || body.vectorStoreBackend === 'qdrant') {
      sanitized.vectorStoreBackend = body.vectorStoreBackend;
    }
    if (typeof body.qdrantCollection === 'string' && body.qdrantCollection.trim()) {
      sanitized.qdrantCollection = body.qdrantCollection.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    }
    if (body.chunkStrategy === 'fixed' || body.chunkStrategy === 'paragraph' || body.chunkStrategy === 'recursive') {
      sanitized.chunkStrategy = body.chunkStrategy;
    }
    if (typeof body.chunkSize === 'number' && body.chunkSize >= 150 && body.chunkSize <= 4000) {
      sanitized.chunkSize = Math.round(body.chunkSize);
    }
    if (typeof body.chunkOverlap === 'number' && body.chunkOverlap >= 0 && body.chunkOverlap <= 1000) {
      sanitized.chunkOverlap = Math.round(body.chunkOverlap);
    }
    if (typeof body.minChunkSize === 'number' && body.minChunkSize >= 20 && body.minChunkSize <= 1000) {
      sanitized.minChunkSize = Math.round(body.minChunkSize);
    }
    if (typeof body.topK === 'number' && body.topK >= 1 && body.topK <= 25) {
      sanitized.topK = Math.round(body.topK);
    }
    if (typeof body.similarityThreshold === 'number' && body.similarityThreshold >= 0 && body.similarityThreshold <= 0.99) {
      sanitized.similarityThreshold = Number(body.similarityThreshold.toFixed(2));
    }
    if (typeof body.useHybridRerank === 'boolean') {
      sanitized.useHybridRerank = body.useHybridRerank;
    }
    if (body.theme === 'light' || body.theme === 'dark') {
      sanitized.theme = body.theme;
    }

    const updated = saveStoredSettings(sanitized);
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
  }
});

// Upload single or multiple documents
apiRouter.post('/documents/upload', upload.array('files', 10), async (req, res) => {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'No files provided. Upload PDF, DOCX, or TXT files.' });
      return;
    }

    const autoProcess = req.body?.autoProcess !== 'false';
    const results: Array<Record<string, unknown>> = [];
    const errors: Array<{ filename: string; error: string }> = [];

    for (const file of files) {
      try {
        const ext = validateExtension(file.originalname);
        if (file.size === 0) {
          errors.push({ filename: file.originalname, error: 'File is empty (0 bytes).' });
          continue;
        }
        const fileHash = computeFileHash(file.buffer);
        const duplicate = db
          .prepare('SELECT id, original_name FROM documents WHERE file_hash = ?')
          .get(fileHash) as { id: string; original_name: string } | undefined;

        if (duplicate) {
          errors.push({
            filename: file.originalname,
            error: `Duplicate document detected (matches "${duplicate.original_name}", ID: ${duplicate.id}).`,
          });
          continue;
        }

        const docId = `doc_${crypto.randomUUID().slice(0, 12)}`;
        const storedFilename = `${docId}${ext}`;
        const destPath = resolveSafeUploadPath(storedFilename);
        await fs.mkdir(UPLOADS_DIR, { recursive: true });
        await fs.writeFile(destPath, file.buffer);

        const now = new Date().toISOString();
        db.prepare(
          `INSERT INTO documents (
            id, filename, original_name, file_ext, mime_type, file_size, file_hash,
            status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'uploaded', ?, ?)`
        ).run(
          docId,
          storedFilename,
          file.originalname,
          ext,
          file.mimetype || 'application/octet-stream',
          file.size,
          fileHash,
          now,
          now
        );

        let processSummary: Record<string, unknown> | null = null;
        if (autoProcess) {
          try {
            processSummary = await processDocumentPipeline(docId, { generateVectors: true });
          } catch (procErr) {
            processSummary = {
              status: 'failed',
              error: procErr instanceof Error ? procErr.message : 'Processing failed',
            };
          }
        }

        const docRow = db
          .prepare(
            `SELECT id, original_name as name, file_ext as fileExt, mime_type as mimeType,
                    file_size as fileSize, file_hash as fileHash, page_count as pageCount,
                    word_count as wordCount, char_count as charCount, status, error_message as errorMessage,
                    processing_time_ms as processingTimeMs, created_at as createdAt, updated_at as updatedAt
             FROM documents WHERE id = ?`
          )
          .get(docId) as Record<string, unknown>;

        results.push({ ...docRow, processSummary });
      } catch (fileErr) {
        errors.push({
          filename: file.originalname,
          error: fileErr instanceof Error ? fileErr.message : 'Upload validation failed.',
        });
      }
    }

    res.status(results.length > 0 ? 201 : 400).json({ uploaded: results, errors });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Document upload failed.' });
  }
});

apiRouter.get('/documents', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT
        d.id,
        d.original_name as name,
        d.file_ext as fileExt,
        d.mime_type as mimeType,
        d.file_size as fileSize,
        d.file_hash as fileHash,
        d.page_count as pageCount,
        d.word_count as wordCount,
        d.char_count as charCount,
        d.status,
        d.error_message as errorMessage,
        d.metadata_json as metadataJson,
        d.processing_time_ms as processingTimeMs,
        d.created_at as createdAt,
        d.updated_at as updatedAt,
        (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) as chunkCount,
        (SELECT COUNT(*) FROM vectors v WHERE v.document_id = d.id) as vectorCount
      FROM documents d
      ORDER BY d.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const formatted = rows.map((r) => ({
    ...r,
    metadata: r.metadataJson ? JSON.parse(String(r.metadataJson)) : {},
    metadataJson: undefined,
  }));

  res.json({ documents: formatted });
});

apiRouter.get('/documents/:document_id', (req, res) => {
  const doc = db
    .prepare(
      `SELECT
        d.id, d.original_name as name, d.file_ext as fileExt, d.mime_type as mimeType,
        d.file_size as fileSize, d.file_hash as fileHash, d.page_count as pageCount,
        d.word_count as wordCount, d.char_count as charCount, d.status,
        d.error_message as errorMessage, d.raw_text as rawText, d.cleaned_text as cleanedText,
        d.pages_json as pagesJson, d.metadata_json as metadataJson,
        d.processing_time_ms as processingTimeMs, d.created_at as createdAt, d.updated_at as updatedAt,
        (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) as chunkCount,
        (SELECT COUNT(*) FROM vectors v WHERE v.document_id = d.id) as vectorCount
      FROM documents d WHERE d.id = ?`
    )
    .get(req.params.document_id) as Record<string, unknown> | undefined;

  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  res.json({
    document: {
      ...doc,
      pages: doc.pagesJson ? JSON.parse(String(doc.pagesJson)) : [],
      metadata: doc.metadataJson ? JSON.parse(String(doc.metadataJson)) : {},
      pagesJson: undefined,
      metadataJson: undefined,
    },
  });
});

apiRouter.get('/documents/:document_id/file', async (req, res) => {
  try {
    const doc = db
      .prepare('SELECT filename, original_name, mime_type, file_ext FROM documents WHERE id = ?')
      .get(req.params.document_id) as
      | { filename: string; original_name: string; mime_type: string; file_ext: string }
      | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const filePath = resolveSafeUploadPath(doc.filename);
    const contentType =
      doc.file_ext === '.pdf'
        ? 'application/pdf'
        : doc.file_ext === '.txt'
        ? 'text/plain; charset=utf-8'
        : doc.mime_type;

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.original_name)}"`);
    res.sendFile(filePath);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'File not accessible.' });
  }
});

apiRouter.delete('/documents/:document_id', async (req, res) => {
  try {
    const exists = db.prepare('SELECT id FROM documents WHERE id = ?').get(req.params.document_id);
    if (!exists) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    await removeDocumentCompletely(req.params.document_id);
    res.json({ deleted: true, documentId: req.params.document_id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete document.' });
  }
});

apiRouter.post('/documents/:document_id/process', async (req, res) => {
  try {
    const body = req.body as {
      strategy?: ChunkStrategy;
      chunkSize?: number;
      chunkOverlap?: number;
      minChunkSize?: number;
      generateVectors?: boolean;
    };
    const result = await processDocumentPipeline(req.params.document_id, body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Processing failed.' });
  }
});

apiRouter.post('/documents/:document_id/reindex', aiLimiter, async (req, res) => {
  try {
    const result = await reindexDocumentVectors(req.params.document_id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Re-indexing failed.' });
  }
});

apiRouter.get('/chunks/:document_id', (req, res) => {
  const chunks = db
    .prepare(
      `SELECT
        c.id, c.document_id as documentId, c.document_name as documentName,
        c.chunk_index as chunkIndex, c.page_number as pageNumber,
        c.section_title as sectionTitle, c.text, c.char_count as charCount,
        c.token_estimate as tokenEstimate, c.strategy, c.chunk_size as chunkSize,
        c.chunk_overlap as chunkOverlap, c.start_offset as startOffset,
        c.end_offset as endOffset, c.created_at as createdAt,
        CASE WHEN v.chunk_id IS NOT NULL THEN 1 ELSE 0 END as hasVector,
        v.dimensions as vectorDimensions,
        v.model as vectorModel
      FROM chunks c
      LEFT JOIN vectors v ON c.id = v.chunk_id
      WHERE c.document_id = ?
      ORDER BY c.chunk_index ASC`
    )
    .all(req.params.document_id);

  res.json({ chunks });
});

apiRouter.post('/chunks/compare', (req, res) => {
  try {
    const { documentId, chunkSize = 800, chunkOverlap = 120, minChunkSize = 100 } = req.body as {
      documentId: string;
      chunkSize?: number;
      chunkOverlap?: number;
      minChunkSize?: number;
    };

    const doc = db.prepare('SELECT id, original_name FROM documents WHERE id = ?').get(documentId) as
      | { id: string; original_name: string }
      | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const pages = getDocumentPages(documentId);
    if (pages.length === 0) {
      res.status(400).json({ error: 'Document has not been processed yet.' });
      return;
    }

    const comparison = compareChunkingStrategies(
      doc.id,
      doc.original_name,
      pages,
      Math.max(150, Number(chunkSize)),
      Math.max(0, Number(chunkOverlap)),
      Math.max(20, Number(minChunkSize))
    );

    res.json({ documentId: doc.id, documentName: doc.original_name, comparison });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Chunk comparison failed.' });
  }
});

apiRouter.post('/embeddings/generate', aiLimiter, async (req, res) => {
  try {
    const { documentId, texts, model } = req.body as {
      documentId?: string;
      texts?: string[];
      model?: string;
    };
    const settings = getStoredSettings();
    const activeModel = model || settings.embeddingModel;

    if (documentId) {
      const result = await reindexDocumentVectors(documentId);
      res.json(result);
      return;
    }

    if (Array.isArray(texts) && texts.length > 0) {
      const cleanTexts = texts.map((t) => String(t).trim()).filter(Boolean).slice(0, 16);
      const emb = await generateEmbeddings(cleanTexts, activeModel);
      res.json({
        model: emb.model,
        dimensions: emb.dimensions,
        latencyMs: emb.latencyMs,
        count: emb.embeddings.length,
        vectors: emb.embeddings.map((vec, i) => ({
          text: cleanTexts[i],
          dimensions: vec.length,
          preview: vec.slice(0, 16).map((n) => Number(n.toFixed(5))),
        })),
      });
      return;
    }

    res.status(400).json({ error: 'Provide either documentId or texts array.' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Embedding generation failed.' });
  }
});

apiRouter.get('/embeddings/inspect', (req, res) => {
  const documentId = typeof req.query.documentId === 'string' && req.query.documentId ? req.query.documentId : undefined;
  const points = getEmbeddingPreviewAnd2DPoints(documentId, 180);
  const stats = getVectorCollectionStats();
  res.json({ points, stats });
});

apiRouter.get('/vectors/stats', (_req, res) => {
  const stats = getVectorCollectionStats();
  const settings = getStoredSettings();
  res.json({
    ...stats,
    activeBackend: settings.vectorStoreBackend,
    qdrantCollection: settings.qdrantCollection,
  });
});

apiRouter.post('/vectors/reindex-all', aiLimiter, async (_req, res) => {
  try {
    const docs = db
      .prepare("SELECT id, original_name FROM documents WHERE status IN ('chunked', 'indexed')")
      .all() as Array<{ id: string; original_name: string }>;

    const results: Array<Record<string, unknown>> = [];
    for (const doc of docs) {
      const r = await reindexDocumentVectors(doc.id);
      results.push({ ...r, documentName: doc.original_name });
    }
    res.json({ reindexedCount: results.length, results });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk re-indexing failed.' });
  }
});

apiRouter.post('/search', aiLimiter, async (req, res) => {
  try {
    const { query, topK, similarityThreshold, documentIds, strategyFilter, minPage, maxPage, useHybridRerank } =
      req.body as {
        query: string;
        topK?: number;
        similarityThreshold?: number;
        documentIds?: string[];
        strategyFilter?: string;
        minPage?: number;
        maxPage?: number;
        useHybridRerank?: boolean;
      };

    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Search query cannot be empty.' });
      return;
    }

    const result = await retrieveRelevantChunks({
      query: query.trim(),
      topK,
      similarityThreshold,
      documentIds,
      strategyFilter,
      minPage,
      maxPage,
      useHybridRerank,
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Semantic search failed.' });
  }
});

apiRouter.post('/chat', aiLimiter, async (req, res) => {
  const { query, conversationId, documentIds, topK, similarityThreshold, mode, stream } = req.body as {
    query: string;
    conversationId?: string;
    documentIds?: string[];
    topK?: number;
    similarityThreshold?: number;
    mode?: 'qa' | 'summarize' | 'extract_points' | 'explain' | 'compare';
    stream?: boolean;
  };

  if (!query || !query.trim()) {
    res.status(400).json({ error: 'Question cannot be empty.' });
    return;
  }

  const settings = getStoredSettings();
  const shouldStream = stream ?? settings.streamResponses;

  if (shouldStream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    await streamRagPipeline(
      { query, conversationId, documentIds, topK, similarityThreshold, mode },
      {
        onRetrieval: (payload) => sendEvent('retrieval', payload),
        onDelta: (delta) => sendEvent('delta', { text: delta }),
        onComplete: (finalResult) => {
          sendEvent('complete', finalResult);
          res.end();
        },
        onError: (err) => {
          sendEvent('error', { error: err.message });
          res.end();
        },
      }
    );
    return;
  }

  try {
    const result = await runRagPipeline({
      query,
      conversationId,
      documentIds,
      topK,
      similarityThreshold,
      mode,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Chat generation failed.' });
  }
});

apiRouter.get('/conversations', (_req, res) => {
  const convs = db
    .prepare(
      `SELECT
        c.id, c.title, c.document_ids_json as documentIdsJson,
        c.created_at as createdAt, c.updated_at as updatedAt,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) as messageCount
      FROM conversations c
      ORDER BY c.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    conversations: convs.map((c) => ({
      ...c,
      documentIds: JSON.parse(String(c.documentIdsJson || '[]')),
      documentIdsJson: undefined,
    })),
  });
});

apiRouter.get('/conversations/:id', (req, res) => {
  const conv = db
    .prepare('SELECT id, title, document_ids_json as documentIdsJson, created_at as createdAt, updated_at as updatedAt FROM conversations WHERE id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const messages = db
    .prepare(
      `SELECT id, role, content, citations_json as citationsJson,
              retrieved_chunks_json as retrievedChunksJson, metrics_json as metricsJson,
              created_at as createdAt
       FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`
    )
    .all(req.params.id) as Array<Record<string, unknown>>;

  res.json({
    conversation: {
      ...conv,
      documentIds: JSON.parse(String(conv.documentIdsJson || '[]')),
      documentIdsJson: undefined,
    },
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      citations: JSON.parse(String(m.citationsJson || '[]')),
      retrievedChunks: JSON.parse(String(m.retrievedChunksJson || '[]')),
      metrics: JSON.parse(String(m.metricsJson || '{}')),
      createdAt: m.createdAt,
    })),
  });
});

apiRouter.delete('/conversations/:id', (req, res) => {
  db.prepare('DELETE FROM conversations WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// RAG Evaluation routes
apiRouter.get('/evaluation/questions', (_req, res) => {
  const rows = db.prepare('SELECT * FROM eval_questions ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;
  res.json({
    questions: rows.map((r) => ({
      id: r.id,
      question: r.question,
      expectedAnswer: r.expected_answer,
      expectedDocIds: JSON.parse(String(r.expected_doc_ids_json || '[]')),
      expectedChunkIds: JSON.parse(String(r.expected_chunk_ids_json || '[]')),
      category: r.category,
      createdAt: r.created_at,
    })),
  });
});

apiRouter.post('/evaluation/questions', (req, res) => {
  const { question, expectedAnswer, expectedDocIds, expectedChunkIds, category } = req.body as {
    question: string;
    expectedAnswer?: string;
    expectedDocIds?: string[];
    expectedChunkIds?: string[];
    category?: string;
  };
  if (!question || !question.trim()) {
    res.status(400).json({ error: 'Test question text is required.' });
    return;
  }
  const id = `q_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO eval_questions (id, question, expected_answer, expected_doc_ids_json, expected_chunk_ids_json, category, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    question.trim(),
    expectedAnswer?.trim() || null,
    JSON.stringify(expectedDocIds ?? []),
    JSON.stringify(expectedChunkIds ?? []),
    category?.trim() || 'general',
    now
  );
  res.status(201).json({ id, question: question.trim(), createdAt: now });
});

apiRouter.delete('/evaluation/questions/:id', (req, res) => {
  db.prepare('DELETE FROM eval_questions WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

apiRouter.get('/evaluation/runs', (_req, res) => {
  const rows = db.prepare('SELECT * FROM eval_runs ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;
  res.json({
    runs: rows.map((r) => ({
      id: r.id,
      name: r.name,
      config: JSON.parse(String(r.config_json)),
      summary: JSON.parse(String(r.summary_json)),
      results: JSON.parse(String(r.results_json)),
      createdAt: r.created_at,
    })),
  });
});

apiRouter.post('/evaluation/run', aiLimiter, async (req, res) => {
  try {
    const settings = getStoredSettings();
    const {
      name = `Eval Run ${new Date().toLocaleTimeString()}`,
      topK = settings.topK,
      similarityThreshold = settings.similarityThreshold,
      useHybridRerank = settings.useHybridRerank,
      questionIds,
    } = req.body as {
      name?: string;
      topK?: number;
      similarityThreshold?: number;
      useHybridRerank?: boolean;
      questionIds?: string[];
    };

    const run = await runRagEvaluation({
      name,
      topK,
      similarityThreshold,
      useHybridRerank,
      questionIds,
    });
    res.status(201).json({ run });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Evaluation run failed.' });
  }
});

apiRouter.get('/evaluation/runs/:id/export', (req, res) => {
  const format = req.query.format === 'csv' ? 'csv' : 'json';
  const row = db.prepare('SELECT * FROM eval_runs WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Evaluation run not found.' });
    return;
  }

  const run = {
    id: row.id,
    name: row.name,
    config: JSON.parse(String(row.config_json)),
    summary: JSON.parse(String(row.summary_json)),
    results: JSON.parse(String(row.results_json)) as Array<Record<string, unknown>>,
    createdAt: row.created_at,
  };

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="documind-eval-${run.id}.json"`);
    res.send(JSON.stringify(run, null, 2));
    return;
  }

  const headers = [
    'questionId',
    'question',
    'precisionAtK',
    'recallAtK',
    'mrr',
    'faithfulness',
    'answerRelevance',
    'contextRelevance',
    'unsupportedClaimRate',
    'embeddingLatencyMs',
    'retrievalLatencyMs',
    'generationLatencyMs',
    'totalLatencyMs',
    'avgSimilarity',
  ];
  const escapeCsv = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.join(','),
    ...run.results.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="documind-eval-${run.id}.csv"`);
  res.send(lines.join('\n'));
});

apiRouter.get('/analytics', (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const documentId = typeof req.query.documentId === 'string' && req.query.documentId ? req.query.documentId : null;
  const cutoffIso = new Date(Date.now() - days * 86400000).toISOString();

  const docSummary = db
    .prepare(
      `SELECT
        COUNT(*) as totalDocuments,
        SUM(CASE WHEN status IN ('chunked', 'indexed') THEN 1 ELSE 0 END) as processedDocuments,
        SUM(CASE WHEN status = 'indexed' THEN 1 ELSE 0 END) as indexedDocuments,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failedDocuments,
        COALESCE(SUM(word_count), 0) as totalWords
      FROM documents`
    )
    .get() as Record<string, number>;

  const chunkCount = (db.prepare('SELECT COUNT(*) as c FROM chunks').get() as { c: number }).c;
  const vectorCount = (db.prepare('SELECT COUNT(*) as c FROM vectors').get() as { c: number }).c;
  const questionCount = (
    db.prepare("SELECT COUNT(*) as c FROM messages WHERE role = 'user'").get() as { c: number }
  ).c;

  const latencyAgg = db
    .prepare(
      `SELECT
        AVG(CASE WHEN retrieval_latency_ms > 0 THEN retrieval_latency_ms END) as avgRetrievalLatencyMs,
        AVG(CASE WHEN generation_latency_ms > 0 THEN generation_latency_ms END) as avgGenerationLatencyMs,
        AVG(CASE WHEN embedding_latency_ms > 0 THEN embedding_latency_ms END) as avgEmbeddingLatencyMs,
        AVG(CASE WHEN total_latency_ms > 0 THEN total_latency_ms END) as avgTotalLatencyMs,
        AVG(CASE WHEN avg_score > 0 THEN avg_score END) as avgSimilarityScore
      FROM telemetry_logs
      WHERE created_at >= ? ${documentId ? 'AND document_id = ?' : ''}`
    )
    .get(...(documentId ? [cutoffIso, documentId] : [cutoffIso])) as Record<string, number | null>;

  const telemetrySeries = db
    .prepare(
      `SELECT
        SUBSTR(created_at, 1, 10) as date,
        SUM(CASE WHEN event_type = 'document_process' THEN 1 ELSE 0 END) as documentsProcessed,
        SUM(CASE WHEN event_type = 'rag_chat' THEN 1 ELSE 0 END) as questionsAsked,
        ROUND(AVG(CASE WHEN retrieval_latency_ms > 0 THEN retrieval_latency_ms END), 1) as avgRetrievalMs,
        ROUND(AVG(CASE WHEN generation_latency_ms > 0 THEN generation_latency_ms END), 1) as avgGenerationMs
      FROM telemetry_logs
      WHERE created_at >= ? ${documentId ? 'AND document_id = ?' : ''}
      GROUP BY SUBSTR(created_at, 1, 10)
      ORDER BY date ASC`
    )
    .all(...(documentId ? [cutoffIso, documentId] : [cutoffIso]));

  const modelUsage = db
    .prepare(
      `SELECT
        COALESCE(model, 'unknown') as model,
        COUNT(*) as count,
        ROUND(AVG(total_latency_ms), 1) as avgLatencyMs
      FROM telemetry_logs
      WHERE created_at >= ?
      GROUP BY model
      ORDER BY count DESC`
    )
    .all(cutoffIso);

  const strategyBreakdown = db
    .prepare(
      `SELECT strategy, COUNT(*) as chunkCount, ROUND(AVG(char_count), 1) as avgChars
       FROM chunks
       GROUP BY strategy`
    )
    .all();

  const recentUploads = db
    .prepare(
      `SELECT id, original_name as name, file_ext as fileExt, status, page_count as pageCount, created_at as createdAt
       FROM documents ORDER BY created_at DESC LIMIT 6`
    )
    .all();

  const recentConversations = db
    .prepare(
      `SELECT id, title, updated_at as updatedAt,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = conversations.id) as messageCount
       FROM conversations ORDER BY updated_at DESC LIMIT 6`
    )
    .all();

  const recentEvalRuns = db
    .prepare('SELECT id, name, summary_json as summaryJson, created_at as createdAt FROM eval_runs ORDER BY created_at DESC LIMIT 10')
    .all() as Array<Record<string, unknown>>;

  res.json({
    overview: {
      totalDocuments: docSummary.totalDocuments ?? 0,
      processedDocuments: docSummary.processedDocuments ?? 0,
      indexedDocuments: docSummary.indexedDocuments ?? 0,
      failedDocuments: docSummary.failedDocuments ?? 0,
      totalWords: docSummary.totalWords ?? 0,
      totalChunks: chunkCount,
      embeddingsGenerated: vectorCount,
      totalQuestionsAsked: questionCount,
      avgRetrievalLatencyMs: Math.round(latencyAgg.avgRetrievalLatencyMs ?? 0),
      avgGenerationLatencyMs: Math.round(latencyAgg.avgGenerationLatencyMs ?? 0),
      avgEmbeddingLatencyMs: Math.round(latencyAgg.avgEmbeddingLatencyMs ?? 0),
      avgTotalLatencyMs: Math.round(latencyAgg.avgTotalLatencyMs ?? 0),
      avgSimilarityScore: Number((latencyAgg.avgSimilarityScore ?? 0).toFixed(4)),
    },
    telemetrySeries,
    modelUsage,
    strategyBreakdown,
    recentUploads,
    recentConversations,
    evaluationHistory: recentEvalRuns.map((r) => ({
      id: r.id,
      name: r.name,
      summary: JSON.parse(String(r.summaryJson)),
      createdAt: r.createdAt,
    })),
  });
});

// Safe error handler for multer & JSON parsing
apiRouter.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 25 MB maximum upload limit.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unexpected server error.' });
  }
);
