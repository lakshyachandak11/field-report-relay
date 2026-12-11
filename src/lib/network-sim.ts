export type ConnectionState = "online" | "weak" | "offline";

export interface NetworkSettings {
  state: ConnectionState;
  /** Percent of packets dropped, 0 to 80. Offline always drops everything. */
  packetLoss: number;
  /** Delay before a packet leaves the device, in milliseconds. */
  delayMs: number;
}

export const PACKET_LOSS_MAX = 80;
export const DELAY_MAX_MS = 3000;

export const DEFAULT_NETWORK: NetworkSettings = { state: "online", packetLoss: 0, delayMs: 200 };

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
