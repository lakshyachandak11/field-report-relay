import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Outbox } from "@/hooks/use-outbox";
import { needsSync, type OutboxItem } from "@/lib/outbox";

const STATUS_STYLE: Record<OutboxItem["status"], { label: string; className: string }> = {
  pending: {
    label: "Pending",
    className: "bg-warning-soft text-warning-foreground border-warning",
  },
  sending: { label: "Sending…", className: "bg-secondary text-secondary-foreground border-input" },
  failed: { label: "Failed", className: "bg-critical-soft text-critical border-critical" },
  synced: { label: "Synced", className: "bg-success-soft text-success border-success" },
};

function detail(item: OutboxItem): string {
  if (item.status === "pending") return item.last_error ?? "Waiting for a connection";
  if (item.status === "sending") return "On its way to the server";
  if (item.status === "failed") return item.last_error ?? "Did not reach the server";
  const count = item.duplicate_count ?? 1;
  if (item.outcome === "merged") return `Sent — merged into an existing report (${count}x)`;
  return "Sent — saved as a new report";
}

function OutboxRow({ item }: { item: OutboxItem }) {
  const status = STATUS_STYLE[item.status];
  return (
    <li data-testid="outbox-item" data-status={item.status} className="px-4 py-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{item.location}</p>
          <p className="text-sm text-muted-foreground">
            {item.incident_type} · Urgency {item.urgency} · {item.people_affected} people
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-sm border px-2 py-0.5 font-mono text-xs font-semibold uppercase",
            status.className,
          )}
        >
          {status.label}
        </span>
      </div>
      <p className="mt-1.5 text-sm">{detail(item)}</p>
      <p className="mt-1 font-mono text-xs text-muted-foreground">
        {item.test_kind === "duplicate" ? "TEST · duplicate copy · " : null}
        {item.test_kind === "delayed" ? "TEST · delayed report · " : null}
        written {format(new Date(item.created_at_device), "d MMM HH:mm:ss")} · id{" "}
        {item.client_uuid.slice(0, 8)}
        {item.attempts > 1 ? ` · ${item.attempts} attempts` : null}
      </p>
    </li>
  );
}

export function OutboxQueue({ outbox }: { outbox: Outbox }) {
  const { items, ready, syncing, burstRunning } = outbox;
  const waiting = items.filter(needsSync).length;
  const hasSynced = items.some((item) => item.status === "synced");

  return (
    <section aria-labelledby="outbox-heading" className="rounded-lg border bg-card">
      <div className="border-b px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="outbox-heading" className="font-display text-2xl font-semibold uppercase">
            Local Outbox Queue
          </h2>
          <p className="font-mono text-sm text-muted-foreground" data-testid="outbox-waiting">
            {waiting} waiting · {items.length} total
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => void outbox.syncAll()} disabled={syncing}>
            {syncing ? "Syncing…" : "Retry Failed / Sync Now"}
          </Button>
          <Button
            variant="outline"
            onClick={() => void outbox.runBurstTest()}
            disabled={burstRunning}
          >
            {burstRunning ? "Sending burst…" : "Simulate Out-of-Order & Duplicate Burst"}
          </Button>
          {hasSynced ? (
            <Button variant="ghost" onClick={outbox.clearSynced}>
              Clear synced
            </Button>
          ) : null}
        </div>
      </div>

      {!ready ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Loading saved reports…
        </p>
      ) : items.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          No reports on this device yet. Submit one and it appears here with its sync status.
        </p>
      ) : (
        <ul className="divide-y">
          {items.map((item) => (
            <OutboxRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
