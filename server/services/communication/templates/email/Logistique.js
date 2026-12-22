import { baseEmail, BRAND } from "../shared/base.js";
import { btn, heroSection, greeting, signature, infoBox, escapeHtml } from "../shared/components.js";

// VIT AUTO Logistique (2026-10-28) — un seul modèle pour les étapes d'un
// dossier (demande reçue, devis, acceptation, étapes de transport,
// enlèvement). Tout texte venant d'un utilisateur (villes, notes, raison
// sociale) est échappé. Rappel systématique : mise en relation gratuite.
// Boutons d'action (22/12/2026) : « Envoyer un devis » (espace prestataire) et
// « Décliner » (lien signé → page de confirmation, services/reponseParEmail.js).
// Seuls les liens du site sont rendus.
function boutonsAction(boutons) {
  const surs = boutons.filter((b) => b?.libelle && typeof b.url === "string" && b.url.startsWith(`${BRAND.baseUrl}/`));
  if (!surs.length) return "";
  return `<div>${surs.map((b) => btn(escapeHtml(b.libelle), b.url, b.style === "principal" ? "primary" : "dark")).join("")}</div>
    <p style="font-size:12px;color:${BRAND.muted};margin:0 0 16px">« Décliner » ouvre une page où vous confirmez votre réponse.</p>`;
}

export function logistiqueNotificationTemplate({ firstName, titre, message, lien, country, boutons } = {}) {
  const url = lien ? `${BRAND.baseUrl}${lien}` : `${BRAND.baseUrl}/logistique`;
  const body = `
    ${heroSection(escapeHtml(titre || "VIT AUTO Logistique"), "VIT AUTO Logistique", "📦")}
    ${greeting(escapeHtml(firstName || ""))}
    <p style="font-size:14px;color:${BRAND.muted};line-height:1.7;margin:0 0 20px">${escapeHtml(message || "")}</p>
    ${boutons?.length ? boutonsAction(boutons) : btn("Ouvrir le dossier", url, "primary")}
    ${infoBox("Mise en relation gratuite : VIT AUTO ne prélève aucune commission ni aucun frais sur le transport. Le prix se règle directement avec le prestataire retenu.", "info")}
    ${signature("L'équipe VIT AUTO Logistique")}
  `;
  // baseEmail insère titre et aperçu tels quels : on les échappe ici.
  return baseEmail({ title: escapeHtml(titre || "VIT AUTO Logistique"), preheader: escapeHtml(message || ""), body, country });
}
