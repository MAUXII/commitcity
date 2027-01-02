// pnpm qa:city — the whole visual check in one command:
//   1. audit the standard scenes (pnpm qa:audit),
//   2. capture them in the game, in every orientation (pnpm qa:capture),
//   3. capture close-ups of the worst findings,
//   4. with --base <git ref>: do 1–2 on that ref too, in a temporary worktree,
//      and compare before and after (pnpm qa:compare).
//
// Usage: pnpm qa:city [--base main] [--scenes typical,demo3-400] [--zoom 2]
//                     [--orient 0,1,2,3] [--out qa-out/city] [--max 12]
// Output: <out>/after (and before), <out>/findings, <out>/compare, <out>/summary.md
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Orientation } from "../../src/core/view";
import { arg } from "./lib/args";
import { auditScenes, renderReport } from "./audit";
import { captureShots, findingShots, overviewShots } from "./capture";
import { compareDirs } from "./compare";
import { countBySeverity } from "./lib/report";
import { pickScenes, sceneQuery } from "./lib/scene";

const DEFAULT_SCENES = "typical,demo0-100,demo3-400,demo7-100";

async function main() {
  const out = resolve(arg("--out") ?? join("qa-out", "city"));
  const filter = arg("--scenes") ?? DEFAULT_SCENES;
  const orients = (arg("--orient") ?? "0,1,2,3").split(",").map(Number) as Orientation[];
  const zoom = arg("--zoom") ? Number(arg("--zoom")) : undefined;
  const base = arg("--base");
  const scenes = pickScenes(filter);
  const shots = overviewShots(scenes, orients, zoom);
  rmSync(out, { recursive: true, force: true });
  const after = join(out, "after");
  mkdirSync(after, { recursive: true });

  console.log("1. Audit (this branch)");
  const reports = auditScenes(filter);
  writeFileSync(
    join(after, "report.json"),
    JSON.stringify(
      reports.map((r) => ({ ...r, query: sceneQuery(pickScenes(r.scene)[0]!) })),
      null,
      1,
    ),
  );
  const auditMd = renderReport(reports, "CommitCity QA audit (this branch)");
  writeFileSync(join(after, "report.md"), auditMd);

  console.log(`2. Capture ${shots.length} shots (this branch)`);
  // `next dev` started here skips the predev step: pack this branch's art, or
  // the captures show placeholders (or stale art from an earlier pack).
  if (!arg("--base-url"))
    execFileSync("npx", ["tsx", "scripts/pack-assets.ts"], { stdio: "inherit" });
  await captureShots(shots, after, arg("--base-url") ?? "http://localhost:3000");

  console.log("3. Close-ups of findings");
  const closeUps = findingShots(reports, Number(arg("--max") ?? 12));
  if (closeUps.length)
    await captureShots(
      closeUps,
      join(out, "findings"),
      arg("--base-url") ?? "http://localhost:3000",
    );

  let compareMd = "";
  if (base) {
    const before = join(out, "before");
    const tree = join(out, ".base");
    console.log(`4. ${base}: worktree, audit, capture`);
    execFileSync("git", ["worktree", "add", "--force", "--detach", tree, base], {
      stdio: "inherit",
    });
    try {
      // Turbopack refuses a symlinked node_modules; pnpm links from its store, fast.
      execFileSync("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
        cwd: tree,
        stdio: "ignore",
      });
      // The ref may predate these tools: run today's QA scripts on its code.
      cpSync(resolve("scripts", "qa"), join(tree, "scripts", "qa"), { recursive: true });
      mkdirSync(before, { recursive: true });
      const tsx = (args: string[]) =>
        execFileSync("npx", ["tsx", ...args], { cwd: tree, stdio: "inherit" });
      try {
        tsx(["scripts/qa/audit.ts", "--scenes", filter, "--out", before]);
      } catch {
        console.warn(`   The audit does not run on ${base}; comparing screenshots only.`);
      }
      tsx(["scripts/pack-assets.ts"]);
      await captureShots(shots, before, undefined, tree);
      console.log("5. Compare");
      compareMd = (await compareDirs(before, after, join(out, "compare"))).markdown;
    } finally {
      execFileSync("git", ["worktree", "remove", "--force", tree], { stdio: "inherit" });
    }
  }

  const total = countBySeverity(reports.flatMap((r) => r.findings));
  const summary = [
    `# CommitCity QA · ${new Date().toISOString().slice(0, 16)}Z`,
    "",
    `Scenes: ${scenes.map((s) => s.name).join(", ")} · orientations ${orients.join(",")}${base ? ` · compared with \`${base}\`` : ""}.`,
    "",
    `Audit: P0 ${total.P0} · P1 ${total.P1} · P2 ${total.P2} · P3 ${total.P3}. ` +
      (total.P0 + total.P1
        ? "**Open P0/P1: look at findings/sheet.png before review.**"
        : "No P0/P1."),
    "",
    "- `after/sheet.png`: every scene and orientation; `after/report.md`: the audit.",
    "- `findings/sheet.png`: close-ups of the first place of each kind of finding.",
    base ? "- `compare/sheet.png`: before / after / diff; `compare/compare.md`: numbers." : "",
    "",
    compareMd,
  ].join("\n");
  writeFileSync(join(out, "summary.md"), summary);
  console.log(`\n${summary}\nWrote ${join(out, "summary.md")}.`);
}

if (process.argv[1]?.endsWith("city.ts")) void main();
