// The game in a headless browser: starts `next dev` when nothing answers at the
// base URL, opens dev-page scenes and waits until the city has finished drawing.
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { type Browser, type Page, chromium } from "playwright";

/** Chromium preinstalled in some sandboxes; elsewhere run `pnpm exec playwright install chromium` once. */
const PREINSTALLED = "/opt/pw-browsers/chromium";

export async function launch(): Promise<Browser> {
  // Software WebGL is slow but exact; the same flags on every machine keep captures comparable.
  const args = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"];
  try {
    return await chromium.launch({ args });
  } catch (error) {
    const bin = process.env.QA_CHROMIUM ?? (existsSync(PREINSTALLED) ? PREINSTALLED : undefined);
    if (!bin) throw error;
    return chromium.launch({ args, executablePath: bin });
  }
}

async function answers(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * The base URL of a running dev server: `base` if it answers, else a `next dev`
 * started in `cwd` on `port` (stopped by the returned `stop`).
 */
export async function devServer(
  base: string | undefined,
  { cwd = process.cwd(), port = 3123 } = {},
): Promise<{ url: string; stop: () => void }> {
  if (base && (await answers(`${base}/dev/city?fixture=tiny`)))
    return { url: base, stop: () => {} };
  const url = `http://localhost:${port}`;
  if (await answers(`${url}/dev/city?fixture=tiny`)) return { url, stop: () => {} };
  console.log(`Starting next dev in ${cwd} on port ${port}…`);
  let child: ChildProcess | null = null;
  let exited = false;
  const start = () => {
    exited = false;
    child = spawn("npx", ["next", "dev", "--port", String(port)], {
      cwd,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: "ignore",
      detached: true,
    });
    child.on("exit", () => (exited = true));
  };
  const stop = () => {
    try {
      if (child?.pid) process.kill(-child.pid, "SIGTERM");
    } catch {
      // already gone
    }
  };
  start();
  // `next dev` may stop once on its first run to show a notice; start it again.
  let restarts = 0;
  for (let i = 0; i < 120; i++) {
    if (await answers(`${url}/dev/city?fixture=tiny`)) return { url, stop };
    if (exited && restarts++ < 2) start();
    await new Promise((r) => setTimeout(r, 1000));
  }
  stop();
  throw new Error(`next dev did not answer on ${url}`);
}

// The dev page controls and the Next.js dev badge are not part of the city.
const HIDE_UI = `[data-testid="city-controls"],nextjs-portal{display:none!important}`;

/**
 * Opens a dev-page URL and waits until the city is drawn with its art and the
 * picture stops changing (the art loads after the first frame).
 */
export async function openCity(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "load" });
  await page.addStyleTag({ content: HIDE_UI });
  await page.waitForFunction(
    () => {
      const stats = document.querySelector('[data-testid="city-stats"]')?.textContent ?? "";
      const sprites = Number(/(\d+) sprites/.exec(stats)?.[1] ?? 0);
      return sprites > 0;
    },
    undefined,
    { timeout: 120_000 },
  );
  let last: Buffer | null = null;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(700);
    const shot = await page.screenshot();
    if (last && shot.equals(last)) return;
    last = shot;
  }
}
