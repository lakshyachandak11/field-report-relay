import { describe, expect, it } from "vitest";

import { fieldReportSchema } from "@/lib/reports";
import { createReportStore } from "@/lib/reports-store";

const NOW = Date.parse("2026-12-11T12:00:00Z");

describe("shared backend report store", () => {
  it("accepts a single report or array, deduplicates by id, and ignores older client_timestamp", () => {
    const store = createReportStore();

    // Single report sync
    const first = store.sync(
      {
        id: "r-1",
        disasterType: "Flood",
        category: "Medical",
        urgency: 4,
        people_affected: 5,
        location: "560001 - MG Road, Cubbon Park, Vidhana Soudha, Raj Bhavan",
        coords: { lat: 12.9756, lng: 77.6066 },
        notes: "Initial call",
        client_timestamp: NOW - 5 * 60_000,
      },
      NOW,
    );
    expect(first.outcome).toBe("inserted");

    // Array sync with exact duplicate + stale out-of-order update + newer update
    const stale = store.sync(
      [
        {
          id: "r-1",
          disasterType: "Flood",
          category: "Medical",
          urgency: 1,
          people_affected: 1,
          location: "560001 - MG Road, Cubbon Park, Vidhana Soudha, Raj Bhavan",
          coords: { lat: 12.9756, lng: 77.6066 },
          notes: "Stale older message",
          client_timestamp: NOW - 20 * 60_000,
        },
      ],
      NOW,
    );
    expect(stale.results[0]?.ignored).toBe(true);
    expect(stale.results[0]?.reason).toBe("older_client_timestamp");

    // Verify original data was preserved
    const storedAfterStale = store.list(NOW);
    expect(storedAfterStale).toHaveLength(1);
    expect(storedAfterStale[0]?.notes).toBe("Initial call");
    expect(storedAfterStale[0]?.urgency).toBe(4);
    expect(storedAfterStale[0]?.disasterType).toBe("Flood");

    // Exact timestamp duplicate increments duplicate_count
    store.sync(
      {
        id: "r-1",
        disasterType: "Flood",
        category: "Medical",
        urgency: 4,
        people_affected: 5,
        location: "560001 - MG Road, Cubbon Park, Vidhana Soudha, Raj Bhavan",
        coords: { lat: 12.9756, lng: 77.6066 },
        notes: "Initial call",
        client_timestamp: NOW - 5 * 60_000,
      },
      NOW,
    );
    expect(store.list(NOW)[0]?.duplicate_count).toBe(2);
  });

  it("flags nearby (<100m) same-category reports with possible_duplicate_of", () => {
    const store = createReportStore();
    store.sync(
      {
        id: "orig-1",
        disasterType: "Flood",
        category: "Trapped",
        urgency: 5,
        people_affected: 4,
        location: "560070 - Banashankari 2nd Stage, Padmanabhanagar, Yarab Nagar",
        coords: { lat: 12.9255, lng: 77.5698 },
        client_timestamp: NOW - 2 * 60_000,
      },
      NOW,
    );

    // ~35m away, same category -> flagged
    const nearbySame = store.sync(
      {
        id: "dup-near",
        disasterType: "Flood",
        category: "Trapped",
        urgency: 4,
        people_affected: 4,
        location: "560070 - Banashankari 2nd Stage, Padmanabhanagar, Yarab Nagar",
        coords: { lat: 12.9257, lng: 77.57 },
        client_timestamp: NOW - 60_000,
      },
      NOW,
    );
    expect(nearbySame.results[0]?.possible_duplicate_of).toBe("orig-1");

    // ~35m away, different category -> NOT flagged
    const nearbyDiff = store.sync(
      {
        id: "diff-cat",
        disasterType: "Storm",
        category: "Medical",
        urgency: 4,
        people_affected: 2,
        location: "560070 - Banashankari 2nd Stage, Padmanabhanagar, Yarab Nagar",
        coords: { lat: 12.9257, lng: 77.57 },
        client_timestamp: NOW - 30_000,
      },
      NOW,
    );
    expect(nearbyDiff.results[0]?.possible_duplicate_of).toBeNull();
  });

  it("sorts dynamically by priority_score = (urgency * 15) + (people_affected * 2) + age_in_minutes", () => {
    const store = createReportStore();
    store.sync(
      [
        {
          id: "low",
          disasterType: "Heatwave",
          category: "Food/Water",
          urgency: 1,
          people_affected: 2,
          location: "560004 - Basavanagudi, Lalbagh, Mavalli, Shankarapuram, VV Puram",
          client_timestamp: NOW - 1 * 60_000, // 15 + 4 + 1 = 20
        },
        {
          id: "high",
          disasterType: "Flood",
          category: "Medical",
          urgency: 4,
          people_affected: 12,
          location: "560066 - Whitefield, ITPL, Nallurhalli, Siddapura, Ramagondanahalli",
          client_timestamp: NOW - 4 * 60_000, // 60 + 24 + 4 = 88
        },
      ],
      NOW,
    );

    const list = store.list(NOW);
    expect(list.map((r) => r.id)).toEqual(["high", "low"]);
    expect(list[0]?.priority_score).toBe(88);
    expect(list[1]?.priority_score).toBe(20);
  });

  it("patches status, assigned_to, and refreshes last_updated", () => {
    const store = createReportStore();
    store.sync(
      {
        id: "r-patch",
        disasterType: "Storm",
        category: "Medical",
        urgency: 3,
        people_affected: 3,
        location: "560011 - Jayanagar (1st to 4th Block), Madhavan Park",
        client_timestamp: NOW - 30 * 60_000,
      },
      NOW,
    );

    const updated = store.patch(
      "r-patch",
      { status: "IN_PROGRESS", assigned_to: "Medical Unit 2" },
      NOW,
    );
    expect(updated?.status).toBe("IN_PROGRESS");
    expect(updated?.assigned_to).toBe("Medical Unit 2");
    expect(updated?.last_updated).toBe(NOW);
  });

  it("seeds 8 realistic flood reports including >15m unassigned stale reports", () => {
    const store = createReportStore();
    const seeded = store.seed(NOW);
    expect(seeded).toHaveLength(8);
    const oldUnassigned = seeded.filter(
      (r) => r.status === "UNASSIGNED" && NOW - r.last_updated > 15 * 60_000,
    );
    expect(oldUnassigned.length).toBeGreaterThanOrEqual(2);
    expect(seeded.some((r) => r.possible_duplicate_of !== null)).toBe(true);
    expect(seeded.every((r) => /^\d{6}\s-/.test(r.location) && r.pincode !== null)).toBe(true);
    expect(seeded.some((r) => r.disasterType === "Flood")).toBe(true);
    expect(seeded.some((r) => r.disasterType === "Storm")).toBe(true);
    expect(seeded.some((r) => r.disasterType === "Fire")).toBe(true);
    for (const item of seeded) {
      expect(() => fieldReportSchema.parse(item)).not.toThrow();
    }
  });

  it("defaults missing or legacy disasterType to Other without throwing validation errors", () => {
    const store = createReportStore();
    store.sync(
      {
        id: "legacy-1",
        category: "Medical",
        urgency: 3,
        people_affected: 2,
        location: "560004 - Basavanagudi, Lalbagh, Mavalli, Shankarapuram, VV Puram",
        client_timestamp: NOW - 60_000,
      },
      NOW,
    );
    const list = store.list(NOW);
    expect(list[0]?.disasterType).toBe("Other");

    const parsedLegacy = fieldReportSchema.parse({
      ...list[0],
      disasterType: undefined,
    });
    expect(parsedLegacy.disasterType).toBe("Other");
  });

  it("deduplicates incoming reports by idempotencyKey even across distinct ids", () => {
    const store = createReportStore();
    const first = store.sync(
      {
        id: "client-attempt-1",
        idempotencyKey: "idem-key-xyz",
        disasterType: "Flood",
        category: "Trapped",
        urgency: 5,
        people_affected: 4,
        location: "560034 - Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks), Jakkasandra",
        client_timestamp: NOW - 2 * 60_000,
      },
      NOW,
    );
    expect(first.outcome).toBe("inserted");

    const retryAfterDroppedAck = store.sync(
      {
        id: "client-attempt-2",
        idempotencyKey: "idem-key-xyz",
        disasterType: "Flood",
        category: "Trapped",
        urgency: 5,
        people_affected: 4,
        location: "560034 - Koramangala (1st, 3rd, 4th, 5th, 6th, 7th, 8th Blocks), Jakkasandra",
        client_timestamp: NOW - 2 * 60_000,
      },
      NOW,
    );
    expect(retryAfterDroppedAck.outcome).toBe("merged");
    expect(retryAfterDroppedAck.id).toBe("client-attempt-1");
    expect(store.list(NOW)).toHaveLength(1);
    expect(store.list(NOW)[0]?.duplicate_count).toBe(2);
  });
});
