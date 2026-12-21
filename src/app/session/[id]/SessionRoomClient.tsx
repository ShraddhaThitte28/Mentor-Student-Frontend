"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import SessionChatPanel from "@/components/SessionChatPanel";
import VideoCallPanel from "@/components/VideoCallPanel";
import { ApiError, getMyProfile, type UserProfile } from "@/lib/api";
import {
  endSession,
  getSession,
  joinSession,
  type SessionData,
} from "@/lib/sessions";
import {
  getSupabaseClient,
  getValidAccessToken,
  runWithFreshToken,
} from "@/lib/supabase";

const CollaborativeCodeEditor = dynamic(
  () => import("@/components/CollaborativeCodeEditor"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[500px] items-center justify-center rounded-xl border border-zinc-800 bg-[#1e1e1e] text-sm text-zinc-400">
        Loading collaborative code editor...
      </div>
    ),
  }
);

function formatLocalTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

export default function SessionRoomClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const sessionId = typeof params?.id === "string" ? params.id : "";

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [canJoinViaLink, setCanJoinViaLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!sessionId) {
        setError("Missing session ID.");
        setLoading(false);
        return;
      }

      try {
        const initialToken = await getValidAccessToken(false);
        if (!initialToken) {
          router.replace("/login");
          return;
        }

        let token = initialToken;
        const loadedProfile = await runWithFreshToken(
          (freshToken) => {
            token = freshToken;
            return getMyProfile(freshToken);
          },
          (refreshedToken) => {
            token = refreshedToken;
          }
        );
        if (!active) {
          return;
        }
        setAccessToken(token);
        setProfile(loadedProfile);

        try {
          const loadedSession = await runWithFreshToken(
            (freshToken) => getSession(freshToken, sessionId),
            (refreshedToken) => {
              if (active) setAccessToken(refreshedToken);
            }
          );
          if (active) {
            setSessionData(loadedSession);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            router.replace("/login");
            return;
          }
          if (
            active &&
            err instanceof ApiError &&
            err.status === 403 &&
            loadedProfile.role === "student"
          ) {
            setCanJoinViaLink(true);
          } else if (active) {
            const msg =
              err instanceof Error ? err.message : "Unable to load session.";
            setError(
              /failed to fetch|networkerror/i.test(msg)
                ? "Network connection interrupted. Please check your internet connection and refresh if needed."
                : msg
            );
          }
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        if (active) {
          const msg =
            err instanceof Error ? err.message : "Unable to verify account.";
          setError(
            /failed to fetch|networkerror/i.test(msg)
              ? "Network connection interrupted. Please check your internet connection and refresh if needed."
              : msg
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    load();

    let unsubscribeAuth: (() => void) | undefined;
    try {
      const supabase = getSupabaseClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === "SIGNED_OUT") {
          setAccessToken(null);
          router.replace("/login");
          return;
        }
        if (
          (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") &&
          session?.access_token
        ) {
          setAccessToken(session.access_token);
        }
      });
      unsubscribeAuth = () => subscription.unsubscribe();
    } catch {
      // Handled in load()
    }

    function handleOnline() {
      getValidAccessToken(false)
        .then((fresh) => {
          if (active && fresh) {
            setAccessToken(fresh);
            setError(null);
          }
        })
        .catch(() => {
          // Non-fatal
        });
    }

    window.addEventListener("online", handleOnline);
    return () => {
      active = false;
      unsubscribeAuth?.();
      window.removeEventListener("online", handleOnline);
    };
  }, [router, sessionId]);

  async function handleJoin() {
    if (!sessionId) {
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      const joined = await runWithFreshToken(
        (token) => joinSession(token, sessionId),
        (newToken) => setAccessToken(newToken)
      );
      setSessionData(joined);
      setCanJoinViaLink(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to join session.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEndSession() {
    if (!sessionData) {
      return;
    }
    if (
      !window.confirm(
        "End this mentoring session for everyone? Both you and the student will be disconnected and redirected to the dashboard."
      )
    ) {
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      const updated = await runWithFreshToken(
        (token) => endSession(token, sessionData.id),
        (newToken) => setAccessToken(newToken)
      );
      try {
        window.sessionStorage.removeItem(`video_call_active:${sessionData.id}`);
      } catch {
        // Ignore storage errors
      }
      setSessionData(updated);
      router.replace("/dashboard?ended=1");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to end session.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const handleRemoteSessionEnded = useCallback(() => {
    try {
      if (sessionId) {
        window.sessionStorage.removeItem(`video_call_active:${sessionId}`);
      }
    } catch {
      // Ignore storage errors
    }
    setSessionData((prev) => (prev ? { ...prev, status: "ended" } : prev));
    router.replace("/dashboard?ended=1");
  }, [router, sessionId]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
        Loading session...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-8 dark:bg-zinc-950">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Session Header & Details */}
        <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                1-on-1 Mentoring Session
              </p>
              <h1 className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
                Collaborative Workspace
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sessionData && sessionData.status !== "ended" && (
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="rounded-lg border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {copied ? "Link Copied!" : "Copy Session Link"}
                </button>
              )}
              {sessionData &&
                profile?.role === "mentor" &&
                profile.id === sessionData.mentor_id &&
                sessionData.status !== "ended" && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleEndSession}
                    className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    {actionBusy ? "Ending..." : "End Session for Everyone"}
                  </button>
                )}
              <Link
                href="/dashboard"
                className="rounded-lg border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Back to Dashboard
              </Link>
            </div>
          </div>

          {canJoinViaLink && !sessionData && (
            <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50 p-5 dark:border-blue-900 dark:bg-blue-950/40">
              <p className="text-sm text-blue-900 dark:text-blue-200">
                You have opened a 1-on-1 session link. Click below to join as
                the student for this session and unlock the shared code editor.
              </p>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleJoin}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {actionBusy ? "Joining..." : "Join Session"}
              </button>
            </div>
          )}

          {error && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          {sessionData && (
            <div className="mt-5 grid grid-cols-1 gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-950">
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Status</span>
                <div className="mt-1">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                      sessionData.status === "active"
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        : sessionData.status === "scheduled"
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                          : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    }`}
                  >
                    {sessionData.status}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">
                  Start Time
                </span>
                <p className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">
                  {formatLocalTime(sessionData.start_time)}
                </p>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Mentor</span>
                <p className="mt-1 truncate font-medium text-zinc-900 dark:text-zinc-100">
                  {sessionData.mentor_email ?? sessionData.mentor_id}
                </p>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">
                  Student
                </span>
                <p className="mt-1 truncate font-medium text-zinc-900 dark:text-zinc-100">
                  {sessionData.student_email ??
                    (sessionData.student_id || "Waiting for student")}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Day 9-11: 1-on-1 WebRTC Video Call Panel */}
        {sessionData && profile && accessToken && (
          <VideoCallPanel
            sessionId={sessionData.id}
            sessionStatus={sessionData.status}
            accessToken={accessToken}
            userRole={profile.role}
            onSessionEnded={handleRemoteSessionEnded}
          />
        )}

        {/* Day 5-7 Collaborative Code Editor + Day 8-9 Session Chat */}
        {sessionData && profile && accessToken && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              {sessionData.status === "ended" ? (
                <div className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  This mentoring session has ended. Real-time collaborative
                  editing is closed.
                </div>
              ) : (
                <CollaborativeCodeEditor
                  sessionId={sessionData.id}
                  accessToken={accessToken}
                  userEmail={profile.email}
                  userRole={profile.role}
                />
              )}
            </div>
            <div className="lg:col-span-1">
              <SessionChatPanel
                sessionId={sessionData.id}
                sessionStatus={sessionData.status}
                accessToken={accessToken}
                currentUserId={profile.id}
                onSessionEnded={handleRemoteSessionEnded}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
