import { Container, Graphics, GraphicsContext, Sprite } from "pixi.js";
import type { CityModel, RoadTile } from "@/core/model";
import { type LifePlan, type Route, planLife, poseAt } from "@/core/life";
import {
  type Orientation,
  type RenderList,
  type TileSize,
  depthSlots,
  rotatePoint,
  rotateSide,
  screenToWorld,
  worldToScreen,
} from "@/core/view";
import type { CityTextures } from "./textures";

/** Drawings per kind of agent (scripts/art/terrain.ts). */
const CAR_LOOKS = 8;
const WALKER_LOOKS = 6;
/** Tiles a second: a car a little under one, a walker at a stroll. */
const CAR_SPEED = 0.9;
const WALKER_SPEED = 0.3;
/** Distance right of the road's centre line, in tiles: a car's lane, a pavement. */
const CAR_LANE = 0.16;
const WALKER_LANE = 0.41;
/** Steps a second of a walker's two-frame walk (ART_DIRECTION.md §11: 4–8 fps). */
const STEP_RATE = 4;
/** World pixels from the top of a walker's sprite to the ground under its feet. */
const WALKER_FEET = 8;

interface Agent {
  route: Route;
  sprite: Sprite;
  /** A car's headlights on the road ahead, shown at night. */
  beam: Graphics | null;
  kind: "car" | "walker";
  slot: Container | null;
}

/**
 * Cars and people moving through the streets (city life, richness plan phase B).
 * Where everyone is comes from `src/core/life` as a function of time; this class
 * only places their sprites. Each moving sprite goes into a slot among the
 * buildings and trees (`depthSlots`): after everything behind the road tile it
 * is on, before everything in front of it, so a house in front hides a car and
 * a car hides the pavement behind it.
 */
export class CityLife {
  private agents: Agent[] = [];
  private slots = new Map<number, Container>();
  private slotSet = new Set<Container>();
  private slotOf: (x: number, y: number) => { index: number } = () => ({ index: 0 });
  /** Corner heights of each road tile in view space, for cars on hills and bridges. */
  private corners = new Map<string, [number, number, number, number] | null>();
  private orientation: Orientation = 0;
  private tile: TileSize = { width: 32, height: 16 };
  private bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private plan: LifePlan | null = null;
  /** Headlight pools toward each view side, shared by every car. */
  private beams: GraphicsContext[] = [];
  private night = 0;
  private planned: CityModel | null = null;

  get count(): number {
    return this.agents.length;
  }

  /**
   * Builds the agents of a scene. Call after the objects were added to `layer`,
   * one child per item of `list.objects`, in order.
   */
  build(
    layer: Container,
    model: CityModel,
    /** The map's roads and those past its edge (Surroundings.roads). */
    roads: readonly RoadTile[],
    list: RenderList,
    orientation: Orientation,
    tile: TileSize,
    textures: CityTextures,
    seed: string,
  ) {
    this.agents = [];
    this.slots.clear();
    this.slotSet.clear();
    this.orientation = orientation;
    this.tile = tile;
    this.bounds = model.bounds;
    if (this.planned !== model) {
      this.plan = planLife(roads, {
        seed,
        bounds: model.bounds,
        carLooks: CAR_LOOKS,
        walkerLooks: WALKER_LOOKS,
      });
      this.planned = model;
    }
    this.corners.clear();
    for (const r of list.roads) {
      const v = screenToWorld({ x: r.screenX, y: r.screenY }, tile);
      this.corners.set(`${Math.round(v.x)},${Math.round(v.y)}`, r.corners ?? null);
    }
    const slotOf = depthSlots(list.objects.map((o) => o.footprint));
    this.slotOf = slotOf;
    // One slot container per place in the draw order that a road tile needs,
    // inserted from the back so earlier indices stay valid.
    const indices = new Set<number>();
    for (const k of this.corners.keys()) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      indices.add(slotOf(x, y).index);
    }
    for (const index of [...indices].sort((a, b) => b - a)) {
      const slot = new Container();
      slot.sortableChildren = true;
      layer.addChildAt(slot, Math.min(index, layer.children.length));
      this.slots.set(index, slot);
      this.slotSet.add(slot);
    }
    const make = (route: Route, kind: Agent["kind"]) => {
      const key = kind === "car" ? `decoration/car/${route.look * 4}` : `decoration/walker/0`;
      const sprite = new Sprite(textures.texture(key));
      sprite.scale.set(1 / textures.density(key));
      sprite.cullable = true;
      const beam = kind === "car" ? new Graphics(this.beamContext(0)) : null;
      if (beam) {
        beam.blendMode = "add";
        beam.visible = false;
      }
      this.agents.push({ route, sprite, beam, kind, slot: null });
    };
    for (const route of this.plan!.cars) make(route, "car");
    for (const route of this.plan!.walkers) make(route, "walker");
  }

  /** A soft pool of headlight on the road ahead of a car facing `side`, round (0, 0). */
  private beamContext(side: number): GraphicsContext {
    if (!this.beams.length) {
      const { width, height } = this.tile;
      for (let s = 0; s < 4; s++) {
        const dx = s === 0 ? 1 : s === 2 ? -1 : 0;
        const dy = s === 1 ? 1 : s === 3 ? -1 : 0;
        const ax = ((dx - dy) * width) / 2;
        const ay = ((dx + dy) * height) / 2;
        const c = new GraphicsContext();
        // Two overlapping pools, brighter near the car.
        c.ellipse(ax * 0.45, ay * 0.45, width * 0.16, height * 0.16).fill({
          color: 0xfff2c0,
          alpha: 0.22,
        });
        c.ellipse(ax * 0.3, ay * 0.3, width * 0.09, height * 0.09).fill({
          color: 0xfff2c0,
          alpha: 0.25,
        });
        this.beams.push(c);
      }
    }
    return this.beams[side]!;
  }

  /** Tints cars and people for the hour and turns headlights on (`lights` 0–1). */
  setSky(tint: number, lights: number) {
    this.night = lights;
    for (const agent of this.agents) {
      agent.sprite.tint = tint;
      if (agent.beam) {
        agent.beam.alpha = lights;
        agent.beam.visible = lights > 0.05 && agent.sprite.visible;
      }
    }
  }

  /** Moves everyone to where they are `t` seconds into the day. */
  update(t: number, textures: CityTextures) {
    const { orientation, tile, bounds } = this;
    for (const agent of this.agents) {
      const car = agent.kind === "car";
      const pose = poseAt(
        agent.route,
        t,
        car ? CAR_SPEED : WALKER_SPEED,
        car ? CAR_LANE : WALKER_LANE,
      );
      const { sprite } = agent;
      const out =
        pose.tile.x < bounds.minX ||
        pose.tile.x > bounds.maxX ||
        pose.tile.y < bounds.minY ||
        pose.tile.y > bounds.maxY;
      if (out) {
        sprite.visible = false;
        if (agent.beam) agent.beam.visible = false;
        continue;
      }
      sprite.visible = true;
      const view = rotatePoint({ x: pose.x, y: pose.y }, orientation);
      const vx = Math.floor(view.x);
      const vy = Math.floor(view.y);
      const c = this.corners.get(`${vx},${vy}`);
      let h = 0;
      if (c) {
        const fx = view.x - vx;
        const fy = view.y - vy;
        h =
          c[0] * (1 - fx) * (1 - fy) + c[1] * fx * (1 - fy) + c[2] * fx * fy + c[3] * (1 - fx) * fy;
      }
      const heading = rotateSide(pose.heading, orientation);
      const look = agent.route.look;
      const key = car
        ? `decoration/car/${look * 4 + heading}`
        : `decoration/walker/${(look * 4 + heading) * 2 + (Math.floor(t * STEP_RATE + look) % 2)}`;
      const texture = textures.texture(key);
      if (sprite.texture !== texture) sprite.texture = texture;
      const density = textures.density(key);
      const width = texture.width / density;
      const height = texture.height / density;
      const p = worldToScreen(view, tile);
      // A car is drawn round its tile's centre; a walker's feet are 8 px
      // below the top of its sprite (scripts/art/terrain.ts).
      sprite.position.set(
        Math.round(p.x) - Math.floor(width / 2),
        car ? Math.round(p.y - h) + tile.height / 2 - height : Math.round(p.y - h) - WALKER_FEET,
      );
      // Into the slot of the front-most tile the sprite covers: its own, or the
      // one its nose has reached.
      const nose = rotatePoint(
        {
          x: pose.x + (pose.heading === 0 ? 0.3 : pose.heading === 2 ? -0.3 : 0),
          y: pose.y + (pose.heading === 1 ? 0.3 : pose.heading === 3 ? -0.3 : 0),
        },
        orientation,
      );
      const nx = Math.floor(nose.x);
      const ny = Math.floor(nose.y);
      const [sx, sy] = nx + ny > vx + vy && this.corners.has(`${nx},${ny}`) ? [nx, ny] : [vx, vy];
      const slot = this.slots.get(this.slotOf(sx, sy).index) ?? null;
      if (slot !== agent.slot) {
        agent.slot?.removeChild(sprite);
        slot?.addChild(sprite);
        if (agent.beam) {
          agent.slot?.removeChild(agent.beam);
          slot?.addChild(agent.beam);
        }
        agent.slot = slot;
      }
      sprite.zIndex = view.x + view.y;
      if (agent.beam) {
        agent.beam.context = this.beamContext(heading);
        agent.beam.position.set(Math.round(p.x), Math.round(p.y - h));
        // Under the car when it drives away from the camera, over the road ahead otherwise.
        agent.beam.zIndex = view.x + view.y + (heading < 2 ? 0.01 : -0.01);
        agent.beam.visible = this.night > 0.05;
      }
    }
  }

  /** Whether a child of the object layer is one of the slots holding cars and people. */
  isSlot(child: Container): boolean {
    return this.slotSet.has(child);
  }

  setVisible(visible: boolean) {
    for (const slot of this.slots.values()) slot.visible = visible;
  }

  destroy() {
    for (const agent of this.agents) {
      agent.sprite.destroy();
      agent.beam?.destroy();
    }
    this.agents = [];
    this.slots.clear();
  }
}
