// ── Montants des annonces : AUCUN plafond, AUCUN seuil ─────────────────────
//
// Décision de l'exploitant (2026-09-17) : un partenaire choisit librement son
// tarif et sa caution, pour tous les services (location, vente, chauffeur,
// activités, pièces, export). Les plafonds « d'absurdité » ajoutés le
// 2026-09-10 (2 000 USD/jour, 5 M USD à la vente, 200 000 USD de caution)
// refusaient des publications réelles avec « dépasse la limite ».
//
// Décision de l'exploitant (2026-12-06) : « supprime tous les seuils de
// service, c'est une décision du partenaire ». Les avertissements « montant
// très élevé » du moteur de validation (au-delà de 1 000/jour ou 500 000 à la
// vente, en équivalent USD) et l'exclusion de la vitrine qu'ils entraînaient
// sont retirés. Seul un prix nul ou absent reste relevé.
//
// Le marqueur est conservé pour la migration qui retire ces avertissements
// des annonces existantes (server.js, « retrait-seuils-montant-2026-12-06 »).
export const MARQUEUR_MONTANT_DOUTEUX = "[MONTANT]";
