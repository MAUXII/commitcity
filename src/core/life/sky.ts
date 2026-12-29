// The light of the day (city life, richness plan phase B): what colour the
// city is lit in and how strongly its windows and street lamps shine, by the
// hour. Pure, so a frozen hour always looks the same.

export interface Sky {
  /** Multiplier for the city's colours, each channel 0–1 (white by day). */
  tint: [number, number, number];
  /** How strongly lights shine, 0 (day) to 1 (night). */
  lights: number;
}

/** Hours of the day and the sky at each; in between, the sky is blended. */
const KEYS: readonly [number, [number, number, number], number][] = [
  [0, [0.26, 0.31, 0.52], 1],
  [4.5, [0.26, 0.31, 0.52], 1],
  [6, [0.62, 0.56, 0.7], 0.7],
  [7, [0.95, 0.8, 0.74], 0.2],
  [8.5, [1, 1, 1], 0],
  [17, [1, 1, 1], 0],
  // Golden hour, then a clear dusk: rose and lilac, not brown, before the blue night.
  [18.5, [1, 0.88, 0.72], 0.1],
  [19.5, [0.8, 0.68, 0.78], 0.45],
  [20.25, [0.5, 0.5, 0.72], 0.8],
  [21, [0.26, 0.31, 0.52], 1],
  [24, [0.26, 0.31, 0.52], 1],
];

/** The sky at `hours` (any number; wrapped to a day). */
export function skyAt(hours: number): Sky {
  const h = ((hours % 24) + 24) % 24;
  for (let i = 1; i < KEYS.length; i++) {
    const [h1, c1, l1] = KEYS[i]!;
    if (h > h1) continue;
    const [h0, c0, l0] = KEYS[i - 1]!;
    const f = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
    return {
      tint: [0, 1, 2].map((k) => c0[k]! + (c1[k]! - c0[k]!) * f) as [number, number, number],
      lights: l0 + (l1 - l0) * f,
    };
  }
  return { tint: [1, 1, 1], lights: 0 };
}

/** Hours and how busy the streets are at each, 0–1: [hour, cars, people]. */
const BUSY: readonly [number, number, number][] = [
  [0, 0.25, 0.1],
  [5, 0.2, 0.08],
  [7.5, 1, 0.8],
  [9, 0.85, 1],
  [17, 0.9, 1],
  [18.5, 1, 0.9],
  [21, 0.6, 0.45],
  [24, 0.25, 0.1],
];

/** The share of cars and of people out at `hours`: quiet at night, busy by day. */
export function activityAt(hours: number): { cars: number; people: number } {
  const h = ((hours % 24) + 24) % 24;
  for (let i = 1; i < BUSY.length; i++) {
    const [h1, c1, p1] = BUSY[i]!;
    if (h > h1) continue;
    const [h0, c0, p0] = BUSY[i - 1]!;
    const f = (h - h0) / (h1 - h0);
    return { cars: c0 + (c1 - c0) * f, people: p0 + (p1 - p0) * f };
  }
  return { cars: 1, people: 1 };
}

/** Seconds of city life per hour of the day when the day runs by itself: a day in eight minutes. */
export const SECONDS_PER_HOUR = 20;
