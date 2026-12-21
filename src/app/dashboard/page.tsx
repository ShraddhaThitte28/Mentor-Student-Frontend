"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import {
  ApiError,
  checkRoleEndpoint,
  getMyProfile,
  type UserProfile,
} from "@/lib/api";
import {
  createSession,
  extractSessionId,
  joinSession,
  listMySessions,
  type SessionData,
} from "@/lib/sessions";
import {
  getSupabaseClient,
  getValidAccessToken,
  runWithFreshToken,
} from "@/lib/supabase";

function formatLocalTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sessionEndedNotice, setSessionEndedNotice] = useState(false);
  const [roleCheckOutput, setRoleCheckOutput] = useState<string | null>(null);

  // Mentor create-session state
  const [startTimeInput, setStartTimeInput] = useState("");
  const [sessionActionBusy, setSessionActionBusy] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Student join-session state
  const [joinInput, setJoinInput] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSessionAndProfile() {
      try {
        const token = await getValidAccessToken(false);
        if (!token) {
          router.replace("/login");
          return;
        }

        const [loadedProfile, loadedSessions] = await runWithFreshToken(
          (freshToken) =>
            Promise.all([
              getMyProfile(freshToken),
              listMySessions(freshToken),
            ])
        );

        if (active) {
          setProfile(loadedProfile);
          setSessions(loadedSessions);
          if (new URLSearchParams(window.location.search).get("ended") === "1") {
            setSessionEndedNotice(true);
            window.history.replaceState({}, "", "/dashboard");
          }
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load profile."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSessionAndProfile();

    let unsubscribeAuth: (() => void) | undefined;
    try {
      const supabase = getSupabaseClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (!active) return;
        if (event === "SIGNED_OUT") {
          router.replace("/login");
        }
      });
      unsubscribeAuth = () => subscription.unsubscribe();
    } catch {
      // Handled by loadSessionAndProfile error state
    }

    function handleOnline() {
      getValidAccessToken(false)
        .then((fresh) => {
          if (active && fresh) {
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
  }, [router]);

  async function handleLogout() {
    try {
      const supabase = getSupabaseClient();
      await supabase.auth.signOut();
    } finally {
      router.push("/login");
    }
  }

  async function handleTestRoleRoute(endpoint: "mentor-only" | "student-only") {
    setRoleCheckOutput("Testing...");
    try {
      const result = await runWithFreshToken((token) =>
        checkRoleEndpoint(token, endpoint)
      );
      setRoleCheckOutput(
        `GET /api/auth/${endpoint} -> HTTP ${result.status} (${
          result.ok ? "ALLOWED" : "BLOCKED"
        }): ${result.message}`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setRoleCheckOutput(
        err instanceof Error ? err.message : "Role check failed."
      );
    }
  }

  async function handleCreateSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSessionError(null);
    setSessionActionBusy(true);
    try {
      const startTimeIso = startTimeInput
        ? new Date(startTimeInput).toISOString()
        : undefined;
      const created = await runWithFreshToken((token) =>
        createSession(token, startTimeIso)
      );
      setSessions((prev) => [created, ...prev]);
      setStartTimeInput("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setSessionError(
        err instanceof Error ? err.message : "Failed to create session."
      );
    } finally {
      setSessionActionBusy(false);
    }
  }

  async function handleJoinSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sessionId = extractSessionId(joinInput);
    if (!sessionId) {
      setSessionError("Please enter a valid session ID or session link.");
      return;
    }
    setSessionError(null);
    setSessionActionBusy(true);
    try {
      const joined = await runWithFreshToken((token) =>
        joinSession(token, sessionId)
      );
      router.push(`/session/${joined.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setSessionError(
        err instanceof Error ? err.message : "Failed to join session."
      );
    } finally {
      setSessionActionBusy(false);
    }
  }

  async function handleCopyLink(sessionId: string) {
    const url = `${window.location.origin}/session/${sessionId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(sessionId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
        Loading your account...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-10 dark:bg-zinc-950">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
                Dashboard
              </h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                1-on-1 Mentor–Student Platform
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Log Out
            </button>
          </div>

          {sessionEndedNotice && (
            <div className="mt-6 flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
              <span>
                The mentoring session has ended for everyone.
              </span>
              <button
                type="button"
                onClick={() => setSessionEndedNotice(false)}
                className="rounded px-2 py-0.5 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              <p>{error}</p>
              <Link
                href="/login"
                className="mt-2 inline-block font-medium underline"
              >
                Return to Login
              </Link>
            </div>
          )}

          {profile && (
            <div className="mt-6 space-y-6">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    Signed in as
                  </span>
                  <span className="rounded-full bg-blue-100 px-3 py-0.5 text-xs font-semibold uppercase tracking-wide text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    {profile.role}
                  </span>
                </div>
                <p className="mt-2 text-base font-medium text-zinc-900 dark:text-zinc-100">
                  {profile.email}
                </p>
                <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  User ID: {profile.id}
                </p>
              </div>

              {/* Day 3-5: Mentor Create Session OR Student Join Session */}
              {profile.role === "mentor" ? (
                <section className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Schedule a 1-on-1 Session
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                    Create a new mentoring session and share the generated link
                    with your student.
                  </p>
                  <form
                    onSubmit={handleCreateSession}
                    className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
                  >
                    <div className="flex-1">
                      <label
                        htmlFor="start-time"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Start Time (optional — defaults to now)
                      </label>
                      <input
                        id="start-time"
                        type="datetime-local"
                        value={startTimeInput}
                        onChange={(e) => setStartTimeInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={sessionActionBusy}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
                    >
                      {sessionActionBusy ? "Creating..." : "Create Session"}
                    </button>
                  </form>
                  {sessionError && (
                    <p className="mt-3 text-sm text-red-600 dark:text-red-400">
                      {sessionError}
                    </p>
                  )}
                </section>
              ) : (
                <section className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Join a 1-on-1 Session
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                    Paste the Session ID or full session link shared by your
                    mentor.
                  </p>
                  <form
                    onSubmit={handleJoinSession}
                    className="mt-4 flex flex-col gap-3 sm:flex-row"
                  >
                    <input
                      type="text"
                      required
                      value={joinInput}
                      onChange={(e) => setJoinInput(e.target.value)}
                      placeholder="Session ID or http://localhost:3001/session/..."
                      className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-blue-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                    <button
                      type="submit"
                      disabled={sessionActionBusy}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
                    >
                      {sessionActionBusy ? "Joining..." : "Join Session"}
                    </button>
                  </form>
                  {sessionError && (
                    <p className="mt-3 text-sm text-red-600 dark:text-red-400">
                      {sessionError}
                    </p>
                  )}
                </section>
              )}

              {/* Day 3-5: My Sessions List */}
              <section className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  My Sessions
                </h2>
                {sessions.length === 0 ? (
                  <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                    No sessions yet.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                    {sessions.map((s) => (
                      <li
                        key={s.id}
                        className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300">
                              {s.id}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                                s.status === "active"
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                  : s.status === "scheduled"
                                    ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                                    : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                              }`}
                            >
                              {s.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                            Start: {formatLocalTime(s.start_time)} •{" "}
                            {profile.role === "mentor"
                              ? `Student: ${s.student_email ?? "Waiting for student"}`
                              : `Mentor: ${s.mentor_email ?? s.mentor_id}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {profile.role === "mentor" && s.status !== "ended" && (
                            <button
                              type="button"
                              onClick={() => handleCopyLink(s.id)}
                              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            >
                              {copiedId === s.id ? "Copied!" : "Copy Link"}
                            </button>
                          )}
                          <Link
                            href={`/session/${s.id}`}
                            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                          >
                            Open
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Day 2-3: Role-Protected Route Verification */}
              <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Verify Role-Protected FastAPI Routes
                </h2>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Your role is verified on the backend from PostgreSQL. The
                  route matching your role returns HTTP 200; the other returns
                  HTTP 403.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => handleTestRoleRoute("mentor-only")}
                    className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                  >
                    Test Mentor-Only Route
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTestRoleRoute("student-only")}
                    className="rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                  >
                    Test Student-Only Route
                  </button>
                </div>
                {roleCheckOutput && (
                  <p className="mt-3 rounded bg-zinc-100 px-3 py-2 font-mono text-xs text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                    {roleCheckOutput}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
