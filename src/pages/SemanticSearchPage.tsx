import React, { useState } from 'react';
import { FileSearch, Search } from 'lucide-react';
import { GeminiSetupNotice } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { RetrievedChunk } from '../types/index';

export function SemanticSearchPage() {
  const { documents, settings, capabilities, openSourceInspector } = useApp();

  const [query, setQuery] = useState('');
  const [topK, setTopK] = useState<number>(settings?.topK ?? 5);
  const [similarityThreshold, setSimilarityThreshold] = useState<number>(
    settings?.similarityThreshold ?? 0.25
  );
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [strategyFilter, setStrategyFilter] = useState<string>('');
  const [useHybridRerank, setUseHybridRerank] = useState<boolean>(
    settings?.useHybridRerank ?? true
  );

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<RetrievedChunk[] | null>(null);
  const [latencies, setLatencies] = useState<{
    embeddingMs: number;
    retrievalMs: number;
    model: string;
    backend: string;
  } | null>(null);

  const toggleDocFilter = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await api.semanticSearch({
        query: query.trim(),
        topK,
        similarityThreshold,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        strategyFilter: strategyFilter || undefined,
        useHybridRerank,
      });
      setResults(res.results);
      setLatencies({
        embeddingMs: res.embeddingLatencyMs,
        retrievalMs: res.retrievalLatencyMs,
        model: res.embeddingModel,
        backend: res.vectorBackend,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Semantic Search Engine
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Query the vector database directly to inspect cosine similarity scores, reranking, and retrieved chunks.
        </p>
      </div>

      <GeminiSetupNotice configured={capabilities?.geminiConfigured ?? false} />

      <form
        onSubmit={(e) => void handleSearch(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter a natural-language question or concept..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="px-5 py-2.5 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {searching ? 'Searching Vectors...' : 'Run Semantic Search'}
          </button>
        </div>

        {/* Retrieval Parameters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Top-K Results: <span className="font-mono">{topK}</span>
            </label>
            <input
              type="range"
              min={1}
              max={20}
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Similarity Threshold: <span className="font-mono">{similarityThreshold.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0}
              max={0.95}
              step={0.05}
              value={similarityThreshold}
              onChange={(e) => setSimilarityThreshold(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Chunking Strategy Filter
            </label>
            <select
              value={strategyFilter}
              onChange={(e) => setStrategyFilter(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
            >
              <option value="">All Strategies</option>
              <option value="recursive">Recursive</option>
              <option value="paragraph">Paragraph</option>
              <option value="fixed">Fixed</option>
            </select>
          </div>
          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useHybridRerank}
                onChange={(e) => setUseHybridRerank(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Enable Hybrid Lexical Reranking</span>
            </label>
          </div>
        </div>

        {/* Document Filter Selection */}
        {documents.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Filter by Documents ({selectedDocIds.length === 0 ? 'All Indexed' : `${selectedDocIds.length} Selected`}):
            </p>
            <div className="flex flex-wrap gap-2">
              {documents.map((doc) => {
                const selected = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleDocFilter(doc.id)}
                    className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    {doc.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {latencies && results && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          <span>
            Retrieved {results.length} matching chunk(s) · Embedding: {latencies.embeddingMs} ms · Search: {latencies.retrievalMs} ms
          </span>
          <span>
            Model: {latencies.model} · Store: {latencies.backend}
          </span>
        </div>
      )}

      {/* Results List */}
      {results && (
        <div className="space-y-3">
          {results.length > 0 ? (
            results.map((item, idx) => (
              <div
                key={item.chunkId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                      Rank #{idx + 1}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-medium text-slate-900 dark:text-white">{item.documentName}</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      Page {item.pageNumber}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      Chunk {item.chunkId}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      Cosine {(item.similarityScore * 100).toFixed(1)}% · Combined {(item.combinedScore * 100).toFixed(1)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        openSourceInspector({
                          documentId: item.documentId,
                          documentName: item.documentName,
                          pageNumber: item.pageNumber,
                          chunkId: item.chunkId,
                          similarityScore: item.similarityScore,
                          excerpt: item.text,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
                    >
                      <FileSearch className="w-3.5 h-3.5" />
                      <span>Inspect Source</span>
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {item.text}
                </p>
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              No chunks matched above the similarity threshold ({similarityThreshold.toFixed(2)}). Try lowering the threshold or indexing more documents.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
