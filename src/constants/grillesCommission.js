// Grilles de commission affichées tant que GET /api/pricing/config n'a pas
// répondu (page Tarifs, page Partenaires). Miroir EXACT de
// server/config/defaultPricingConfig.js → commissions — vérifié par
// server/tests/grillesCommissionMiroir.test.js.
//
// `standard` : fondateurs (Offre Partenaire Fondateur) et abonnés à l'Espace Pro.
// `gratuit`  : Espace Gratuit — dès l'inscription pour les comptes créés depuis
//              `gratuitDepuis`, à partir de `gratuitAnciensDepuis` pour les autres.
export const GRILLES_COMMISSION_REPLI = {
  standard: { vente: 0.02, location: 0.10, chauffeur: 0.10, import_export: 0.03, leasing: 0.05, activite: 0.10, piece: 0.05, piece_import: 0.05 },
  premium:  { vente: 0.02, location: 0.10, chauffeur: 0.10, import_export: 0.03, leasing: 0.05, activite: 0.10, piece: 0.05, piece_import: 0.05 },
  gratuit:  { vente: 0.03, location: 0.15, chauffeur: 0.15, import_export: 0.05, leasing: 0.07, activite: 0.15, piece: 0.07, piece_import: 0.07 },
  gratuitDepuis: "2026-12-26T00:00:00Z",
  gratuitAnciensDepuis: "2027-07-01T00:00:00Z",
};

/** 0.1 → « 10 % » (français : espace insécable avant %). */
export const pourcent = (t) => `${(Math.round(t * 1000) / 10).toLocaleString("fr-FR")} %`;
