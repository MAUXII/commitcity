import { describe, expect, it } from "vitest";
import { ARCHETYPES, archetypeOf, geographyFor } from "./geography";
import { StreetGrid } from "./grid";

const logins = Array.from({ length: 200 }, (_, i) => `login-${i}`);

describe("geographyFor", () => {
  it("gives every archetype to some accounts", () => {
    const seen = new Set(logins.map(archetypeOf));
    expect([...seen].sort()).toEqual([...ARCHETYPES].sort());
  });

  it("is a pure function of the login", () => {
    for (const owner of logins.slice(0, 20)) {
      const a = geographyFor(owner, new StreetGrid(owner));
      const b = geographyFor(owner, new StreetGrid(owner));
      for (let x = -30; x <= 30; x += 3)
        for (let y = -30; y <= 30; y += 3) expect(a.water(x, y)).toBe(b.water(x, y));
    }
  });

  it("keeps the center block and the main street dry", () => {
    for (const owner of logins) {
      const grid = new StreetGrid(owner);
      const geo = geographyFor(owner, grid);
      for (const block of [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
      ]) {
        const r = grid.rect(block);
        for (let x = r.x - 1; x <= r.x + r.w; x++)
          for (let y = r.y - 1; y <= r.y + r.h; y++) expect(geo.water(x, y)).toBeNull();
      }
    }
  });

  it("puts water where the archetype says: seas on coasts, rivers in river towns", () => {
    const kinds = (owner: string, archetype: (typeof ARCHETYPES)[number]) => {
      const geo = geographyFor(owner, new StreetGrid(owner), archetype);
      const found = new Set<string>();
      for (let x = -40; x <= 40; x++)
        for (let y = -40; y <= 40; y++) {
          const w = geo.water(x, y);
          if (w) found.add(w);
        }
      return found;
    };
    for (const owner of logins.slice(0, 10)) {
      expect(kinds(owner, "coast").has("sea")).toBe(true);
      expect(kinds(owner, "cape").has("sea")).toBe(true);
      expect(kinds(owner, "river").has("river")).toBe(true);
      expect(kinds(owner, "lakes").has("lake")).toBe(true);
      expect(kinds(owner, "forest").has("sea")).toBe(false);
    }
  });
});
