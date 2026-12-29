// Labelled contact sheets: an HTML page of images and captions, photographed
// by the browser, so every panel says what it shows (docs/VISUAL_QA.md §4).
import { readFileSync } from "node:fs";
import type { Browser } from "playwright";

export interface Panel {
  file: string;
  caption: string;
  /** Shown under the caption in a warning colour. */
  note?: string;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export async function contactSheet(
  browser: Browser,
  panels: readonly Panel[],
  out: string,
  { title = "", columns = 2, scale = 1 } = {},
): Promise<void> {
  const cells = panels
    .map((p) => {
      const data = readFileSync(p.file).toString("base64");
      return `<figure><img src="data:image/png;base64,${data}"><figcaption>${esc(p.caption)}${
        p.note ? `<br><b>${esc(p.note)}</b>` : ""
      }</figcaption></figure>`;
    })
    .join("");
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:12px;background:#1d1f24;color:#e8e8e8;font:14px/1.35 monospace}
    h1{font-size:16px;margin:0 0 10px}
    .grid{display:grid;grid-template-columns:repeat(${columns},max-content);gap:10px}
    figure{margin:0;background:#2a2d34;padding:6px}
    img{display:block;image-rendering:pixelated;zoom:${scale}}
    figcaption{padding-top:4px;max-width:${640 * scale}px}
    b{color:#ffb454;font-weight:normal}
  </style><h1>${esc(title)}</h1><div class="grid">${cells}</div>`;
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: out, fullPage: true });
  await page.close();
}
