import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  BENGALURU_LOCATIONS,
  findLocationByPincode,
  formatBengaluruLocationLabel,
  getAreasByPincode,
  parseLocationParts,
  resolveBengaluruCoords,
  searchBengaluruLocations,
} from "@/lib/bengaluru-locations";

describe("Bengaluru locations dataset", () => {
  it("matches every entry in bengaluru_areas_and_pin_codes.txt from 560001 to 562125", () => {
    const filePath = path.resolve(process.cwd(), "bengaluru_areas_and_pin_codes.txt");
    const lines = readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    expect(BENGALURU_LOCATIONS).toHaveLength(lines.length);
    expect(BENGALURU_LOCATIONS[0]?.pincode).toBe("560001");
    expect(BENGALURU_LOCATIONS.at(-1)?.pincode).toBe("562125");

    for (let i = 0; i < lines.length; i++) {
      expect(BENGALURU_LOCATIONS[i]?.label).toBe(lines[i]);
    }
  });

  it("looks up areas by pincode and formats labels consistently", () => {
    const areas = getAreasByPincode("560070");
    expect(areas).toEqual(["Banashankari 2nd Stage", "Padmanabhanagar", "Yarab Nagar"]);
    expect(formatBengaluruLocationLabel("560070", areas)).toBe(
      "560070 - Banashankari 2nd Stage, Padmanabhanagar, Yarab Nagar",
    );
    expect(findLocationByPincode("560004")?.areas).toContain("Basavanagudi");
  });

  it("searches by either pincode or locality name", () => {
    const byPin = searchBengaluruLocations("560034");
    expect(byPin[0]?.pincode).toBe("560034");

    const byArea = searchBengaluruLocations("Whitefield");
    expect(byArea[0]?.pincode).toBe("560066");

    const jayanagarMatches = searchBengaluruLocations("Jayanagar");
    expect(jayanagarMatches.map((m) => m.pincode)).toEqual(
      expect.arrayContaining(["560011", "560041", "560069", "560082"]),
    );
  });

  it("parses pincode and area text cleanly and resolves Bengaluru coordinates", () => {
    expect(parseLocationParts("560100 - Electronic City (Phase 1 & 2), Konappana Agrahara")).toEqual(
      {
        pincode: "560100",
        areaText: "Electronic City (Phase 1 & 2), Konappana Agrahara",
      },
    );
    const coords = resolveBengaluruCoords("560066 - Whitefield, ITPL");
    expect(coords.lat).toBeGreaterThan(12.8);
    expect(coords.lat).toBeLessThan(13.3);
    expect(coords.lng).toBeGreaterThan(77.4);
    expect(coords.lng).toBeLessThan(77.9);
  });
});
