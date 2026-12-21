import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api";

let cachedClient: SupabaseClient | null = null;

// Refresh proactively 60 seconds before JWT expiry
const EXPIRY_BUFFER_MS = 60_000;

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  return Boolean(url && key && !url.includes("<") && !key.includes("<"));
}

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url || !publishableKey || publishableKey.includes("<")) {
    throw new Error(
      "Supabase is not configured. Create frontend/.env.local with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }

  cachedClient = createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}

function isNetworkFailure(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|fetch/i.test(
    msg
  );
}

/**
 * Return a non-expired Supabase access token, refreshing via the refresh token
 * when missing, expired, expiring within 60s, or explicitly forced.
 */
export async function getValidAccessToken(
  forceRefresh = false
): Promise<string | null> {
  const supabase = getSupabaseClient();
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session) {
    return null;
  }

  const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
  const needsRefresh =
    forceRefresh ||
    !session.access_token ||
    !expiresAtMs ||
    expiresAtMs <= Date.now() + EXPIRY_BUFFER_MS;

  if (!needsRefresh) {
    return session.access_token;
  }

  const { data: refreshed, error: refreshError } =
    await supabase.auth.refreshSession();

  if (refreshError) {
    if (isNetworkFailure(refreshError)) {
      throw new Error(
        "Network connection unavailable. Please check your internet connection and try again."
      );
    }
    // Refresh token is invalid or revoked; clear stale local session
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return null;
  }

  if (!refreshed.session?.access_token) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return null;
  }

  return refreshed.session.access_token;
}

/**
 * Execute an authenticated backend API call using a fresh token, automatically
 * refreshing and retrying once if the backend returns HTTP 401.
 */
export async function runWithFreshToken<T>(
  operation: (accessToken: string) => Promise<T>,
  onTokenRefreshed?: (newToken: string) => void
): Promise<T> {
  const token = await getValidAccessToken(false);
  if (!token) {
    throw new ApiError(401, "Session expired. Please log in again.");
  }

  try {
    return await operation(token);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      const freshToken = await getValidAccessToken(true);
      if (!freshToken) {
        throw new ApiError(401, "Session expired. Please log in again.");
      }
      onTokenRefreshed?.(freshToken);
      return await operation(freshToken);
    }
    throw err;
  }
}
