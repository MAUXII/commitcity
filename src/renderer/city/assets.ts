import { Rectangle, Texture } from "pixi.js";
import { findPanes, frameKey, resolveView } from "@/core/assets";
import { type HitMask, parseBuildingKey } from "@/core/view";
import type { LoadedAssets } from "./loadAssets";

/** Building textures and hit masks cut from the atlas pages. */
/**
 * Panes from this size up (world pixels) glow softer, down to 62 % at
 * `GLASS_PANE`: a shop window or a bay of a glass wall lit at full strength
 * reads as a flat block.
 */
const ROOM_PANE = 8;
const GLASS_PANE = 20;
/** Beyond this many panes a building is an office or a tower: fewer rooms lit. */
const MANY_PANES = 40;

export class AtlasTextures {
  private readonly sources: Texture[];
  private readonly manifests;
  private readonly textures = new Map<string, Texture>();
  private readonly masks = new Map<string, HitMask>();
  private readonly patterns = new Map<string, { texture: Texture; density: number }>();
  private readonly lit = new Map<string, Texture | null>();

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
    // A road is drawn over the ground with its own edges (kerbs, lines, a bare
    // margin), so it does not repeat: its neighbours' kerbs would show as stray
    // lines beside it. Past an edge where the road runs on, it continues with
    // its own edge pixels; past the others there is nothing.
    if (textureKey.startsWith("road/")) {
      // A fork's pieces run on on every side (their bare ground is clear at the edge).
      const shape = textureKey.split("/")[2] ?? "";
      const mask = shape.startsWith("fork") ? 0 : Number.parseInt(shape, 10) || 0;
      const made = { texture: edgeExtended(pixels, mask), density: frame.density ?? 1 };
      this.patterns.set(textureKey, made);
      return made;
    }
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
   * The lit windows of a building at night: a texture the size of its sprite
   * with only the panes that have a light on, in warm lamplight or a cooler
   * white. `pattern` (0–3) picks which panes, so a street of one design is not
   * lit alike; higher patterns light more of them. Null when it has no windows.
   */
  lights(textureKey: string, pattern: number): Texture | null {
    const frame = this.frame(textureKey);
    const atlas = frame && this.assets.atlases[frame.page ?? 0];
    if (!frame || !atlas) return null;
    const cacheKey = `${frame.key}|${pattern}`;
    const hit = this.lit.get(cacheKey);
    if (hit !== undefined) return hit;
    const { x, y, width, height } = frame;
    const density = frame.density ?? 1;
    // The building's own lights overlay when it has one; otherwise its
    // windows are guessed from the art.
    let panes = this.assets.lights.get(frame.key);
    if (!panes) {
      const pixels = new ImageData(width, height);
      for (let row = 0; row < height; row++)
        pixels.data.set(
          atlas.data.subarray(
            ((y + row) * atlas.width + x) * 4,
            ((y + row) * atlas.width + x + width) * 4,
          ),
          row * width * 4,
        );
      panes = findPanes(pixels);
    }
    let made: Texture | null = null;
    if (panes.length) {
      const out = new ImageData(width, height);
      const share = ([40, 55, 70, 85][pattern] ?? 55) * (panes.length > MANY_PANES ? 0.55 : 1);
      panes.forEach((pane, i) => {
        const roll = (Math.imul(i + 1, 2654435761) + Math.imul(pattern + 7, 40503)) >>> 0;
        if (roll % 100 >= share) return;
        // Most rooms in lamplight, some in a cooler white, a few dim.
        const tone = (roll >>> 8) % 10;
        const color = tone < 6 ? [255, 210, 120] : tone < 8 ? [236, 232, 206] : [214, 160, 92];
        const area = pane.length / (density * density);
        const k =
          1 - 0.38 * Math.min(1, Math.max(0, (area - ROOM_PANE) / (GLASS_PANE - ROOM_PANE)));
        for (const p of pane)
          out.data.set([color[0]! * k, color[1]! * k, color[2]! * k, 255], p * 4);
      });
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.putImageData(out, 0, 0);
      made = Texture.from(canvas);
      made.source.scaleMode = "nearest";
    }
    this.lit.set(cacheKey, made);
    return made;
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
    for (const texture of this.lit.values()) texture?.destroy(true);
    this.lit.clear();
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

/**
 * A road tile whose pixels outside its diamond, past a side its road runs on
 * through (`mask`, view sides as SIDE_OFFSETS), copy the nearest pixel at the
 * diamond's edge, and are clear past the other sides: a slope mesh that reaches
 * a pixel or two past the diamond closes the seam with the next road tile and
 * adds nothing beside the road.
 */
function edgeExtended(pixels: ImageData, mask: number): Texture {
  const { width, height, data } = pixels;
  const out = new ImageData(width, height);
  const cx = width / 2;
  const cy = height / 2;
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const dx = col + 0.5 - cx;
      const dy = row + 0.5 - cy;
      // Diamond distance: 1 on the diamond's edge.
      const u = Math.abs(dx) / cx + Math.abs(dy) / cy;
      let sx = col;
      let sy = row;
      if (u > 1) {
        // The side it lies past: +x lower right, +y lower left, -x upper left, -y upper right.
        const side = dy >= 0 ? (dx >= 0 ? 0 : 1) : dx < 0 ? 2 : 3;
        if (!(mask & (1 << side))) continue;
        // Beside a vertex both sides that meet there must run on.
        const nearX = Math.abs(dy) < 2 ? (dx >= 0 ? 0b1001 : 0b0110) : 0;
        const nearY = Math.abs(dx) < 4 ? (dy >= 0 ? 0b0011 : 0b1100) : 0;
        const both = nearX | nearY;
        if ((mask & both) !== both) continue;
        // Back along the ray to the centre, a texel inside the edge.
        const f = Math.max(0, 1 - 1 / Math.min(cx, cy)) / u;
        sx = Math.min(width - 1, Math.max(0, Math.floor(cx + dx * f)));
        sy = Math.min(height - 1, Math.max(0, Math.floor(cy + dy * f)));
      }
      const from = (sy * width + sx) * 4;
      out.data.set(data.subarray(from, from + 4), (row * width + col) * 4);
    }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(out, 0, 0);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = "nearest";
  // Clamped: past a vertex the mesh samples the column or row at that vertex,
  // never the far side of the tile.
  texture.source.addressMode = "clamp-to-edge";
  return texture;
}
