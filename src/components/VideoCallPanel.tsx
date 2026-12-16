"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionStatus } from "@/lib/sessions";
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
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const activeCallRef = useRef<boolean>(false);

  const displayStatus: CallStatus =
    sessionStatus === "ended" ? "ended" : callStatus;

  const closePeerConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    setRemotePeerLabel(null);
  }, []);

  const cleanupCall = useCallback(
    (sendHangup: boolean) => {
      activeCallRef.current = false;
      retryAttemptRef.current = 0;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      if (sendHangup && wsRef.current?.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: "hangup" }));
        } catch {
          // Ignore send errors during teardown
        }
      }

      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
        wsRef.current = null;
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
    [closePeerConnection]
  );

  // Clean up media tracks & connections on unmount, tab close, or when session ends
  useEffect(() => {
    const handleBeforeUnload = () => {
      cleanupCall(true);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      cleanupCall(true);
    };
  }, [cleanupCall]);

  useEffect(() => {
    if (sessionStatus === "ended" && (wsRef.current || localStreamRef.current)) {
      cleanupCall(false);
    }
  }, [sessionStatus, cleanupCall]);

  function ensurePeerConnection(): RTCPeerConnection {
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
      if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "ice-candidate",
            candidate: event.candidate.toJSON(),
          })
        );
      }
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteVideoRef.current && remoteStream) {
        remoteVideoRef.current.srcObject = remoteStream;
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
        setCallStatus("disconnected");
        setError(
          "Peer-to-peer connection failed. Restrictive networks/firewalls may block STUN-only WebRTC."
        );
      }
    };

    return pc;
  }

  async function flushPendingIce(pc: RTCPeerConnection) {
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }

  async function createAndSendOffer() {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return;
    }
    const pc = ensurePeerConnection();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (offer.sdp) {
      ws.send(JSON.stringify({ type: "offer", sdp: offer.sdp }));
    }
  }

  async function handleStartCall() {
    if (sessionStatus === "ended") {
      return;
    }
    setError(null);
    setCallStatus("connecting");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCallStatus("idle");
      setError("Your browser does not support camera/microphone access.");
      return;
    }

    try {
      // Request media permissions ONLY when user explicitly starts/joins the call
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setInCall(true);
      activeCallRef.current = true;
      retryAttemptRef.current = 0;
      setMicMuted(false);
      setCameraOff(false);

      const openSignalingSocket = () => {
        if (!activeCallRef.current) {
          return;
        }
        const ws = new WebSocket(
          buildVideoSignalingWsUrl(sessionId, accessToken)
        );
        wsRef.current = ws;

        ws.onopen = () => {
          if (!activeCallRef.current) {
            ws.close();
            return;
          }
          retryAttemptRef.current = 0;
          setCallStatus("waiting");
          setError(null);
          ws.send(JSON.stringify({ type: "ready" }));
        };

        ws.onmessage = async (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as SignalingMessage;
            if (msg.type === "session-ended") {
              cleanupCall(false);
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
              // Mentor deterministically initiates the SDP offer to prevent glare
              if (userRole === "mentor") {
                await createAndSendOffer();
              }
              return;
            }

            if (msg.type === "offer" && msg.sdp) {
              if (msg.from_email) {
                setRemotePeerLabel(
                  `${msg.from_email} (${msg.from_role || "peer"})`
                );
              }
              const pc = ensurePeerConnection();
              await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
              await flushPendingIce(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (answer.sdp && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "answer", sdp: answer.sdp }));
              }
              return;
            }

            if (msg.type === "answer" && msg.sdp) {
              const pc = pcRef.current;
              if (pc) {
                await pc.setRemoteDescription({ type: "answer", sdp: msg.sdp });
                await flushPendingIce(pc);
              }
              return;
            }

            if (msg.type === "ice-candidate" && msg.candidate) {
              const pc = ensurePeerConnection();
              if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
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
            setError(
              err instanceof Error
                ? err.message
                : "WebRTC signaling handling failed."
            );
          }
        };

        ws.onclose = (event) => {
          if (!activeCallRef.current) {
            return;
          }
          if (event.code >= 4400 && event.code <= 4404) {
            if (
              event.code === 4403 &&
              event.reason.toLowerCase().includes("ended")
            ) {
              cleanupCall(false);
              onSessionEnded?.();
              return;
            }
            setError(event.reason || "Video signaling rejected.");
            cleanupCall(false);
            return;
          }
          if (wsRef.current === ws) {
            setCallStatus("reconnecting");
            retryAttemptRef.current += 1;
            const delayMs = Math.min(
              1000 * 2 ** (retryAttemptRef.current - 1),
              10000
            );
            reconnectTimerRef.current = setTimeout(
              openSignalingSocket,
              delayMs
            );
          }
        };
      };

      openSignalingSocket();
    } catch (err) {
      cleanupCall(false);
      setError(formatMediaError(err));
    }
  }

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
              onClick={handleStartCall}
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
                onClick={() => cleanupCall(true)}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-red-700"
              >
                End Call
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
          <div className="relative overflow-hidden rounded-lg bg-zinc-950 aspect-video">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover"
            />
            <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">
              You ({userRole}){micMuted ? " • Muted" : ""}
              {cameraOff ? " • Camera Off" : ""}
            </span>
          </div>
          <div className="relative overflow-hidden rounded-lg bg-zinc-950 aspect-video">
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
