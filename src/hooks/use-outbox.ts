import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  MAX_AUTO_RETRIES,
  TELEMETRY_MAX_EVENTS,
  computeBackoffDelayMs,
  effectivePacketLoss,
  isPacketDropped,
  type NetworkSettings,
  type TelemetryEvent,
} from "@/lib/network-sim";
import {
  compareOutboxPriority,
  createOutboxItem,
  loadOutbox,
  needsSync,
  saveOutbox,
  toApiSyncPayload,
  type OutboxItem,
} from "@/lib/outbox";
import {
  extractLocationMetadata,
  resolveZoneCoords,
  toApiCategory,
  type ApiSyncPayload,
  type ReportInput,
} from "@/lib/reports";
import { REPORTS_QUERY_KEY, syncReportsHttp } from "@/lib/reports-api";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not reach /api/reports/sync";
}

function cryptoJitterUnit(): number {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return (buf[0] ?? 0) / 0x1_0000_0000;
    }
  } catch {
    // Fallback to zero jitter if crypto is unavailable.
  }
  return 0;
}

/** The device's outbox: saved locally first, sent through the Network Chaos Simulator. */
export function useOutbox(network: NetworkSettings) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [burstRunning, setBurstRunning] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);

  const itemsRef = useRef<OutboxItem[]>([]);
  const networkRef = useRef(network);
  const inFlight = useRef(new Set<string>());
  const flushing = useRef(false);
  const previousState = useRef(network.state);
  const retryTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sendItemRef = useRef<
    ((id: string, options?: { isRetry?: boolean }) => Promise<void>) | null
  >(null);

  const clearBackoffTimer = useCallback((id: string) => {
    const existing = retryTimers.current.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      retryTimers.current.delete(id);
    }
  }, []);

  const clearAllBackoffTimers = useCallback(() => {
    for (const timer of retryTimers.current.values()) {
      clearTimeout(timer);
    }
    retryTimers.current.clear();
  }, []);

  const pushTelemetry = useCallback((event: Omit<TelemetryEvent, "id" | "timestamp">) => {
    const entry: TelemetryEvent = {
      ...event,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    };
    setTelemetry((prev) => [entry, ...prev].slice(0, TELEMETRY_MAX_EVENTS));
  }, []);

  const clearTelemetry = useCallback(() => {
    setTelemetry([]);
  }, []);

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

  const scheduleAutoRetry = useCallback(
    (item: OutboxItem, attemptNumber: number) => {
      if (attemptNumber > MAX_AUTO_RETRIES) return;
      if (networkRef.current.state === "offline") return;
      clearBackoffTimer(item.id);
      const delayMs = computeBackoffDelayMs(attemptNumber, cryptoJitterUnit());
      const timer = setTimeout(() => {
        retryTimers.current.delete(item.id);
        if (networkRef.current.state === "offline") return;
        const runner = sendItemRef.current;
        if (runner) {
          void runner(item.id, { isRetry: true });
        }
      }, delayMs);
      retryTimers.current.set(item.id, timer);
    },
    [clearBackoffTimer],
  );

  const sendItem = useCallback(
    async (id: string, options?: { isRetry?: boolean }) => {
      const item = itemsRef.current.find((entry) => entry.id === id);
      if (!item || item.status === "SENT" || inFlight.current.has(id)) return;
      if (networkRef.current.state === "offline") {
        if (options?.isRetry) {
          pushTelemetry({
            kind: "DROPPED",
            reportId: item.client_uuid,
            location: item.location,
            attempt: item.attempts,
            packetLoss: 100,
            message: `Retry blocked for #${item.client_uuid.slice(0, 8)} (${item.location}) — Offline`,
          });
        }
        return;
      }

      clearBackoffTimer(id);
      const attemptNumber = item.attempts + 1;
      const isRetryAttempt = Boolean(options?.isRetry) || item.attempts > 0;
      inFlight.current.add(id);
      patch(id, { status: "SYNCING", attempts: attemptNumber, last_error: undefined });

      if (isRetryAttempt) {
        pushTelemetry({
          kind: "RETRY",
          reportId: item.client_uuid,
          location: item.location,
          attempt: attemptNumber,
          latencyMs: networkRef.current.delayMs,
          packetLoss: effectivePacketLoss(networkRef.current),
          message: `Retrying #${item.client_uuid.slice(0, 8)} (${item.location}) · attempt #${attemptNumber}`,
        });
      }

      try {
        const scheduledDelay = networkRef.current.delayMs;
        if (scheduledDelay > 0) {
          await wait(scheduledDelay);
        }
        const net = networkRef.current;
        if (net.state === "offline") {
          patch(id, { status: "PENDING", last_error: "Connection switched offline mid-flight" });
          pushTelemetry({
            kind: "DROPPED",
            reportId: item.client_uuid,
            location: item.location,
            attempt: attemptNumber,
            latencyMs: scheduledDelay,
            packetLoss: 100,
            message: `Dropped mid-flight #${item.client_uuid.slice(0, 8)} (${item.location}) — Offline`,
          });
          return;
        }

        const loss = effectivePacketLoss(net);
        if (isPacketDropped(loss, Math.random())) {
          patch(id, {
            status: "FAILED",
            last_error: `Packet dropped in transit (${loss}% simulated loss)`,
          });
          pushTelemetry({
            kind: "DROPPED",
            reportId: item.client_uuid,
            location: item.location,
            attempt: attemptNumber,
            latencyMs: scheduledDelay,
            packetLoss: loss,
            message: `Packet dropped #${item.client_uuid.slice(0, 8)} (${item.location}) at ${loss}% loss`,
          });
          scheduleAutoRetry(item, attemptNumber);
          return;
        }

        const result = await syncReportsHttp([toApiSyncPayload(item)]);
        clearBackoffTimer(id);
        patch(id, {
          status: "SENT",
          last_error: undefined,
          outcome: result.outcome,
          duplicate_count: result.duplicate_count,
          synced_at_server: result.synced_at_server,
        });
        pushTelemetry({
          kind: "SENT",
          reportId: item.client_uuid,
          location: item.location,
          attempt: attemptNumber,
          latencyMs: scheduledDelay,
          packetLoss: loss,
          message: `Synced #${item.client_uuid.slice(0, 8)} (${item.location}) -> /api/reports/sync (${scheduledDelay}ms)`,
        });
        void queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY });
      } catch (error) {
        const message = errorMessage(error);
        patch(id, { status: "FAILED", last_error: message });
        pushTelemetry({
          kind: "FAILED",
          reportId: item.client_uuid,
          location: item.location,
          attempt: attemptNumber,
          latencyMs: networkRef.current.delayMs,
          packetLoss: effectivePacketLoss(networkRef.current),
          message: `Sync failed #${item.client_uuid.slice(0, 8)} (${item.location}) — ${message}`,
        });
        scheduleAutoRetry(item, attemptNumber);
      } finally {
        inFlight.current.delete(id);
      }
    },
    [clearBackoffTimer, patch, pushTelemetry, queryClient, scheduleAutoRetry],
  );

  useEffect(() => {
    sendItemRef.current = sendItem;
  }, [sendItem]);

  useEffect(() => {
    return () => {
      clearAllBackoffTimers();
    };
  }, [clearAllBackoffTimers]);

  /** Sends every PENDING and FAILED report in priority order (Medical/Rescue & highest urgency first). */
  const syncAll = useCallback(
    async (options?: { silent?: boolean; isRetry?: boolean; onlyFailed?: boolean }) => {
      if (networkRef.current.state === "offline") {
        if (!options?.silent) {
          pushTelemetry({
            kind: "DROPPED",
            packetLoss: 100,
            message: "Sync aborted — Offline mode active; reports retained in localStorage",
          });
          toast.info("You're offline. Reports stay in the outbox until the connection returns.");
        }
        return;
      }
      if (flushing.current) return;
      const queue = itemsRef.current
        .filter((entry) => (options?.onlyFailed ? entry.status === "FAILED" : needsSync(entry)))
        .toSorted(compareOutboxPriority);
      if (queue.length === 0) {
        if (!options?.silent) toast.info("Nothing to sync. The outbox is up to date.");
        return;
      }
      flushing.current = true;
      setSyncing(true);
      try {
        for (const entry of queue) {
          await sendItem(entry.id, {
            isRetry: Boolean(options?.isRetry) || entry.status === "FAILED" || entry.attempts > 0,
          });
        }
        const ids = new Set(queue.map((entry) => entry.id));
        const after = itemsRef.current.filter((entry) => ids.has(entry.id));
        const sent = after.filter((entry) => entry.status === "SENT").length;
        const left = after.length - sent;
        if (!options?.silent) {
          if (left === 0) toast.success(`Sent ${sent} report${sent === 1 ? "" : "s"}.`);
          else toast.warning(`Sent ${sent} of ${after.length}. ${left} still waiting — retry.`);
        }
      } finally {
        flushing.current = false;
        setSyncing(false);
      }
    },
    [pushTelemetry, sendItem],
  );

  const retryNow = useCallback(() => {
    return syncAll({ isRetry: true });
  }, [syncAll]);

  const retryFailed = useCallback(() => {
    return syncAll({ isRetry: true, onlyFailed: true });
  }, [syncAll]);

  const retryItem = useCallback(
    (id: string) => {
      return sendItem(id, { isRetry: true });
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

  // Keep the latest network settings for in-flight sends, cancel backoff timers when offline,
  // and auto-flush in priority order when connectivity is restored.
  useEffect(() => {
    networkRef.current = network;
    const prev = previousState.current;
    previousState.current = network.state;
    if (network.state === "offline") {
      clearAllBackoffTimers();
      return;
    }
    const leftOffline = prev === "offline";
    const returnedHealthyOnline = network.state === "online" && prev !== "online";
    if (leftOffline || returnedHealthyOnline) {
      void syncAll({ silent: true, isRetry: true });
    }
  }, [clearAllBackoffTimers, network, syncAll]);

  // Trigger priority-ordered batch sync when browser fires the native `online` event.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      if (networkRef.current.state !== "offline") {
        void syncAll({ silent: true, isRetry: true });
      }
    };
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [syncAll]);

  const submit = useCallback(
    (input: ReportInput) => {
      const item = createOutboxItem(input, Date.now(), crypto.randomUUID(), crypto.randomUUID());
      commit((prev) => [item, ...prev]);
      if (networkRef.current.state === "offline") {
        pushTelemetry({
          kind: "DROPPED",
          reportId: item.client_uuid,
          location: item.location,
          packetLoss: 100,
          message: `Saved #${item.client_uuid.slice(0, 8)} (${item.location}) as PENDING — Offline`,
        });
        toast.info("Saved on this device. It will send when you're back online.");
        return;
      }
      void sendItem(item.id, { isRetry: false });
    },
    [commit, pushTelemetry, sendItem],
  );

  /** Sends a test copy through the chaos simulator to /api/reports/sync. */
  const sendTest = useCallback(
    async (payload: ApiSyncPayload, kind: "duplicate" | "delayed") => {
      const localId = crypto.randomUUID();
      const item: OutboxItem = {
        id: localId,
        client_uuid: payload.client_uuid,
        idempotencyKey: payload.idempotencyKey ?? payload.client_uuid,
        client_timestamp: payload.client_timestamp,
        created_at_device: payload.created_at_device,
        reporter_name: payload.reporter_name,
        location: payload.location,
        disasterType: payload.disasterType,
        incident_type: payload.incident_type,
        urgency: payload.urgency,
        people_affected: payload.people_affected,
        notes: payload.notes,
        coords: payload.coords,
        status: "SYNCING",
        attempts: 1,
        test_kind: kind,
      };
      commit((prev) => [item, ...prev]);
      try {
        const scheduledDelay = networkRef.current.delayMs;
        if (scheduledDelay > 0) {
          await wait(scheduledDelay);
        }
        const net = networkRef.current;
        if (net.state === "offline") {
          patch(localId, { status: "PENDING", last_error: "Offline during burst test" });
          pushTelemetry({
            kind: "DROPPED",
            reportId: payload.client_uuid,
            location: payload.location,
            attempt: 1,
            packetLoss: 100,
            message: `Burst ${kind} #${payload.client_uuid.slice(0, 8)} queued PENDING — Offline`,
          });
          return null;
        }
        const loss = effectivePacketLoss(net);
        if (isPacketDropped(loss, Math.random())) {
          patch(localId, {
            status: "FAILED",
            last_error: `Packet dropped in transit (${loss}% simulated loss)`,
          });
          pushTelemetry({
            kind: "DROPPED",
            reportId: payload.client_uuid,
            location: payload.location,
            attempt: 1,
            latencyMs: scheduledDelay,
            packetLoss: loss,
            message: `Burst ${kind} packet dropped #${payload.client_uuid.slice(0, 8)} at ${loss}% loss`,
          });
          return null;
        }
        const result = await syncReportsHttp([payload]);
        patch(localId, {
          status: "SENT",
          outcome: result.outcome,
          duplicate_count: result.duplicate_count,
          synced_at_server: result.synced_at_server,
        });
        pushTelemetry({
          kind: "SENT",
          reportId: payload.client_uuid,
          location: payload.location,
          attempt: 1,
          latencyMs: scheduledDelay,
          packetLoss: loss,
          message: `Burst ${kind} synced #${payload.client_uuid.slice(0, 8)} (${scheduledDelay}ms)`,
        });
        return result;
      } catch (error) {
        const message = errorMessage(error);
        patch(localId, { status: "FAILED", last_error: message });
        pushTelemetry({
          kind: "FAILED",
          reportId: payload.client_uuid,
          location: payload.location,
          attempt: 1,
          latencyMs: networkRef.current.delayMs,
          packetLoss: effectivePacketLoss(networkRef.current),
          message: `Burst ${kind} failed #${payload.client_uuid.slice(0, 8)} — ${message}`,
        });
        return null;
      }
    },
    [commit, patch, pushTelemetry],
  );

  const runBurstTest = useCallback(async () => {
    if (networkRef.current.state === "offline") {
      toast.error("Go online first — the burst test needs an active link.");
      return;
    }
    setBurstRunning(true);
    try {
      const local = itemsRef.current.find((entry) => entry.test_kind === undefined);
      if (!local) {
        toast.error("Submit at least one report first, then run the burst test.");
        return;
      }
      const original = toApiSyncPayload(local);
      const delayedTs = Date.now() - 45 * 60 * 1000;
      const delayedUuid = crypto.randomUUID();
      const delayedLocation = "560037 - Marathahalli, Kundalahalli, Doddanekundi, Munnekolala";
      const { pincode: delayedPincode, area: delayedArea } = extractLocationMetadata(delayedLocation);
      const delayed: ApiSyncPayload = {
        id: delayedUuid,
        client_uuid: delayedUuid,
        idempotencyKey: delayedUuid,
        disasterType: "Flood",
        category: toApiCategory("Rescue"),
        incident_type: "Rescue",
        urgency: 4,
        people_affected: 6,
        location: delayedLocation,
        pincode: delayedPincode,
        area: delayedArea,
        coords: resolveZoneCoords(delayedLocation),
        notes: "Delayed relay: this message was held on a device for 45 minutes during an outage.",
        reporter_name: "Relay Node 7",
        client_timestamp: delayedTs,
        created_at_device: new Date(delayedTs).toISOString(),
        status: "UNASSIGNED",
        assigned_to: null,
        last_updated: delayedTs,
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
        toast.warning("Part of the burst dropped or failed. Check the Outbox Queue and retry.");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBurstRunning(false);
    }
  }, [queryClient, sendTest]);

  const clearSynced = useCallback(() => {
    commit((prev) => prev.filter((item) => item.status !== "SENT"));
  }, [commit]);

  return {
    items,
    ready,
    syncing,
    burstRunning,
    telemetry,
    submit,
    syncAll,
    retryNow,
    retryFailed,
    retryItem,
    runBurstTest,
    clearSynced,
    clearTelemetry,
  };
}

export type Outbox = ReturnType<typeof useOutbox>;
