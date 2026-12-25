// Pour les tests qui vérifient la grille STANDARD (fondateurs et abonnés) ou
// un parcours dont le taux n'est pas le sujet : depuis le 26/12/2026, un compte
// créé pendant le test, sans offre ni abonnement, paie la grille de l'Espace
// Gratuit (exploitant 23/12/2026). Ce helper repousse les deux dates d'effet de
// la grille gratuit pendant le fichier — valeurs par défaut (repli sans document
// et valeurs par défaut du modèle, qui les lisent). Les tests de la grille
// gratuit elle-même (formules2026, preavisGrilleGratuite) n'en dépendent pas.
import { beforeAll, afterAll } from "vitest";
import { DEFAULT_PRICING_CONFIG } from "../../config/defaultPricingConfig.js";

const LOIN = "2099-01-01T00:00:00Z";

export function sansGrilleGratuite() {
  const c = DEFAULT_PRICING_CONFIG.commissions;
  const avant = { gratuitDepuis: c.gratuitDepuis, gratuitAnciensDepuis: c.gratuitAnciensDepuis };
  beforeAll(() => {
    c.gratuitDepuis = LOIN;
    c.gratuitAnciensDepuis = LOIN;
  });
  afterAll(() => Object.assign(c, avant));
}
