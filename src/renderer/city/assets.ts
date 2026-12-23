import { Rectangle, Texture } from "pixi.js";
import { frameKey, resolveView } from "@/core/assets";
import { type HitMask, parseBuildingKey } from "@/core/view";
import type { LoadedAssets } from "./loadAssets";

/** Building textures and hit masks cut from the atlas pages. */
export class AtlasTextures {
  private readonly sources: Texture[];
  private readonly manifests;
  private readonly textures = new Map<string, Texture>();
  private readonly masks = new Map<string, HitMask>();
  private readonly patterns = new Map<string, { texture: Texture; density: number }>();

  constructor(private readonly assets: LoadedAssets) {
    this.manifests = new Map(assets.packed.buildings.map((m) => [m.id, m]));
    this.sources = assets.atlases.map((atlas) => {
      const canvas = document.createElement("canvas");
      canvas.width = atlas.width;
      canvas.height = atlas.height;
      canvas.getContext("2d")!.putImageData(atlas, 0, 0);
      const texture = Texture.from(canvas);
      texture.source.scaleMode = "nearest";
      return texture;
    });
  }

  /** The atlas texture for a render-list key, or undefined if the atlas lacks it. */
  texture(textureKey: string): Texture | undefined {
    const frame = this.frame(textureKey);
    const source = frame && this.sources[frame.page ?? 0];
    if (!frame || !source) return undefined;
    let texture = this.textures.get(frame.key);
    if (!texture) {
      const { x, y, width, height } = frame;
      texture = new Texture({ source: source.source, frame: new Rectangle(x, y, width, height) });
      this.textures.set(frame.key, texture);
    }
    return texture;
  }

  /** Sprite pixels per world pixel of a key's texture: 2 for high-detail art. */
  density(textureKey: string): number {
    return this.frame(textureKey)?.density ?? 1;
  }

  /**
   * A texture that repeats a ground tile seamlessly: the tile's diamond in the
   * middle and its four neighbours' quarters in the corners, one tile step
   * (`width × height` sprite pixels) per repeat. For the land beyond the map.
   */
  pattern(textureKey: string): { texture: Texture; density: number } | undefined {
    const cached = this.patterns.get(textureKey);
    if (cached) return cached;
    const frame = this.frame(textureKey);
    const atlas = frame && this.assets.atlases[frame.page ?? 0];
    if (!frame || !atlas) return undefined;
    const { x, y, width, height } = frame;
    const tile = document.createElement("canvas");
    tile.width = width;
    tile.height = height;
    const pixels = new ImageData(width, height);
    for (let row = 0; row < height; row++)
      pixels.data.set(
        atlas.data.subarray(
          ((y + row) * atlas.width + x) * 4,
          ((y + row) * atlas.width + x + width) * 4,
        ),
        row * width * 4,
      );
    tile.getContext("2d")!.putImageData(pixels, 0, 0);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    for (const [dx, dy] of [
      [0, 0],
      [-width / 2, -height / 2],
      [width / 2, -height / 2],
      [-width / 2, height / 2],
      [width / 2, height / 2],
    ] as const)
      ctx.drawImage(tile, dx, dy);
    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    texture.source.addressMode = "repeat";
    const made = { texture, density: frame.density ?? 1 };
    this.patterns.set(textureKey, made);
    return made;
  }

  /**
   * Opaque pixels at world resolution: a high-detail sprite's mask is reduced to
   * one cell per world pixel, set where any of its sprite pixels is opaque.
   */
  mask(textureKey: string): HitMask | undefined {
    const frame = this.frame(textureKey);
    const atlas = frame && this.assets.atlases[frame.page ?? 0];
    if (!frame || !atlas) return undefined;
    let mask = this.masks.get(frame.key);
    if (!mask) {
      const { x, y } = frame;
      const d = frame.density ?? 1;
      const width = frame.width / d;
      const height = frame.height / d;
      const opaque = new Uint8Array(width * height);
      for (let row = 0; row < frame.height; row++)
        for (let col = 0; col < frame.width; col++)
          if (atlas.data[((y + row) * atlas.width + x + col) * 4 + 3]! > 0)
            opaque[Math.floor(row / d) * width + Math.floor(col / d)] = 1;
      mask = { width, height, opaque };
      this.masks.set(frame.key, mask);
    }
    return mask;
  }

  /**
   * High-detail pages are sampled smoothly when zoomed out below one screen pixel
   * per sprite pixel, so their fine detail averages instead of flickering.
   */
  setScreenPixelsPerWorldPixel(zoom: number) {
    this.sources.forEach((texture, page) => {
      const dense = Object.values(this.assets.packed.frames).some(
        (f) => (f.page ?? 0) === page && (f.density ?? 1) > 1,
      );
      if (!dense) return;
      const mode = zoom < 2 ? "linear" : "nearest";
      if (texture.source.scaleMode !== mode) texture.source.scaleMode = mode;
    });
  }

  destroy() {
    for (const texture of this.textures.values()) texture.destroy();
    this.textures.clear();
    for (const { texture } of this.patterns.values()) texture.destroy(true);
    this.patterns.clear();
    for (const texture of this.sources) texture.destroy(true);
  }

  /**
   * Building keys map to a frame by manifest, nearest view and variant (levels
   * share one drawing); ground, road and decoration keys are frame keys already.
   */
  private frame(textureKey: string) {
    const building = parseBuildingKey(textureKey);
    let key = textureKey;
    if (building) {
      const manifest = this.manifests.get(building.manifestId);
      if (!manifest) return undefined;
      key = frameKey(manifest.id, resolveView(manifest, building.view), building.variant as never);
    }
    const frame = this.assets.packed.frames[key];
    return frame && { key, ...frame };
  }
}
