import { describe, expect, it } from "vitest";
import { PLACEHOLDER_MANIFESTS, createCatalog } from "@/core/assets";
import {
  characterOf,
  districtLook,
  industryAxis,
  landUseOf,
  levelCap,
  lookalikeOf,
  modelName,
  styleMisfit,
  styleOf,
} from "./districts";
import { REJECTED, chooseManifest } from "./buildings";

const traits = {
  family: "industrial" as const,
  footprint: 2 as const,
  level: 3,
  variant: "default" as const,
  isAnnex: false,
};

describe("neighbourhoods", () => {
  it("gives side-by-side neighbourhoods of a zone different characters", () => {
    for (const owner of ["demo0", "demo3", "octocat"])
      for (const zone of ["core", "midtown", "suburb"] as const)
        for (let x = -9; x < 9; x += 3)
          for (let y = -9; y < 9; y += 3) {
            const a = characterOf(owner, 0, { x, y }, zone, false);
            expect(characterOf(owner, 0, { x: x + 3, y }, zone, false)).not.toBe(a);
          }
  });

  it("keeps a block's character whatever else the city holds", () => {
    expect(characterOf("demo0", 0, { x: 4, y: -2 }, "midtown", false)).toBe(
      characterOf("demo0", 0, { x: 4, y: -2 }, "midtown", false),
    );
    expect(characterOf("demo0", 2, { x: 4, y: -2 }, "suburb", true)).toBe("hamlet");
  });

  it("draws houses in hamlets and suburbs, and caps their height", () => {
    expect(districtLook(traits, "hamlet", 2, 1)).toMatchObject({ family: "residential", level: 2 });
    expect(districtLook(traits, "garden", 2, 1).family).toBe("residential");
    expect(districtLook({ ...traits, family: "village" }, "hamlet", 2, 1).family).toBe(
      "residential",
    );
    expect(districtLook(traits, "business", 2, 1)).toMatchObject({ family: "modern", level: 2 });
  });

  it("adds no public building once the city has enough", () => {
    for (let roll = 0; roll < 60; roll++)
      for (const c of ["oldtown", "market", "terraces", "garden", "hamlet"] as const)
        expect(districtLook({ ...traits, family: "brick" }, c, 3, roll, false).family).not.toBe(
          "civic",
        );
  });

  it("steps the skyline down towards the suburbs", () => {
    expect(levelCap("core", "core")).toBe(3);
    expect(levelCap("core", "suburb")).toBe(2);
    expect(levelCap("midtown", "suburb")).toBe(2);
    expect(levelCap("suburb", "suburb")).toBe(2);
  });

  it("treats a drawing and its larger lot as one model, and retires the white clock tower", () => {
    expect(modelName("civic-pkstpeterx3-l23")).toBe("pkstpeter");
    const tower = { id: "civic-pkrmaxclocktowerx3-l12", family: "civic" as const };
    expect(styleOf(tower)).toBe("retired");
    expect(styleOf({ id: "residential-hdbungalowa-l1", family: "residential" })).toBe(
      "modernhouse",
    );
    expect(styleOf({ id: "brick-pkr0139-l3", family: "brick" })).toBe("historic");
  });

  it("retires a lot version on a dark slab but keeps its original", () => {
    expect(styleOf({ id: "industrial-pki0120x3-l2", family: "industrial" })).toBe("retired");
    expect(styleOf({ id: "industrial-pki0120-l2", family: "industrial" })).toBe("works");
  });

  it("never chooses a retired drawing while a relaxed request finds another", () => {
    const retired = {
      ...PLACEHOLDER_MANIFESTS[0]!,
      id: "civic-pkrmaxclocktowerx3-l1",
      family: "civic" as const,
      footprint: 3 as const,
      levels: [1],
    };
    const other = { ...retired, id: "civic-pkchurch06x3-l2", levels: [2] };
    const m = chooseManifest(
      createCatalog([retired, other]),
      "seed",
      { family: "civic", footprint: 3, level: 1, variant: "default" },
      (m) => styleMisfit("hamlet", m),
    );
    expect(m.id).toBe(other.id);
  });

  it("keeps industry in a strip along one road out, heavy plant in its middle, away from satellites", () => {
    const east = { x: 1, y: 0 };
    expect(landUseOf(east, { x: 1, y: 0 }, 0)).toBeUndefined();
    expect(landUseOf(east, { x: 2, y: 0 }, 0)).toBe("buffer");
    expect(landUseOf(east, { x: 3, y: 1 }, 0)).toBe("industry");
    expect(landUseOf(east, { x: 4, y: 0 }, 0)).toBe("industry");
    expect(landUseOf(east, { x: 6, y: 0 }, 0)).toBe("heavy");
    expect(landUseOf(east, { x: 6, y: 2 }, 0)).toBe("buffer");
    expect(landUseOf(east, { x: 6, y: 4 }, 0)).toBeUndefined();
    expect(landUseOf(east, { x: -6, y: 0 }, 0)).toBeUndefined();
    // A satellite village keeps houses, and the estate stops short of it.
    expect(landUseOf(east, { x: 6, y: 0 }, 1)).toBeUndefined();
    expect(landUseOf(east, { x: 6, y: 0 }, 0, [{ x: 8, y: 1 }])).toBeUndefined();
    expect(characterOf("demo0", 0, { x: 6, y: 0 }, "suburb", false, "heavy")).toBe("works");
    expect(characterOf("demo0", 0, { x: 6, y: 2 }, "suburb", false, "buffer")).toBe("market");
  });

  it("follows a country road out of town, not the avenue or a road to a satellite", () => {
    const line = (dx: number, dy: number, kind: string) =>
      Array.from({ length: 30 }, (_, i) => ({ x: dx * (i + 10), y: dy * (i + 10), kind }));
    const tiles = [...line(1, 0, "avenue"), ...line(-1, 0, "rural"), ...line(0, 1, "rural")];
    const roads = {
      tiles,
      kindAt: (x: number, y: number) => tiles.find((t) => t.x === x && t.y === y)?.kind,
    };
    const axis = industryAxis("demo0", { x: 0, y: 0 }, [{ x: 0, y: 5 }], roads)!;
    expect(Math.round(axis.x)).toBe(-1);
    expect(Math.round(axis.y)).toBe(0);
  });

  it("never allows heavy plant outside the heart of the estate", () => {
    const heavy = {
      ...PLACEHOLDER_MANIFESTS[0]!,
      id: "industrial-pki0630x3-l2",
      family: "industrial" as const,
    };
    expect(styleOf(heavy)).toBe("heavy");
    expect(styleMisfit("works", heavy, false)).toBeGreaterThanOrEqual(1000);
    expect(styleMisfit("works", heavy, true)).toBeLessThan(1000);
  });

  it("never lets an industry block touch a block left to homes, corners included (04.4)", () => {
    const axes = [
      { x: 1, y: 0 },
      { x: 0, y: -1 },
      { x: Math.SQRT1_2, y: Math.SQRT1_2 },
    ];
    const satellites = [{ x: 7, y: 2 }];
    for (const axis of axes)
      for (let y = -12; y <= 12; y++)
        for (let x = -12; x <= 12; x++) {
          const use = landUseOf(axis, { x, y }, 0, satellites);
          if (use !== "industry" && use !== "heavy") continue;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++)
              expect(landUseOf(axis, { x: x + dx, y: y + dy }, 0, satellites)).toBeDefined();
        }
  });

  it("falls back on a factory outside the estate only after anything else, and on no house in its buffer (04.4)", () => {
    const works = {
      ...PLACEHOLDER_MANIFESTS[0]!,
      id: "industrial-pki0014x3-l1",
      family: "industrial" as const,
    };
    const house = {
      ...PLACEHOLDER_MANIFESTS[0]!,
      id: "residential-pkr0320x3-l1",
      family: "residential" as const,
    };
    expect(styleMisfit("market", works)).toBeGreaterThan(REJECTED);
    expect(styleMisfit("garden", works)).toBeGreaterThan(REJECTED);
    expect(styleMisfit("works", works)).toBe(0);
    expect(styleMisfit("market", house, false, true)).toBe(REJECTED);
    expect(styleMisfit("market", house)).toBeLessThan(REJECTED);
  });

  it("draws everything in the industrial estate as industry, public buildings included", () => {
    for (let roll = 0; roll < 10; roll++)
      for (const family of ["brick", "civic", "modern", "residential"] as const)
        expect(districtLook({ ...traits, family }, "works", 3, roll).family).toBe("industrial");
  });

  it("gives each 1 × 1 house shape its own style and look-alike family (06.0)", () => {
    const style = (id: string) =>
      styleOf({ id, family: id.split("-")[0] as "residential" | "brick" | "industrial" });
    expect(style("residential-hdcrossgablea-l1")).toBe("house");
    expect(style("residential-hdcapecottageb-l2")).toBe("cottage");
    expect(style("residential-hdshedhousec-l1")).toBe("modernhouse");
    expect(style("brick-hdpuba-l1")).toBe("shop");
    expect(style("brick-hdgableterracea-l2")).toBe("terrace");
    expect(style("industrial-hdstoreshedb-l1")).toBe("works");
    // Colour variants of one shape are one family; different shapes are not.
    expect(lookalikeOf("residential-hdcrossgablea-l1")).toBe(
      lookalikeOf("residential-hdcrossgablec-l2"),
    );
    expect(lookalikeOf("residential-hdcrossgablea-l1")).not.toBe(
      lookalikeOf("residential-hdgablehousea-l1"),
    );
    expect(lookalikeOf("industrial-hdworkshopa-l1")).not.toBe(
      lookalikeOf("industrial-hdworkshopb-l1"),
    );
    expect(lookalikeOf("brick-hdshophousea-l1")).toBe(lookalikeOf("brick-hdshophouseb-l1"));
    expect(lookalikeOf("brick-hdshophoused-l1")).not.toBe(lookalikeOf("brick-hdshophousea-l1"));
  });
});
