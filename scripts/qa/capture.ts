// pnpm qa:capture — real game screenshots of fixed scenes, reproducible: the
// same scenes, cameras and orientations every run, so two branches can be
// compared pixel by pixel (pnpm qa:compare).
//
// Usage:
//   pnpm qa:capture [--scenes typical,demo3-400] [--zoom 2] [--orient 0,1,2,3]
//                   [--out qa-out/capture/current] [--base-url http://localhost:3000]
//   pnpm qa:capture --findings qa-out/audit/report.json [--max 16]
//     close-ups (zoom 3) of the first place of each kind of finding, P0/P1 first.
//
// Starts `next dev` on port 3123 when nothing answers at --base-url.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import type { Orientation } from "../../src/core/view";
import { arg } from "./lib/args";
import { devServer, launch, openCity } from "./lib/browser";
import { type Finding, type SceneReport, summarize } from "./lib/report";
import { type Scene, pickScenes, sceneQuery } from "./lib/scene";
import { type Panel, contactSheet } from "./lib/sheet";

export interface Shot {
  /** File name without folder, the same on every branch. */
  name: string;
  scene: Scene;
  o: Orientation;
  zoom?: number;
  at?: { x: number; y: number };
  caption: string;
  note?: string;
  /** Keep only the middle of the screen, this size. */
  crop?: { width: number; height: number };
}

const VIEWPORT = { width: 1280, height: 800 };

/** The standard shots: every scene in the given orientations at one zoom. */
export function overviewShots(
  scenes: readonly Scene[],
  orients: Orientation[],
  zoom?: number,
): Shot[] {
  return scenes.flatMap((scene) =>
    orients.map((o): Shot => ({
      name: `${scene.name}-o${o}${zoom ? `-z${zoom}` : ""}`,
      scene,
      o,
      zoom,
      caption: `${scene.name} · ${sceneQuery(scene, { o, zoom })}`,
    })),
  );
}

/** Close-ups of audit findings: the first place of each kind, worst first. */
export function findingShots(reports: (SceneReport & { query?: string })[], max: number): Shot[] {
  const all = reports.flatMap((r) => r.findings.map((f) => ({ f, scene: r.scene })));
  // The camera stays over the map, so only findings on it can be centred.
  const onMap = all.filter(
    (x) => x.f.world && !/\((outside the map|backdrop)\)$/.test(x.f.message),
  );
  const groups = summarize(onMap.map((x) => x.f));
  return groups.slice(0, max).map((g, i): Shot => {
    const scene = pickScenes(all.find((x) => x.f === g.sample)!.scene)[0]!;
    const f: Finding = g.sample;
    const o = (f.o ?? 0) as Orientation;
    return {
      name: `finding-${String(i + 1).padStart(2, "0")}-${f.check}`,
      scene,
      o,
      zoom: 3,
      at: f.world,
      caption: `${g.severity} ${f.check} ×${g.count} · ${scene.name} at ${f.world!.x},${f.world!.y} o${o}`,
      note: f.message,
      crop: { width: 640, height: 400 },
    };
  });
}

export async function captureShots(
  shots: readonly Shot[],
  out: string,
  baseUrl?: string,
  cwd?: string,
) {
  mkdirSync(out, { recursive: true });
  const server = await devServer(baseUrl, { cwd, port: cwd ? 3124 : 3123 });
  const browser = await launch();
  const panels: Panel[] = [];
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    for (const shot of shots) {
      const url = `${server.url}/dev/city?${sceneQuery(shot.scene, shot)}`;
      const started = performance.now();
      await openCity(page, url);
      const file = join(out, `${shot.name}.png`);
      const clip = shot.crop && {
        x: Math.round((VIEWPORT.width - shot.crop.width) / 2),
        y: Math.round((VIEWPORT.height - shot.crop.height) / 2),
        ...shot.crop,
      };
      await page.screenshot({ path: file, clip });
      if (shot.crop) markCentre(file);
      console.log(`  ${shot.name} (${Math.round(performance.now() - started)} ms)`);
      panels.push({ file, caption: shot.caption, note: shot.note });
    }
    await page.close();
    // Overviews are shown at half size; close-ups at double size, pixels kept sharp.
    const closeUps = shots.every((s) => s.crop);
    await contactSheet(browser, panels, join(out, "sheet.png"), {
      title: `CommitCity QA capture · ${out}`,
      columns: closeUps ? 2 : 4,
      scale: closeUps ? 1 : 0.5,
    });
  } finally {
    await browser.close();
    server.stop();
  }
  return panels;
}

/** A thin ring round the middle of a close-up, where the finding is. */
function markCentre(file: string) {
  const png = PNG.sync.read(readFileSync(file));
  const cx = png.width / 2;
  const cy = png.height / 2;
  for (let a = 0; a < 720; a++) {
    const t = (a / 720) * 2 * Math.PI;
    for (const r of [40, 41]) {
      const x = Math.round(cx + Math.cos(t) * r * 2);
      const y = Math.round(cy + Math.sin(t) * r);
      if (x < 0 || y < 0 || x >= png.width || y >= png.height) continue;
      const i = (y * png.width + x) * 4;
      png.data.set([255, 64, 160, 255], i);
    }
  }
  writeFileSync(file, PNG.sync.write(png));
}

if (process.argv[1]?.endsWith("capture.ts")) {
  const findings = arg("--findings");
  const orients = (arg("--orient") ?? "0,1,2,3").split(",").map(Number) as Orientation[];
  const zoom = arg("--zoom") ? Number(arg("--zoom")) : undefined;
  const shots = findings
    ? findingShots(JSON.parse(readFileSync(findings, "utf8")), Number(arg("--max") ?? 16))
    : overviewShots(
        pickScenes(arg("--scenes") ?? "typical,demo0-100,demo3-400,demo7-100"),
        orients,
        zoom,
      );
  const out = arg("--out") ?? join("qa-out", "capture", findings ? "findings" : "current");
  console.log(`Capturing ${shots.length} shots into ${out}…`);
  void captureShots(shots, out, arg("--base-url") ?? "http://localhost:3000").then(() =>
    console.log(`Wrote ${join(out, "sheet.png")}.`),
  );
}
