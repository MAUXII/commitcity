// People walking through the streets (city life, 05.0; redrawn in 06.2). Drawn
// by hand at double detail (density 2) from small templates, a little larger
// than true scale so a face, clothes and a walk read at street zoom.
import { Canvas, type Hex } from "./kit";

type Rgb = readonly [number, number, number];
const unhex = (h: Hex): Rgb => [
  parseInt(h.slice(0, 2), 16),
  parseInt(h.slice(2, 4), 16),
  parseInt(h.slice(4, 6), 16),
];
const hex = ([r, g, b]: Rgb): Hex =>
  [r, g, b]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const scale = (c: Hex, k: number): Hex => {
  const [r, g, b] = unhex(c);
  return hex([r * k, g * k, b * k]);
};

/** Looks a walker comes in (each outfit in two palettes); the renderer picks one per route. */
export const WALKER_LOOKS = 20;
/** Frames of a step: contact, passing, the other contact, passing. */
export const WALKER_FRAMES = 4;
/** The sprite's row the feet stand on (8 world pixels down; renderer WALKER_FEET). */
const FEET = 16;
/** Rows from the top of the head to the soles. */
const TALL = 14;

interface Look {
  skin: Hex;
  hair: Hex;
  top: Hex;
  /** The middle column of the chest, rows 4 to 7 (a shirt under a jacket, a tie). */
  chest?: readonly Hex[];
  legs: Hex;
  shoes: Hex;
  /** A skirt or a dress over rows 8–10, the legs below in `stockings`. */
  skirt?: Hex;
  stockings?: Hex;
  /** Shorts: the legs show skin below row 10. */
  shorts?: boolean;
  /** A coat reaching to row 10. */
  coat?: boolean;
  /** Hair down to the shoulders. */
  long?: boolean;
  hat?: Hex;
  backpack?: Hex;
  bag?: Hex;
  /** The same outfit in other colours: looks 10–19. */
  alt?: Partial<Look>;
}

const LOOKS: readonly Look[] = [
  // A man in a red T-shirt and jeans.
  {
    skin: "e2b48c",
    hair: "5a3a24",
    top: "b8403a",
    legs: "3c4c6c",
    shoes: "2c2622",
    alt: { skin: "b8825a", hair: "1e1a18", top: "5c6e8a", legs: "4a4640" },
  },
  // A woman in a teal top and a navy skirt, long dark hair.
  {
    skin: "c88e64",
    hair: "2a1e1a",
    top: "2e8a86",
    legs: "c88e64",
    shoes: "3a2420",
    skirt: "2c3456",
    stockings: "c88e64",
    long: true,
    bag: "8a5a34",
    alt: { top: "c89a3a", skirt: "4a3a30", hair: "7a4a2a" },
  },
  // A man in a dark suit, white shirt and tie.
  {
    skin: "f0c8a4",
    hair: "1e1a18",
    top: "3c4046",
    chest: ["eeeae2", "a0302c", "a0302c", "3c4046"],
    legs: "34383e",
    shoes: "1a1816",
    alt: {
      top: "2c3448",
      legs: "2c3448",
      chest: ["eeeae2", "3a5a8a", "3a5a8a", "2c3448"],
      skin: "8a5a3c",
    },
  },
  // A woman in a coral top and jeans, fair hair.
  {
    skin: "f0c8a4",
    hair: "d8b060",
    top: "e07a5e",
    legs: "4a5c80",
    shoes: "e8e4dc",
    long: true,
    alt: { top: "6aa07a", hair: "a8682e", skin: "e0b48e" },
  },
  // A student in a green hoodie and khakis, with a backpack.
  {
    skin: "8a5a3c",
    hair: "1a1614",
    top: "4e7e46",
    legs: "a89870",
    shoes: "3a3430",
    backpack: "3a4a6a",
    alt: { top: "8a3a3e", backpack: "2e2e30", skin: "e8c09a", hair: "6a4428" },
  },
  // An older woman in a plum coat, grey hair, a handbag.
  {
    skin: "e8c0a0",
    hair: "b8b4ae",
    top: "7a3e6a",
    legs: "3a3a40",
    shoes: "2a2224",
    coat: true,
    bag: "2e2a2a",
    alt: { top: "3e5a6e", hair: "e4e0d8", bag: "7a4a2a" },
  },
  // A runner in a white tee and black shorts, a red cap.
  {
    skin: "b07a52",
    hair: "2a201a",
    top: "e4e6e8",
    legs: "26262c",
    shoes: "c83c34",
    shorts: true,
    hat: "c83c34",
    alt: { top: "3a78b0", shoes: "e8e4dc", hat: "26262c", skin: "e8c09a" },
  },
  // A man in a light blue shirt and navy chinos, fair hair.
  {
    skin: "f2cca8",
    hair: "c8a060",
    top: "8ab0d8",
    legs: "2c3450",
    shoes: "5a3a26",
    alt: { skin: "d8a47c", hair: "6a4a30", top: "e6e2d6", legs: "6a6a72" },
  },
  // A woman in a red dress, dark hair.
  {
    skin: "e0b08a",
    hair: "3a2418",
    top: "c0383c",
    legs: "e0b08a",
    shoes: "2a1a1a",
    skirt: "c0383c",
    stockings: "e0b08a",
    long: true,
    alt: {
      top: "3a6a5a",
      skirt: "3a6a5a",
      hair: "c8a060",
      skin: "f0c8a4",
      legs: "f0c8a4",
      stockings: "f0c8a4",
    },
  },
  // A man in a beige trench coat and a brown hat.
  {
    skin: "d8a47c",
    hair: "4a3426",
    top: "c4aa7a",
    chest: ["eeeae2", "c4aa7a", "c4aa7a", "c4aa7a"],
    legs: "4a4a50",
    shoes: "2a2420",
    coat: true,
    hat: "5a4232",
    alt: {
      top: "4a4c52",
      chest: ["eeeae2", "4a4c52", "4a4c52", "4a4c52"],
      hat: "26262a",
      skin: "b07a52",
    },
  },
];

/*
 * Templates, columns −3…3 (the middle is the sprite's centre), rows from the top
 * of the head. "toward" walks toward the camera, turned to the right (view side
 * 0); "away" walks away from it, turned to the right (side 3). The other two
 * sides are their mirror images. Codes: H hair, S skin, E an eye, T top, U a
 * shoulder, C chest column,
 * A sleeve (a, k: the far arm and hand), K hand, P legs, p the shadow between the
 * legs, F shoes.
 */
const HEAD = {
  toward: ["..HHH..", ".HHHHH.", ".HSSES.", "..SSS.."],
  // From behind, turned to the right: an ear and the cheek show on that side.
  away: ["..HHH..", ".HHHHH.", ".HHHHS.", "..HSS.."],
} as const;
const TORSO = {
  // Rounded shoulders: the outer pixels of the top row are a shade darker.
  toward: [".UTCTU.", ".TTCTT.", ".TTCTT.", ".TTCTT."],
  away: [".UTTTU.", ".TTTTT.", ".TTTTT.", ".TTTTT."],
} as const;
/** Rows 8–13 per frame. */
const LEGS = {
  toward: [
    [".PPPPP.", ".PPpPP.", ".PP.PP.", ".PP..PP", ".FF..PP", ".....FF"],
    ["..PPP..", "..PpP..", "..PpP..", "..PpP..", "..PpP..", "..FFF.."],
  ],
  away: [
    [".PPPPP.", ".PPpPP.", ".PP.PP.", "PP..PP.", "PP..FF.", "FF....."],
    ["..PPP..", "..PpP..", "..PpP..", "..PpP..", "..PpP..", "..FFF.."],
  ],
} as const;

/** Light from the upper left: columns left of the middle are lit, right are shaded. */
const COLUMN_LIGHT = [1.12, 1.08, 1.03, 1, 0.9, 0.8, 0.76];

/**
 * A person walking: variant (4 × look + side) × 4 + frame, the side the way they
 * walk in view space as for cars (0 +x, 1 +y, 2 −x, 3 −y). Canvas 64 × 40, feet
 * on row 16.
 */
export function walker(variant: number): Canvas {
  const frame = variant % WALKER_FRAMES;
  const side = Math.floor(variant / WALKER_FRAMES) % 4;
  const index = Math.floor(variant / (4 * WALKER_FRAMES)) % WALKER_LOOKS;
  const base = LOOKS[index % LOOKS.length]!;
  const look: Look = index >= LOOKS.length ? { ...base, ...base.alt } : base;
  const facing = side === 0 || side === 1 ? "toward" : "away";
  const mirror = side === 1 || side === 2;
  const stride = frame % 2 === 0;
  const rows: string[][] = [...HEAD[facing], ...TORSO[facing], ...LEGS[facing][stride ? 0 : 1]].map(
    (r) => [...r],
  );
  const put = (r: number, x: number, code: string) => {
    if (r >= 0 && r < TALL && x >= -3 && x <= 3) rows[r]![x + 3] = code;
  };
  // Arms swing with the step: the forward hand a row lower, the other a row up.
  // The far arm (right of the figure walking toward the camera, left of one
  // walking away) is half hidden by the body: darker, and a row shorter.
  const swing = !stride ? 0 : frame === 0 ? 1 : -1;
  const far = facing === "toward" ? 3 : -3;
  for (const [x, dir] of [
    [-3, swing],
    [3, -swing],
  ] as const) {
    const hand = 7 + dir - (x === far ? 1 : 0);
    // Rounded shoulders: the sleeve starts a row under the top of the torso.
    for (let r = 5; r < hand; r++) put(r, x, x === far ? "a" : "A");
    put(hand, x, x === far ? "k" : "K");
  }
  if (look.coat)
    for (let r = 8; r <= 10; r++)
      for (let x = -2; x <= 2; x++) put(r, x, r === 10 && Math.abs(x) === 2 ? "." : "T");
  if (look.skirt) {
    for (let x = -2; x <= 2; x++) put(8, x, "Q");
    for (let x = -2; x <= 2; x++) put(9, x, "Q");
    for (let x = -3; x <= 3; x++) if (rows[10]![x + 3] !== "." || Math.abs(x) <= 2) put(10, x, "Q");
  }
  if (look.long) {
    if (facing === "away") {
      for (let x = -2; x <= 2; x++) put(3, x, "H");
      for (let x = -1; x <= 1; x++) put(4, x, "H");
    } else {
      // Behind the head, falling to the shoulder on the far side.
      put(2, -2, "H");
      put(3, -2, "H");
      put(4, -2, "H");
    }
  }
  if (look.hat) {
    for (let x = -1; x <= 1; x++) put(0, x, "X");
    for (let x = -2; x <= 2; x++) put(1, x, "X");
    if (look.shorts) put(1, facing === "toward" ? 3 : -3, "X");
  }
  if (look.backpack) {
    if (facing === "away")
      for (let r = 4; r <= 7; r++) for (let x = -1; x <= 1; x++) put(r, x, "B");
    else
      for (const [r, x] of [
        [4, -1],
        [5, -1],
        [4, 1],
        [5, 1],
      ] as const)
        put(r, x, "B");
  }
  if (look.bag) {
    const hand = rows.findIndex((r) => r[6] === "K" || r[6] === "k");
    put(hand + 1, 3, "G");
    put(hand + 2, 3, "G");
  }
  const colour = (code: string, r: number): Hex | null => {
    switch (code) {
      case "H":
        return r === 0 ? scale(look.hair, 1.18) : look.hair;
      case "E":
        return scale(look.skin, 0.6);
      case "S":
      case "K":
        return look.skin;
      case "T":
        return look.top;
      case "C":
        return look.chest?.[r - 4] ?? look.top;
      case "A":
        return scale(look.top, 0.92);
      case "a":
        return scale(look.top, 0.74);
      case "k":
        return scale(look.skin, 0.8);
      case "U":
        return scale(look.top, 0.84);
      case "P":
      case "p": {
        const leg =
          (look.skirt && r >= 11) || (look.shorts && r >= 11)
            ? (look.stockings ?? look.skin)
            : look.legs;
        return code === "p" ? scale(leg, 0.7) : r === 8 ? scale(leg, 0.86) : leg;
      }
      case "F":
        return look.shoes;
      case "Q":
        return r === 10 ? scale(look.skirt!, 0.88) : look.skirt!;
      case "X":
        return look.hat!;
      case "B":
        return look.backpack!;
      case "G":
        return look.bag!;
      default:
        return null;
    }
  };
  const c = new Canvas(64, 40);
  const top = FEET - TALL + 1;
  for (let r = 0; r < TALL; r++)
    for (let i = 0; i < 7; i++) {
      const code = rows[r]![mirror ? 6 - i : i]!;
      const base = colour(code, r);
      if (!base) continue;
      c.set(32 + i - 3, top + r, scale(base, COLUMN_LIGHT[i]!));
    }
  return c;
}
