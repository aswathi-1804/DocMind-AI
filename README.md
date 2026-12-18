# DocuMind AI — Intelligent Document Knowledge Assistant

> **Understand Your Documents. Discover Knowledge.**

DocuMind AI is a full-stack Retrieval-Augmented Generation (RAG) platform supporting **PDF, DOCX, and TXT** ingestion, multi-strategy document chunking, **Google Gemini** embeddings (`gemini-embedding-2`) and grounded answer generation (`gemini-4-hydrogen`), persistent vector storage, semantic search, interactive source citation inspection, and a complete **RAG Evaluation Studio**.

---

## Architecture Overview

```mermaid
flowchart LR
    U[User Upload: PDF / DOCX / TXT] --> V[Validation & SHA-256 Hash]
    V --> E[Text & Page Extraction]
    E --> C[Text Cleaning & Section Detection]
    C --> K[Chunking: Fixed / Paragraph / Recursive]
    K --> M[Gemini Embedding 2]
    M --> DB[(Persistent Vector Store / Qdrant)]
    Q[User Question] --> QE[Query Embedding]
    QE --> SR[Vector Search + Hybrid Reranker]
    DB --> SR
    SR --> CTX[Untrusted Context Framing]
    CTX --> LLM[Gemini Interactions API]
    LLM --> CIT[Citation Verification & Source Inspector]
```

---

## 12 Workspace Modules

1. **Dashboard** — Real-time document counts, chunk/vector metrics, pipeline navigation, latency charts, and system health.
2. **Document Library** — Drag-and-drop multi-file uploads, format & size validation, SHA-256 deduplication, search/filtering, preview, reprocessing, and vector cleanup deletion.
3. **Processing Studio** — Page-by-page extraction view, cleaned vs. raw text comparison, noise removal stats, and empty-document diagnostics.
4. **Chunk Explorer** — Configurable Fixed-size, Paragraph-based, and Recursive splitting with live 3-way strategy comparison.
5. **Embedding Studio** — Vector dimension inspection, L2 norms, live phrase embedding probe, and 2D projection scatter chart.
6. **Vector Database** — Persistent collection statistics, storage footprint, Qdrant Cloud sync status, and per-document re-indexing.
7. **Semantic Search** — Independent natural-language vector search with Top-K, similarity threshold, document/strategy filters, and hybrid reranking.
8. **Chat With Documents** — Streaming SSE conversational workspace with multi-document scoping, task modes (Q&A, Summarize, Extract Key Points, Explain, Compare), and verified citations.
9. **Source Inspector** — Direct citation verification linking generated answers to highlighted extracted pages and embedded PDF page views.
10. **RAG Evaluation Studio** — Reference-tagged retrieval metrics (`Precision@K`, `Recall@K`, `MRR`), automated LLM judge scoring (`Faithfulness`, `Answer Relevance`, `Context Relevance`, `Unsupported Claim Rate`), latency tracking, and CSV/JSON export.
11. **Analytics** — Interactive latency trends, chunk strategy distribution, and model invocation breakdown.
12. **Settings** — Generation model, thinking level, streaming mode, vector backend (`SQLite Local` / `Qdrant Cloud`), chunk defaults, and Light/Dark theme.

---

## Project Structure

- `server.ts` & `server/` — Live Node/Express TypeScript API server, SQLite persistent vector store, PDF/DOCX/TXT extractors, Gemini RAG pipeline, and evaluation engine.
- `src/` — React 19 + TypeScript + Vite + Tailwind CSS v4 frontend workspace.
- `backend/` — Modular Python FastAPI implementation (`PyMuPDF`, `python-docx`, `ChromaDB`, `Qdrant`, `google-genai`).
- `evaluation/` — Python evaluation metrics (`Precision@K`, `Recall@K`, `MRR`, faithfulness/relevance evaluators) and `test_questions.json`.
- `tests/` — Vitest (`tests/rag.test.ts`) and Pytest (`tests/test_*.py`) unit & integration test suites.
- `docs/` — Architecture diagrams, API documentation, and experiment notes.

---

## Running & Testing

### Live Full-Stack Web App (Express + Vite + React)

```bash
npm install
npm run dev
```

Set `GEMINI_API_KEY` in the server environment (via **Settings > Secrets** in AI Studio or `.env`). Optionally configure `QDRANT_URL` and `QDRANT_API_KEY` for Qdrant Cloud synchronization.

### Run TypeScript Unit Tests (Vitest)

```bash
npm test
```

### Python FastAPI Backend & Pytest Suite

```bash
pip install -r requirements.txt
uvicorn backend.main:app --reload --port 8000
pytest tests/
```
