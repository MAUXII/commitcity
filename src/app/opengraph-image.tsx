import { OG_SIZE, homeCard } from "./_og/card";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "CommitCity: your GitHub repositories as an isometric pixel-art city";

export default function Image() {
  return homeCard();
}
