import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { effectivePacketLoss, isOffline, type NetworkSettings } from "@/lib/network-sim";
import { REPORTS_QUERY_KEY, seedDemoReports } from "@/lib/reports-api";
import { cn } from "@/lib/utils";

export type HubView = "reporter" | "coordinator" | "demo";

interface HubHeaderProps {
  view: HubView;
  waitingCount: number;
  network: NetworkSettings;
}

const tabClass = (active: boolean) =>
  cn(
    "inline-flex min-h-9 items-center gap-2 rounded-sm px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent",
    active ? "bg-accent text-accent-foreground" : "text-topbar-muted hover:text-topbar-foreground",
  );

export function HubHeader({ view, waitingCount, network }: HubHeaderProps) {
  const queryClient = useQueryClient();
  const seedMutation = useMutation({
    mutationFn: seedDemoReports,
    onSuccess: (data) => {
      queryClient.setQueryData(REPORTS_QUERY_KEY, data.reports);
      void queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY });
      toast.success(`Seeded ${data.seeded} flood reports (including stale >15m alerts).`);
    },
    onError: (error) => {
      toast.error(`Could not seed demo data: ${error.message}`);
    },
  });

  const offline = isOffline(network);
  const loss = effectivePacketLoss(network);
  const signalDot = offline
    ? "bg-signal-offline"
    : loss > 0 || network.delayMs >= 1000
      ? "bg-signal-weak"
      : "bg-signal-online";
  const signalText = offline
    ? "Offline"
    : loss > 0
      ? `Chaos (${loss}% loss)`
      : `Online (${network.delayMs}ms)`;

  return (
    <header className="sticky top-0 z-40 bg-topbar text-topbar-foreground shadow-md">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
          <div className="min-w-0">
            <p className="font-display text-2xl leading-none font-bold tracking-tight text-topbar-foreground sm:text-[1.65rem]">
              Crisis <span className="font-semibold text-accent">Sync</span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <p className="label-caps text-topbar-muted">Low-connectivity reporting</p>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-topbar-border bg-topbar-raised px-1.5 py-0.5 font-mono text-[0.6875rem] text-topbar-foreground">
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", signalDot)} />
                {signalText}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="seed-demo-button"
              disabled={seedMutation.isPending}
              onClick={() => seedMutation.mutate()}
              className="inline-flex min-h-9 items-center rounded-md border border-accent/70 bg-topbar-raised px-3 text-sm font-semibold whitespace-nowrap text-accent transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
            >
              {seedMutation.isPending ? "Seeding…" : "Seed Demo Data"}
            </button>

            <nav
              aria-label="View"
              className="inline-flex rounded-md border border-topbar-border p-0.5"
            >
              <Link
                to="/"
                search={{}}
                aria-current={view === "reporter" ? "page" : undefined}
                className={tabClass(view === "reporter")}
              >
                Field Reporter View
                {waitingCount > 0 ? (
                  <span
                    className="rounded-sm bg-topbar px-1.5 font-mono text-xs text-topbar-foreground"
                    aria-label={`${waitingCount} waiting to sync`}
                  >
                    {waitingCount}
                  </span>
                ) : null}
              </Link>
              <Link
                to="/"
                search={{ view: "coordinator" }}
                aria-current={view === "coordinator" ? "page" : undefined}
                className={tabClass(view === "coordinator")}
              >
                Coordinator Dashboard
              </Link>
              <Link
                to="/demo"
                aria-current={view === "demo" ? "page" : undefined}
                className={tabClass(view === "demo")}
              >
                Split Demo
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </header>
  );
}
