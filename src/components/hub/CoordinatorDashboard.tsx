import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistance } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { parseLocationParts } from "@/lib/bengaluru-locations";
import {
  filterAndSortReports,
  findOutOfOrderIds,
  isStale,
  isUnassigned,
  needsAttention,
  splitByResolved,
  summarize,
  type QueueSortMode,
} from "@/lib/dashboard";
import {
  DISASTER_TYPES,
  INCIDENT_TYPES,
  STATUS_LABELS,
  isDisasterType,
  isIncidentType,
  type ApiReportStatus,
  type DisasterType,
  type IncidentType,
} from "@/lib/reports";
import {
  listReports,
  REPORTS_QUERY_KEY,
  updateAssignment,
  type FieldReport,
} from "@/lib/reports-api";
import { cn } from "@/lib/utils";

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

function LocationChip({ report }: { report: FieldReport }) {
  const parts = parseLocationParts(report.location);
  const pincode = report.pincode ?? parts.pincode;
  const areaText = report.area ?? parts.areaText;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {pincode ? (
        <span className="rounded-sm border border-input bg-secondary px-1.5 py-0.5 font-mono text-xs font-semibold">
          {pincode}
        </span>
      ) : null}
      <span>{areaText}</span>
    </span>
  );
}

function attentionReason(report: FieldReport, now: number): string {
  const stale = isStale(report, now);
  const unassigned = isUnassigned(report);
  const since = formatDistance(new Date(report.last_updated), now);
  if (unassigned && stale) return `UNASSIGNED · untouched for ${since} (>10m)`;
  if (unassigned) return "UNASSIGNED";
  return `${STATUS_LABELS[report.status]} · untouched for ${since} (>10m)`;
}

function isSortMode(value: string): value is QueueSortMode {
  return value === "priority" || value === "pincode" || value === "area";
}

export function CoordinatorDashboard() {
  const queryClient = useQueryClient();
  const [locationFilter, setLocationFilter] = useState("");
  const [disasterFilter, setDisasterFilter] = useState<DisasterType | "ALL">("ALL");
  const [helpFilter, setHelpFilter] = useState<IncidentType | "ALL">("ALL");
  const [sortMode, setSortMode] = useState<QueueSortMode>("priority");

  const query = useQuery({
    queryKey: REPORTS_QUERY_KEY,
    queryFn: listReports,
    refetchInterval: 3_000,
  });

  const mutation = useMutation({
    mutationFn: updateAssignment,
    onSuccess: (updated) => {
      queryClient.setQueryData<FieldReport[]>(REPORTS_QUERY_KEY, (prev) =>
        prev?.map((row) => (row.id === updated.id ? updated : row)),
      );
      toast.success(
        `Saved: ${updated.location} is ${STATUS_LABELS[updated.status]} · ${updated.assigned_to ?? "None"}`,
      );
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
  const { queue: rawQueue, archive: rawArchive } = splitByResolved(reports);
  const filters = {
    locationQuery: locationFilter,
    disasterType: disasterFilter,
    helpType: helpFilter,
  };
  const queue = filterAndSortReports(rawQueue, filters, sortMode);
  const archive = filterAndSortReports(rawArchive, filters, sortMode);
  const hasActiveFilter =
    locationFilter.trim().length > 0 || disasterFilter !== "ALL" || helpFilter !== "ALL";
  const timeline = reports.toSorted((a, b) => b.client_timestamp - a.client_timestamp);
  const savingId = mutation.isPending ? mutation.variables.id : null;

  const handleChange = (
    report: FieldReport,
    changes: { status?: ApiReportStatus; assigned_to?: string | null },
  ) => {
    const nextAssigned =
      changes.assigned_to !== undefined ? changes.assigned_to : report.assigned_to;
    let nextStatus = changes.status ?? report.status;
    if (
      changes.status === undefined &&
      changes.assigned_to &&
      report.status === "UNASSIGNED"
    ) {
      nextStatus = "ASSIGNED";
    }
    mutation.mutate({ id: report.id, status: nextStatus, assigned_to: nextAssigned });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold uppercase">Coordinator Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Polls GET /api/reports every 3 seconds. The network chaos simulator only affects the field device.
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
        <Kpi
          label="Duplicates / nearby (<100m)"
          value={stats.duplicatesMerged + stats.nearbyDuplicates}
          testId="kpi-duplicates"
        />
        <Kpi
          label="Unassigned / stale (>10m)"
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
            UNASSIGNED, or untouched for over 10 minutes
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
                    <LocationChip report={report} /> —{" "}
                    <span className="rounded-sm border border-warning/50 bg-card/70 px-1.5 py-0.25 font-mono text-xs font-semibold">
                      {report.disasterType}
                    </span>{" "}
                    {report.incident_type}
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
        <div className="border-b px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="queue-heading" className="font-display text-2xl font-semibold uppercase">
              Priority queue
            </h2>
            <p className="text-sm text-muted-foreground">
              Open cases only · sorted by (urgency × 15) + (people × 2) + age_in_minutes
            </p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-56 flex-1">
              <label htmlFor="location-filter" className="sr-only">
                Filter by Bengaluru pincode or area
              </label>
              <input
                id="location-filter"
                data-testid="location-filter-input"
                type="search"
                value={locationFilter}
                onChange={(event) => setLocationFilter(event.target.value)}
                placeholder="Filter by pincode (560034) or area (Koramangala)…"
                className="min-h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            <label className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
              <span className="uppercase">Disaster</span>
              <select
                aria-label="Filter by disaster type"
                data-testid="disaster-filter-select"
                value={disasterFilter}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "ALL") setDisasterFilter("ALL");
                  else if (isDisasterType(val)) setDisasterFilter(val);
                }}
                className="min-h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="ALL">All disasters</option>
                {DISASTER_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
              <span className="uppercase">Help</span>
              <select
                aria-label="Filter by type of help needed"
                data-testid="help-filter-select"
                value={helpFilter}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "ALL") setHelpFilter("ALL");
                  else if (isIncidentType(val)) setHelpFilter(val);
                }}
                className="min-h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="ALL">All help types</option>
                {INCIDENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
              <span className="uppercase">Sort</span>
              <select
                aria-label="Sort priority queue"
                data-testid="queue-sort-select"
                value={sortMode}
                onChange={(event) => {
                  if (isSortMode(event.target.value)) setSortMode(event.target.value);
                }}
                className="min-h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="priority">Priority Score</option>
                <option value="pincode">Pincode (Asc)</option>
                <option value="area">Area / Locality (A–Z)</option>
              </select>
            </label>
          </div>
        </div>
        {queue.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {reports.length === 0
              ? "No reports on the server yet. Submit one from the Field Reporter or click 'Seed Demo Data'."
              : hasActiveFilter
                ? "No open cases match the active filters."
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
                  <LocationChip report={report} /> —{" "}
                  <span className="rounded-sm border border-input bg-secondary px-1.5 py-0.25 font-mono text-xs font-semibold">
                    {report.disasterType}
                  </span>{" "}
                  {report.incident_type}
                </p>
                <p className="text-sm text-muted-foreground">
                  {report.reporter_name} · {report.people_affected} people ·{" "}
                  {STATUS_LABELS[report.status]}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
