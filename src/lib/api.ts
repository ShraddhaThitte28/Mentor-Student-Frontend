export type UserRole = "mentor" | "student";

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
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

export async function syncProfile(
  accessToken: string,
  role: UserRole
): Promise<UserProfile> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/sync-profile`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ role }),
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as UserProfile;
}

export async function getMyProfile(accessToken: string): Promise<UserProfile> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }

  return (await response.json()) as UserProfile;
}

export async function checkRoleEndpoint(
  accessToken: string,
  endpoint: "mentor-only" | "student-only"
): Promise<{ ok: boolean; status: number; message: string }> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/${endpoint}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      message: await parseErrorDetail(response),
    };
  }

  const data = (await response.json()) as { message?: string };
  return {
    ok: true,
    status: response.status,
    message: data.message ?? "Allowed",
  };
}
