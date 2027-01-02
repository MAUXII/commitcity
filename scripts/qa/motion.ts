// pnpm qa:motion — city life in motion, frame by frame, in the real renderer:
// how far each car's sprite moves on screen from one frame to the next, and a
// short video of the scene (08.0). Stills miss shaking; this does not.
//
// Usage:
//   pnpm qa:motion [--scene typical] [--zoom 4] [--at 4,-6] [--t 94] [--seconds 3]
//                  [--fps 60] [--video qa-out/motion/typical.mp4] [--base-url http://localhost:3000]
//
// A car moving steadily steps about one screen pixel a frame at 60 fps and 4×
// (1.4 px on a diagonal across the screen), in even steps. Before 08.0 positions were rounded to whole world pixels, so at
// 4× a car jumped four screen pixels sideways, then four down: it hopped.
// Fails (exit code 1) when a car jumps more than --max-step screen pixels.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { arg, flag } from "./lib/args";
import { devServer, launch, openCity } from "./lib/browser";
import { type Scene, pickScenes, sceneQuery } from "./lib/scene";

const name = arg("--scene") ?? "typical";
// A standard scene, or any fixture by its name.
const scene = pickScenes(name)[0] ?? { name, fixture: name as Scene["fixture"] };
const zoom = Number(arg("--zoom") ?? 4);
const [ax, ay] = (arg("--at") ?? "4,-6").split(",").map(Number) as [number, number];
const t0 = Number(arg("--t") ?? 94);
const seconds = Number(arg("--seconds") ?? 3);
const fps = Number(arg("--fps") ?? 60);
/**
 * The most a car may move on screen in one frame: a car across the screen on
 * a diagonal covers √2 × CAR_SPEED (0.9) × 16 world pixels a second.
 */
const maxStep = Number(arg("--max-step") ?? Math.ceil((Math.SQRT2 * 0.9 * 16 * zoom * 1.1) / fps));
const video = arg("--video");

async function main() {
  const server = await devServer(arg("--base-url") ?? "http://localhost:3000");
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const query = sceneQuery(scene, { zoom, at: { x: ax, y: ay } });
    await openCity(page, `${server.url}/dev/city?${query}&t=${t0}`);
    await page.waitForFunction(
      () => (window as unknown as { __cityRenderer?: unknown }).__cityRenderer,
      undefined,
      { timeout: 120_000 },
    );
    const frames = Math.round(seconds * fps);
    // Sprite positions in screen pixels, per car, per frame (null: not shown).
    const tracks = await page.evaluate(
      ({ t0, frames, fps }) => {
        // Private fields, read for QA only.
        const r = (window as unknown as { __cityRenderer: unknown }).__cityRenderer as {
          getZoom(): number;
          setLifeTime(t: number): void;
          life: {
            agents: {
              kind: string;
              sprite: { visible: boolean; x: number; y: number; texture: { uid: number } };
            }[];
          };
        };
        const z = r.getZoom();
        const out: ([number, number, number] | null)[][] = [];
        for (let k = 0; k < frames; k++) {
          r.setLifeTime(t0 + k / fps);
          r.life.agents.forEach((a, i) => {
            if (a.kind !== "car") return;
            (out[i] ??= []).push(
              a.sprite.visible ? [a.sprite.x * z, a.sprite.y * z, a.sprite.texture.uid] : null,
            );
          });
        }
        return out.filter(Boolean);
      },
      { t0, frames, fps },
    );
    let steps = 0;
    let worst = 0;
    let uneven = 0;
    for (const track of tracks)
      for (let k = 2; k < track.length; k++) {
        const [a, b, c] = [track[k - 2], track[k - 1], track[k]];
        // Same drawing over three frames: no turn from one view to the next.
        if (!a || !b || !c || a[2] !== b[2] || b[2] !== c[2]) continue;
        steps++;
        const step = Math.max(Math.abs(c[0] - b[0]), Math.abs(c[1] - b[1]));
        worst = Math.max(worst, step);
        const before = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        if (Math.abs(step - before) > 1) uneven++;
      }
    console.log(
      `${scene.name} zoom ${zoom} at ${ax},${ay} t ${t0}+${seconds}s @${fps} fps: ${tracks.length} cars, ${steps} steps, ` +
        `largest step ${worst} px, uneven steps ${uneven} (${((100 * uneven) / Math.max(1, steps)).toFixed(1)}%)`,
    );
    if (video) {
      // The same frames as a video, the middle of the screen at 2× (nearest).
      const dir = join(dirname(video), `.frames-${Date.now()}`);
      mkdirSync(dir, { recursive: true });
      for (let k = 0; k < frames; k++) {
        await page.evaluate(
          (t) => {
            (
              window as never as { __cityRenderer: { setLifeTime(t: number): void } }
            ).__cityRenderer.setLifeTime(t);
            return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          },
          t0 + k / fps,
        );
        await page.screenshot({
          path: join(dir, `${String(k).padStart(4, "0")}.png`),
          clip: { x: 400, y: 250, width: 480, height: 300 },
        });
      }
      execFileSync("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-framerate",
        String(fps),
        "-i",
        join(dir, "%04d.png"),
        "-vf",
        "scale=iw*2:ih*2:flags=neighbor",
        "-pix_fmt",
        "yuv420p",
        video,
      ]);
      if (!flag("--keep-frames")) rmSync(dir, { recursive: true, force: true });
      console.log(`video: ${video}`);
    }
    if (worst > maxStep) {
      console.error(`FAIL: a car jumped ${worst} screen pixels in one frame (max ${maxStep})`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.stop();
  }
}

void main();
