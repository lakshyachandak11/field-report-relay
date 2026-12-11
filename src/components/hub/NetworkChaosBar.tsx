import { format } from "date-fns";
import { useState } from "react";

import {
  DELAY_MAX_MS,
  NETWORK_PRESETS,
  PACKET_LOSS_MAX,
  effectivePacketLoss,
  isOffline,
  matchesPreset,
  type NetworkPreset,
  type NetworkSettings,
  type TelemetryEvent,
  type TelemetryEventKind,
} from "@/lib/network-sim";
import { cn } from "@/lib/utils";

const KIND_STYLE: Record<TelemetryEventKind, { label: string; badge: string }> = {
  DROPPED: {
    label: "DROP",
    badge: "border-signal-offline/60 bg-signal-offline/20 text-signal-offline",
  },
  RETRY: {
    label: "RETRY",
    badge: "border-signal-weak/60 bg-signal-weak/20 text-signal-weak",
  },
  SENT: {
    label: "SENT",
    badge: "border-signal-online/60 bg-signal-online/20 text-signal-online",
  },
  FAILED: {
    label: "FAIL",
    badge: "border-signal-offline/60 bg-signal-offline/20 text-signal-offline",
  },
};

function TelemetryRow({ event }: { event: TelemetryEvent }) {
  const style = KIND_STYLE[event.kind];
  return (
    <li
      data-testid="telemetry-event"
      data-kind={event.kind}
      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1 font-mono text-xs"
    >
      <span className="shrink-0 text-topbar-muted">
        {format(new Date(event.timestamp), "HH:mm:ss")}
      </span>
      <span
        className={cn(
          "shrink-0 rounded-sm border px-1.5 py-0.25 text-[0.625rem] font-semibold uppercase",
          style.badge,
        )}
      >
        {style.label}
      </span>
      <span className="min-w-0 flex-1 text-topbar-foreground">{event.message}</span>
    </li>
  );
}

interface NetworkChaosBarProps {
  network: NetworkSettings;
  telemetry: TelemetryEvent[];
  onOfflineToggle: (offline: boolean) => void;
  onPacketLossChange: (value: number) => void;
  onDelayChange: (value: number) => void;
  onSelectPreset: (preset: NetworkPreset) => void;
  onClearTelemetry: () => void;
}

export function NetworkChaosBar({
  network,
  telemetry,
  onOfflineToggle,
  onPacketLossChange,
  onDelayChange,
  onSelectPreset,
  onClearTelemetry,
}: NetworkChaosBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const offline = isOffline(network);
  const loss = effectivePacketLoss(network);

  const droppedCount = telemetry.filter((e) => e.kind === "DROPPED").length;
  const retryCount = telemetry.filter((e) => e.kind === "RETRY").length;
  const sentCount = telemetry.filter((e) => e.kind === "SENT").length;
  const latestEvent = telemetry[0];

  const signalDot = offline
    ? "bg-signal-offline"
    : loss > 0 || network.delayMs >= 1000
      ? "bg-signal-weak"
      : "bg-signal-online";

  const signalLabel = offline
    ? "OFFLINE · 100% DROP"
    : loss > 0
      ? `CHAOS · ${loss}% LOSS · ${network.delayMs}ms`
      : `ONLINE · ${network.delayMs}ms`;

  return (
    <aside
      aria-label="Network Chaos Simulator"
      data-testid="network-chaos-bar"
      className="pointer-events-none fixed inset-x-0 bottom-3 z-50 mx-auto max-w-7xl px-3 sm:px-6"
    >
      <div className="pointer-events-auto overflow-hidden rounded-lg border border-topbar-border bg-topbar/95 text-topbar-foreground shadow-2xl backdrop-blur">
        {/* Top bar: title, status, offline toggle, presets, collapse */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-topbar-border px-3.5 py-2.5 sm:px-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-2.5 rounded-full", signalDot)} />
              <span className="font-display text-base font-semibold tracking-wide uppercase">
                Network Chaos Simulator
              </span>
            </span>
            <span className="rounded-sm border border-topbar-border bg-topbar-raised px-2 py-0.5 font-mono text-[0.6875rem] text-topbar-foreground">
              {signalLabel}
            </span>
            <span className="hidden font-mono text-[0.6875rem] text-topbar-muted lg:inline">
              POST /api/reports/sync
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Offline Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={offline}
              data-testid="offline-toggle"
              onClick={() => onOfflineToggle(!offline)}
              className={cn(
                "inline-flex min-h-8 items-center gap-2 rounded-md border px-2.5 text-xs font-semibold uppercase transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                offline
                  ? "border-signal-offline bg-signal-offline/20 text-signal-offline"
                  : "border-topbar-border bg-topbar-raised text-topbar-foreground hover:border-topbar-muted",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors",
                  offline ? "bg-signal-offline" : "bg-topbar-border",
                )}
              >
                <span
                  className={cn(
                    "size-3 rounded-full bg-topbar-foreground transition-transform",
                    offline ? "translate-x-3" : "translate-x-0",
                  )}
                />
              </span>
              Offline {offline ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              className="inline-flex min-h-8 items-center rounded-md border border-topbar-border px-2.5 font-mono text-xs text-topbar-muted transition-colors hover:text-topbar-foreground focus-visible:outline-2 focus-visible:outline-accent"
            >
              {collapsed ? "Expand" : "Minimize"}
            </button>
          </div>
        </div>

        {!collapsed ? (
          <>
            {/* Presets + Sliders */}
            <div className="grid gap-x-6 gap-y-2.5 border-b border-topbar-border px-3.5 py-2.5 sm:px-4 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Network chaos presets">
                <span className="label-caps mr-1 text-topbar-muted">Presets</span>
                {NETWORK_PRESETS.map((preset) => {
                  const active = matchesPreset(network, preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectPreset(preset)}
                      className={cn(
                        "inline-flex min-h-7 items-center rounded-sm border px-2 font-mono text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                        active
                          ? "border-accent bg-accent text-accent-foreground font-semibold"
                          : "border-topbar-border bg-topbar-raised text-topbar-foreground hover:border-topbar-muted",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <label className="grid grid-cols-[auto_minmax(0,1fr)_4rem] items-center gap-3">
                <span className="label-caps text-topbar-muted">Latency</span>
                <input
                  type="range"
                  aria-label="Latency (ms)"
                  data-testid="latency-slider"
                  min={0}
                  max={DELAY_MAX_MS}
                  step={50}
                  value={network.delayMs}
                  disabled={offline}
                  onChange={(event) => onDelayChange(Number(event.target.value))}
                  className="h-5 w-full accent-accent disabled:opacity-40"
                />
                <output
                  data-testid="delay-value"
                  className="text-right font-mono text-xs text-topbar-foreground tabular-nums"
                >
                  {offline ? "—" : `${network.delayMs}ms`}
                </output>
              </label>

              <label className="grid grid-cols-[auto_minmax(0,1fr)_3.25rem] items-center gap-3">
                <span className="label-caps text-topbar-muted">Packet loss</span>
                <input
                  type="range"
                  aria-label="Packet loss (%)"
                  data-testid="packet-loss-slider"
                  min={0}
                  max={PACKET_LOSS_MAX}
                  step={5}
                  value={network.packetLoss}
                  disabled={offline}
                  onChange={(event) => onPacketLossChange(Number(event.target.value))}
                  className="h-5 w-full accent-accent disabled:opacity-40"
                />
                <output
                  data-testid="packet-loss-value"
                  className="text-right font-mono text-xs text-topbar-foreground tabular-nums"
                >
                  {loss}%
                </output>
              </label>
            </div>

            {/* Live Telemetry Ticker */}
            <div className="bg-topbar-raised/70 px-3.5 py-2 sm:px-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 font-mono text-[0.6875rem]">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-wider text-topbar-muted uppercase">
                    <span
                      aria-hidden="true"
                      className="size-1.5 animate-pulse rounded-full bg-accent"
                    />
                    Live Telemetry Ticker
                  </span>
                  <span className="text-signal-offline">Dropped: {droppedCount}</span>
                  <span className="text-signal-weak">Retries: {retryCount}</span>
                  <span className="text-signal-online">Sent: {sentCount}</span>
                </div>
                {telemetry.length > 0 ? (
                  <button
                    type="button"
                    onClick={onClearTelemetry}
                    className="font-mono text-[0.6875rem] text-topbar-muted hover:text-topbar-foreground"
                  >
                    Clear log
                  </button>
                ) : null}
              </div>

              {telemetry.length === 0 ? (
                <p
                  data-testid="telemetry-empty"
                  className="mt-1 font-mono text-xs text-topbar-muted"
                >
                  Awaiting sync traffic to /api/reports/sync — dropped packets and retries appear here live.
                </p>
              ) : (
                <ul
                  aria-live="polite"
                  data-testid="telemetry-ticker"
                  className="mt-1 max-h-24 divide-y divide-topbar-border/60 overflow-y-auto pr-1"
                >
                  {telemetry.map((event) => (
                    <TelemetryRow key={event.id} event={event} />
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3 px-3.5 py-1.5 font-mono text-xs sm:px-4">
            <span className="truncate text-topbar-muted">
              {latestEvent ? latestEvent.message : "Telemetry ticker active — expand for sliders & log"}
            </span>
            <span className="shrink-0 text-topbar-muted">
              Drop {droppedCount} · Retry {retryCount} · Sent {sentCount}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}
