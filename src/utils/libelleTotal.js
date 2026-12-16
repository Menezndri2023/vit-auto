// Libellé du total (audit 2026-12-16) : « Total réglé » s'affichait pour TOUTE
// réservation — annulée, refusée ou pas encore payée. VIT AUTO n'encaisse
// rien : le client règle le partenaire directement, et l'application ne sait
// pas s'il l'a fait. Le libellé dit donc ce qui est dû, et à qui.
export function libelleTotal(booking, isPiece = false) {
  if (booking.status === "cancelled") return "Montant (non dû — annulée)";
  if (booking.financingDecision === "refuse") return "Montant (non dû — demande refusée)";
  if (isPiece) return booking.status === "completed" ? "Total payé au livreur" : "Total à régler au livreur";
  if (booking.status === "completed") return "Total de la prestation";
  return "Total à régler au partenaire";
}

// Nombre de jours d'une location d'après ses dates (au moins 1), ou null.
export function joursEntre(debut, fin) {
  if (!debut || !fin) return null; // new Date(null) vaut le 01/01/1970
  const a = new Date(debut).getTime(), b = new Date(fin).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.max(1, Math.round((b - a) / 86400000));
}
