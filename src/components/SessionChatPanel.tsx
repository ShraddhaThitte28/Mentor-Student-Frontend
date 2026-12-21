"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  buildChatWsUrl,
  getSessionMessages,
  type ChatMessage,
} from "@/lib/chat";
import type { SessionStatus } from "@/lib/sessions";

interface SessionChatPanelProps {
  sessionId: string;
  sessionStatus: SessionStatus;
  accessToken: string;
  currentUserId: string;
  onSessionEnded?: () => void;
}

type WsConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "read-only";

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function SessionChatPanel({
  sessionId,
  sessionStatus,
  accessToken,
  currentUserId,
  onSessionEnded,
}: SessionChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsState, setWsState] = useState<WsConnectionState>("connecting");
  const displayWsState: WsConnectionState =
    sessionStatus === "ended" ? "read-only" : wsState;
  const [draft, setDraft] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // 1. Load chronological message history on mount / session change
  useEffect(() => {
    let active = true;

    async function loadHistory() {
      setLoadingHistory(true);
      setError(null);
      try {
        const history = await getSessionMessages(accessToken, sessionId);
        if (active) {
          setMessages(history);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load chat history."
          );
        }
      } finally {
        if (active) {
          setLoadingHistory(false);
        }
      }
    }

    loadHistory();
    return () => {
      active = false;
    };
  }, [accessToken, sessionId]);

  // 2. Connect to FastAPI WebSocket with automatic reconnect (disabled if ended)
  useEffect(() => {
    if (sessionStatus === "ended") {
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    function connect() {
      if (cancelled) {
        return;
      }
      setWsState(retryAttempt === 0 ? "connecting" : "reconnecting");
      const ws = new WebSocket(buildChatWsUrl(sessionId, accessToken));
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled || wsRef.current !== ws) {
          ws.close();
          return;
        }
        const wasReconnect = retryAttempt > 0;
        retryAttempt = 0;
        setWsState("connected");
        setError(null);

        // Recover any messages sent while transiently disconnected
        if (wasReconnect) {
          getSessionMessages(accessToken, sessionId)
            .then((history) => {
              if (cancelled || wsRef.current !== ws) {
                return;
              }
              setMessages((prev) => {
                const seen = new Set(prev.map((m) => m.id));
                const missing = history.filter((m) => !seen.has(m.id));
                if (missing.length === 0) {
                  return prev;
                }
                return [...prev, ...missing].sort((a, b) =>
                  a.timestamp.localeCompare(b.timestamp)
                );
              });
            })
            .catch(() => {
              // Non-fatal; user can still continue live chat
            });
        }
      };

      ws.onmessage = (event) => {
        if (cancelled || wsRef.current !== ws) {
          return;
        }
        try {
          const payload = JSON.parse(String(event.data)) as {
            type?: string;
            id?: string;
            session_id?: string;
            sender_id?: string;
            sender_email?: string | null;
            sender_role?: string | null;
            message?: string;
            timestamp?: string;
            detail?: string;
          };

          if (payload.type === "session-ended") {
            setWsState("read-only");
            onSessionEnded?.();
            return;
          }

          if (payload.type === "error") {
            setError(payload.detail || "Chat error");
            return;
          }

          if (payload.type === "chat" && payload.id && payload.message) {
            const incoming: ChatMessage = {
              id: payload.id,
              session_id: payload.session_id || sessionId,
              sender_id: payload.sender_id || null,
              sender_email: payload.sender_email ?? null,
              sender_role: payload.sender_role ?? null,
              message: payload.message,
              timestamp: payload.timestamp || new Date().toISOString(),
              kind: "chat",
            };
            setMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
            );
          } else if (payload.type === "system" && payload.message) {
            const sysMsg: ChatMessage = {
              id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              session_id: sessionId,
              sender_id: null,
              sender_email: null,
              sender_role: null,
              message: payload.message,
              timestamp: payload.timestamp || new Date().toISOString(),
              kind: "system",
            };
            setMessages((prev) => [...prev, sysMsg]);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = (event) => {
        const isCurrentSocket = wsRef.current === ws;
        if (isCurrentSocket) {
          wsRef.current = null;
        }
        if (cancelled || !isCurrentSocket) {
          return;
        }
        // Do not auto-reconnect on permanent auth/session close codes (4400-4404)
        if (event.code >= 4400 && event.code <= 4404) {
          if (event.code === 4403 && event.reason.toLowerCase().includes("ended")) {
            setWsState("read-only");
            onSessionEnded?.();
            return;
          }
          setWsState("disconnected");
          if (event.reason) {
            setError(event.reason);
          }
          return;
        }
        setWsState("reconnecting");
        retryAttempt += 1;
        const delayMs = Math.min(1000 * 2 ** (retryAttempt - 1), 10000);
        reconnectTimer = setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      const activeSocket = wsRef.current;
      wsRef.current = null;
      if (activeSocket) {
        activeSocket.close();
      }
    };
  }, [accessToken, sessionId, sessionStatus, onSessionEnded]);

  // Auto-scroll to newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = draft.trim();
    if (!clean) {
      return;
    }
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setWsState((prev) => (prev === "connected" ? "reconnecting" : prev));
      setError("Chat is not connected yet.");
      return;
    }
    try {
      ws.send(JSON.stringify({ type: "chat", message: clean }));
      setDraft("");
      setError(null);
    } catch {
      setWsState("reconnecting");
      setError("Unable to send message. Reconnecting to chat...");
    }
  }

  return (
    <div className="flex h-[560px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      {/* Chat Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Session Chat
        </h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
            displayWsState === "connected"
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
              : displayWsState === "read-only"
                ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                : displayWsState === "disconnected"
                  ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                  : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
          }`}
        >
          {displayWsState}
        </span>
      </div>

      {/* Messages List */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {loadingHistory ? (
          <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
            Loading chat history...
          </p>
        ) : messages.length === 0 ? (
          <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
            No messages yet. Start the conversation below.
          </p>
        ) : (
          messages.map((msg) => {
            if (msg.kind === "system") {
              return (
                <div
                  key={msg.id}
                  className="text-center text-[11px] italic text-zinc-500 dark:text-zinc-400"
                >
                  {msg.message} • {formatTime(msg.timestamp)}
                </div>
              );
            }

            const isMine = msg.sender_id === currentUserId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {isMine ? "You" : msg.sender_email ?? "Participant"}
                  </span>
                  {msg.sender_role && (
                    <span className="uppercase text-[10px]">
                      ({msg.sender_role})
                    </span>
                  )}
                  <span>{formatTime(msg.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${
                    isMine
                      ? "bg-blue-600 text-white"
                      : "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
                  }`}
                >
                  {msg.message}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error Banner */}
      {error && (
        <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Input Form */}
      {sessionStatus === "ended" ? (
        <div className="border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          Session ended — chat history is read-only.
        </div>
      ) : (
        <form
          onSubmit={handleSend}
          className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a message or snippet..."
            disabled={wsState !== "connected"}
            className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-600 focus:outline-none disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={wsState !== "connected" || !draft.trim()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      )}
    </div>
  );
}
