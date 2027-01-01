// ═══════════════════════════════════════════════════════════════════════════
// MOTEUR DE MISE EN AVANT — une seule règle pour toutes les vitrines
// ═══════════════════════════════════════════════════════════════════════════
// Avant : la vitrine d'accueil ne montrait QUE ce qu'un administrateur avait
// coché à la main (`Vehicle.featured`). Deux conséquences — un administrateur
// qui ne coche rien laisse la page d'accueil vide, et un partenaire ne peut
// rien faire pour y figurer, quels que soient son abonnement et son travail.
//
// Ce moteur remplace la coche par une COMPOSITION en trois sources, dans cet
// ordre de priorité :
//
//   1. ÉPINGLÉ — ce qu'un administrateur a explicitement mis en avant. Devenu
//      FACULTATIF : un droit de veto positif, plus une condition d'entrée.
//   2. BOOST ACHETÉ — une mise en avant payée à l'unité (`sponsoredUntil` /
//      `boostLevel`, voir subscriptionController). C'est le produit le plus
//      cher du catalogue : il passe devant l'abonnement, exactement comme dans
//      le tri du catalogue, sinon la plateforme vendrait deux fois la même
//      place avec deux ordres différents. Les mises en avant INCLUSES dans un
//      abonnement s'écrivent dans les mêmes champs : elles entrent donc ici
//      aussi, sans traitement séparé.
//   3. ABONNEMENT — un quota de places par palier (PLACES_PAR_PLAN), en
//      rotation quotidienne pour que tous les abonnés d'un même palier passent,
//      et pas seulement les premiers inscrits.
//   4. MÉRITE — le reste des places, attribué au score : complétude de la
//      fiche, engagement réel des visiteurs, confiance, fraîcheur. Ouvert à
//      TOUS, comptes gratuits compris — sans quoi un nouveau partenaire
//      n'aurait aucune chance d'être vu, et la page d'accueil ne serait plus
//      qu'une grille tarifaire.
//
// Le moteur est GÉNÉRIQUE : véhicules, activités et loisirs, profils
// partenaires passent par les mêmes règles, via un adaptateur par collection.
// Écrire trois moteurs aurait garanti qu'ils divergent.
//
// PÉRIMÈTRE : la source « véhicules » est la collection `Vehicle` — location,
// vente, essai, leasing. Les annonces Import/Export vivent dans
// `ImportExportListing` et n'entrent pas ici. « Exportateur » désigne un palier
// d'abonnement, pas un type d'annonce.
import Vehicle from "../models/Vehicle.js";
import Activity from "../models/Activity.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Favorite from "../models/Favorite.js";
import Subscription from "../models/Subscription.js";
import PartnerShowroom from "../models/PartnerShowroom.js";
import { PLAN_RANK } from "../constants/subscriptionPlans.js";
import { ACTIVITY_TYPE_LABELS } from "../constants/activityTypes.js";
import { planActifDe } from "./planAccess.js";
import { idsFondateursActifs } from "./fondateur.js";
import { cacheGet, cacheSet, buildCacheKey } from "../utils/catalogCache.js";
import { clauseHorsComptesDeTest } from "../utils/comptesDeTest.js";
import SiteContent from "../models/SiteContent.js";
import { regleEffective } from "./spotlightRules.js";
import { clauseHorsImpayes } from "./controle/controleCommercial.js";
import { deviseDesPrix } from "../utils/prixAnnonce.js";
import { CHAMPS_REFERENTIEL, badgeReferentiel, LIBELLE_BADGE } from "../utils/referentielStatuts.js";

// ── Places réservées par palier d'abonnement ───────────────────────────────
// Le nombre progresse avec la formule : c'est la contrepartie visible de
// l'écart de prix, et la première chose qu'un partenaire vérifie après avoir
// payé.
// Formules du 2026-12-11 : Premium 3 places, Pro 1 (Offre Partenaire Fondateur comprise).
export const PLACES_PAR_PLAN = {
  exportateur:     3,
  business:        1,
};

const PALIERS = Object.keys(PLACES_PAR_PLAN).sort((a, b) => PLAN_RANK[b] - PLAN_RANK[a]);
export const PLACES_RESERVEES = Object.values(PLACES_PAR_PLAN).reduce((s, n) => s + n, 0);

// Deux entrées au maximum par partenaire dans une même vitrine (valeur par
// défaut). Sans ce plafond, un partenaire à trois cents annonces occuperait
// toute la page d'accueil au mérite, et la vitrine cesserait de représenter
// la plateforme. Depuis le 2026-09-17 le plafond effectif vient des RÈGLES
// PAR PAYS (services/spotlightRules.js) : 2 dès 5 partenaires dans le pays,
// assoupli en dessous pour remplir la vitrine, international sans partenaire.
export const MAX_PAR_PARTENAIRE = 2;

// Part maximale d'une vitrine occupée par des boosts achetés. Un boost payé
// doit apparaître — c'est ce qui a été vendu — mais si vingt partenaires
// achètent le même jour, les laisser tout prendre annulerait les places
// promises aux abonnés, qui ont payé elles aussi. Au-delà du plafond, les
// boosts tournent entre eux : chacun passe, aucun ne confisque.
export const PART_MAX_BOOSTS = 0.5;

// Même plafond pour l'épinglage administrateur. Treize annonces épinglées
// vivent en production : sans plafond, elles occuperaient toute la vitrine et
// les places vendues aux abonnés n'existeraient plus. Au-delà, les épinglées
// tournent entre elles — chacune passe, aucune ne confisque.
export const PART_MAX_EPINGLES = 0.5;

// ── Fenêtre d'ouverture de la vitrine partenaires ──────────────────────────
// Pendant douze mois, TOUS les partenaires y figurent, sans condition
// commerciale : la plateforme est jeune, et réserver sa page d'accueil aux
// abonnés d'une offre que personne n'a encore souscrite la laisserait vide.
// C'est le même geste que l'Offre Partenaire Fondateur, et la même durée.
//
// À l'échéance, la règle commerciale s'applique D'ELLE-MÊME — showroom publié,
// boost en cours ou abonnement actif — sans redéploiement ni intervention :
// la date est comparée à l'instant de la requête, exactement comme l'est la
// validité d'un boost.
export const FIN_VITRINE_PARTENAIRES_GRATUITE = new Date("2027-09-10T00:00:00.000Z");

export const vitrinePartenairesOuverte = (maintenant = new Date()) =>
  maintenant < FIN_VITRINE_PARTENAIRES_GRATUITE;

// Taille du vivier au mérite avant rotation : trois fois les places à pourvoir.
// Trop étroit, ce sont toujours les mêmes ; trop large, la vitrine descend vers
// des annonces médiocres.
const FACTEUR_VIVIER = 3;

const TTL_CACHE_MS = 5 * 60 * 1000;

// ── Rotation ───────────────────────────────────────────────────────────────
// Dérivée de la DATE, jamais tirée au hasard : deux visites du même jour
// renvoient la même vitrine, ce qui la rend cachable et testable. Le numéro de
// jour depuis l'époque change à minuit UTC et n'a pas de discontinuité au
// changement d'année, contrairement à un quantième qui repasserait de 365 à 1.
export const jourDeRotation = (maintenant = new Date()) =>
  Math.floor(maintenant.getTime() / 86400000);

// Fenêtre glissante avec bouclage : au bout de la liste on reprend au début,
// sinon les derniers inscrits ne passeraient jamais.
export function fenetreDuJour(liste, places, maintenant) {
  if (!liste.length || places <= 0) return [];
  if (liste.length <= places) return [...liste];
  const depart = jourDeRotation(maintenant) % liste.length;
  const choisis = [];
  for (let i = 0; i < places; i++) choisis.push(liste[(depart + i) % liste.length]);
  return choisis;
}

// ── Score de mérite ────────────────────────────────────────────────────────
// Borné à 100 et découpé en quatre familles lisibles : un partenaire qui
// demande « pourquoi je n'apparais pas » doit recevoir une réponse actionnable,
// pas un nombre opaque.
//
// Le score ne travaille PAS sur le document brut mais sur un « profil de
// signaux » normalisé que chaque source remplit à sa façon. Une annonce a des
// photos ; un compte partenaire a des annonces publiées. Leur imposer les mêmes
// champs aurait donné un score toujours nul aux partenaires — donc une section
// figée sur l'ordre de création.
export const POIDS = {
  qualite:    35, // ce que le partenaire contrôle entièrement
  engagement: 35, // ce que les visiteurs en font
  confiance:  20, // avis réels et vérification d'identité
  fraicheur:  10, // tenu à jour = encore disponible
};

// Paliers de saturation : au-delà, un chiffre supplémentaire n'apporte plus de
// points. Sans eux, une annonce à dix mille vues écraserait tout le reste et la
// vitrine se figerait sur les mêmes gagnants.
const SATURATION = { vues: 200, favoris: 20, reservations: 10, avis: 10 };

const borne = (v, max) => Math.max(0, Math.min(1, (v || 0) / max));

// Distinction du référentiel unique (utils/referentielStatuts.js, 23/12/2026).
const POIDS_BADGE = { fondateur: 0.4, entreprise_verifiee: 0.35, verifie: 0.3, none: 0 };

/**
 * @param {object} profil
 * @param {number} profil.qualite       0→1, complétude de la fiche
 * @param {number} profil.vues
 * @param {number} profil.favoris
 * @param {number} profil.reservations
 * @param {number} profil.note          0→5
 * @param {number} profil.avis          nombre d'avis
 * @param {string} profil.badge         badgeReferentiel du propriétaire
 * @param {Date}   profil.majLe         dernière activité utile
 */
export function scoreDeMerite(profil = {}) {
  const qualite = Math.max(0, Math.min(1, profil.qualite || 0));

  const engagement =
      borne(profil.vues, SATURATION.vues) * 0.45
    + borne(profil.favoris, SATURATION.favoris) * 0.25
    + borne(profil.reservations, SATURATION.reservations) * 0.30;

  // La note ne compte QUE si elle repose sur des avis réels : 5/5 adossé à un
  // seul avis ne dit rien, et serait trivial à fabriquer.
  const confiance = Math.min(1,
      ((profil.note || 0) / 5) * borne(profil.avis, SATURATION.avis) * 0.6
    + (POIDS_BADGE[profil.badge] ?? 0));

  const jours = profil.majLe ? (Date.now() - new Date(profil.majLe).getTime()) / 86400000 : 9999;
  const fraicheur = jours <= 7 ? 1 : jours <= 30 ? 0.7 : jours <= 90 ? 0.4 : 0;

  return Math.round(
    qualite * POIDS.qualite +
    engagement * POIDS.engagement +
    confiance * POIDS.confiance +
    fraicheur * POIDS.fraicheur
  );
}

// Complétude d'une fiche d'annonce : cinq photos suffisent, une description
// réelle compte, une annonce localisée aussi.
const qualiteAnnonce = (d) =>
    borne(d.images?.length, 5) * 0.55
  + ((d.description || "").trim().length >= 80 ? 0.25 : 0)
  + (d.ville ? 0.2 : 0);

// ── Adaptateurs de collection ──────────────────────────────────────────────
// Chaque source dit seulement : quel modèle, quel filtre de base, quel champ
// porte le propriétaire, quels signaux la nourrissent, et comment se présente
// un élément. Tout le reste — composition, rotation, plafond par partenaire —
// est commun.
const ADAPTATEURS = {
  vehicules: {
    modele: Vehicle,
    champProprietaire: "owner",
    supporteEpinglage: true,
    // Mises en avant « Accueil » (et anciens paliers) : voir l'étape 2 de
    // composerVitrine ; « À la une » ne vaut que pour la tête des résultats.
    supporteBoost: true,
    champs: "title type marque modele annee ville country pricePerDay priceForSale currency images vues noteMoyenne nombreAvis description updatedAt owner featured sponsoredUntil boostLevel boostNiveau carburant vehicleType business pricePerDayEntered priceForSaleEntered priceEntryCurrency prixDevise",
    filtreBase: (type) => ({
      status: "approved", available: true, demo: { $ne: true }, // jamais une démonstration en vitrine
      // Aucun filtre sur le montant : le prix est la décision du partenaire
      // (exploitant, 2026-12-06 — l'exclusion « montant douteux » est retirée).
      ...(type ? { type } : {}),
    }),
    profil: (d, sig) => ({
      qualite: qualiteAnnonce(d),
      vues: d.vues, favoris: sig.favoris, reservations: sig.reservations,
      note: d.noteMoyenne, avis: d.nombreAvis, badge: sig.badge, majLe: d.updatedAt,
    }),
    presenter: (d) => ({
      id: String(d._id), source: "vehicule",
      titre: d.title,
      sousTitre: [d.marque, d.modele, d.annee].filter(Boolean).join(" ") || null,
      type: d.type, ville: d.ville || null, pays: d.country || null,
      prix: d.type === "vente" ? (d.priceForSale ?? null) : (d.pricePerDay ?? null),
      unite: d.type === "vente" ? null : "jour",
      // `prix` est dans la devise de l'annonce (`devise`, 2026-12-03 : plus
      // aucun prix stocké en USD ; USD seulement pour une annonce pas encore
      // convertie). L'interface convertit vers la devise du visiteur.
      devise: deviseDesPrix(d),
      // Devise épinglée par le partenaire, si une surface veut la rappeler.
      deviseAffichage: d.currency || null,
      image: d.images?.[0] || null,
      note: d.noteMoyenne || 0, avis: d.nombreAvis || 0,
      lien: `/vehicle/${d._id}`,
      // Pour le carrousel (2026-09-17) : annonceur, carburant, catégorie et
      // montant exact saisi — la fiche affiche le même prix que la carte.
      partenaire: d._partenaire || null,
      carburant: d.carburant || null,
      categorie: d.vehicleType || null,
      prixSaisi: d.type === "vente" ? (d.priceForSaleEntered ?? null) : (d.pricePerDayEntered ?? null),
      deviseSaisie: d.priceEntryCurrency || null,
    }),
    // Nom de l'annonceur (entité d'abord, sinon prénom) pour les seuls retenus.
    enrichir: async (docs) => {
      if (!docs.length) return docs;
      const PartnerBusiness = (await import("../models/PartnerBusiness.js")).default;
      const [proprios, entites] = await Promise.all([
        User.find({ _id: { $in: docs.map((d) => d.owner).filter(Boolean) } }).select("firstName business.companyName").lean(),
        PartnerBusiness.find({ _id: { $in: docs.map((d) => d.business).filter(Boolean) } }).select("companyName").lean(),
      ]);
      const parProprio = new Map(proprios.map((u) => [String(u._id), u.business?.companyName || u.firstName || null]));
      const parEntite = new Map(entites.map((b) => [String(b._id), b.companyName || null]));
      return docs.map((d) => ({ ...d, _partenaire: (d.business && parEntite.get(String(d.business))) || parProprio.get(String(d.owner)) || null }));
    },
  },

  activites: {
    modele: Activity,
    champProprietaire: "owner",
    supporteEpinglage: true,
    // Lot F3a : une activité peut être mise en avant (« Accueil » → section
    // loisirs de l'accueil ; jamais dans les emplacements des véhicules).
    supporteBoost: true,
    champs: "title activityType ville country price priceUnit currency prixDevise durationMinutes capacity images thumbnail vues noteMoyenne nombreAvis description updatedAt owner featured sponsoredUntil boostLevel boostNiveau",
    filtreBase: () => ({ status: "approved", available: true, demo: { $ne: true } }),
    profil: (d, sig) => ({
      // Une activité peut n'avoir qu'une vignette : la compter comme photo
      // évite de pénaliser une fiche pourtant illustrée.
      qualite: qualiteAnnonce({ ...d, images: d.images?.length ? d.images : (d.thumbnail ? [d.thumbnail] : []) }),
      vues: d.vues, favoris: 0, reservations: sig.reservations,
      note: d.noteMoyenne, avis: d.nombreAvis, badge: sig.badge, majLe: d.updatedAt,
    }),
    presenter: (d) => ({
      id: String(d._id), source: "activite",
      titre: d.title,
      // Le libellé, pas la valeur d'énumération : la vitrine affichait
      // « PLONGEE » sous le titre de l'annonce, criée en majuscules et sans
      // accent. `type` conserve la valeur brute pour le filtrage.
      sousTitre: ACTIVITY_TYPE_LABELS[d.activityType] || d.activityType || null,
      type: d.activityType, ville: d.ville || null, pays: d.country || null,
      prix: d.price ?? null,
      unite: d.priceUnit === "per_person" ? "personne" : "session",
      // Devise de l'annonce (zéro conversion, lot 4a du 03/12/2026) : le prix
      // est stocké dans `prixDevise` (MAD au Maroc). Le « USD » codé en dur
      // datait d'avant : l'accueil affichait 4 115 DH un baptême à 400 DH
      // (26/12/2026). Repli USD pour les fiches antérieures, comme les véhicules.
      devise: deviseDesPrix(d),
      deviseAffichage: d.currency || null,
      image: d.thumbnail || d.images?.[0] || null,
      note: d.noteMoyenne || 0, avis: d.nombreAvis || 0,
      dureeMinutes: d.durationMinutes || null,
      capacite: d.capacity || null,
      lien: `/activity-booking/${d._id}`,
    }),
  },

  partenaires: {
    modele: User,
    champProprietaire: "_id",
    supporteEpinglage: false,
    // `User` ne porte ni ville ni `updatedAt` : les signaux d'un partenaire
    // viennent de SES ANNONCES — nombre publié, vues cumulées, note, date de la
    // plus récente — agrégées en une requête pour tout le vivier.
    // `profilePhoto` VOLONTAIREMENT ABSENT du vivier : ce champ contient une
    // image en base64 — jusqu'à 1,9 Mo pour un seul compte. Le charger pour les
    // ~108 candidats afin d'en afficher six coûtait 20 s mesurées, et 23 s sur
    // l'endpoint public. Les photos des seuls partenaires RETENUS sont
    // récupérées après la sélection (voir `enrichir`).
    champs: `firstName lastName country createdAt isActive ${CHAMPS_REFERENTIEL}`,
    // `teamOf: null` exclut les comptes d'équipe : ils ne sont pas des
    // partenaires distincts, et les afficher montrerait deux fois la même
    // entreprise. Le filtre couvre aussi les comptes créés avant ce champ, où
    // la clé est absente — `null` les apparie.
    // Comptes de test EXCLUS : la base de production en porte plusieurs, créés
    // par des scripts d'audit. Invisibles tant que rien ne mettait de
    // partenaires en avant ; visibles des visiteurs depuis.
    filtreBase: () => ({ role: "partenaire", isActive: true, teamOf: null }),
    // Éligibilité en DEUX régimes.
    //
    // Pendant la fenêtre d'ouverture (douze mois) : tout partenaire ayant
    // quelque chose à montrer — un showroom publié ou au moins une annonce
    // publiée. Aucune condition commerciale.
    //
    // Après : trois portes d'entrée, et seulement trois — showroom RÉELLEMENT
    // publié, mise en avant achetée, ou abonnement en cours.
    //
    // Dans les deux régimes, un partenaire sans showroom ET sans annonce reste
    // exclu : sa vignette ne mènerait nulle part. Ce n'est pas une barrière
    // commerciale, c'est l'absence de contenu.
    //
    // La règle écarte d'elle-même les comptes de test restants, y compris ceux
    // dont le domaine n'est pas réservé.
    prefiltrer: async (docs, { maintenant }) => {
      if (!docs.length) return docs;
      const ids = docs.map((d) => d._id);
      const [showrooms, boostes, abonnes, avecAnnonces] = await Promise.all([
        PartnerShowroom.find({ partnerId: { $in: ids }, isPublished: true }).select("partnerId slug").lean(),
        // Boost en cours sur au moins une annonce du partenaire — même critère
        // que partout ailleurs : la validité se compare à l'instant présent,
        // aucune tâche n'a à éteindre un boost échu.
        // Lot F3a : seule une mise en avant « Accueil » (ou un ancien palier)
        // ouvre un emplacement de l'accueil, jamais « À la une ».
        Vehicle.distinct("owner", { owner: { $in: ids }, sponsoredUntil: { $gt: maintenant }, boostNiveau: { $ne: "une" } }),
        Subscription.distinct("vendor", {
          vendor: { $in: ids }, plan: { $ne: "free" },
          "planDetails.isActive": true, "planDetails.endDate": { $gt: maintenant },
        }),
        Vehicle.distinct("owner", { owner: { $in: ids }, status: "approved", available: true, demo: { $ne: true } }),
      ]);
      const slugs = new Map(showrooms.filter((sh) => sh.slug).map((sh) => [String(sh.partnerId), sh.slug]));
      const publiants = new Set(avecAnnonces.map(String));
      const eligibles = new Set([
        ...showrooms.map((sh) => sh.partnerId),
        ...boostes, ...abonnes,
        ...(vitrinePartenairesOuverte(maintenant) ? avecAnnonces : []),
      ].map(String));

      return docs
        .filter((d) => eligibles.has(String(d._id)))
        // Le lien de la vignette utilise le slug du showroom quand il existe :
        // une URL lisible, et la MÊME que celle du plan de site — deux adresses
        // pour la même page dilueraient son référencement.
        .map((d) => ({
          ...d,
          _slugShowroom: slugs.get(String(d._id)) || null,
          _aShowroom: showrooms.some((sh) => String(sh.partnerId) === String(d._id)),
          _aAnnonces: publiants.has(String(d._id)),
        }));
    },
    profil: (d, sig) => ({
      // Un partenaire « complet » est un partenaire qui a réellement publié.
      // Cinq annonces saturent le critère : au-delà, la quantité ne dit plus
      // rien de la qualité.
      qualite: borne(sig.annonces, 5) * 0.7 + (d.profilePhoto ? 0.3 : 0),
      vues: sig.vues, favoris: 0, reservations: sig.reservations,
      note: sig.note, avis: sig.avis, badge: badgeReferentiel(d),
      majLe: sig.derniereActivite,
    }),
    // Appelé sur les SEULS éléments retenus — une poignée — juste avant
    // l'affichage. C'est la différence entre lire six photos et en lire cent.
    enrichir: async (docs) => {
      if (!docs.length) return docs;
      const photos = new Map(
        (await User.find({ _id: { $in: docs.map((d) => d._id) } }).select("profilePhoto").lean())
          .map((u) => [String(u._id), u.profilePhoto || null])
      );
      return docs.map((d) => ({ ...d, profilePhoto: photos.get(String(d._id)) || null }));
    },
    presenter: (d) => ({
      id: String(d._id), source: "partenaire",
      titre: [d.firstName, d.lastName].filter(Boolean).join(" ") || "Partenaire VIT AUTO",
      sousTitre: LIBELLE_BADGE[badgeReferentiel(d)] || null,
      ville: null, pays: d.country || null,
      image: d.profilePhoto || null,
      // Un partenaire sans showroom publié n'a pas de page showroom : y
      // renvoyer afficherait « Showroom introuvable ». Ses annonces, elles,
      // existent — le catalogue filtré sur lui est la bonne destination.
      // Avec showroom, on utilise son `slug` quand il en a un : une URL lisible,
      // et la MÊME que celle du plan de site (deux adresses pour une seule page
      // dilueraient son référencement).
      lien: d._aShowroom ? `/showroom/${d._slugShowroom || d._id}` : `/catalogue?owner=${d._id}`,
    }),
  },
};

// ── Emplacements ───────────────────────────────────────────────────────────
// `parPays` : la vitrine est composée pour le PAYS du visiteur (Maroc →
// Maroc, France → France), sans repli international. « Partenaires à la une »
// suit la même règle depuis le 2026-10-09 (elle était internationale depuis
// le 2026-09-17) : l'exploitant veut que TOUTE mise en avant soit celle du
// pays du visiteur, sauf s'il en choisit un autre.
export const EMPLACEMENTS = {
  hero:        { source: "vehicules",   capacite: 6, type: null, parPays: true },
  vedette:     { source: "vehicules",   capacite: 8, type: null, parPays: true },
  loisirs:     { source: "activites",   capacite: 6, type: null, parPays: true },
  partenaires: { source: "partenaires", capacite: 6, type: null, parPays: true },
};

// Rangs d'abonnement en vigueur, résolus À LA VOLÉE plutôt que recopiés sur
// chaque document. Les abonnés se comptent en dizaines : une requête suffit, et
// aucune valeur ne peut se désynchroniser — le défaut classique d'un champ
// dénormalisé qu'un abonnement expiré laisse derrière lui.
export async function rangsParProprietaire() {
  const abonnements = await Subscription.find({
    plan: { $ne: "free" }, "planDetails.isActive": true,
    "planDetails.endDate": { $gt: new Date() },
  }).limit(0).select("vendor plan planDetails").lean();

  const rangs = new Map();
  for (const s of abonnements) {
    if (planActifDe(s)) rangs.set(String(s.vendor), PLAN_RANK[s.plan] ?? 0);
  }
  // Offre Partenaire Fondateur (2026-12-11) : un fondateur en cours a l'Espace Pro,
  // donc le rang Pro, sauf abonnement supérieur.
  for (const id of await idsFondateursActifs()) {
    if ((rangs.get(id) ?? 0) < PLAN_RANK.business) rangs.set(id, PLAN_RANK.business);
  }
  return rangs;
}

// Filtre pays STRICT (2026-09-17) : un visiteur au Maroc ne voit que le
// contenu marocain. Une annonce sans pays renseigné n'appartient à aucun pays :
// elle n'apparaît que dans la sélection internationale (pays = null).
const clausePays = (country) =>
  country ? { country: String(country).toUpperCase() } : {};

async function candidats(adaptateur, { country, type, limite }) {
  // Comptes de test écartés de TOUTES les vitrines, pas seulement de celle des
  // partenaires : sinon leurs annonces continuaient d'apparaître en page
  // d'accueil pendant que leur compte en était masqué. Appliqué ici, une seule
  // fois, plutôt que dans chaque adaptateur — l'oubli d'un adaptateur est
  // exactement le défaut que ce test a trouvé.
  const horsTest = await clauseHorsComptesDeTest(adaptateur.champProprietaire);
  // Contrôle VIT AUTO (2026-11-29) : un partenaire dont une facture de
  // commissions a plus de 15 jours de retard sort des vitrines (ses annonces
  // restent au catalogue). Composé en `$and` avec la clause des comptes de test.
  const horsImpayes = await clauseHorsImpayes(adaptateur.champProprietaire);
  return adaptateur.modele
    .find({ ...adaptateur.filtreBase(type), ...clausePays(country), $and: [horsTest || {}, horsImpayes || {}] })
    // `$slice: 1` sur les photos, et ce n'est pas une micro-optimisation : les
    // images sont stockées en base64 DANS le document (voir Vehicle.images), ce
    // qui donne des documents de plus d'un mégaoctet. Charger le tableau complet
    // de 144 candidats revenait à lire près de deux cents mégaoctets pour
    // n'afficher qu'une vignette par carte — exactement la cause de la panne
    // Import/Export de la veille. Mesuré en production : 23 s sur la vitrine
    // partenaires.
    .select(adaptateur.champs)
    .slice("images", 1)
    .sort({ createdAt: -1 })
    .limit(limite)
    .lean();
}

// ── Signaux d'engagement ───────────────────────────────────────────────────
// Regroupés en quelques requêtes agrégées pour TOUT le vivier plutôt qu'une par
// élément : la vitrine est sur la page la plus consultée du site, un
// aller-retour par candidat s'y verrait immédiatement.
async function signaux(source, docs, adaptateur) {
  const vide = { favoris: 0, reservations: 0, badge: "none", annonces: 0, vues: 0, note: 0, avis: 0, derniereActivite: null };
  const par = new Map(docs.map((d) => [String(d._id), { ...vide }]));
  if (!docs.length) return par;

  if (source === "partenaires") {
    const ids = docs.map((d) => d._id);
    const agg = await Vehicle.aggregate([
      { $match: { owner: { $in: ids }, status: "approved", demo: { $ne: true } } },
      // Projection AVANT le regroupement : sans elle, chaque document — photos
      // base64 comprises — traverse le pipeline pour n'en tirer que cinq
      // nombres.
      { $project: { owner: 1, vues: 1, noteMoyenne: 1, nombreAvis: 1, updatedAt: 1 } },
      { $group: {
        _id: "$owner",
        annonces: { $sum: 1 },
        vues: { $sum: { $ifNull: ["$vues", 0] } },
        note: { $avg: "$noteMoyenne" },
        avis: { $sum: { $ifNull: ["$nombreAvis", 0] } },
        derniereActivite: { $max: "$updatedAt" },
      } },
    ]);
    for (const r of agg) {
      const e = par.get(String(r._id));
      if (e) Object.assign(e, { annonces: r.annonces, vues: r.vues, note: r.note || 0, avis: r.avis, derniereActivite: r.derniereActivite });
    }
    for (const d of docs) par.get(String(d._id)).badge = badgeReferentiel(d);
    return par;
  }

  // Badge du propriétaire, en une requête pour tout le vivier.
  const proprios = [...new Set(docs.map((d) => d[adaptateur.champProprietaire]).filter(Boolean).map(String))];
  const [users, fav, resa] = await Promise.all([
    proprios.length ? User.find({ _id: { $in: proprios } }).select(CHAMPS_REFERENTIEL).lean() : [],
    source === "vehicules"
      ? Favorite.aggregate([
          { $match: { itemType: "vehicle", itemId: { $in: docs.map((d) => d._id) } } },
          { $group: { _id: "$itemId", n: { $sum: 1 } } },
        ])
      : [],
    Booking.aggregate([
      { $match: source === "vehicules"
          ? { vehicle: { $in: docs.map((d) => d._id) } }
          : { activity: { $in: docs.map((d) => d._id) } } },
      { $group: { _id: source === "vehicules" ? "$vehicle" : "$activity", n: { $sum: 1 } } },
    ]),
  ]);

  const badges = new Map(users.map((u) => [String(u._id), badgeReferentiel(u)]));
  const favParId = new Map(fav.map((r) => [String(r._id), r.n]));
  const resaParId = new Map(resa.map((r) => [String(r._id), r.n]));

  for (const d of docs) {
    const e = par.get(String(d._id));
    e.badge = badges.get(String(d[adaptateur.champProprietaire])) || "none";
    e.favoris = favParId.get(String(d._id)) || 0;
    e.reservations = resaParId.get(String(d._id)) || 0;
  }
  return par;
}

// Ajoute au fur et à mesure en refusant tout doublon et tout partenaire déjà
// représenté MAX_PAR_PARTENAIRE fois.
function accumulateur(capacite, maxParPartenaire = MAX_PAR_PARTENAIRE) {
  const retenus = [];
  const vus = new Set();
  const parPartenaire = new Map();
  return {
    retenus,
    contient: (id) => vus.has(String(id)),
    reste: () => capacite - retenus.length,
    // Places encore ouvertes à ce partenaire, pour composer un vivier qui tienne
    // déjà compte du plafond au lieu de le découvrir au moment d'insérer.
    budget: (proprietaire) => maxParPartenaire - (parPartenaire.get(String(proprietaire || "")) || 0),
    // `ignorerPlafond` sert au seul épinglage administrateur : c'est une
    // décision humaine sur une annonce précise, pas un choix algorithmique. La
    // brider silencieusement contredirait l'administrateur. Le compteur est
    // tout de même incrémenté, pour que les places suivantes du même partenaire
    // restent limitées.
    ajouter(doc, origine, proprietaire, score, ignorerPlafond = false) {
      if (retenus.length >= capacite) return false;
      const id = String(doc._id);
      if (vus.has(id)) return false;
      const p = String(proprietaire || "");
      if (!ignorerPlafond && p && (parPartenaire.get(p) || 0) >= maxParPartenaire) return false;
      vus.add(id);
      if (p) parPartenaire.set(p, (parPartenaire.get(p) || 0) + 1);
      retenus.push({ doc, origine, score });
      return true;
    },
  };
}

/**
 * Compose une vitrine.
 *
 * @param {string} nomEmplacement  clé de EMPLACEMENTS
 * @param {object} opts
 * @param {string} opts.country    pays du visiteur, déduit de son adresse IP
 * @param {string} opts.type       restriction de type ("location", "vente"…)
 * @param {Date}   opts.maintenant instant de référence (rotation, expirations)
 */
export async function composerVitrine(nomEmplacement, { country = null, type = null, maintenant = new Date() } = {}) {
  const emplacement = EMPLACEMENTS[nomEmplacement];
  if (!emplacement) throw new Error(`Emplacement inconnu : ${nomEmplacement}`);
  const adaptateur = ADAPTATEURS[emplacement.source];
  const capacite = emplacement.capacite;
  const typeVoulu = type || emplacement.type;

  // Pays appliqué seulement aux emplacements « par pays » ; la règle (plafond
  // par partenaire, seuil, repli) est lue une fois par composition.
  const paysVitrine = emplacement.parPays ? country : null;
  const [rangs, bruts, regle] = await Promise.all([
    rangsParProprietaire(),
    candidats(adaptateur, { country: paysVitrine, type: typeVoulu, limite: capacite * FACTEUR_VIVIER * 6 }),
    emplacement.parPays ? regleEffective(paysVitrine, capacite) : Promise.resolve(null),
  ]);
  // Éligibilité que la seule requête ne peut pas exprimer — par exemple
  // « ce partenaire a-t-il au moins une annonce publiée ».
  const vivier = adaptateur.prefiltrer ? await adaptateur.prefiltrer(bruts, { maintenant }) : bruts;

  const proprioDe = (d) =>
    String(adaptateur.champProprietaire === "_id" ? d._id : d[adaptateur.champProprietaire] || "");
  const acc = accumulateur(capacite, regle?.plafond ?? MAX_PAR_PARTENAIRE);

  // ── 1. Épinglés par un administrateur ───────────────────────────────────
  // Facultatif, et volontairement servi en premier : un administrateur doit
  // pouvoir imposer une annonce sans que le moteur la déclasse.
  // Pour le CARROUSEL, la sélection « Carrousel Hero » de l'admin (SiteContent,
  // par pays puis par défaut) vaut épinglage, dans l'ordre choisi : elle passait
  // jusqu'ici par un chemin séparé, sans règle de pays ni plafond.
  if (adaptateur.supporteEpinglage) {
    let choixAdmin = [];
    if (nomEmplacement === "hero") {
      const contenu = await SiteContent.findOne().select("heroSpotlights heroSpotlightsByCountry").lean();
      const parPays = paysVitrine ? (contenu?.heroSpotlightsByCountry || []).find((c) => c.country === paysVitrine) : null;
      choixAdmin = ((parPays?.vehicles?.length ? parPays.vehicles : contenu?.heroSpotlights) || []).map(String);
    }
    const rangChoix = new Map(choixAdmin.map((id, i) => [id, i]));
    const epinglees = vivier
      .filter((v) => v.featured || rangChoix.has(String(v._id)))
      .sort((a, b) => {
        const ra = rangChoix.has(String(a._id)) ? rangChoix.get(String(a._id)) : Infinity;
        const rb = rangChoix.has(String(b._id)) ? rangChoix.get(String(b._id)) : Infinity;
        return ra - rb || String(a._id).localeCompare(String(b._id));
      });
    const plafond = Math.min(Math.floor(capacite * PART_MAX_EPINGLES), capacite);
    for (const d of fenetreDuJour(epinglees, plafond, maintenant)) {
      acc.ajouter(d, "epingle", proprioDe(d), null, true);
    }
  }

  // ── 2. Boosts achetés ───────────────────────────────────────────────────
  // Même critère que le tri du catalogue : la validité est comparée à l'instant
  // de la requête, aucune tâche planifiée n'a à éteindre un boost échu.
  if (adaptateur.supporteBoost) {
    const boostes = vivier
      // Emplacements de l'accueil : niveau « Accueil » ou ancien palier
      // (null) ; une mise en avant « À la une » reste en tête de sa catégorie.
      .filter((d) => !acc.contient(d._id) && d.sponsoredUntil && new Date(d.sponsoredUntil) > maintenant
        && d.boostNiveau !== "une")
      // Palier décroissant : un boost international passe devant un 24 h. À
      // palier égal, l'identifiant départage — sans quoi l'ordre varierait au
      // gré de Mongo entre deux appels du même jour.
      .sort((a, b) => (b.boostLevel || 0) - (a.boostLevel || 0) || String(a._id).localeCompare(String(b._id)));

    const plafond = Math.min(Math.floor(capacite * PART_MAX_BOOSTS), acc.reste());
    for (const d of fenetreDuJour(boostes, plafond, maintenant)) acc.ajouter(d, "boost", proprioDe(d), null);
  }

  // ── 3. Places d'abonnement ──────────────────────────────────────────────
  for (const plan of PALIERS) {
    if (acc.reste() <= 0) break;
    const rang = PLAN_RANK[plan];
    // Borne HAUTE : sans elle, un abonné Exportateur occuperait aussi les
    // places du Business, et l'avantage vendu au palier inférieur n'existerait
    // pas.
    const rangSuperieur = PALIERS.map((p) => PLAN_RANK[p]).filter((r) => r > rang).sort((a, b) => a - b)[0];
    const eligibles = vivier
      .filter((d) => {
        if (acc.contient(d._id)) return false;
        const r = rangs.get(proprioDe(d));
        return r != null && r >= rang && (rangSuperieur == null || r < rangSuperieur);
      })
      // Tri stable sur l'identifiant : condition pour qu'un décalage produise
      // une rotation, et non un désordre d'un jour sur l'autre.
      .sort((a, b) => String(a._id).localeCompare(String(b._id)));

    const quota = Math.min(PLACES_PAR_PLAN[plan], acc.reste());
    for (const d of fenetreDuJour(eligibles, quota, maintenant)) acc.ajouter(d, "abonnement", proprioDe(d), null);
  }

  // ── 4. Places au mérite ─────────────────────────────────────────────────
  // Ouvert à tous, abonnés compris : un partenaire gratuit dont les annonces
  // sont excellentes doit pouvoir figurer en vitrine.
  if (acc.reste() > 0) {
    const restants = vivier.filter((d) => !acc.contient(d._id));
    const sig = await signaux(emplacement.source, restants, adaptateur);

    const notes = restants
      .map((d) => ({ d, score: scoreDeMerite(adaptateur.profil(d, sig.get(String(d._id)))) }))
      // Départage par identifiant : sans lui, deux scores égaux s'ordonneraient
      // au gré de Mongo et la vitrine changerait sans raison entre deux appels.
      .sort((a, b) => b.score - a.score || String(a.d._id).localeCompare(String(b.d._id)));

    // Le plafond par partenaire s'applique À LA CONSTRUCTION du vivier, pas au
    // moment d'insérer. Tronquer d'abord puis plafonner laissait un partenaire
    // dominant remplir tout le vivier de ses propres annonces, dont deux
    // seulement étaient retenues — les places restantes n'étaient alors offertes
    // à personne. Constaté en production : quatre places sur huit vides alors
    // que 333 annonces étaient éligibles.
    const budgets = new Map();
    const vivierMerite = [];
    const plafondVivier = Math.max(acc.reste() * FACTEUR_VIVIER, acc.reste());
    for (const n of notes) {
      if (vivierMerite.length >= plafondVivier) break;
      const p = proprioDe(n.d);
      if (!budgets.has(p)) budgets.set(p, acc.budget(p));
      if (budgets.get(p) <= 0) continue;
      budgets.set(p, budgets.get(p) - 1);
      vivierMerite.push(n);
    }
    for (const n of fenetreDuJour(vivierMerite, vivierMerite.length, maintenant)) {
      if (acc.reste() <= 0) break;
      acc.ajouter(n.d, "merite", proprioDe(n.d), n.score);
    }
  }

  // Enrichissement TARDIF : les champs lourds (photos) ne sont lus que pour les
  // éléments effectivement retenus.
  const retenus = adaptateur.enrichir
    ? await adaptateur.enrichir(acc.retenus.map((r) => r.doc)).then((docs) =>
        acc.retenus.map((r, i) => ({ ...r, doc: docs[i] })))
    : acc.retenus;

  return {
    emplacement: nomEmplacement,
    source: emplacement.source,
    pays: paysVitrine || null,
    // Règle appliquée, exposée pour l'administration (« pourquoi cette vitrine »).
    regle: regle ? { ...regle } : null,
    // Identifiants BRUTS (ObjectId), en plus des items présentés. Le catalogue
    // les injecte dans un `$match` d'agrégation, où Mongoose ne convertit RIEN :
    // une chaîne hexadécimale n'y apparie aucun ObjectId, et la vitrine
    // revenait vide sans la moindre erreur. Attrapé par un test préexistant.
    ids: retenus.map(({ doc }) => doc._id),
    items: retenus.map(({ doc, origine, score }) => ({
      ...adaptateur.presenter(doc),
      // `origine` est renvoyée pour que l'interface et l'administration
      // puissent expliquer POURQUOI un élément est là. Un classement qu'on ne
      // peut pas expliquer devient impossible à défendre auprès d'un partenaire.
      origine,
      ...(score != null ? { score } : {}),
    })),
    composition: retenus.reduce((c, r) => ({ ...c, [r.origine]: (c[r.origine] || 0) + 1 }), {}),
  };
}

// Version mise en cache — la vitrine est sur la page la plus consultée du site.
// La clé porte le JOUR de rotation : sans lui, une entrée mise en cache la
// veille survivrait au changement de jour et figerait la vitrine.
export async function vitrineEnCache(nomEmplacement, { country = null, type = null } = {}) {
  const cle = buildCacheKey("spotlight", { nomEmplacement, country, type, jour: jourDeRotation() });
  const enCache = cacheGet(cle);
  if (enCache) return enCache;

  const vitrine = await composerVitrine(nomEmplacement, { country, type });

  // Plus de repli international (règle de l'exploitant, 2026-10-09) : un
  // visiteur ne voit QUE les mises en avant de son pays. Un pays sans contenu
  // reçoit une vitrine vide, que le site n'affiche pas.
  const resultat = vitrine;

  cacheSet(cle, resultat, TTL_CACHE_MS);
  return resultat;
}

// Identifiants composant une vitrine — utilisé par le catalogue pour son filtre
// `featured=true`, afin que l'ANCIENNE route et les nouvelles sections servent
// exactement le même ensemble. Deux compositions concurrentes finiraient par se
// contredire sur la même page.
export async function idsVitrine(nomEmplacement, opts = {}) {
  const { ids } = await vitrineEnCache(nomEmplacement, opts);
  return ids || [];
}
