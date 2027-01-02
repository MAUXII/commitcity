import {
  Bounds,
  Container,
  Culler,
  Graphics,
  MeshSimple,
  Rectangle,
  Sprite,
  Texture,
  getLocalBounds,
} from "pixi.js";
import type { AssetCatalog } from "@/core/assets";
import type { Wall } from "@/core/view";
import type { CityModel } from "@/core/model";
import {
  type Orientation,
  type RenderItem,
  type Surroundings,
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
import { shading } from "./shading";
import { SHORE_DENSITY, shorePainter } from "./shores";
import { SECONDS_PER_HOUR, activityAt, skyAt } from "@/core/life";
import { CityLife } from "./life";
import { CityTextures } from "./textures";

export interface CityScene {
  model: CityModel;
  /** Land drawn around the map, if any. */
  surroundings?: Surroundings;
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
 * Moving cars and people are placed again at most this often (ms): about 30
 * fps, where a car moves about one screen pixel a frame. Zoomed in to 3× or
 * more it moves further each time, so they are placed every frame (08.0).
 */
const LIFE_FRAME_MS = 33;
const LIFE_EVERY_FRAME_ZOOM = 3;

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
  private readonly life = new CityLife();
  /** Seconds of city life shown; it runs on unless frozen. */
  private lifeTime = 0;
  private lifeFrozen = false;
  private lifeEnabled = true;
  private sinceLife = 0;
  /** The hour shown, or null when the day runs by itself with city life. */
  private hour: number | null = 12;
  /** Lit windows and lamp heads, drawn untinted among the objects. */
  /** Night lights in the object layer, each with the strength of night at which it comes on. */
  private lights = new Map<Container, number>();
  private skyKey = "";
  /** Each object's rectangle in the world, measured once (cullObjects). */
  private objectRects = new WeakMap<Container, Rectangle>();
  /**
   * What the night lights of the scene are made from, until night first comes:
   * finding the windows of every building takes a large city hundreds of
   * milliseconds, which a city seen by day never needs.
   */
  private pendingLights: Parameters<CityRenderer["addLights"]> | null = null;
  /** Counts scenes, so the cars and people of a replaced scene are never added. */
  private sceneId = 0;

  /** The repository under the mouse changed (null when none). */
  onHoverChange: (repoId: string | null) => void = () => {};
  /** A building was tapped or clicked (null when empty space was). */
  onTap: (repoId: string | null) => void = () => {};

  set onZoomChange(handler: (zoom: number) => void) {
    this.stage.onZoomChange = (zoom) => {
      this.textures?.setZoom(zoom);
      // Cars and people snap to screen pixels, which a new zoom changes.
      this.placeLife();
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
    this.stage.onFrame = (deltaMS) => this.stepLife(deltaMS);
    this.stage.onCull = (view, screen) => this.cullObjects(view, screen);
    const ok = await this.stage.init(parent);
    // The objects are culled here (cullObjects), not by Pixi.
    this.stage.objectLayer.cullableChildren = false;
    return ok;
  }

  /**
   * Freezes city life at `seconds` (the same street scene every time, for
   * screenshots), or lets it run on from where it is (null).
   */
  setLifeTime(seconds: number | null) {
    this.lifeFrozen = seconds !== null;
    if (seconds !== null) this.lifeTime = seconds;
    this.placeLife();
  }

  /** Shows or hides the cars and people. */
  setLifeEnabled(enabled: boolean) {
    this.lifeEnabled = enabled;
    this.placeLife();
  }

  /** Shows the city at an hour of the day (0–24), or lets the day run (null). */
  setHour(hour: number | null) {
    this.hour = hour;
    this.applySky();
    // Fewer cars and people at night: who is out changes with the hour.
    this.placeLife();
  }

  private currentHour() {
    return this.hour ?? (8 + this.lifeTime / SECONDS_PER_HOUR) % 24;
  }

  /** Tints the city for the hour and turns its lights up or down. */
  private applySky() {
    const hour = this.currentHour();
    const sky = skyAt(hour);
    const busy = activityAt(hour);
    const q = (v: number) => Math.round(v * 255);
    const key = `${sky.tint.map(q).join(",")}|${Math.round(sky.lights * 50)}|${Math.round(busy.cars * 40)},${Math.round(busy.people * 40)}`;
    if (key === this.skyKey) return;
    this.skyKey = key;
    if (sky.lights > 0 && this.pendingLights) {
      const args = this.pendingLights;
      this.pendingLights = null;
      this.addLights(...args);
    }
    const hex = (c: readonly number[]) => (q(c[0]!) << 16) | (q(c[1]!) << 8) | q(c[2]!);
    const tint = hex(sky.tint);
    // Cars and people are lit by the street lamps, a little brighter than the rest.
    const lifeTint = hex(sky.tint.map((c) => c + (1 - c) * 0.3 * sky.lights));
    // The ground keeps closer to neutral than the buildings, so asphalt and
    // grass don't turn brown or purple at dusk.
    this.stage.groundLayer.tint = hex(
      sky.tint.map((c) => c + ((sky.tint[0]! + sky.tint[1]! + sky.tint[2]!) / 3 - c) * 0.35),
    );
    this.stage.roadLayer.visible = sky.lights > 0;
    this.stage.roadLayer.alpha = sky.lights;
    for (const child of this.stage.objectLayer.children) {
      const on = this.lights.get(child);
      if (on !== undefined) {
        // Windows come on one building after another as the evening falls.
        child.visible = sky.lights > on;
        child.alpha = Math.min(1, 0.35 + (sky.lights - on) * 2);
      } else if (!this.life.isSlot(child)) child.tint = tint;
    }
    this.life.setSky(lifeTint, sky.lights, busy);
    this.stage.requestRender();
  }

  /**
   * Hides the objects out of view. Pixi's culler measures each object through
   * all its parents on every frame, thousands of them in a large city; these
   * objects never move, so each one's rectangle is measured once. The slots of
   * the moving cars and people are left to Pixi.
   */
  private cullObjects(view: Rectangle, screen: Rectangle) {
    const right = view.x + view.width;
    const bottom = view.y + view.height;
    for (const child of this.stage.objectLayer.children) {
      if (this.life.isSlot(child)) {
        Culler.shared.cull(child, screen, false);
        continue;
      }
      if (!child.cullable) continue;
      let r = this.objectRects.get(child);
      if (!r) {
        child.updateLocalTransform();
        r = getLocalBounds(child, new Bounds(), child.localTransform).rectangle.clone();
        this.objectRects.set(child, r);
      }
      child.culled =
        r.x >= right || r.y >= bottom || r.x + r.width <= view.x || r.y + r.height <= view.y;
    }
  }

  private stepLife(deltaMS: number) {
    if (this.lifeFrozen || !this.lifeEnabled || this.life.count === 0) return;
    this.sinceLife += deltaMS;
    const every = this.stage.getZoom() >= LIFE_EVERY_FRAME_ZOOM ? 0 : LIFE_FRAME_MS;
    if (this.sinceLife < every) return;
    // A long pause (a hidden tab) does not make everyone jump far ahead.
    this.lifeTime += Math.min(this.sinceLife, 250) / 1000;
    this.sinceLife = 0;
    this.placeLife();
  }

  private placeLife() {
    if (!this.textures) return;
    if (this.hour === null) this.applySky();
    this.life.setVisible(this.lifeEnabled);
    if (this.lifeEnabled) this.life.update(this.lifeTime, this.textures, this.stage.getZoom());
    this.stage.requestRender();
  }

  get fps(): number {
    return this.stage.fps;
  }

  get spriteCount(): number {
    return this.stage.spriteCount;
  }

  /** The current view as a picture, without outlines; see `PixelStage.snapshot`. */
  snapshot(): HTMLCanvasElement | null {
    return this.stage.snapshot();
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

  /** Centers the camera on a tile of the world. */
  centerOnTile(x: number, y: number) {
    if (!this.scene) return;
    const p = worldToScreen(
      rotatePoint({ x: x + 0.5, y: y + 0.5 }, this.scene.orientation),
      this.scene.tile,
    );
    this.stage.centerOn(Math.round(p.x), Math.round(p.y));
  }

  /** A texture of painted pixels, destroyed with the scene. */
  private canvasTexture(image: ImageData): Texture {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")!.putImageData(image, 0, 0);
    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.shoreTextures.push(texture);
    return texture;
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
    this.life.destroy();
    this.stage.clear();
    this.objectRects = new WeakMap();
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
    const list = buildRenderList(scene.model, scene.orientation, tile, scene.surroundings);

    // Ground and roads never change between scenes, so they are drawn into a few
    // chunks of the map that are each cached as one texture: the GPU then draws a
    // handful of quads instead of thousands of tiles, and off-screen chunks are culled.
    const chunks = new Map<string, Container>();
    const chunk = (key: string) => {
      let c = chunks.get(key);
      if (!c) {
        // Added to the stage only once cached (below).
        c = new Container();
        c.cullable = true;
        chunks.set(key, c);
      }
      return c;
    };
    // Trees of the land around the map have chunks of their own, drawn after all
    // the ground ones, so no raised ground of a neighbouring chunk covers them.
    const treeChunks = new Map<string, Container>();
    const treeChunk = (key: string) => {
      let c = treeChunks.get(key);
      if (!c) {
        c = new Container();
        c.cullable = true;
        treeChunks.set(key, c);
        trees.addChild(c);
      }
      return c;
    };
    const trees = new Container();
    // A tile goes into every chunk its diamond touches: at zooms that are not a
    // whole multiple of the texture resolution, each cached chunk can lose its
    // outermost texels, which would open a seam between chunks.
    const chunksFor = (item: RenderItem) => {
      const x0 = Math.floor((item.screenX - tile.width / 2 - 1) / CHUNK_WIDTH);
      const x1 = Math.floor((item.screenX + tile.width / 2 + 1) / CHUNK_WIDTH);
      const y0 = Math.floor(
        (item.screenY - Math.max(0, ...(item.corners ?? [0])) - 1) / CHUNK_HEIGHT,
      );
      const y1 = Math.floor((item.screenY + tile.height + 1) / CHUNK_HEIGHT);
      const out: [string, Container][] = [];
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) out.push([`${x},${y}`, chunk(`${x},${y}`)]);
      return out;
    };
    // The land and water at the map's edges run on beyond it.
    this.stage.groundLayer.addChild(
      buildBackdrop(
        list.ground,
        tile,
        (c) => textures.pattern(c === "water" ? "water/15" : "ground/grass/0"),
        scene.surroundings?.water
          ? { water: scene.surroundings.water, orientation: scene.orientation }
          : undefined,
      ),
    );
    // Shores are painted over the ground of the tiles near water (shores.ts); a
    // water tile there gets plain grass below, for the land the shore takes.
    const around = scene.surroundings;
    const shores = shorePainter(
      around
        ? {
            bounds: around.bounds,
            ground: [...scene.model.ground, ...around.ground],
          }
        : scene.model,
      scene.orientation,
      tile,
    );
    const inZone = (item: RenderItem) => {
      const p = screenToWorld({ x: item.screenX, y: item.screenY }, tile);
      return shores.zone.has(`${Math.round(p.x)},${Math.round(p.y)}`);
    };
    // The land around the map is seen from afar: its chunks keep one texel per
    // world pixel (a level of detail), which halves their memory. Flat tiles there
    // are drawn like slopes, reaching a pixel into their neighbours, because
    // caching at that resolution drops every other texel and would open a seam
    // at the edges of each diamond.
    const mapView = viewRect(scene);
    const near = new Map<string, boolean>();
    const nearMap = (key: string) => {
      let n = near.get(key);
      if (n === undefined) {
        const [cx, cy] = key.split(",").map(Number) as [number, number];
        // Chunk corners back to view tiles; near the map if any falls in it, padded.
        n = [
          [cx * CHUNK_WIDTH, cy * CHUNK_HEIGHT],
          [(cx + 1) * CHUNK_WIDTH, cy * CHUNK_HEIGHT],
          [cx * CHUNK_WIDTH, (cy + 1) * CHUNK_HEIGHT],
          [(cx + 1) * CHUNK_WIDTH, (cy + 1) * CHUNK_HEIGHT],
        ].some(([x, y]) => {
          const p = screenToWorld({ x: x!, y: y! }, tile);
          return (
            p.x >= mapView.lo.x - 2 &&
            p.x <= mapView.hi.x + 2 &&
            p.y >= mapView.lo.y - 2 &&
            p.y <= mapView.hi.y + 2
          );
        });
        near.set(key, n);
      }
      return n;
    };
    // Every chunk gets its ground first, then its shores, then its roads on top.
    let dense = false;
    const groundOf = new Map<Container, RenderItem[]>();
    const place = (item: RenderItem, key: string) => {
      const density = textures.density(key);
      if (density !== 1) dense = true;
      for (const [chunkKey, target] of chunksFor(item)) {
        if (item.layer === "ground") {
          let items = groundOf.get(target);
          if (!items) groundOf.set(target, (items = []));
          items.push(item);
        }
        if (item.corners || (density !== 1 && !nearMap(chunkKey))) {
          const reach = nearMap(chunkKey) ? 1 : 2;
          for (const mesh of slopeMesh(
            textures.texture(key),
            textures.pattern(key),
            item,
            tile,
            reach,
          ))
            target.addChild(mesh);
          continue;
        }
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
    // Light on the hills, over the ground and under the shores and roads.
    const shade = shading(list.ground, tile);
    for (const target of chunks.values()) {
      const painted = shade.paint(groundOf.get(target) ?? []);
      if (!painted) continue;
      const sprite = new Sprite(this.canvasTexture(painted.shade));
      sprite.position.set(painted.left, painted.top);
      target.addChild(sprite);
    }
    for (const [key, target] of chunks) {
      const [cx, cy] = key.split(",").map(Number) as [number, number];
      // The overlay reaches as far as the tiles drawn into the chunk (each goes
      // into every chunk it touches), so a neighbour's ground never covers it.
      const left = cx * CHUNK_WIDTH - tile.width - 1;
      const top = cy * CHUNK_HEIGHT - tile.height - 1;
      // The land around the map is cached at one texel per world pixel, so its
      // shores are painted at that density too.
      const density = nearMap(key) ? SHORE_DENSITY : 1;
      const image = shores.paint(
        left,
        top,
        CHUNK_WIDTH + 2 * tile.width + 2,
        CHUNK_HEIGHT + 2 * tile.height + 2,
        density,
      );
      if (!image) continue;
      const sprite = new Sprite(this.canvasTexture(image));
      sprite.scale.set(1 / density);
      sprite.position.set(left, top);
      target.addChild(sprite);
    }
    // Bridge decks and arches, over the water and under the road surface.
    const spriteChunks = (item: RenderItem, chunkOf: (key: string) => Container) => {
      const texture = textures.texture(item.textureKey);
      const density = textures.density(item.textureKey);
      const width = texture.width / density;
      const height = texture.height / density;
      const origin = spriteOrigin(item, width, height);
      for (let cx = Math.floor(origin.x / CHUNK_WIDTH); cx * CHUNK_WIDTH <= origin.x + width; cx++)
        for (
          let cy = Math.floor(origin.y / CHUNK_HEIGHT);
          cy * CHUNK_HEIGHT <= origin.y + height;
          cy++
        ) {
          const sprite = new Sprite(texture);
          sprite.scale.set(1 / density);
          sprite.position.set(origin.x, origin.y);
          chunkOf(`${cx},${cy}`).addChild(sprite);
        }
    };
    for (const item of list.under) spriteChunks(item, chunk);
    for (const item of list.roads) place(item, item.textureKey);
    // Retaining walls over the ground and roads, in every chunk they reach.
    const wallsIn = new Map<Container, Wall[]>();
    for (const wall of list.walls) {
      const xs = [wall.points[0], wall.points[2], wall.points[4], wall.points[6]];
      const ys = [wall.points[1], wall.points[3], wall.points[5], wall.points[7]];
      const x0 = Math.floor(Math.min(...xs) / CHUNK_WIDTH);
      const x1 = Math.floor(Math.max(...xs) / CHUNK_WIDTH);
      const y0 = Math.floor(Math.min(...ys) / CHUNK_HEIGHT);
      const y1 = Math.floor(Math.max(...ys) / CHUNK_HEIGHT);
      for (let cx = x0; cx <= x1; cx++)
        for (let cy = y0; cy <= y1; cy++) {
          const target = chunk(`${cx},${cy}`);
          let list = wallsIn.get(target);
          if (!list) wallsIn.set(target, (list = []));
          list.push(wall);
        }
    }
    for (const [target, walls] of wallsIn) target.addChild(drawWalls(walls));
    // High-detail ground keeps its detail in the cache: two texels per world pixel.
    // Trees and bushes of the land around the map go into the ground's chunks,
    // after the ground, into every chunk they overlap: thousands of them cost no
    // more than the ground. They stand behind the map's own objects.
    for (const item of list.far) spriteChunks(item, treeChunk);
    for (const [key, chunk] of [...chunks, ...treeChunks]) {
      const [cx, cy] = key.split(",").map(Number) as [number, number];
      fixBounds(chunk, cx * CHUNK_WIDTH, cy * CHUNK_HEIGHT);
      chunk.cacheAsTexture({
        scaleMode: "nearest",
        resolution: dense && nearMap(key) ? 2 : 1,
      });
    }
    // Into the stage once cached: making a chunk a render group (as caching does)
    // while it is on the stage moves each of its children out of the stage's group
    // one by one.
    for (const chunk of chunks.values()) this.stage.groundLayer.addChild(chunk);
    this.stage.groundLayer.addChild(trees);
    this.stage.tileCount = list.ground.length + list.roads.length;
    const objectSprites: Container[] = [];
    for (const item of list.objects) {
      if (item.cap) {
        // Raised ground drawn again in front of a lower building (renderList.ts).
        const cap = new Container();
        for (const mesh of slopeMesh(
          textures.texture(item.textureKey),
          textures.pattern(item.textureKey),
          item,
          tile,
        ))
          cap.addChild(mesh);
        if (item.cap.walls.length) cap.addChild(drawWalls(item.cap.walls));
        cap.cullable = true;
        this.stage.objectLayer.addChild(cap);
        objectSprites.push(cap);
        continue;
      }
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
      objectSprites.push(sprite);
    }
    this.objects = list.objects;
    this.pendingLights = null;
    this.skyKey = "";
    this.applySky();
    this.drawOverlay();
    // The city is shown first; its cars and people (planning their routes takes
    // a large city over half a second) come on right after that frame, and the
    // night lights when night first does.
    const id = ++this.sceneId;
    this.stage.afterNextRender(() => {
      if (id !== this.sceneId) return;
      const { bounds } = scene.model;
      this.life.build(
        this.stage.objectLayer,
        scene.model,
        [...scene.model.roads, ...(scene.surroundings?.roads ?? [])],
        list,
        scene.orientation,
        tile,
        textures,
        `${bounds.minX},${bounds.minY},${bounds.maxX},${bounds.maxY}:${scene.model.roads.length}`,
      );
      // Lights go in after the cars' places in the draw order, which count the
      // objects as they were listed.
      this.pendingLights = [list.objects, objectSprites, textures, tile, list.roads];
      this.skyKey = "";
      this.applySky();
      this.placeLife();
    });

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

  /**
   * Night lights: each building's lit windows right after it in the draw order
   * (so what stands in front hides them too), a lamp's head after the lamp, and
   * the pool of light each lamp throws on the ground, under all the objects.
   */
  private addLights(
    items: readonly RenderItem[],
    sprites: readonly Container[],
    textures: CityTextures,
    tile: TileSize,
    roads: readonly RenderItem[],
  ) {
    this.lights.clear();
    const after = new Map<Container, [Container, number]>();
    const pools = new Graphics();
    items.forEach((item, i) => {
      const sprite = sprites[i]!;
      if (item.pickId !== undefined) {
        // An abandoned building stays dark.
        if (item.textureKey.includes("abandoned")) return;
        // Which windows are lit, by building, so neighbours of one design differ.
        let h = 0;
        for (const ch of item.pickId) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
        h >>>= 0;
        const texture = textures.lights(item.textureKey, h % 4);
        if (!texture) return;
        const light = new Sprite(texture);
        light.scale.copyFrom((sprite as Sprite).scale);
        light.position.copyFrom(sprite.position);
        light.cullable = true;
        after.set(sprite, [light, 0.05 + ((h >>> 3) % 12) * 0.05]);
      } else if (item.textureKey.startsWith("decoration/lamp/")) {
        const mask = textures.mask(item.textureKey);
        const origin = spriteOrigin(item, mask.width, mask.height);
        // The lamp's head: the middle of its topmost opaque row; its foot: the
        // lowest opaque row, where the post meets the ground.
        let top = 0;
        let left = -1;
        let right = -1;
        for (; top < mask.height && left < 0; top++)
          for (let x = 0; x < mask.width; x++)
            if (mask.opaque[top * mask.width + x]) {
              if (left < 0) left = x;
              right = x;
            }
        if (left < 0) return;
        top--;
        let foot = mask.height - 1;
        while (
          foot > top &&
          !mask.opaque.subarray(foot * mask.width, (foot + 1) * mask.width).some(Boolean)
        )
          foot--;
        // The lit glass itself, so the frame and cap stay dark round it (07.1
        // review, P2-02), with a faint halo; a plain head where no glass shows.
        const glass = textures.lampGlass(item.textureKey);
        const head = new Container();
        const halo = new Graphics();
        const hx = glass ? origin.x + glass.x : origin.x + (left + right + 1) / 2;
        const hy = glass ? origin.y + glass.y : origin.y + top + 1;
        halo.ellipse(hx, hy, 2.5, 2).fill({ color: 0xffe8a0, alpha: 0.12 });
        head.addChild(halo);
        if (glass) {
          const lit = new Sprite(glass.texture);
          lit.scale.copyFrom((sprite as Sprite).scale);
          lit.position.copyFrom(sprite.position);
          head.addChild(lit);
        } else
          head.addChild(
            new Graphics()
              .rect(origin.x + left, origin.y + top, right - left + 1, 2)
              .fill(0xfff0b0),
          );
        after.set(sprite, [head, 0.1]);
        // The pool of light on the ground round the lamp's foot: the taller the
        // lamp, the wider it reaches, in many faint rings that add up to a soft
        // fall-off, warm in the middle (07.1: it was four hard rings from the
        // tile's middle, a tile away from a lamp at the path's edge).
        const variant = Number(item.textureKey.split("/")[2]);
        const look = Math.floor(variant / 4);
        const reach = look === 3 ? 1.5 : look === 2 ? 0.32 : look === 1 ? 0.62 : 0.55;
        // A path lamp stands on the verge against a side of its tile; its pool
        // leans back toward the walk in the middle (07.1 review, P2-01).
        const lean = look === 3 ? 0 : 0.12;
        const side = variant % 4;
        const sx = side === 0 || side === 3 ? 1 : -1;
        const sy = side === 0 || side === 1 ? 1 : -1;
        const cx = origin.x + (left + right + 1) / 2 - (sx * lean * tile.width) / 2;
        const cy = origin.y + foot - (sy * lean * tile.height) / 2;
        const RINGS = 8;
        for (let k = 0; k < RINGS; k++) {
          const r = reach * (1 - k / RINGS);
          pools
            .ellipse(cx, cy, tile.width * r, tile.height * r)
            .fill({ color: k < RINGS / 2 ? 0xffd890 : 0xffe4a8, alpha: 0.03 });
        }
      }
    });
    // Street light, a first pass: a pool at each town junction and every third
    // tile along an avenue, as if from a lamp at the corner.
    for (const road of roads) {
      const m = /^road\/(street|avenue|residential)\/(\d+)$/.exec(road.textureKey);
      if (!m) continue;
      const mask = Number(m[2]);
      const ways = (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
      const at = screenToWorld({ x: road.screenX, y: road.screenY }, tile);
      const along = m[1] === "avenue" && Math.round(at.x + at.y) % 3 === 0;
      if (ways < 3 && !along) continue;
      const c = road.corners;
      const h = c ? (c[0] + c[1] + c[2] + c[3]) / 4 : 0;
      // From a lamp on the near corner: a soft glow in faint steps, off the
      // middle of the junction, so it doesn't read as a mark on the road.
      const y = road.screenY + tile.height * 0.8 - h;
      for (let k = 0; k < 5; k++) {
        const r = 0.5 - k * 0.08;
        pools
          .ellipse(road.screenX, y, tile.width * r, tile.height * r)
          .fill({ color: 0xffd890, alpha: 0.035 });
      }
    }
    const layer = this.stage.objectLayer;
    const order: Container[] = [];
    for (const child of layer.children) {
      order.push(child);
      const light = after.get(child);
      if (light) {
        order.push(light[0]);
        this.lights.set(light[0], light[1]);
      }
    }
    layer.removeChildren();
    for (const child of order) layer.addChild(child);
    pools.blendMode = "add";
    this.stage.roadLayer.addChild(pools);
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
    this.sceneId++;
    this.life.destroy();
    this.stage.destroy();
    for (const texture of this.shoreTextures) texture.destroy(true);
    this.textures?.destroy();
  }
}

/** The map's tiles in view space: a rectangle from `lo` to `hi` (exclusive). */
function viewRect({ model, orientation }: CityScene) {
  const { minX, minY, maxX, maxY } = model.bounds;
  const a = rotatePoint({ x: minX, y: minY }, orientation);
  const b = rotatePoint({ x: maxX + 1, y: maxY + 1 }, orientation);
  return {
    lo: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
    hi: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
  };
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

/**
 * A chunk's bounds are measured once: the culler then tests one rectangle per
 * chunk instead of walking its thousand tiles every frame.
 */
function fixBounds(chunk: Container, left: number, top: number) {
  // The cache holds the chunk's own rectangle, nothing past it: each tile and
  // tree is already in every chunk it touches, and what a chunk draws past its
  // edge (a slope reaching a pixel into a tile of the next chunk) would cover
  // that chunk's light with unlit ground.
  const own = new Rectangle(left, top, CHUNK_WIDTH, CHUNK_HEIGHT);
  // Measured without the container's bounds cache, which would keep these
  // bounds and ignore the boundsArea set below when the chunk is cached.
  const content = getLocalBounds(chunk, new Bounds()).rectangle;
  // Whole pixels: a cache that starts between two pixels samples every sprite
  // half a texel off, which opens hairline gaps along the tiles' edges.
  const x0 = Math.max(own.x, Math.floor(content.x));
  const y0 = Math.max(own.y, Math.floor(content.y));
  const x1 = Math.min(own.right, Math.ceil(content.right));
  const y1 = Math.min(own.bottom, Math.ceil(content.bottom));
  chunk.boundsArea = new Rectangle(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
  // Pixi asks a cached chunk for its bounds on every frame until it has drawn
  // the cache, which for a chunk out of view is never: its own measure walks all
  // of the chunk's tiles to see whether one changed first, so a large city spent
  // most of each panning frame there. The bounds are fixed, so say them at once
  // (a fresh copy each time: the caller rounds it in place).
  const w = Math.max(0, x1 - x0);
  const h = Math.max(0, y1 - y0);
  chunk.getLocalBounds = () => new Bounds(x0, y0, x0 + w, y0 + h);
  chunk.cullableChildren = false;
  // Nothing in a chunk is picked: hit tests skip its thousand tiles.
  chunk.eventMode = "none";
  chunk.interactiveChildren = false;
}

/**
 * A ground tile on a slope: its diamond with each corner raised to its height,
 * as two textured triangles (the tile's texture is sampled across them, the way
 * isometric terrain engines bend a flat tile over a slope). The diamond reaches
 * one pixel past its edges into the repeating pattern of its own ground, so
 * neighbouring slopes overlap instead of leaving hairline gaps.
 */
function slopeMesh(
  texture: Texture,
  pattern: { texture: Texture; density: number } | undefined,
  item: RenderItem,
  tile: TileSize,
  /**
   * Pixels the diamond reaches past its edges. Vertices are rounded to whole
   * texels (the renderer's roundPixels), so a chunk cached at one texel per
   * world pixel needs two, or hairline gaps open between neighbouring slopes.
   */
  reach = 1,
): MeshSimple[] {
  const [top, right, bottom, left] = item.corners ?? [0, 0, 0, 0];
  const { screenX: x, screenY: y } = item;
  const w = tile.width / 2;
  const h = tile.height / 2;
  const e = pattern ? reach : 0;
  const vertices = new Float32Array([
    x,
    y - top - e,
    x + w + e,
    y + h - right,
    x,
    y + 2 * h - bottom + e,
    x - w - e,
    y + h - left,
  ]);
  // Mesh uvs are relative to the texture's frame: the diamond's four vertices,
  // pushed out by the overlap where the pattern repeats.
  const ex = e / tile.width;
  const ey = e / tile.height;
  const uvs = new Float32Array([0.5, -ey, 1 + ex, 0.5, 0.5, 1 + ey, -ex, 0.5]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const source = pattern?.texture ?? texture;
  const mesh = new MeshSimple({ texture: source, vertices, uvs, indices });
  // Static: otherwise it re-uploads its vertices every frame, which also redraws
  // the cached chunk it is in. Without its per-frame hook too: a render group
  // keeps a list of the objects that have one, and with tens of thousands of
  // meshes keeping that list took about a second while the scene was built.
  mesh.autoUpdate = false;
  mesh.onRender = null;
  // Its light is painted over it (shading.ts).
  return [mesh];
}

/** Stone of retaining walls: faces toward the light and in shade, joints, coping. */
const WALL_LIT = 0xb8ae9a;
const WALL_SHADE = 0x8a8170;
const WALL_JOINT_LIT = 0x93897a;
const WALL_JOINT_SHADE = 0x6a6256;
const WALL_TOP = 0xd8cfba;
/** Courses of stone, in world pixels: height and length of a block. */
const COURSE = 4;
const STONE = 8;

/**
 * Retaining walls drawn as dressed stone: courses that follow the wall's slant,
 * staggered joints, a light coping along the top. Joints are placed in screen
 * pixels, so neighbouring walls line up.
 */
function drawWalls(walls: readonly Wall[]): Graphics {
  const g = new Graphics();
  for (const { points: p, face } of walls)
    g.poly([...p]).fill(face === "left" ? WALL_LIT : WALL_SHADE);
  for (const { points: p, face } of walls) {
    const [x0, y0, x1, y1, , y2, , y3] = p;
    const joint = face === "left" ? WALL_JOINT_LIT : WALL_JOINT_SHADE;
    const span = x1 - x0;
    for (let x = Math.ceil(x0); x < x1; x++) {
      const t = (x + 0.5 - x0) / span;
      const top = Math.round(y0 + (y1 - y0) * t);
      const bottom = y3 + (y2 - y3) * t;
      g.rect(x, top, 1, 1).fill(WALL_TOP);
      for (let r = 0; top + COURSE * r < bottom - 1; r++) {
        const y = top + COURSE * r;
        if (r > 0) g.rect(x, y, 1, 1).fill(joint);
        if ((((x + (r % 2) * (STONE / 2)) % STONE) + STONE) % STONE === 0)
          g.rect(x, y + 1, 1, Math.min(COURSE - 1, bottom - y - 1)).fill(joint);
      }
    }
  }
  return g;
}
