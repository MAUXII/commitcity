// pnpm qa:audit — finds visual errors without a browser: generates the standard
// scenes with the real art, in all four orientations, and checks road seams
// (width, height, open ends, dirt meeting asphalt), overlaps, buildings facing
// away from their street, industry beside houses and repetition.
//
// Usage: pnpm qa:audit [--scenes demo0,demo3-400] [--out qa-out/audit] [--strict]
//   --strict exits 1 when any P0 or P1 is found.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { auditLayout } from "./lib/layout";
import { type Finding, type SceneReport, countBySeverity, summarize } from "./lib/report";
import { auditRoads } from "./lib/roads";
import { buildScene, loadArt, pickScenes, sceneQuery } from "./lib/scene";
import { arg, flag } from "./lib/args";

const ORIENTATIONS = [0, 1, 2, 3] as const;

export function auditScenes(filter?: string): SceneReport[] {
  const art = loadArt();
  return pickScenes(filter).map((scene) => {
    const built = buildScene(scene);
    const findings: Finding[] = [];
    for (const o of ORIENTATIONS)
      findings.push(
        ...auditRoads(built.view(o).roads, o, art.tiles, {
          map: built.model.bounds,
          land: built.surroundings.bounds,
        }),
      );
    const layout = auditLayout(built.model);
    findings.push(...layout.findings);
    return { scene: scene.name, findings, metrics: layout.metrics };
  });
}

/** Markdown for a set of scene reports. */
export function renderReport(reports: readonly SceneReport[], title: string): string {
  const all = reports.flatMap((r) => r.findings);
  const total = countBySeverity(all);
  const lines = [
    `# ${title}`,
    "",
    `${reports.length} scenes × 4 orientations. Findings: P0 ${total.P0} · P1 ${total.P1} · P2 ${total.P2} · P3 ${total.P3}.`,
    "",
    "## Findings by kind (all scenes)",
    "",
    "| Severity | Check | Count | Example | Where |",
    "|---|---|---|---|---|",
  ];
  for (const g of summarize(all).slice(0, 60)) {
    const scene = reports.find((r) => r.findings.includes(g.sample))!;
    const s = g.sample;
    const where = s.world
      ? `${scene.scene} at ${s.world.x},${s.world.y}${s.o !== undefined ? ` o${s.o}` : ""}`
      : scene.scene;
    lines.push(`| ${g.severity} | ${g.check} | ${g.count} | ${s.message} | ${where} |`);
  }
  lines.push("", "## Metrics per scene", "");
  const names = [...new Set(reports.flatMap((r) => r.metrics.map((m) => m.name)))];
  lines.push(`| Scene | P0 | P1 | P2 | ${names.join(" | ")} |`);
  lines.push(`|---|---|---|---|${names.map(() => "---").join("|")}|`);
  for (const r of reports) {
    const c = countBySeverity(r.findings);
    const values = names.map((n) => {
      const m = r.metrics.find((x) => x.name === n);
      return m ? `${m.value}${m.unit ?? ""}` : "";
    });
    lines.push(`| ${r.scene} | ${c.P0} | ${c.P1} | ${c.P2} | ${values.join(" | ")} |`);
  }
  lines.push(
    "",
    "Open a finding in the game: `/dev/city?<scene query>&at=<x>,<y>&zoom=3&o=<o>`, or run `pnpm qa:capture --findings <report.json>`.",
    "",
  );
  return lines.join("\n");
}

if (process.argv[1]?.endsWith("audit.ts")) {
  const out = arg("--out") ?? join("qa-out", "audit");
  const started = performance.now();
  const reports = auditScenes(arg("--scenes"));
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, "report.json"),
    JSON.stringify(
      reports.map((r) => ({
        ...r,
        query: sceneQuery(pickScenes(r.scene).find((s) => s.name === r.scene)!),
      })),
      null,
      1,
    ),
  );
  const md = renderReport(reports, "CommitCity QA audit");
  writeFileSync(join(out, "report.md"), md);
  console.log(md.split("\n## Metrics")[0]);
  console.log(`Wrote ${join(out, "report.md")} in ${Math.round(performance.now() - started)} ms.`);
  const total = countBySeverity(reports.flatMap((r) => r.findings));
  if (flag("--strict") && total.P0 + total.P1 > 0) process.exit(1);
}
