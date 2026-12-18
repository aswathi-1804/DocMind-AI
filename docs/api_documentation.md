# DocuMind AI API Documentation

Base URL: `/api`

## Health & Configuration

- `GET /api/health` — Database status, Gemini/Qdrant configuration booleans, active models, and document/chunk/vector counts.
- `GET /api/settings` — Retrieve current RAG settings and available model lists.
- `PUT /api/settings` — Update generation model, embedding model, thinking level, vector store backend, chunking defaults, and retrieval thresholds.

## Document Management & Processing

- `POST /api/documents/upload` — Multipart form upload (`files[]`, `autoProcess`). Validates format/size and deduplicates via SHA-256.
- `GET /api/documents` — List all documents with chunk and vector counts.
- `GET /api/documents/{document_id}` — Detailed document record including cleaned text, per-page extraction array, and metadata.
- `GET /api/documents/{document_id}/file` — Streams original uploaded file inline (supports `#page=N` PDF inspection).
- `DELETE /api/documents/{document_id}` — Deletes file on disk, chunks, and vectors (including Qdrant cleanup).
- `POST /api/documents/{document_id}/process` — Runs extraction, cleaning, chunking, and embedding with optional custom `strategy`, `chunkSize`, `chunkOverlap`, `minChunkSize`.
- `POST /api/documents/{document_id}/reindex` — Regenerates embeddings and updates vector store.

## Chunks, Embeddings & Vector Database

- `GET /api/chunks/{document_id}` — List generated chunks and vector linkage metadata.
- `POST /api/chunks/compare` — Compare `fixed`, `paragraph`, and `recursive` strategies side-by-side.
- `POST /api/embeddings/generate` — Generate embeddings for a `documentId` or test `texts[]`.
- `GET /api/embeddings/inspect` — Inspect sample vector slices and 2D projection coordinates.
- `GET /api/vectors/stats` — Collection totals, dimensions, storage bytes, and per-document index breakdown.
- `POST /api/vectors/reindex-all` — Re-index all processed documents.

## Search, RAG Chat & Conversations

- `POST /api/search` — Semantic search returning ranked chunks, similarity scores, and latencies.
- `POST /api/chat` — RAG chat endpoint supporting SSE streaming (`stream: true`) and JSON responses (`stream: false`).
- `GET /api/conversations` — List saved chat conversations.
- `GET /api/conversations/{id}` — Load conversation messages, citations, and metrics.
- `DELETE /api/conversations/{id}` — Delete conversation history.

## Evaluation & Analytics

- `GET /api/evaluation/questions` / `POST /api/evaluation/questions` / `DELETE /api/evaluation/questions/{id}` — Manage evaluation test questions.
- `POST /api/evaluation/run` — Execute evaluation suite computing retrieval metrics, LLM judge scores, and measured latencies.
- `GET /api/evaluation/runs` — List evaluation runs.
- `GET /api/evaluation/runs/{id}/export?format=csv|json` — Export evaluation results.
- `GET /api/analytics?days=30&documentId=...` — Aggregated telemetry, latency series, model usage, and strategy breakdown.
