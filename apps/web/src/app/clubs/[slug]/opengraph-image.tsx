import { ImageResponse } from "next/og";
import { absoluteMedia, fetchLogoDataUri } from "../../site-logo";
import { fetchPublicClub } from "../../seo";

// Aperçu de partage d'un club (WhatsApp, Facebook, X…) : un club n'a qu'un petit logo, jamais de bannière.
export const alt = "Club esport — Miabe Esport";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data } = await fetchPublicClub(slug);
  const club = data?.club;
  const logoUrl = absoluteMedia(club?.logoUrl);
  const logo = logoUrl ? await fetchLogoDataUri(logoUrl) : null;
  const name = (club?.name || "Club esport").slice(0, 60);
  const facts = [
    club?.city ? { k: "VILLE", v: club.city } : null,
    data ? { k: "MEMBRES", v: String(data.stats.members) } : null,
    data ? { k: "TOURNOIS ORGANISÉS", v: String(data.stats.organized) } : null,
  ].filter(Boolean) as { k: string; v: string }[];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "56px 70px", background: "linear-gradient(135deg, #0B0B11 0%, #14141D 55%, #0E1A22 100%)", color: "#F4F5FB", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", gap: 10, fontSize: 28, fontWeight: 800, letterSpacing: 3 }}>
          <span style={{ color: "#8E8FA6" }}>Miabe</span>
          <span style={{ color: "#22C55E" }}>ESPORT</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 28, flex: 1 }}>
          {logo ? (
            <div style={{ display: "flex", width: 160, height: 160, borderRadius: 32, background: "#F4F5FB", alignItems: "center", justifyContent: "center", flex: "none" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={140} height={140} style={{ width: 140, height: 140, objectFit: "contain" }} alt="" />
            </div>
          ) : (
            <div style={{ display: "flex", width: 160, height: 160, borderRadius: 32, background: "linear-gradient(140deg,#22C55E,#EAB308)" }} />
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: "#22C55E", letterSpacing: 2, marginBottom: 10 }}>CLUB ESPORT · TOGO</div>
            <div style={{ display: "flex", fontSize: name.length > 30 ? 54 : 68, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1 }}>{name}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 22 }}>
          {facts.map((f) => (
            <div key={f.k} style={{ display: "flex", flexDirection: "column", background: "rgba(255,255,255,.05)", border: "1px solid #282838", borderRadius: 16, padding: "14px 22px" }}>
              <div style={{ display: "flex", fontSize: 18, letterSpacing: 2, color: "#8E8FA6", fontWeight: 700 }}>{f.k}</div>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 800, marginTop: 4 }}>{f.v.slice(0, 28)}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
