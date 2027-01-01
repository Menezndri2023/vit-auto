// Miroir d'affichage de server/constants/planFeatures.js (pas de dossier
// partagé entre server/ et src/ dans ce dépôt — même convention que
// src/constants/subscriptionPlans.js).
//
// Sert UNIQUEMENT à annoncer et à composer l'interface. Il n'autorise rien :
// chaque route serveur revérifie le palier de son côté. Une divergence ici ne
// peut donc produire qu'un affichage inexact, jamais un accès indu.
// Formules du 2026-12-11 : Gratuit, Pro (`business`), Premium (`exportateur`).
// `individuel_plus` (ancien Essentiel) n'est plus vendu ; un ancien abonné est
// traité comme un abonné Pro.
export const PLAN_SEATS = {
  free:            1,
  individuel_plus: 3,
  business:        3,
  exportateur:     10,
};

export const PLAN_SUPPORT_SLA_HOURS = {
  free:            72,
  individuel_plus: 24,
  business:        24,
  exportateur:     4,
};

export const API_RATE_LIMIT_PER_HOUR = 300;

// Libellés des refus renvoyés par le serveur (code "PLAN_REQUIS") — l'interface
// affiche le message du serveur tel quel, cette table sert à choisir le bon
// appel à l'action.
// Table COMPLÈTE, identique à server/constants/planFeatures.js (vérifiée par
// server/tests/libellesFormules.test.js, 26/12/2026) — il en manquait 15.
export const FEATURE_MIN_PLAN = {
  statistiques:             "business",
  exportStatistiques:       "exportateur",
  assistancePremium:        "exportateur",
  multiUtilisateurs:        "business",
  accesApi:                 "exportateur",
  rapportMensuel:           "exportateur",
  tarifsSaisonniers:        "business",
  promotions:               "business",
  journalVehicule:          "business",
  importFlotte:             "free",
  showroom:                 "business",
  crmLeadsDevis:            "business",
  lienCourtVitrine:         "business",
  // Découpage des formules (exploitant 31/12/2026), même grille que le serveur.
  maFlotte:                 "business",
  fichierClients:           "business",
  multiEntreprises:         "business",
  incotermsMultiples:       "business",
  alerteStockBas:           "business",
  importCatalogue:          "free",
  fraisPortParZone:         "business",
  etatDesLieux:             "business",
  tarifsGroupe:             "business",
  documentsClient:          "business",
  factureClient:            "business",
  clausesContrat:           "business",
  contratTeleverse:         "business",
  exportComptable:          "business",
  reportSeance:             "business",
  zonesTarifairesChauffeur: "business",
  miseADisposition:         "business",
  billetQrCode:             "business",
};

// Places de la vitrine d'accueil réservées à chaque palier, en rotation
// quotidienne. Miroir de services/carrouselReserve.PLACES_PAR_PLAN.
//
// La vitrine ne montre QUE des annonces de la collection Vehicle — location,
// vente, essai, leasing. Les annonces Import/Export n'y transitent jamais.
export const PLACES_VITRINE_PAR_PLAN = {
  individuel_plus: 1,
  business:        1,
  exportateur:     3,
};

// Durée de l'essai gratuit ouvert par le support.
export const DUREE_ESSAI_JOURS = 30;

// Noms COMMERCIAUX des paliers. Les identifiants (individuel_plus,
// exportateur…) sont figés en base et dans les routes ; seuls les libellés
// changent. « Exportateur » désignait à la fois un palier et un secteur
// d'activité — un loueur professionnel ne savait pas s'il devait prendre
// Business ou Exportateur. Les paliers portent désormais des noms qui ne sont
// ni un métier ni un type d'entité : ils vendent des outils et de la
// visibilité, pas une identité.
export const LIBELLE_PLAN = {
  free:            "Gratuit",
  individuel_plus: "Pro",
  business:        "Pro",
  exportateur:     "Premium",
  entreprise:      "Entreprise",
};

// ── Secteurs cumulables et quota d'annonces — miroir de server/constants/planFeatures.js
// `null` = sans limite.
export const PLAN_SECTEURS = {
  free:            1,
  individuel_plus: 2,
  business:        2,
  exportateur:     null,
};

export const PLAN_QUOTA_ANNONCES = {
  free:            5,
  individuel_plus: 100,
  business:        100,
  exportateur:     null,
};

// Immunité de lancement SUPPRIMÉE le 2026-12-11 (exploitant) : le quota du
// palier s'applique ; l'Offre Partenaire Fondateur en cours en exempte.
export const FIN_IMMUNITE_QUOTAS = new Date("2026-12-11T00:00:00Z");

// ── Outils par secteur, par palier ─────────────────────────────────────────
//
// ⚠️ CHAQUE entrée porte le nom de sa garde serveur (`feature`), et
// planFeatures.coherence.test.js refuse tout outil dont la garde n'existe pas
// dans server/constants/planFeatures.js AU MÊME PALIER.
//
// Pourquoi ce champ existe (audit du 2026-09-26) : la table annonçait
// 25 outils, le serveur n'en verrouillait que 8. Neuf d'entre eux étaient
// invendables pour une raison ou une autre —
//  · déjà GRATUITS pour tous : planning et indisponibilités du chauffeur
//    (Driver.blackoutDates), créneaux et capacité d'une séance
//    (Activity.capacity), report météo (Activity.weatherDependent) ;
//  · INEXISTANTS : « prix face au marché », « tarifs de groupe » ;
//  · réservés à l'ADMINISTRATION : dossier de financement ;
//  · confondus avec le SERVICE lui-même : suivi de dossier import/export,
//    documents LOI — ils viennent de l'accompagnement, pas d'un abonnement ;
//  · dépendant d'un autre mécanisme : « mise en avant dans la rubrique »,
//    que le moteur attribue au mérite et aux boosts, jamais au plan.
//
// Ils ont été retirés plutôt que déplacés : un partenaire qui souscrit pour
// une fonction qu'il avait déjà ne s'en aperçoit qu'une fois, et ne renouvelle
// pas. Les secteurs sans outil propre à un palier n'ont PAS de case vide : ils
// reçoivent les avantages transversaux (lien court, sièges, export tableur,
// demandes en avance, API), qui sont réels et verrouillés.
export const OUTILS_PAR_SECTEUR = {
  // 2026-12-11 : TOUS les outils métier sont dans l'Espace Pro (`business`) ;
  // le Premium ajoute l'API et les avantages transversaux (export des
  // statistiques, rapport mensuel, support 4 h).
  loueur: {
    business: [
      { key: "outil.seasonalRates", feature: "tarifsSaisonniers" },
      { key: "outil.promotions",    feature: "promotions" },
      { key: "outil.rentalContract", feature: "documentsClient" },
      { key: "outil.clientInvoice",  feature: "factureClient" },
      { key: "outil.contractClauses", feature: "clausesContrat" },
      { key: "outil.fleetMgmt",       feature: "journalVehicule" },
      { key: "outil.conditionReport", feature: "etatDesLieux" },
      { key: "outil.ownContract",     feature: "contratTeleverse" },
      { key: "outil.accountingExport", feature: "exportComptable" },
    ],
    exportateur: [
      { key: "outil.fleetApi", feature: "accesApi" },
    ],
  },
  vendeur: {
    business: [
      { key: "outil.promotions", feature: "promotions" },
      { key: "outil.salesDocuments", feature: "documentsClient" },
      { key: "outil.clientInvoice",  feature: "factureClient" },
      { key: "outil.crmSales",    feature: "crmLeadsDevis" },
      { key: "outil.showroom",    feature: "showroom" },
      { key: "outil.accountingExport", feature: "exportComptable" },
    ],
    exportateur: [
      { key: "outil.salesReport", feature: "rapportMensuel" },
      { key: "outil.stockApi", feature: "accesApi" },
    ],
  },
  exportateur: {
    business: [
      { key: "outil.incoterms", feature: "incotermsMultiples" },
      { key: "outil.importDocuments", feature: "documentsClient" },
      { key: "outil.crmExport",    feature: "crmLeadsDevis" },
    ],
    exportateur: [
      { key: "outil.resellerApi", feature: "accesApi" },
    ],
  },
  chauffeur: {
    // Le planning et les indisponibilités restent GRATUITS.
    business: [
      { key: "outil.driverZones", feature: "zonesTarifairesChauffeur" },
      { key: "outil.clientInvoice", feature: "factureClient" },
      { key: "outil.missionOrder",  feature: "documentsClient" },
      { key: "outil.driverLongTerm", feature: "miseADisposition" },
      { key: "outil.driverCompany",  feature: "multiUtilisateurs" },
      { key: "outil.accountingExport", feature: "exportComptable" },
    ],
    exportateur: [],
  },
  pieces: {
    business: [
      { key: "outil.stockAlert", feature: "alerteStockBas" },
      { key: "outil.partsDocuments", feature: "documentsClient" },
      { key: "outil.clientInvoice",  feature: "factureClient" },
      { key: "outil.shippingZones", feature: "fraisPortParZone" },
      { key: "outil.accountingExport", feature: "exportComptable" },
    ],
    exportateur: [],
  },
  loisirs: {
    // Créneaux, capacité et report météo restent GRATUITS.
    business: [
      { key: "outil.clientInvoice", feature: "factureClient" },
      { key: "outil.waiver",        feature: "documentsClient" },
      { key: "outil.groupRates",        feature: "tarifsGroupe" },
      { key: "outil.sessionReschedule", feature: "reportSeance" },
      { key: "outil.instructorTeam", feature: "multiUtilisateurs" },
      { key: "outil.accountingExport", feature: "exportComptable" },
      { key: "outil.qrTicket", feature: "billetQrCode" },
    ],
    exportateur: [],
  },
};

// ── Ce que le palier GRATUIT donne déjà ────────────────────────────────────
// Annoncé explicitement sur la page Tarifs : un socle qu'on cache donne
// l'impression que tout est payant, et pousse à souscrire pour rien.
export const SOCLE_GRATUIT = [
  { key: "socle.vitrine" },
  { key: "socle.contrat" },
  { key: "socle.messagerie" },
  { key: "socle.revenus" },
];

// Outils gratuits PROPRES à un métier — affichés dans l'onglet du secteur,
// pour que le partenaire voie ce qu'il a avant ce qu'il peut acheter.
export const GRATUIT_PAR_SECTEUR = {
  // Import par fichier ouvert à tous (2026-12-01) : annoncé dans le socle.
  loueur:      [{ key: "socle.planning" }, { key: "outil.fleetImport" }],
  vendeur:     [{ key: "outil.fleetImport" }],
  exportateur: [{ key: "socle.unIncoterm" }, { key: "outil.exportImport" }],
  chauffeur:   [{ key: "socle.planning" }, { key: "socle.zonesDesservies" }, { key: "outil.driversImport" }],
  loisirs:     [{ key: "socle.creneaux" }, { key: "socle.meteo" }, { key: "outil.activitiesImport" }],
  pieces:      [{ key: "socle.stock" }, { key: "outil.partsImport" }],
};


// Tarif annuel (exploitant, 2026-12-17) : 12 mois pour le prix de 10
// (« 2 mois offerts »). Même valeur côté serveur :
// server/controllers/subscriptionController.js (MOIS_FACTURES_PAR_AN).
export const MOIS_FACTURES_PAR_AN = 10;
// Durées proposées (exploitant, 01/01/2027) : 1, 6 ou 12 mois — 6 mois au prix
// de 5, 12 au prix de 10. Miroir de server/constants/subscriptionPlans.js.
export const DUREES_ABONNEMENT = [1, 6, 12];
export const MOIS_FACTURES = { 1: 1, 6: 5, 12: MOIS_FACTURES_PAR_AN };
