import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { effectivePacketLoss, isPacketDropped, type NetworkSettings } from "@/lib/network-sim";
import { loadOutbox, needsSync, saveOutbox, toPayload, type OutboxItem } from "@/lib/outbox";
import { isIncidentType, type ReportInput, type ReportPayload } from "@/lib/reports";
import { listReports, REPORTS_QUERY_KEY, syncReport } from "@/lib/reports-api";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not reach the server";
}

/** The device's outbox: saved locally first, sent through the simulated network. */
export function useOutbox(network: NetworkSettings) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [burstRunning, setBurstRunning] = useState(false);

  const itemsRef = useRef<OutboxItem[]>([]);
  const networkRef = useRef(network);
  const inFlight = useRef(new Set<string>());
  const flushing = useRef(false);
  const previousState = useRef(network.state);

  const commit = useCallback((update: (prev: OutboxItem[]) => OutboxItem[]) => {
    const next = update(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
    saveOutbox(next);
  }, []);

  const patch = useCallback(
    (id: string, changes: Partial<OutboxItem>) => {
      commit((prev) => prev.map((item) => (item.id === id ? { ...item, ...changes } : item)));
    },
    [commit],
  );

  const sendItem = useCallback(
    async (id: string) => {
      const item = itemsRef.current.find((entry) => entry.id === id);
      if (!item || item.status === "synced" || inFlight.current.has(id)) return;
      if (networkRef.current.state === "offline") return;

      inFlight.current.add(id);
      patch(id, { status: "sending", attempts: item.attempts + 1, last_error: undefined });
      try {
        await wait(networkRef.current.delayMs);
        const net = networkRef.current;
        if (net.state === "offline") {
          patch(id, { status: "pending", last_error: "Connection lost before sending" });
          return;
        }
        if (isPacketDropped(effectivePacketLoss(net), Math.random())) {
          patch(id, { status: "failed", last_error: "Packet dropped in transit" });
          return;
        }
        const result = await syncReport(toPayload(item));
        patch(id, {
          status: "synced",
          last_error: undefined,
          outcome: result.outcome,
          duplicate_count: result.duplicate_count,
          synced_at_server: result.synced_at_server,
        });
        void queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY });
      } catch (error) {
        patch(id, { status: "failed", last_error: errorMessage(error) });
      } finally {
        inFlight.current.delete(id);
      }
    },
    [patch, queryClient],
  );

  /** Sends every pending and failed report, oldest first. */
  const syncAll = useCallback(
    async (options?: { silent?: boolean }) => {
      if (networkRef.current.state === "offline") {
        if (!options?.silent) {
          toast.info("You're offline. Reports stay in the outbox until the connection returns.");
        }
        return;
      }
      if (flushing.current) return;
      const queue = itemsRef.current
        .filter(needsSync)
        .toSorted((a, b) => a.created_at_device.localeCompare(b.created_at_device));
      if (queue.length === 0) {
        if (!options?.silent) toast.info("Nothing to sync. The outbox is up to date.");
        return;
      }
      flushing.current = true;
      setSyncing(true);
      try {
        for (const entry of queue) {
          await sendItem(entry.id);
        }
        const ids = new Set(queue.map((entry) => entry.id));
        const after = itemsRef.current.filter((entry) => ids.has(entry.id));
        const synced = after.filter((entry) => entry.status === "synced").length;
        const left = after.length - synced;
        if (left === 0) toast.success(`Synced ${synced} report${synced === 1 ? "" : "s"}.`);
        else toast.warning(`Synced ${synced} of ${after.length}. ${left} still waiting — retry.`);
      } finally {
        flushing.current = false;
        setSyncing(false);
      }
    },
    [sendItem],
  );

  // Load what was saved on this device.
  useEffect(() => {
    const saved = loadOutbox();
    itemsRef.current = saved;
    setItems(saved);
    setReady(true);
  }, []);

  // Keep the latest network settings for in-flight sends, and flush the moment
  // the connection comes back online.
  useEffect(() => {
    networkRef.current = network;
    const wasOnline = previousState.current === "online";
    previousState.current = network.state;
    if (network.state === "online" && !wasOnline) {
      void syncAll({ silent: true });
    }
  }, [network, syncAll]);

  const submit = useCallback(
    (input: ReportInput) => {
      const item: OutboxItem = {
        ...input,
        id: crypto.randomUUID(),
        client_uuid: crypto.randomUUID(),
        created_at_device: new Date().toISOString(),
        status: "pending",
        attempts: 0,
      };
      commit((prev) => [item, ...prev]);
      if (networkRef.current.state === "offline") {
        toast.info("Saved on this device. It will send when you're back online.");
        return;
      }
      void sendItem(item.id);
    },
    [commit, sendItem],
  );

  /** Sends a test copy straight to the server and records what the server did with it. */
  const sendTest = useCallback(
    async (payload: ReportPayload, kind: "duplicate" | "delayed") => {
      const id = crypto.randomUUID();
      commit((prev) => [
        { ...payload, id, status: "sending", attempts: 1, test_kind: kind },
        ...prev,
      ]);
      try {
        await wait(networkRef.current.delayMs);
        const result = await syncReport(payload);
        patch(id, {
          status: "synced",
          outcome: result.outcome,
          duplicate_count: result.duplicate_count,
          synced_at_server: result.synced_at_server,
        });
        return result;
      } catch (error) {
        patch(id, { status: "failed", last_error: errorMessage(error) });
        return null;
      }
    },
    [commit, patch],
  );

  const runBurstTest = useCallback(async () => {
    if (networkRef.current.state === "offline") {
      toast.error("Go online or to weak signal first — the burst test needs to reach the server.");
      return;
    }
    setBurstRunning(true);
    try {
      let original: ReportPayload | null = null;
      const local = itemsRef.current.find(
        (entry) => entry.status === "synced" && entry.test_kind === undefined,
      );
      if (local) {
        original = toPayload(local);
      } else {
        const existing = (await listReports()).find((row) => isIncidentType(row.incident_type));
        if (existing && isIncidentType(existing.incident_type)) {
          original = {
            client_uuid: existing.client_uuid,
            created_at_device: existing.created_at_device,
            reporter_name: existing.reporter_name,
            location: existing.location,
            incident_type: existing.incident_type,
            urgency: existing.urgency,
            people_affected: existing.people_affected,
            notes: existing.notes,
          };
        }
      }
      if (!original) {
        toast.error("Sync at least one report first, then run the burst test.");
        return;
      }

      const delayed: ReportPayload = {
        client_uuid: crypto.randomUUID(),
        created_at_device: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
        reporter_name: "Relay Node 7",
        location: `Central Highway - Km ${10 + Math.floor(Math.random() * 90)}`,
        incident_type: "Rescue",
        urgency: 4,
        people_affected: 6,
        notes: "Delayed relay: this message was held on a device for 45 minutes during an outage.",
      };

      const [duplicateResult, delayedResult] = await Promise.all([
        sendTest(original, "duplicate"),
        sendTest(delayed, "delayed"),
      ]);
      void queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY });

      if (duplicateResult && delayedResult) {
        toast.success(
          `Burst handled: duplicate merged (${duplicateResult.duplicate_count}x), late report filed by its field time.`,
        );
      } else {
        toast.error("Part of the burst did not reach the server. Check the outbox.");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBurstRunning(false);
    }
  }, [queryClient, sendTest]);

  const clearSynced = useCallback(() => {
    commit((prev) => prev.filter((item) => item.status !== "synced"));
  }, [commit]);

  return { items, ready, syncing, burstRunning, submit, syncAll, runBurstTest, clearSynced };
}

export type Outbox = ReturnType<typeof useOutbox>;
