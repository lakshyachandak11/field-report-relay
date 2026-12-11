import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistance } from "date-fns";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  findOutOfOrderIds,
  isStale,
  needsAttention,
  splitByResolved,
  summarize,
} from "@/lib/dashboard";
import { isStatus, isTeam } from "@/lib/reports";
import {
  listReports,
  REPORTS_QUERY_KEY,
  updateAssignment,
  type FieldReport,
} from "@/lib/reports-api";

import { PriorityBadge, PriorityTable, TimePair } from "./PriorityTable";

function Kpi({
  label,
  value,
  tone,
  testId,
}: {
  label: string;
  value: number;
  tone?: "critical" | "warning";
  testId: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-4",
        tone === "critical" && value > 0 && "border-critical bg-critical-soft",
        tone === "warning" && value > 0 && "border-warning bg-warning-soft",
      )}
    >
      <p className="label-caps text-muted-foreground">{label}</p>
      <p
        data-testid={testId}
        className="mt-2 font-display text-5xl leading-none font-semibold tabular-nums"
      >
        {value}
      </p>
    </div>
  );
}

function attentionReason(report: FieldReport, now: number): string {
  const stale = isStale(report, now);
  const since = formatDistance(new Date(report.last_updated_at), now);
  if (report.status === "Unassigned" && stale) return `Unassigned · no update for ${since}`;
  if (report.status === "Unassigned") return "Unassigned";
  return `${report.status} · no update for ${since}`;
}

export function CoordinatorDashboard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: REPORTS_QUERY_KEY,
    queryFn: listReports,
    refetchInterval: 10_000,
  });

  const mutation = useMutation({
    mutationFn: updateAssignment,
    onSuccess: (updated) => {
      queryClient.setQueryData<FieldReport[]>(REPORTS_QUERY_KEY, (prev) =>
        prev?.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(`Saved: ${updated.location} is ${updated.status} · ${updated.assigned_team}`);
      return queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY });
    },
    onError: (error) => {
      toast.error(`Could not save the change: ${error.message}`);
    },
  });

  if (query.isPending) {
    return <p className="py-16 text-center text-muted-foreground">Loading incidents…</p>;
  }
  if (query.isError) {
    return (
      <div className="py-16 text-center">
        <p className="font-medium">The incident list could not be loaded.</p>
        <Button className="mt-4" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const reports = query.data;
  const now = query.dataUpdatedAt;
  const stats = summarize(reports, now);
  const attention = reports.filter((report) => needsAttention(report, now));
  const outOfOrderIds = findOutOfOrderIds(reports);
  const { queue, archive } = splitByResolved(reports);
  const timeline = reports.toSorted(
    (a, b) => new Date(b.created_at_device).getTime() - new Date(a.created_at_device).getTime(),
  );
  const savingId = mutation.isPending ? mutation.variables.id : null;

  const handleChange = (
    report: FieldReport,
    changes: { status?: string; assigned_team?: string },
  ) => {
    const status = changes.status ?? report.status;
    const team = changes.assigned_team ?? report.assigned_team;
    if (!isStatus(status) || !isTeam(team)) return;
    mutation.mutate({ id: report.id, status, assigned_team: team });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold uppercase">Coordinator Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Updates every 10 seconds. The network simulation only affects the field device.
          </p>
        </div>
        <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
          {query.isFetching ? "Refreshing…" : "Refresh now"}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total active incidents" value={stats.totalActive} testId="kpi-active" />
        <Kpi
          label="Critical priority (75+)"
          value={stats.critical}
          tone="critical"
          testId="kpi-critical"
        />
        <Kpi label="Duplicates merged" value={stats.duplicatesMerged} testId="kpi-duplicates" />
        <Kpi
          label="Unassigned / stale alerts"
          value={stats.attention}
          tone="warning"
          testId="kpi-attention"
        />
      </div>

      <section
        aria-labelledby="attention-heading"
        className="rounded-lg border-2 border-warning bg-warning-soft"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-3">
          <h2 id="attention-heading" className="font-display text-2xl font-semibold uppercase">
            Needs attention
          </h2>
          <p className="text-sm text-warning-foreground">
            Unassigned, or not updated in over 15 minutes
          </p>
        </div>
        {attention.length === 0 ? (
          <p className="px-4 py-4 text-sm">Every open request has an owner and a recent update.</p>
        ) : (
          <ul className="mt-2 divide-y divide-warning/50">
            {attention.map((report) => (
              <li
                key={report.id}
                data-testid="attention-item"
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-2.5"
              >
                <PriorityBadge score={report.priority_score} />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {report.location} — {report.incident_type}
                  </p>
                  <p className="font-mono text-xs text-warning-foreground">
                    {attentionReason(report, now)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="queue-heading" className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
          <h2 id="queue-heading" className="font-display text-2xl font-semibold uppercase">
            Priority queue
          </h2>
          <p className="text-sm text-muted-foreground">
            Open cases only · highest priority score first
          </p>
        </div>
        {queue.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {reports.length === 0
              ? "No reports have reached the server yet."
              : "No open cases. Resolved cases are in the archive below."}
          </p>
        ) : (
          <PriorityTable
            reports={queue}
            outOfOrderIds={outOfOrderIds}
            now={now}
            savingId={savingId}
            onChange={handleChange}
          />
        )}
      </section>

      <details data-testid="resolved-archive" className="group rounded-lg border bg-card">
        <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2 px-4 py-3">
          <h2 className="font-display text-2xl font-semibold uppercase">
            Resolved archive ({archive.length})
          </h2>
          <span className="text-sm text-muted-foreground">
            <span className="group-open:hidden">Show</span>
            <span className="hidden group-open:inline">Hide</span>
          </span>
        </summary>
        {archive.length === 0 ? (
          <p className="border-t px-4 py-6 text-center text-sm text-muted-foreground">
            Nothing resolved yet. A case moves here when its status is set to Resolved.
          </p>
        ) : (
          <div className="border-t">
            <p className="px-4 pt-3 text-sm text-muted-foreground">
              Change a status back to reopen a case and return it to the priority queue.
            </p>
            <PriorityTable
              reports={archive}
              outOfOrderIds={outOfOrderIds}
              now={now}
              savingId={savingId}
              onChange={handleChange}
            />
          </div>
        )}
      </details>

      <section aria-labelledby="timeline-heading" className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
          <h2 id="timeline-heading" className="font-display text-2xl font-semibold uppercase">
            Field timeline
          </h2>
          <p className="text-sm text-muted-foreground">
            Ordered by when it happened in the field, not when it arrived
          </p>
        </div>
        <ol className="divide-y">
          {timeline.map((report) => (
            <li
              key={report.id}
              data-testid="timeline-item"
              className="grid gap-x-6 gap-y-1 px-4 py-3 sm:grid-cols-[15rem_minmax(0,1fr)]"
            >
              <TimePair report={report} outOfOrder={outOfOrderIds.has(report.id)} />
              <div className="min-w-0">
                <p className="font-medium">
                  {report.location} — {report.incident_type}
                </p>
                <p className="text-sm text-muted-foreground">
                  {report.reporter_name} · {report.people_affected} people · {report.status}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
