import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';

export function DocumentStatusText({ status }: { status: string }) {
  if (status === 'indexed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Indexed</span>
      </span>
    );
  }
  if (status === 'chunked') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Chunked (Vectors Pending)</span>
      </span>
    );
  }
  if (status === 'processing') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-400">
        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
        <span>Processing</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Failed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Uploaded</span>
    </span>
  );
}

export function GeminiSetupNotice({ configured }: { configured: boolean }) {
  if (configured) return null;
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex items-start gap-3">
      <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
      <div className="text-sm text-amber-900 dark:text-amber-200 space-y-1">
        <p className="font-semibold">Gemini API key not detected in server environment</p>
        <p className="text-xs text-amber-800 dark:text-amber-300/90 leading-relaxed">
          Document upload, text extraction, and chunking work immediately. To generate Gemini Embedding 2 vectors, run semantic search, or generate grounded answers, configure <span className="font-mono font-semibold">GEMINI_API_KEY</span> in the <strong>Settings &gt; Secrets</strong> panel.
        </p>
      </div>
    </div>
  );
}
