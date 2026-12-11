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
  toggleOffline,
  type NetworkSettings,
} from "@/lib/network-sim";
import { OUTBOX_STORAGE_KEY, parseOutbox } from "@/lib/outbox";
import { SYNC_API_URL } from "@/lib/reports-api";

function TestFieldHarness({ initialNetwork = DEFAULT_NETWORK }: { initialNetwork?: NetworkSettings }) {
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

function fillAndSubmitReport(location = "Riverside Colony") {
  fireEvent.change(screen.getByLabelText("Reporter name"), { target: { value: "Asha Rao" } });
  fireEvent.change(screen.getByLabelText("Location / zone"), { target: { value: location } });
  fireEvent.change(screen.getByLabelText("Emergency type"), { target: { value: "Medical" } });
  fireEvent.change(screen.getByLabelText("People affected"), { target: { value: "8" } });
  fireEvent.click(screen.getByLabelText("4 — High"));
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

  it("persists submitted report immediately in localStorage as PENDING with UUID and client_timestamp, and retains across refresh", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = renderWithQuery(
      <TestFieldHarness initialNetwork={{ state: "offline", packetLoss: 0, delayMs: 0 }} />,
    );

    fillAndSubmitReport("Sector 4 - North Bridge");

    const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const saved = parseOutbox(raw);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.status).toBe("PENDING");
    expect(saved[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(typeof saved[0]?.client_timestamp).toBe("number");
    expect(saved[0]?.client_timestamp).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();

    expect(screen.getByTestId("status-badge-pending")).toHaveTextContent("Pending");
    expect(screen.getByTestId("retry-now-button")).toHaveTextContent("Retry Now");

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

  it("drops packets under packet loss, logs DROPPED and RETRY in telemetry ticker, and sends to http://localhost:8000/api/reports/sync on Retry Now", async () => {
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

    // Submit report -> 60% packet loss with roll 0.1 drops packet -> FAILED + DROPPED log
    fillAndSubmitReport("Ward 12 - Lowland School");

    await waitFor(() => {
      expect(screen.getByTestId("status-badge-failed")).toHaveTextContent("Failed");
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const droppedEvents = screen
      .getAllByTestId("telemetry-event")
      .filter((el) => el.getAttribute("data-kind") === "DROPPED");
    expect(droppedEvents.length).toBeGreaterThanOrEqual(1);

    // Click Retry Now -> roll 0.9 passes -> logs RETRY and POSTs array to http://localhost:8000/api/reports/sync
    await act(async () => {
      fireEvent.click(screen.getByTestId("retry-now-button"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("status-badge-sent")).toHaveTextContent("Sent");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      SYNC_API_URL,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );

    const events = screen.getAllByTestId("telemetry-event");
    expect(events.some((el) => el.getAttribute("data-kind") === "RETRY")).toBe(true);
    expect(events.some((el) => el.getAttribute("data-kind") === "SENT")).toBe(true);
    randomSpy.mockRestore();
  });
});
