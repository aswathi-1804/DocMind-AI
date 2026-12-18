import crypto from 'node:crypto';
import { DOCUMIND_SYSTEM_PROMPT } from '../config.ts';
import { db, getStoredSettings, logTelemetry } from '../database.ts';
import { generateStructuredJson, generateWithGemini } from './llmService.ts';
import { buildRagPrompt, prepareRagContext } from './ragPipeline.ts';
import { retrieveRelevantChunks } from './retriever.ts';

export interface EvalQuestionInput {
  id?: string;
  question: string;
  expectedAnswer?: string;
  expectedDocIds?: string[];
  expectedChunkIds?: string[];
  category?: string;
}

export interface EvalRunConfig {
  name: string;
  topK: number;
  similarityThreshold: number;
  useHybridRerank: boolean;
  questionIds?: string[];
}

export interface QuestionEvalResult {
  questionId: string;
  question: string;
  expectedAnswer: string | null;
  generatedAnswer: string;
  retrievedChunkIds: string[];
  retrievedDocIds: string[];
  expectedDocIds: string[];
  expectedChunkIds: string[];
  // Reference-based retrieval metrics (null if no ground-truth docs/chunks were tagged)
  precisionAtK: number | null;
  recallAtK: number | null;
  mrr: number | null;
  // Automated LLM judge metrics (evaluated against retrieved context & question)
  faithfulness: number | null;
  answerRelevance: number | null;
  contextRelevance: number | null;
  unsupportedClaimRate: number | null;
  judgeReasoning: string | null;
  // Exact measured latencies
  embeddingLatencyMs: number;
  retrievalLatencyMs: number;
  generationLatencyMs: number;
  totalLatencyMs: number;
  avgSimilarity: number;
}

export function computeRetrievalMetrics(params: {
  retrievedChunkIds: string[];
  retrievedDocIds: string[];
  expectedChunkIds: string[];
  expectedDocIds: string[];
  k: number;
}): { precisionAtK: number | null; recallAtK: number | null; mrr: number | null } {
  const useChunkLevel = params.expectedChunkIds.length > 0;
  const useDocLevel = !useChunkLevel && params.expectedDocIds.length > 0;

  if (!useChunkLevel && !useDocLevel) {
    return { precisionAtK: null, recallAtK: null, mrr: null };
  }

  const expectedSet = new Set(useChunkLevel ? params.expectedChunkIds : params.expectedDocIds);
  const retrievedList = (useChunkLevel ? params.retrievedChunkIds : params.retrievedDocIds).slice(
    0,
    params.k
  );

  if (retrievedList.length === 0) {
    return { precisionAtK: 0, recallAtK: 0, mrr: 0 };
  }

  let hits = 0;
  let firstRank: number | null = null;
  const seenExpected = new Set<string>();

  retrievedList.forEach((id, idx) => {
    if (expectedSet.has(id)) {
      hits++;
      seenExpected.add(id);
      if (firstRank === null) {
        firstRank = idx + 1;
      }
    }
  });

  const precisionAtK = Number((hits / retrievedList.length).toFixed(4));
  const recallAtK = Number((seenExpected.size / expectedSet.size).toFixed(4));
  const mrr = firstRank !== null ? Number((1 / firstRank).toFixed(4)) : 0;

  return { precisionAtK, recallAtK, mrr };
}

async function evaluateAnswerWithLlmJudge(params: {
  model: string;
  question: string;
  expectedAnswer: string | null;
  generatedAnswer: string;
  contextText: string;
}): Promise<{
  faithfulness: number;
  answerRelevance: number;
  contextRelevance: number;
  unsupportedClaimRate: number;
  reasoning: string;
}> {
  const judgePrompt = `Evaluate the following RAG pipeline output strictly on the evidence below.
Score each metric from 0.0 to 1.0:
- faithfulness: fraction of claims in Generated Answer directly supported by Retrieved Context.
- answerRelevance: how directly and completely Generated Answer addresses the Question (also considering Expected Reference Answer if provided).
- contextRelevance: how useful and relevant the Retrieved Context is for answering the Question.
- unsupportedClaimRate: fraction of claims in Generated Answer that are NOT supported by Retrieved Context (0.0 means fully grounded, 1.0 means completely ungrounded).

Question: ${params.question}
${params.expectedAnswer ? `Expected Reference Answer: ${params.expectedAnswer}` : 'Expected Reference Answer: None provided'}

Retrieved Context:
<context>
${params.contextText.slice(0, 6000)}
</context>

Generated Answer:
<answer>
${params.generatedAnswer.slice(0, 3000)}
</answer>`;

  const { data } = await generateStructuredJson<{
    faithfulness: number;
    answerRelevance: number;
    contextRelevance: number;
    unsupportedClaimRate: number;
    reasoning: string;
  }>({
    model: params.model,
    input: judgePrompt,
    systemInstruction:
      'You are an objective RAG evaluation judge. Return strictly calibrated decimal scores between 0.0 and 1.0.',
    schema: {
      type: 'object',
      properties: {
        faithfulness: { type: 'number' },
        answerRelevance: { type: 'number' },
        contextRelevance: { type: 'number' },
        unsupportedClaimRate: { type: 'number' },
        reasoning: { type: 'string' },
      },
      required: [
        'faithfulness',
        'answerRelevance',
        'contextRelevance',
        'unsupportedClaimRate',
        'reasoning',
      ],
    },
  });

  const clamp = (v: number) => Number(Math.max(0, Math.min(1, Number(v) || 0)).toFixed(4));
  return {
    faithfulness: clamp(data.faithfulness),
    answerRelevance: clamp(data.answerRelevance),
    contextRelevance: clamp(data.contextRelevance),
    unsupportedClaimRate: clamp(data.unsupportedClaimRate),
    reasoning: data.reasoning || 'Evaluated against retrieved context.',
  };
}

export async function runRagEvaluation(config: EvalRunConfig) {
  const settings = getStoredSettings();
  let questions = db
    .prepare('SELECT * FROM eval_questions ORDER BY created_at ASC')
    .all() as Array<{
    id: string;
    question: string;
    expected_answer: string | null;
    expected_doc_ids_json: string;
    expected_chunk_ids_json: string;
    category: string;
  }>;

  if (config.questionIds && config.questionIds.length > 0) {
    const idSet = new Set(config.questionIds);
    questions = questions.filter((q) => idSet.has(q.id));
  }

  if (questions.length === 0) {
    throw new Error('No evaluation questions available. Add at least one test question first.');
  }

  const results: QuestionEvalResult[] = [];

  for (const q of questions) {
    const expectedDocIds = JSON.parse(q.expected_doc_ids_json || '[]') as string[];
    const expectedChunkIds = JSON.parse(q.expected_chunk_ids_json || '[]') as string[];

    const totalStart = performance.now();
    const retrieval = await retrieveRelevantChunks({
      query: q.question,
      topK: config.topK,
      similarityThreshold: config.similarityThreshold,
      useHybridRerank: config.useHybridRerank,
    });

    const contextBlock = prepareRagContext(retrieval.results);
    let generatedAnswer = '';
    let generationLatencyMs = 0;

    if (retrieval.results.length === 0) {
      generatedAnswer =
        'Insufficient context retrieved from the indexed documents at the current similarity threshold.';
    } else {
      const prompt = buildRagPrompt({
        query: q.question,
        contextBlock,
        history: [],
        mode: 'qa',
      });
      const genRes = await generateWithGemini({
        model: settings.generationModel,
        input: prompt,
        systemInstruction: DOCUMIND_SYSTEM_PROMPT,
        thinkingLevel: 'low',
      });
      generatedAnswer = genRes.text;
      generationLatencyMs = genRes.latencyMs;
    }

    const totalLatencyMs = Math.round(performance.now() - totalStart);
    const retrievedChunkIds = retrieval.results.map((r) => r.chunkId);
    const retrievedDocIds = retrieval.results.map((r) => r.documentId);

    const retrievalMetrics = computeRetrievalMetrics({
      retrievedChunkIds,
      retrievedDocIds,
      expectedChunkIds,
      expectedDocIds,
      k: config.topK,
    });

    let judgeScores = {
      faithfulness: null as number | null,
      answerRelevance: null as number | null,
      contextRelevance: null as number | null,
      unsupportedClaimRate: null as number | null,
      reasoning: null as string | null,
    };

    if (retrieval.results.length > 0) {
      try {
        const judged = await evaluateAnswerWithLlmJudge({
          model: settings.generationModel,
          question: q.question,
          expectedAnswer: q.expected_answer,
          generatedAnswer,
          contextText: contextBlock,
        });
        judgeScores = judged;
      } catch (err) {
        judgeScores.reasoning = err instanceof Error ? err.message : 'Judge scoring unavailable.';
      }
    }

    const avgSimilarity = retrieval.results.length
      ? Number(
          (
            retrieval.results.reduce((acc, r) => acc + r.similarityScore, 0) /
            retrieval.results.length
          ).toFixed(4)
        )
      : 0;

    results.push({
      questionId: q.id,
      question: q.question,
      expectedAnswer: q.expected_answer,
      generatedAnswer,
      retrievedChunkIds,
      retrievedDocIds,
      expectedDocIds,
      expectedChunkIds,
      precisionAtK: retrievalMetrics.precisionAtK,
      recallAtK: retrievalMetrics.recallAtK,
      mrr: retrievalMetrics.mrr,
      faithfulness: judgeScores.faithfulness,
      answerRelevance: judgeScores.answerRelevance,
      contextRelevance: judgeScores.contextRelevance,
      unsupportedClaimRate: judgeScores.unsupportedClaimRate,
      judgeReasoning: judgeScores.reasoning,
      embeddingLatencyMs: retrieval.embeddingLatencyMs,
      retrievalLatencyMs: retrieval.retrievalLatencyMs,
      generationLatencyMs,
      totalLatencyMs,
      avgSimilarity,
    });
  }

  const avgOf = (vals: Array<number | null>): number | null => {
    const valid = vals.filter((v): v is number => v !== null);
    if (valid.length === 0) return null;
    return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(4));
  };

  const summary = {
    questionCount: results.length,
    referenceQuestionCount: results.filter((r) => r.precisionAtK !== null).length,
    avgPrecisionAtK: avgOf(results.map((r) => r.precisionAtK)),
    avgRecallAtK: avgOf(results.map((r) => r.recallAtK)),
    avgMrr: avgOf(results.map((r) => r.mrr)),
    avgFaithfulness: avgOf(results.map((r) => r.faithfulness)),
    avgAnswerRelevance: avgOf(results.map((r) => r.answerRelevance)),
    avgContextRelevance: avgOf(results.map((r) => r.contextRelevance)),
    avgUnsupportedClaimRate: avgOf(results.map((r) => r.unsupportedClaimRate)),
    avgEmbeddingLatencyMs: Math.round(avgOf(results.map((r) => r.embeddingLatencyMs)) ?? 0),
    avgRetrievalLatencyMs: Math.round(avgOf(results.map((r) => r.retrievalLatencyMs)) ?? 0),
    avgGenerationLatencyMs: Math.round(avgOf(results.map((r) => r.generationLatencyMs)) ?? 0),
    avgTotalLatencyMs: Math.round(avgOf(results.map((r) => r.totalLatencyMs)) ?? 0),
  };

  const runId = `eval_${crypto.randomUUID().slice(0, 12)}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    'INSERT INTO eval_runs (id, name, config_json, summary_json, results_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(runId, config.name, JSON.stringify(config), JSON.stringify(summary), JSON.stringify(results), createdAt);

  logTelemetry({
    id: `tel_${crypto.randomUUID().slice(0, 12)}`,
    eventType: 'evaluation_run',
    model: settings.generationModel,
    embeddingLatencyMs: summary.avgEmbeddingLatencyMs,
    retrievalLatencyMs: summary.avgRetrievalLatencyMs,
    generationLatencyMs: summary.avgGenerationLatencyMs,
    totalLatencyMs: summary.avgTotalLatencyMs,
    topK: config.topK,
    resultCount: results.length,
    metadata: { runId, name: config.name },
  });

  return {
    id: runId,
    name: config.name,
    config,
    summary,
    results,
    createdAt,
  };
}
