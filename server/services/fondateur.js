// ── Statut Partenaire Fondateur en cours ───────────────────────────────────
//
// Une seule définition, partagée par la commission (pricingEngine), les quotas
// d'annonces et les outils par plan : fondateur = dossier d'onboarding marqué
// `isFoundingPartner` ET signé (`commissions.lockedAt` posé) ET douze mois
// non écoulés. Un dossier sans date n'exempte de rien — c'était le défaut
// « réduction éternelle » corrigé le 2026-09-09, on ne le réintroduit nulle
// part.
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Subscription from "../models/Subscription.js";
import Vehicle from "../models/Vehicle.js";
import { getConfig } from "./pricingEngine.js";
import { planRank, PLAN_RANK } from "../constants/subscriptionPlans.js";

export async function fondateurActif(userId, now = new Date()) {
  const fin = await finOffreFondateur(userId);
  return !!fin && now.getTime() < fin.getTime();
}

// Date de fin de l'Offre Partenaire Fondateur (signature + durée configurée), ou null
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

// Comptes dont l'Offre Partenaire Fondateur est EN COURS (signée, douze mois non écoulés).
// Pour les classements calculés en lot (vitrine, catalogue), qui ne peuvent
// pas appeler fondateurActif compte par compte.
export async function idsFondateursActifs(now = new Date()) {
  const config = await getConfig();
  const dureeMs = (config.foundingPartner?.durationMonths ?? 12) * 30.4375 * 24 * 60 * 60 * 1000;
  const docs = await PartnerOnboarding.find({ isFoundingPartner: true, "commissions.lockedAt": { $gt: new Date(now.getTime() - dureeMs) } })
    .select("userId").lean();
  return docs.map((d) => String(d.userId)).filter(Boolean);
}

// Rang de classement recopié sur les annonces (Vehicle.ownerPlanRank /
// ownerPlanUntil). L'Offre Partenaire Fondateur comprend l'Espace Pro (exploitant,
// 2026-12-11) : un fondateur en cours est classé au moins comme un abonné Pro
// jusqu'à la fin de ses douze mois. `plan`/`endDate` = l'abonnement ACTIF
// (ou "free"/null). Le rang le plus haut l'emporte, avec sa propre échéance.
export async function rangDeClassement(userId, plan, endDate, now = new Date()) {
  const actif = plan && plan !== "free" && endDate && new Date(endDate) > now;
  const rangAbo = actif ? planRank(plan) : 0;
  const fin = await finOffreFondateur(userId);
  const fondateur = !!fin && now.getTime() < fin.getTime();
  if (!fondateur || rangAbo > PLAN_RANK.business) {
    return { ownerPlanRank: rangAbo, ownerPlanUntil: actif ? new Date(endDate) : null };
  }
  const until = rangAbo === PLAN_RANK.business && new Date(endDate) > fin ? new Date(endDate) : fin;
  return { ownerPlanRank: PLAN_RANK.business, ownerPlanUntil: until };
}

// À la signature de l'accord : recopie tout de suite le rang Pro sur les
// annonces déjà publiées (sinon il n'apparaîtrait qu'au prochain changement
// d'abonnement). Jamais bloquant pour la signature.
export async function synchroniserRangAnnonces(userId, now = new Date()) {
  const sub = await Subscription.findOne({ vendor: userId }).select("plan planDetails").lean();
  const actif = sub?.planDetails?.isActive ? sub : null;
  const rang = await rangDeClassement(userId, actif?.plan || "free", actif?.planDetails?.endDate || null, now);
  await Vehicle.updateMany({ owner: userId }, { $set: rang });
  return rang;
}
