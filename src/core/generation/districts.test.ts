import { describe, expect, it } from "vitest";
import { PLACEHOLDER_MANIFESTS, createCatalog } from "@/core/assets";
import { characterOf, districtLook, levelCap, modelName, styleMisfit, styleOf } from "./districts";
import { chooseManifest } from "./buildings";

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
});
