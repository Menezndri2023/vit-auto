const fmtDateHeure = (d) => (d ? new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
// Échéance de réponse (72 h pour les réservations et la logistique, 2026-12-13).
export function texteEcheance(litige, maintenant = new Date()) {
  if (!litige.echeanceReponse) return "échéance non définie";
  const base = `avant le ${fmtDateHeure(litige.echeanceReponse)}`;
  if (litige.etat === "closed" || new Date(litige.echeanceReponse) > maintenant) return base;
  return litige.relanceEnvoyeeLe ? `${base} — délai dépassé, relance envoyée le ${fmtDateHeure(litige.relanceEnvoyeeLe)}` : `${base} — délai dépassé`;
}
