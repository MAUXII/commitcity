import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PackedAssets } from "@/core/assets";
import { type Raster, decodePng } from "./png";

/** The packed assets as read on the server: the catalogue, and atlas pages decoded on demand. */
export interface ServerAssets {
  packed: PackedAssets;
  /** Atlas page `index`, decoded the first time it is asked for. */
  page(index: number): Raster;
}

/**
 * Reads what `pnpm pack-assets` wrote to `public/generated/assets` (catalogue and
 * atlas page files). Pages are decoded lazily: a page is 4096 × 4096 RGBA (64 MB
 * decoded), and a picture of one city needs only some of them. Null when the
 * assets have not been packed.
 */
export async function readPackedAssets(): Promise<ServerAssets | null> {
  // Spelled out here, so build tracing sees which folder is read.
  const dir = join(process.cwd(), "public", "generated", "assets");
  let packed: PackedAssets;
  try {
    packed = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8")) as PackedAssets;
  } catch {
    return null;
  }
  const files = await Promise.all(packed.images.map((name) => readFile(join(dir, name))));
  const pages = new Map<number, Raster>();
  return {
    packed,
    page(index) {
      let raster = pages.get(index);
      if (!raster) {
        const file = files[index];
        if (!file) throw new Error(`atlas page ${index} is missing`);
        raster = decodePng(file);
        pages.set(index, raster);
      }
      return raster;
    },
  };
}
