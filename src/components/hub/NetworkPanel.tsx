import { cn } from "@/lib/utils";
import {
  DELAY_MAX_MS,
  PACKET_LOSS_MAX,
  effectivePacketLoss,
  type ConnectionState,
  type NetworkSettings,
} from "@/lib/network-sim";

const STATES: { value: ConnectionState; label: string; dot: string }[] = [
  { value: "online", label: "Online", dot: "bg-signal-online" },
  { value: "weak", label: "Weak Signal", dot: "bg-signal-weak" },
  { value: "offline", label: "Offline", dot: "bg-signal-offline" },
];

interface NetworkPanelProps {
  network: NetworkSettings;
  onStateChange: (state: ConnectionState) => void;
  onPacketLossChange: (value: number) => void;
  onDelayChange: (value: number) => void;
}

export function NetworkPanel({
  network,
  onStateChange,
  onPacketLossChange,
  onDelayChange,
}: NetworkPanelProps) {
  const offline = network.state === "offline";
  const loss = effectivePacketLoss(network);

  return (
    <section
      aria-label="Simulated Network Control"
      className="grid gap-x-6 gap-y-2 border-t border-topbar-border py-2.5 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] md:items-center"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="label-caps text-topbar-muted">Simulated network</span>
        <div
          role="group"
          aria-label="Connection state"
          className="inline-flex rounded-md border border-topbar-border p-0.5"
        >
          {STATES.map((option) => {
            const active = network.state === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onStateChange(option.value)}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                  active
                    ? "bg-topbar-raised text-topbar-foreground"
                    : "text-topbar-muted hover:text-topbar-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("size-2 rounded-full", active ? option.dot : "bg-topbar-border")}
                />
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="grid grid-cols-[auto_minmax(0,1fr)_3.5rem] items-center gap-3">
        <span className="label-caps text-topbar-muted">Packet loss</span>
        <input
          type="range"
          aria-label="Packet loss"
          min={0}
          max={PACKET_LOSS_MAX}
          step={5}
          value={network.packetLoss}
          disabled={offline}
          onChange={(event) => onPacketLossChange(Number(event.target.value))}
          className="h-6 w-full accent-accent disabled:opacity-40"
        />
        <output
          data-testid="packet-loss-value"
          className="text-right font-mono text-sm text-topbar-foreground tabular-nums"
        >
          {loss}%
        </output>
      </label>

      <label className="grid grid-cols-[auto_minmax(0,1fr)_3.5rem] items-center gap-3">
        <span className="label-caps text-topbar-muted">Delay</span>
        <input
          type="range"
          aria-label="Network delay"
          min={0}
          max={DELAY_MAX_MS}
          step={50}
          value={network.delayMs}
          disabled={offline}
          onChange={(event) => onDelayChange(Number(event.target.value))}
          className="h-6 w-full accent-accent disabled:opacity-40"
        />
        <output
          data-testid="delay-value"
          className="text-right font-mono text-sm text-topbar-foreground tabular-nums"
        >
          {offline ? "—" : `${network.delayMs}ms`}
        </output>
      </label>
    </section>
  );
}
