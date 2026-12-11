export type ConnectionState = "online" | "weak" | "offline";

export interface NetworkSettings {
  state: ConnectionState;
  /** Percent of packets dropped, 0 to 80. Offline always drops everything. */
  packetLoss: number;
  /** Delay before a packet leaves the device, in milliseconds (0 to 5000). */
  delayMs: number;
}

export const PACKET_LOSS_MAX = 80;
export const DELAY_MAX_MS = 5000;

export const DEFAULT_NETWORK: NetworkSettings = { state: "online", packetLoss: 0, delayMs: 200 };

export type NetworkPresetId = "healthy" | "weak" | "storm" | "offline";

export interface NetworkPreset {
  id: NetworkPresetId;
  label: string;
  settings: NetworkSettings;
}

export const NETWORK_PRESETS: readonly NetworkPreset[] = [
  {
    id: "healthy",
    label: "Healthy · 0% Loss",
    settings: { state: "online", packetLoss: 0, delayMs: 150 },
  },
  {
    id: "weak",
    label: "Weak · 30% Loss",
    settings: { state: "weak", packetLoss: 30, delayMs: 1500 },
  },
  {
    id: "storm",
    label: "Storm - 60% Loss",
    settings: { state: "weak", packetLoss: 60, delayMs: 3000 },
  },
  {
    id: "offline",
    label: "Offline",
    settings: { state: "offline", packetLoss: 80, delayMs: 0 },
  },
];

export type TelemetryEventKind = "DROPPED" | "RETRY" | "SENT" | "FAILED";

export interface TelemetryEvent {
  id: string;
  timestamp: number;
  kind: TelemetryEventKind;
  reportId?: string;
  location?: string;
  attempt?: number;
  latencyMs?: number;
  packetLoss?: number;
  message: string;
}

export const TELEMETRY_MAX_EVENTS = 50;

/** Switching the connection state resets the sliders to that state's defaults. */
export function applyConnectionState(
  prev: NetworkSettings,
  state: ConnectionState,
): NetworkSettings {
  switch (state) {
    case "online":
      return { state, packetLoss: 0, delayMs: 200 };
    case "weak":
      return { state, packetLoss: 40, delayMs: 1500 };
    case "offline":
      return { state, packetLoss: prev.packetLoss, delayMs: prev.delayMs };
  }
}

/** Toggles offline mode while preserving the user's configured latency and packet-loss sliders. */
export function toggleOffline(prev: NetworkSettings, offline: boolean): NetworkSettings {
  if (offline) {
    return { ...prev, state: "offline" };
  }
  const nextState: ConnectionState = prev.packetLoss > 0 || prev.delayMs >= 1000 ? "weak" : "online";
  return { ...prev, state: nextState };
}

export function isOffline(settings: NetworkSettings): boolean {
  return settings.state === "offline";
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** The loss actually applied: 100% while offline, otherwise the slider value. */
export function effectivePacketLoss(settings: NetworkSettings): number {
  if (settings.state === "offline") return 100;
  return clamp(settings.packetLoss, 0, PACKET_LOSS_MAX);
}

/** `roll` is a random number in [0, 1). */
export function isPacketDropped(lossPercent: number, roll: number): boolean {
  return roll * 100 < lossPercent;
}

export const MAX_AUTO_RETRIES = 5;

/** Exponential backoff with 0-25% jitter (base 1000ms, capped at 16000ms). */
export function computeBackoffDelayMs(attempt: number, jitterRoll: number = 0): number {
  const baseMs = 1000;
  const capMs = 16_000;
  const exp = Math.min(capMs, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
  const jitter = Math.round(exp * 0.25 * clamp(jitterRoll, 0, 1));
  return exp + jitter;
}

export function matchesPreset(settings: NetworkSettings, preset: NetworkPreset): boolean {
  if (preset.settings.state === "offline") {
    return settings.state === "offline";
  }
  return (
    settings.state !== "offline" &&
    settings.packetLoss === preset.settings.packetLoss &&
    settings.delayMs === preset.settings.delayMs
  );
}
