import { describe, expect, it } from "vitest";

import { findOutOfOrderIds, needsAttention, splitByResolved } from "@/lib/dashboard";
import { parseOutbox } from "@/lib/outbox";
import { reportInputSchema } from "@/lib/reports";
import type { FieldReport } from "@/lib/reports-api";

const valid = {
  reporter_name: "Meera Nair",
  location: "Riverside Colony",
  incident_type: "Medical",
  urgency: 4,
  people_affected: 5,
  notes: "",
};

describe("report form validation", () => {
  it("accepts a complete report", () => {
    expect(reportInputSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects empty submissions", () => {
    const result = reportInputSchema.safeParse({
      reporter_name: "   ",
      location: "",
      incident_type: "",
      urgency: undefined,
      people_affected: undefined,
      notes: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects zero or negative people affected", () => {
    expect(reportInputSchema.safeParse({ ...valid, people_affected: -3 }).success).toBe(false);
    expect(reportInputSchema.safeParse({ ...valid, people_affected: 0 }).success).toBe(false);
    expect(reportInputSchema.safeParse({ ...valid, people_affected: 1 }).success).toBe(true);
  });

  it("only allows urgency 1 to 5", () => {
    expect(reportInputSchema.safeParse({ ...valid, urgency: 0 }).success).toBe(false);
    expect(reportInputSchema.safeParse({ ...valid, urgency: 6 }).success).toBe(false);
  });
});

const NOW = Date.parse("2026-12-11T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function report(overrides: Partial<FieldReport>): FieldReport {
  return {
    id: "r1",
    client_uuid: "c1",
    dedup_key: "k",
    reporter_name: "A",
    location: "Riverside Colony",
    incident_type: "Medical",
    urgency: 3,
    people_affected: 4,
    notes: "",
    status: "Assigned",
    assigned_team: "Medical Unit 2",
    duplicate_count: 1,
    priority_score: 40,
    created_at_device: minutesAgo(5),
    synced_at_server: minutesAgo(5),
    last_updated_at: minutesAgo(5),
    ...overrides,
  };
}

describe("needs attention", () => {
  it("flags unassigned requests", () => {
    expect(needsAttention(report({ status: "Unassigned" }), NOW)).toBe(true);
  });

  it("flags requests not updated in over 15 minutes", () => {
    expect(needsAttention(report({ last_updated_at: minutesAgo(16) }), NOW)).toBe(true);
    expect(needsAttention(report({ last_updated_at: minutesAgo(14) }), NOW)).toBe(false);
  });

  it("leaves resolved requests alone", () => {
    expect(
      needsAttention(report({ status: "Resolved", last_updated_at: minutesAgo(60) }), NOW),
    ).toBe(false);
  });
});

describe("resolved archive", () => {
  it("moves resolved cases out of the priority queue and keeps them in the archive", () => {
    const open = report({ id: "open", status: "In Progress" });
    const done = report({ id: "done", status: "Resolved" });
    const { queue, archive } = splitByResolved([open, done]);
    expect(queue.map((r) => r.id)).toEqual(["open"]);
    expect(archive.map((r) => r.id)).toEqual(["done"]);
  });
});

describe("out-of-order arrivals", () => {
  it("flags a report that arrived after a later field event", () => {
    const onTime = report({
      id: "on-time",
      created_at_device: minutesAgo(10),
      synced_at_server: minutesAgo(10),
    });
    const late = report({
      id: "late",
      created_at_device: minutesAgo(45),
      synced_at_server: minutesAgo(1),
    });
    expect([...findOutOfOrderIds([late, onTime])]).toEqual(["late"]);
  });
});

describe("saved outbox", () => {
  it("puts a report caught mid-send back to pending and skips broken entries", () => {
    const raw = JSON.stringify([
      {
        ...valid,
        id: "1",
        client_uuid: "u",
        created_at_device: minutesAgo(1),
        status: "sending",
        attempts: 1,
      },
      { nonsense: true },
    ]);
    const items = parseOutbox(raw);
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("pending");
  });
});
