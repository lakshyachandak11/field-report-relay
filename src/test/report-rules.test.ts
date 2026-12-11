import { describe, expect, it } from "vitest";

import { filterAndSortReports, findOutOfOrderIds, needsAttention, splitByResolved } from "@/lib/dashboard";
import { createOutboxItem, parseOutbox } from "@/lib/outbox";
import { computePriorityScore, reportInputSchema, type FieldReport, type ReportInput } from "@/lib/reports";

const valid: ReportInput = {
  reporter_name: "Meera Nair",
  location: "560034 - Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks), Jakkasandra",
  disasterType: "Flood",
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
      disasterType: "",
      incident_type: "",
      urgency: undefined,
      people_affected: undefined,
      notes: "",
    });
    expect(result.success).toBe(false);
  });

  it("requires a valid disasterType", () => {
    expect(
      reportInputSchema.safeParse({ ...valid, disasterType: "Volcano" }).success,
    ).toBe(false);
    expect(
      reportInputSchema.safeParse({ ...valid, disasterType: "Storm" }).success,
    ).toBe(true);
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
const minutesAgo = (minutes: number) => NOW - minutes * 60_000;
const isoMinutesAgo = (minutes: number) => new Date(minutesAgo(minutes)).toISOString();

function report(overrides: Partial<FieldReport>): FieldReport {
  return {
    id: "r1",
    client_uuid: "c1",
    disasterType: "Flood",
    category: "Medical",
    incident_type: "Medical",
    urgency: 3,
    people_affected: 4,
    location: "560034 - Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks), Jakkasandra",
    coords: { lat: 12.9352, lng: 77.6245 },
    notes: "",
    reporter_name: "A",
    client_timestamp: minutesAgo(5),
    status: "ASSIGNED",
    assigned_to: "Medical Unit 2",
    last_updated: minutesAgo(5),
    priority_score: 58,
    possible_duplicate_of: null,
    duplicate_count: 1,
    created_at_device: isoMinutesAgo(5),
    synced_at_server: isoMinutesAgo(5),
    ...overrides,
  };
}

describe("priority scoring formula", () => {
  it("computes (urgency * 15) + (people_affected * 2) + age_in_minutes", () => {
    // 4*15 + 12*2 + 4 = 60 + 24 + 4 = 88
    expect(computePriorityScore(4, 12, minutesAgo(4), NOW)).toBe(88);
  });
});

describe("needs attention", () => {
  it("flags UNASSIGNED requests", () => {
    expect(needsAttention(report({ status: "UNASSIGNED" }), NOW)).toBe(true);
  });

  it("flags requests untouched for over 10 minutes", () => {
    expect(needsAttention(report({ last_updated: minutesAgo(11) }), NOW)).toBe(true);
    expect(needsAttention(report({ last_updated: minutesAgo(9) }), NOW)).toBe(false);
  });

  it("leaves resolved requests alone", () => {
    expect(
      needsAttention(report({ status: "RESOLVED", last_updated: minutesAgo(60) }), NOW),
    ).toBe(false);
  });
});

describe("resolved archive", () => {
  it("moves resolved cases out of the priority queue and keeps them in the archive", () => {
    const open = report({ id: "open", status: "IN_PROGRESS" });
    const done = report({ id: "done", status: "RESOLVED" });
    const { queue, archive } = splitByResolved([open, done]);
    expect(queue.map((r) => r.id)).toEqual(["open"]);
    expect(archive.map((r) => r.id)).toEqual(["done"]);
  });
});

describe("out-of-order arrivals", () => {
  it("flags a report that arrived after a later field event", () => {
    const onTime = report({
      id: "on-time",
      client_timestamp: minutesAgo(10),
      created_at_device: isoMinutesAgo(10),
      synced_at_server: isoMinutesAgo(10),
    });
    const late = report({
      id: "late",
      client_timestamp: minutesAgo(45),
      created_at_device: isoMinutesAgo(45),
      synced_at_server: isoMinutesAgo(1),
    });
    expect([...findOutOfOrderIds([late, onTime])]).toEqual(["late"]);
  });
});

describe("coordinator queue filtering", () => {
  it("filters by disasterType and helpType", () => {
    const floodMed = report({ id: "a", disasterType: "Flood", incident_type: "Medical" });
    const stormRescue = report({ id: "b", disasterType: "Storm", incident_type: "Rescue" });
    expect(
      filterAndSortReports(
        [floodMed, stormRescue],
        { locationQuery: "", disasterType: "Storm", helpType: "ALL" },
        "priority",
      ).map((r) => r.id),
    ).toEqual(["b"]);
    expect(
      filterAndSortReports(
        [floodMed, stormRescue],
        { locationQuery: "", disasterType: "ALL", helpType: "Medical" },
        "priority",
      ).map((r) => r.id),
    ).toEqual(["a"]);
  });
});

describe("saved outbox", () => {
  it("creates new items with crypto UUID, exact client_timestamp, and status PENDING", () => {
    const item = createOutboxItem(valid, 1733900000123);
    expect(item.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(item.client_uuid).toBe(item.id);
    expect(item.client_timestamp).toBe(1733900000123);
    expect(item.status).toBe("PENDING");
  });

  it("puts a report caught mid-send back to PENDING and skips broken entries", () => {
    const raw = JSON.stringify([
      {
        ...valid,
        id: "1",
        client_uuid: "u",
        client_timestamp: 1733900000000,
        created_at_device: isoMinutesAgo(1),
        status: "SYNCING",
        attempts: 1,
      },
      {
        ...valid,
        id: "2",
        client_uuid: "u2",
        created_at_device: isoMinutesAgo(2),
        status: "sending",
        attempts: 1,
      },
      { nonsense: true },
    ]);
    const items = parseOutbox(raw);
    expect(items).toHaveLength(2);
    expect(items[0]?.status).toBe("PENDING");
    expect(items[0]?.client_timestamp).toBe(1733900000000);
    expect(items[1]?.status).toBe("PENDING");
  });
});
