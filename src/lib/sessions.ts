import { ApiError } from "@/lib/api";

export type SessionStatus = "scheduled" | "active" | "ended";

export interface SessionData {
  id: string;
  mentor_id: string;
  student_id: string | null;
  status: SessionStatus;
  start_time: string;
  mentor_email: string | null;
  student_email: string | null;
}

function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ||
    "http://127.0.0.1:8000"
  );
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: string };
    if (typeof data.detail === "string") {
      return data.detail;
    }
  } catch {
    // Fallback to HTTP status text
  }
  return response.statusText || `HTTP ${response.status}`;
}

export function extractSessionId(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/session\/([0-9a-fA-F-]{36})/);
  if (match) {
    return match[1];
  }
  return trimmed;
}

export async function createSession(
  accessToken: string,
  startTimeIso?: string
): Promise<SessionData> {
  const body = startTimeIso ? { start_time: startTimeIso } : {};
  const response = await fetch(`${getApiBaseUrl()}/api/sessions/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as SessionData;
}

export async function joinSession(
  accessToken: string,
  sessionId: string
): Promise<SessionData> {
  const response = await fetch(`${getApiBaseUrl()}/api/sessions/join`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ session_id: sessionId }),
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as SessionData;
}

export async function endSession(
  accessToken: string,
  sessionId: string
): Promise<SessionData> {
  const response = await fetch(`${getApiBaseUrl()}/api/sessions/end`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ session_id: sessionId }),
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as SessionData;
}

export async function getSession(
  accessToken: string,
  sessionId: string
): Promise<SessionData> {
  const response = await fetch(`${getApiBaseUrl()}/api/sessions/${sessionId}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as SessionData;
}

export async function listMySessions(
  accessToken: string
): Promise<SessionData[]> {
  const response = await fetch(`${getApiBaseUrl()}/api/sessions`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  return (await response.json()) as SessionData[];
}
