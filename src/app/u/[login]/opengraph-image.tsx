import { cacheLife, cacheTag } from "next/cache";
import { citySummary, previewLine } from "@/core/model";
import { cityTag, getCityInput } from "@/data/github";
import { OG_SIZE, cityCard, homeCard } from "../../_og/card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "This GitHub account's public repositories as an isometric pixel-art city";

/** The link preview of a city: that account's own city, its login and its numbers. */
export default async function Image({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return new Response(await card(login.toLowerCase()), {
    headers: { "Content-Type": contentType },
  });
}

/** The PNG, cached with the city's data so crawlers do not draw it again. */
async function card(login: string): Promise<Uint8Array<ArrayBuffer>> {
  "use cache: remote";
  cacheTag(cityTag(login));
  const result = await getCityInput(login);
  if (!result.ok) {
    cacheLife("hours");
    return bytes(await homeCard());
  }
  cacheLife("days");
  const { input } = result;
  return bytes(
    await cityCard(input, { title: input.owner, line: previewLine(citySummary(input)) }),
  );
}

async function bytes(response: Response): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await response.arrayBuffer());
}
