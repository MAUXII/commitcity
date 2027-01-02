import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { type CityInput, parseCityInput } from "@/core/model";
import { type Raster, decodePng, encodePng, readPackedAssets } from "@/data/assets";
import { drawCityPicture } from "@/renderer/raster/cityPicture";
import { blit, createRaster } from "@/renderer/raster/raster";
import typical from "../../../fixtures/typical.json";

// Link previews (Open Graph and X cards) for CommitCity pages: the account's own
// city drawn on the server from the packed atlas (renderer/raster), with a sign
// in the interface's wood panel holding the brand, the login and its numbers.

export const OG_SIZE = { width: 1200, height: 630 };

const DIR = join(process.cwd(), "src", "app", "_og");

/** Palette colours (ART_DIRECTION.md §16): ink, parchment, gold. */
const INK = "#2e222f";
const PAPER = "#fdcbb0";
const GOLD = "#f9c22b";

/** Interface pixels per art pixel on the sign: 3, the HUD's size on large screens. */
const PX = 3;
/** The wood panel is a nine-slice with an 8-pixel border (ui.css `.ui-panel`). */
const INSET = 8;

/** Everything a card reads from disk, loaded once per server instance. */
const resources = (async () => {
  const [assets, panel, pixel, blackletter] = await Promise.all([
    readPackedAssets(),
    readFile(join(process.cwd(), "assets", "ui", "panel-wood.png")),
    readFile(join(DIR, "PixelifySans-Regular.ttf")),
    readFile(join(DIR, "Jacquard12-Regular.ttf")),
  ]);
  if (!assets) throw new Error("link preview: no packed assets; run `pnpm pack-assets`");
  return {
    assets,
    slices: woodSlices(decodePng(panel)),
    fonts: [
      { name: "Pixelify Sans", data: pixel, weight: 400 as const, style: "normal" as const },
      { name: "Jacquard 12", data: blackletter, weight: 400 as const, style: "normal" as const },
    ],
  };
})();

const dataUrl = (raster: Raster) => `data:image/png;base64,${encodePng(raster).toString("base64")}`;

/** The nine slices of the wood panel, each scaled up to `PX`, as data URLs. */
function woodSlices(panel: Raster) {
  const cut = (x: number, y: number) => {
    const out = createRaster(INSET * PX, INSET * PX);
    blit(out, panel, { x, y, width: INSET, height: INSET }, 0, 0, PX);
    return dataUrl(out);
  };
  const far = panel.width - INSET;
  const mid = INSET;
  return {
    topLeft: cut(0, 0),
    top: cut(mid, 0),
    topRight: cut(far, 0),
    left: cut(0, mid),
    center: cut(mid, mid),
    right: cut(far, mid),
    bottomLeft: cut(0, far),
    bottom: cut(mid, far),
    bottomRight: cut(far, far),
  };
}

/** The sample town of the home card: a coast, like the home page's backdrop. */
const SAMPLE = { ...parseCityInput(typical), owner: "town14" };

/** The card of the home page, also shown for a login that has no city. */
export function homeCard(): Promise<ImageResponse> {
  return cityCard(SAMPLE, {
    title: "Your code. Your city.",
    line: "Every public repository becomes a building",
  });
}

/**
 * The picture of `input`'s city with a wooden sign in the lower-left corner:
 * the brand, a title and a line under it.
 */
export async function cityCard(
  input: CityInput,
  { title, line }: { title: string; line: string },
): Promise<ImageResponse> {
  const { assets, slices, fonts } = await resources;
  const { image } = drawCityPicture(input, assets.packed, assets.page, {
    ...OG_SIZE,
    scale: "auto",
    // The town sits right of centre, clear of the sign.
    focus: { x: 0.64, y: 0.38 },
  });
  // Logins are up to 39 characters: long ones get smaller type so the sign stays small.
  const titleSize = title.length > 22 ? 40 : title.length > 14 ? 52 : 64;
  const edge = INSET * PX;
  const tileBg = (url: string, repeat: string) => ({
    backgroundImage: `url(${url})`,
    backgroundRepeat: repeat,
    backgroundSize: `${edge}px ${edge}px`,
  });
  const corner = (url: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img elements
    <img src={url} width={edge} height={edge} alt="" />
  );
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img elements */}
      <img src={dataUrl(image)} width={OG_SIZE.width} height={OG_SIZE.height} alt="" />
      <div
        style={{
          position: "absolute",
          left: 24,
          bottom: 24,
          display: "flex",
          flexDirection: "column",
          maxWidth: OG_SIZE.width - 48,
        }}
      >
        <div style={{ display: "flex", height: edge }}>
          {corner(slices.topLeft)}
          <div style={{ display: "flex", flexGrow: 1, ...tileBg(slices.top, "repeat-x") }} />
          {corner(slices.topRight)}
        </div>
        <div style={{ display: "flex" }}>
          <div style={{ display: "flex", width: edge, ...tileBg(slices.left, "repeat-y") }} />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flexGrow: 1,
              padding: "2px 12px 8px",
              ...tileBg(slices.center, "repeat"),
            }}
          >
            <div
              style={{
                display: "flex",
                fontFamily: "Jacquard 12",
                fontSize: 44,
                lineHeight: 1,
                color: GOLD,
                textShadow: `0 3px 0 ${INK}`,
              }}
            >
              CommitCity
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: "Pixelify Sans",
                fontSize: titleSize,
                lineHeight: 1.15,
                whiteSpace: "nowrap",
                color: PAPER,
                textShadow: `0 3px 0 ${INK}`,
              }}
            >
              {title}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 4,
                fontFamily: "Pixelify Sans",
                fontSize: 32,
                whiteSpace: "nowrap",
                color: PAPER,
                textShadow: `0 3px 0 ${INK}`,
              }}
            >
              {line}
            </div>
          </div>
          <div style={{ display: "flex", width: edge, ...tileBg(slices.right, "repeat-y") }} />
        </div>
        <div style={{ display: "flex", height: edge }}>
          {corner(slices.bottomLeft)}
          <div style={{ display: "flex", flexGrow: 1, ...tileBg(slices.bottom, "repeat-x") }} />
          {corner(slices.bottomRight)}
        </div>
      </div>
    </div>,
    { ...OG_SIZE, fonts },
  );
}
