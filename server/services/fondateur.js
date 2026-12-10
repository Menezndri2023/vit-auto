// ── Statut Partenaire Fondateur en cours ───────────────────────────────────
//
// Une seule définition, partagée par la commission (pricingEngine), les quotas
// d'annonces et les outils par plan : fondateur = dossier d'onboarding marqué
// `isFoundingPartner` ET signé (`commissions.lockedAt` posé) ET douze mois
// non écoulés. Un dossier sans date n'exempte de rien — c'était le défaut
// « réduction éternelle » corrigé le 2026-09-09, on ne le réintroduit nulle
// part.
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import { getConfig } from "./pricingEngine.js";

export async function fondateurActif(userId, now = new Date()) {
  const fin = await finOffreFondateur(userId);
  return !!fin && now.getTime() < fin.getTime();
}

// Date de fin de l'offre fondateur (signature + durée configurée), ou null
// sans dossier fondateur signé. Affichée dans l'espace partenaire (« outils
// Pro offerts jusqu'au … », lot C du 2026-12-10) — même calcul que
// fondateurActif, qui s'appuie dessus.
export async function finOffreFondateur(userId) {
  if (!userId) return null;
  const fp = await PartnerOnboarding.findOne({ userId, isFoundingPartner: true })
    .select("commissions.lockedAt").lean();
  const lockedAt = fp?.commissions?.lockedAt;
  if (!lockedAt) return null;
  const config = await getConfig();
  const dureeMs = (config.foundingPartner?.durationMonths ?? 12) * 30.4375 * 24 * 60 * 60 * 1000;
  return new Date(new Date(lockedAt).getTime() + dureeMs);
}
