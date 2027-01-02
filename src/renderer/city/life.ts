import { Container, Graphics, GraphicsContext, Sprite } from "pixi.js";
import type { CityModel, RoadTile } from "@/core/model";
import {
  CAR_LANE,
  CAR_SPEED,
  type LifePlan,
  type Route,
  WALKER_LANE,
  VEHICLE_BODIES,
  bridgeTiles,
  VEHICLE_SLOTS,
  WALKER_SPEED,
  type Stroll,
  planLife,
  planStrolls,
  poseAt,
  strollAt,
  vehicleHalfWidth,
  vehicleNose,
  vehicleOf,
} from "@/core/life";
import {
  type Orientation,
  type RenderList,
  type Side,
  type TileSize,
  depthSlots,
  rotatePoint,
  rotateSide,
  screenToWorld,
  worldToScreen,
} from "@/core/view";
import type { CityTextures } from "./textures";

/** Drawings per kind of agent (scripts/import/citycars.ts, scripts/art/walkers.ts). */
const CAR_LOOKS = VEHICLE_BODIES.length;
/**
 * The car drawing for a look facing view octant `octant` (0 = +x, 1 = +x+y, …,
 * 7 = +x−y): the four along the axes first, look × 4 + side, then the four
 * diagonals after all of those (scripts/import/import.ts).
 */
const carVariant = (look: number, octant: number) =>
  (octant % 2) * CAR_LOOKS * 4 + look * 4 + (octant >> 1);
/** A unit step toward each view octant, in tiles. */
const OCTANT_STEP: readonly (readonly [number, number])[] = Array.from({ length: 8 }, (_, o) => {
  const a = (o * Math.PI) / 4;
  return [Math.round(Math.cos(a) * 1e6) / 1e6, Math.round(Math.sin(a) * 1e6) / 1e6] as const;
});
const WALKER_LOOKS = 20;
/** Frames of a walker's step: contact, passing, the other contact, passing. */
const WALKER_FRAMES = 4;
/** Frames a second of a walker's step (ART_DIRECTION.md §11: 4–8 fps). */
const STEP_RATE = 5;
/** The frame of a step with the feet together, for someone standing still (07.1). */
const STAND_FRAME = 1;
/** Steps of a stroller in a park: slower than on the pavement, as it walks slower (07.1). */
const STROLL_STEP_RATE = 4;
/** World pixels from the top of a walker's sprite to the ground under its feet. */
const WALKER_FEET = 8;
/**
 * Tiles from a car's centre to its nose (and tail), by drawing: the pak128 city
 * cars run from a motorbike to a school bus (06.2, 06.7), so lamps, beams and
 * shadows follow each body (`VEHICLE_BODIES`).
 */
const carNose = (look: number) => VEHICLE_BODIES[look]!.nose;
/** Tiles the lamps sit back from the very tip of the body. */
const LAMP_INSET = 0.02;
/** Opacity of the soft contact shadows under cars and people (06.2). */
const SHADOW_ALPHA = 0.2;
const LAMP_SPREAD = 0.08;
/** Tiles from a vehicle's middle to each headlamp: none aside for a motorbike's one lamp. */
const lampSpread = (look: number) => {
  const body = VEHICLE_BODIES[look]!;
  return body.lamps === 1 ? 0 : Math.min(LAMP_SPREAD, body.halfWidth * 0.7);
};
/** World pixels from the road up to a car's lamps. */
const LAMP_RISE = 3;
/** Headlight wedges: how far past the nose each reaches and how wide it ends, in tiles. */
const BEAM_BANDS: readonly (readonly [number, number])[] = [
  [0.2, 0.12],
  [0.35, 0.155],
  [0.5, 0.19],
  [0.65, 0.225],
  [0.8, 0.26],
];
const BEAM_ALPHA = 0.055;

interface Agent {
  route: Route;
  /** A stroller's walk through a park (07.1); `route` is then unused. */
  stroll: Stroll | null;
  sprite: Sprite;
  /** A car's headlights on the road ahead, shown at night. */
  beam: Graphics | null;
  /** A car's head or tail lamps, shown at night. */
  lamps: Graphics | null;
  /** A soft shadow on the ground under the car or the person. */
  shadow: Graphics;
  kind: "car" | "walker" | "stroller";
  /** The drawing: a car's body (`vehicleOf` its route's look), a walker's clothes. */
  look: number;
  slot: Container | null;
  /** 0–1, spread evenly: the agent is out while the hour's share of its kind is above it. */
  rank: number;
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
  private strolls: Stroll[] = [];
  /** Headlight pools toward each view octant, shared by every car. */
  private beams = new Map<number, GraphicsContext>();
  private lampShapes = new Map<number, GraphicsContext>();
  /** Shadows under a car facing each view octant, and under a person. */
  private shadowShapes = new Map<number, GraphicsContext>();
  private night = 0;
  /** The shares of cars and of people out at this hour (`activityAt`). */
  private share = { cars: 1, people: 1 };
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
        carLooks: VEHICLE_SLOTS.length,
        carNose: vehicleNose,
        carHalfWidth: vehicleHalfWidth,
        walkerLooks: WALKER_LOOKS,
        bridges: bridgeTiles(model.ground, model.roads),
      });
      this.strolls = planStrolls(
        model.decorations,
        roads,
        { seed, walkerLooks: WALKER_LOOKS },
        model.ground.filter((g) => g.kind === "plaza"),
      );
      this.planned = model;
    }
    this.corners.clear();
    for (const r of list.roads) {
      const v = screenToWorld({ x: r.screenX, y: r.screenY }, tile);
      this.corners.set(`${Math.round(v.x)},${Math.round(v.y)}`, r.corners ?? null);
    }
    // A square's paving, where people stroll too (07.1).
    for (const g of list.ground) {
      if (!g.textureKey.startsWith("ground/plaza/")) continue;
      const v = screenToWorld({ x: g.screenX, y: g.screenY }, tile);
      this.corners.set(`${Math.round(v.x)},${Math.round(v.y)}`, g.corners ?? null);
    }
    const slotOf = depthSlots(
      list.objects.map((o) => o.footprint),
      list.objects.map((o) => o.cap !== undefined),
    );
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
    const make = (route: Route, kind: Agent["kind"], stroll: Stroll | null = null) => {
      const look = kind === "car" ? vehicleOf(route.look) : route.look;
      const key = kind === "car" ? `decoration/car/${carVariant(look, 0)}` : `decoration/walker/0`;
      const sprite = new Sprite(textures.texture(key));
      sprite.scale.set(1 / textures.density(key));
      sprite.cullable = true;
      const beam = kind === "car" ? new Graphics(this.beamContext(0, look)) : null;
      const lamps = kind === "car" ? new Graphics(this.lampContext(0, look)) : null;
      if (beam && lamps) {
        // Off-screen lights cost nothing.
        beam.cullable = true;
        lamps.cullable = true;
        beam.blendMode = "add";
        beam.visible = false;
        lamps.visible = false;
      }
      const shadow = new Graphics(this.shadowContext(kind === "car" ? 0 : -1, look));
      shadow.cullable = true;
      const rank = (this.agents.length * 0.6180339887) % 1;
      this.agents.push({
        route,
        stroll,
        sprite,
        beam,
        lamps,
        shadow,
        kind,
        look,
        slot: null,
        rank,
      });
    };
    for (const route of this.plan!.cars) make(route, "car");
    for (const route of this.plan!.walkers) make(route, "walker");
    for (const stroll of this.strolls)
      make({ tiles: [], phase: 0, look: stroll.look }, "stroller", stroll);
  }

  /**
   * Headlight beams on the road ahead of a car facing view octant `side`, round the
   * car's centre (0, 0): three nested wedges from the nose, each a little wider
   * and fainter, so the light falls off in steps and the asphalt still shows.
   */
  private beamContext(side: number, look: number): GraphicsContext {
    const key = look * 8 + side;
    let c = this.beams.get(key);
    if (!c) {
      c = new GraphicsContext();
      const nose = carNose(look) - LAMP_INSET;
      const at = lampSpread(look);
      for (const [reach, spread] of BEAM_BANDS) {
        c.poly(
          [
            this.offset(side, nose, -at),
            this.offset(side, nose, at),
            this.offset(side, nose + reach, spread),
            this.offset(side, nose + reach, -spread),
          ].flat(),
        ).fill({ color: 0xffe9b8, alpha: BEAM_ALPHA });
      }
      this.beams.set(key, c);
    }
    return c;
  }

  /**
   * The lamps a camera sees on a car facing view octant `side`: two warm
   * headlamps on the nose of a car coming toward the viewer, two red tail
   * lamps on one driving away, and on a car crossing the screen side-on (a
   * diagonal across it) one of each, on the side facing the camera.
   */
  private lampContext(side: number, look: number): GraphicsContext {
    const key = look * 8 + side;
    let c = this.lampShapes.get(key);
    if (!c) {
      c = new GraphicsContext();
      const [fx, fy] = OCTANT_STEP[side]!;
      const toward = fx + fy;
      const nose = carNose(look) - LAMP_INSET;
      const lamp = (along: number, across: number, color: number) => {
        const [x, y] = this.offset(side, along, across);
        c!.rect(Math.round(x) - 0.5, Math.round(y) - LAMP_RISE, 1, 1).fill(color);
      };
      const at = lampSpread(look);
      if (Math.abs(toward) > 1e-3) {
        const front = toward > 0;
        for (const across of at > 0 ? [-at, at] : [0])
          lamp(front ? nose : -nose, across, front ? 0xfff6d8 : 0xe0302a);
      } else {
        // The near side is the one further down the screen: right of the
        // heading (−fy, fx) when that points toward the camera.
        const near = -fy + fx > 0 ? at : -at;
        lamp(nose, near, 0xfff6d8);
        lamp(-nose, near, 0xe0302a);
      }
      this.lampShapes.set(key, c);
    }
    return c;
  }

  /**
   * The soft shadow under a car facing view octant `side` (0–7): its footprint
   * on the road, round its centre. Side −1: the small oval under a person's feet.
   */
  private shadowContext(side: number, look = 0): GraphicsContext {
    const key = side < 0 ? -1 : look * 8 + side;
    let c = this.shadowShapes.get(key);
    if (!c) {
      c = new GraphicsContext();
      if (side < 0) {
        c.ellipse(0, 0, 2, 0.75).fill({ color: 0x000000, alpha: SHADOW_ALPHA });
      } else {
        const a = carNose(look);
        const b = VEHICLE_BODIES[look]!.halfWidth;
        c.poly(
          [
            this.offset(side, -a, -b),
            this.offset(side, a, -b),
            this.offset(side, a, b),
            this.offset(side, -a, b),
          ].flat(),
        ).fill({ color: 0x000000, alpha: SHADOW_ALPHA });
      }
      this.shadowShapes.set(key, c);
    }
    return c;
  }

  /** Screen offset of a point `along` tiles ahead of a car facing view octant `side` and `across` to its right. */
  private offset(side: number, along: number, across: number): [number, number] {
    const [fx, fy] = OCTANT_STEP[side]!;
    // Right of a heading is the next side round: (fx, fy) → (−fy, fx).
    const dx = fx * along - fy * across;
    const dy = fy * along + fx * across;
    const { width, height } = this.tile;
    return [((dx - dy) * width) / 2, ((dx + dy) * height) / 2];
  }

  /**
   * Tints cars and people for the hour, turns headlights on (`lights` 0–1) and
   * keeps only the hour's share of each kind on the streets. Call `update` after.
   */
  setSky(tint: number, lights: number, share: { cars: number; people: number }) {
    this.night = lights;
    this.share = share;
    for (const agent of this.agents) {
      agent.sprite.tint = tint;
      if (agent.beam) {
        agent.beam.alpha = lights;
        agent.beam.visible = lights > 0.05 && agent.sprite.visible;
      }
      if (agent.lamps) {
        agent.lamps.alpha = Math.min(1, lights * 1.5);
        agent.lamps.visible = lights > 0.05 && agent.sprite.visible;
      }
    }
  }

  /**
   * Moves everyone to where they are `t` seconds into the day, at `zoom`
   * screen pixels per world pixel.
   *
   * Positions stay exact and are snapped to whole screen pixels only here, at
   * the draw (fix 08.0): snapping them to whole world pixels made a car at 4×
   * jump four screen pixels at a time, along and then down, so it seemed to
   * hop. Sprite, shadow and lamps snap to the same point, so they never part.
   */
  update(t: number, textures: CityTextures, zoom = 1) {
    const { orientation, tile, bounds } = this;
    const snap = (v: number) => Math.round(v * zoom) / zoom;
    for (const agent of this.agents) {
      const car = agent.kind === "car";
      let standing = false;
      let away = false;
      let pose: {
        x: number;
        y: number;
        heading: Side;
        facing: number;
        dx: number;
        dy: number;
        tile: { x: number; y: number };
      };
      if (agent.stroll) {
        const p = strollAt(agent.stroll, t);
        const step = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][p.heading]!;
        pose = {
          x: p.x,
          y: p.y,
          heading: p.heading,
          facing: p.heading * 2,
          dx: step[0]!,
          dy: step[1]!,
          tile: { x: Math.floor(p.x), y: Math.floor(p.y) },
        };
        standing = !p.moving;
        away = p.away;
      } else {
        const p = poseAt(
          agent.route,
          t,
          car ? CAR_SPEED : WALKER_SPEED,
          car ? CAR_LANE : WALKER_LANE,
        );
        pose = p;
        // Waiting at a kerb: standing, not walking on the spot (08.0).
        standing = p.still === true;
      }
      const { sprite } = agent;
      const out =
        away ||
        agent.rank >= (car ? this.share.cars : this.share.people) ||
        pose.tile.x < bounds.minX ||
        pose.tile.x > bounds.maxX ||
        pose.tile.y < bounds.minY ||
        pose.tile.y > bounds.maxY;
      if (out) {
        sprite.visible = false;
        agent.shadow.visible = false;
        if (agent.beam) agent.beam.visible = false;
        if (agent.lamps) agent.lamps.visible = false;
        continue;
      }
      sprite.visible = true;
      agent.shadow.visible = true;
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
      // Cars face one of eight ways in view space: a turn of the view is two eighths.
      const octant = (pose.facing + orientation * 2) % 8;
      const look = agent.look;
      const key = car
        ? `decoration/car/${carVariant(look, octant)}`
        : `decoration/walker/${(look * 4 + heading) * WALKER_FRAMES + (standing ? STAND_FRAME : Math.floor(t * (agent.stroll ? STROLL_STEP_RATE : STEP_RATE * (agent.route.pace ?? 1)) + look) % WALKER_FRAMES)}`;
      const texture = textures.texture(key);
      if (sprite.texture !== texture) sprite.texture = texture;
      const density = textures.density(key);
      const width = texture.width / density;
      const height = texture.height / density;
      const p = worldToScreen(view, tile);
      // A car is drawn round its tile's centre; a walker's feet are 8 px
      // below the top of its sprite (scripts/art/terrain.ts).
      const gx = snap(p.x);
      const gy = snap(p.y - h);
      sprite.position.set(
        gx - Math.floor(width / 2),
        car ? gy + tile.height / 2 - height : gy - WALKER_FEET,
      );
      // Into the slot of the front-most tile the sprite covers: its own, or the
      // one its nose has reached.
      const nose = rotatePoint(
        { x: pose.x + pose.dx * 0.3, y: pose.y + pose.dy * 0.3 },
        orientation,
      );
      const nx = Math.floor(nose.x);
      const ny = Math.floor(nose.y);
      const [sx, sy] = nx + ny > vx + vy && this.corners.has(`${nx},${ny}`) ? [nx, ny] : [vx, vy];
      const slot = this.slots.get(this.slotOf(sx, sy).index) ?? null;
      if (slot !== agent.slot) {
        agent.slot?.removeChild(sprite);
        slot?.addChild(sprite);
        for (const extra of [agent.beam, agent.lamps, agent.shadow]) {
          if (!extra) continue;
          agent.slot?.removeChild(extra);
          slot?.addChild(extra);
        }
        agent.slot = slot;
      }
      sprite.zIndex = view.x + view.y;
      if (car) agent.shadow.context = this.shadowContext(octant, look);
      agent.shadow.position.set(gx, gy);
      agent.shadow.zIndex = view.x + view.y - 0.005;
      if (agent.beam) {
        agent.beam.context = this.beamContext(octant, look);
        agent.beam.position.set(gx, gy);
        // Under the car when it drives away from the camera, over the road ahead otherwise.
        const [fx, fy] = OCTANT_STEP[octant]!;
        agent.beam.zIndex = view.x + view.y + (fx + fy >= 0 ? 0.01 : -0.01);
        agent.beam.visible = this.night > 0.05;
      }
      if (agent.lamps) {
        agent.lamps.context = this.lampContext(octant, look);
        agent.lamps.position.set(gx, gy);
        agent.lamps.zIndex = view.x + view.y + 0.02;
        agent.lamps.visible = this.night > 0.05;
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
      agent.shadow.destroy();
      agent.beam?.destroy();
      agent.lamps?.destroy();
    }
    this.agents = [];
    this.slots.clear();
  }
}
