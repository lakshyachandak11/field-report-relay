import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { CoordinatorDashboard } from "@/components/hub/CoordinatorDashboard";
import { HubHeader, type HubView } from "@/components/hub/HubHeader";
import { NetworkChaosBar } from "@/components/hub/NetworkChaosBar";
import { ReporterView } from "@/components/hub/ReporterView";
import { useOutbox } from "@/hooks/use-outbox";
import {
  DEFAULT_NETWORK,
  DELAY_MAX_MS,
  PACKET_LOSS_MAX,
  clamp,
  toggleOffline,
  type NetworkSettings,
} from "@/lib/network-sim";
import { needsSync } from "@/lib/outbox";

const DESCRIPTION =
  "Report emergencies from the field with weak or no signal, and coordinate the response from one priority queue.";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  validateSearch: z.object({ view: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Field Response Hub — Low-Connectivity Reporting" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Field Response Hub — Low-Connectivity Reporting" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const search = Route.useSearch();
  const view: HubView = search.view === "coordinator" ? "coordinator" : "reporter";
  const [network, setNetwork] = useState<NetworkSettings>(DEFAULT_NETWORK);
  const outbox = useOutbox(network);
  const waitingCount = outbox.items.filter(needsSync).length;

  return (
    <div className="min-h-screen bg-background">
      <HubHeader view={view} waitingCount={waitingCount} network={network} />
      <main className="mx-auto max-w-7xl px-4 py-6 pb-72 sm:px-6">
        {view === "coordinator" ? <CoordinatorDashboard /> : <ReporterView outbox={outbox} />}
      </main>
      <NetworkChaosBar
        network={network}
        telemetry={outbox.telemetry}
        onOfflineToggle={(offline) => setNetwork((prev) => toggleOffline(prev, offline))}
        onPacketLossChange={(value) =>
          setNetwork((prev) => {
            const packetLoss = clamp(value, 0, PACKET_LOSS_MAX);
            const nextState =
              prev.state === "offline"
                ? "offline"
                : packetLoss > 0 || prev.delayMs >= 1000
                  ? "weak"
                  : "online";
            return { ...prev, state: nextState, packetLoss };
          })
        }
        onDelayChange={(value) =>
          setNetwork((prev) => {
            const delayMs = clamp(value, 0, DELAY_MAX_MS);
            const nextState =
              prev.state === "offline"
                ? "offline"
                : prev.packetLoss > 0 || delayMs >= 1000
                  ? "weak"
                  : "online";
            return { ...prev, state: nextState, delayMs };
          })
        }
        onSelectPreset={(preset) => setNetwork(preset.settings)}
        onClearTelemetry={outbox.clearTelemetry}
      />
    </div>
  );
}
