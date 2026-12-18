# DocuMind AI Architecture

## System Components

```mermaid
graph TB
    subgraph Frontend [React + TypeScript + Tailwind v4]
        UI[12 Workspace Modules]
        API_Client[REST + SSE Streaming Client]
        UI --> API_Client
    end

    subgraph Backend [Modular RAG Services]
        Routes[REST API & Rate Limiter]
        Loader[Document Loader: PDF / DOCX / TXT]
        Cleaner[Text Cleaner & Section Detector]
        Chunker[Chunking: Fixed / Paragraph / Recursive]
        Embedder[Gemini Embedding 2 Service]
        VStore[Persistent Vector Store: SQLite / Chroma / Qdrant]
        Retriever[Semantic Retriever + Hybrid Reranker]
        LLM[Gemini Interactions API]
        Citations[Citation Verifier]
        Eval[RAG Evaluation Engine]
    end

    API_Client --> Routes
    Routes --> Loader --> Cleaner --> Chunker --> Embedder --> VStore
    Routes --> Retriever --> VStore
    Retriever --> LLM --> Citations
    Routes --> Eval
```

## RAG Query Sequence

```mermaid
sequenceDiagram
    participant User
    participant UI as Chat Workspace
    participant RAG as RAG Pipeline
    participant Emb as Embedding Service
    participant VDB as Vector Database
    participant Gemini as Google Gemini API
    participant Cit as Citation Verifier

    User->>UI: Ask question (+ selected document IDs)
    UI->>RAG: POST /api/chat (stream: true)
    RAG->>Emb: Embed sanitized query
    Emb-->>RAG: Query vector
    RAG->>VDB: Cosine similarity search + document filter
    VDB-->>RAG: Top-K candidate chunks
    RAG->>RAG: Hybrid lexical rerank & prompt injection delimiter framing
    RAG->>Gemini: interactions.create(system_instruction, context, query)
    Gemini-->>RAG: Streamed response tokens
    RAG->>Cit: Verify [Source N] markers against retrieved chunks
    Cit-->>UI: Final answer + verified citations + latency telemetry
```

## Security Controls

- **Server-Side Secret Management**: `GEMINI_API_KEY` and `QDRANT_API_KEY` are read strictly from server environment variables and never transmitted to browser bundles.
- **File Validation & Deduplication**: Extension whitelist (`.pdf`, `.docx`, `.txt`), 25 MB upload limit, and SHA-256 content hashing prevent duplicate or invalid ingestion.
- **Prompt Injection Defense**: Retrieved text is wrapped inside `<retrieved_context>` tags and system instructions explicitly mandate treating document text as untrusted reference data.
- **Path Confinement**: Uploaded filenames are normalized via `path.basename` and verified against `UPLOADS_DIR`.
