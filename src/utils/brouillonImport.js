// Import de flotte → formulaire de publication pré-rempli (lot I1, 31/12/2026).
//
// Une ligne refusée à l'import (type d'annonce absent, par exemple) garde ce
// que le fichier contenait (`brouillon`, renvoyé par l'API). On l'écrit dans
// le brouillon automatique du formulaire de publication (VendorSubmit.jsx,
// même clé et même format), qui le restaure à l'ouverture : le partenaire n'a
// plus qu'à choisir le type, vérifier et ajouter ses photos.

export const cleBrouillonPublication = (userId) => `vit_vendor_draft_v1_${userId || "anon"}`;

// Un brouillon de publication est-il déjà en cours (il serait remplacé) ?
export function brouillonEnCours(userId) {
  try { return !!localStorage.getItem(cleBrouillonPublication(userId)); } catch { return false; }
}

const texte = (v) => (v === undefined || v === null ? undefined : String(v));

export function ecrireBrouillonPublication(userId, brouillon) {
  if (!userId || !brouillon || typeof brouillon !== "object") return false;
  const vehicle = { ...brouillon };
  const d = {
    formatSaisie: 2, // montants dans la devise tapée, comme le formulaire
    formatEtapes: 3,
    step: 1,
    vehicle,
    ...(brouillon.pricePerDay !== undefined ? { priceEntryPerDay: texte(brouillon.pricePerDay) } : {}),
    ...(brouillon.priceForSale !== undefined ? { priceEntryForSale: texte(brouillon.priceForSale) } : {}),
    ...(brouillon.caution !== undefined ? { cautionEntry: texte(brouillon.caution) } : {}),
  };
  try {
    localStorage.setItem(cleBrouillonPublication(userId), JSON.stringify(d));
    return true;
  } catch { return false; }
}

// ── Activités de loisirs (lot I2, 31/12/2026) ───────────────────────────────
// Le formulaire d'activité n'a pas de brouillon automatique : la ligne à
// compléter est déposée sous une clé à part, lue UNE fois à l'ouverture du
// formulaire puis effacée.
export const clePrefillActivite = (userId) => `vit_activity_prefill_v1_${userId || "anon"}`;

export function ecrirePrefillActivite(userId, brouillon) {
  if (!userId || !brouillon || typeof brouillon !== "object") return false;
  try { localStorage.setItem(clePrefillActivite(userId), JSON.stringify(brouillon)); return true; } catch { return false; }
}

export function lirePrefillActivite(userId) {
  if (!userId) return null;
  try {
    const cle = clePrefillActivite(userId);
    const brut = localStorage.getItem(cle);
    if (!brut) return null;
    localStorage.removeItem(cle);
    const d = JSON.parse(brut);
    return d && typeof d === "object" ? d : null;
  } catch { return null; }
}
