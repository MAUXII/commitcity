import { Container, Sprite, Texture } from "pixi.js";
import type { AssetCatalog } from "@/core/assets";
import type { CityModel } from "@/core/model";
import {
  type Orientation,
  type RenderItem,
  type TileSize,
  buildRenderList,
  pickAt,
  rotatePoint,
  screenToWorld,
  spriteOrigin,
  worldToScreen,
} from "@/core/view";
import type { Rgb } from "../pixels";
import { PixelStage } from "../stage";
import type { LoadedAssets } from "./loadAssets";
import { buildBackdrop } from "./backdrop";
import { SHORE_DENSITY, shorePainter } from "./shores";
import { CityTextures } from "./textures";

export interface CityScene {
  model: CityModel;
  catalog: AssetCatalog;
  orientation: Orientation;
  tile: TileSize;
  /** Artist sprites; null draws placeholders only. */
  assets: LoadedAssets | null;
}

const HOVER_COLOR: Rgb = [255, 255, 255];
/** Size of a cached ground chunk, in 1× screen pixels (16 × 16 tiles' worth). */
const CHUNK_WIDTH = 512;
const CHUNK_HEIGHT = 256;
const SELECTED_COLOR: Rgb = [255, 214, 64];

/**
 * Draws a generated city from its render list (ARCHITECTURE.md §7.1) and reports
 * hover and taps on buildings, hit-tested against their pixels (§7.4).
 */
export class CityRenderer {
  private readonly stage = new PixelStage();
  private textures: CityTextures | null = null;
  private scene: CityScene | null = null;
  private objects: RenderItem[] = [];
  /** Painted shore textures of the current scene, freed with it. */
  private shoreTextures: Texture[] = [];
  private hovered: string | null = null;
  private selected: string | null = null;

  /** The repository under the mouse changed (null when none). */
  onHoverChange: (repoId: string | null) => void = () => {};
  /** A building was tapped or clicked (null when empty space was). */
  onTap: (repoId: string | null) => void = () => {};

  set onZoomChange(handler: (zoom: number) => void) {
    this.stage.onZoomChange = (zoom) => {
      this.textures?.setZoom(zoom);
      handler(zoom);
    };
  }

  async init(parent: HTMLElement): Promise<boolean> {
    this.stage.onTap = (x, y) => this.onTap(this.pick(x, y));
    this.stage.onHover = (point) => {
      const repoId = point ? this.pick(point.x, point.y) : null;
      if (repoId === this.hovered) return;
      this.hovered = repoId;
      this.stage.setCursor(repoId ? "pointer" : "");
      this.drawOverlay();
      this.onHoverChange(repoId);
    };
    return this.stage.init(parent);
  }

  get fps(): number {
    return this.stage.fps;
  }

  get spriteCount(): number {
    return this.stage.spriteCount;
  }

  getZoom() {
    return this.stage.getZoom();
  }

  setZoom(zoom: number) {
    this.stage.setZoom(zoom);
  }

  panBy(dx: number, dy: number) {
    this.stage.panBy(dx, dy);
  }

  /** Outlines the selected building (null clears it). Does not move the camera. */
  setSelected(repoId: string | null) {
    this.selected = repoId;
    this.drawOverlay();
  }

  /** Centers the camera on a building's sprite. */
  focus(repoId: string) {
    const item = this.objects.find((o) => o.pickId === repoId);
    if (!item || !this.textures) return;
    const { width, height } = this.textures.mask(item.textureKey);
    const origin = spriteOrigin(item, width, height);
    this.stage.centerOn(origin.x + Math.floor(width / 2), origin.y + Math.floor(height / 2));
  }

  /** The building with a visible pixel at a 1× world point, if any. */
  pick(x: number, y: number): string | null {
    const textures = this.textures;
    if (!textures) return null;
    return pickAt(this.objects, { x, y }, (key) => textures.mask(key));
  }

  setScene(scene: CityScene) {
    if (!this.stage.ready) return;
    const previous = this.scene;
    this.scene = scene;
    // Sprites go first: they reference the textures that may be replaced below.
    this.stage.clear();
    for (const texture of this.shoreTextures) texture.destroy(true);
    this.shoreTextures = [];
    if (
      !this.textures ||
      previous?.catalog !== scene.catalog ||
      previous.tile !== scene.tile ||
      previous.assets !== scene.assets
    ) {
      this.textures?.destroy();
      this.textures = new CityTextures(scene.catalog, scene.tile, scene.assets);
    }
    const textures = this.textures;
    textures.setZoom(this.stage.getZoom());
    const { tile } = scene;
    const list = buildRenderList(scene.model, scene.orientation, tile);

    // Ground and roads never change between scenes, so they are drawn into a few
    // chunks of the map that are each cached as one texture: the GPU then draws a
    // handful of quads instead of thousands of tiles, and off-screen chunks are culled.
    const chunks = new Map<string, Container>();
    const chunk = (key: string) => {
      let c = chunks.get(key);
      if (!c) {
        c = new Container();
        c.cullable = true;
        chunks.set(key, c);
        this.stage.groundLayer.addChild(c);
      }
      return c;
    };
    // A tile goes into every chunk its diamond touches: at zooms that are not a
    // whole multiple of the texture resolution, each cached chunk can lose its
    // outermost texels, which would open a seam between chunks.
    const chunksFor = (item: RenderItem) => {
      const x0 = Math.floor((item.screenX - tile.width / 2 - 1) / CHUNK_WIDTH);
      const x1 = Math.floor((item.screenX + tile.width / 2 + 1) / CHUNK_WIDTH);
      const y0 = Math.floor((item.screenY - 1) / CHUNK_HEIGHT);
      const y1 = Math.floor((item.screenY + tile.height + 1) / CHUNK_HEIGHT);
      const out: Container[] = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(chunk(`${x},${y}`));
      return out;
    };
    // The land and water at the map's edges run on beyond it.
    this.stage.groundLayer.addChild(
      buildBackdrop(list.ground, tile, (c) =>
        textures.pattern(c === "water" ? "water/15" : "ground/grass/0"),
      ),
    );
    // Shores are painted over the ground of the tiles near water (shores.ts); a
    // water tile there gets plain grass below, for the land the shore takes.
    const shores = shorePainter(scene.model, scene.orientation, tile);
    const inZone = (item: RenderItem) => {
      const p = screenToWorld({ x: item.screenX, y: item.screenY }, tile);
      return shores.zone.has(`${Math.round(p.x)},${Math.round(p.y)}`);
    };
    // Every chunk gets its ground first, then its shores, then its roads on top.
    let dense = false;
    const place = (item: RenderItem, key: string) => {
      const density = textures.density(key);
      if (density !== 1) dense = true;
      for (const target of chunksFor(item)) {
        const sprite = new Sprite(textures.texture(key));
        sprite.scale.set(1 / density);
        sprite.position.set(item.screenX - tile.width / 2, item.screenY);
        target.addChild(sprite);
      }
    };
    for (const item of list.ground)
      place(
        item,
        item.textureKey.startsWith("water/") && inZone(item) ? "ground/grass/0" : item.textureKey,
      );
    for (const [key, target] of chunks) {
      const [cx, cy] = key.split(",").map(Number) as [number, number];
      // The overlay reaches as far as the tiles drawn into the chunk (each goes
      // into every chunk it touches), so a neighbour's ground never covers it.
      const left = cx * CHUNK_WIDTH - tile.width - 1;
      const top = cy * CHUNK_HEIGHT - tile.height - 1;
      const image = shores.paint(
        left,
        top,
        CHUNK_WIDTH + 2 * tile.width + 2,
        CHUNK_HEIGHT + 2 * tile.height + 2,
      );
      if (!image) continue;
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")!.putImageData(image, 0, 0);
      const texture = Texture.from(canvas);
      texture.source.scaleMode = "nearest";
      this.shoreTextures.push(texture);
      const sprite = new Sprite(texture);
      sprite.scale.set(1 / SHORE_DENSITY);
      sprite.position.set(left, top);
      target.addChild(sprite);
    }
    for (const item of list.roads) place(item, item.textureKey);
    // High-detail ground keeps its detail in the cache: two texels per world pixel.
    for (const chunk of chunks.values())
      chunk.cacheAsTexture({ scaleMode: "nearest", resolution: dense ? 2 : 1 });
    this.stage.tileCount = list.ground.length + list.roads.length;
    for (const item of list.objects) {
      const sprite = new Sprite(textures.texture(item.textureKey));
      // High-detail art has several sprite pixels per world pixel.
      const density = textures.density(item.textureKey);
      sprite.scale.set(1 / density);
      // Bottom-center anchor at the footprint's front vertex, in whole pixels.
      const origin = spriteOrigin(
        item,
        sprite.texture.width / density,
        sprite.texture.height / density,
      );
      sprite.position.set(origin.x, origin.y);
      sprite.cullable = true;
      this.stage.objectLayer.addChild(sprite);
    }
    this.objects = list.objects;
    this.drawOverlay();

    const { minX, minY, maxX, maxY } = scene.model.bounds;
    const center = worldToScreen(
      rotatePoint({ x: (minX + maxX + 1) / 2, y: (minY + maxY + 1) / 2 }, scene.orientation),
      tile,
    );
    // Rotating keeps the city centered; a different city recenters too.
    this.stage.centerOn(Math.round(center.x), Math.round(center.y));
    this.stage.setCenterClamp(groundClamp(scene));
    // The old hover target may now be anywhere; the next mouse move picks again.
    if (this.hovered !== null) {
      this.hovered = null;
      this.stage.setCursor("");
      this.drawOverlay();
      this.onHoverChange(null);
    }
  }

  /** Redraws the hover and selection outlines; the selection wins when both apply. */
  private drawOverlay() {
    this.stage.requestRender();
    const layer = this.stage.overlayLayer;
    layer.removeChildren().forEach((c) => c.destroy());
    const textures = this.textures;
    if (!textures) return;
    const outlines: [string | null, Rgb][] = [
      [this.hovered !== this.selected ? this.hovered : null, HOVER_COLOR],
      [this.selected, SELECTED_COLOR],
    ];
    // A repository may stand as several buildings (its wings): outline them all.
    for (const [repoId, color] of outlines) {
      if (!repoId) continue;
      for (const item of this.objects) {
        if (item.pickId !== repoId) continue;
        const { width, height } = textures.mask(item.textureKey);
        const origin = spriteOrigin(item, width, height);
        const sprite = new Sprite(textures.outline(item.textureKey, color));
        sprite.position.set(origin.x - 1, origin.y - 1);
        layer.addChild(sprite);
      }
    }
  }

  destroy() {
    this.stage.destroy();
    for (const texture of this.shoreTextures) texture.destroy(true);
    this.textures?.destroy();
  }
}

/**
 * Keeps the canvas center over the ground diamond: the center is clamped in view
 * tile space, where the ground is a rectangle, so the city can never leave the view.
 */
function groundClamp({ model, orientation, tile }: CityScene) {
  const { minX, minY, maxX, maxY } = model.bounds;
  const a = rotatePoint({ x: minX, y: minY }, orientation);
  const b = rotatePoint({ x: maxX + 1, y: maxY + 1 }, orientation);
  const lo = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) };
  const hi = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
  return (point: { x: number; y: number }) => {
    const view = screenToWorld(point, tile);
    const x = Math.min(hi.x, Math.max(lo.x, view.x));
    const y = Math.min(hi.y, Math.max(lo.y, view.y));
    return x === view.x && y === view.y ? point : worldToScreen({ x, y }, tile);
  };
}
