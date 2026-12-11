import { describe, expect, it } from "vitest";

import {
  DEFAULT_NETWORK,
  applyConnectionState,
  effectivePacketLoss,
  isPacketDropped,
} from "@/lib/network-sim";

describe("simulated network defaults", () => {
  it("starts online with 0% packet loss and 200ms delay", () => {
    expect(DEFAULT_NETWORK).toEqual({ state: "online", packetLoss: 0, delayMs: 200 });
    expect(
      applyConnectionState({ state: "weak", packetLoss: 70, delayMs: 2900 }, "online"),
    ).toEqual({ state: "online", packetLoss: 0, delayMs: 200 });
  });

  it("uses 40% packet loss and 1500ms delay on weak signal", () => {
    expect(applyConnectionState(DEFAULT_NETWORK, "weak")).toEqual({
      state: "weak",
      packetLoss: 40,
      delayMs: 1500,
    });
  });

  it("drops every packet while offline", () => {
    const offline = applyConnectionState(DEFAULT_NETWORK, "offline");
    expect(effectivePacketLoss(offline)).toBe(100);
    expect(isPacketDropped(effectivePacketLoss(offline), 0.999)).toBe(true);
  });

  it("never drops at 0% loss and caps the slider at 80%", () => {
    expect(isPacketDropped(0, 0)).toBe(false);
    expect(effectivePacketLoss({ state: "online", packetLoss: 95, delayMs: 0 })).toBe(80);
    expect(isPacketDropped(40, 0.39)).toBe(true);
    expect(isPacketDropped(40, 0.4)).toBe(false);
  });
});
