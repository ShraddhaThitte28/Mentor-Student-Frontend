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
import { getSupabaseClient } from "@/lib/supabase";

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
        const supabase = getSupabaseClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.access_token) {
          router.replace("/login");
          return;
        }

        const token = session.access_token;
        const loadedProfile = await getMyProfile(token);
        if (!active) {
          return;
        }
        setAccessToken(token);
        setProfile(loadedProfile);

        try {
          const loadedSession = await getSession(token, sessionId);
          if (active) {
            setSessionData(loadedSession);
          }
        } catch (err) {
          if (
            active &&
            err instanceof ApiError &&
            err.status === 403 &&
            loadedProfile.role === "student"
          ) {
            setCanJoinViaLink(true);
          } else if (active) {
            setError(
              err instanceof Error ? err.message : "Unable to load session."
            );
          }
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to verify account."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router, sessionId]);

  async function handleJoin() {
    if (!accessToken || !sessionId) {
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      const joined = await joinSession(accessToken, sessionId);
      setSessionData(joined);
      setCanJoinViaLink(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join session.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEndSession() {
    if (!accessToken || !sessionData) {
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      const updated = await endSession(accessToken, sessionData.id);
      setSessionData(updated);
    } catch (err) {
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
    setSessionData((prev) => (prev ? { ...prev, status: "ended" } : prev));
  }, []);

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
                    {actionBusy ? "Ending..." : "End Session"}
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
