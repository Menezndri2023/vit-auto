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

// ── Profils chauffeurs (lot I4, 01/01/2027) ─────────────────────────────────
// Même brouillon automatique que le véhicule (formulaire /vendor) : type
// « chauffeur », état `driver` et montants tapés, renvoyés par l'API.
export function ecrireBrouillonChauffeur(userId, brouillon) {
  if (!userId || !brouillon || typeof brouillon !== "object" || !brouillon.driver || typeof brouillon.driver !== "object") return false;
  const d = {
    formatSaisie: 2,
    formatEtapes: 3,
    step: 1,
    adType: "chauffeur",
    driver: { ...brouillon.driver },
    tarifEntry: texte(brouillon.tarifEntry) ?? "",
    tarifDemiJourneeEntry: texte(brouillon.tarifDemiJourneeEntry) ?? "",
    tarifHeureEntry: texte(brouillon.tarifHeureEntry) ?? "",
    tarifMoisEntry: texte(brouillon.tarifMoisEntry) ?? "",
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
// Même principe pour la pièce détachée (PartSubmit) et l'annonce export
// (ListingForm, ouvert depuis Publier › Import/Export) — lot I3, 31/12/2026.
const GENRES_PREFILL = { activite: "activity", piece: "piece", export: "ie" };
export const clePrefill = (genre, userId) => `vit_${GENRES_PREFILL[genre] || genre}_prefill_v1_${userId || "anon"}`;

export function ecrirePrefill(genre, userId, brouillon) {
  if (!userId || !brouillon || typeof brouillon !== "object") return false;
  try { localStorage.setItem(clePrefill(genre, userId), JSON.stringify(brouillon)); return true; } catch { return false; }
}

export function lirePrefill(genre, userId) {
  if (!userId) return null;
  try {
    const cle = clePrefill(genre, userId);
    const brut = localStorage.getItem(cle);
    if (!brut) return null;
    localStorage.removeItem(cle);
    const d = JSON.parse(brut);
    return d && typeof d === "object" ? d : null;
  } catch { return null; }
}

export const clePrefillActivite = (userId) => clePrefill("activite", userId);
export const ecrirePrefillActivite = (userId, brouillon) => ecrirePrefill("activite", userId, brouillon);
export const lirePrefillActivite = (userId) => lirePrefill("activite", userId);
