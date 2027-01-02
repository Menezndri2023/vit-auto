import logger from "../utils/logger.js";
import Subscription from "../models/Subscription.js";
import { includedBoosts, INCLUDED_BOOST_MARK, DUREES_ABONNEMENT, moisFactures } from "../constants/subscriptionPlans.js";
import {
  inscrireAuRegistre, commandesAFacturer, suspendueImpaye,
  libelleAbonnement, libelleMiseEnAvant, moisDeFacturation, echeanceDeFacturation,
} from "../services/finance/facturationFormules.js";
import { rangDeClassement, fondateurActif, finOffreFondateur } from "../services/fondateur.js";
import { RAPPEL_FONDATEUR_JOURS } from "../services/rappelsFormules.js";
import { LIBELLE_PLAN } from "../constants/planFeatures.js";
import { PAYMENTS_ENABLED, PAYMENTS_DISABLED_MESSAGE } from "../config/featureFlags.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import Notification from "../models/Notification.js";
import Booking from "../models/Booking.js";
import Favorite from "../models/Favorite.js";
// Définition unique de « abonnement actif », partagée avec les paliers
// (support prioritaire, équipe, API) : deux copies finiraient par diverger.
import { planActifDe as planActif, planEffectif, planOuvre, messageRefus, verdictsOutils } from "../services/planAccess.js";
import { invokeController } from "../utils/invokeController.js";
import { accorderEssai, recompenserParrain, consommerCreditParrainage, DUREE_ESSAI_JOURS } from "../services/subscriptionRewards.js";
import { csvRow } from "../utils/csv.js";
import { referenceCommande } from "../services/finance/reglementsVitAuto.js";

// Méthodes qui déclencheraient un ENCAISSEMENT réel. Elles seules dépendent
// d'une passerelle branchée.
//
// « support » n'en fait pas partie, et c'est tout l'objet de cette distinction :
// demander un plan ne prend pas d'argent, cela enregistre une intention qu'un
// administrateur confirme ensuite à la main. Refuser cette demande revenait à
// fermer la seule voie ouverte — celle que l'interface annonce au partenaire.
const METHODES_ENCAISSANTES = ["card", "stripe", "paypal", "orange_money", "wave", "mobile_money", "cash"];
const encaisse = (methode) => METHODES_ENCAISSANTES.includes(String(methode || "").toLowerCase());
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import {
  PALIERS_COMMANDABLES, DUREE_BOOST_MS, PACK_UNE, CREDITS_PACK_UNE,
  CIBLES_BOOST, CIBLES_ACCUEIL, PALIER_INCLUS, LIBELLES_PALIER, niveauDuPalier, includedAccueil,
} from "../constants/miseEnAvant.js";
import { annonceDuPartenaire, appliquerSurAnnonce, retirerDeAnnonce, estSponsorise, disponibilite, paysDeAnnonce, bilansDuPartenaire } from "../services/miseEnAvant.js";
import { getSubscriptionOffer, getBoostOffer, applyDiscountCode, redeemDiscountCodeByCode, commissionsDuPartenaire } from "../services/pricingEngine.js";
import { formaterMontant } from "../utils/montantLocal.js";
import { isMalformedObjectId } from "../utils/objectId.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { deviseDesPrix } from "../utils/prixAnnonce.js";

// Tarif annuel : mois facturés pour 12 mois d'abonnement (« 2 mois offerts »,
// exploitant 2026-12-17). Même valeur côté site : src/constants/planFeatures.js.
// Table complète des durées (1, 6, 12 mois) : constants/subscriptionPlans.js.
export const MOIS_FACTURES_PAR_AN = moisFactures(12);

// Formules en vente (2026-12-11) : Pro (`business`) et Premium (`exportateur`).
// `individuel_plus` (ancien Essentiel) n'est plus vendu ni offert à l'essai ;
// un abonnement existant reste reconnu (rang du Pro) jusqu'à son terme.
const PLAN_TIERS  = ["business", "exportateur"];

// Pays du partenaire (exploitant, 2026-12-03) : abonnements et mises en avant
// y sont commandés au prix FIXE de la grille de ce pays, dans sa devise —
// aucune conversion (pricingEngine.grilleDuPays). Sans pays : le Maroc.
async function paysDuPartenaire(user) {
  let pays = user?.country;
  const id = user?._id || user?.id;
  if (pays === undefined && id) pays = (await User.findById(id).select("country").lean().catch(() => null))?.country;
  return String(pays || "MA").toUpperCase();
}
// Paliers, poids et durées des mises en avant : constants/miseEnAvant.js
// (lot F3a, 01/01/2027). BOOST_TIERS = paliers commandables aujourd'hui.
const BOOST_TIERS = PALIERS_COMMANDABLES;
const BOOST_DURATION_MS = DUREE_BOOST_MS;

// Récupère ou crée l'abonnement du vendeur connecté
export const getMySubscription = async (req, res) => {
  try {
    let sub = await Subscription.findOne({ vendor: req.user.id });
    if (!sub) {
      sub = await Subscription.create({ vendor: req.user.id, plan: "free" });
    }
    // Prix dans la devise du partenaire : { montant, devise } par palier.
    const pays = await paysDuPartenaire(req.user);
    const pricing = {};
    for (const tier of PLAN_TIERS) pricing[tier] = await getSubscriptionOffer(tier, pays);
    const boostPricing = {};
    for (const tier of BOOST_TIERS) boostPricing[tier] = await getBoostOffer(tier, pays);

    // Le quota de mises en avant incluses est ce que le partenaire vient
    // vérifier : sans lui renvoyé ici, il ne peut pas savoir combien il lui en
    // reste avant de cliquer, et l'avantage qu'il paie reste invisible.
    res.json({
      subscription: sub,
      includedBoosts: { ...(await quotaBoosts(sub)), tier: PALIER_INCLUS.une },
      // Lot F3a : « Accueil » inclus (Premium) et crédits du pack restants.
      includedAccueil: { ...(await quotaBoosts(sub, "accueil")), tier: PALIER_INCLUS.accueil },
      creditsUne: sub.creditsUne || 0,
      pricing: { plans: pricing, boosts: boostPricing },
      // Carte « Ma formule » : taux réellement appliqués à ce partenaire.
      // Une erreur ici ne prive pas le partenaire du reste de la réponse.
      commissions: await commissionsDuPartenaire(req.user.id).catch((err) => {
        logger.warn(`[subscriptions/me] commissions indisponibles : ${err.message}`);
        return null;
      }),
    });
  } catch (err) {
    res.status(500).json({ message: "Erreur récupération abonnement.", error: err.message });
  }
};

// Outils d'abonnement ouverts ou fermés pour CE compte — même règle que la
// garde `exigeOutil` (admin, fondateur, membre d'équipe, palier), lue avant le
// clic plutôt qu'apprise au refus. Lecture seule : n'autorise rien, chaque
// route revérifie.
export const getMesOutils = async (req, res) => {
  try {
    res.json(await verdictsOutils(req.user));
  } catch (err) {
    logger.error("getMesOutils:", err);
    res.status(500).json({ message: "Impossible de lire vos outils." });
  }
};

// Commande d'une formule payante (01/01/2027, exploitant) : la formule est
// ACTIVÉE tout de suite et son montant inscrit au registre, pour la facture
// mensuelle du mois (commissions + formules + mises en avant, une facture par
// devise). Plus de virement préalable : aucun moyen de paiement n'est branché
// et l'attente faisait perdre des partenaires. L'administration est prévenue
// et peut annuler tant que la commande n'est pas facturée.
// Fenêtre anti-double-clic des commandes payantes (28/12/2026).
const DELAI_DOUBLON_MS = 10 * 60 * 1000;

export const activatePlan = async (req, res) => {
  try {
    const { planTier, paymentMethod, promoCode } = req.body;
    // Durée : 1, 6 ou 12 mois (01/01/2027) — 6 mois au prix de 5, 12 au prix de
    // 10, toujours dans la devise et la grille du pays (aucune conversion).
    // « periodicite: annuel » (ancien écran) vaut 12 mois.
    const dureeMois = req.body?.dureeMois != null ? Number(req.body.dureeMois)
      : req.body?.periodicite === "annuel" ? 12 : 1;
    if (!DUREES_ABONNEMENT.includes(dureeMois)) {
      return res.status(400).json({ message: "Durée invalide : 1, 6 ou 12 mois." });
    }

    // Seul un moyen qui PRÉLÈVE de l'argent dépend d'une passerelle branchée.
    // Une demande au support n'en prélève aucun : elle doit rester possible,
    // sans quoi le partenaire n'a plus aucun moyen d'obtenir son plan.
    if (!PAYMENTS_ENABLED && encaisse(paymentMethod)) {
      return res.status(503).json({ message: PAYMENTS_DISABLED_MESSAGE, code: "PAYMENTS_DISABLED" });
    }
    if (!PLAN_TIERS.includes(planTier)) {
      return res.status(400).json({ message: "Formule invalide : choisissez Pro ou Premium." });
    }
    // Formules réservées aux partenaires (28/12/2026) : un client connecté
    // pouvait passer une commande payante qui ne lui servait à rien.
    const role = req.user?.role
      ?? (await User.findById(req.user?.id || req.user?._id).select("role").lean().catch(() => null))?.role;
    if (role !== "partenaire") {
      return res.status(403).json({ message: "Les formules Pro et Premium sont réservées aux partenaires. Devenez partenaire pour y souscrire.", code: "RESERVE_PARTENAIRES" });
    }
    // Fondateur en cours : l'Espace Pro est déjà offert — le commander le ferait
    // payer pour rien. Le Premium, au-dessus, reste possible. Dans les 30
    // derniers jours de l'offre (01/01/2027), la formule Pro peut être
    // commandée pour prendre le relais : elle démarre à la fin de l'offre et
    // figure sur la facture du mois où elle démarre.
    let debutRelais = null;
    if (planTier === "business" && await fondateurActif(req.user.id || req.user._id)) {
      const finOffre = await finOffreFondateur(req.user.id || req.user._id);
      const ouvertLe = new Date(finOffre.getTime() - RAPPEL_FONDATEUR_JOURS * 24 * 3600 * 1000);
      if (Date.now() < ouvertLe.getTime()) {
        return res.status(409).json({
          message: `L'Espace Pro vous est déjà offert par l'Offre Partenaire Fondateur jusqu'au ${finOffre.toLocaleDateString("fr-FR")} : rien à commander. Vous pourrez commander la formule Pro à partir du ${ouvertLe.toLocaleDateString("fr-FR")}, pour qu'elle prenne le relais sans interruption.`,
          code: "DEJA_OFFERT",
        });
      }
      debutRelais = finOffre;
    }
    // Prix fixe de la grille du pays du partenaire (2026-12-03), dans sa
    // devise : la commande est passée, virée et rapprochée dans cette devise.
    const offre = await getSubscriptionOffer(planTier, await paysDuPartenaire(req.user));
    if (!offre) return res.status(503).json({ message: "Tarification indisponible pour le moment." });
    const devise = offre.devise;

    let montant, campaign;
    try {
      // La remise est un pourcentage : elle s'applique à l'identique dans la devise de la commande.
      const base = offre.montant * moisFactures(dureeMois);
      ({ montant, campaign } = await applyDiscountCode(promoCode, "subscriptions", base, devise));
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    let sub = await Subscription.findOne({ vendor: req.user.id });
    if (!sub) sub = new Subscription({ vendor: req.user.id });

    // Formule suspendue pour facture impayée : pas de nouvelle commande avant
    // le règlement (la facture en cause la rétablira d'elle-même).
    if (suspendueImpaye(sub)) {
      const ref = sub.planDetails.suspendueImpaye.reference;
      return res.status(409).json({
        message: `Votre formule est suspendue pour la facture ${ref || "impayée"} : réglez-la depuis Tableau de bord › Finances, votre formule redeviendra active aussitôt.`,
        code: "FACTURE_IMPAYEE",
      });
    }

    // Double clic (28/12/2026) : la même commande passée il y a moins de
    // 10 minutes est renvoyée telle quelle — en production, quatre commandes
    // identiques étaient nées en quelques secondes.
    const recente = (sub.paymentHistory || []).find((h) => ["pending", "facture"].includes(h.status) && h.planTier === planTier
      && (h.dureeMois || 1) === dureeMois && h.amount === montant && h.devise === devise
      && h.paidAt && Date.now() - new Date(h.paidAt).getTime() < DELAI_DOUBLON_MS);
    if (recente && !sub.isNew) {
      return res.status(200).json({
        message: `Commande déjà enregistrée (référence ${recente.reference}) : votre formule ${LIBELLE_PLAN[planTier] || planTier} est active.`,
        commande: { reference: recente.reference, montant, devise, type: "abonnement", id: String(sub._id), entree: String(recente._id), facturation: recente.facturation },
        subscription: sub,
        dejaEnregistree: true,
      });
    }

    const maintenant = new Date();
    const period = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
    sub.paymentHistory.push({
      planTier,
      amount: montant,
      devise,
      method: paymentMethod || "facture_mensuelle",
      paidAt: maintenant,
      status: "pending",
      period,
      promoCode: campaign?.code || null,
      dureeMois,
      facturation: "facture_mensuelle",
    });
    const commande = sub.paymentHistory[sub.paymentHistory.length - 1];
    commande.reference = referenceCommande("abonnement", commande);
    await sub.save();

    // Activation immédiate par le point d'entrée unique (mêmes durées, même
    // prolongation d'une formule en cours, même décompte du code promo) ;
    // la ligne passe à « facture » et non « completed » : rien n'est payé.
    const r = await activerPlanPaye(sub, commande, { statutFinal: "facture", debut: debutRelais });
    if (!r.ok) return res.status(409).json({ message: r.message });
    const actif = r.subscription;
    // Commande passée sous les conditions du 01/01/2027 : reconduction
    // automatique, que le partenaire peut arrêter dans Ma formule.
    await Subscription.updateOne({ _id: actif._id }, { $set: { renouvellementAuto: true } });
    actif.renouvellementAuto = true;
    const libelle = libelleAbonnement(planTier, dureeMois);
    // Facturée le mois où la formule démarre : le relais d'une Offre Fondateur
    // qui finit en février figure sur la facture de février, pas de janvier.
    const demarre = new Date(Math.max(maintenant.getTime(), new Date(actif.planDetails.startDate || maintenant).getTime()));
    await inscrireAuRegistre({
      partnerId: actif.vendor, type: "subscription", entreeId: commande._id, montant, devise,
      reference: commande.reference, libelle, date: demarre,
    });

    const fin = actif.planDetails.endDate.toLocaleDateString("fr-FR");
    const mois = moisDeFacturation(demarre);
    const relais = demarre > maintenant;
    await notifyAdmins(
      "dossier_admin",
      "Nouvel abonnement partenaire",
      `${req.user.firstName || "Un partenaire"} ${req.user.lastName || ""} a souscrit ${libelle} (${formaterMontant(montant, devise)}), actif ${relais ? `du ${demarre.toLocaleDateString("fr-FR")} (relais de l'Offre Fondateur) ` : ""}jusqu'au ${fin}. Montant inscrit sur sa facture de ${mois}. Annulable dans Finance › Paiements tant qu'il n'est pas facturé.`.trim(),
      "/admin?tab=paiements"
    ).catch(nonBloquant("subscriptionController"));

    res.status(201).json({
      message: (relais
        ? `Votre formule ${LIBELLE_PLAN[planTier] || planTier} prendra le relais de votre Offre Partenaire Fondateur le ${demarre.toLocaleDateString("fr-FR")} et restera active jusqu'au ${fin}.`
        : `Votre formule ${LIBELLE_PLAN[planTier] || planTier} est active jusqu'au ${fin}.`)
        + (montant > 0 ? ` Le montant (${formaterMontant(montant, devise)}) figurera sur votre facture de ${mois}, à régler avant le ${echeanceDeFacturation(demarre).toLocaleDateString("fr-FR")}.` : "")
        + " Elle se renouvelle automatiquement à cette date, sauf si vous arrêtez le renouvellement dans Mon compte › Ma formule.",
      commande: { reference: commande.reference, montant, devise, type: "abonnement", id: String(actif._id), entree: String(commande._id), facturation: "facture_mensuelle", moisFacture: mois },
      subscription: actif,
    });
  } catch (err) {
    res.status(500).json({ message: "Erreur activation du plan.", error: err.message });
  }
};

// ── Quota de mises en avant incluses dans l'abonnement ─────────────────────
// Un plan actif offre chaque mois un nombre de mises en avant (voir
// PLAN_INCLUDED_BOOSTS). On compte celles DÉJÀ consommées ce mois-ci, en ne
// retenant que les boosts marqués comme offerts : un boost acheté à l'unité ne
// doit jamais entamer le quota, sinon le partenaire paierait deux fois.

// Fondateur en cours = Espace Pro offert : ses mises en avant incluses aussi
// (planEffectif, Offre Partenaire Fondateur du 2026-12-11).
// Lot F3a : deux quotas — « une » (Pro et Fondateur 4, Premium 10 ; les
// anciens boosts offerts y comptent) et « accueil » (Premium 2).
async function quotaBoosts(sub, niveau = "une") {
  const plan = sub?.vendor ? await planEffectif(sub.vendor) : (planActif(sub) ? sub.plan : "free");
  const total = niveau === "accueil" ? includedAccueil(plan) : includedBoosts(plan);
  if (!total) return { total: 0, utilises: 0, restants: 0 };
  const debutMois = new Date();
  debutMois.setDate(1);
  debutMois.setHours(0, 0, 0, 0);
  const utilises = (sub.boosts || []).filter(
    (b) => b.promoCode === INCLUDED_BOOST_MARK && b.startDate && new Date(b.startDate) >= debutMois
      && (niveauDuPalier(b.tier) === "accueil") === (niveau === "accueil")
  ).length;
  return { total, utilises, restants: Math.max(0, total - utilises) };
}

// Commande d'une mise en avant (lot F3a, 01/01/2027) — pour une annonce de
// n'importe quel métier : { cible, annonceId, tier } (« vehicleId » reste
// accepté pour un véhicule). Niveaux « À la une » (tête de sa catégorie) et
// « Accueil » (véhicules et loisirs seulement : seuls métiers qui ont un
// emplacement sur l'accueil), 7/15/30 jours ; pack de 5 « À la une » 7 jours
// (crédits sans date limite). Ordre de prise en charge d'une « À la une »
// 7 jours : incluse dans la formule, puis crédit du pack, sinon facturée.
// Toujours active tout de suite ; montant facturé sur la facture mensuelle.
const MARQUE_PACK = "pack_une";

export const purchaseBoost = async (req, res) => {
  try {
    const { tier, promoCode, paymentMethod } = req.body;
    const cible = req.body.cible || "vehicule";
    const annonceId = req.body.annonceId || req.body.vehicleId;
    if (!PAYMENTS_ENABLED && encaisse(paymentMethod)) {
      return res.status(503).json({ message: PAYMENTS_DISABLED_MESSAGE, code: "PAYMENTS_DISABLED" });
    }
    if (!BOOST_TIERS.includes(tier)) {
      return res.status(400).json({ message: `Palier de mise en avant invalide. Attendu : ${BOOST_TIERS.join(", ")}.` });
    }
    const pack = tier === PACK_UNE;
    const niveau = niveauDuPalier(tier);

    if (!pack) {
      if (!CIBLES_BOOST.includes(cible)) return res.status(400).json({ message: "Type d'annonce invalide." });
      if (!annonceId) return res.status(400).json({ message: "Annonce à mettre en avant requise." });
      // Sans ce contrôle, un identifiant malformé lève un CastError → 500.
      if (isMalformedObjectId(annonceId)) return res.status(400).json({ message: "Annonce invalide." });
      if (niveau === "accueil" && !CIBLES_ACCUEIL.includes(cible)) {
        return res.status(400).json({
          message: "La mise en avant « Accueil » concerne les véhicules et les loisirs. Pour cette annonce, choisissez « À la une ».",
          code: "ACCUEIL_INDISPONIBLE",
        });
      }
    }

    // L'annonce doit appartenir au partenaire qui la met en avant.
    const annonce = pack ? null : await annonceDuPartenaire(cible, annonceId, req.user.id);
    if (!pack && !annonce) return res.status(404).json({ message: "Annonce introuvable ou ne vous appartenant pas." });

    let sub = await Subscription.findOne({ vendor: req.user.id });
    if (!sub) sub = new Subscription({ vendor: req.user.id });
    const quota = await quotaBoosts(sub);
    const quotaAccueil = await quotaBoosts(sub, "accueil");

    // Double clic : même commande facturée il y a moins de 10 minutes → elle
    // est renvoyée (vérifié AVANT « déjà mise en avant », que la première
    // commande vient justement de rendre vrai).
    const recente = (sub.boosts || []).find((b) => String(b.annonce || b.vehicle || "") === String(pack ? "" : annonceId)
      && b.tier === tier && b.demandeeLe && Date.now() - new Date(b.demandeeLe).getTime() < DELAI_DOUBLON_MS);
    if (recente) {
      return res.status(200).json({
        message: `Commande déjà enregistrée (référence ${recente.reference}).`,
        commande: { reference: recente.reference, montant: recente.montant, devise: recente.devise, type: "boost", id: String(sub._id), entree: String(recente._id), facturation: recente.facturation },
        includedBoosts: quota,
        includedAccueil: quotaAccueil,
        creditsUne: sub.creditsUne || 0,
        subscription: sub,
        dejaEnregistree: true,
      });
    }
    // Une seule mise en avant à la fois par annonce : une deuxième ne ferait
    // que payer deux fois la même place.
    if (annonce && estSponsorise(annonce)) {
      return res.status(409).json({
        message: `Cette annonce est déjà mise en avant jusqu'au ${new Date(annonce.sponsoredUntil).toLocaleDateString("fr-FR")}.`,
        code: "DEJA_MISE_EN_AVANT",
        jusquAu: annonce.sponsoredUntil,
      });
    }
    // Places limitées par emplacement et par pays (lot F3b) : complet → refus,
    // avec la date de la prochaine place libre. Rien n'est consommé ni facturé.
    if (annonce) {
      const dispo = await disponibilite({ cible, niveau, pays: paysDeAnnonce(cible, annonce) });
      if (!dispo.libre) {
        const date = dispo.prochaineDateLibre ? new Date(dispo.prochaineDateLibre).toLocaleDateString("fr-FR") : null;
        return res.status(409).json({
          message: `Les ${dispo.places} places « ${niveau === "accueil" ? "Accueil" : "À la une"} » de votre catégorie sont prises${date ? ` : prochaine place libre le ${date}` : ""}.`,
          code: "EMPLACEMENT_COMPLET",
          places: dispo.places,
          prochaineDateLibre: dispo.prochaineDateLibre,
        });
      }
    }

    const lienAnnonce = pack ? {} : { cible, annonce: annonceId, ...(cible === "vehicule" ? { vehicle: annonceId } : {}) };

    // ── Incluse dans la formule, ou crédit du pack ──────────────────────────
    // Rien n'est facturé : effet immédiat, c'est l'intérêt de la formule.
    const incluse = !pack && tier === PALIER_INCLUS[niveau]
      && (niveau === "accueil" ? quotaAccueil.restants > 0 : quota.restants > 0);
    const parCredit = !pack && !incluse && tier === PALIER_INCLUS.une && (sub.creditsUne || 0) > 0;
    if (incluse || parCredit) {
      const offreDevise = (await getBoostOffer(tier, await paysDuPartenaire(req.user)))?.devise || null;
      const debut = new Date();
      const fin = new Date(debut.getTime() + BOOST_DURATION_MS[tier]);
      if (parCredit) {
        // Décompte atomique : deux clics simultanés ne consomment jamais le même crédit.
        const pris = await Subscription.updateOne({ _id: sub._id, creditsUne: { $gt: 0 } }, { $inc: { creditsUne: -1 } });
        if (!pris.modifiedCount) return res.status(409).json({ message: "Plus aucun crédit de pack disponible." });
        sub = await Subscription.findById(sub._id);
      }
      sub.boosts.push({
        ...lienAnnonce, tier, isActive: true, montant: 0, devise: offreDevise,
        startDate: debut, endDate: fin, paidAt: debut,
        // Marque : c'est ce qui permet de décompter le quota du mois (ou le
        // pack) sans jamais confondre avec une mise en avant facturée.
        promoCode: incluse ? INCLUDED_BOOST_MARK : MARQUE_PACK,
      });
      await sub.save();
      await appliquerSurAnnonce(sub.boosts[sub.boosts.length - 1]);
      const q = niveau === "accueil" ? quotaAccueil : quota;
      return res.status(201).json({
        message: incluse
          ? `Mise en avant active jusqu'au ${fin.toLocaleDateString("fr-FR")} — incluse dans votre formule. Il vous en reste ${q.restants - 1} ce mois-ci.`
          : `Mise en avant active jusqu'au ${fin.toLocaleDateString("fr-FR")} — prise sur votre pack. Crédits restants : ${sub.creditsUne}.`,
        includedBoosts: niveau === "accueil" ? quota : (incluse ? { ...quota, restants: quota.restants - 1 } : quota),
        includedAccueil: niveau === "accueil" ? { ...quotaAccueil, restants: quotaAccueil.restants - 1 } : quotaAccueil,
        creditsUne: sub.creditsUne || 0,
        subscription: sub,
      });
    }

    // Prix fixe du pays du partenaire, dans sa devise (zéro conversion).
    const offre = await getBoostOffer(tier, await paysDuPartenaire(req.user));
    if (!offre) return res.status(503).json({ message: "Tarification indisponible pour le moment." });
    const devise = offre.devise;
    let montant, campaign;
    try {
      ({ montant, campaign } = await applyDiscountCode(promoCode, "boosts", offre.montant, devise));
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    if (suspendueImpaye(sub)) {
      return res.status(409).json({
        message: `Votre formule est suspendue pour la facture ${sub.planDetails.suspendueImpaye.reference || "impayée"} : réglez-la depuis Tableau de bord › Finances avant de commander une mise en avant.`,
        code: "FACTURE_IMPAYEE",
      });
    }

    // Mise en avant payante : active tout de suite, facturée sur la facture mensuelle.
    const maintenant = new Date();
    sub.boosts.push({
      ...(pack ? { cible: null } : lienAnnonce),
      tier,
      isActive: false,
      montant,
      devise,
      paidAt: null,
      promoCode: campaign?.code || null,
      demandeeLe: maintenant,
      facturation: "facture_mensuelle",
    });
    const commande = sub.boosts[sub.boosts.length - 1];
    commande.reference = referenceCommande("boost", commande);
    await sub.save();

    const r = await activerBoostPaye(sub, commande, { facture: true });
    if (!r.ok) return res.status(409).json({ message: r.message });
    const libelle = libelleMiseEnAvant(tier);
    await inscrireAuRegistre({
      partnerId: sub.vendor, type: "boost", entreeId: commande._id, montant, devise,
      reference: commande.reference, libelle, date: maintenant,
    });
    const mois = moisDeFacturation(maintenant);
    await notifyAdmins(
      "system",
      "Mise en avant commandée",
      `${req.user.firstName || "Un partenaire"} a commandé : ${libelle.toLowerCase()} (${formaterMontant(montant, devise)}), active tout de suite. Montant inscrit sur sa facture de ${mois}.`,
      "/admin?tab=paiements"
    ).catch(nonBloquant("subscriptionController"));

    const boostActif = r.subscription.boosts.id(commande._id);
    const facture = montant > 0 ? ` Le montant (${formaterMontant(montant, devise)}) figurera sur votre facture de ${mois}.` : "";
    res.status(201).json({
      message: pack
        ? `Pack ajouté : ${CREDITS_PACK_UNE} mises en avant « À la une » de 7 jours à utiliser quand vous voulez.${facture}`
        : `Mise en avant active jusqu'au ${boostActif.endDate.toLocaleDateString("fr-FR")}.${facture}`,
      commande: { reference: commande.reference, montant, devise, type: "boost", id: String(sub._id), entree: String(commande._id), facturation: "facture_mensuelle", moisFacture: mois },
      includedBoosts: quota,
      includedAccueil: quotaAccueil,
      creditsUne: r.subscription.creditsUne || 0,
      subscription: r.subscription,
    });
  } catch (err) {
    res.status(500).json({ message: "Erreur boost.", error: err.message });
  }
};

// ── Places restantes d'un emplacement (lot F3b) ─────────────────────────────
// GET /api/subscriptions/boost/disponibilite?cible=&annonceId=
// Lu par la fenêtre « Mettre en avant » AVANT la commande : un niveau complet
// s'affiche grisé avec la prochaine date libre, au lieu d'un refus après clic.
export const getDisponibiliteBoost = async (req, res) => {
  try {
    const cible = String(req.query.cible || "vehicule");
    const annonceId = req.query.annonceId;
    if (!CIBLES_BOOST.includes(cible)) return res.status(400).json({ message: "Type d'annonce invalide." });
    if (!annonceId || isMalformedObjectId(annonceId)) return res.status(400).json({ message: "Annonce invalide." });
    const annonce = await annonceDuPartenaire(cible, annonceId, req.user.id);
    if (!annonce) return res.status(404).json({ message: "Annonce introuvable ou ne vous appartenant pas." });
    const pays = paysDeAnnonce(cible, annonce);
    const [une, accueil] = await Promise.all([
      disponibilite({ cible, niveau: "une", pays }),
      CIBLES_ACCUEIL.includes(cible) ? disponibilite({ cible, niveau: "accueil", pays }) : null,
    ]);
    res.json({ une, accueil, dejaJusquAu: estSponsorise(annonce) ? annonce.sponsoredUntil : null });
  } catch (err) {
    logger.error("getDisponibiliteBoost:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Bilans des mises en avant (lot F3b) ─────────────────────────────────────
// GET /api/subscriptions/boosts/bilans — visites, affichages et demandes de
// chaque mise en avant : le partenaire voit ce que sa dépense a rapporté.
export const getBilansBoosts = async (req, res) => {
  try {
    res.json({ bilans: await bilansDuPartenaire(req.user.id) });
  } catch (err) {
    logger.error("getBilansBoosts:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Seuils des recommandations ─────────────────────────────────────────────
// Nommés et commentés plutôt que glissés dans le code : une recommandation
// repose sur un jugement, et un partenaire qui suit un conseil doit pouvoir
// savoir à partir de quand il se déclenche.
//
// VUES_SIGNIFICATIVES — en dessous, aucun diagnostic n'est honnête : trois
// visites ne disent rien d'un prix ni d'une photo.
const VUES_SIGNIFICATIVES = 30;
// Écart de prix à partir duquel une annonce sort du marché de sa ville.
const ECART_PRIX_ELEVE = 20;
// Un visiteur sur vingt qui met en favori sans réserver : l'intérêt est réel,
// l'obstacle est ailleurs que dans l'attractivité de l'annonce.
const TAUX_FAVORIS_FORT = 5;

// ── Statistiques de performance — réservées aux abonnés ────────────────────
// GET /api/subscriptions/insights
//
// Ce que le tableau de bord montrait jusqu'ici, c'est de l'ARGENT : revenus,
// réservations, commissions. Utile, mais rétrospectif — cela ne dit pas
// POURQUOI une annonce ne part pas. Ces indicateurs-ci sont diagnostiques :
// vues, taux de conversion, et position du prix face aux autres annonces de la
// même ville. C'est ce qui permet d'agir sur une annonce plutôt que de
// constater qu'elle ne rapporte rien.
//
// Réservé aux abonnés : c'est l'avantage qui fait RESTER un partenaire une fois
// le premier mois passé, là où les mises en avant le font souscrire.
export const getPartnerInsights = async (req, res) => {
  try {
    // La matrice constants/planFeatures.js fait autorité, ici comme ailleurs.
    // Plan EFFECTIF (2026-12-16) : l'abonnement payé seul refusait les
    // statistiques à un Partenaire Fondateur en cours, alors que l'Espace Pro
    // (statistiques comprises) fait partie de son offre.
    if (!planOuvre(await planEffectif(req.user._id), "statistiques")) {
      // 403 explicite plutôt qu'une réponse vide : le partenaire doit
      // comprendre que la donnée existe et ce qui l'en sépare.
      return res.status(403).json({
        message: `${messageRefus("statistiques")} Elles montrent quelles annonces sont vues et lesquelles convertissent.`,
        code: "PLAN_REQUIS",
      });
    }

    const annonces = await Vehicle.find({ owner: req.user._id, status: "approved" }).limit(0)
      .select("title ville vues pricePerDay priceForSale prixDevise type images description caution dureeMinLocation")
      .lean();
    if (!annonces.length) return res.json({ annonces: [], resume: null });

    // Réservations par annonce, en UNE agrégation : une requête par annonce
    // ferait des dizaines d'allers-retours pour une page de tableau de bord.
    const parVehicule = new Map(
      (await Booking.aggregate([
        { $match: { vehicle: { $in: annonces.map((a) => a._id) } } },
        { $group: { _id: "$vehicle", n: { $sum: 1 } } },
      ])).map((r) => [String(r._id), r.n])
    );

    // Mises en favori : un signal d'intérêt distinct de la réservation. Une
    // annonce très mise en favori mais jamais réservée dit que le véhicule
    // plaît et que l'obstacle est ailleurs — caution, durée minimale, délai.
    const favorisParVehicule = new Map(
      (await Favorite.aggregate([
        { $match: { itemType: "vehicle", itemId: { $in: annonces.map((a) => a._id) } } },
        { $group: { _id: "$itemId", n: { $sum: 1 } } },
      ])).map((r) => [String(r._id), r.n])
    );

    // Prix médian de la ville, TOUTES annonces confondues et non les seules du
    // partenaire : se comparer à soi-même n'apprend rien. La médiane plutôt que
    // la moyenne — un seul véhicule de luxe déplacerait une moyenne.
    // Comparaison dans une même devise (2026-12-03 : chaque annonce est
    // enregistrée dans la devise de son pays) — clé ville + devise.
    const cleMediane = (a) => `${a.ville}|${deviseDesPrix(a)}`;
    const villes = [...new Set(annonces.map((a) => a.ville).filter(Boolean))];
    const medianes = new Map();
    for (const ville of villes) {
      const parDevise = new Map();
      for (const v of await Vehicle.find({ ville, status: "approved", available: true, type: "location", pricePerDay: { $gt: 0 } }).limit(0)
        .select("pricePerDay prixDevise").lean()) {
        const cle = cleMediane({ ville, prixDevise: v.prixDevise });
        parDevise.set(cle, [...(parDevise.get(cle) || []), v.pricePerDay]);
      }
      for (const [cle, prix] of parDevise) {
        prix.sort((a, b) => a - b);
        medianes.set(cle, prix[Math.floor(prix.length / 2)]);
      }
    }

    const detail = annonces.map((a) => {
      const reservations = parVehicule.get(String(a._id)) || 0;
      const vues = a.vues || 0;
      const prix = a.type === "vente" ? a.priceForSale : a.pricePerDay;
      const mediane = medianes.get(cleMediane(a)) ?? null;
      const favoris = favorisParVehicule.get(String(a._id)) || 0;
      const ecart = prix && mediane ? Math.round(((prix - mediane) / mediane) * 100) : null;

      // ── Recommandations ────────────────────────────────────────────────
      // Uniquement ce que la donnée soutient. En dessous de
      // VUES_SIGNIFICATIVES, on se tait sur le prix et les photos : un
      // diagnostic tiré de trois visites serait une invention.
      const conseils = [];
      if (!a.images?.length) {
        conseils.push("Aucune photo : une annonce sans visuel n'est pratiquement jamais ouverte.");
      } else if (a.images.length === 1) {
        conseils.push("Une seule photo — les annonces qui en portent plusieurs retiennent davantage l'attention.");
      }
      if (!a.description?.trim()) {
        conseils.push("Pas de description : le client ne sait pas ce qui distingue ce véhicule.");
      }
      if (vues >= VUES_SIGNIFICATIVES) {
        if (reservations === 0 && ecart != null && ecart >= ECART_PRIX_ELEVE) {
          conseils.push(`Vue ${vues} fois sans aucune réservation, à ${ecart} % au-dessus de la médiane de ${a.ville} — le prix est le premier suspect.`);
        }
        const tauxFavoris = Math.round((favoris / vues) * 1000) / 10;
        if (reservations === 0 && tauxFavoris >= TAUX_FAVORIS_FORT) {
          conseils.push(`Mise en favori par ${tauxFavoris} % des visiteurs sans être réservée : le véhicule plaît, l'obstacle est ailleurs — caution, durée minimale ou disponibilité.`);
        }
      }

      return {
        id: a._id,
        titre: a.title,
        ville: a.ville || null,
        vues,
        favoris,
        reservations,
        conseils,
        // `null` et non 0 tant qu'aucune vue n'est enregistrée : un taux de 0 %
        // laisserait croire à une annonce qui n'intéresse personne, alors
        // qu'elle n'a simplement pas encore été vue.
        tauxConversion: vues > 0 ? Math.round((reservations / vues) * 1000) / 10 : null,
        prix: prix ?? null,
        medianeVille: mediane,
        devise: deviseDesPrix(a), // devise de prix et medianeVille (2026-12-03)
        ecartMediane: ecart,
      };
    });

    const vuesTotales = detail.reduce((s2, a) => s2 + a.vues, 0);
    const vues = detail.filter((a) => a.vues > 0);
    const resume = {
      annonces: detail.length,
      vuesTotales,
      reservations: detail.reduce((s2, a) => s2 + a.reservations, 0),
      // Meilleure et pire annonce parmi celles RÉELLEMENT vues : classer une
      // annonce jamais consultée comme « la moins performante » accuserait le
      // partenaire d'un problème qui n'existe pas.
      meilleure: vues.length ? [...vues].sort((a, b) => (b.tauxConversion ?? 0) - (a.tauxConversion ?? 0))[0] : null,
      aAmeliorer: vues.length ? [...vues].sort((a, b) => (a.tauxConversion ?? 0) - (b.tauxConversion ?? 0))[0] : null,
      jamaisVues: detail.filter((a) => a.vues === 0).length,
      favoris: detail.reduce((s2, a) => s2 + a.favoris, 0),
      // Nombre d'annonces sur lesquelles une action concrète est possible —
      // c'est le chiffre qui donne envie d'ouvrir l'écran.
      aCorriger: detail.filter((a) => a.conseils.length > 0).length,
    };

    res.json({ annonces: detail, resume });
  } catch (err) {
    logger.error("getPartnerInsights:", err);
    res.status(500).json({ message: "Erreur récupération des statistiques.", error: err.message });
  }
};

// ── Export CSV des statistiques — réservé aux abonnés ──────────────────────
// GET /api/subscriptions/insights/export
//
// Un partenaire qui gère trente annonces ne travaille pas dans un tableau de
// bord : il travaille dans son tableur, où il croise ses propres coûts. Sans
// export, il recopie à la main — et cesse vite d'exploiter la donnée.
//
// Réutilise EXACTEMENT le calcul de getPartnerInsights via invokeController :
// un second calcul finirait par diverger, et le fichier contredirait l'écran.
// Le refus par abonnement manquant est hérité au passage, sans le redire ici.
export const exportPartnerInsights = async (req, res) => {
  try {
    const plan = await planEffectif(req.user._id);
    if (!planOuvre(plan, "exportStatistiques")) {
      return res.status(403).json({ message: messageRefus("exportStatistiques"), code: "PLAN_REQUIS", feature: "exportStatistiques" });
    }

    const { statusCode, body } = await invokeController(getPartnerInsights, { user: req.user });
    if (statusCode !== 200) return res.status(statusCode).json(body);

    const colonnes = ["Annonce", "Ville", "Vues", "Favoris", "Réservations", "Taux de conversion (%)", "Prix", "Médiane ville", "Écart médiane (%)", "Recommandations"];
    // csvRow (utils/csv.js) et non un join maison : il neutralise aussi les
    // débuts de formule. Un titre d'annonce commençant par « = » est saisi par
    // le partenaire lui-même, mais rien n'empêche un titre importé d'une
    // source tierce d'en porter un.
    const lignes = (body.annonces || []).map((a) => csvRow([
      a.titre, a.ville, a.vues, a.favoris, a.reservations,
      a.tauxConversion ?? "", a.prix ?? "", a.medianeVille ?? "", a.ecartMediane ?? "",
      (a.conseils || []).join(" · "),
    ]));

    // BOM UTF-8 : sans lui, Excel ouvre le fichier en latin-1 et affiche
    // « RÃ©servations » à la place de « Réservations ».
    const csv = "\uFEFF" + [csvRow(colonnes), ...lignes].join("\r\n");
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="vit-auto-statistiques-${date}.csv"`);
    res.send(csv);
  } catch (err) {
    logger.error("exportPartnerInsights:", err);
    res.status(500).json({ message: "Erreur export des statistiques.", error: err.message });
  }
};

// ── ADMIN : demandes de plan/boost en attente de confirmation de paiement ────
export const getPendingSubscriptionRequests = async (_req, res) => {
  try {
    const subs = await Subscription.find({
      $or: [
        { "paymentHistory.status": "pending" },
        { "boosts.isActive": false },
      ],
    }).populate("vendor", "firstName lastName email");
    res.json({ subscriptions: subs });
  } catch (err) {
    res.status(500).json({ message: "Erreur récupération des demandes.", error: err.message });
  }
};

// Recopie le rang d'abonnement du partenaire sur TOUTES ses annonces, pour que
// le tri du catalogue en tienne compte sans jointure (voir Vehicle.ownerPlanRank).
// Appelée à chaque changement d'état d'un plan — activation, rejet, expiration
// constatée. Jamais bloquante : une annonce mal classée est un défaut de
// visibilité, pas une raison de faire échouer l'activation d'un abonnement déjà
// payé.
async function syncOwnerPlanOnVehicles(vendorId, plan, endDate) {
  try {
    // Un fondateur en cours garde au moins le rang Pro (Offre Partenaire Fondateur).
    const rang = await rangDeClassement(vendorId, plan, endDate);
    await Vehicle.updateMany({ owner: vendorId }, { $set: rang });
  } catch (err) {
    logger.error("syncOwnerPlanOnVehicles:", err.message);
  }
}

// ── Activation d'un plan dont le paiement est confirmé ──────────────────────
// Point d'entrée UNIQUE, partagé par la confirmation manuelle ci-dessous et
// par le rapprochement d'un virement (services/finance/reglementsVitAuto.js) :
// mêmes durées, mêmes effets, mêmes codes promo, quel que soit le chemin.
// Le passage « pending → completed » est atomique : deux confirmations
// simultanées n'activent jamais deux fois (ni ne décomptent deux fois un code).
// `statutFinal` : « completed » (paiement reçu — ancien circuit du virement)
// ou « facture » (commande facturée sur la facture mensuelle, 01/01/2027).
// `debut` (01/01/2027) : date de démarrage future — relais d'une Offre
// Partenaire Fondateur, commandé dans ses 30 derniers jours.
// `reconduction` : renouvellement automatique (services/rappelsFormules.js),
// qui prévient lui-même le partenaire — pas de second « plan actif ».
export async function activerPlanPaye(subDoc, entryDoc, { statutFinal = "completed", debut = null, reconduction = false } = {}) {
  const bascule = await Subscription.updateOne(
    { _id: subDoc._id, paymentHistory: { $elemMatch: { _id: entryDoc._id, status: "pending" } } },
    { $set: { "paymentHistory.$.status": statutFinal } }
  );
  if (!bascule.modifiedCount) return { ok: false, message: "Ce paiement n'est plus en attente." };

  const sub = await Subscription.findById(subDoc._id);
  const entry = sub.paymentHistory.id(entryDoc._id);

  // Renouvellement de la MÊME formule encore active (28/12/2026) : la période
  // payée s'ajoute à la fin en cours. Repartir d'aujourd'hui faisait perdre
  // au partenaire les jours qu'il avait déjà payés. Un changement de formule
  // (Pro → Premium) démarre, lui, à la date du jour.
  const maintenant = new Date();
  const finEnCours = sub.planDetails?.endDate ? new Date(sub.planDetails.endDate) : null;
  const prolonge = sub.plan === entry.planTier && sub.planDetails?.isActive && !sub.planDetails?.isTrial
    && finEnCours && finEnCours > maintenant;
  const depart = !prolonge && debut && new Date(debut) > maintenant ? new Date(debut) : maintenant;
  const startDate = prolonge && sub.planDetails.startDate ? new Date(sub.planDetails.startDate) : depart;
  const endDate   = new Date(prolonge ? finEnCours : depart);
  endDate.setMonth(endDate.getMonth() + (DUREES_ABONNEMENT.includes(entry.dureeMois) ? entry.dureeMois : 1));
  sub.plan = entry.planTier;
  const devise = entry.devise || "USD";
  sub.planDetails = { startDate, endDate, isActive: true, montant: entry.amount, devise, isTrial: false };

  // Mois de parrainage mis en réserve pendant que le compte n'avait pas
  // d'abonnement : c'est ici qu'ils s'appliquent, avant l'enregistrement.
  const moisOfferts = consommerCreditParrainage(sub);

  await sub.save();
  await syncOwnerPlanOnVehicles(sub.vendor, sub.plan, sub.planDetails.endDate);

  // Le parrain de CE partenaire est récompensé maintenant, et pas à
  // l'inscription : un filleul qui s'inscrit sans jamais souscrire ne vaut
  // aucune récompense. Non bloquant — l'activation prime.
  recompenserParrain(sub.vendor).catch(nonBloquant("subscriptionController"));

  // Le partenaire doit savoir que son plan est actif : sans cela, il attend
  // une réponse qui ne vient jamais et redemande.
  if (!reconduction) await Notification.create({
    user: sub.vendor,
    type: "system",
    titre: "✅ Votre plan est actif",
    // Ne promet plus de « commission réduite » : la faveur commerciale vient
    // de l'Offre Partenaire Fondateur, pas de l'abonnement (décision du
    // 2026-09-09). Annoncer une réduction que le moteur de commission
    // n'applique pas produirait une réclamation à la première facture.
    message: `Le plan « ${LIBELLE_PLAN[sub.plan] || sub.plan} » est actif ${depart > maintenant ? `à partir du ${depart.toLocaleDateString("fr-FR")}, à la fin de votre Offre Partenaire Fondateur, ` : ""}jusqu'au ${sub.planDetails.endDate.toLocaleDateString("fr-FR")}${moisOfferts ? ` (dont ${moisOfferts} mois offert${moisOfferts > 1 ? "s" : ""} par parrainage)` : ""} : classement prioritaire, mises en avant incluses, statistiques et assistance prioritaire.`,
    lien: "/vendor/dashboard?tab=statistiques",
  }).catch((err) => logger.error("notification plan actif (non bloquant) :", err.message));
  // Paiement réellement confirmé — c'est le seul moment où un code promo
  // éventuel est décompté (voir redeemDiscountCode/pricingEngine.js).
  if (entry.promoCode) await redeemDiscountCodeByCode(entry.promoCode);
  return { ok: true, subscription: sub };
}

// ── Activation d'une mise en avant dont le paiement est confirmé ────────────
// Même principe : partagée par la confirmation manuelle et le rapprochement ;
// la durée part de CETTE activation, jamais de la commande.
// `facture` (01/01/2027) : commande facturée sur la facture mensuelle —
// activée sans date de paiement (rien n'est encore payé).
export async function activerBoostPaye(subDoc, boostDoc, { facture = false } = {}) {
  const startDate = new Date();
  const pack = boostDoc.tier === PACK_UNE;
  // Pack : pas de durée — il ajoute des crédits, utilisables sans date limite.
  const endDate = pack ? startDate : new Date(startDate.getTime() + (BOOST_DURATION_MS[boostDoc.tier] ?? BOOST_DURATION_MS["30d"]));
  const bascule = await Subscription.updateOne(
    { _id: subDoc._id, boosts: { $elemMatch: { _id: boostDoc._id, isActive: { $ne: true }, paidAt: null } } },
    {
      $set: {
        "boosts.$.isActive": true, "boosts.$.startDate": startDate, "boosts.$.endDate": endDate, "boosts.$.paidAt": facture ? null : startDate,
        ...(pack ? { "boosts.$.creditsAjoutes": CREDITS_PACK_UNE } : {}),
      },
      ...(pack ? { $inc: { creditsUne: CREDITS_PACK_UNE } } : {}),
    }
  );
  if (!bascule.modifiedCount) return { ok: false, message: "Ce boost est déjà actif." };
  const sub = await Subscription.findById(subDoc._id);
  const boost = sub.boosts.id(boostDoc._id);

  // C'est ICI que la mise en avant prend réellement effet sur l'annonce
  // (véhicule, chauffeur, activité, pièce ou annonce import-export).
  if (!pack) await appliquerSurAnnonce(boost);
  // Paiement réellement confirmé — c'est le seul moment où un code promo
  // éventuel est décompté (voir redeemDiscountCode/pricingEngine.js).
  if (boost.promoCode) await redeemDiscountCodeByCode(boost.promoCode);
  await Notification.create({
    user: sub.vendor, type: "system", titre: "Mise en avant active",
    message: pack
      ? `Votre pack est actif : ${CREDITS_PACK_UNE} mises en avant « À la une » de 7 jours à utiliser quand vous voulez.`
      : `Votre mise en avant ${LIBELLES_PALIER[boost.tier] || boost.tier} est active jusqu'au ${boost.endDate.toLocaleDateString("fr-FR")}.`,
    lien: "/vendor/dashboard",
  }).catch((err) => logger.error("notification boost actif (non bloquant) :", err.message));
  return { ok: true, subscription: sub };
}

// Confirmation manuelle (bouton « Confirmer » de Finance › Paiements) : la
// réception est attestée par l'administrateur, sans référence bancaire. Elle
// laisse désormais une trace de règlement (source « confirmation_admin »),
// pour que le payé, l'historique et les revenus propres restent exacts.
async function confirmerSansReference(req, res, type, subscriptionId, entreeId) {
  const { saisirReglement, chargerCible, etatCible, ReglementError } = await import("../services/finance/reglementsVitAuto.js");
  try {
    const cible = await chargerCible({ type, id: subscriptionId, entree: entreeId });
    if (cible.ferme) return res.status(409).json({ message: type === "abonnement" ? "Ce paiement n'est plus en attente." : "Ce boost est déjà actif." });
    const etat = await etatCible(cible);
    if (etat.reste > 0) {
      const r = await saisirReglement({ admin: req.user, cible: { type, id: subscriptionId, entree: entreeId }, saisie: { montantConfirme: etat.reste, deviseConfirmee: cible.devise }, sansReference: true });
      if (!r.active) return res.status(409).json({ message: r.message || "Activation impossible." });
    } else {
      // Rien à encaisser (offert à 100 % par un code) ou déjà soldé : activation directe.
      const r = type === "abonnement" ? await activerPlanPaye(cible.sub, cible.ligne) : await activerBoostPaye(cible.sub, cible.ligne);
      if (!r.ok) return res.status(409).json({ message: r.message });
    }
    const sub = await Subscription.findById(subscriptionId);
    return res.json({ message: type === "abonnement" ? "Plan activé." : "Mise en avant activée.", subscription: sub });
  } catch (err) {
    if (err instanceof ReglementError) return res.status(err.status).json({ message: err.message, code: err.code });
    throw err;
  }
}

// ── ADMIN : confirme la réception réelle du paiement → active le plan ───────
export const adminApprovePlanPayment = async (req, res) => {
  try {
    const { subscriptionId, paymentId } = req.params;
    return await confirmerSansReference(req, res, "abonnement", subscriptionId, paymentId);
  } catch (err) {
    res.status(500).json({ message: "Erreur confirmation du plan.", error: err.message });
  }
};

// ── ADMIN : accorde un essai gratuit ────────────────────────────────────────
// POST /api/subscriptions/admin/:vendorId/trial   { planTier }
//
// Aucun encaissement n'étant branché, l'activation d'un plan passe déjà par une
// confirmation manuelle : un essai ne demande donc AUCUNE plomberie de paiement
// supplémentaire. C'est aujourd'hui le seul moyen de faire constater les
// avantages d'un palier à des partenaires qui n'ont aucune raison de les croire
// sur parole.
export const adminGrantTrial = async (req, res) => {
  try {
    const { vendorId } = req.params;
    const { planTier } = req.body || {};
    if (!PLAN_TIERS.includes(planTier)) {
      return res.status(400).json({ message: "Formule invalide : choisissez Pro ou Premium." });
    }
    const vendeur = await User.findById(vendorId).select("_id role isActive").lean();
    if (!vendeur) return res.status(404).json({ message: "Partenaire introuvable." });
    if (!vendeur.isActive) return res.status(409).json({ message: "Ce compte est désactivé." });

    const r = await accorderEssai(vendorId, planTier);
    if (!r.ok) return res.status(409).json({ message: r.message, code: r.code });

    await syncOwnerPlanOnVehicles(vendorId, planTier, r.endDate);
    res.json({
      message: `Essai « ${LIBELLE_PLAN[planTier] || planTier} » de ${DUREE_ESSAI_JOURS} jours accordé.`,
      subscription: r.subscription,
    });
  } catch (err) {
    logger.error("adminGrantTrial:", err);
    res.status(500).json({ message: "Erreur attribution de l'essai.", error: err.message });
  }
};

// ── ADMIN : rejette une demande de plan en attente (paiement non reçu) ───────
export const adminRejectPlanPayment = async (req, res) => {
  try {
    const { subscriptionId, paymentId } = req.params;
    const sub = await Subscription.findById(subscriptionId);
    if (!sub) return res.status(404).json({ message: "Abonnement introuvable." });
    const entry = sub.paymentHistory.id(paymentId);
    if (!entry) return res.status(404).json({ message: "Paiement introuvable." });
    // Garde de statut absente ici (contrairement à adminApprovePlanPayment) :
    // un admin travaillant sur une liste non rafraîchie pouvait rejeter un
    // paiement DÉJÀ confirmé. Le vendeur gardait alors son plan payant actif
    // (et son taux de commission premium) pendant que la comptabilité affichait
    // « paiement échoué ».
    if (entry.status !== "pending") {
      return res.status(409).json({ message: `Ce paiement n'est plus en attente (statut actuel : ${entry.status}).` });
    }
    entry.status = "failed";
    await sub.save();
    res.json({ message: "Demande rejetée.", subscription: sub });
  } catch (err) {
    res.status(500).json({ message: "Erreur rejet.", error: err.message });
  }
};

// ── ADMIN : confirme la réception réelle du paiement boost → active selon le palier ─
export const adminApproveBoost = async (req, res) => {
  try {
    const { subscriptionId, boostId } = req.params;
    return await confirmerSansReference(req, res, "boost", subscriptionId, boostId);
  } catch (err) {
    res.status(500).json({ message: "Erreur confirmation boost.", error: err.message });
  }
};

// ── ADMIN : commandes facturées du mois (01/01/2027) ─────────────────────────
// Formules et mises en avant activées à la commande, inscrites au registre et
// pas encore reprises sur une facture : c'est tant qu'elles sont ici que
// l'administration peut les annuler.
export const getCommandesFacturees = async (_req, res) => {
  try {
    const lignes = await commandesAFacturer();
    const ids = [...new Set(lignes.map((l) => String(l.partnerId)))];
    const partenaires = new Map((await User.find({ _id: { $in: ids } }).select("firstName lastName email").lean())
      .map((u) => [String(u._id), u]));
    res.json({
      commandes: lignes.map((l) => ({
        id: l._id,
        type: l.transactionType === "subscription" ? "abonnement" : "boost",
        reference: l.reference,
        libelle: l.libelle,
        montant: l.commissionAmount,
        devise: l.currency,
        le: l.createdAt,
        partenaire: partenaires.get(String(l.partnerId)) || null,
      })),
    });
  } catch (err) {
    logger.error("getCommandesFacturees:", err);
    res.status(500).json({ message: "Erreur récupération des commandes facturées." });
  }
};

// ── Partenaire : arrêter / réactiver la reconduction automatique ───────────
// Une formule payée en cours seulement (un essai n'est jamais reconduit).
export const changerRenouvellement = async (req, res) => {
  try {
    if (typeof req.body?.actif !== "boolean") return res.status(400).json({ message: "Indiquez actif : true ou false." });
    const sub = await Subscription.findOne({ vendor: req.user.id || req.user._id });
    if (!sub || !planActif(sub) || sub.planDetails.isTrial || !["business", "exportateur"].includes(sub.plan)) {
      return res.status(409).json({ message: "Aucune formule payée en cours à renouveler.", code: "AUCUNE_FORMULE" });
    }
    sub.renouvellementAuto = req.body.actif;
    await sub.save();
    const fin = sub.planDetails.endDate.toLocaleDateString("fr-FR");
    res.json({
      renouvellementAuto: sub.renouvellementAuto,
      message: sub.renouvellementAuto
        ? `Renouvellement automatique activé : votre formule ${LIBELLE_PLAN[sub.plan] || sub.plan} repartira le ${fin}, sur votre facture mensuelle.`
        : `Renouvellement automatique arrêté : votre formule ${LIBELLE_PLAN[sub.plan] || sub.plan} s'arrêtera le ${fin}. Vous pouvez le réactiver jusqu'à cette date.`,
    });
  } catch (err) {
    logger.error("changerRenouvellement:", err);
    res.status(500).json({ message: "Erreur lors du changement du renouvellement." });
  }
};

// ── ADMIN : annule une commande pas encore facturée ─────────────────────────
// Formule : retirée (ou, pour un renouvellement, la période ajoutée retirée) ;
// mise en avant : arrêtée. La ligne du registre passe à « annulée » : elle ne
// sera jamais facturée. Une commande déjà sur une facture se traite sur la
// facture (contester / annuler), jamais ici.
export const adminAnnulerCommande = async (req, res) => {
  try {
    const motif = String(req.body?.motif || "").trim();
    if (motif.length < 5) return res.status(400).json({ message: "Le motif est obligatoire (5 caractères au moins)." });
    const CommissionLedger = (await import("../models/CommissionLedger.js")).default;
    const ligne = await CommissionLedger.findById(req.params.ledgerId);
    if (!ligne || !["subscription", "boost"].includes(ligne.transactionType)) return res.status(404).json({ message: "Commande introuvable." });
    if (ligne.invoice) return res.status(409).json({ message: "Cette commande figure déjà sur une facture : contestez ou annulez la facture (Finance › Factures)." });
    if (ligne.status !== "pending") return res.status(409).json({ message: "Cette commande est déjà annulée." });

    const sub = await Subscription.findOne({ vendor: ligne.partnerId });
    if (!sub) return res.status(404).json({ message: "Abonnement introuvable." });
    const maintenant = new Date();

    if (ligne.transactionType === "subscription") {
      const entree = sub.paymentHistory.id(ligne.transactionId);
      if (!entree) return res.status(404).json({ message: "Commande d'abonnement introuvable." });
      entree.status = "annule";
      // Cette commande est-elle celle qui porte la période en cours ?
      const dernieres = sub.paymentHistory.filter((h) => h.status === "facture" || h.status === "completed" || h === entree);
      const enCours = dernieres[dernieres.length - 1] === entree && sub.plan === entree.planTier;
      if (enCours && sub.planDetails?.endDate) {
        const fin = new Date(sub.planDetails.endDate);
        fin.setMonth(fin.getMonth() - (entree.dureeMois || 1));
        // Renouvellement : la période précédente reste acquise jusqu'à son terme.
        const prolongation = sub.planDetails.startDate && new Date(sub.planDetails.startDate) < new Date(entree.paidAt || maintenant).getTime() - 60 * 1000;
        if (prolongation && fin > maintenant) {
          sub.planDetails.endDate = fin;
        } else {
          sub.planDetails.isActive = false;
          sub.planDetails.endDate = maintenant;
        }
      }
    } else {
      const boost = sub.boosts.id(ligne.transactionId);
      if (!boost) return res.status(404).json({ message: "Commande de mise en avant introuvable." });
      boost.isActive = false;
      boost.endDate = maintenant;
      if (boost.tier === PACK_UNE) {
        // Pack annulé : ses crédits non utilisés sont retirés (ceux déjà
        // utilisés restent acquis, comme une période de formule).
        sub.creditsUne = Math.max(0, (sub.creditsUne || 0) - (boost.creditsAjoutes || 0));
      } else {
        await retirerDeAnnonce(boost, maintenant);
      }
    }
    await sub.save();
    ligne.status = "cancelled";
    ligne.notes = `Annulée par l'administration : ${motif.slice(0, 300)}`;
    ligne.updatedAt = maintenant;
    await ligne.save();
    if (ligne.transactionType === "subscription") await syncOwnerPlanOnVehicles(sub.vendor, sub.planDetails?.isActive ? sub.plan : "free", sub.planDetails?.endDate);

    const { logAction } = await import("../middleware/auditLog.js");
    await logAction(req, "commande_facturee.annulee", "CommissionLedger", ligne._id, { reference: ligne.reference, motif });
    await Notification.create({
      user: sub.vendor, type: "system",
      titre: `Commande ${ligne.reference} annulée`,
      message: `${ligne.libelle || "Votre commande"} est annulée et ne vous sera pas facturée : ${motif}`,
      lien: "/profile?onglet=formule",
    }).catch((err) => logger.error("notification annulation commande (non bloquant) :", err.message));
    res.json({ message: "Commande annulée : elle ne sera pas facturée.", subscription: sub });
  } catch (err) {
    logger.error("adminAnnulerCommande:", err);
    res.status(500).json({ message: "Erreur annulation de la commande." });
  }
};
