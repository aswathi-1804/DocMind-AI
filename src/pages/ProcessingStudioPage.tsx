import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Play } from 'lucide-react';
import { DocumentStatusText } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { DocumentRecord } from '../types/index';
import { formatLatency } from '../utils/format';

export function ProcessingStudioPage() {
  const { documents, selectedDocId, setSelectedDocId, refreshAll } = useApp();
  const [docDetail, setDocDetail] = useState<DocumentRecord | null>(null);
  const [viewTab, setViewTab] = useState<'pages' | 'cleaned' | 'raw'>('pages');
  const [processing, setProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeId = selectedDocId || documents[0]?.id || null;

  useEffect(() => {
    if (!activeId) {
      setDocDetail(null);
      return;
    }
    let cancelled = false;
    api
      .getDocument(activeId)
      .then((res) => {
        if (!cancelled) setDocDetail(res.document);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load document details.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const handleRunExtraction = async () => {
    if (!activeId) return;
    setProcessing(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.processDocument(activeId, { generateVectors: true });
      const refreshed = await api.getDocument(activeId);
      setDocDetail(refreshed.document);
      await refreshAll();
      setStatusMsg(
        `Extracted ${res.pageCount} pages, ${res.wordCount} words, ${res.chunkCount} chunks, and ${res.vectorCount} vectors in ${res.totalTimeMs} ms.${
          res.warning ? ` Warning: ${res.warning}` : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Processing failed.');
    } finally {
      setProcessing(false);
    }
  };

  const cleaningStats = (docDetail?.metadata?.cleaningStats ?? null) as
    | {
        originalChars: number;
        cleanedChars: number;
        removedChars: number;
        detectedSections: string[];
      }
    | null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Processing Studio
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect PDF/DOCX/TXT text extraction, Unicode normalization, page boundaries, and section metadata.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={activeId ?? ''}
            onChange={(e) => setSelectedDocId(e.target.value || null)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 max-w-xs"
          >
            {documents.length === 0 && <option value="">No documents available</option>}
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!activeId || processing}
            onClick={() => void handleRunExtraction()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{processing ? 'Processing...' : 'Re-Run Pipeline'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {docDetail ? (
        <>
          {/* Extraction Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Pipeline Status</p>
              <div className="mt-2">
                <DocumentStatusText status={docDetail.status} />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Extracted Pages</p>
              <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">{docDetail.pageCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Word Count</p>
              <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">{docDetail.wordCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Noise Removed</p>
              <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
                {cleaningStats ? `${cleaningStats.removedChars} chars` : '0 chars'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Processing Time</p>
              <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums">
                {formatLatency(docDetail.processingTimeMs)}
              </p>
            </div>
          </div>

          {docDetail.errorMessage && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-800 dark:text-rose-200">
              <strong>Extraction Diagnostic:</strong> {docDetail.errorMessage}
            </div>
          )}

          {/* Extracted Sections & View Switcher */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {[
                  { id: 'pages', label: `Page-by-Page (${docDetail.pages?.length ?? 0})` },
                  { id: 'cleaned', label: 'Cleaned Text' },
                  { id: 'raw', label: 'Raw Extracted Text' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewTab(tab.id as typeof viewTab)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      viewTab === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Extractor: {String(docDetail.metadata?.extractor ?? 'auto')}
              </span>
            </div>

            {viewTab === 'pages' && (
              <div className="space-y-4 max-h-[540px] overflow-y-auto pr-1">
                {docDetail.pages && docDetail.pages.length > 0 ? (
                  docDetail.pages.map((page) => (
                    <div
                      key={page.pageNumber}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                        <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                          Page {page.pageNumber}
                        </span>
                        {page.sectionTitle && (
                          <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                            Section: {page.sectionTitle}
                          </span>
                        )}
                        <span className="font-mono tabular-nums">{page.text.length} chars</span>
                      </div>
                      <p className="text-xs font-mono whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                        {page.text}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500 text-center py-8">
                    No extracted pages available. Click Re-Run Pipeline above.
                  </p>
                )}
              </div>
            )}

            {viewTab === 'cleaned' && (
              <pre className="max-h-[540px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                {docDetail.cleanedText || 'No cleaned text available.'}
              </pre>
            )}

            {viewTab === 'raw' && (
              <pre className="max-h-[540px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                {docDetail.rawText || 'No raw text available.'}
              </pre>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
          Upload a document in the Document Library to inspect extraction stages.
        </div>
      )}
    </div>
  );
}
