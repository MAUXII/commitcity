import type { BuildingManifest, Variant, View } from "./manifest";
import type { TileManifest } from "./tiles";

// The packed form of the artist assets that the app loads: one atlas image plus
// this JSON (ARCHITECTURE.md §9). Written by `pnpm pack-assets`.

export interface AtlasFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Index into `PackedAssets.images`; 0 when absent. */
  page?: number;
  /** Sprite pixels per world pixel; 1 when absent (ART_DIRECTION.md §4.4). */
  density?: number;
  /**
   * The sprite has a night-lights overlay (ART_DIRECTION.md §11), at the same
   * place on its page's lights image (`PackedAssets.lights`).
   */
  lit?: true;
}

export interface PackedAssets {
  /** Atlas page paths relative to the catalog file. */
  images: string[];
  /**
   * Per atlas page, the image of its sprites' lights overlays, laid out like
   * the page itself (null for a page with none). Absent when no sprite has one.
   */
  lights?: (string | null)[];
  buildings: BuildingManifest[];
  /** Ground, road and vegetation folders. */
  tiles: TileManifest[];
  /** Buildings keyed by `frameKey`; tiles keyed by their render-list texture key. */
  frames: Record<string, AtlasFrame>;
}

export function frameKey(manifestId: string, view: View, variant: Variant): string {
  return `building/${manifestId}/view-${view}/${variant}`;
}

/**
 * The view to draw when `view` is wanted. Symmetric buildings always use view 0;
 * otherwise the opposite view (a building drawn in two views looks the same
 * turned half round), then the nearest one, preferring the next clockwise, so a
 * building never disappears (ART_DIRECTION.md §8).
 */
export function resolveView(manifest: Pick<BuildingManifest, "views" | "symmetric">, view: View) {
  if (manifest.symmetric) return 0;
  for (const step of [0, 2, 1, 3]) {
    const candidate = ((view + step) % 4) as View;
    if (manifest.views.includes(candidate)) return candidate;
  }
  return 0;
}

/**
 * Places rectangles in rows ("shelves"), tallest first, with a 1 px gap so
 * neighbors never bleed into each other. Deterministic: ties keep input order.
 */
export function packShelves(
  sizes: readonly { width: number; height: number }[],
  maxWidth = 2048,
): { positions: { x: number; y: number }[]; width: number; height: number } {
  const GAP = 1;
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]!.height - sizes[a]!.height || a - b);
  const positions: { x: number; y: number }[] = new Array(sizes.length);
  let x = 0;
  let y = 0;
  let shelf = 0;
  let width = 0;
  for (const i of order) {
    const size = sizes[i]!;
    if (size.width > maxWidth) throw new Error(`sprite wider than the atlas (${size.width} px)`);
    if (x > 0 && x + size.width > maxWidth) {
      y += shelf + GAP;
      x = 0;
      shelf = 0;
    }
    positions[i] = { x, y };
    x += size.width + GAP;
    shelf = Math.max(shelf, size.height);
    width = Math.max(width, x - GAP);
  }
  return { positions, width, height: sizes.length ? y + shelf : 0 };
}

/**
 * Shelf packing over several pages of at most `maxWidth` × `maxHeight`, so a large
 * catalogue stays within the texture size every GPU supports. Sprites keep the
 * tallest-first order of `packShelves`; a shelf that would overflow a page starts
 * the next one.
 */
export function packPages(
  sizes: readonly { width: number; height: number }[],
  maxWidth = 2048,
  maxHeight = 4096,
): {
  positions: { x: number; y: number; page: number }[];
  pages: { width: number; height: number }[];
} {
  const GAP = 1;
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]!.height - sizes[a]!.height || a - b);
  const positions: { x: number; y: number; page: number }[] = new Array(sizes.length);
  const pages: { width: number; height: number }[] = [];
  let page = { width: 0, height: 0 };
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const i of order) {
    const size = sizes[i]!;
    if (size.width > maxWidth || size.height > maxHeight)
      throw new Error(`sprite larger than an atlas page (${size.width} × ${size.height} px)`);
    if (x > 0 && x + size.width > maxWidth) {
      y += shelf + GAP;
      x = 0;
      shelf = 0;
    }
    if (y + size.height > maxHeight) {
      pages.push(page);
      page = { width: 0, height: 0 };
      x = 0;
      y = 0;
      shelf = 0;
    }
    positions[i] = { x, y, page: pages.length };
    x += size.width + GAP;
    shelf = Math.max(shelf, size.height);
    page.width = Math.max(page.width, x - GAP);
    page.height = Math.max(page.height, y + shelf);
  }
  if (sizes.length) pages.push(page);
  return { positions, pages };
}
