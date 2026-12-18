import { useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GeminiSetupNotice } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { EmbeddingPoint, VectorStats } from '../types/index';

export function EmbeddingStudioPage() {
  const { documents, settings, capabilities, refreshAll } = useApp();
  const [filterDocId, setFilterDocId] = useState<string>('');
  const [points, setPoints] = useState<EmbeddingPoint[]>([]);
  const [stats, setStats] = useState<VectorStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPoint, setSelectedPoint] = useState<EmbeddingPoint | null>(null);

  const [probeText, setProbeText] = useState('');
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    model: string;
    dimensions: number;
    latencyMs: number;
    preview: number[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);

  const loadEmbeddings = async (docId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.inspectEmbeddings(docId || undefined);
      setPoints(res.points);
      setStats(res.stats);
      if (res.points.length > 0) setSelectedPoint(res.points[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect embeddings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEmbeddings(filterDocId);
  }, [filterDocId]);

  const handleGenerateProbe = async () => {
    if (!probeText.trim()) return;
    setProbing(true);
    setError(null);
    try {
      const res = await api.generateTestEmbeddings([probeText.trim()], settings?.embeddingModel);
      const first = res.vectors[0];
      setProbeResult({
        model: res.model,
        dimensions: res.dimensions,
        latencyMs: res.latencyMs,
        preview: first.preview,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Embedding generation failed.');
    } finally {
      setProbing(false);
    }
  };

  const handleGenerateForDocument = async () => {
    if (!filterDocId) return;
    setReindexing(true);
    setError(null);
    try {
      await api.reindexDocument(filterDocId);
      await loadEmbeddings(filterDocId);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document embedding failed.');
    } finally {
      setReindexing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Embedding Studio
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect Gemini Embedding 2 vector dimensions, L2 norms, raw float slices, and 2D semantic projections.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={filterDocId}
            onChange={(e) => setFilterDocId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm max-w-xs"
          >
            <option value="">All Documents</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          {filterDocId && (
            <button
              type="button"
              disabled={reindexing}
              onClick={() => void handleGenerateForDocument()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reindexing ? 'animate-spin' : ''}`} />
              <span>Re-Embed Doc</span>
            </button>
          )}
        </div>
      </div>

      <GeminiSetupNotice configured={capabilities?.geminiConfigured ?? false} />

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Embedding Model</p>
          <p className="mt-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
            {stats?.activeModel || settings?.embeddingModel || 'gemini-embedding-2'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Vector Dimensions</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
            {stats?.dimensions ? `${stats.dimensions}d` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Stored Vectors</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
            {stats?.totalVectors ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Indexed Documents</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
            {stats?.indexedDocuments ?? 0}
          </p>
        </div>
      </div>

      {/* Live Probe & 2D Projection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2D Vector Projection */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="mb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              2D Random-Orthogonal Projection
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any vector point below to inspect its dimensions and sample values.
            </p>
          </div>
          {loading ? (
            <div className="h-72 flex items-center justify-center text-sm text-slate-500">
              Loading vector projections...
            </div>
          ) : points.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" dataKey="x" name="Dim 1" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="number" dataKey="y" name="Dim 2" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ payload }) => {
                      const pt = payload?.[0]?.payload as EmbeddingPoint | undefined;
                      if (!pt) return null;
                      return (
                        <div className="rounded-lg bg-slate-900 text-slate-100 p-2.5 text-xs border border-slate-700 max-w-xs">
                          <p className="font-semibold">{pt.documentName}</p>
                          <p className="font-mono text-[11px] text-slate-400">
                            Chunk #{pt.chunkIndex} · Page {pt.pageNumber}
                          </p>
                          <p className="mt-1 line-clamp-2 text-slate-300">{pt.snippet}</p>
                        </div>
                      );
                    }}
                  />
                  <Scatter
                    data={points}
                    fill="#4f46e5"
                    onClick={(node) => {
                      if (node?.payload) setSelectedPoint(node.payload as EmbeddingPoint);
                    }}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg p-6 text-xs text-slate-500">
              No embedded chunks stored yet. Upload and process a document with GEMINI_API_KEY configured.
            </div>
          )}
        </div>

        {/* Live Text Embedding Probe */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Live Embedding Generator Probe
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generate an embedding vector for any phrase using {settings?.embeddingModel || 'gemini-embedding-2'}.
            </p>
          </div>
          <textarea
            rows={3}
            value={probeText}
            onChange={(e) => setProbeText(e.target.value)}
            placeholder="Enter a technical phrase or query to inspect its embedding vector..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            disabled={probing || !probeText.trim()}
            onClick={() => void handleGenerateProbe()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{probing ? 'Generating Embedding...' : 'Generate Embedding'}</span>
          </button>

          {probeResult && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                <span>Model: {probeResult.model}</span>
                <span>{probeResult.dimensions} dimensions · {probeResult.latencyMs} ms</span>
              </div>
              <p className="text-xs font-mono text-slate-700 dark:text-slate-300 break-all">
                [{probeResult.preview.join(', ')}, ...]
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Selected Vector Inspector */}
      {selectedPoint && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Sample Vector Inspection — {selectedPoint.documentName} (Chunk #{selectedPoint.chunkIndex})
            </h3>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {selectedPoint.dimensions}d · L2 Norm: {selectedPoint.norm} · Page {selectedPoint.pageNumber}
            </span>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300">{selectedPoint.snippet}</p>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 font-mono text-xs text-slate-600 dark:text-slate-400 break-all tabular-nums">
            First 12 components: [{selectedPoint.sampleValues.join(', ')}, ...]
          </div>
        </div>
      )}
    </div>
  );
}
