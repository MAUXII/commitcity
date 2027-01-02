import { type Pane, type PackedAssets, overlayPanes } from "@/core/assets";

// Kept free of PixiJS so the page can start loading assets before the renderer.

/** The packed artist assets as loaded in the browser: catalog plus atlas pixels. */
export interface LoadedAssets {
  packed: PackedAssets;
  /** One per atlas page; empty when there are no sprites yet. */
  atlases: ImageData[];
  /**
   * The windows of each sprite that has a night-lights overlay, by frame key
   * (PackedAssets.lights). Kept as pixel lists, not pages: windows are a
   * sliver of each page.
   */
  lights: Map<string, Pane[]>;
}

/**
 * Fetches the catalog written by `pnpm pack-assets` and decodes its atlas. Resolves
 * to null when the catalog does not exist, so the city still renders with
 * placeholders.
 */
export async function loadAssets(catalogUrl: string): Promise<LoadedAssets | null> {
  const response = await fetch(catalogUrl);
  if (!response.ok) return null;
  const packed = (await response.json()) as PackedAssets;
  if (Object.keys(packed.frames).length === 0) return { packed, atlases: [], lights: new Map() };

  const decode = async (path: string) => {
    const image = await fetch(new URL(path, new URL(catalogUrl, location.href)));
    if (!image.ok) throw new Error(`atlas ${path}: HTTP ${image.status}`);
    const bitmap = await createImageBitmap(await image.blob(), { premultiplyAlpha: "none" });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return context.getImageData(0, 0, canvas.width, canvas.height);
  };
  const lights = new Map<string, Pane[]>();
  const readLights = async (path: string | null, page: number) => {
    if (!path) return;
    const sheet = await decode(path);
    for (const [key, f] of Object.entries(packed.frames)) {
      if (!f.lit || (f.page ?? 0) !== page) continue;
      const cut = new ImageData(f.width, f.height);
      for (let row = 0; row < f.height; row++)
        cut.data.set(
          sheet.data.subarray(
            ((f.y + row) * sheet.width + f.x) * 4,
            ((f.y + row) * sheet.width + f.x + f.width) * 4,
          ),
          row * f.width * 4,
        );
      lights.set(key, overlayPanes(cut));
    }
  };
  const [atlases] = await Promise.all([
    Promise.all(packed.images.map(decode)),
    Promise.all((packed.lights ?? []).map(readLights)),
  ]);
  return { packed, atlases, lights };
}
