import type { Orientation } from "@/core/view";

export const FIXTURES = ["tiny", "typical", "medium", "large", "edge-cases"] as const;
export type FixtureName = (typeof FIXTURES)[number];

const ORIENTATIONS: Orientation[] = [0, 1, 2, 3];

export interface CityParams {
  fixture: FixtureName;
  orientation: Orientation;
  zoom: number | null;
  /** Name of the selected repository. */
  repo: string | null;
  /** Dev only: generate the fixture as if it belonged to this login, to preview its geography. */
  owner?: string | null;
  /** Dev only: the fixture grown or cut to this many repositories (`grownInput`). */
  repos?: number | null;
  /** Dev only: the tile to center the camera on ("x,y"). */
  at?: { x: number; y: number } | null;
  /** Dev only: city life frozen at this many seconds ("t"). */
  lifeTime?: number | null;
  /** Dev only: the hour to show ("time": day, dusk, night, cycle or a number of hours). */
  hour?: number | "cycle" | null;
}

const NAMED_HOURS: Record<string, number | "cycle"> = {
  day: 12,
  dusk: 19.5,
  night: 23,
  cycle: "cycle",
};

/** Reads the initial settings from the query string, so screenshots are reproducible. */
export function parseCityParams(query: Record<string, string | string[] | undefined>): CityParams {
  const get = (key: string) => {
    const value = query[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const fixture = get("fixture");
  const o = Number(get("o"));
  const zoom = Number(get("zoom"));
  const repos = Number(get("repos"));
  const at = (get("at") ?? "").split(",").map(Number);
  const t = Number(get("t"));
  const time = get("time") ?? "";
  const hours = Number(time);
  return {
    fixture: FIXTURES.includes(fixture as FixtureName) ? (fixture as FixtureName) : "medium",
    orientation: (ORIENTATIONS.includes(o as Orientation) ? o : 0) as Orientation,
    zoom: Number.isInteger(zoom) && zoom > 0 ? zoom : null,
    repo: get("repo") || null,
    owner: get("owner") || null,
    repos: Number.isInteger(repos) && repos > 0 && repos <= 2000 ? repos : null,
    at: at.length === 2 && at.every(Number.isInteger) ? { x: at[0]!, y: at[1]! } : null,
    lifeTime: get("t") !== undefined && Number.isFinite(t) && t >= 0 ? t : null,
    hour:
      NAMED_HOURS[time] ??
      (time !== "" && Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : null),
  };
}

/** The query string for the current view, so the URL can be shared. */
export function cityQuery(params: Omit<CityParams, "zoom">): string {
  const query = new URLSearchParams({ fixture: params.fixture });
  if (params.orientation !== 0) query.set("o", String(params.orientation));
  if (params.repo) query.set("repo", params.repo);
  if (params.owner) query.set("owner", params.owner);
  if (params.repos) query.set("repos", String(params.repos));
  return query.toString();
}

/** Settings of the public city page: everything but the fixture. */
export type ViewParams = Omit<CityParams, "fixture">;

export function parseViewParams(query: Record<string, string | string[] | undefined>): ViewParams {
  const { orientation, zoom, repo } = parseCityParams(query);
  return { orientation, zoom, repo };
}

/** The query string of the public city page for the current view. */
export function viewQuery(params: Omit<ViewParams, "zoom">): string {
  const query = new URLSearchParams();
  if (params.orientation !== 0) query.set("o", String(params.orientation));
  if (params.repo) query.set("repo", params.repo);
  return query.toString();
}
