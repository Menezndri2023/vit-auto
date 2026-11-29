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
