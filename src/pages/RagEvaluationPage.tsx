import React, { useEffect, useState } from 'react';
import { Download, Play, Plus, Trash2 } from 'lucide-react';
import { GeminiSetupNotice } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { EvalQuestion, EvalRun } from '../types/index';
import { formatDateTime, formatScore } from '../utils/format';

export function RagEvaluationPage() {
  const { documents, settings, capabilities } = useApp();
  const [questions, setQuestions] = useState<EvalQuestion[]>([]);
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<EvalRun | null>(null);

  const [newQuestion, setNewQuestion] = useState('');
  const [newExpectedAnswer, setNewExpectedAnswer] = useState('');
  const [newExpectedDocId, setNewExpectedDocId] = useState('');
  const [newCategory, setNewCategory] = useState('factual');

  const [runName, setRunName] = useState('Baseline RAG Evaluation');
  const [evalTopK, setEvalTopK] = useState(settings?.topK ?? 5);
  const [evalThreshold, setEvalThreshold] = useState(settings?.similarityThreshold ?? 0.25);
  const [evalHybrid, setEvalHybrid] = useState(settings?.useHybridRerank ?? true);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvalData = async () => {
    try {
      const [qRes, rRes] = await Promise.all([api.getEvalQuestions(), api.getEvalRuns()]);
      setQuestions(qRes.questions);
      setRuns(rRes.runs);
      if (rRes.runs.length > 0 && !selectedRun) {
        setSelectedRun(rRes.runs[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load evaluation data.');
    }
  };

  useEffect(() => {
    void loadEvalData();
  }, []);

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    setError(null);
    try {
      await api.createEvalQuestion({
        question: newQuestion.trim(),
        expectedAnswer: newExpectedAnswer.trim() || undefined,
        expectedDocIds: newExpectedDocId ? [newExpectedDocId] : [],
        category: newCategory,
      });
      setNewQuestion('');
      setNewExpectedAnswer('');
      setNewExpectedDocId('');
      await loadEvalData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add question.');
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    await api.deleteEvalQuestion(id);
    await loadEvalData();
  };

  const handleRunEvaluation = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.runEvaluation({
        name: runName.trim() || 'RAG Evaluation Run',
        topK: evalTopK,
        similarityThreshold: evalThreshold,
        useHybridRerank: evalHybrid,
      });
      setSelectedRun(res.run);
      await loadEvalData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          RAG Evaluation Studio
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Benchmark retrieval accuracy (reference-tagged Precision@K, Recall@K, MRR), automated LLM judge grounding scores, and pipeline latencies.
        </p>
      </div>

      <GeminiSetupNotice configured={capabilities?.geminiConfigured ?? false} />

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Metric Methodology Legend */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            Reference-Based Retrieval Metrics
          </p>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Precision@K, Recall@K, and MRR are computed strictly when a test question specifies an expected ground-truth source document.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            Automated LLM Judge Metrics
          </p>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Faithfulness, Answer Relevance, Context Relevance, and Unsupported Claim Rate are scored automatically against retrieved chunks by Gemini.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            Measured Performance Metrics
          </p>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Embedding, Retrieval, Generation, and Total Response Times are directly timed on the server for every test question.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Test Question Builder & List */}
        <div className="lg:col-span-5 space-y-4">
          <form
            onSubmit={(e) => void handleAddQuestion(e)}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Add Evaluation Question
            </h3>
            <input
              type="text"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="Test question grounded in your documents..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <textarea
              rows={2}
              value={newExpectedAnswer}
              onChange={(e) => setNewExpectedAnswer(e.target.value)}
              placeholder="Optional reference answer (improves relevance evaluation)..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newExpectedDocId}
                onChange={(e) => setNewExpectedDocId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <option value="">Expected Source Doc (Optional)</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <option value="factual">Factual Lookup</option>
                <option value="synthesis">Multi-Section Synthesis</option>
                <option value="unanswerable">Negative / Out-of-Scope</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={!newQuestion.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add to Test Suite</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Test Dataset ({questions.length} questions)
            </h3>
            {questions.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                {questions.map((q) => (
                  <div key={q.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {q.question}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {q.category} · {q.expectedDocIds.length > 0 ? 'Ground-truth doc linked' : 'No ref doc'} · {q.expectedAnswer ? 'Has reference answer' : 'No ref answer'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteQuestion(q.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-4 text-center">
                Add test questions above to run an evaluation benchmark.
              </p>
            )}
          </div>
        </div>

        {/* Right: Run Configuration & Results */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Execute Evaluation Experiment
              </h3>
              <button
                type="button"
                disabled={running || questions.length === 0}
                onClick={() => void handleRunEvaluation()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? 'Running Evaluation...' : 'Run Evaluation'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Experiment Name</label>
                <input
                  type="text"
                  value={runName}
                  onChange={(e) => setRunName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Top-K: <span className="font-mono">{evalTopK}</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={evalTopK}
                  onChange={(e) => setEvalTopK(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Threshold: <span className="font-mono">{evalThreshold.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.9}
                  step={0.05}
                  value={evalThreshold}
                  onChange={(e) => setEvalThreshold(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={evalHybrid}
                onChange={(e) => setEvalHybrid(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Enable Hybrid Lexical Reranking during retrieval</span>
            </label>
          </div>

          {/* Saved Runs Comparison Table */}
          {runs.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Evaluation Run Comparison ({runs.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3">Experiment</th>
                      <th className="py-2 px-2 text-right">Top-K</th>
                      <th className="py-2 px-2 text-right">P@K (Ref)</th>
                      <th className="py-2 px-2 text-right">MRR (Ref)</th>
                      <th className="py-2 px-2 text-right">Faithful</th>
                      <th className="py-2 px-2 text-right">Relevance</th>
                      <th className="py-2 pl-2 text-right">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {runs.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedRun(r)}
                        className={`cursor-pointer ${
                          selectedRun?.id === r.id
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                          {r.name}
                          <div className="text-[11px] font-normal text-slate-400">
                            {formatDateTime(r.createdAt)}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{r.config.topK}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatScore(r.summary.avgPrecisionAtK)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {r.summary.avgMrr !== null ? r.summary.avgMrr.toFixed(3) : 'N/A'}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatScore(r.summary.avgFaithfulness)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatScore(r.summary.avgAnswerRelevance)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums">
                          {r.summary.avgTotalLatencyMs} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Selected Run Detail & Export */}
          {selectedRun && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedRun.name} — Detailed Breakdown
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    {selectedRun.summary.questionCount} questions · Avg Retrieval {selectedRun.summary.avgRetrievalLatencyMs} ms · Avg Gen {selectedRun.summary.avgGenerationLatencyMs} ms
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/evaluation/runs/${encodeURIComponent(selectedRun.id)}/export?format=csv`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </a>
                  <a
                    href={`/api/evaluation/runs/${encodeURIComponent(selectedRun.id)}/export?format=json`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Recall@K (Ref)</p>
                  <p className="font-mono text-base font-semibold mt-1 tabular-nums">
                    {formatScore(selectedRun.summary.avgRecallAtK)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Context Relevance</p>
                  <p className="font-mono text-base font-semibold mt-1 tabular-nums">
                    {formatScore(selectedRun.summary.avgContextRelevance)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Unsupported Claim Rate</p>
                  <p className="font-mono text-base font-semibold mt-1 tabular-nums">
                    {formatScore(selectedRun.summary.avgUnsupportedClaimRate)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Embedding Latency</p>
                  <p className="font-mono text-base font-semibold mt-1 tabular-nums">
                    {selectedRun.summary.avgEmbeddingLatencyMs} ms
                  </p>
                </div>
              </div>

              <div className="space-y-3 max-h-96 overflow-y-auto">
                {selectedRun.results.map((item) => (
                  <div
                    key={item.questionId}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2 text-xs"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">{item.question}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-500 tabular-nums">
                      <span>Faithfulness: {formatScore(item.faithfulness)}</span>
                      <span>Answer Rel: {formatScore(item.answerRelevance)}</span>
                      <span>P@K: {formatScore(item.precisionAtK)}</span>
                      <span>Total: {item.totalLatencyMs} ms</span>
                    </div>
                    {item.judgeReasoning && (
                      <p className="text-slate-600 dark:text-slate-400 italic">{item.judgeReasoning}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
