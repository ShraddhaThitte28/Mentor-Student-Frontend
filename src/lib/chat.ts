import { ApiError } from "@/lib/api";

export interface ChatMessage {
  id: string;
  session_id: string;
  sender_id: string | null;
  sender_email: string | null;
  sender_role: string | null;
  message: string;
  timestamp: string;
  kind?: "chat" | "system";
}

function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ||
    "http://127.0.0.1:8000"
  );
}

export function buildChatWsUrl(sessionId: string, accessToken: string): string {
  const apiBase = getApiBaseUrl();
  const wsBase = apiBase.startsWith("https://")
    ? apiBase.replace("https://", "wss://")
    : apiBase.replace("http://", "ws://");
  return `${wsBase}/ws/session/${encodeURIComponent(
    sessionId
  )}?token=${encodeURIComponent(accessToken)}`;
}

export async function getSessionMessages(
  accessToken: string,
  sessionId: string
): Promise<ChatMessage[]> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    let detail = response.statusText || `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // Ignore parse error
    }
    throw new ApiError(response.status, detail);
  }

  const rows = (await response.json()) as ChatMessage[];
  return rows.map((row) => ({ ...row, kind: "chat" }));
}
