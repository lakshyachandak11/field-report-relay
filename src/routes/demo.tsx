import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { CoordinatorDashboard } from "@/components/hub/CoordinatorDashboard";
import { HubHeader } from "@/components/hub/HubHeader";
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
  "Split-screen Field Reporter + Chaos Simulator alongside the live Coordinator Hub.";

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [
      { title: "Split Demo — Field Response Hub" },
      { name: "description", content: DESCRIPTION },
    ],
  }),
  component: SplitDemoPage,
});

function SplitDemoPage() {
  const [network, setNetwork] = useState<NetworkSettings>(DEFAULT_NETWORK);
  const outbox = useOutbox(network);
  const waitingCount = outbox.items.filter(needsSync).length;

  return (
    <div className="min-h-screen bg-background">
      <HubHeader view="demo" waitingCount={waitingCount} network={network} />
      <main className="mx-auto max-w-[1600px] px-4 py-6 pb-72 sm:px-6">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:items-start">
          <div className="space-y-2">
            <p className="label-caps text-muted-foreground">
              Field Device · Offline-First Outbox + Chaos Simulator
            </p>
            <ReporterView outbox={outbox} stacked />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="label-caps text-muted-foreground">
              Headquarters · Live Coordinator Hub (3s polling)
            </p>
            <CoordinatorDashboard />
          </div>
        </div>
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
