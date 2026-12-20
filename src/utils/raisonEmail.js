// Messages bruts de Resend (anglais, très longs) → une raison courte en
// français pour l'admin (20/12/2026). Le texte d'origine reste consultable.
export function raisonLisible(message) {
  const m = String(message || "");
  if (!m) return "—";
  if (/hard bounce/i.test(m)) return "Adresse inexistante ou refusée par le serveur du destinataire (rejet définitif).";
  if (/soft bounce|mailbox.*full|temporar/i.test(m)) return "Refus temporaire (boîte pleine ou serveur indisponible).";
  if (/complain|spam/i.test(m)) return "Le destinataire a signalé le message comme indésirable.";
  if (/suppress/i.test(m)) return "Adresse bloquée par Resend après des rejets précédents.";
  if (/invalid.*(to|address|email)/i.test(m)) return "Adresse e-mail mal formée.";
  if (/rate limit|too many/i.test(m)) return "Trop d'envois d'un coup : limite du fournisseur atteinte.";
  return m.length > 140 ? `${m.slice(0, 140)}…` : m;
}
