// Mises en avant — référentiel unique (exploitant, 01/01/2027, lot F3a).
//
// Deux niveaux, trois durées, un pack :
//   - « À la une » : tête de la catégorie du métier (résultats de location ou
//     de vente, bandeau « Chauffeurs recommandés », « Sélection export »,
//     « Pièces à la une », liste des loisirs) ;
//   - « Accueil » : emplacements de la page d'accueil, places limitées. Seuls
//     les métiers qui ont un emplacement sur l'accueil le proposent (véhicules
//     et loisirs) : on ne vend jamais une place qui n'existe pas.
//   - pack de 5 « À la une » de 7 jours, utilisables sur n'importe quelle
//     annonce du partenaire, sans date limite.
// Les emplacements d'un métier ne montrent que des annonces de ce métier :
// jamais un chauffeur dans la sélection export, ni une pièce chez les loueurs.
//
// Anciens paliers (24h, 7d, 30d, international) : plus commandables ; ceux
// déjà achetés vont à leur terme (mêmes effets qu'avant).

export const PALIERS_UNE     = ["une_7", "une_15", "une_30"];
export const PALIERS_ACCUEIL = ["accueil_7", "accueil_15", "accueil_30"];
export const PALIERS_MISE_EN_AVANT = [...PALIERS_UNE, ...PALIERS_ACCUEIL];
export const PACK_UNE = "pack_une_5";
export const CREDITS_PACK_UNE = 5;
export const ANCIENS_PALIERS = ["24h", "7d", "30d", "international"];
/** Tous les paliers connus (grille de prix, schéma des commandes). */
export const TOUS_PALIERS_BOOST = [...ANCIENS_PALIERS, ...PALIERS_MISE_EN_AVANT, PACK_UNE];
/** Paliers qu'un partenaire peut commander aujourd'hui. */
export const PALIERS_COMMANDABLES = [...PALIERS_MISE_EN_AVANT, PACK_UNE];

const JOUR = 24 * 60 * 60 * 1000;
export const DUREE_BOOST_MS = {
  "24h": JOUR, "7d": 7 * JOUR, "30d": 30 * JOUR, international: 30 * JOUR,
  une_7: 7 * JOUR, une_15: 15 * JOUR, une_30: 30 * JOUR,
  accueil_7: 7 * JOUR, accueil_15: 15 * JOUR, accueil_30: 30 * JOUR,
};

// Poids dans le tri : à validité égale, « Accueil » passe devant « À la une ».
export const POIDS_BOOST = {
  "24h": 1, "7d": 2, "30d": 3, international: 4,
  une_7: 2, une_15: 2, une_30: 2,
  accueil_7: 3, accueil_15: 3, accueil_30: 3,
};

/** « une » | « accueil » | null (ancien palier : vaut pour les deux, comme avant). */
export const niveauDuPalier = (tier) =>
  PALIERS_UNE.includes(tier) ? "une" : PALIERS_ACCUEIL.includes(tier) ? "accueil" : null;

/** Palier offert par la formule pour un niveau donné. */
export const PALIER_INCLUS = { une: "une_7", accueil: "accueil_7" };

// Mises en avant « Accueil » incluses chaque mois (les « À la une » incluses
// restent PLAN_INCLUDED_BOOSTS : Pro et Fondateur 4, Premium 10).
export const PLAN_INCLUDED_ACCUEIL = { free: 0, individuel_plus: 0, business: 0, exportateur: 2 };
export const includedAccueil = (plan) => PLAN_INCLUDED_ACCUEIL[plan] ?? 0;

// Cibles : une mise en avant porte sur UNE annonce d'un métier.
export const CIBLES_BOOST = ["vehicule", "chauffeur", "activite", "piece", "annonce_ie"];
/** Métiers qui ont un emplacement sur la page d'accueil. */
export const CIBLES_ACCUEIL = ["vehicule", "activite"];

// Places par emplacement et par pays (lot F3b, 02/01/2027) : une place vendue
// doit se voir. « À la une » = tête du catalogue du métier ; « Accueil » =
// emplacements de la page d'accueil, calés sur ce qu'elle montre chaque jour
// (carrousel 3 + « À la une » 4 véhicules, rangée loisirs 3 — au plus la
// moitié de chaque rangée, voir spotlightEngine.PART_MAX_BOOSTS). Emplacement
// complet : commande refusée avec la prochaine date libre.
export const PLACES_MISE_EN_AVANT = {
  une:     { vehicule: 12, chauffeur: 6, activite: 6, piece: 8, annonce_ie: 6 },
  accueil: { vehicule: 6, activite: 3 },
};
export const placesDe = (niveau, cible) => PLACES_MISE_EN_AVANT[niveau]?.[cible] ?? 0;

// Rotation équitable entre annonces mises en avant d'un même niveau : l'ordre
// change chaque heure, aucune ne garde la première place.
export const PERIODE_ROTATION_MS = 60 * 60 * 1000;

// Prix de départ des grilles (modifiables dans Admin › Configuration).
export const PRIX_DEPART_MISE_EN_AVANT = {
  MA: { une_7: 49, une_15: 89, une_30: 149, accueil_7: 99, accueil_15: 179, accueil_30: 299, pack_une_5: 199 },
  FR: { une_7: 5, une_15: 9, une_30: 15, accueil_7: 10, accueil_15: 18, accueil_30: 29, pack_une_5: 20 },
  CI: { une_7: 3000, une_15: 5500, une_30: 9000, accueil_7: 6000, accueil_15: 11000, accueil_30: 18000, pack_une_5: 12000 },
};

export const LIBELLES_PALIER = {
  "24h": "24 heures", "7d": "7 jours", "30d": "30 jours", international: "internationale",
  une_7: "« À la une » 7 jours", une_15: "« À la une » 15 jours", une_30: "« À la une » 30 jours",
  accueil_7: "« Accueil » 7 jours", accueil_15: "« Accueil » 15 jours", accueil_30: "« Accueil » 30 jours",
  pack_une_5: "pack de 5 « À la une » 7 jours",
};

// Champs portés par chaque annonce mise en avant (véhicule, chauffeur,
// activité, pièce, annonce import-export). Lus à la volée : un boost échu
// cesse de peser sans tâche planifiée (comme Vehicle.sponsoredUntil).
export const CHAMPS_MISE_EN_AVANT = {
  sponsoredUntil: { type: Date,   default: null },
  boostLevel:     { type: Number, default: 0 },
  // « une » | « accueil » | null (ancien palier).
  boostNiveau:    { type: String, enum: ["une", "accueil", null], default: null },
  // Affichages en place sponsorisée (lot F3b) : cumul, relevé au début et à
  // la fin de chaque mise en avant pour son bilan.
  affichagesSponsorises: { type: Number, default: 0 },
};
