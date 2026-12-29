import { localeDe } from "./localeLangue";

const fmtDateHeure = (d, lang) => (d ? new Date(d).toLocaleString(localeDe(lang), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const FR = {
  "lit.ech.nonDefinie": "échéance non définie",
  "lit.ech.avant": "avant le {date}",
  "lit.ech.depasse": "{base} — délai dépassé",
  "lit.ech.relance": "{base} — délai dépassé, relance envoyée le {date}",
};
// Échéance de réponse (72 h pour les réservations et la logistique, 2026-12-13).
// t et lang facultatifs : sans eux, le texte français d'origine.
export function texteEcheance(litige, maintenant = new Date(), t = null, lang = "fr") {
  const tr = (cle, p = {}) => {
    const v = t ? t(cle, p) : cle;
    return v !== cle ? v : FR[cle].replace(/\{(\w+)\}/g, (_, n) => p[n] ?? "");
  };
  if (!litige.echeanceReponse) return tr("lit.ech.nonDefinie");
  const base = tr("lit.ech.avant", { date: fmtDateHeure(litige.echeanceReponse, lang) });
  if (litige.etat === "closed" || new Date(litige.echeanceReponse) > maintenant) return base;
  return litige.relanceEnvoyeeLe ? tr("lit.ech.relance", { base, date: fmtDateHeure(litige.relanceEnvoyeeLe, lang) }) : tr("lit.ech.depasse", { base });
}
