function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ||
    "http://127.0.0.1:8000"
  );
}

export function buildVideoSignalingWsUrl(
  sessionId: string,
  accessToken: string
): string {
  const apiBase = getApiBaseUrl();
  const wsBase = apiBase.startsWith("https://")
    ? apiBase.replace("https://", "wss://")
    : apiBase.replace("http://", "ws://");
  return `${wsBase}/ws/video/${encodeURIComponent(
    sessionId
  )}?token=${encodeURIComponent(accessToken)}`;
}

export function getRtcConfiguration(): RTCConfiguration {
  const raw =
    process.env.NEXT_PUBLIC_WEBRTC_STUN_URLS?.trim() ||
    "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302";
  const urls = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    iceServers: urls.map((url) => ({ urls: url })),
  };
}

export function formatMediaError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      return "Camera or microphone permission was denied. Please allow access in your browser settings and try again.";
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return "No camera or microphone was found on this device.";
    }
    if (err.name === "NotReadableError" || err.name === "TrackStartError") {
      return "Your camera or microphone is currently in use by another application.";
    }
    if (err.name === "OverconstrainedError") {
      return "Your camera or microphone does not support the requested media settings.";
    }
  }
  return err instanceof Error
    ? err.message
    : "Unable to access camera and microphone.";
}
