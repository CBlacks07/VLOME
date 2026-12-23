import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Spa from "../../Spa";
import SeoLinks from "../../SeoLinks";
import { SITE_URL, SEARCH_TERMS, fetchPublicClub } from "../../seo";
import { absoluteMedia } from "../../site-logo";

type Props = { params: Promise<{ slug: string }> };

function pageTitle(name: string, city: string | null) {
  return `${name}${city ? ` (${city})` : ""} — club esport au Togo | Miabe Esport`;
}

function pageDescription(name: string, city: string | null, members: number, organized: number) {
  const where = city ? `à ${city}, au Togo` : "au Togo";
  const bits = [
    members ? `${members} membre${members > 1 ? "s" : ""}` : "",
    organized ? `${organized} tournoi${organized > 1 ? "s" : ""} organisé${organized > 1 ? "s" : ""}` : "",
  ].filter(Boolean).join(", ");
  return `${name} : club esport ${where}. ${bits ? `${bits[0].toUpperCase()}${bits.slice(1)}. ` : ""}Classement, membres et tournois sur Miabe Esport.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { found, data } = await fetchPublicClub(slug);
  if (!found) return { title: "Club introuvable | Miabe Esport", robots: { index: false } };
  const title = data ? pageTitle(data.club.name, data.club.city) : "Club esport | Miabe Esport";
  const description = data ? pageDescription(data.club.name, data.club.city, data.stats.members, data.stats.organized) : "Club esport au Togo : membres, classement et tournois.";
  const url = `${SITE_URL}/clubs/${slug}`;
  const logo = absoluteMedia(data?.club.logoUrl);
  return {
    title,
    description,
    keywords: SEARCH_TERMS,
    alternates: { canonical: `/clubs/${slug}` },
    openGraph: { type: "website", siteName: "Miabe Esport", locale: "fr_FR", url, title, description, ...(logo ? { images: [{ url: logo }] } : {}) },
    twitter: { card: "summary_large_image", title, description, ...(logo ? { images: [logo] } : {}) },
  };
}

export default async function ClubPage({ params }: Props) {
  const { slug } = await params;
  const { found, data } = await fetchPublicClub(slug);
  if (!found) notFound();

  const jsonLd = data
    ? {
        "@context": "https://schema.org",
        "@type": "SportsTeam",
        name: data.club.name,
        description: pageDescription(data.club.name, data.club.city, data.stats.members, data.stats.organized),
        url: `${SITE_URL}/clubs/${slug}`,
        ...(absoluteMedia(data.club.logoUrl) ? { logo: absoluteMedia(data.club.logoUrl) } : {}),
        ...(data.club.website ? { sameAs: [data.club.website] } : {}),
        sport: "Esport",
        memberOf: { "@type": "SportsOrganization", name: "Miabe Esport", url: SITE_URL },
        location: { "@type": "Place", name: data.club.city || "Togo", address: { "@type": "PostalAddress", addressCountry: "TG" } },
      }
    : null;

  return (
    <>
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} /> : null}
      <Spa initialPage="club" initialClubSlug={slug} />
      <SeoLinks intro={data ? pageDescription(data.club.name, data.club.city, data.stats.members, data.stats.organized) : undefined} />
    </>
  );
}
