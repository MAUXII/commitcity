import type { Orientation } from "../../../src/core/view";

export type Severity = "P0" | "P1" | "P2" | "P3";

/** One problem an audit found, at a world tile, so a capture can show it. */
export interface Finding {
  check: string;
  severity: Severity;
  message: string;
  world?: { x: number; y: number };
  /** Orientation the problem was seen in, when it depends on it. */
  o?: Orientation;
  detail?: Record<string, unknown>;
}

/** A figure an audit measures every run, to compare branches (not pass/fail). */
export interface Metric {
  name: string;
  value: number;
  /** Shown next to the value. */
  unit?: string;
}

export interface SceneReport {
  scene: string;
  findings: Finding[];
  metrics: Metric[];
}

const ORDER: Severity[] = ["P0", "P1", "P2", "P3"];

/** Findings grouped by check and message pattern, so 300 copies of one seam read as one line. */
export function summarize(findings: readonly Finding[]) {
  const groups = new Map<
    string,
    { severity: Severity; check: string; sample: Finding; count: number }
  >();
  for (const f of findings) {
    // Group by check and the texture keys involved, not the place.
    const id = `${f.severity}|${f.check}|${f.message}`;
    const g = groups.get(id);
    if (g) g.count++;
    else groups.set(id, { severity: f.severity, check: f.check, sample: f, count: 1 });
  }
  return [...groups.values()].sort(
    (a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || b.count - a.count,
  );
}

export function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const out = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const f of findings) out[f.severity]++;
  return out;
}
