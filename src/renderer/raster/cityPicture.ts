import {
  type PackedAssets,
  createCatalog,
  frameKey,
  resolveView,
  withPlaceholders,
} from "@/core/assets";
import { generateCity, generateOutskirts } from "@/core/generation";
import type { CityInput } from "@/core/model";
import {
  type RenderItem,
  TILE_32,
  type Wall,
  buildRenderList,
  parseBuildingKey,
  screenToWorld,
  spriteOrigin,
  worldToScreen,
} from "@/core/view";
import { shading } from "../city/shading";
import { shorePainter } from "../city/shores";
import {
  type Raster,
  type Rgb,
  blend,
  blit,
  createRaster,
  fillPolygon,
  texturedTriangle,
} from "./raster";

// The city drawn on the server, for link previews: the same generation, render
// list, atlas and anchors as the browser renderer (CityRenderer), in software.
// A still daytime picture: no traffic, no night lights, no sky tint. Slopes are
// drawn as textured triangles like the renderer's meshes, with its hill shading
// and painted shores.

// Shores and shading paint into ImageData; give the server a minimal one.
if (typeof globalThis.ImageData === "undefined") {
  class ServerImageData {
    readonly data: Uint8ClampedArray;
    constructor(
      readonly width: number,
      readonly height: number,
    ) {
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  }
  (globalThis as { ImageData?: unknown }).ImageData = ServerImageData;
}

/** Grass beyond everything drawn (the renderer's backdrop colour for land). */
const GRASS: Rgb = [104, 148, 50];
const WALL_LIT: Rgb = [0xb8, 0xae, 0x9a];
const WALL_SHADE: Rgb = [0x8a, 0x81, 0x70];

export interface CityPictureOptions {
  width: number;
  height: number;
  /**
   * Picture pixels per world pixel (the renderer's zoom). "auto": the largest
   * of 4, 3 and 2 at which the town fits comfortably (a big town is cropped
   * around its middle), so a small town does not sit in a field of grass.
   */
  scale: number | "auto";
  /** Where the town's centre goes, as fractions of the picture (0–1). */
  focus: { x: number; y: number };
}

export interface CityPicture {
  image: Raster;
  /** Buildings of the city (wings and month houses included), as the page counts them. */
  buildings: number;
}

/**
 * The city `input` as a still picture, drawn from the packed atlas. `page(i)`
 * returns atlas page `i` decoded (called only for the pages the picture uses).
 */
export function drawCityPicture(
  input: CityInput,
  packed: PackedAssets,
  page: (index: number) => Raster,
  { width, height, scale, focus }: CityPictureOptions,
): CityPicture {
  const tile = TILE_32;
  const model = generateCity(input, createCatalog(withPlaceholders(packed.buildings)));
  const surroundings = generateOutskirts(input.owner, model);
  const list = buildRenderList(model, 0, tile, surroundings);
  const manifests = new Map(packed.buildings.map((m) => [m.id, m]));

  const frameOf = (textureKey: string) => {
    const building = parseBuildingKey(textureKey);
    let key = textureKey;
    if (building) {
      const manifest = manifests.get(building.manifestId);
      if (!manifest) return undefined;
      key = frameKey(manifest.id, resolveView(manifest, building.view), building.variant as never);
    }
    return packed.frames[key];
  };
  const sizeOf = (textureKey: string) => {
    const f = frameOf(textureKey);
    const d = f?.density ?? 1;
    return f ? { width: f.width / d, height: f.height / d } : { width: 0, height: 0 };
  };

  // The town: the box around its buildings, in 1× world pixels.
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const item of list.objects) {
    if (!item.pickId) continue;
    const size = sizeOf(item.textureKey);
    const o = spriteOrigin(item, size.width, size.height);
    x0 = Math.min(x0, o.x);
    y0 = Math.min(y0, o.y);
    x1 = Math.max(x1, o.x + size.width);
    y1 = Math.max(y1, o.y + size.height);
  }
  if (!Number.isFinite(x0)) {
    // No buildings: the middle of the map.
    const { minX, minY, maxX, maxY } = model.bounds;
    const p = worldToScreen({ x: (minX + maxX + 1) / 2, y: (minY + maxY + 1) / 2 }, tile);
    x0 = x1 = p.x;
    y0 = y1 = p.y;
  }
  const fits = (s: number) => (x1 - x0) * s <= width * 0.55 && (y1 - y0) * s <= height * 0.6;
  const S = scale !== "auto" ? scale : fits(4) ? 4 : fits(3) ? 3 : 2;
  const left = Math.round((x0 + x1) / 2 - (focus.x * width) / S);
  const top = Math.round((y0 + y1) / 2 - (focus.y * height) / S);
  const right = left + width / S;
  const bottom = top + height / S;
  const out = createRaster(width, height, GRASS);
  const at = (x: number, y: number) => [(x - left) * S, (y - top) * S] as const;

  const visible = (x: number, y: number, w: number, h: number) =>
    x + w >= left && x <= right && y + h >= top && y <= bottom;
  const tileVisible = (item: RenderItem) =>
    visible(
      item.screenX - tile.width / 2 - 2,
      item.screenY - Math.max(0, ...(item.corners ?? [0])) - 2,
      tile.width + 4,
      tile.height + 4 + Math.max(0, ...(item.corners ?? [0])),
    );

  const sprite = (item: RenderItem) => {
    const f = frameOf(item.textureKey);
    if (!f) return;
    const d = f.density ?? 1;
    const o = spriteOrigin(item, f.width / d, f.height / d);
    if (!visible(o.x, o.y, f.width / d, f.height / d)) return;
    const [dx, dy] = at(o.x, o.y);
    blit(out, page(f.page ?? 0), f, dx, dy, S / d);
  };

  /** A ground or road tile: flat ones as sprites, sloped ones bent over their corners. */
  const groundTile = (item: RenderItem, key: string) => {
    const f = frameOf(key);
    if (!f) return;
    const d = f.density ?? 1;
    const corners = item.corners;
    if (!corners || corners.every((c) => c === 0)) {
      const [dx, dy] = at(item.screenX - tile.width / 2, item.screenY);
      blit(out, page(f.page ?? 0), f, dx, dy, S / d);
      return;
    }
    const src = page(f.page ?? 0);
    const road = key.startsWith("road/");
    const W = f.width;
    const H = f.height;
    // The tile repeats like the renderer's pattern: past its diamond, the
    // neighbours' quarters; a road does not repeat (its kerbs would show).
    const sample = (u: number, v: number) => {
      let x = Math.floor(u * W);
      let y = Math.floor(v * H);
      if (road) {
        x = Math.min(W - 1, Math.max(0, x));
        y = Math.min(H - 1, Math.max(0, y));
      } else {
        x = ((x % W) + W) % W;
        y = ((y % H) + H) % H;
        if (Math.abs(x + 0.5 - W / 2) / (W / 2) + Math.abs(y + 0.5 - H / 2) / (H / 2) > 1) {
          x += x < W / 2 ? W / 2 : -W / 2;
          y += y < H / 2 ? H / 2 : -H / 2;
        }
      }
      const s = ((f.y + y) * src.width + f.x + x) * 4;
      if (src.data[s + 3]! < 128) return null;
      return (src.data[s]! << 16) | (src.data[s + 1]! << 8) | src.data[s + 2]!;
    };
    const [t, r, b, l] = corners;
    const e = road ? 0 : 1;
    const { screenX: x, screenY: y } = item;
    const w = tile.width / 2;
    const h = tile.height / 2;
    const T = at(x, y - t - e);
    const R = at(x + w + e, y + h - r);
    const B = at(x, y + 2 * h - b + e);
    const L = at(x - w - e, y + h - l);
    const ex = e / tile.width;
    const ey = e / tile.height;
    const uT = [0.5, -ey] as const;
    const uR = [1 + ex, 0.5] as const;
    const uB = [0.5, 1 + ey] as const;
    const uL = [-ex, 0.5] as const;
    texturedTriangle(out, [T, R, B], [uT, uR, uB], sample);
    texturedTriangle(out, [T, B, L], [uT, uB, uL], sample);
  };

  const walls = (list: readonly Wall[]) => {
    for (const { points: p, face } of list) {
      const pts = [0, 2, 4, 6].map((i) => at(p[i]!, p[i + 1]!));
      fillPolygon(out, pts, face === "left" ? WALL_LIT : WALL_SHADE);
    }
  };

  // Same order as CityRenderer.setScene: ground, light, shores, bridges, roads,
  // walls, the trees around the map, then the objects back to front.
  const shores = shorePainter(
    { bounds: surroundings.bounds, ground: [...model.ground, ...surroundings.ground] },
    0,
    tile,
  );
  const inShoreZone = (item: RenderItem) => {
    const p = screenToWorld({ x: item.screenX, y: item.screenY }, tile);
    return shores.zone.has(`${Math.round(p.x)},${Math.round(p.y)}`);
  };
  const ground = list.ground.filter(tileVisible);
  for (const item of ground)
    groundTile(
      item,
      item.textureKey.startsWith("water/") && inShoreZone(item)
        ? "ground/grass/0"
        : item.textureKey,
    );
  const light = shading(list.ground, tile).paint(ground);
  if (light) blendScaled(out, light.shade, light.left, light.top);
  const shore = shores.paint(left, top, width / S, height / S, S);
  if (shore) blit(out, shore, { x: 0, y: 0, width: shore.width, height: shore.height }, 0, 0);
  for (const item of list.under) sprite(item);
  for (const item of list.roads) if (tileVisible(item)) groundTile(item, item.textureKey);
  walls(list.walls);
  for (const item of list.far) sprite(item);
  for (const item of list.objects) {
    if (item.cap) {
      if (tileVisible(item)) groundTile(item, item.textureKey);
      walls(item.cap.walls);
      continue;
    }
    sprite(item);
  }
  return { image: out, buildings: model.buildings.length };

  /** The hill light (1× world pixels at `lx`, `ly`) over the picture, scaled up. */
  function blendScaled(dest: Raster, shade: Raster, lx: number, ly: number) {
    const scaled = createRaster(shade.width * S, shade.height * S);
    for (let y = 0; y < scaled.height; y++)
      for (let x = 0; x < scaled.width; x++) {
        const s = (Math.floor(y / S) * shade.width + Math.floor(x / S)) * 4;
        const o = (y * scaled.width + x) * 4;
        scaled.data[o] = shade.data[s]!;
        scaled.data[o + 1] = shade.data[s + 1]!;
        scaled.data[o + 2] = shade.data[s + 2]!;
        scaled.data[o + 3] = shade.data[s + 3]!;
      }
    const [dx, dy] = at(lx, ly);
    blend(dest, scaled, Math.round(dx), Math.round(dy));
  }
}
