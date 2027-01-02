// pnpm qa:compare — before/after, pixel by pixel: for every screenshot with the
// same name in both folders, how much changed and where, with a diff image
// (the after picture dimmed, changed pixels in magenta) and a labelled sheet.
// When both folders hold an audit report.json, the finding counts and metrics
// are compared too.
//
// Usage: pnpm qa:compare <before-dir> <after-dir> [--out qa-out/compare] [--threshold 24]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { arg } from "./lib/args";
import { launch } from "./lib/browser";
import { type SceneReport, countBySeverity } from "./lib/report";
import { type Panel, contactSheet } from "./lib/sheet";

export interface ImageDiff {
  name: string;
  /** Share of pixels that changed, 0..100. */
  changed: number;
  /** Bounding box of the changed pixels, or null. */
  box: { x: number; y: number; width: number; height: number } | null;
  sizeChanged: boolean;
}

/** Changed pixels of two same-size images: any channel off by more than `threshold`. */
export function diffImages(
  a: PNG,
  b: PNG,
  threshold = 24,
): { diff: PNG; changed: number; box: ImageDiff["box"] } {
  const diff = new PNG({ width: b.width, height: b.height });
  let count = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < b.height; y++)
    for (let x = 0; x < b.width; x++) {
      const i = (y * b.width + x) * 4;
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a.data[i + c]! - b.data[i + c]!));
      if (d > threshold) {
        count++;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
        diff.data.set([255, 0, 200, 255], i);
      } else {
        const g = Math.round(((b.data[i]! + b.data[i + 1]! + b.data[i + 2]!) / 3) * 0.35);
        diff.data.set([g, g, g, 255], i);
      }
    }
  return {
    diff,
    changed: (100 * count) / (b.width * b.height),
    box: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 },
  };
}

const pngs = (dir: string) =>
  readdirSync(dir).filter((f) => f.endsWith(".png") && f !== "sheet.png" && !f.startsWith("diff-"));

export async function compareDirs(before: string, after: string, out: string, threshold = 24) {
  mkdirSync(out, { recursive: true });
  const names = pngs(after).filter((f) => existsSync(join(before, f)));
  const results: ImageDiff[] = [];
  const panels: Panel[] = [];
  for (const name of names) {
    const a = PNG.sync.read(readFileSync(join(before, name)));
    const b = PNG.sync.read(readFileSync(join(after, name)));
    if (a.width !== b.width || a.height !== b.height) {
      results.push({ name, changed: 100, box: null, sizeChanged: true });
      continue;
    }
    const { diff, changed, box } = diffImages(a, b, threshold);
    results.push({ name, changed, box, sizeChanged: false });
    if (changed === 0) continue;
    const file = join(out, `diff-${name}`);
    writeFileSync(file, PNG.sync.write(diff));
    const label = name.replace(/\.png$/, "");
    panels.push(
      { file: join(before, name), caption: `BEFORE · ${label}` },
      { file: join(after, name), caption: `AFTER · ${label}` },
      {
        file,
        caption: `DIFF · ${changed.toFixed(2)}% changed`,
        note: box ? `box ${box.x},${box.y} ${box.width}×${box.height}` : undefined,
      },
    );
  }
  results.sort((x, y) => y.changed - x.changed);
  const lines = [
    `# CommitCity QA compare`,
    "",
    `Before: \`${before}\` · after: \`${after}\` · threshold ${threshold}.`,
    "",
    `${names.length} screenshots in both; ${results.filter((r) => r.changed > 0).length} changed.`,
    "",
    "| Screenshot | Changed | Where |",
    "|---|---|---|",
    ...results.map(
      (r) =>
        `| ${r.name} | ${r.sizeChanged ? "size differs" : `${r.changed.toFixed(2)}%`} | ${r.box ? `${r.box.x},${r.box.y} ${r.box.width}×${r.box.height}` : ""} |`,
    ),
    "",
  ];
  const auditA = join(before, "report.json");
  const auditB = join(after, "report.json");
  if (existsSync(auditA) && existsSync(auditB)) lines.push(...compareAudits(auditA, auditB));
  writeFileSync(join(out, "compare.md"), lines.join("\n"));
  if (panels.length) {
    const browser = await launch();
    try {
      await contactSheet(browser, panels, join(out, "sheet.png"), {
        title: `Before / after / diff · ${before} → ${after}`,
        columns: 3,
        scale: panels.some((p) => PNG.sync.read(readFileSync(p.file)).width > 800) ? 0.5 : 1,
      });
    } finally {
      await browser.close();
    }
  }
  return { results, markdown: lines.join("\n") };
}

/** Finding counts and metrics, before and after. */
export function compareAudits(before: string, after: string): string[] {
  const a: SceneReport[] = JSON.parse(readFileSync(before, "utf8"));
  const b: SceneReport[] = JSON.parse(readFileSync(after, "utf8"));
  const lines = [
    "## Audit",
    "",
    "| Scene | P0 | P1 | P2 | P3 | Metric changes |",
    "|---|---|---|---|---|---|",
  ];
  for (const rb of b) {
    const ra = a.find((r) => r.scene === rb.scene);
    if (!ra) continue;
    const ca = countBySeverity(ra.findings);
    const cb = countBySeverity(rb.findings);
    const cell = (k: keyof typeof ca) => (ca[k] === cb[k] ? `${cb[k]}` : `${ca[k]} → **${cb[k]}**`);
    const metrics = rb.metrics
      .map((m) => {
        const old = ra.metrics.find((x) => x.name === m.name);
        return old && old.value !== m.value
          ? `${m.name}: ${old.value} → ${m.value}${m.unit ?? ""}`
          : null;
      })
      .filter(Boolean)
      .join("; ");
    lines.push(
      `| ${rb.scene} | ${cell("P0")} | ${cell("P1")} | ${cell("P2")} | ${cell("P3")} | ${metrics} |`,
    );
  }
  lines.push("");
  return lines;
}

if (process.argv[1]?.endsWith("compare.ts")) {
  const [before, after] = process.argv
    .slice(2)
    .filter((a, i, all) => !a.startsWith("--") && !all[i - 1]?.startsWith("--"));
  if (!before || !after) {
    console.error("Usage: pnpm qa:compare <before-dir> <after-dir> [--out dir] [--threshold n]");
    process.exit(2);
  }
  const out = arg("--out") ?? join("qa-out", "compare");
  void compareDirs(before, after, out, Number(arg("--threshold") ?? 24)).then(({ markdown }) => {
    console.log(markdown);
    console.log(
      `Wrote ${join(out, "compare.md")}${existsSync(join(out, "sheet.png")) ? ` and ${join(out, "sheet.png")}` : ""}.`,
    );
  });
}
