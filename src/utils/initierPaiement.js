// Lancement d'un paiement en ligne (paiement, lots 1 et 3 — 2026-11-28).
//
// Si le moyen choisi règle dans une autre devise que celle de l'annonce, le
// serveur refuse (409 CONVERSION_A_ACCEPTER) et renvoie le devis : montant
// converti, devise de règlement, taux et source, frais éventuels. Le client
// doit l'accepter explicitement avant toute redirection — jamais de
// conversion silencieuse (décision Q4).
export function messageConversion(data) {
  const r = data?.devis?.reglement || {};
  const lignes = [data?.message || "Ce moyen de paiement règle dans une autre devise."];
  const base = data?.devis?.deviseMontant || "USD";
  if (r.taux) lignes.push(`Taux appliqué : ${Math.round(r.taux * 10000) / 10000} ${r.devise} pour 1 ${base} (${r.source || "taux VIT AUTO"}).`);
  if (r.fraisConversion) lignes.push(r.fraisConversion);
  lignes.push("Confirmez-vous ce montant ?");
  return lignes.join("\n\n");
}

/**
 * @param {{ headers: object, body: object, confirmer?: (message: string) => boolean }} p
 * @returns {Promise<{ ok: boolean, data: object, annule?: boolean }>}
 */
export async function initierPaiement({ headers, body, confirmer = (m) => window.confirm(m) }) {
  const envoyer = (b) => fetch("/api/payments/initiate", { method: "POST", headers, body: JSON.stringify(b) });
  let res = await envoyer(body);
  let data = await res.json().catch(() => ({}));
  if (res.status === 409 && data.code === "CONVERSION_A_ACCEPTER" && data.devis?.reglement) {
    if (!confirmer(messageConversion(data))) return { ok: false, data, annule: true };
    const { montant, devise } = data.devis.reglement;
    res = await envoyer({ ...body, accepteConversion: true, montantAccepte: montant, deviseAcceptee: devise });
    data = await res.json().catch(() => ({}));
  }
  return { ok: res.ok && !!data.checkoutUrl, data };
}
