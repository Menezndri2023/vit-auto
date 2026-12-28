// Affichage traduit du parcours « vente par demande d'essai » (28/12/2026).
// Les libellés français de constants/salesLeads.js restent la valeur de repli.
import { SALE_LEAD_LABELS, PARTNER_LEAD_FILTERS, SLOT_LABELS, HISTORY_LABELS } from "../constants/salesLeads";
import { libelleOu } from "./localeLangue";

export const statutLead = (t, statut) => libelleOu(t, `ve.statut.${statut}`, SALE_LEAD_LABELS[statut] || statut);
export const filtreLead = (t, cle) => libelleOu(t, `ve.filtre.${cle}`, PARTNER_LEAD_FILTERS.find((f) => f.key === cle)?.label || cle);
export const creneauLead = (t, creneau) => libelleOu(t, `ve.creneau.${creneau}`, SLOT_LABELS[creneau] || "");
export const historiqueLead = (t, action) => libelleOu(t, `ve.hist.${action}`, HISTORY_LABELS[action] || action);

// Même découpage que fmtResponseTime : minutes, puis heures (moins de 48 h), puis jours.
export function dureeReponse(t, ms) {
  if (!Number.isFinite(ms)) return "—";
  const min = Math.round(ms / 60000);
  if (min < 60) return t("ve.duree.min", { n: min });
  const h = Math.floor(min / 60);
  return h < 48 ? t("ve.duree.h", { h, m: String(min % 60).padStart(2, "0") }) : t("ve.duree.j", { n: Math.round(h / 24) });
}
