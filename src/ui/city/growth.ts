import type { CityInput } from "@/core/model";

/**
 * Dev only: the same account with `count` repositories, to watch a city grow on
 * the same land (docs/ARCHITECTURE.md, "Terrain"). The fixture's repositories
 * are taken in the order they were created; past the last one, copies of earlier
 * ones are created every three days.
 */
export function grownInput(input: CityInput, count: number): CityInput {
  const repos = [...input.repos].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0,
  );
  const lag = Math.max(1, repos.length);
  while (repos.length < count && lag > 0 && input.repos.length > 0) {
    const source = repos[repos.length - lag]!;
    const last = Date.parse(repos[repos.length - 1]!.createdAt);
    const createdAt = new Date(last + 3 * 86_400_000).toISOString().replace(/\.\d+Z$/, "Z");
    const n = repos.length;
    repos.push({ ...source, id: `${source.id}~${n}`, name: `${source.name}-${n}`, createdAt });
  }
  const kept = repos.slice(0, count);
  const until = kept.length ? kept[kept.length - 1]!.createdAt.slice(0, 7) : "";
  return {
    ...input,
    repos: kept,
    activity: input.activity?.filter((m) => m.month <= until),
  };
}
