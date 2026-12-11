import { format } from "date-fns";

import { cn } from "@/lib/utils";
import { formatDelay, isStale } from "@/lib/dashboard";
import { CRITICAL_SCORE, STATUSES, TEAMS } from "@/lib/reports";
import type { FieldReport } from "@/lib/reports-api";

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
  const device = new Date(report.created_at_device);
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
  onChange: (report: FieldReport, changes: { status?: string; assigned_team?: string }) => void;
}

const selectClass =
  "min-h-9 w-full min-w-36 rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";

export function PriorityTable({
  reports,
  outOfOrderIds,
  now,
  savingId,
  onChange,
}: PriorityTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[60rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b bg-secondary">
            {[
              "Priority",
              "Location",
              "Incident",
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
            const resolved = report.status === "Resolved";
            const saving = savingId === report.id;
            return (
              <tr
                key={report.id}
                data-testid="report-row"
                className={cn("border-b align-top last:border-b-0", resolved && "opacity-60")}
              >
                <td className="px-3 py-3">
                  <PriorityBadge score={report.priority_score} />
                </td>
                <td className="max-w-64 px-3 py-3">
                  <p className="font-medium">{report.location}</p>
                  <p className="text-xs text-muted-foreground">
                    Reported by {report.reporter_name}
                  </p>
                  {report.notes ? (
                    <p className="mt-1 text-xs text-muted-foreground">{report.notes}</p>
                  ) : null}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <p className="font-medium">{report.incident_type}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    Urgency {report.urgency}/5
                  </p>
                </td>
                <td className="px-3 py-3 font-mono tabular-nums">{report.people_affected}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <TimePair report={report} outOfOrder={outOfOrderIds.has(report.id)} />
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {report.duplicate_count > 1 ? (
                    <span
                      data-testid="duplicate-badge"
                      className="rounded-sm border border-primary px-2 py-0.5 font-mono text-xs font-semibold"
                    >
                      {report.duplicate_count}x merged
                    </span>
                  ) : (
                    <span className="font-mono text-xs text-muted-foreground">Single</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <select
                    aria-label={`Status for ${report.location}`}
                    className={selectClass}
                    value={report.status}
                    disabled={saving}
                    onChange={(event) => onChange(report, { status: event.target.value })}
                  >
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                  {!resolved && isStale(report, now) ? (
                    <p className="mt-1 font-mono text-xs font-semibold text-critical">
                      No update in 15+ min
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-3">
                  <select
                    aria-label={`Team for ${report.location}`}
                    className={selectClass}
                    value={report.assigned_team}
                    disabled={saving}
                    onChange={(event) => onChange(report, { assigned_team: event.target.value })}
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
