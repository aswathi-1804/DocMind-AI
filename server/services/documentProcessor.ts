import crypto from 'node:crypto';
import { DOCUMIND_SYSTEM_PROMPT } from '../config.ts';
import type { ChunkStrategy } from '../config.ts';
import { db, getStoredSettings, logTelemetry } from '../database.ts';
import { chunkDocumentPages } from './chunking.ts';
import type { ExtractedPage } from './documentLoader.ts';
import { loadAndExtractDocument, resolveSafeUploadPath } from './documentLoader.ts';
import { generateEmbeddings } from './embeddings.ts';
import { cleanDocumentPages } from './textCleaner.ts';
import { deleteDocumentVectors, upsertDocumentVectors } from './vectorStore.ts';

export interface ProcessDocumentOptions {
  strategy?: ChunkStrategy;
  chunkSize?: number;
  chunkOverlap?: number;
  minChunkSize?: number;
  generateVectors?: boolean;
}

export async function processDocumentPipeline(
  documentId: string,
  options: ProcessDocumentOptions = {}
) {
  const started = performance.now();
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(documentId) as
    | {
        id: string;
        filename: string;
        original_name: string;
        file_ext: '.pdf' | '.docx' | '.txt';
      }
    | undefined;

  if (!doc) {
    throw new Error(`Document "${documentId}" not found.`);
  }

  const settings = getStoredSettings();
  const strategy = options.strategy ?? settings.chunkStrategy;
  const chunkSize = options.chunkSize ?? settings.chunkSize;
  const chunkOverlap = options.chunkOverlap ?? settings.chunkOverlap;
  const minChunkSize = options.minChunkSize ?? settings.minChunkSize;
  const shouldEmbed = options.generateVectors ?? true;

  const now = new Date().toISOString();
  db.prepare('UPDATE documents SET status = ?, error_message = NULL, updated_at = ? WHERE id = ?').run(
    'processing',
    now,
    documentId
  );

  try {
    const filePath = resolveSafeUploadPath(doc.filename);
    const extracted = await loadAndExtractDocument(filePath, doc.file_ext);

    if (extracted.isEmpty) {
      db.prepare(
        `UPDATE documents
         SET status = 'failed', error_message = ?, page_count = ?, word_count = 0, char_count = 0, updated_at = ?
         WHERE id = ?`
      ).run(
        'Document contains no extractable text (empty file or image-only PDF without OCR text layer).',
        extracted.pageCount,
        new Date().toISOString(),
        documentId
      );
      throw new Error('Document contains no extractable text.');
    }

    const cleaned = cleanDocumentPages(extracted.pages, extracted.rawText);
    const chunks = chunkDocumentPages(documentId, doc.original_name, cleaned.pages, {
      strategy,
      chunkSize,
      chunkOverlap,
      minChunkSize,
    });

    const insertChunk = db.prepare(
      `INSERT INTO chunks (
        id, document_id, document_name, chunk_index, page_number, section_title,
        text, char_count, token_estimate, strategy, chunk_size, chunk_overlap,
        start_offset, end_offset, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const chunkTimestamp = new Date().toISOString();
    const saveChunksTx = db.transaction(() => {
      db.prepare('DELETE FROM vectors WHERE document_id = ?').run(documentId);
      db.prepare('DELETE FROM chunks WHERE document_id = ?').run(documentId);
      for (const c of chunks) {
        insertChunk.run(
          c.id,
          c.documentId,
          c.documentName,
          c.chunkIndex,
          c.pageNumber,
          c.sectionTitle,
          c.text,
          c.charCount,
          c.tokenEstimate,
          c.strategy,
          c.chunkSize,
          c.chunkOverlap,
          c.startOffset,
          c.endOffset,
          JSON.stringify(c.metadata),
          chunkTimestamp
        );
      }
    });
    saveChunksTx();

    let embeddingLatencyMs = 0;
    let vectorCount = 0;
    let status = 'chunked';
    let embeddingWarning: string | null = null;

    if (shouldEmbed && chunks.length > 0) {
      try {
        const embResult = await generateEmbeddings(
          chunks.map((c) => c.text),
          settings.embeddingModel
        );
        embeddingLatencyMs = embResult.latencyMs;

        const upsertRes = await upsertDocumentVectors({
          documentId,
          model: embResult.model,
          dimensions: embResult.dimensions,
          items: chunks.map((chunk, idx) => ({
            chunkId: chunk.id,
            vector: embResult.embeddings[idx],
            documentName: chunk.documentName,
            chunkIndex: chunk.chunkIndex,
            pageNumber: chunk.pageNumber,
            sectionTitle: chunk.sectionTitle,
            text: chunk.text,
            strategy: chunk.strategy,
          })),
          backend: settings.vectorStoreBackend,
          qdrantCollection: settings.qdrantCollection,
        });
        vectorCount = upsertRes.insertedCount;
        status = 'indexed';
      } catch (err) {
        embeddingWarning = err instanceof Error ? err.message : String(err);
        status = 'chunked';
      }
    }

    const totalMs = Math.round(performance.now() - started);
    const enrichedMeta = {
      ...extracted.metadata,
      cleaningStats: cleaned.stats,
      chunkConfig: { strategy, chunkSize, chunkOverlap, minChunkSize },
      embeddingWarning,
    };

    db.prepare(
      `UPDATE documents
       SET page_count = ?, word_count = ?, char_count = ?, status = ?, error_message = ?,
           raw_text = ?, cleaned_text = ?, pages_json = ?, metadata_json = ?,
           processing_time_ms = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      extracted.pageCount,
      cleaned.wordCount,
      cleaned.charCount,
      status,
      embeddingWarning,
      extracted.rawText,
      cleaned.cleanedText,
      JSON.stringify(cleaned.pages),
      JSON.stringify(enrichedMeta),
      totalMs,
      new Date().toISOString(),
      documentId
    );

    logTelemetry({
      id: `tel_${crypto.randomUUID().slice(0, 12)}`,
      eventType: 'document_process',
      documentId,
      model: settings.embeddingModel,
      embeddingLatencyMs,
      totalLatencyMs: totalMs,
      resultCount: vectorCount,
      metadata: { strategy, chunkCount: chunks.length, vectorCount, status },
    });

    return {
      documentId,
      status,
      pageCount: extracted.pageCount,
      wordCount: cleaned.wordCount,
      charCount: cleaned.charCount,
      chunkCount: chunks.length,
      vectorCount,
      embeddingLatencyMs,
      totalTimeMs: totalMs,
      warning: embeddingWarning,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    db.prepare('UPDATE documents SET status = ?, error_message = ?, updated_at = ? WHERE id = ?').run(
      'failed',
      message,
      new Date().toISOString(),
      documentId
    );
    throw err;
  }
}

export async function reindexDocumentVectors(documentId: string) {
  const settings = getStoredSettings();
  const chunks = db
    .prepare('SELECT * FROM chunks WHERE document_id = ? ORDER BY chunk_index ASC')
    .all(documentId) as Array<{
    id: string;
    document_name: string;
    chunk_index: number;
    page_number: number;
    section_title: string | null;
    text: string;
    strategy: string;
  }>;

  if (chunks.length === 0) {
    return processDocumentPipeline(documentId, { generateVectors: true });
  }

  const embResult = await generateEmbeddings(
    chunks.map((c) => c.text),
    settings.embeddingModel
  );

  const upsertRes = await upsertDocumentVectors({
    documentId,
    model: embResult.model,
    dimensions: embResult.dimensions,
    items: chunks.map((c, idx) => ({
      chunkId: c.id,
      vector: embResult.embeddings[idx],
      documentName: c.document_name,
      chunkIndex: c.chunk_index,
      pageNumber: c.page_number,
      sectionTitle: c.section_title,
      text: c.text,
      strategy: c.strategy,
    })),
    backend: settings.vectorStoreBackend,
    qdrantCollection: settings.qdrantCollection,
  });

  db.prepare('UPDATE documents SET status = ?, error_message = NULL, updated_at = ? WHERE id = ?').run(
    'indexed',
    new Date().toISOString(),
    documentId
  );

  logTelemetry({
    id: `tel_${crypto.randomUUID().slice(0, 12)}`,
    eventType: 'embedding_generate',
    documentId,
    model: embResult.model,
    embeddingLatencyMs: embResult.latencyMs,
    totalLatencyMs: embResult.latencyMs,
    resultCount: upsertRes.insertedCount,
  });

  return {
    documentId,
    vectorCount: upsertRes.insertedCount,
    dimensions: embResult.dimensions,
    model: embResult.model,
    embeddingLatencyMs: embResult.latencyMs,
    qdrantSynced: upsertRes.qdrantSynced,
  };
}

export async function removeDocumentCompletely(documentId: string) {
  const settings = getStoredSettings();
  await deleteDocumentVectors(documentId, settings.vectorStoreBackend, settings.qdrantCollection);

  const doc = db.prepare('SELECT filename FROM documents WHERE id = ?').get(documentId) as
    | { filename: string }
    | undefined;
  db.prepare('DELETE FROM documents WHERE id = ?').run(documentId);

  if (doc?.filename) {
    try {
      const fs = await import('node:fs/promises');
      const fullPath = resolveSafeUploadPath(doc.filename);
      await fs.unlink(fullPath);
    } catch {
      // Ignore if file was already absent
    }
  }
}

export function getDocumentPages(documentId: string): ExtractedPage[] {
  const row = db.prepare('SELECT pages_json FROM documents WHERE id = ?').get(documentId) as
    | { pages_json: string | null }
    | undefined;
  if (!row?.pages_json) return [];
  try {
    return JSON.parse(row.pages_json) as ExtractedPage[];
  } catch {
    return [];
  }
}

export { DOCUMIND_SYSTEM_PROMPT };
