import { format } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Outbox } from "@/hooks/use-outbox";
import { parseLocationParts } from "@/lib/bengaluru-locations";
import {
  formatCompactSmsPayload,
  needsSync,
  type OutboxItem,
  type OutboxStatus,
} from "@/lib/outbox";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<OutboxStatus, { label: string; className: string; pulse?: boolean }> = {
  PENDING: {
    label: "Pending",
    className: "bg-warning-soft text-warning-foreground border-warning",
  },
  SYNCING: {
    label: "Syncing",
    className: "bg-secondary text-secondary-foreground border-input",
    pulse: true,
  },
  SENT: {
    label: "Sent",
    className: "bg-success-soft text-success border-success",
  },
  FAILED: {
    label: "Failed",
    className: "bg-critical-soft text-critical border-critical",
  },
};

function detail(item: OutboxItem): string {
  switch (item.status) {
    case "PENDING":
      return item.last_error ?? "Queued in localStorage — waiting to sync";
    case "SYNCING":
      return "Sending to /api/reports/sync…";
    case "FAILED":
      return item.last_error ?? "Sync failed — exponential backoff or manual retry ready";
    case "SENT": {
      const count = item.duplicate_count ?? 1;
      if (item.outcome === "merged") return `Sent — merged into an existing report (${count}x)`;
      return "Sent — acknowledged by /api/reports/sync";
    }
  }
}

interface OutboxRowProps {
  item: OutboxItem;
  copiedId: string | null;
  onRetryItem: (id: string) => void;
  onCopySms: (item: OutboxItem) => void;
}

function OutboxRow({ item, copiedId, onRetryItem, onCopySms }: OutboxRowProps) {
  const status = STATUS_STYLE[item.status];
  const canRetry = item.status === "FAILED" || item.status === "PENDING";
  const locationParts = parseLocationParts(item.location);
  const isCopied = copiedId === item.id;

  return (
    <li data-testid="outbox-item" data-status={item.status} className="px-4 py-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {locationParts.pincode ? (
              <span className="shrink-0 rounded-sm border border-input bg-secondary px-1.5 py-0.5 font-mono text-xs font-semibold">
                {locationParts.pincode}
              </span>
            ) : null}
            <p className="truncate font-medium">{locationParts.areaText}</p>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <span className="rounded-sm border border-input bg-secondary px-1.5 py-0.25 font-mono text-xs font-semibold text-foreground">
              {item.disasterType}
            </span>
            <span>{item.incident_type}</span>
            <span>· Urgency {item.urgency}</span>
            <span>· {item.people_affected} people</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {canRetry ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => onRetryItem(item.id)}
            >
              Retry Now
            </Button>
          ) : null}
          <span
            data-testid={`status-badge-${item.status.toLowerCase()}`}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-xs font-semibold uppercase",
              status.className,
            )}
          >
            {status.pulse ? (
              <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-current" />
            ) : null}
            {status.label}
          </span>
        </div>
      </div>

      <p className="mt-1.5 text-sm">{detail(item)}</p>
      {item.notes ? <p className="mt-1 text-xs text-muted-foreground">{item.notes}</p> : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs text-muted-foreground">
          {item.test_kind === "duplicate" ? "TEST · duplicate copy · " : null}
          {item.test_kind === "delayed" ? "TEST · delayed report · " : null}
          client_timestamp {item.client_timestamp} (
          {format(new Date(item.client_timestamp), "d MMM HH:mm:ss")})
          {" · "}id {item.client_uuid.slice(0, 8)}
          {" · "}retries {item.attempts}
        </p>

        {item.status !== "SENT" ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-testid="copy-sms-button"
            className="h-7 px-2 font-mono text-xs"
            onClick={() => onCopySms(item)}
          >
            {isCopied ? "Copied SMS!" : "Copy Compact SMS Payload"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function OutboxQueue({ outbox }: { outbox: Outbox }) {
  const { items, ready, syncing, burstRunning } = outbox;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const waiting = items.filter(needsSync).length;
  const hasSent = items.some((item) => item.status === "SENT");

  const counts = {
    PENDING: items.filter((item) => item.status === "PENDING").length,
    SYNCING: items.filter((item) => item.status === "SYNCING").length,
    SENT: items.filter((item) => item.status === "SENT").length,
    FAILED: items.filter((item) => item.status === "FAILED").length,
  };

  const handleCopySms = async (item: OutboxItem) => {
    const sms = formatCompactSmsPayload(item);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(sms);
      }
      setCopiedId(item.id);
      toast.success(`Copied compact SMS payload: ${sms}`);
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 2000);
    } catch {
      toast.info(sms);
    }
  };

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

        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Outbox status counts">
          {(["PENDING", "SYNCING", "SENT", "FAILED"] as const).map((statusKey) => {
            const style = STATUS_STYLE[statusKey];
            return (
              <span
                key={statusKey}
                className={cn(
                  "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[0.6875rem] font-semibold uppercase",
                  style.className,
                )}
              >
                {style.label}: {counts[statusKey]}
              </span>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            data-testid="retry-now-button"
            onClick={() => void outbox.retryNow()}
            disabled={syncing}
          >
            {syncing ? "Syncing…" : "Retry Now"}
          </Button>
          <Button
            type="button"
            variant="outline"
            data-testid="retry-failed-button"
            onClick={() => void outbox.retryFailed()}
            disabled={syncing || counts.FAILED === 0}
          >
            Retry Failed{counts.FAILED > 0 ? ` (${counts.FAILED})` : ""}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void outbox.runBurstTest()}
            disabled={burstRunning}
          >
            {burstRunning ? "Sending burst…" : "Simulate Out-of-Order & Duplicate Burst"}
          </Button>
          {hasSent ? (
            <Button type="button" variant="ghost" onClick={outbox.clearSynced}>
              Clear Sent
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
          No reports on this device yet. Submit one and it persists immediately in localStorage with status PENDING.
        </p>
      ) : (
        <ul className="divide-y">
          {items.map((item) => (
            <OutboxRow
              key={item.id}
              item={item}
              copiedId={copiedId}
              onRetryItem={(id) => void outbox.retryItem(id)}
              onCopySms={(entry) => void handleCopySms(entry)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
