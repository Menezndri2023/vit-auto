// ── Ce que chaque palier d'abonnement ouvre réellement ─────────────────────
//
// UNE seule matrice, côté serveur, qui fait autorité. La page Tarifs en tient
// un miroir (src/constants/planFeatures.js) pour ANNONCER les avantages ; elle
// n'autorise rien — chaque route revérifie ici.
//
// Le rang du plan sert de seuil : une fonctionnalité ouverte à `business` l'est
// aussi à `exportateur`, sans avoir à réénumérer les paliers supérieurs à
// chaque ligne (l'oubli d'un palier dans une liste est le bug classique de ce
// genre de table).
import { PLAN_RANK, planRank } from "./subscriptionPlans.js";

// ⚠️ Une entrée ici est une PROMESSE VENDUE : src/constants/planFeatures.js
// l'annonce sur la page Tarifs, et planFeatures.coherence.test.js refuse tout
// outil annoncé qui n'aurait pas sa ligne ici, au même palier. Une entrée que
// personne ne vérifie est pire qu'absente — elle se vend sans rien donner.
//
// Retirée le 2026-09-26, parce que DÉCLARÉE et jamais appliquée :
//  · `carrouselReserve` — place réservée au carrousel d'accueil. Le moteur de
//    mise en avant lit le mérite et les boosts achetés, jamais le plan. Tant
//    que ce n'est pas construit, ne pas le vendre.
// ── Formules du 2026-12-11 (exploitant) ─────────────────────────────────────
// Trois choses seulement : Espace GRATUIT (socle), Espace PRO sous abonnement
// = `business` (TOUS les outils métier, statistiques, équipe de 3) et PREMIUM
// = `exportateur` (+ API, export des statistiques, rapport mensuel, support
// prioritaire 4 h, illimité). Essentiel (`individuel_plus`) n'est plus vendu :
// ses outils sont passés au Pro ; l'identifiant reste en base (aucun abonné).
// L'Offre Partenaire = l'Espace Pro offert 12 mois (services/planAccess.js
// planEffectif) + commission réduite (services/pricingEngine.js).
// Noms COMMERCIAUX des formules — table UNIQUE côté serveur (26/12/2026),
// miroir de src/constants/planFeatures.LIBELLE_PLAN. Elle remplace quatre
// copies (refus d'outil, documents pro, règlements, dossier partenaire), dont
// une affichait encore « Abonnement Essentiel ». Les identifiants restent
// figés en base ; on n'affiche que Gratuit / Pro / Premium.
export const LIBELLE_PLAN = {
  free:            "Gratuit",
  individuel_plus: "Pro",
  business:        "Pro",
  exportateur:     "Premium",
  entreprise:      "Entreprise",
};

export const FEATURE_MIN_PLAN = {
  // Tableau d'analyse : vues, taux de conversion, prix face à la médiane de la
  // ville, recommandations. Verrouillé dans getPartnerInsights.
  statistiques:      "business",
  exportStatistiques:"exportateur",     // téléchargement CSV — Premium
  assistancePremium: "exportateur",     // file prioritaire 4 h — Premium
  multiUtilisateurs: "business",        // comptes d'équipe rattachés
  accesApi:          "exportateur",     // clés d'API lecture seule
  // Rapport mensuel de performance envoyé par e-mail.
  rapportMensuel:    "exportateur",

  // ── Outils par secteur (2026-09-14) ──────────────────────────────────────
  // Vendus par palier sur la page Tarifs (src/constants/planFeatures.
  // OUTILS_PAR_SECTEUR) ; verrouillés ici par `exigeOutil`, qui applique la
  // même immunité de lancement et la même exemption fondateur que les quotas
  // d'annonces — un outil déjà utilisé par un partenaire gratuit ne lui est
  // pas retiré du jour au lendemain, la règle prend effet à la date prévue.
  tarifsSaisonniers: "business", // loueur
  promotions:        "business", // loueur, vendeur
  journalVehicule:   "business",        // gestion de parc : entretien, incidents
  // Ouvert à TOUS les partenaires (décision de l'exploitant, 2026-12-01) :
  // c'est la porte d'entrée de l'intégration d'une flotte ; le réserver au
  // plan Business obligeait un nouveau loueur à saisir 30 véhicules un par un.
  importFlotte:      "free",            // import CSV / Excel / Google Sheets
  showroom:          "business",        // page showroom publique personnalisée
  crmLeadsDevis:     "business",        // leads et devis du PMS
  // Partage de la vitrine : lien à partager, lien court /p/<nom>, QR code,
  // liens par canal (découpage des formules, exploitant 31/12/2026). La PAGE
  // /partner/<id> reste publique à tous les paliers : les clients doivent
  // voir qui publie l'annonce ; ce qui s'achète, c'est l'outil de partage.
  lienCourtVitrine:  "business",
  // Découpage des formules (exploitant 31/12/2026) : le Gratuit garde ce qu'il
  // faut pour traiter son métier ; ces outils de gestion ouvrent au Pro.
  maFlotte:          "business",        // ex-« Ma flotte » : prospects/devis, vitrine, score (onglets Outils Pro de Mon espace)
  fichierClients:    "business",        // onglet Clients (fichier et historique des clients)
  multiEntreprises:  "business",        // plusieurs entreprises — le Gratuit garde la sienne
  // Plusieurs prix pour un même véhicule d'export, un par Incoterm (FOB, CIF,
  // CFR…). Le partenaire les saisit depuis son tableau de bord importateur ;
  // l'acheteur voit le devis correspondant à l'Incoterm qu'il choisit. Le
  // palier gratuit garde UN prix et UN Incoterm — ce qui suffit pour vendre.
  incotermsMultiples: "business", // exportateur
  // Seuil sous lequel le partenaire est prévenu qu'une pièce va manquer.
  // Premier outil du secteur « pièces », ouvert le 2026-09-14 et resté sans
  // rien à vendre jusqu'ici. Une pièce commandée mais indisponible, c'est une
  // commande annulée : sur un catalogue de plusieurs centaines de références,
  // personne ne surveille les compteurs à la main.
  alerteStockBas:     "business", // pièces
  // Import d'un catalogue de pièces par fichier — jumeau d'`importFlotte`,
  // vendu séparément : un vendeur de pièces n'achète pas l'import de flotte.
  importCatalogue:    "free",            // pièces — ouvert à tous (2026-12-01), jumeau d'importFlotte
  // Un forfait de livraison PAR ZONE de pays, au lieu d'un forfait unique
  // pour tout le corridor. Sans lui, livrer dans sa propre ville coûte au
  // client le même prix qu'à l'autre bout de l'Afrique de l'Ouest : le
  // partenaire perd les commandes proches et perd de l'argent sur les
  // lointaines.
  fraisPortParZone:   "business",        // pièces
  // État des lieux photo au départ et au retour d'une location. La caution
  // est le premier motif de friction du secteur : sans preuve horodatée, une
  // retenue se discute parole contre parole et l'administration arbitre à
  // l'aveugle.
  etatDesLieux:       "business",        // loueur
  // Paliers de prix dégressifs par nombre de participants. Les groupes font
  // le gros du chiffre en loisirs — un club, une famille élargie, une sortie
  // d'entreprise — et c'est là que le partenaire n'avait aucun levier : un
  // prix par personne identique pour deux plongeurs comme pour quinze.
  tarifsGroupe:       "business",        // loisirs
  // Documents pro (2026-11-30) : contrat standard gratuit ; envoi au client,
  // signature en ligne et logo = Essentiel ; facture client = Essentiel ;
  // clauses personnalisées = Business.
  documentsClient:    "business",
  factureClient:      "business",
  clausesContrat:     "business",
  // Lots 2-3 (2026-11-30) : le partenaire téléverse SON contrat (VIT AUTO le
  // précède d'une page de conditions particulières remplie automatiquement),
  // et exporte son registre de factures, avoirs et reçus pour son comptable.
  // Les autres documents (devis, bon de livraison, ordre de mission,
  // décharge, bon de commande, proforma, mandat, colisage) suivent la règle
  // du contrat : brouillon téléchargeable gratuit, envoi et signature en
  // ligne avec `documentsClient`.
  contratTeleverse:   "business",
  exportComptable:    "business",
  // Proposer une nouvelle date plutôt que d'annuler. Une sortie annulée pour
  // météo ne rapporte rien — le client est remboursé, le partenaire a mobilisé
  // matériel et équipe pour rien. Une sortie reportée se facture.
  reportSeance:       "business",        // loisirs
  // Un supplément par zone desservie. Le chauffeur avait quatre tarifs et UNE
  // zone en texte libre : un transfert aéroport était facturé comme une course
  // intra-ville, donc refusé ou perdu. Premier outil du secteur au palier
  // Essentiel, qui n'avait rien.
  zonesTarifairesChauffeur: "business", // chauffeur
  // Contrat de mise à disposition : remise par palier d'engagement et
  // découpage du total en échéances mensuelles. Le tarif au mois existait
  // depuis le 2026-09-16, mais douze mois coûtaient douze fois un mois et se
  // payaient d'un bloc — aucune entreprise ne signe à ces conditions. C'est le
  // revenu récurrent, ce que cherche tout chauffeur professionnel.
  miseADisposition:   "business",        // chauffeur
  // Billet à QR code scanné à l'arrivée. Un litige de présence se tranche
  // aujourd'hui parole contre parole, et le partenaire perd des deux côtés :
  // il rembourse une place qu'il a tenue libre, ou il garde un client
  // mécontent. Premier outil du palier Premium hors avantages transversaux.
  billetQrCode:       "business",        // loisirs — tous les outils métier sont dans le Pro (2026-12-11)
};

// Sièges d'équipe INCLUS, titulaire compris. `business` en ouvre trois : un
// gérant et deux agents, la taille réelle d'une agence de location. Le palier
// gratuit vaut 1 — c'est-à-dire le titulaire seul, donc aucune équipe.
export const PLAN_SEATS = {
  free:            1,
  individuel_plus: 3,   // ancien Essentiel, traité comme le Pro
  business:        3,
  exportateur:     10,
};

// Délai de PREMIÈRE réponse annoncé au partenaire, en heures. Ce n'est pas un
// délai de résolution : promettre une résolution dépend du problème, promettre
// une première réponse ne dépend que de l'organisation du support.
export const PLAN_SUPPORT_SLA_HOURS = {
  free:            72,
  individuel_plus: 24,
  business:        24,
  exportateur:     4,
};

// Quota d'appels d'API par heure et par clé. Volontairement bas : l'API sert à
// synchroniser une flotte, pas à balayer le catalogue. Un partenaire qui a
// besoin de davantage passe par le support, ce qui donne l'occasion de
// comprendre son usage.
export const API_RATE_LIMIT_PER_HOUR = 300;

// `plan` peut valoir null/undefined (aucun abonnement) — traité comme "free".
export const planOuvre = (plan, feature) => {
  const min = FEATURE_MIN_PLAN[feature];
  if (!min) return false; // fonctionnalité inconnue : refus, jamais ouverture
  return planRank(plan) >= PLAN_RANK[min];
};

// ── Secteurs cumulables ────────────────────────────────────────────────────
// Un secteur (location, vente, export, chauffeur, loisirs) est une IDENTITÉ
// validée par l'administration, jamais un droit qu'un plan ouvre. Ce que le
// plan fixe, c'est COMBIEN de secteurs un même compte peut cumuler : l'agence
// qui loue ET vend relève de Business, le groupe qui loue, vend et exporte du
// palier supérieur. `null` = sans limite.
export const PLAN_SECTEURS = {
  free:            1,
  individuel_plus: 2,
  business:        2,
  exportateur:     null,
};

// ── Quota d'annonces ACTIVES par secteur ───────────────────────────────────
// Compte les annonces en attente ou approuvées (brouillons, archivées,
// vendues, rejetées exclues). Le quota ne dépublie jamais l'existant : il
// bloque uniquement la publication AU-DELÀ, à la création. `null` = illimité.
export const PLAN_QUOTA_ANNONCES = {
  free:            5,
  individuel_plus: 100,
  business:        100,
  exportateur:     null,
};

// Immunité de lancement : jusqu'à cette date, tout partenaire publie sans
// quota, quel que soit son plan — même geste et même durée que l'offre
// Partenaire Fondateur et que la vitrine partenaires gratuite
// (spotlightEngine.FIN_VITRINE_PARTENAIRES_GRATUITE). Comparée à l'instant de
// la requête : la règle reprend d'elle-même, sans redéploiement. Au-delà, les
// Partenaires Fondateurs restent exemptés pendant leurs douze mois.
// 2026-12-11 — SUPPRIMÉE par l'exploitant (« tout de suite ») : le quota du
// palier s'applique dès la mise en production. Date conservée dans le passé
// plutôt que le mécanisme supprimé (les tests l'injectent).
export const FIN_IMMUNITE_QUOTAS = new Date("2026-12-11T00:00:00Z");

// ── Fin de l'immunité sur les OUTILS — décision de l'exploitant, 2026-09-27 ─
//
// Distincte de l'immunité sur les quotas ci-dessus, et volontairement :
//  · les QUOTAS d'annonces restent immunisés jusqu'au 10/09/2027 — on ne
//    retire pas à un partenaire des annonces déjà en ligne ;
//  · les OUTILS d'abonnement sont verrouillés DÈS MAINTENANT. « Tous les
//    outils ne font pas partie de l'offre partenaire : pour l'instant tout
//    partenaire doit utiliser les outils strictement nécessaires et offerts. »
//
// Ce qui reste ouvert à tous n'est pas défini ici mais par ABSENCE de
// `FEATURE_MIN_PLAN` : le socle (voir src/constants/planFeatures.js,
// SOCLE_GRATUIT et GRATUIT_PAR_SECTEUR) n'a aucune entrée dans la matrice,
// donc aucune garde ne le ferme. Le planning et les indisponibilités d'un
// chauffeur, les créneaux et la capacité d'une séance, le suivi de stock, la
// page de vitrine publique : toujours gratuits.
//
// Les deux autres passe-droits d'`outilOuvert` demeurent : un administrateur
// agit sur les annonces de n'importe quel partenaire, et un Partenaire
// Fondateur en cours a tout — c'est l'offre signée.
//
// ⚠️ La date reste une CONSTANTE plutôt qu'une suppression du mécanisme :
// elle documente la décision, et les tests peuvent encore exercer la période
// d'immunité en injectant une date antérieure (`{ maintenant: () => … }`).
//
// 2026-12-08 — décision de l'exploitant (programme de consolidation, étape 2) :
// les outils sont ROUVERTS à tous les partenaires jusqu'au 31/03/2027 inclus,
// le temps du pilote. Aucun tarif ne change ; au-delà, le verrou reprend seul.
//
// `FIN_IMMUNITE_OUTILS` (variable d'environnement, date ISO) ne sert qu'aux
// tests : tests/setup.js la pose dans le passé pour que la suite continue
// d'exercer l'état VERROUILLÉ, celui qui s'appliquera après le pilote.
// 2026-12-11 — SUPPRIMÉE par l'exploitant (« tout de suite ») : plus d'outils
// offerts à part ; ils sont dans l'Espace Pro (abonnement ou Offre Partenaire).
const DATE_FIN_IMMUNITE_OUTILS = "2026-12-11T00:00:00Z";
const finImmuniteOutilsEnv = new Date(process.env.FIN_IMMUNITE_OUTILS || "");
export const FIN_IMMUNITE_OUTILS = Number.isNaN(finImmuniteOutilsEnv.getTime())
  ? new Date(DATE_FIN_IMMUNITE_OUTILS)
  : finImmuniteOutilsEnv;

export const secteursDuPlan      = (plan) => (plan in PLAN_SECTEURS ? PLAN_SECTEURS[plan] : PLAN_SECTEURS.free);
export const quotaAnnoncesDuPlan = (plan) => (plan in PLAN_QUOTA_ANNONCES ? PLAN_QUOTA_ANNONCES[plan] : PLAN_QUOTA_ANNONCES.free);

export const seatsDuPlan     = (plan) => PLAN_SEATS[plan] ?? 1;
export const slaHeuresDuPlan = (plan) => PLAN_SUPPORT_SLA_HOURS[plan] ?? PLAN_SUPPORT_SLA_HOURS.free;
