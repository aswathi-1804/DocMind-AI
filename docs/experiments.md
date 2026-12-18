# RAG Experiments & Benchmarking Guide

## Experiment Dimensions

DocuMind AI supports controlled A/B benchmarking across:

1. **Chunking Strategy**:
   - `recursive` (default: 800 chars, 120 overlap): Preserves paragraph and sentence boundaries best for mixed technical PDFs.
   - `paragraph`: Ideal for well-structured policy or narrative DOCX files.
   - `fixed`: Predictable token budgets; baseline for comparison.
2. **Top-K & Similarity Threshold**:
   - Higher `Top-K` (e.g., 8–10) improves `Recall@K` on multi-page synthesis questions at the cost of slightly higher generation tokens.
   - Tighter similarity thresholds (e.g., `0.45+`) reduce `Unsupported Claim Rate` and filter noisy chunks.
3. **Hybrid Reranking**:
   - Combines semantic cosine similarity (`0.82` weight) with stopword-filtered lexical overlap (`0.18` weight) to improve exact-term recall (acronyms, IDs, clause numbers).

## Reproducing Benchmarks

1. Upload target corpus in **Document Library**.
2. Create evaluation questions in **RAG Evaluation Studio**, linking expected source documents for exact `Precision@K`, `Recall@K`, and `MRR`.
3. Run a baseline experiment (`Top-K = 5`, `Threshold = 0.25`, `Hybrid = on`).
4. Adjust parameters and run a second experiment, then compare metrics side-by-side or export CSV/JSON reports.
