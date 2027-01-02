import type { Metadata } from "next";
import { Suspense } from "react";
import { citySummary, summaryLine } from "@/core/model";
import { getCityInput } from "@/data/github";
import { CityMessage } from "@/ui/city/CityMessage";
import { PublicCityView } from "@/ui/city/PublicCityView";
import { errorMessage } from "@/ui/city/errorMessage";
import { parseViewParams } from "@/ui/city/params";

type Params = Promise<{ login: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { login } = await params;
  const result = await getCityInput(login);
  const owner = result.ok ? result.input.owner : login;
  const title = `${owner} · CommitCity`;
  const description = result.ok
    ? `${owner}'s public GitHub repositories as an isometric pixel-art city: ${summaryLine(citySummary(result.input))}.`
    : `The public GitHub repositories of ${login}, as an isometric pixel-art city.`;
  // The preview image comes from opengraph-image.tsx next to this page.
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "CommitCity" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function UserCityPage(props: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<CityMessage title="Building the city…" />}>
      <UserCity {...props} />
    </Suspense>
  );
}

async function UserCity({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { login } = await params;
  const result = await getCityInput(login);
  if (!result.ok) {
    const message = errorMessage(login, result.error);
    return (
      <CityMessage
        title={message.title}
        retryHref={message.retry ? `/u/${encodeURIComponent(login)}` : undefined}
      >
        {message.body}
      </CityMessage>
    );
  }
  return <PublicCityView input={result.input} initial={parseViewParams(await searchParams)} />;
}
