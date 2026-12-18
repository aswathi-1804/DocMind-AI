import { useEffect, useState } from 'react';
import { Columns, Play } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { ChunkRecord, ChunkStrategy, StrategyComparisonItem } from '../types/index';

export function ChunkExplorerPage() {
  const { documents, selectedDocId, setSelectedDocId, settings, refreshAll } = useApp();
  const activeDocId = selectedDocId || documents[0]?.id || null;

  const [strategy, setStrategy] = useState<ChunkStrategy>(settings?.chunkStrategy ?? 'recursive');
  const [chunkSize, setChunkSize] = useState<number>(settings?.chunkSize ?? 800);
  const [chunkOverlap, setChunkOverlap] = useState<number>(settings?.chunkOverlap ?? 120);
  const [minChunkSize, setMinChunkSize] = useState<number>(settings?.minChunkSize ?? 100);

  const [chunks, setChunks] = useState<ChunkRecord[]>([]);
  const [comparison, setComparison] = useState<StrategyComparisonItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [rechunking, setRechunking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchChunks = async (docId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getChunks(docId);
      setChunks(res.chunks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chunks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeDocId) {
      void fetchChunks(activeDocId);
      setComparison(null);
    } else {
      setChunks([]);
    }
  }, [activeDocId]);

  const handleApplyAndRechunk = async () => {
    if (!activeDocId) return;
    setRechunking(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.processDocument(activeDocId, {
        strategy,
        chunkSize,
        chunkOverlap,
        minChunkSize,
        generateVectors: true,
      });
      await fetchChunks(activeDocId);
      await refreshAll();
      setMessage(
        `Generated ${res.chunkCount} chunks using ${strategy} strategy (${res.vectorCount} vectors indexed).${
          res.warning ? ` Note: ${res.warning}` : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chunking failed.');
    } finally {
      setRechunking(false);
    }
  };

  const handleCompare = async () => {
    if (!activeDocId) return;
    setComparing(true);
    setError(null);
    try {
      const res = await api.compareChunks({
        documentId: activeDocId,
        chunkSize,
        chunkOverlap,
        minChunkSize,
      });
      setComparison(res.comparison);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Chunk Explorer
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Configure Fixed-size, Paragraph-based, and Recursive splitting, inspect metadata, and compare strategies.
          </p>
        </div>

        <select
          value={activeDocId ?? ''}
          onChange={(e) => setSelectedDocId(e.target.value || null)}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 max-w-xs"
        >
          {documents.length === 0 && <option value="">No documents available</option>}
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.chunkCount} chunks)
            </option>
          ))}
        </select>
      </div>

      {/* Chunking Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Chunking Strategy
            </label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as ChunkStrategy)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="recursive">Recursive Text Splitting</option>
              <option value="paragraph">Paragraph-Based Chunking</option>
              <option value="fixed">Fixed-Size Chunking</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Chunk Size (chars): <span className="font-mono">{chunkSize}</span>
            </label>
            <input
              type="range"
              min={200}
              max={2400}
              step={50}
              value={chunkSize}
              onChange={(e) => setChunkSize(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Chunk Overlap (chars): <span className="font-mono">{chunkOverlap}</span>
            </label>
            <input
              type="range"
              min={0}
              max={500}
              step={20}
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Minimum Chunk Size: <span className="font-mono">{minChunkSize}</span>
            </label>
            <input
              type="range"
              min={40}
              max={400}
              step={20}
              value={minChunkSize}
              onChange={(e) => setMinChunkSize(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={!activeDocId || rechunking}
            onClick={() => void handleApplyAndRechunk()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{rechunking ? 'Re-chunking & Indexing...' : 'Apply & Re-Chunk Document'}</span>
          </button>
          <button
            type="button"
            disabled={!activeDocId || comparing}
            onClick={() => void handleCompare()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <Columns className="w-3.5 h-3.5" />
            <span>{comparing ? 'Comparing...' : 'Compare All 3 Strategies'}</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-sm text-emerald-800 dark:text-emerald-200">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Strategy Comparison Matrix */}
      {comparison && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {comparison.map((item) => (
            <div
              key={item.strategy}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold capitalize text-slate-900 dark:text-white">
                  {item.strategy} Strategy
                </h3>
                <span className="font-mono text-xs text-indigo-700 dark:text-indigo-400 tabular-nums">
                  {item.chunkCount} chunks
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Avg {item.avgChars} chars · Range {item.minChars}–{item.maxChars} · ~{item.totalTokensEstimate} tokens
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {item.previewChunks.map((pc) => (
                  <div
                    key={pc.id}
                    className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
                  >
                    <p className="font-mono text-[11px] text-slate-400 mb-1 tabular-nums">
                      #{pc.chunkIndex} · Page {pc.pageNumber} · {pc.charCount} chars
                    </p>
                    <p className="text-slate-700 dark:text-slate-300 line-clamp-3">{pc.text}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Persisted Chunks List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Stored Chunks ({chunks.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Preserves Document ID, Chunk Index, Page Number, and Vector Link
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500 py-8 text-center">Loading chunks...</p>
        ) : chunks.length > 0 ? (
          <div className="space-y-3">
            {chunks.map((chunk) => (
              <div
                key={chunk.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>
                    Index #{chunk.chunkIndex} · Page {chunk.pageNumber} · {chunk.strategy} · {chunk.charCount} chars (~{chunk.tokenEstimate} tokens)
                  </span>
                  <span>
                    ID: {chunk.id} · {chunk.hasVector ? `Vector ${chunk.vectorDimensions}d` : 'Not Embedded'}
                  </span>
                </div>
                {chunk.sectionTitle && (
                  <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">
                    Section: {chunk.sectionTitle}
                  </p>
                )}
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {chunk.text}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-10 text-center">
            No chunks found for the selected document.
          </p>
        )}
      </div>
    </div>
  );
}
