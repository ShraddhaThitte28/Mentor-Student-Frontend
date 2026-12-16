"use client";

import Editor from "@monaco-editor/react";
import type * as monacoEditor from "monaco-editor";
import { useEffect, useRef, useState } from "react";
import { MonacoBinding } from "y-monaco";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";

export type SupportedLanguage = "javascript" | "python";

interface Participant {
  clientId: number;
  name: string;
  role: string;
  color: string;
}

interface CollaborativeCodeEditorProps {
  sessionId: string;
  accessToken: string;
  userEmail: string;
  userRole: "mentor" | "student";
}

function getCollabWsUrl(): string {
  return (
    process.env.NEXT_PUBLIC_COLLAB_WS_URL?.trim().replace(/\/+$/, "") ||
    "ws://127.0.0.1:1234"
  );
}

export default function CollaborativeCodeEditor({
  sessionId,
  accessToken,
  userEmail,
  userRole,
}: CollaborativeCodeEditorProps) {
  const editorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(
    null
  );
  const providerRef = useRef<WebsocketProvider | null>(null);

  const [editorReady, setEditorReady] = useState(false);
  const [language, setLanguage] = useState<SupportedLanguage>("javascript");
  const [connectionStatus, setConnectionStatus] = useState<string>("connecting");
  const [participants, setParticipants] = useState<Participant[]>([]);

  function handleEditorDidMount(
    editor: monacoEditor.editor.IStandaloneCodeEditor
  ) {
    editorRef.current = editor;
    setEditorReady(true);
  }

  useEffect(() => {
    if (!editorReady || !editorRef.current || !sessionId || !accessToken) {
      return;
    }

    const editor = editorRef.current;
    const model = editor.getModel();
    if (!model) {
      return;
    }

    // 1. Create Yjs CRDT shared document isolated to this sessionId
    const ydoc = new Y.Doc();

    // 2. Connect to authorized y-websocket server with Supabase access token
    const provider = new WebsocketProvider(getCollabWsUrl(), sessionId, ydoc, {
      params: { token: accessToken },
    });
    providerRef.current = provider;

    const handleStatus = (event: { status: string }) => {
      setConnectionStatus(event.status);
    };
    provider.on("status", handleStatus);

    // 3. Publish awareness presence (email, role, cursor color)
    provider.awareness.setLocalStateField("user", {
      name: userEmail,
      role: userRole,
      color: userRole === "mentor" ? "#3b82f6" : "#f97316",
    });

    const handleAwarenessChange = () => {
      const next: Participant[] = [];
      provider.awareness.getStates().forEach((state, clientId) => {
        const user = state?.user as
          | { name?: string; role?: string; color?: string }
          | undefined;
        if (user?.name) {
          next.push({
            clientId,
            name: user.name,
            role: user.role || "participant",
            color: user.color || "#3b82f6",
          });
        }
      });
      setParticipants(next);
    };

    provider.awareness.on("change", handleAwarenessChange);
    handleAwarenessChange();

    // 4. Bind Y.Text("monaco") to Monaco Editor model + awareness cursors
    const ytext = ydoc.getText("monaco");
    const binding = new MonacoBinding(
      ytext,
      model,
      new Set([editor]),
      provider.awareness
    );

    return () => {
      provider.off("status", handleStatus);
      provider.awareness.off("change", handleAwarenessChange);
      binding.destroy();
      provider.destroy();
      ydoc.destroy();
      providerRef.current = null;
    };
  }, [editorReady, sessionId, accessToken, userEmail, userRole]);

  function handleReconnect() {
    providerRef.current?.connect();
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-[#1e1e1e] text-zinc-100 shadow-sm dark:border-zinc-800">
      {/* Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-700 bg-[#252526] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-zinc-100">
            Shared Code Editor
          </span>
          <span className="text-zinc-400">
            Status:{" "}
            <strong
              className={`capitalize ${
                connectionStatus === "connected"
                  ? "text-emerald-400"
                  : connectionStatus === "connecting"
                    ? "text-amber-300"
                    : "text-red-400"
              }`}
            >
              {connectionStatus}
            </strong>
          </span>
          <span className="text-zinc-400">
            Participants:{" "}
            <strong className="text-zinc-100">{participants.length}</strong>
          </span>
          {connectionStatus === "disconnected" && (
            <button
              type="button"
              onClick={handleReconnect}
              className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
            >
              Reconnect
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="collab-language" className="text-zinc-300">
            Language:
          </label>
          <select
            id="collab-language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
            className="rounded border border-zinc-600 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="javascript">JavaScript</option>
            <option value="python">Python</option>
          </select>
        </div>
      </div>

      {/* Active Participants Bar */}
      {participants.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-700 bg-[#2d2d2d] px-4 py-2 text-xs">
          {participants.map((p) => (
            <span
              key={p.clientId}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-200"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: p.color }}
              />
              <span>{p.name}</span>
              <span className="text-[10px] uppercase text-zinc-400">
                ({p.role})
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Monaco Container (min-w-0, min-h-0, overflow-hidden prevents ResizeObserver loops) */}
      <div className="relative h-[500px] min-h-0 min-w-0 overflow-hidden">
        <Editor
          height="100%"
          theme="vs-dark"
          language={language}
          onMount={handleEditorDidMount}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            automaticLayout: true,
          }}
        />
      </div>
    </div>
  );
}
