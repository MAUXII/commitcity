/** File name of a saved picture of a city: `commitcity-<login>.png`. */
export function pictureName(owner: string): string {
  const safe = owner.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return `commitcity-${safe || "city"}.png`;
}
