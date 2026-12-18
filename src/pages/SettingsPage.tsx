import { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppSettings, ChunkStrategy, ThinkingLevel, VectorStoreBackend } from '../types/index';

export function SettingsPage() {
  const { settings, capabilities, updateAppSettings, theme, toggleTheme } = useApp();
  const [form, setForm] = useState<AppSettings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  if (!form) {
    return <div className="p-8 text-sm text-slate-500">Loading settings...</div>;
  }

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedBanner(false);
    try {
      await updateAppSettings(form);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Settings
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Configure Gemini models, embedding engines, vector storage backends, chunking defaults, and retrieval thresholds.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
        </button>
      </div>

      {savedBanner && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Configuration persisted to backend settings store.</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Gemini & Embedding Configuration */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Gemini AI & Embedding Configuration
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Generation Model
            </label>
            <select
              value={form.generationModel}
              onChange={(e) => setForm({ ...form, generationModel: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              {(capabilities?.generationModels ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Embedding Model
            </label>
            <select
              value={form.embeddingModel}
              onChange={(e) => setForm({ ...form, embeddingModel: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              {(capabilities?.embeddingModels ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Reasoning Thinking Level
            </label>
            <select
              value={form.thinkingLevel}
              onChange={(e) => setForm({ ...form, thinkingLevel: e.target.value as ThinkingLevel })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="low">Low (Fastest Latency)</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Maximum Reasoning)</option>
            </select>
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.streamResponses}
                onChange={(e) => setForm({ ...form, streamResponses: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Stream Gemini answers via Server-Sent Events (SSE)</span>
            </label>
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
          Server API Key Status:{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
            {capabilities?.geminiConfigured ? 'GEMINI_API_KEY active on server' : 'Not configured in Settings > Secrets'}
          </span>
        </p>
      </div>

      {/* Vector Database Configuration */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Vector Database & Qdrant Cloud
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Active Vector Backend
            </label>
            <select
              value={form.vectorStoreBackend}
              onChange={(e) =>
                setForm({ ...form, vectorStoreBackend: e.target.value as VectorStoreBackend })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="sqlite_local">Local Persistent Vector Store (SQLite)</option>
              <option value="qdrant">Qdrant Cloud (Production Persistent Store)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Qdrant Collection Name
            </label>
            <input
              type="text"
              value={form.qdrantCollection}
              onChange={(e) => setForm({ ...form, qdrantCollection: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Qdrant Cloud Environment:{' '}
          <span className="font-mono">
            {capabilities?.qdrantConfigured
              ? 'QDRANT_URL and QDRANT_API_KEY configured on server'
              : 'Optional — configure QDRANT_URL & QDRANT_API_KEY in server environment to sync Qdrant Cloud'}
          </span>
        </p>
      </div>

      {/* Chunking & Retrieval Defaults */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Default Chunking & Retrieval Parameters
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Default Chunk Strategy
            </label>
            <select
              value={form.chunkStrategy}
              onChange={(e) => setForm({ ...form, chunkStrategy: e.target.value as ChunkStrategy })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="recursive">Recursive</option>
              <option value="paragraph">Paragraph</option>
              <option value="fixed">Fixed-Size</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Chunk Size (chars)
            </label>
            <input
              type="number"
              min={150}
              max={4000}
              value={form.chunkSize}
              onChange={(e) => setForm({ ...form, chunkSize: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Chunk Overlap (chars)
            </label>
            <input
              type="number"
              min={0}
              max={1000}
              value={form.chunkOverlap}
              onChange={(e) => setForm({ ...form, chunkOverlap: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Top-K Retrieval
            </label>
            <input
              type="number"
              min={1}
              max={25}
              value={form.topK}
              onChange={(e) => setForm({ ...form, topK: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Similarity Threshold
            </label>
            <input
              type="number"
              min={0}
              max={0.99}
              step={0.05}
              value={form.similarityThreshold}
              onChange={(e) => setForm({ ...form, similarityThreshold: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.useHybridRerank}
                onChange={(e) => setForm({ ...form, useHybridRerank: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Hybrid Lexical Reranking</span>
            </label>
          </div>
        </div>
      </div>

      {/* Appearance */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Interface Theme
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Currently active: <span className="capitalize font-medium">{theme}</span> mode
          </p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Switch to {theme === 'light' ? 'Dark' : 'Light'} Mode
        </button>
      </div>
    </div>
  );
}
