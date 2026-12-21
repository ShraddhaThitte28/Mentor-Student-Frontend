"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionStatus } from "@/lib/sessions";
import { getValidAccessToken } from "@/lib/supabase";
import {
  buildVideoSignalingWsUrl,
  formatMediaError,
  getRtcConfiguration,
} from "@/lib/webrtc";

interface VideoCallPanelProps {
  sessionId: string;
  sessionStatus: SessionStatus;
  accessToken: string;
  userRole: "mentor" | "student";
  onSessionEnded?: () => void;
}

type CallStatus =
  | "idle"
  | "connecting"
  | "waiting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "ended";

interface SignalingMessage {
  type?: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  from_email?: string;
  from_role?: string;
  detail?: string;
}

function getCallIntentKey(sessionId: string): string {
  return `video_call_active:${sessionId}`;
}

export default function VideoCallPanel({
  sessionId,
  sessionStatus,
  accessToken,
  userRole,
  onSessionEnded,
}: VideoCallPanelProps) {
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [inCall, setInCall] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [remotePeerLabel, setRemotePeerLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const activeCallRef = useRef<boolean>(false);
  const startingRef = useRef<boolean>(false);
  const callGenRef = useRef<number>(0);
  const accessTokenRef = useRef<string>(accessToken);
  const createAndSendOfferRef = useRef<(iceRestart?: boolean) => Promise<void>>(
    async () => {}
  );

  // Perfect Negotiation state refs
  const makingOfferRef = useRef<boolean>(false);
  const ignoreOfferRef = useRef<boolean>(false);
  const isSettingRemoteAnswerPendingRef = useRef<boolean>(false);
  const polite = userRole === "student";

  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);

  const displayStatus: CallStatus =
    sessionStatus === "ended" ? "ended" : callStatus;

  const persistCallIntent = useCallback(
    (active: boolean) => {
      try {
        const key = getCallIntentKey(sessionId);
        if (active) {
          window.sessionStorage.setItem(key, "1");
        } else {
          window.sessionStorage.removeItem(key);
        }
      } catch {
        // Ignore storage errors in restricted contexts
      }
    },
    [sessionId]
  );

  // Ensure local and remote <video> elements receive their streams after mounting
  useEffect(() => {
    if (!inCall) {
      return;
    }
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {
        // Autoplay may be deferred until user interaction in strict browsers
      });
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.play().catch(() => {
        // Autoplay may be deferred until user interaction in strict browsers
      });
    }
  }, [inCall]);

  const closePeerConnection = useCallback(() => {
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    isSettingRemoteAnswerPendingRef.current = false;
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    if (remoteStreamRef.current) {
      for (const track of remoteStreamRef.current.getTracks()) {
        track.stop();
      }
      remoteStreamRef.current = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    setRemotePeerLabel(null);
  }, []);

  const cleanupCall = useCallback(
    (sendHangup: boolean, clearIntent: boolean) => {
      // Advance call generation immediately so any in-flight/stale events are ignored
      callGenRef.current += 1;
      activeCallRef.current = false;
      startingRef.current = false;
      retryAttemptRef.current = 0;
      if (clearIntent) {
        persistCallIntent(false);
      }
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const activeSocket = wsRef.current;
      wsRef.current = null;
      if (activeSocket) {
        activeSocket.onopen = null;
        activeSocket.onmessage = null;
        activeSocket.onclose = null;
        activeSocket.onerror = null;
        if (sendHangup && activeSocket.readyState === WebSocket.OPEN) {
          try {
            activeSocket.send(JSON.stringify({ type: "hangup" }));
          } catch {
            // Ignore send errors during teardown
          }
          // Give the browser a brief moment to flush the hangup frame before closing
          setTimeout(() => {
            try {
              activeSocket.close();
            } catch {
              // Ignore close errors
            }
          }, 120);
        } else {
          activeSocket.close();
        }
      }

      closePeerConnection();

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          track.stop();
        }
        localStreamRef.current = null;
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }

      setInCall(false);
      setMicMuted(false);
      setCameraOff(false);
      setCallStatus("idle");
    },
    [closePeerConnection, persistCallIntent]
  );

  const ensurePeerConnection = useCallback(
    (onIceRestartOffer: () => void): RTCPeerConnection => {
      if (pcRef.current) {
        return pcRef.current;
      }

      const pc = new RTCPeerConnection(getRtcConfiguration());
      pcRef.current = pc;

      // Attach local audio & video tracks
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        const ws = wsRef.current;
        if (event.candidate && ws?.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "ice-candidate",
              candidate: event.candidate.toJSON(),
            })
          );
        }
      };

      pc.ontrack = (event) => {
        let stream = event.streams[0];
        if (!stream) {
          if (!remoteStreamRef.current) {
            remoteStreamRef.current = new MediaStream();
          }
          remoteStreamRef.current.addTrack(event.track);
          stream = remoteStreamRef.current;
        } else {
          remoteStreamRef.current = stream;
        }

        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
          remoteVideoRef.current.play().catch(() => {
            // Ignore deferred autoplay error
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          setCallStatus("connected");
          setError(null);
        } else if (state === "connecting") {
          setCallStatus("connecting");
        } else if (state === "disconnected") {
          setCallStatus("reconnecting");
        } else if (state === "failed") {
          if (
            userRole === "mentor" &&
            wsRef.current?.readyState === WebSocket.OPEN &&
            pc.signalingState === "stable"
          ) {
            setCallStatus("reconnecting");
            onIceRestartOffer();
          } else {
            setCallStatus("disconnected");
            setError(
              "Peer-to-peer connection failed. Restrictive networks/firewalls may block STUN-only WebRTC."
            );
          }
        }
      };

      return pc;
    },
    [userRole]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription || !pc.remoteDescription.type) {
      return;
    }
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates from superseded offers
      }
    }
  }, []);

  const createAndSendOffer = useCallback(
    async (iceRestart = false) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || makingOfferRef.current) {
        return;
      }
      const pc = ensurePeerConnection(() => {
        void createAndSendOfferRef.current(true);
      });
      // Avoid sending duplicate/overlapping offers while negotiation is already in flight
      if (!iceRestart && pc.signalingState !== "stable") {
        return;
      }
      try {
        makingOfferRef.current = true;
        const offer = await pc.createOffer(
          iceRestart ? { iceRestart: true } : undefined
        );
        if (pc.signalingState !== "stable" && !iceRestart) {
          return;
        }
        await pc.setLocalDescription(offer);
        if (
          pc.localDescription?.sdp &&
          wsRef.current === ws &&
          ws.readyState === WebSocket.OPEN
        ) {
          ws.send(
            JSON.stringify({ type: "offer", sdp: pc.localDescription.sdp })
          );
        }
      } finally {
        makingOfferRef.current = false;
      }
    },
    [ensurePeerConnection]
  );

  useEffect(() => {
    createAndSendOfferRef.current = createAndSendOffer;
  }, [createAndSendOffer]);

  const startCall = useCallback(
    async (isAutoRejoin = false) => {
      if (
        sessionStatus === "ended" ||
        activeCallRef.current ||
        startingRef.current
      ) {
        return;
      }
      const gen = ++callGenRef.current;
      startingRef.current = true;
      activeCallRef.current = true;
      setError(null);
      setCallStatus(isAutoRejoin ? "reconnecting" : "connecting");

      if (!navigator.mediaDevices?.getUserMedia) {
        activeCallRef.current = false;
        startingRef.current = false;
        setCallStatus("idle");
        setError("Your browser does not support camera/microphone access.");
        return;
      }

      try {
        // Request media permissions only on explicit start or restoring a previously active call
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });

        // Guard against unmount/cleanup completing while getUserMedia prompt was pending
        if (!activeCallRef.current || callGenRef.current !== gen) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        localStreamRef.current = stream;
        persistCallIntent(true);
        // Setting inCall=true mounts the <video> element; the useEffect above attaches srcObject
        setInCall(true);
        retryAttemptRef.current = 0;
        setMicMuted(false);
        setCameraOff(false);
        startingRef.current = false;

        const openSignalingSocket = async () => {
          if (!activeCallRef.current || callGenRef.current !== gen) {
            return;
          }
          let freshToken = accessTokenRef.current;
          try {
            const maybeFresh = await getValidAccessToken(false);
            if (maybeFresh) {
              freshToken = maybeFresh;
            }
          } catch {
            // Proceed with latest prop token; server will reject cleanly if expired
          }
          if (!activeCallRef.current || callGenRef.current !== gen) {
            return;
          }

          const ws = new WebSocket(
            buildVideoSignalingWsUrl(sessionId, freshToken)
          );
          wsRef.current = ws;

          ws.onopen = () => {
            if (
              !activeCallRef.current ||
              callGenRef.current !== gen ||
              wsRef.current !== ws
            ) {
              ws.close();
              return;
            }
            retryAttemptRef.current = 0;
            setCallStatus(isAutoRejoin ? "reconnecting" : "waiting");
            setError(null);
            ws.send(JSON.stringify({ type: "ready" }));
          };

          ws.onmessage = async (event) => {
            if (
              !activeCallRef.current ||
              callGenRef.current !== gen ||
              wsRef.current !== ws
            ) {
              return;
            }
            try {
              const msg = JSON.parse(String(event.data)) as SignalingMessage;
              if (msg.type === "session-ended") {
                cleanupCall(false, true);
                onSessionEnded?.();
                return;
              }
              if (msg.type === "error") {
                setError(msg.detail || "Signaling error");
                return;
              }

              if (msg.type === "peer-joined" || msg.type === "peer-ready") {
                if (msg.from_email) {
                  setRemotePeerLabel(
                    `${msg.from_email} (${msg.from_role || "peer"})`
                  );
                }
                const pc = pcRef.current;
                const isStable = !pc || pc.signalingState === "stable";
                if (userRole === "mentor") {
                  // Mentor deterministically initiates offer ONLY when stable and idle
                  if (
                    isStable &&
                    !makingOfferRef.current &&
                    pc?.connectionState !== "connected"
                  ) {
                    await createAndSendOffer(false);
                  }
                } else if (
                  msg.type === "peer-joined" &&
                  pc?.connectionState !== "connected" &&
                  wsRef.current === ws &&
                  ws.readyState === WebSocket.OPEN
                ) {
                  // When Mentor refreshes while Student is already waiting, reply once with "ready"
                  // so the refreshed Mentor receives peer-ready and sends a fresh offer (no loop).
                  ws.send(JSON.stringify({ type: "ready" }));
                }
                return;
              }

              if (msg.type === "offer" && msg.sdp) {
                if (msg.from_email) {
                  setRemotePeerLabel(
                    `${msg.from_email} (${msg.from_role || "peer"})`
                  );
                }
                const pc = ensurePeerConnection(() => {
                  void createAndSendOffer(true);
                });
                const readyForOffer =
                  !makingOfferRef.current &&
                  (pc.signalingState === "stable" ||
                    isSettingRemoteAnswerPendingRef.current);
                const offerCollision = !readyForOffer;

                ignoreOfferRef.current = !polite && offerCollision;
                if (ignoreOfferRef.current) {
                  return;
                }

                if (offerCollision && pc.signalingState === "have-local-offer") {
                  await Promise.all([
                    pc.setLocalDescription({ type: "rollback" }),
                    pc.setRemoteDescription({ type: "offer", sdp: msg.sdp }),
                  ]);
                } else {
                  await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
                }

                await flushPendingIce(pc);

                if (pc.signalingState !== "have-remote-offer") {
                  return;
                }
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (
                  pc.localDescription?.sdp &&
                  wsRef.current === ws &&
                  ws.readyState === WebSocket.OPEN
                ) {
                  ws.send(
                    JSON.stringify({
                      type: "answer",
                      sdp: pc.localDescription.sdp,
                    })
                  );
                }
                return;
              }

              if (msg.type === "answer" && msg.sdp) {
                const pc = pcRef.current;
                // Ignore duplicate, stale, or out-of-order answers unless expecting one
                if (!pc || pc.signalingState !== "have-local-offer") {
                  return;
                }
                isSettingRemoteAnswerPendingRef.current = true;
                try {
                  await pc.setRemoteDescription({
                    type: "answer",
                    sdp: msg.sdp,
                  });
                } finally {
                  isSettingRemoteAnswerPendingRef.current = false;
                }
                await flushPendingIce(pc);
                return;
              }

              if (msg.type === "ice-candidate" && msg.candidate) {
                if (ignoreOfferRef.current) {
                  return;
                }
                const pc = ensurePeerConnection(() => {
                  void createAndSendOffer(true);
                });
                if (pc.remoteDescription && pc.remoteDescription.type) {
                  try {
                    await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
                  } catch {
                    // Ignore stale candidates from an earlier negotiation
                  }
                } else {
                  pendingIceRef.current.push(msg.candidate);
                }
                return;
              }

              if (msg.type === "peer-left") {
                closePeerConnection();
                setCallStatus("waiting");
              }
            } catch (err) {
              if (!ignoreOfferRef.current) {
                setError(
                  err instanceof Error
                    ? err.message
                    : "WebRTC signaling handling failed."
                );
              }
            }
          };

          ws.onclose = (event) => {
            const isCurrent = wsRef.current === ws;
            if (isCurrent) {
              wsRef.current = null;
            }
            if (
              !activeCallRef.current ||
              callGenRef.current !== gen ||
              !isCurrent
            ) {
              return;
            }
            if (event.code >= 4400 && event.code <= 4404) {
              if (
                event.code === 4403 &&
                event.reason.toLowerCase().includes("ended")
              ) {
                cleanupCall(false, true);
                onSessionEnded?.();
                return;
              }
              setError(event.reason || "Video signaling rejected.");
              cleanupCall(false, false);
              return;
            }
            setCallStatus("reconnecting");
            retryAttemptRef.current += 1;
            const delayMs = Math.min(
              1000 * 2 ** (retryAttemptRef.current - 1),
              10000
            );
            reconnectTimerRef.current = setTimeout(() => {
              void openSignalingSocket();
            }, delayMs);
          };

          ws.onerror = () => {
            // onclose handles reconnect
          };
        };

        await openSignalingSocket();
      } catch (err) {
        cleanupCall(false, !isAutoRejoin);
        setError(
          isAutoRejoin
            ? `Could not automatically restore your camera/microphone. Click Start / Join Call to rejoin. (${formatMediaError(err)})`
            : formatMediaError(err)
        );
      }
    },
    [
      cleanupCall,
      closePeerConnection,
      createAndSendOffer,
      ensurePeerConnection,
      flushPendingIce,
      onSessionEnded,
      persistCallIntent,
      polite,
      sessionId,
      sessionStatus,
      userRole,
    ]
  );

  // Clean up media tracks & connections on unmount/tab close without sending hangup
  // or clearing auto-rejoin intent (ordinary refresh must not end the other peer's call).
  useEffect(() => {
    const handleBeforeUnload = () => {
      cleanupCall(false, false);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      cleanupCall(false, false);
    };
  }, [cleanupCall]);

  // Clear auto-rejoin intent and tear down when the session ends
  useEffect(() => {
    if (sessionStatus === "ended") {
      persistCallIntent(false);
      if (wsRef.current || localStreamRef.current) {
        cleanupCall(false, true);
      }
    }
  }, [sessionStatus, cleanupCall, persistCallIntent]);

  // Automatically rejoin the video call after a page refresh if the user was previously in the call
  useEffect(() => {
    if (sessionStatus === "ended") {
      return;
    }
    let shouldAutoRejoin = false;
    try {
      shouldAutoRejoin =
        window.sessionStorage.getItem(getCallIntentKey(sessionId)) === "1";
    } catch {
      shouldAutoRejoin = false;
    }
    if (!shouldAutoRejoin) {
      return;
    }
    const timer = setTimeout(() => {
      void startCall(true);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [sessionId, sessionStatus, startCall]);

  function handleToggleMic() {
    if (!localStreamRef.current) {
      return;
    }
    const nextMuted = !micMuted;
    for (const track of localStreamRef.current.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setMicMuted(nextMuted);
  }

  function handleToggleCamera() {
    if (!localStreamRef.current) {
      return;
    }
    const nextOff = !cameraOff;
    for (const track of localStreamRef.current.getVideoTracks()) {
      track.enabled = !nextOff;
    }
    setCameraOff(nextOff);
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            1-on-1 Video Call (WebRTC)
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
              displayStatus === "connected"
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                : displayStatus === "waiting" ||
                    displayStatus === "connecting" ||
                    displayStatus === "reconnecting"
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                  : displayStatus === "disconnected"
                    ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                    : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            {displayStatus}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!inCall ? (
            <button
              type="button"
              disabled={sessionStatus === "ended"}
              onClick={() => void startCall(false)}
              className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              Start / Join Call
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleToggleMic}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  micMuted
                    ? "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                }`}
              >
                {micMuted ? "Unmute Mic" : "Mute Mic"}
              </button>
              <button
                type="button"
                onClick={handleToggleCamera}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  cameraOff
                    ? "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                }`}
              >
                {cameraOff ? "Camera On" : "Camera Off"}
              </button>
              <button
                type="button"
                onClick={() => cleanupCall(true, true)}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-red-700"
              >
                Leave Call
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      {inCall ? (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="relative aspect-video overflow-hidden rounded-lg bg-zinc-950">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full -scale-x-100 object-cover"
            />
            <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">
              You ({userRole}){micMuted ? " • Muted" : ""}
              {cameraOff ? " • Camera Off" : ""}
            </span>
          </div>
          <div className="relative aspect-video overflow-hidden rounded-lg bg-zinc-950">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />
            <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">
              {remotePeerLabel ?? "Waiting for other participant..."}
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          {sessionStatus === "ended"
            ? "This session has ended. Video calling is disabled."
            : "Click Start / Join Call to enable your camera and microphone and connect peer-to-peer."}
        </p>
      )}
    </section>
  );
}
