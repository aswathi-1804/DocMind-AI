import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { DocumentStatusText } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { VectorStats } from '../types/index';
import { formatBytes, formatDateTime } from '../utils/format';

export function VectorDatabasePage() {
  const { refreshAll } = useApp();
  const [stats, setStats] = useState<VectorStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reindexingAll, setReindexingAll] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStats = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getVectorStats();
      setStats(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vector store stats.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

  const handleReindexDoc = async (docId: string) => {
    setBusyId(docId);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.reindexDocument(docId);
      await loadStats();
      await refreshAll();
      setFeedback(`Re-indexed ${res.vectorCount} vectors (${res.dimensions}d) in ${res.embeddingLatencyMs} ms.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-index failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReindexAll = async () => {
    setReindexingAll(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.reindexAllVectors();
      await loadStats();
      await refreshAll();
      setFeedback(`Re-indexed ${res.reindexedCount} document(s) successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk re-index failed.');
    } finally {
      setReindexingAll(false);
    }
  };

  const handleDeleteDoc = async (docId: string, name: string) => {
    setBusyId(docId);
    setError(null);
    try {
      await api.deleteDocument(docId);
      await loadStats();
      await refreshAll();
      setFeedback(`Removed "${name}" and purged its stored vectors.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Vector Database
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Persistent collection statistics, index storage diagnostics, document vector counts, and re-indexing.
          </p>
        </div>

        <button
          type="button"
          disabled={reindexingAll}
          onClick={() => void handleReindexAll()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${reindexingAll ? 'animate-spin' : ''}`} />
          <span>{reindexingAll ? 'Re-indexing Collection...' : 'Re-Index All Documents'}</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-sm text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Collection KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Backend</p>
          <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
            {stats?.activeBackend === 'qdrant' ? 'Qdrant Cloud' : 'SQLite Persistent Store'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Vectors</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
            {stats?.totalVectors ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Vector Dimensions</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
            {stats?.dimensions ? `${stats.dimensions}d` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Vector Payload Size</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
            {formatBytes(stats?.storageBytes ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Qdrant Collection</p>
          <p className="mt-1.5 font-mono text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
            {stats?.qdrantCollection ?? 'documind_chunks'} ({stats?.qdrantConfigured ? 'Ready' : 'Local Only'})
          </p>
        </div>
      </div>

      {/* Per-Document Index Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading vector collection...</p>
        ) : stats && stats.perDocument.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Model</th>
                  <th className="py-3 px-4 text-right">Dimensions</th>
                  <th className="py-3 px-4 text-right">Vectors</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Last Indexed</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {stats.perDocument.map((row) => (
                  <tr key={row.documentId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{row.documentName}</p>
                      <p className="font-mono text-[11px] text-slate-400">{row.documentId}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {row.model ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.dimensions ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {row.vectorCount}
                    </td>
                    <td className="py-3 px-4">
                      <DocumentStatusText status={row.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatDateTime(row.indexedAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === row.documentId}
                          onClick={() => void handleReindexDoc(row.documentId)}
                          title="Re-index document vectors"
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${busyId === row.documentId ? 'animate-spin' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.documentId}
                          onClick={() => void handleDeleteDoc(row.documentId, row.documentName)}
                          title="Delete document and vectors"
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-slate-500">
            Vector database is empty. Upload and process a document to store embeddings.
          </p>
        )}
      </div>
    </div>
  );
}
