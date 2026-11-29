// Contrôle VIT AUTO (2026-11-29) : avant la confirmation d'une réservation,
// les coordonnées écrites dans la messagerie (téléphone, e-mail, lien
// WhatsApp/Telegram) sont masquées. Après confirmation, client et partenaire
// échangent librement : ils doivent se retrouver pour la remise.
const MOTIFS = [
  { re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },                                      // e-mail
  { re: /(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|t\.me|telegram\.me)\/\S*/gi }, // liens de messagerie
  { re: /(?:\+|00)?\d[\d\s.\-()]{7,}\d/g, minChiffres: 8 },                      // téléphone
];
export const MASQUE = "[coordonnées masquées]";

export function masquerCoordonnees(texte) {
  let n = 0;
  let sortie = String(texte || "");
  for (const { re, minChiffres = 0 } of MOTIFS) {
    sortie = sortie.replace(re, (x) => {
      // Une date, une heure ou un prix courts ne sont pas un numéro.
      if (minChiffres && (x.match(/\d/g) || []).length < minChiffres) return x;
      n += 1;
      return MASQUE;
    });
  }
  return { texte: sortie, masques: n };
}

// Statuts où l'échange de coordonnées reste masqué : demande pas encore
// acceptée, ou annulée.
export const STATUTS_MASQUES = ["pending", "cancelled"];

// Même règle pour les fiches de réservation (audit 2026-11-30) : tant que la
// demande n'est pas acceptée, le partenaire ne reçoit ni le téléphone ni
// l'e-mail du client, et le client ne reçoit pas le numéro du partenaire.
// Le nom, les documents de location et la vérification d'identité restent
// visibles : le partenaire en a besoin pour accepter. `pour` vaut
// "partenaire" ou "client" ; l'administrateur n'appelle pas cette fonction.
export function masquerContactsReservation(doc, pour) {
  if (!doc || !STATUTS_MASQUES.includes(doc.status)) return doc;
  const sansContact = (o, champs) => {
    // Référence non peuplée (ObjectId) ou objet sans coordonnées : intact.
    if (!o || typeof o !== "object" || !champs.some((c) => c in o)) return o;
    const copie = { ...o };
    for (const c of champs) if (c in copie) copie[c] = null;
    return copie;
  };
  if (pour === "partenaire") {
    doc.client = sansContact(doc.client, ["email", "phone"]);
    doc.clientInfo = sansContact(doc.clientInfo, ["email", "phone", "whatsapp", "telephone"]);
  } else if (pour === "client") {
    doc.vehicle = sansContact(doc.vehicle, ["contactTel"]);
    doc.driver = sansContact(doc.driver, ["phone"]);
  }
  doc.contactsMasques = true;
  return doc;
}
