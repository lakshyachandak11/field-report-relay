import { format } from "date-fns";

import { parseLocationParts } from "@/lib/bengaluru-locations";
import { formatDelay, isStale, isUnassigned } from "@/lib/dashboard";
import {
  API_STATUSES,
  CRITICAL_SCORE,
  STATUS_LABELS,
  TEAMS,
  type ApiReportStatus,
  type FieldReport,
} from "@/lib/reports";
import { cn } from "@/lib/utils";

export function PriorityBadge({ score }: { score: number }) {
  return (
    <span
      data-testid="priority-score"
      className={cn(
        "inline-flex min-w-11 justify-center rounded-sm px-2 py-1 font-mono text-base font-semibold tabular-nums",
        score >= CRITICAL_SCORE && "bg-critical text-critical-foreground",
        score >= 50 && score < CRITICAL_SCORE && "bg-warning text-warning-foreground",
        score < 50 && "bg-secondary text-secondary-foreground",
      )}
    >
      {score}
    </span>
  );
}

export function TimePair({ report, outOfOrder }: { report: FieldReport; outOfOrder: boolean }) {
  const device = new Date(report.client_timestamp);
  const synced = new Date(report.synced_at_server);
  const delay = synced.getTime() - device.getTime();
  return (
    <div className="font-mono text-xs leading-relaxed">
      <p>
        <span className="text-muted-foreground">Device </span>
        {format(device, "d MMM HH:mm:ss")}
      </p>
      <p>
        <span className="text-muted-foreground">Synced </span>
        {format(synced, "d MMM HH:mm:ss")}
      </p>
      <p className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground">+{formatDelay(delay)} in transit</span>
        {outOfOrder ? (
          <span className="rounded-sm bg-warning px-1.5 py-0.5 font-semibold text-warning-foreground uppercase">
            Out of order
          </span>
        ) : null}
      </p>
    </div>
  );
}

interface PriorityTableProps {
  reports: FieldReport[];
  outOfOrderIds: Set<string>;
  now: number;
  savingId: string | null;
  onChange: (
    report: FieldReport,
    changes: { status?: ApiReportStatus; assigned_to?: string | null },
  ) => void;
}

const selectClass =
  "min-h-9 w-full min-w-34 rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";

export function PriorityTable({
  reports,
  outOfOrderIds,
  now,
  savingId,
  onChange,
}: PriorityTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[58rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b bg-secondary">
            {[
              "Priority",
              "Location",
              "Disaster & Help Needed",
              "People",
              "Device vs. synced time",
              "Duplicates",
              "Status",
              "Team",
            ].map((heading) => (
              <th key={heading} scope="col" className="label-caps px-3 py-2 text-muted-foreground">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {reports.map((report) => {
            const resolved = report.status === "RESOLVED";
            const unassigned = !resolved && isUnassigned(report);
            const stale = !resolved && isStale(report, now);
            const highlighted = unassigned || stale;
            const saving = savingId === report.id;
            const locationParts = parseLocationParts(report.location);
            const pincode = report.pincode ?? locationParts.pincode;
            const areaText = report.area ?? locationParts.areaText;

            return (
              <tr
                key={report.id}
                data-testid="report-row"
                data-attention={highlighted ? "true" : "false"}
                className={cn(
                  "border-b align-top last:border-b-0",
                  resolved && "opacity-60",
                  unassigned && stale && "bg-critical-soft/55",
                  highlighted && !(unassigned && stale) && "bg-warning-soft/55",
                )}
              >
                <td className="px-3 py-3">
                  <PriorityBadge score={report.priority_score} />
                </td>
                <td className="max-w-68 px-3 py-3">
                  <div className="flex flex-wrap items-start gap-1.5">
                    {pincode ? (
                      <span
                        data-testid="row-pincode-badge"
                        className="shrink-0 rounded-sm border border-input bg-secondary px-1.5 py-0.5 font-mono text-xs font-semibold"
                      >
                        {pincode}
                      </span>
                    ) : null}
                    <p className="font-medium leading-snug">{areaText}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Reported by {report.reporter_name}
                  </p>
                  {report.notes ? (
                    <p className="mt-1 text-xs text-muted-foreground">{report.notes}</p>
                  ) : null}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      data-testid="disaster-type-badge"
                      className="rounded-sm border border-primary/30 bg-secondary px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground"
                    >
                      {report.disasterType}
                    </span>
                    <span className="font-medium">{report.incident_type}</span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    Urgency {report.urgency}/5
                  </p>
                </td>
                <td className="px-3 py-3 font-mono tabular-nums">{report.people_affected}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <TimePair report={report} outOfOrder={outOfOrderIds.has(report.id)} />
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <div className="flex flex-col items-start gap-1">
                    {report.duplicate_count > 1 ? (
                      <span
                        data-testid="duplicate-badge"
                        className="rounded-sm border border-primary px-2 py-0.5 font-mono text-xs font-semibold"
                      >
                        {report.duplicate_count}x merged
                      </span>
                    ) : null}
                    {report.possible_duplicate_of ? (
                      <span
                        data-testid="possible-duplicate-badge"
                        className="rounded-sm border border-warning bg-warning-soft px-2 py-0.5 font-mono text-xs font-semibold text-warning-foreground"
                      >
                        Possible dup (&lt;100m)
                      </span>
                    ) : null}
                    {report.duplicate_count <= 1 && !report.possible_duplicate_of ? (
                      <span className="font-mono text-xs text-muted-foreground">Single</span>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <select
                    aria-label={`Status for ${report.location}`}
                    className={selectClass}
                    value={report.status}
                    disabled={saving}
                    onChange={(event) => {
                      const next = API_STATUSES.find((s) => s === event.target.value);
                      if (next) onChange(report, { status: next });
                    }}
                  >
                    {API_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  {unassigned ? (
                    <p className="mt-1 font-mono text-xs font-semibold text-warning-foreground uppercase">
                      UNASSIGNED
                    </p>
                  ) : null}
                  {stale ? (
                    <p className="mt-0.5 font-mono text-xs font-semibold text-critical">
                      Untouched &gt;10 min
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-3">
                  <select
                    aria-label={`Team for ${report.location}`}
                    className={selectClass}
                    value={report.assigned_to ?? "None"}
                    disabled={saving}
                    onChange={(event) => {
                      const value = event.target.value;
                      onChange(report, {
                        assigned_to: value === "None" ? null : value,
                      });
                    }}
                  >
                    {TEAMS.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
