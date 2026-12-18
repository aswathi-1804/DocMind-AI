import { db } from '../database.ts';
import type { VectorStoreBackend } from '../config.ts';
import { computeVectorNorm, projectVectorTo2D, validateEmbeddingCompatibility } from './embeddings.ts';

export interface StoredChunkRecord {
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
}

export interface VectorSearchResult extends StoredChunkRecord {
  similarityScore: number;
  backend: VectorStoreBackend;
}

export function isQdrantConfigured(): boolean {
  return Boolean(process.env.QDRANT_URL?.trim() && process.env.QDRANT_API_KEY?.trim());
}

async function qdrantRequest(
  endpointPath: string,
  method: string,
  body?: unknown
): Promise<Record<string, unknown>> {
  const baseUrl = process.env.QDRANT_URL?.trim().replace(/\/+$/, '');
  const apiKey = process.env.QDRANT_API_KEY?.trim();
  if (!baseUrl || !apiKey) {
    throw new Error(
      'Qdrant Cloud is selected, but QDRANT_URL and QDRANT_API_KEY are not configured on the server.'
    );
  }

  const res = await fetch(`${baseUrl}${endpointPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'api-key': apiKey,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Qdrant request failed (${res.status}): ${errText}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

async function ensureQdrantCollection(collection: string, vectorSize: number): Promise<void> {
  try {
    await qdrantRequest(`/collections/${encodeURIComponent(collection)}`, 'GET');
  } catch {
    await qdrantRequest(`/collections/${encodeURIComponent(collection)}`, 'PUT', {
      vectors: {
        size: vectorSize,
        distance: 'Cosine',
      },
    });
  }
}

export function cosineSimilarity(
  a: number[],
  b: number[],
  normA?: number,
  normB?: number
): number {
  validateEmbeddingCompatibility(a, b);
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  const na = normA ?? computeVectorNorm(a);
  const nb = normB ?? computeVectorNorm(b);
  if (na === 0 || nb === 0) return 0;
  return dot / (na * nb);
}

export async function upsertDocumentVectors(params: {
  documentId: string;
  model: string;
  dimensions: number;
  items: Array<{
    chunkId: string;
    vector: number[];
    documentName: string;
    chunkIndex: number;
    pageNumber: number;
    sectionTitle: string | null;
    text: string;
    strategy: string;
  }>;
  backend: VectorStoreBackend;
  qdrantCollection: string;
}): Promise<{ insertedCount: number; qdrantSynced: boolean }> {
  const now = new Date().toISOString();

  const deleteExisting = db.prepare('DELETE FROM vectors WHERE document_id = ?');
  const insertStmt = db.prepare(
    `INSERT INTO vectors (chunk_id, document_id, model, dimensions, embedding_json, norm, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    deleteExisting.run(params.documentId);
    for (const item of params.items) {
      const norm = computeVectorNorm(item.vector);
      insertStmt.run(
        item.chunkId,
        params.documentId,
        params.model,
        params.dimensions,
        JSON.stringify(item.vector),
        norm,
        now
      );
    }
  });
  tx();

  let qdrantSynced = false;
  if (params.backend === 'qdrant' && params.items.length > 0) {
    if (!isQdrantConfigured()) {
      throw new Error(
        'Qdrant Cloud backend is selected, but QDRANT_URL / QDRANT_API_KEY are missing in server environment.'
      );
    }
    await ensureQdrantCollection(params.qdrantCollection, params.dimensions);
    const points = params.items.map((item, idx) => ({
      id: idx + Math.abs(hashStringToInt(item.chunkId)),
      vector: item.vector,
      payload: {
        chunkId: item.chunkId,
        documentId: params.documentId,
        documentName: item.documentName,
        chunkIndex: item.chunkIndex,
        pageNumber: item.pageNumber,
        sectionTitle: item.sectionTitle,
        text: item.text,
        strategy: item.strategy,
        model: params.model,
      },
    }));
    await qdrantRequest(`/collections/${encodeURIComponent(params.qdrantCollection)}/points?wait=true`, 'PUT', {
      points,
    });
    qdrantSynced = true;
  }

  return { insertedCount: params.items.length, qdrantSynced };
}

function hashStringToInt(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export async function deleteDocumentVectors(
  documentId: string,
  backend: VectorStoreBackend,
  qdrantCollection: string
): Promise<void> {
  db.prepare('DELETE FROM vectors WHERE document_id = ?').run(documentId);

  if (backend === 'qdrant' && isQdrantConfigured()) {
    try {
      await qdrantRequest(
        `/collections/${encodeURIComponent(qdrantCollection)}/points/delete?wait=true`,
        'POST',
        {
          filter: {
            must: [{ key: 'documentId', match: { value: documentId } }],
          },
        }
      );
    } catch {
      // Ignore missing collection during delete cleanup
    }
  }
}

export async function searchVectors(params: {
  queryVector: number[];
  topK: number;
  similarityThreshold: number;
  documentIds?: string[];
  strategyFilter?: string;
  minPage?: number;
  maxPage?: number;
  backend: VectorStoreBackend;
  qdrantCollection: string;
}): Promise<{ results: VectorSearchResult[]; retrievalLatencyMs: number }> {
  const started = performance.now();

  if (params.backend === 'qdrant' && isQdrantConfigured()) {
    const must: Array<Record<string, unknown>> = [];
    if (params.documentIds && params.documentIds.length > 0) {
      must.push({ key: 'documentId', match: { any: params.documentIds } });
    }
    if (params.strategyFilter) {
      must.push({ key: 'strategy', match: { value: params.strategyFilter } });
    }

    const body: Record<string, unknown> = {
      vector: params.queryVector,
      limit: Math.max(1, params.topK),
      with_payload: true,
      score_threshold: params.similarityThreshold,
    };
    if (must.length > 0) {
      body.filter = { must };
    }

    const response = await qdrantRequest(
      `/collections/${encodeURIComponent(params.qdrantCollection)}/points/search`,
      'POST',
      body
    );

    const hits = (response.result as Array<{ score: number; payload: Record<string, unknown> }>) ?? [];
    const results: VectorSearchResult[] = hits.map((hit) => ({
      chunkId: String(hit.payload.chunkId ?? ''),
      documentId: String(hit.payload.documentId ?? ''),
      documentName: String(hit.payload.documentName ?? ''),
      chunkIndex: Number(hit.payload.chunkIndex ?? 0),
      pageNumber: Number(hit.payload.pageNumber ?? 1),
      sectionTitle: (hit.payload.sectionTitle as string | null) ?? null,
      text: String(hit.payload.text ?? ''),
      strategy: String(hit.payload.strategy ?? 'recursive'),
      model: String(hit.payload.model ?? 'gemini-embedding-2'),
      dimensions: params.queryVector.length,
      similarityScore: Number(hit.score.toFixed(4)),
      backend: 'qdrant',
    }));

    return {
      results,
      retrievalLatencyMs: Math.round(performance.now() - started),
    };
  }

  // Persistent local SQLite vector search
  const conditions: string[] = [];
  const queryParams: unknown[] = [];

  if (params.documentIds && params.documentIds.length > 0) {
    const placeholders = params.documentIds.map(() => '?').join(', ');
    conditions.push(`v.document_id IN (${placeholders})`);
    queryParams.push(...params.documentIds);
  }
  if (params.strategyFilter) {
    conditions.push('c.strategy = ?');
    queryParams.push(params.strategyFilter);
  }
  if (params.minPage !== undefined) {
    conditions.push('c.page_number >= ?');
    queryParams.push(params.minPage);
  }
  if (params.maxPage !== undefined) {
    conditions.push('c.page_number <= ?');
    queryParams.push(params.maxPage);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT
        v.chunk_id, v.document_id, v.model, v.dimensions, v.embedding_json, v.norm,
        c.document_name, c.chunk_index, c.page_number, c.section_title, c.text, c.strategy
      FROM vectors v
      JOIN chunks c ON v.chunk_id = c.id
      ${whereClause}`
    )
    .all(...queryParams) as Array<{
    chunk_id: string;
    document_id: string;
    model: string;
    dimensions: number;
    embedding_json: string;
    norm: number;
    document_name: string;
    chunk_index: number;
    page_number: number;
    section_title: string | null;
    text: string;
    strategy: string;
  }>;

  const queryNorm = computeVectorNorm(params.queryVector);
  const scored: VectorSearchResult[] = [];

  for (const row of rows) {
    if (row.dimensions !== params.queryVector.length) continue;
    const vec = JSON.parse(row.embedding_json) as number[];
    const score = cosineSimilarity(params.queryVector, vec, queryNorm, row.norm);
    if (score >= params.similarityThreshold) {
      scored.push({
        chunkId: row.chunk_id,
        documentId: row.document_id,
        documentName: row.document_name,
        chunkIndex: row.chunk_index,
        pageNumber: row.page_number,
        sectionTitle: row.section_title,
        text: row.text,
        strategy: row.strategy,
        model: row.model,
        dimensions: row.dimensions,
        similarityScore: Number(score.toFixed(4)),
        backend: 'sqlite_local',
      });
    }
  }

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  return {
    results: scored.slice(0, Math.max(1, params.topK)),
    retrievalLatencyMs: Math.round(performance.now() - started),
  };
}

export function getVectorCollectionStats() {
  const summary = db
    .prepare(
      `SELECT
        COUNT(*) as totalVectors,
        COUNT(DISTINCT document_id) as indexedDocuments,
        MAX(dimensions) as dimensions,
        MAX(model) as activeModel,
        SUM(LENGTH(embedding_json)) as storageBytes
      FROM vectors`
    )
    .get() as {
    totalVectors: number;
    indexedDocuments: number;
    dimensions: number | null;
    activeModel: string | null;
    storageBytes: number | null;
  };

  const perDocument = db
    .prepare(
      `SELECT
        d.id as documentId,
        d.original_name as documentName,
        d.status as status,
        COUNT(v.chunk_id) as vectorCount,
        MAX(v.dimensions) as dimensions,
        MAX(v.model) as model,
        MAX(v.created_at) as indexedAt
      FROM documents d
      LEFT JOIN vectors v ON d.id = v.document_id
      GROUP BY d.id
      ORDER BY d.created_at DESC`
    )
    .all();

  return {
    totalVectors: summary.totalVectors ?? 0,
    indexedDocuments: summary.indexedDocuments ?? 0,
    dimensions: summary.dimensions ?? 0,
    activeModel: summary.activeModel ?? 'gemini-embedding-2',
    storageBytes: summary.storageBytes ?? 0,
    qdrantConfigured: isQdrantConfigured(),
    perDocument,
  };
}

export function getEmbeddingPreviewAnd2DPoints(documentId?: string, limit = 150) {
  const where = documentId ? 'WHERE v.document_id = ?' : '';
  const args = documentId ? [documentId, limit] : [limit];

  const rows = db
    .prepare(
      `SELECT
        v.chunk_id as chunkId,
        v.document_id as documentId,
        v.model as model,
        v.dimensions as dimensions,
        v.embedding_json as embeddingJson,
        v.norm as norm,
        v.created_at as createdAt,
        c.document_name as documentName,
        c.chunk_index as chunkIndex,
        c.page_number as pageNumber,
        c.text as text
      FROM vectors v
      JOIN chunks c ON v.chunk_id = c.id
      ${where}
      ORDER BY c.document_name ASC, c.chunk_index ASC
      LIMIT ?`
    )
    .all(...args) as Array<{
    chunkId: string;
    documentId: string;
    model: string;
    dimensions: number;
    embeddingJson: string;
    norm: number;
    createdAt: string;
    documentName: string;
    chunkIndex: number;
    pageNumber: number;
    text: string;
  }>;

  return rows.map((row) => {
    const vec = JSON.parse(row.embeddingJson) as number[];
    const coords = projectVectorTo2D(vec);
    return {
      chunkId: row.chunkId,
      documentId: row.documentId,
      documentName: row.documentName,
      chunkIndex: row.chunkIndex,
      pageNumber: row.pageNumber,
      model: row.model,
      dimensions: row.dimensions,
      norm: Number(row.norm.toFixed(4)),
      createdAt: row.createdAt,
      snippet: row.text.slice(0, 140),
      sampleValues: vec.slice(0, 12).map((n) => Number(n.toFixed(5))),
      x: coords.x,
      y: coords.y,
    };
  });
}
