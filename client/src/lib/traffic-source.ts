const STORAGE_KEY = "traffic_source_v1";

/**
 * Per-tab analytics context captured once at session start: landing referrer,
 * utm_source, and an anonymous random session ID (no cookies, no fingerprinting).
 */
export type TrafficParams = {
  referrer: string;
  utmSource: string;
  sessionId: string;
};

function createSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getTrafficParams(): TrafficParams {
  if (typeof window === "undefined") {
    return { referrer: "", utmSource: "", sessionId: "" };
  }

  const stored = window.sessionStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Partial<TrafficParams>;
      if (parsed.sessionId) {
        return {
          referrer: parsed.referrer || "",
          utmSource: parsed.utmSource || "",
          sessionId: parsed.sessionId,
        };
      }
    } catch {
      // fall through and recompute
    }
  }

  const params = new URLSearchParams(window.location.search);
  const trafficParams: TrafficParams = {
    referrer: document.referrer || "",
    utmSource: params.get("utm_source") || "",
    sessionId: createSessionId(),
  };

  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(trafficParams));
  return trafficParams;
}
