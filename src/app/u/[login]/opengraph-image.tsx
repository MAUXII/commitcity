import { archetypeOf } from "@/core/generation/geography";
import { citySummary, summaryLine } from "@/core/model";
import { getCityInput } from "@/data/github";
import { OG_SIZE, cityCard, homeCard } from "../../_og/card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "A CommitCity town: an isometric pixel-art city made from GitHub repositories";

/**
 * The link preview of a city: a town on the same kind of land as this
 * account's (coast, river, hills…), its name, and its numbers.
 */
export default async function Image({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  const result = await getCityInput(login);
  if (!result.ok) return homeCard();
  const { owner } = result.input;
  return cityCard({
    archetype: archetypeOf(owner),
    title: owner,
    line: summaryLine(citySummary(result.input)),
  });
}
