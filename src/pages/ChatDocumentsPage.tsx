import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileSearch,
  MessageSquarePlus,
  Send,
  Trash2,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { GeminiSetupNotice } from '../components/StatusText';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type {
  ChatMessage,
  ConversationSummary,
  VerifiedCitation,
} from '../types/index';
import { formatDateTime } from '../utils/format';

type TaskMode = 'qa' | 'summarize' | 'extract_points' | 'explain' | 'compare';

export function ChatDocumentsPage() {
  const { documents, settings, capabilities, openSourceInspector } = useApp();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [mode, setMode] = useState<TaskMode>('qa');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = async () => {
    try {
      const res = await api.getConversations();
      setConversations(res.conversations);
    } catch {
      // Ignore quietly
    }
  };

  useEffect(() => {
    void loadConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleSelectConversation = async (convId: string) => {
    setError(null);
    try {
      const res = await api.getConversation(convId);
      setActiveConvId(convId);
      setMessages(res.messages);
      setSelectedDocIds(res.conversation.documentIds ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversation.');
    }
  };

  const handleNewConversation = () => {
    setActiveConvId(undefined);
    setMessages([]);
    setStreamingText('');
    setError(null);
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await api.deleteConversation(convId);
      if (activeConvId === convId) handleNewConversation();
      await loadConversations();
    } catch {
      // Ignore
    }
  };

  const toggleDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleSend = async (customPrompt?: string, customMode?: TaskMode) => {
    const queryText = (customPrompt ?? input).trim();
    const activeMode = customMode ?? mode;
    if (!queryText || sending) return;

    setSending(true);
    setError(null);
    if (!customPrompt) setInput('');

    const tempUserMsg: ChatMessage = {
      id: `tmp_u_${Date.now()}`,
      role: 'user',
      content: queryText,
      citations: [],
      retrievedChunks: [],
      metrics: {},
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setStreamingText('');

    try {
      if (settings?.streamResponses !== false) {
        let streamedAccum = '';
        await api.chatStream(
          {
            query: queryText,
            conversationId: activeConvId,
            documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
            mode: activeMode,
          },
          {
            onRetrieval: (payload) => {
              setActiveConvId(payload.conversationId);
            },
            onDelta: (delta) => {
              streamedAccum += delta;
              setStreamingText(streamedAccum);
            },
            onComplete: (result) => {
              setActiveConvId(result.conversationId);
              setStreamingText('');
              const assistantMsg: ChatMessage = {
                id: result.messageId,
                role: 'assistant',
                content: result.answer,
                citations: result.citations,
                retrievedChunks: result.retrievedChunks,
                metrics: result.metrics,
                createdAt: new Date().toISOString(),
              };
              setMessages((prev) => [...prev, assistantMsg]);
              void loadConversations();
            },
            onError: (errMsg) => {
              setError(errMsg);
              setStreamingText('');
            },
          }
        );
      } else {
        const result = await api.chatNonStreaming({
          query: queryText,
          conversationId: activeConvId,
          documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
          mode: activeMode,
        });
        setActiveConvId(result.conversationId);
        const assistantMsg: ChatMessage = {
          id: result.messageId,
          role: 'assistant',
          content: result.answer,
          citations: result.citations,
          retrievedChunks: result.retrievedChunks,
          metrics: result.metrics,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
        await loadConversations();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat request failed.');
      setStreamingText('');
    } finally {
      setSending(false);
    }
  };

  const inspectCitation = (cit: VerifiedCitation, relatedAnswer: string) => {
    openSourceInspector({
      documentId: cit.documentId,
      documentName: cit.documentName,
      pageNumber: cit.pageNumber,
      chunkId: cit.chunkId,
      similarityScore: cit.similarityScore,
      excerpt: cit.excerpt,
      relatedAnswer,
    });
  };

  const indexedDocs = documents.filter((d) => d.vectorCount > 0 || d.status === 'indexed');

  return (
    <div className="space-y-4">
      <GeminiSetupNotice configured={capabilities?.geminiConfigured ?? false} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[680px]">
        {/* Left Conversation & Document Scope Panel */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Conversations
            </h3>
            <button
              type="button"
              onClick={handleNewConversation}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {conversations.length > 0 ? (
              conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                    activeConvId === conv.id
                      ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectConversation(conv.id)}
                    className="flex-1 text-left min-w-0"
                  >
                    <p className="font-medium truncate">{conv.title}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {conv.messageCount} msgs · {formatDateTime(conv.updatedAt)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConversation(conv.id)}
                    aria-label="Delete conversation"
                    className="p-1 opacity-60 hover:opacity-100 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 py-3">No saved conversations yet.</p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 flex-1 overflow-y-auto">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Document Scope
              </p>
              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Use All
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {selectedDocIds.length === 0
                ? 'Searching across all indexed documents'
                : `Restricted to ${selectedDocIds.length} document(s)`}
            </p>
            <div className="space-y-1.5">
              {indexedDocs.length > 0 ? (
                indexedDocs.map((doc) => (
                  <label
                    key={doc.id}
                    className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                  >
                    <input
                      type="checkbox"
                      checked={selectedDocIds.includes(doc.id)}
                      onChange={() => toggleDoc(doc.id)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span className="truncate">{doc.name}</span>
                  </label>
                ))
              ) : (
                <p className="text-xs text-slate-400 py-2">
                  No indexed documents available yet.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Main Chat Workspace */}
        <div className="lg:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          {/* Quick Task Modes Toolbar */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {[
                { id: 'qa', label: 'Ask Question' },
                { id: 'summarize', label: 'Summarize' },
                { id: 'extract_points', label: 'Extract Key Points' },
                { id: 'explain', label: 'Explain Concepts' },
                { id: 'compare', label: 'Compare Docs' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id as TaskMode)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === m.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewConversation}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Clear View
              </button>
            )}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5 max-h-[520px]">
            {messages.length === 0 && !streamingText && (
              <div className="py-12 text-center max-w-lg mx-auto space-y-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Ask Grounded Questions Across Your Documents
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Every answer is grounded strictly in retrieved vector passages with verified page citations. Click any citation below an answer to verify it in the Source Inspector.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {[
                    { label: 'Summarize uploaded documents', mode: 'summarize' as TaskMode },
                    { label: 'Extract the most important points', mode: 'extract_points' as TaskMode },
                    { label: 'Compare key differences across documents', mode: 'compare' as TaskMode },
                  ].map((prompt) => (
                    <button
                      key={prompt.label}
                      type="button"
                      disabled={indexedDocs.length === 0}
                      onClick={() => void handleSend(prompt.label, prompt.mode)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-xs text-slate-700 dark:text-slate-300 disabled:opacity-40"
                    >
                      {prompt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-3xl rounded-xl p-4 text-sm ${
                    msg.role === 'user'
                      ? 'bg-indigo-900 text-white dark:bg-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 w-full'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className="space-y-4">
                      <div className="prose prose-sm dark:prose-invert max-w-none prose-headings:font-display prose-headings:text-sm prose-headings:font-semibold prose-p:leading-relaxed">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>

                      {/* Telemetry & Copy Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {msg.metrics?.model ?? 'gemini-4-hydrogen'} · Retrieval {msg.metrics?.retrievalLatencyMs ?? 0} ms · Gen {msg.metrics?.generationLatencyMs ?? 0} ms · {msg.citations.length} sources
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-indigo-700"
                        >
                          {copiedId === msg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      {/* Interactive Source Citations */}
                      {msg.citations.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Retrieved Citations (click to inspect source passage)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {msg.citations.map((cit) => (
                              <button
                                key={cit.chunkId}
                                type="button"
                                onClick={() => inspectCitation(cit, msg.content)}
                                className="text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-500 transition-colors space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                                    [Source {cit.sourceIndex}]
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                    Page {cit.pageNumber} · {(cit.similarityScore * 100).toFixed(1)}%
                                  </span>
                                </div>
                                <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {cit.documentName}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                                  {cit.excerpt}
                                </p>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
                                  <FileSearch className="w-3 h-3" />
                                  <span>Inspect in Source Viewer</span>
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {streamingText && (
              <div className="max-w-3xl rounded-xl p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
                <div className="prose prose-sm dark:prose-invert max-w-none">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText}</ReactMarkdown>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-4 mb-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                indexedDocs.length === 0
                  ? 'Upload and index a document first to start chatting...'
                  : 'Ask a question grounded in your uploaded documents...'
              }
              disabled={sending}
              className="flex-1 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Generating...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
