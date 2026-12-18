import React, { useMemo, useRef, useState } from 'react';
import {
  Eye,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DocumentStatusText } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { DocumentRecord } from '../types/index';
import { formatBytes, formatDateTime, formatLatency } from '../utils/format';

export function DocumentsPage() {
  const { documents, refreshAll, setActivePage, setSelectedDocId } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [autoProcess, setAutoProcess] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      const matchesQuery =
        !searchQuery.trim() ||
        d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [documents, searchQuery, statusFilter]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    const invalid = files.find((f) => !/\.(pdf|docx|txt)$/i.test(f.name));
    if (invalid) {
      setFeedback({
        type: 'error',
        text: `Unsupported file "${invalid.name}". Only PDF, DOCX, and TXT files are allowed.`,
      });
      return;
    }

    const oversized = files.find((f) => f.size > 25 * 1024 * 1024);
    if (oversized) {
      setFeedback({
        type: 'error',
        text: `File "${oversized.name}" exceeds the 25 MB limit.`,
      });
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setFeedback(null);

    try {
      const res = await api.uploadDocuments(files, autoProcess, setUploadProgress);
      await refreshAll();
      if (res.errors.length > 0 && res.uploaded.length === 0) {
        setFeedback({ type: 'error', text: res.errors.map((e) => `${e.filename}: ${e.error}`).join(' ') });
      } else if (res.errors.length > 0) {
        setFeedback({
          type: 'success',
          text: `Uploaded ${res.uploaded.length} document(s). Skipped: ${res.errors
            .map((e) => `${e.filename} (${e.error})`)
            .join('; ')}`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Successfully uploaded ${res.uploaded.length} document(s).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleOpenPreview = async (docId: string) => {
    setLoadingPreview(true);
    try {
      const res = await api.getDocument(docId);
      setPreviewDoc(res.document);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load document.' });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleReprocess = async (docId: string) => {
    setBusyDocId(docId);
    setFeedback(null);
    try {
      const res = await api.processDocument(docId, { generateVectors: true });
      await refreshAll();
      setFeedback({
        type: 'success',
        text: `Processed ${res.chunkCount} chunks (${res.vectorCount} vectors) in ${res.totalTimeMs} ms.${
          res.warning ? ` Note: ${res.warning}` : ''
        }`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Reprocessing failed.' });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDelete = async (doc: DocumentRecord) => {
    setBusyDocId(doc.id);
    setFeedback(null);
    try {
      await api.deleteDocument(doc.id);
      if (previewDoc?.id === doc.id) setPreviewDoc(null);
      await refreshAll();
      setFeedback({ type: 'success', text: `Deleted "${doc.name}" and cleaned up all chunks & vectors.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Document Library
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Upload PDF, DOCX, and TXT files with SHA-256 duplicate detection, metadata tracking, and pipeline control.
        </p>
      </div>

      {/* Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
          dragging
            ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt"
          onChange={(e) => void handleFiles(e.target.files)}
          className="hidden"
        />
        <UploadCloud className="w-10 h-10 text-indigo-600 dark:text-indigo-400 mx-auto mb-3" />
        <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Drag and drop documents here, or browse files
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Supports PDF, DOCX, TXT · Up to 25 MB per file · SHA-256 deduplication enabled
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50 transition-colors"
          >
            {uploading ? `Uploading ${uploadProgress}%...` : 'Select Files'}
          </button>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoProcess}
              onChange={(e) => setAutoProcess(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Run extraction, chunking, and embedding immediately</span>
          </label>
        </div>

        {uploading && (
          <div className="mt-4 max-w-md mx-auto">
            <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'error'
              ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
              : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search and Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search documents by name or ID..."
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          {['all', 'indexed', 'chunked', 'failed'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                statusFilter === status
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Document Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {filteredDocs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Format & Size</th>
                  <th className="py-3 px-4 text-right">Pages</th>
                  <th className="py-3 px-4 text-right">Chunks</th>
                  <th className="py-3 px-4 text-right">Vectors</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 max-w-xs">
                      <div className="flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {doc.name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400 truncate">
                            {doc.id} · {formatDateTime(doc.createdAt)}
                          </p>
                        </div>
                      </div>
                      {doc.errorMessage && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1 line-clamp-2">
                          {doc.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {doc.fileExt.toUpperCase().replace('.', '')} · {formatBytes(doc.fileSize)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {doc.pageCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {doc.chunkCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {doc.vectorCount}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <DocumentStatusText status={doc.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(doc.id)}
                          title="Preview document & metadata"
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyDocId === doc.id}
                          onClick={() => void handleReprocess(doc.id)}
                          title="Reprocess document"
                          className="p-1.5 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          <RefreshCw className={`w-4 h-4 ${busyDocId === doc.id ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          disabled={busyDocId === doc.id}
                          onClick={() => void handleDelete(doc)}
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
          <div className="py-12 px-6 text-center">
            <FileText className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {documents.length === 0 ? 'No documents uploaded yet' : 'No matching documents'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Upload a PDF, DOCX, or TXT file above to begin text extraction and vector indexing.
            </p>
          </div>
        )}
      </div>

      {/* Document Preview Panel */}
      {(previewDoc || loadingPreview) && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {loadingPreview ? 'Loading preview...' : previewDoc?.name}
              </h3>
              {previewDoc && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 tabular-nums">
                  SHA-256: {previewDoc.fileHash.slice(0, 16)}... · {previewDoc.wordCount} words · {formatLatency(previewDoc.processingTimeMs)}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {previewDoc && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDocId(previewDoc.id);
                    setActivePage('chunks');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Inspect Chunks
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {previewDoc && (
            <div className="max-h-96 overflow-y-auto rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
              {previewDoc.cleanedText || previewDoc.rawText || 'No text content extracted.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
