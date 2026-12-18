import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { DocumentRecord } from '../types/index';

export function SourceInspectorPage() {
  const { documents, inspectionTarget, selectedDocId, setSelectedDocId } = useApp();
  const activeDocId = inspectionTarget?.documentId || selectedDocId || documents[0]?.id || null;

  const [docDetail, setDocDetail] = useState<DocumentRecord | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(inspectionTarget?.pageNumber ?? 1);
  const [viewMode, setViewMode] = useState<'highlighted_text' | 'pdf_embed'>('highlighted_text');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (inspectionTarget?.pageNumber) {
      setCurrentPage(inspectionTarget.pageNumber);
    }
  }, [inspectionTarget]);

  useEffect(() => {
    if (!activeDocId) {
      setDocDetail(null);
      return;
    }
    setLoading(true);
    api
      .getDocument(activeDocId)
      .then((res) => {
        setDocDetail(res.document);
        if (!inspectionTarget || inspectionTarget.documentId !== activeDocId) {
          setCurrentPage(1);
        }
      })
      .finally(() => setLoading(false));
  }, [activeDocId, inspectionTarget]);

  const pageObj = docDetail?.pages?.find((p) => p.pageNumber === currentPage) ?? docDetail?.pages?.[0];
  const totalPages = docDetail?.pageCount || docDetail?.pages?.length || 1;

  const renderHighlightedPageText = (pageText: string, excerpt?: string) => {
    if (!excerpt || excerpt.trim().length < 10) {
      return <p className="whitespace-pre-wrap leading-relaxed text-sm text-slate-800 dark:text-slate-200">{pageText}</p>;
    }
    const probe = excerpt.trim().slice(0, 80);
    const idx = pageText.indexOf(probe);
    if (idx === -1) {
      return <p className="whitespace-pre-wrap leading-relaxed text-sm text-slate-800 dark:text-slate-200">{pageText}</p>;
    }
    const matchEnd = Math.min(pageText.length, idx + excerpt.trim().length);
    const before = pageText.slice(0, idx);
    const matched = pageText.slice(idx, matchEnd);
    const after = pageText.slice(matchEnd);

    return (
      <p className="whitespace-pre-wrap leading-relaxed text-sm text-slate-800 dark:text-slate-200">
        {before}
        <mark className="bg-amber-200/80 dark:bg-amber-500/30 text-slate-950 dark:text-amber-100 px-1 rounded">
          {matched}
        </mark>
        {after}
      </p>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Source Inspector
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Verify retrieved citations directly against original document pages, highlighted passages, and generated answers.
          </p>
        </div>

        <select
          value={activeDocId ?? ''}
          onChange={(e) => {
            setSelectedDocId(e.target.value || null);
            setCurrentPage(1);
          }}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm max-w-xs"
        >
          {documents.length === 0 && <option value="">No documents available</option>}
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {docDetail ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Document Page Viewer */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs tabular-nums px-2">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('highlighted_text')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                      viewMode === 'highlighted_text'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Highlighted Text
                  </button>
                  {docDetail.fileExt === '.pdf' && (
                    <button
                      type="button"
                      onClick={() => setViewMode('pdf_embed')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                        viewMode === 'pdf_embed'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Original PDF Page
                    </button>
                  )}
                </div>

                <a
                  href={`/api/documents/${encodeURIComponent(docDetail.id)}/file#page=${currentPage}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline px-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open File</span>
                </a>
              </div>
            </div>

            <div className="p-5 flex-1 min-h-[520px] max-h-[640px] overflow-y-auto">
              {loading ? (
                <p className="text-sm text-slate-500 text-center py-10">Loading page content...</p>
              ) : viewMode === 'pdf_embed' && docDetail.fileExt === '.pdf' ? (
                <iframe
                  key={`${docDetail.id}-${currentPage}`}
                  title={`${docDetail.name} Page ${currentPage}`}
                  src={`/api/documents/${encodeURIComponent(docDetail.id)}/file#page=${currentPage}`}
                  className="w-full h-[560px] rounded-lg border border-slate-200 dark:border-slate-800"
                />
              ) : pageObj ? (
                <div className="space-y-3">
                  {pageObj.sectionTitle && (
                    <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                      Section: {pageObj.sectionTitle}
                    </p>
                  )}
                  {renderHighlightedPageText(
                    pageObj.text,
                    inspectionTarget?.documentId === docDetail.id &&
                      inspectionTarget?.pageNumber === currentPage
                      ? inspectionTarget.excerpt
                      : undefined
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500 text-center py-10">
                  No extracted text for this page.
                </p>
              )}
            </div>
          </div>

          {/* Right: Citation & Answer Context */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Verification Metadata
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-slate-500">Document</span>
                  <span className="font-medium text-slate-900 dark:text-white truncate max-w-[240px]">
                    {docDetail.name}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-slate-500">Inspected Page</span>
                  <span className="font-mono tabular-nums">Page {currentPage}</span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-slate-500">Chunk ID</span>
                  <span className="font-mono">
                    {inspectionTarget?.documentId === docDetail.id ? inspectionTarget.chunkId : 'Manual Browse'}
                  </span>
                </div>
                {inspectionTarget?.documentId === docDetail.id &&
                  inspectionTarget.similarityScore !== undefined && (
                    <div className="py-2 flex justify-between gap-2">
                      <span className="text-slate-500">Cosine Similarity</span>
                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {(inspectionTarget.similarityScore * 100).toFixed(2)}%
                      </span>
                    </div>
                  )}
              </div>
            </div>

            {inspectionTarget?.documentId === docDetail.id && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Retrieved Source Passage
                </h3>
                <p className="text-xs font-mono leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 whitespace-pre-wrap">
                  {inspectionTarget.excerpt}
                </p>
              </div>
            )}

            {inspectionTarget?.relatedAnswer && inspectionTarget.documentId === docDetail.id && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Related Generated Answer
                </h3>
                <div className="prose prose-xs dark:prose-invert max-w-none text-slate-700 dark:text-slate-300 max-h-64 overflow-y-auto">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {inspectionTarget.relatedAnswer}
                  </ReactMarkdown>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No document selected for inspection
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any citation in Chat With Documents or Semantic Search, or upload a document first.
          </p>
        </div>
      )}
    </div>
  );
}
