import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState, type ReactNode } from "react";

import { NetworkChaosBar } from "@/components/hub/NetworkChaosBar";
import { ReporterView } from "@/components/hub/ReporterView";
import { useOutbox } from "@/hooks/use-outbox";
import {
  DEFAULT_NETWORK,
  DELAY_MAX_MS,
  PACKET_LOSS_MAX,
  clamp,
  computeBackoffDelayMs,
  toggleOffline,
  type NetworkSettings,
} from "@/lib/network-sim";
import {
  OUTBOX_STORAGE_KEY,
  formatCompactSmsPayload,
  parseOutbox,
} from "@/lib/outbox";
import { SYNC_API_URL } from "@/lib/reports-api";

function TestFieldHarness({
  initialNetwork = DEFAULT_NETWORK,
}: {
  initialNetwork?: NetworkSettings;
}) {
  const [network, setNetwork] = useState<NetworkSettings>(initialNetwork);
  const outbox = useOutbox(network);

  return (
    <div>
      <ReporterView outbox={outbox} />
      <NetworkChaosBar
        network={network}
        telemetry={outbox.telemetry}
        onOfflineToggle={(offline) => setNetwork((prev) => toggleOffline(prev, offline))}
        onPacketLossChange={(value) =>
          setNetwork((prev) => ({ ...prev, packetLoss: clamp(value, 0, PACKET_LOSS_MAX) }))
        }
        onDelayChange={(value) =>
          setNetwork((prev) => ({ ...prev, delayMs: clamp(value, 0, DELAY_MAX_MS) }))
        }
        onSelectPreset={(preset) => setNetwork(preset.settings)}
        onClearTelemetry={outbox.clearTelemetry}
      />
    </div>
  );
}

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function fillAndSubmitReport(
  searchTerm = "560034",
  disasterType = "Flood",
  helpType: "Medical" | "Rescue" | "Water/Food" | "Shelter" = "Medical",
  urgencyLabel = "4 — High",
  notes = "",
) {
  fireEvent.change(screen.getByLabelText("Reporter name"), { target: { value: "Asha Rao" } });
  const locInput = screen.getByLabelText("Bengaluru pincode / locality");
  fireEvent.focus(locInput);
  fireEvent.change(locInput, { target: { value: searchTerm } });
  const option = screen.getAllByRole("option")[0];
  if (!option) throw new Error(`Expected matching Bengaluru option for ${searchTerm}`);
  fireEvent.mouseDown(option);
  fireEvent.change(screen.getByLabelText("Disaster type"), { target: { value: disasterType } });
  fireEvent.change(screen.getByLabelText("Type of help needed"), { target: { value: helpType } });
  fireEvent.change(screen.getByLabelText("People affected"), { target: { value: "8" } });
  fireEvent.click(screen.getByLabelText(urgencyLabel));
  if (notes) {
    fireEvent.change(screen.getByLabelText(/Notes/), { target: { value: notes } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Submit report" }));
}

describe("Challenge 07 Field Reporter workflow", () => {
  const storage = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return storage.size;
    },
    clear() {
      storage.clear();
    },
    getItem(key) {
      return storage.get(key) ?? null;
    },
    key(index) {
      return Array.from(storage.keys())[index] ?? null;
    },
    removeItem(key) {
      storage.delete(key);
    },
    setItem(key, value) {
      storage.set(key, value);
    },
  };

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("localStorage", mockStorage);
    Object.defineProperty(window, "localStorage", {
      value: mockStorage,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("persists submitted report immediately in localStorage as PENDING with UUID, idempotencyKey, and client_timestamp, and retains across refresh", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = renderWithQuery(
      <TestFieldHarness initialNetwork={{ state: "offline", packetLoss: 0, delayMs: 0 }} />,
    );

    fillAndSubmitReport("560004", "Flood", "Rescue", "4 — High", "Water waist-deep");

    const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const saved = parseOutbox(raw);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.status).toBe("PENDING");
    expect(saved[0]?.disasterType).toBe("Flood");
    expect(saved[0]?.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(saved[0]?.location).toBe(
      "560004 - Basavanagudi, Lalbagh, Mavalli, Shankarapuram, VV Puram",
    );
    expect(saved[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(typeof saved[0]?.client_timestamp).toBe("number");
    expect(saved[0]?.client_timestamp).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();

    expect(screen.getByTestId("status-badge-pending")).toHaveTextContent("Pending");
    expect(screen.getByTestId("retry-now-button")).toHaveTextContent("Retry Now");
    expect(screen.getByTestId("retry-failed-button")).toBeInTheDocument();

    // Verify compact SMS payload formatting and copy button
    const firstSaved = saved[0];
    if (!firstSaved) throw new Error("Expected saved item");
    expect(formatCompactSmsPayload(firstSaved)).toBe(
      "CRISIS-SYNC | 560004 | Flood | Rescue | Water waist-deep",
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    fireEvent.click(screen.getByTestId("copy-sms-button"));
    expect(writeText).toHaveBeenCalledWith(
      "CRISIS-SYNC | 560004 | Flood | Rescue | Water waist-deep",
    );

    // Simulate browser refresh by unmounting and remounting from localStorage
    unmount();
    renderWithQuery(
      <TestFieldHarness initialNetwork={{ state: "offline", packetLoss: 0, delayMs: 0 }} />,
    );

    const rows = screen.getAllByTestId("outbox-item");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveAttribute("data-status", "PENDING");
    expect(screen.getByTestId("status-badge-pending")).toHaveTextContent("Pending");
  });

  it("drops packets under packet loss, logs DROPPED and RETRY in telemetry ticker, and sends with idempotencyKey on Retry Failed", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: "server-1" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    // First roll drops packet (0.1 < 0.6), second roll succeeds (0.9 >= 0.6)
    const randomSpy = vi.spyOn(Math, "random").mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);

    renderWithQuery(
      <TestFieldHarness initialNetwork={{ state: "weak", packetLoss: 60, delayMs: 0 }} />,
    );

    // Verify floating Chaos Bar controls exist with required ranges and preset
    const latencySlider = screen.getByTestId("latency-slider");
    expect(latencySlider).toHaveAttribute("min", "0");
    expect(latencySlider).toHaveAttribute("max", "5000");

    const lossSlider = screen.getByTestId("packet-loss-slider");
    expect(lossSlider).toHaveAttribute("min", "0");
    expect(lossSlider).toHaveAttribute("max", "80");

    expect(screen.getByRole("button", { name: "Storm - 60% Loss" })).toBeInTheDocument();
    expect(screen.getByTestId("offline-toggle")).toBeInTheDocument();

    // Submit report via area name search -> 60% packet loss drops packet -> FAILED + DROPPED log
    fillAndSubmitReport("Whitefield");

    await waitFor(() => {
      expect(screen.getByTestId("status-badge-failed")).toHaveTextContent("Failed");
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const droppedEvents = screen
      .getAllByTestId("telemetry-event")
      .filter((el) => el.getAttribute("data-kind") === "DROPPED");
    expect(droppedEvents.length).toBeGreaterThanOrEqual(1);

    // Click Retry Failed -> roll 0.9 passes -> logs RETRY and POSTs array with idempotencyKey
    await act(async () => {
      fireEvent.click(screen.getByTestId("retry-failed-button"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("status-badge-sent")).toHaveTextContent("Sent");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callInit = fetchMock.mock.calls[0]?.[1];
    expect(fetchMock.mock.calls[0]?.[0]).toBe(SYNC_API_URL);
    expect(callInit).toEqual(
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
    const rawBody = typeof callInit?.body === "string" ? callInit.body : "[]";
    const sentBody: unknown = JSON.parse(rawBody);
    expect(Array.isArray(sentBody)).toBe(true);
    if (Array.isArray(sentBody)) {
      expect(typeof sentBody[0]?.idempotencyKey).toBe("string");
    }

    const events = screen.getAllByTestId("telemetry-event");
    expect(events.some((el) => el.getAttribute("data-kind") === "RETRY")).toBe(true);
    expect(events.some((el) => el.getAttribute("data-kind") === "SENT")).toBe(true);
    randomSpy.mockRestore();
  });

  it("auto-syncs queued items in priority order (Medical/Rescue before Shelter/Water) when connectivity returns", async () => {
    const sentLocations: string[] = [];
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      const rawBody = typeof init?.body === "string" ? init.body : "[]";
      const body: unknown = JSON.parse(rawBody);
      if (Array.isArray(body) && typeof body[0]?.location === "string") {
        sentLocations.push(body[0].location);
      }
      return Promise.resolve(
        new Response(JSON.stringify({ outcome: "inserted", id: "ok", duplicate_count: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(
      <TestFieldHarness initialNetwork={{ state: "offline", packetLoss: 0, delayMs: 0 }} />,
    );

    // Submit lower-priority Shelter (Urgency 1) first, then high-priority Medical (Urgency 5)
    fillAndSubmitReport("560011", "Storm", "Shelter", "1 — Low");
    fillAndSubmitReport("560034", "Flood", "Medical", "5 — Critical");

    expect(fetchMock).not.toHaveBeenCalled();

    // Restore connectivity via Chaos Bar Healthy preset -> auto-syncs Medical before Shelter
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Healthy · 0% Loss" }));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    expect(sentLocations[0]).toContain("560034");
    expect(sentLocations[1]).toContain("560011");

    // Also verify exponential backoff calculation grows with attempts and jitter
    expect(computeBackoffDelayMs(1, 0)).toBe(1000);
    expect(computeBackoffDelayMs(2, 0)).toBe(2000);
    expect(computeBackoffDelayMs(3, 1)).toBe(5000);
  });
});
