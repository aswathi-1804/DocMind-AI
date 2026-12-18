import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileText,
  MessageSquareText,
  RefreshCw,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DocumentStatusText, GeminiSetupNotice } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { AnalyticsData } from '../types/index';
import { formatDateTime, formatLatency } from '../utils/format';

export function DashboardPage() {
  const { health, setActivePage, setSelectedDocId, capabilities } = useApp();
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAnalytics(30);
      setAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const ov = analytics?.overview;
  const geminiConfigured = capabilities?.geminiConfigured ?? health?.services.geminiConfigured ?? false;

  const pipelineStages = [
    { label: 'Upload & Hash', page: 'documents' as const },
    { label: 'Extract & Clean', page: 'processing' as const },
    { label: 'Chunking', page: 'chunks' as const },
    { label: 'Embeddings', page: 'embeddings' as const },
    { label: 'Vector Store', page: 'vectors' as const },
    { label: 'Semantic Search', page: 'search' as const },
    { label: 'Gemini RAG Chat', page: 'chat' as const },
    { label: 'Source Inspector', page: 'inspector' as const },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            RAG Knowledge Overview
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Understand Your Documents. Discover Knowledge. Live telemetry from persistent storage.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('chat')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Ask Documents</span>
          </button>
        </div>
      </div>

      <GeminiSetupNotice configured={geminiConfigured} />

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Documents', value: ov?.totalDocuments ?? health?.counts.totalDocuments ?? 0 },
          { label: 'Processed Docs', value: ov?.processedDocuments ?? health?.counts.processedDocuments ?? 0 },
          { label: 'Total Chunks', value: ov?.totalChunks ?? health?.counts.totalChunks ?? 0 },
          { label: 'Embeddings', value: ov?.embeddingsGenerated ?? health?.counts.totalVectors ?? 0 },
          { label: 'Questions Asked', value: ov?.totalQuestionsAsked ?? 0 },
          { label: 'Avg Retrieval', value: formatLatency(ov?.avgRetrievalLatencyMs) },
          { label: 'Avg Generation', value: formatLatency(ov?.avgGenerationLatencyMs) },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              {metric.label}
            </p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {loading && !analytics ? '—' : metric.value}
            </p>
          </div>
        ))}
      </div>

      {/* End-to-End RAG Workflow Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Modular RAG Architecture Pipeline
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Click any stage to inspect module
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pipelineStages.map((stage, idx) => (
            <div key={stage.page} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActivePage(stage.page)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
              >
                {`${idx + 1}. ${stage.label}`}
              </button>
              {idx < pipelineStages.length - 1 && (
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700 shrink-0" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Charts + System Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Activity & Pipeline Latency (Last 30 Days)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Measured from actual document processing and RAG query logs
              </p>
            </div>
          </div>

          {analytics && analytics.telemetrySeries.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.telemetrySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="documentsProcessed" name="Docs Processed" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="questionsAsked" name="Questions Asked" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg p-6">
              <Database className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No telemetry events recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Upload a PDF, DOCX, or TXT document and ask a question to populate live usage and latency charts.
              </p>
              <button
                type="button"
                onClick={() => setActivePage('documents')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 text-white text-xs font-medium hover:bg-indigo-800 dark:bg-indigo-600"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload First Document</span>
              </button>
            </div>
          )}
        </div>

        {/* System Health Indicators */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            System Health Indicators
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">SQLite Persistent Store</span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Connected</span>
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Gemini API Key</span>
              {geminiConfigured ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Configured</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Setup Required</span>
                </span>
              )}
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Generation Model</span>
              <span className="font-mono text-xs text-slate-900 dark:text-slate-200">
                {health?.models.generationModel ?? 'gemini-4-hydrogen'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Embedding Model</span>
              <span className="font-mono text-xs text-slate-900 dark:text-slate-200">
                {health?.models.embeddingModel ?? 'gemini-embedding-2'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Vector Backend</span>
              <span className="font-mono text-xs text-slate-900 dark:text-slate-200">
                {health?.services.vectorBackend === 'qdrant' ? 'Qdrant Cloud' : 'Local SQLite Vectors'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Avg Cosine Score</span>
              <span className="font-mono text-xs text-slate-900 dark:text-slate-200 tabular-nums">
                {ov && ov.avgSimilarityScore > 0 ? ov.avgSimilarityScore.toFixed(3) : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Uploads & Recent Conversations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Recent Uploads
            </h3>
            <button
              type="button"
              onClick={() => setActivePage('documents')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline"
            >
              View Library
            </button>
          </div>
          {analytics && analytics.recentUploads.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.recentUploads.map((doc) => (
                <div
                  key={doc.id}
                  className="py-2.5 flex items-center justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDocId(doc.id);
                      setActivePage('processing');
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left hover:text-indigo-700 dark:hover:text-indigo-300"
                  >
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {doc.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {doc.fileExt.toUpperCase().replace('.', '')} · {doc.pageCount} pages · {formatDateTime(doc.createdAt)}
                      </p>
                    </div>
                  </button>
                  <DocumentStatusText status={doc.status} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No documents uploaded yet.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Recent Conversations
            </h3>
            <button
              type="button"
              onClick={() => setActivePage('chat')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline"
            >
              Open Chat
            </button>
          </div>
          {analytics && analytics.recentConversations.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.recentConversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActivePage('chat')}
                  className="w-full py-2.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {conv.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {conv.messageCount} messages · {formatDateTime(conv.updatedAt)}
                    </p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No conversations yet. Start asking questions in Chat With Documents.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
