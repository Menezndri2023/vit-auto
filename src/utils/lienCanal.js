// Liens de vitrine marqués par canal (audit commercial 1.3, 2026-12-06).
//
// Le loueur diffuse sa vitrine sur plusieurs canaux : fiche Google, hôtels et
// riads, WhatsApp, réseaux sociaux, QR imprimé. Les paramètres utm permettent
// à la mesure d'audience (utils/mesureAudience.js, qui ne conserve QUE ces
// paramètres) de dire quel canal amène réellement des visiteurs.
export const CANAUX_VITRINE = [
  { id: "google_business", libelle: "Fiche Google (Google Business)" },
  { id: "hotel",           libelle: "Hôtel, riad, réception" },
  { id: "whatsapp",        libelle: "WhatsApp (statut, groupes)" },
  { id: "instagram",       libelle: "Instagram" },
  { id: "facebook",        libelle: "Facebook" },
  { id: "site_web",        libelle: "Votre site web" },
];

/** Adresse de la vitrine marquée pour un canal. `campagne` : identifiant du loueur (slug). */
export function lienAvecCanal(base, canal, campagne) {
  if (!base || !canal) return base || "";
  const u = new URL(base);
  u.searchParams.set("utm_source", canal);
  u.searchParams.set("utm_medium", "vitrine");
  if (campagne) u.searchParams.set("utm_campaign", String(campagne));
  return u.toString();
}
