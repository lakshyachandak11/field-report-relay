import { describe, expect, it } from "vitest";

import {
  DEFAULT_NETWORK,
  DELAY_MAX_MS,
  NETWORK_PRESETS,
  PACKET_LOSS_MAX,
  applyConnectionState,
  effectivePacketLoss,
  isPacketDropped,
  toggleOffline,
  type NetworkSettings,
} from "@/lib/network-sim";

describe("simulated network defaults", () => {
  it("starts online with 0% packet loss and 200ms delay", () => {
    expect(DEFAULT_NETWORK).toEqual({ state: "online", packetLoss: 0, delayMs: 200 });
    expect(
      applyConnectionState({ state: "weak", packetLoss: 70, delayMs: 2900 }, "online"),
    ).toEqual({ state: "online", packetLoss: 0, delayMs: 200 });
  });

  it("supports 0-5000ms latency and 0-80% packet loss", () => {
    expect(DELAY_MAX_MS).toBe(5000);
    expect(PACKET_LOSS_MAX).toBe(80);
  });

  it("includes a Storm - 60% Loss preset", () => {
    const storm = NETWORK_PRESETS.find((preset) => preset.label === "Storm - 60% Loss");
    expect(storm).toBeDefined();
    expect(storm?.settings.packetLoss).toBe(60);
    expect(storm?.settings.state).not.toBe("offline");
  });

  it("uses 40% packet loss and 1500ms delay on weak signal", () => {
    expect(applyConnectionState(DEFAULT_NETWORK, "weak")).toEqual({
      state: "weak",
      packetLoss: 40,
      delayMs: 1500,
    });
  });

  it("drops every packet while offline and restores sliders when toggled back on", () => {
    const configured: NetworkSettings = { state: "weak", packetLoss: 60, delayMs: 3000 };
    const offline = toggleOffline(configured, true);
    expect(offline.state).toBe("offline");
    expect(effectivePacketLoss(offline)).toBe(100);
    expect(isPacketDropped(effectivePacketLoss(offline), 0.999)).toBe(true);

    const restored = toggleOffline(offline, false);
    expect(restored).toEqual({ state: "weak", packetLoss: 60, delayMs: 3000 });
  });

  it("never drops at 0% loss and caps the slider at 80%", () => {
    expect(isPacketDropped(0, 0)).toBe(false);
    expect(effectivePacketLoss({ state: "online", packetLoss: 95, delayMs: 0 })).toBe(80);
    expect(isPacketDropped(40, 0.39)).toBe(true);
    expect(isPacketDropped(40, 0.4)).toBe(false);
  });
});
