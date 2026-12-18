import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { AnalyticsData } from '../types/index';
import { formatLatency } from '../utils/format';

export function AnalyticsPage() {
  const { documents } = useApp();
  const [days, setDays] = useState(30);
  const [docFilter, setDocFilter] = useState('');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getAnalytics(days, docFilter || undefined)
      .then(setData)
      .finally(() => setLoading(false));
  }, [days, docFilter]);

  const ov = data?.overview;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Analytics
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time pipeline throughput, latency distributions, model usage, and evaluation trends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs max-w-[200px]"
          >
            <option value="">All Documents</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                  days === d
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Latency & Volume Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Words Indexed', value: ov?.totalWords.toLocaleString() ?? '0' },
          { label: 'Avg Embedding Latency', value: formatLatency(ov?.avgEmbeddingLatencyMs) },
          { label: 'Avg Retrieval Latency', value: formatLatency(ov?.avgRetrievalLatencyMs) },
          { label: 'Avg Generation Latency', value: formatLatency(ov?.avgGenerationLatencyMs) },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums">
              {loading && !data ? '—' : item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Latency Over Time */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Retrieval vs Generation Latency (ms)
          </h3>
          {data && data.telemetrySeries.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.telemetrySeries}>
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
                  <Line type="monotone" dataKey="avgRetrievalMs" name="Retrieval (ms)" stroke="#2563eb" strokeWidth={2} />
                  <Line type="monotone" dataKey="avgGenerationMs" name="Generation (ms)" stroke="#4f46e5" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="h-64 flex items-center justify-center text-xs text-slate-500">
              No latency series available for the selected filter.
            </p>
          )}
        </div>

        {/* Chunk Strategy Breakdown */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Chunks Generated by Strategy
          </h3>
          {data && data.strategyBreakdown.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.strategyBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="strategy" tick={{ fontSize: 11, fill: '#64748b' }} />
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
                  <Bar dataKey="chunkCount" name="Chunk Count" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="h-64 flex items-center justify-center text-xs text-slate-500">
              No chunk statistics recorded yet.
            </p>
          )}
        </div>
      </div>

      {/* Model Usage Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
          Model Invocation Breakdown
        </h3>
        {data && data.modelUsage.length > 0 ? (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2">Model Identifier</th>
                <th className="py-2 text-right">Invocations</th>
                <th className="py-2 text-right">Avg Total Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.modelUsage.map((m) => (
                <tr key={m.model}>
                  <td className="py-2.5 font-mono text-slate-900 dark:text-white">{m.model}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{m.count}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{m.avgLatencyMs} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-xs text-slate-500 py-4">No model invocations logged yet.</p>
        )}
      </div>
    </div>
  );
}
