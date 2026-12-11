import { Link } from "@tanstack/react-router";

import { cn } from "@/lib/utils";
import type { ConnectionState, NetworkSettings } from "@/lib/network-sim";

import { NetworkPanel } from "./NetworkPanel";

export type HubView = "reporter" | "coordinator";

interface HubHeaderProps {
  view: HubView;
  waitingCount: number;
  network: NetworkSettings;
  onStateChange: (state: ConnectionState) => void;
  onPacketLossChange: (value: number) => void;
  onDelayChange: (value: number) => void;
}

const tabClass = (active: boolean) =>
  cn(
    "inline-flex min-h-9 items-center gap-2 rounded-sm px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent",
    active ? "bg-accent text-accent-foreground" : "text-topbar-muted hover:text-topbar-foreground",
  );

export function HubHeader({ view, waitingCount, network, ...handlers }: HubHeaderProps) {
  return (
    <header className="sticky top-0 z-40 bg-topbar text-topbar-foreground shadow-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
          <div className="min-w-0">
            <p className="font-display text-2xl leading-none font-semibold tracking-wide uppercase">
              Field Response Hub
            </p>
            <p className="label-caps mt-1 text-topbar-muted">Low-connectivity reporting</p>
          </div>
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
          </nav>
        </div>
        <NetworkPanel network={network} {...handlers} />
      </div>
    </header>
  );
}
