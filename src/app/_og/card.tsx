import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { Archetype } from "@/core/generation/geography";

// Link previews (Open Graph and X cards) for CommitCity pages. Drawn by
// `next/og` from the fonts and city pictures in this folder (see README.md).

export const OG_SIZE = { width: 1200, height: 630 };

const DIR = join(process.cwd(), "src", "app", "_og");

/** Palette colours (ART_DIRECTION.md §16): wood, ink, parchment, gold. */
const WOOD = "#4c3e24";
const WOOD_LIGHT = "#966c6c";
const INK = "#2e222f";
const PAPER = "#fdcbb0";
const PAPER_DIM = "#ab947a";
const GOLD = "#f9c22b";

async function backdrop(archetype: Archetype): Promise<string> {
  const image = await readFile(join(DIR, "backdrops", `${archetype}.jpg`));
  return `data:image/jpeg;base64,${image.toString("base64")}`;
}

async function fonts() {
  const [pixel, blackletter] = await Promise.all([
    readFile(join(DIR, "PixelifySans-Regular.ttf")),
    readFile(join(DIR, "Jacquard12-Regular.ttf")),
  ]);
  return [
    { name: "Pixelify Sans", data: pixel, weight: 400 as const, style: "normal" as const },
    { name: "Jacquard 12", data: blackletter, weight: 400 as const, style: "normal" as const },
  ];
}

/**
 * A picture of a CommitCity town of the same kind of land, with a wooden sign
 * in the lower-left corner: the brand, a title and a line under it.
 */
/** The card of the home page, also shown for a login that has no city. */
export function homeCard(): Promise<ImageResponse> {
  return cityCard({
    archetype: "coast",
    title: "Your code. Your city.",
    line: "Every public repository becomes a building.",
  });
}

export async function cityCard({
  archetype,
  title,
  line,
}: {
  archetype: Archetype;
  title: string;
  line: string;
}): Promise<ImageResponse> {
  const [src, fontList] = await Promise.all([backdrop(archetype), fonts()]);
  // Long logins (up to 39 characters) get a smaller title so the sign stays on the picture.
  const titleSize = title.length > 24 ? 44 : title.length > 14 ? 60 : 76;
  const signWidth = OG_SIZE.width - 64;
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img elements */}
      <img src={src} width={OG_SIZE.width} height={OG_SIZE.height} alt="" />
      <div
        style={{
          position: "absolute",
          left: 32,
          bottom: 32,
          display: "flex",
          flexDirection: "column",
          maxWidth: signWidth,
          padding: "18px 28px 22px",
          background: WOOD,
          border: `6px solid ${INK}`,
          boxShadow: `inset 0 4px 0 ${WOOD_LIGHT}, 0 6px 0 ${INK}`,
        }}
      >
        <div style={{ display: "flex", fontFamily: "Jacquard 12", fontSize: 44, color: GOLD }}>
          CommitCity
        </div>
        <div
          style={{
            display: "flex",
            fontFamily: "Pixelify Sans",
            fontSize: titleSize,
            lineHeight: 1.1,
            whiteSpace: "nowrap",
            color: PAPER,
            textShadow: `0 4px 0 ${INK}`,
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 10,
            fontFamily: "Pixelify Sans",
            fontSize: 28,
            color: PAPER_DIM,
          }}
        >
          {line}
        </div>
      </div>
    </div>,
    { ...OG_SIZE, fonts: fontList },
  );
}
