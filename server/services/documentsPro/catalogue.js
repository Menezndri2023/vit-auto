// Documents pro — catalogue des types (lots 1 à 3, 2026-11-30).
//
// Chaque type dit : de quelle source il naît (réservation d'un métier donné,
// demande d'achat, dossier d'import), à quel moment il devient possible, qui
// le signe, quel outil de palier il exige, et quels champs le partenaire
// complète. Le service (documentsPro.js) applique ces règles ; l'écran les
// reçoit telles quelles (`possibles`) — aucune règle n'est dupliquée côté
// navigateur.
//
// Paliers (voir constants/planFeatures.js) :
//  • document sans `feature` : brouillon téléchargeable au palier gratuit ;
//    l'envoi au client et la signature en ligne exigent `documentsClient` ;
//  • documents financiers (facture, avoir, reçu d'acompte) : `factureClient`,
//    toujours envoyés, et refusés s'il manque une mention obligatoire ;
//  • état des lieux : `etatDesLieux` (le relevé photo lui-même est Business).

export const STATUTS_LEAD_VENTE = ["TEST_DRIVE_COMPLETED", "CUSTOMER_INTERESTED", "NEGOTIATION", "SALE_PENDING", "SOLD"];
const STATUTS_LEAD_FACTURE = ["SALE_PENDING", "SOLD"];
const IE_FERMES = ["reserved", "cancelled"];
const IE_APRES_OFFRE = ["offer_accepted", "payment_pending", "payment_submitted", "in_escrow", "preparing", "shipped", "in_transit", "delivered", "funds_released", "completed", "disputed"];
const IE_EXPEDITION = ["preparing", "shipped", "in_transit", "delivered", "funds_released", "completed", "disputed"];

const champ = (nom, libelle, extra = {}) => ({ nom, libelle, type: "text", ...extra });
const MOYENS = ["Espèces", "Virement", "Chèque", "Carte", "Mobile money", "Autre"];

// metiers : location | chauffeur | activite | piece (réservation), vente
// (demande d'achat), import (dossier d'import).
export const CATALOGUE = {
  contrat_location: {
    prefixe: "CL", libelle: "Contrat de location", metiers: ["location"], signable: true,
    champs: [
      champ("immatriculation", "Immatriculation", { placeholder: "12345-A-6", max: 20 }),
      champ("kilometrageDepart", "Kilométrage au départ", { type: "number" }),
      champ("carburantDepart", "Carburant au départ", { type: "select", options: ["Plein", "3/4", "1/2", "1/4", "Réserve"] }),
    ],
  },
  etat_des_lieux: {
    prefixe: "EL", libelle: "État des lieux", metiers: ["location"], signable: true, feature: "etatDesLieux",
    parPhase: true,
    champs: [champ("phase", "Moment", { type: "select", options: ["depart", "retour"], libelles: { depart: "Départ", retour: "Retour" }, requis: true })],
  },
  facture: {
    prefixe: "FA", libelle: "Facture", metiers: ["location", "chauffeur", "activite", "piece", "vente"],
    feature: "factureClient", financier: true,
  },
  avoir: {
    prefixe: "AV", libelle: "Avoir", metiers: ["location", "chauffeur", "activite", "piece", "vente"],
    feature: "factureClient", financier: true, multiple: true, depuisFacture: true,
  },
  devis: {
    prefixe: "DV", libelle: "Devis", metiers: ["piece"], avantAcceptation: true,
    champs: [champ("validiteJours", "Validité (jours)", { type: "number", defaut: 15 })],
  },
  bon_livraison: {
    prefixe: "BL", libelle: "Bon de livraison", metiers: ["piece"], signable: true,
    champs: [champ("transporteur", "Transporteur ou livreur", { max: 80 }), champ("colis", "Nombre de colis", { type: "number", defaut: 1 })],
  },
  ordre_mission: {
    prefixe: "OM", libelle: "Ordre de mission", metiers: ["chauffeur"],
    champs: [champ("vehiculeMission", "Véhicule de la mission", { max: 80, placeholder: "Mercedes Classe E noire" }), champ("immatriculation", "Immatriculation", { max: 20 })],
  },
  decharge: {
    prefixe: "DR", libelle: "Décharge de responsabilité", metiers: ["activite"], signable: true,
    champs: [champ("participantsNoms", "Participants (un nom par ligne)", { type: "textarea", max: 1000 })],
  },
  bon_commande: {
    prefixe: "BC", libelle: "Bon de commande", metiers: ["vente"], signable: true,
    champs: [
      champ("prix", "Prix de vente convenu", { type: "number", requis: true }),
      champ("acompte", "Acompte prévu", { type: "number" }),
      champ("vin", "Numéro de châssis (VIN)", { max: 30 }),
      champ("immatriculation", "Immatriculation", { max: 20 }),
      champ("kilometrage", "Kilométrage", { type: "number" }),
      champ("livraisonPrevue", "Date de livraison prévue", { type: "date" }),
      champ("garantie", "Garantie", { max: 200, placeholder: "3 mois moteur et boîte" }),
    ],
  },
  recu_acompte: {
    prefixe: "RA", libelle: "Reçu d'acompte", metiers: ["vente"], feature: "factureClient", financier: true, multiple: true,
    champs: [
      champ("montant", "Montant reçu", { type: "number", requis: true }),
      champ("moyen", "Moyen de règlement", { type: "select", options: MOYENS, requis: true }),
      champ("recuLe", "Reçu le", { type: "date" }),
    ],
  },
  proforma: {
    prefixe: "PF", libelle: "Facture proforma", metiers: ["import"],
    champs: [champ("validiteJours", "Validité (jours)", { type: "number", defaut: 15 })],
  },
  mandat_import: {
    prefixe: "MI", libelle: "Mandat d'importation", metiers: ["import"], signable: true,
  },
  liste_colisage: {
    prefixe: "LC", libelle: "Liste de colisage", metiers: ["import"],
    champs: [
      champ("poidsKg", "Poids total (kg)", { type: "number" }),
      champ("dimensions", "Dimensions (L × l × h)", { max: 60 }),
      champ("contenu", "Contenu et accessoires", { type: "textarea", max: 600, placeholder: "Véhicule, 2 clés, carte grise, roue de secours" }),
      champ("conteneur", "Conteneur ou plomb", { max: 40 }),
    ],
  },
};

/** Un type est-il possible MAINTENANT sur cette source ? null si oui, sinon la raison. */
export function raisonIndisponible(type, src) {
  const t = CATALOGUE[type];
  if (!t || !t.metiers.includes(src.metier)) return "non applicable";
  if (src.kind === "booking") {
    if (src.statut === "cancelled") return "La réservation est annulée.";
    if (src.statut === "pending" && !t.avantAcceptation) return `${t.libelle} : s'émet une fois la demande acceptée.`;
    if (type === "etat_des_lieux" && !src.etatDesLieux?.depart?.faitLe) return "Enregistrez d'abord l'état des lieux de départ (photos, kilométrage, carburant).";
    if (type === "devis" && !["pending", "confirmed"].includes(src.statut)) return "Le devis précède la commande : elle est déjà engagée.";
  }
  if (src.kind === "lead") {
    const ok = type === "facture" || type === "avoir" ? STATUTS_LEAD_FACTURE : STATUTS_LEAD_VENTE;
    if (!ok.includes(src.statut)) return type === "facture" ? "La facture de vente s'émet une fois la vente déclarée." : `${t.libelle} : disponible après l'essai, quand l'acheteur est intéressé.`;
  }
  if (src.kind === "ie") {
    if (IE_FERMES.includes(src.statut)) return "Le dossier doit être confirmé par le vendeur.";
    if (type === "mandat_import" && !IE_APRES_OFFRE.includes(src.statut)) return "Le mandat s'émet une fois l'offre finale acceptée.";
    if (type === "liste_colisage" && !IE_EXPEDITION.includes(src.statut)) return "La liste de colisage s'émet à la préparation de l'export.";
  }
  return null;
}

// ── Textes standard par type ─────────────────────────────────────────────────
// À faire relire par un juriste (voir docs/documents-pro.md). Le partenaire
// n'est engagé que par ce qu'il émet ; VIT AUTO n'est partie à aucun.
export const TEXTES = {
  devis: [
    "Devis gratuit, valable pour la durée indiquée ; au-delà, prix et disponibilité sont à reconfirmer.",
    "La commande devient ferme à l'acceptation du vendeur dans l'espace VIT AUTO.",
    "La pièce est garantie conforme à sa description (état, référence, compatibilité indiquées).",
  ],
  bon_livraison: [
    "Le destinataire vérifie l'état et le nombre des colis à la réception et porte ses réserves sur ce bon.",
    "La signature de ce bon vaut réception de la marchandise, sous réserve des vices cachés.",
  ],
  ordre_mission: [
    "Le chauffeur assure la mission aux date, heure et lieux indiqués, avec un permis valide et en respectant le code de la route.",
    "Toute modification de trajet ou d'horaire est convenue entre le client et le chauffeur avant exécution.",
    "Les frais de péage, de stationnement et de carburant suivent les conditions de l'offre réservée.",
  ],
  decharge: [
    "Le participant déclare être apte physiquement à l'activité et n'avoir aucune contre-indication médicale connue.",
    "Il a reçu les consignes de sécurité, s'engage à les respecter ainsi que les instructions de l'encadrement, et à porter l'équipement fourni.",
    "Il reconnaît que l'activité comporte des risques inhérents et les accepte en connaissance de cause.",
    "Cette décharge ne couvre ni la faute de l'organisateur ni le manquement à ses obligations de sécurité.",
    "Pour un mineur, la décharge est signée par son représentant légal.",
  ],
  bon_commande: [
    "L'acheteur commande le véhicule décrit au prix convenu ; le solde est réglé au vendeur à la livraison, contre remise des documents du véhicule.",
    "L'acompte éventuel est versé directement au vendeur. VIT AUTO n'encaisse aucune somme.",
    "Le vendeur garantit être propriétaire du véhicule, libre de tout gage, et l'exactitude du kilométrage indiqué.",
    "Le transfert de propriété intervient au paiement intégral du prix.",
  ],
  recu_acompte: [
    "Acompte reçu directement par le vendeur, à valoir sur le prix de vente. VIT AUTO n'encaisse aucune somme.",
  ],
  proforma: [
    "Facture proforma : document d'offre, sans valeur de facture. Les droits et taxes à l'importation sont estimés et définitivement fixés par la douane du pays de destination.",
    "Les conditions de livraison suivent l'Incoterm indiqué.",
  ],
  mandat_import: [
    "Le mandant charge le mandataire d'acheter et d'expédier le véhicule décrit, aux conditions de l'offre finale acceptée.",
    "Le mandataire agit au nom et pour le compte du mandant pour les formalités d'export et de transport jusqu'au point convenu par l'Incoterm.",
    "Les droits et taxes d'importation, fixés par la douane de destination, restent à la charge du mandant sauf mention contraire.",
    "Le mandataire informe le mandant de chaque étape (préparation, expédition, arrivée) dans l'espace VIT AUTO.",
  ],
  liste_colisage: [
    "Liste établie par l'expéditeur pour le transport et le dédouanement. Elle ne vaut pas facture.",
  ],
};
