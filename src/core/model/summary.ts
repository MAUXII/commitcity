import type { CityInput } from "./input";

/** A city in a few numbers, for link previews and page descriptions (VISION.md §6.6). */
export interface CitySummary {
  /** Public repositories of the owner, forks included. */
  repos: number;
  /** Stars of the owner's own repositories (forks excluded). */
  stars: number;
  /** Up to three primary languages, most repositories first; ties by name. */
  languages: string[];
}

export function citySummary(input: CityInput): CitySummary {
  const counts = new Map<string, number>();
  let stars = 0;
  for (const repo of input.repos) {
    if (!repo.isFork) stars += repo.stars;
    if (repo.primaryLanguage)
      counts.set(repo.primaryLanguage, (counts.get(repo.primaryLanguage) ?? 0) + 1);
  }
  const languages = [...counts]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, 3)
    .map(([name]) => name);
  return { repos: input.repos.length, stars, languages };
}

/** "12 repositories · 340 stars · TypeScript, Go, Rust" */
export function summaryLine({ repos, stars, languages }: CitySummary): string {
  const count = (n: number, one: string, many: string) =>
    `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
  const parts = [count(repos, "repository", "repositories"), count(stars, "star", "stars")];
  if (languages.length > 0) parts.push(languages.join(", "));
  return parts.join(" · ");
}

/** Characters that still read at feed size on a link preview's sign. */
const PREVIEW_CHARACTERS = 36;

/**
 * The line on a link preview's sign: repositories and stars, then as many top
 * languages as fit in `PREVIEW_CHARACTERS` (fewer words rather than smaller type).
 */
export function previewLine(summary: CitySummary): string {
  let languages = summary.languages;
  let line = summaryLine({ ...summary, languages });
  while (languages.length > 0 && line.length > PREVIEW_CHARACTERS) {
    languages = languages.slice(0, -1);
    line = summaryLine({ ...summary, languages });
  }
  return line;
}
