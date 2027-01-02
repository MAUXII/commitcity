import { describe, expect, it } from "vitest";
import typical from "../../../fixtures/typical.json";
import { type CityInput, type RepoInput, parseCityInput } from "./input";
import { citySummary, previewLine, summaryLine } from "./summary";

function repo(overrides: Partial<RepoInput>): RepoInput {
  return {
    id: "R",
    name: "r",
    description: null,
    createdAt: "2024-01-01T00:00:00Z",
    pushedAt: null,
    primaryLanguage: null,
    stars: 0,
    commitCount: null,
    isFork: false,
    isArchived: false,
    ...overrides,
  };
}

function city(repos: RepoInput[]): CityInput {
  return { owner: "octocat", snapshotAt: "2026-10-01T00:00:00Z", repos };
}

describe("citySummary", () => {
  it("counts repositories and the stars of the owner's own ones", () => {
    const summary = citySummary(
      city([repo({ stars: 5 }), repo({ stars: 100, isFork: true }), repo({ stars: 2 })]),
    );
    expect(summary).toMatchObject({ repos: 3, stars: 7 });
  });

  it("lists the three most common languages, ties by name", () => {
    const langs = ["Go", "Rust", "Go", "TypeScript", "C", "Rust", null];
    const summary = citySummary(city(langs.map((primaryLanguage) => repo({ primaryLanguage }))));
    expect(summary.languages).toEqual(["Go", "Rust", "C"]);
  });

  it("describes a fixture the same way every time", () => {
    const input = parseCityInput(typical);
    expect(summaryLine(citySummary(input))).toBe(summaryLine(citySummary(input)));
  });
});

describe("summaryLine", () => {
  it("uses singular and plural words", () => {
    expect(summaryLine({ repos: 1, stars: 1, languages: [] })).toBe("1 repository · 1 star");
    expect(summaryLine({ repos: 12, stars: 1340, languages: ["Go", "C"] })).toBe(
      "12 repositories · 1,340 stars · Go, C",
    );
  });
});

describe("previewLine", () => {
  it("drops languages from the end until the line is short", () => {
    const summary = { repos: 300, stars: 12345, languages: ["TypeScript", "JavaScript", "Go"] };
    expect(summaryLine(summary).length).toBeGreaterThan(36);
    expect(previewLine(summary)).toBe("300 repositories · 12,345 stars");
    expect(previewLine({ repos: 3, stars: 0, languages: ["Go", "C"] })).toBe(
      "3 repositories · 0 stars · Go, C",
    );
  });
});
