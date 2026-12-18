import { GoogleGenAI } from '@google/genai';
import type { ThinkingLevel } from '../config.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure GEMINI_API_KEY in Settings > Secrets to enable embeddings and Gemini generation.'
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

export async function generateWithGemini(params: {
  model: string;
  input: string;
  systemInstruction: string;
  thinkingLevel?: ThinkingLevel;
}): Promise<{ text: string; latencyMs: number; interactionId?: string }> {
  const ai = getGeminiClient();
  const started = performance.now();

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: params.model,
      input: params.input,
      system_instruction: params.systemInstruction,
      generation_config: params.thinkingLevel
        ? { thinking_level: params.thinkingLevel }
        : undefined,
      store: false,
    })
  );

  const latencyMs = Math.round(performance.now() - started);
  return {
    text: interaction.output_text ?? '',
    latencyMs,
    interactionId: interaction.id,
  };
}

export async function streamWithGemini(params: {
  model: string;
  input: string;
  systemInstruction: string;
  thinkingLevel?: ThinkingLevel;
  onDelta: (deltaText: string) => void;
}): Promise<{ text: string; latencyMs: number; interactionId?: string }> {
  const ai = getGeminiClient();
  const started = performance.now();

  const stream = await withRetry(() =>
    ai.interactions.create({
      model: params.model,
      input: params.input,
      system_instruction: params.systemInstruction,
      generation_config: params.thinkingLevel
        ? { thinking_level: params.thinkingLevel }
        : undefined,
      stream: true,
      store: false,
    })
  );

  let fullText = '';
  let interactionId: string | undefined;

  for await (const event of stream) {
    if (event.event_type === 'interaction.created' || event.event_type === 'interaction.completed') {
      interactionId = event.interaction?.id;
    } else if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
      fullText += event.delta.text;
      params.onDelta(event.delta.text);
    }
  }

  const latencyMs = Math.round(performance.now() - started);
  return {
    text: fullText,
    latencyMs,
    interactionId,
  };
}

export async function generateStructuredJson<T>(params: {
  model: string;
  input: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
}): Promise<{ data: T; latencyMs: number }> {
  const ai = getGeminiClient();
  const started = performance.now();

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: params.model,
      input: params.input,
      system_instruction: params.systemInstruction,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: params.schema,
      },
      store: false,
    })
  );

  const latencyMs = Math.round(performance.now() - started);
  const raw = interaction.output_text?.trim() || '{}';
  const data = JSON.parse(raw) as T;
  return { data, latencyMs };
}
