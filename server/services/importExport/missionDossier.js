// ═══════════════════════════════════════════════════════════════════════════
// LIEN DE MISSION DU RESPONSABLE DU DOSSIER (lot import-export, 25/12/2026)
//
// Plan validé par l'exploitant : chez un exportateur, c'est souvent un
// employé sans compte qui prépare l'export. Le gérant lui envoie un LIEN
// (WhatsApp ou SMS depuis son téléphone) qui montre :
//   · le véhicule (marque, modèle, année, VIN), la destination et les
//     conditions Incoterm convenues ;
//   · l'acheteur en « Prénom I. », SANS téléphone, e-mail ni montant : le
//     gérant reste l'interlocuteur de l'acheteur ;
//   · la liste des documents d'export avec leur état ;
// et qui permet de JOINDRE un document, de DÉCLARER l'expédition, puis de
// METTRE À JOUR le transport. Chaque action passe par la MÊME fonction que
// l'espace de l'exportateur (updateDocuments, markShipped, updateTracking) :
// mêmes contrôles (fichier obligatoire, rapport d'inspection avant le départ,
// validation réservée à VIT AUTO), mêmes messages à l'acheteur.
//
// Le transitaire reste géré à part (assignation, zone Transit). Le lien cesse
// de marcher à la livraison, à l'annulation, en litige, ou quand le gérant le
// recrée.
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "crypto";
import mongoose from "mongoose";
import IETransaction from "../../models/IETransaction.js";
import User from "../../models/User.js";
import { IntervenantError } from "../chauffeur/intervenants.js";
import { invokeController } from "../../utils/invokeController.js";

const JETON_RE = /^[A-Za-z0-9_-]{32,64}$/;
// Paiement confirmé → préparation → expédié → en transit.
export const STATUTS_LIEN_DOSSIER = ["in_escrow", "preparing", "shipped", "in_transit"];
const AVANT_DEPART = ["in_escrow", "preparing"];
const EN_ROUTE = ["shipped", "in_transit"];
export const DOCUMENTS_DOSSIER = {
  commercialInvoice: "Facture commerciale",
  customsDocs:       "Documents douaniers",
  originCertificate: "Certificat d'origine",
  billOfLading:      "Connaissement (B/L)",
  inspectionDocs:    "Documents d'inspection",
  transportBooking:  "Réservation transport",
};
const LIBELLES_STATUT = {
  in_escrow: "Paiement confirmé", preparing: "Préparation export", shipped: "Expédié", in_transit: "En transit",
};
const ETAPES = [["preparing", "Préparation export"], ["shipped", "Expédié"], ["in_transit", "En transit"], ["delivered", "Livré à l'acheteur"]];
const RANG = { in_escrow: 0, preparing: 0, shipped: 1, in_transit: 2, delivered: 3 };
const TYPES_TRANSPORT = ["maritime", "terrestre", "aerien"];

const nouveauJeton = () => crypto.randomBytes(32).toString("base64url");
const origine = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/+$/, "");
const reference = (tx) => `IE-${String(tx._id).slice(-6).toUpperCase()}`;
const prenomInitiale = (u = {}) => {
  const [prenom, ...reste] = String(u.firstName || u.name || "").trim().split(/\s+/);
  const nom = u.lastName || reste.join(" ");
  return [prenom || "", nom ? `${nom.slice(0, 1)}.` : ""].filter(Boolean).join(" ") || null;
};
const titreVehicule = (l = {}) => l.title || [l.make, l.model, l.year].filter(Boolean).join(" ") || "véhicule";

/** Le gérant (exportateur) crée ou recrée le lien du responsable du dossier. */
export async function emettreLienDossier({ transactionId, user, intervenant }) {
  if (!mongoose.Types.ObjectId.isValid(String(transactionId))) throw new IntervenantError(404, "Transaction introuvable.");
  const tx = await IETransaction.findById(transactionId).populate("listing", "title make model year");
  if (!tx) throw new IntervenantError(404, "Transaction introuvable.");
  const estAdmin = user?.role === "admin";
  if (!estAdmin && String(tx.partner) !== String(user?._id || "")) throw new IntervenantError(403, "Accès refusé.");
  if (!STATUTS_LIEN_DOSSIER.includes(tx.status)) {
    throw new IntervenantError(409, ["delivered", "funds_released", "completed"].includes(tx.status)
      ? "Le véhicule est livré : le dossier d'export est terminé."
      : "Pas de lien à cette étape : il sert une fois le règlement confirmé, pour préparer et suivre l'export.", "STATUT_LIEN");
  }
  const jeton = nouveauJeton();
  const prenom = String(intervenant || "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  await IETransaction.updateOne({ _id: tx._id }, {
    $set: { "mission.jeton": jeton, "mission.emisLe": new Date(), "mission.intervenant": prenom, updatedAt: new Date() },
    $push: { statusHistory: { status: tx.status, changedAt: new Date(), changedBy: user?._id || null, note: `Lien du responsable du dossier créé${prenom ? ` pour ${prenom}` : ""}.` } },
  });
  const lien = `${origine()}/mission/${jeton}`;
  const dest = [tx.destCity, tx.destCountry].filter(Boolean).join(", ");
  const message = `Bonjour${prenom ? ` ${prenom}` : ""}, voici le dossier d'export VIT AUTO ${reference(tx)} : ${titreVehicule(tx.listing)}${dest ? `, à destination de ${dest}` : ""}. `
    + `Ouvrez ce lien pour joindre les documents, déclarer l'expédition et mettre à jour le transport : ${lien}`;
  return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: null };
}

/** La transaction de ce jeton, ou null si le jeton n'est pas un lien de dossier. */
export async function trouverDossier(jeton) {
  if (!JETON_RE.test(String(jeton || ""))) return null;
  return IETransaction.findOne({ "mission.jeton": jeton });
}

async function dossierOuvert(jeton) {
  const tx = await trouverDossier(jeton);
  if (!tx || !STATUTS_LIEN_DOSSIER.includes(tx.status) || tx.litigeEnCours) {
    throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  }
  return tx;
}

/** Vue du responsable : véhicule, destination, documents, transport ; ni contact ni montant. */
export async function lireDossier(jeton) {
  const tx = await dossierOuvert(jeton);
  await tx.populate([
    { path: "listing", select: "title make model year vin" },
    { path: "client", select: "firstName lastName name" },
  ]);
  const l = tx.listing || {};
  const c = tx.conditionsIncoterm;
  const inspectionOk = ["fourni", "valide"].includes(tx.documents?.inspectionDocs?.status);
  return {
    type: "dossier",
    reference: reference(tx),
    intervenant: tx.mission?.intervenant || null,
    statut: tx.status,
    statutLibelle: LIBELLES_STATUT[tx.status] || tx.status,
    etapes: ETAPES.map(([cle, libelle], i) => ({ cle, libelle, faite: i < RANG[tx.status], courante: i === RANG[tx.status] })),
    vehicule: titreVehicule(l),
    marque: l.make || null,
    modele: l.model || null,
    annee: l.year || null,
    vin: l.vin || null,
    acheteur: prenomInitiale(tx.client || {}),
    destination: { pays: tx.destCountry || null, ville: tx.destCity || null },
    incoterm: c?.regle ? { regle: c.regle, lieu: c.lieuNomme || null, transport: c.modeTransport || null, convenu: c.statut === "accepte" } : (tx.incoterm ? { regle: tx.incoterm, lieu: null, transport: null, convenu: false } : null),
    documents: Object.entries(DOCUMENTS_DOSSIER).map(([cle, libelle]) => ({ cle, libelle, statut: tx.documents?.[cle]?.status || "en_attente" })),
    transport: {
      transporteur: tx.shipping?.carrier || null,
      suivi: tx.shipping?.trackingNumber || null,
      type: tx.shipping?.shippingType || null,
      etat: tx.shipping?.currentStatus || null,
      arriveePrevue: tx.shipping?.estimatedArrival || null,
      parti: tx.shipping?.shippedAt || null,
    },
    actions: {
      documents: true,
      expedier: AVANT_DEPART.includes(tx.status),
      inspectionRequise: AVANT_DEPART.includes(tx.status) && !inspectionOk,
      suivi: EN_ROUTE.includes(tx.status),
    },
  };
}

// L'exportateur, au nom de qui le responsable agit (mêmes droits que son espace).
async function gerantDe(tx) {
  const u = await User.findById(tx.partner).select("_id role isActive").lean();
  if (!u || u.isActive === false) throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  return u;
}

async function viaEspaceExportateur(tx, nomHandler, body, noteHistorique) {
  const ctrl = await import("../../controllers/ieTransactionController.js");
  const { statusCode, body: rep } = await invokeController(ctrl[nomHandler], { params: { id: String(tx._id) }, body, user: await gerantDe(tx), source: "MISSION" });
  if (statusCode >= 400) throw new IntervenantError(statusCode === 404 ? 409 : statusCode, rep?.message || "Action refusée.", rep?.code || null);
  const qui = tx.mission?.intervenant;
  const maj = await IETransaction.findById(tx._id).select("status").lean();
  await IETransaction.updateOne({ _id: tx._id }, {
    $push: { statusHistory: { status: maj?.status || tx.status, changedAt: new Date(), changedBy: tx.partner, note: `${noteHistorique} — par ${qui || "le responsable du dossier"} (lien de mission).` } },
  });
  return { ok: true, statut: maj?.status || tx.status };
}

/** Joindre un document d'export (fichier obligatoire, jamais « validé » ici). */
export async function deposerDocument(jeton, { document, fichier } = {}) {
  const tx = await dossierOuvert(jeton);
  if (!DOCUMENTS_DOSSIER[document]) throw new IntervenantError(400, "Choisissez le document à joindre.");
  if (!fichier || typeof fichier !== "string") throw new IntervenantError(400, "Joignez le fichier du document.");
  return viaEspaceExportateur(tx, "updateDocuments",
    { documents: { [document]: { status: "fourni", url: fichier, uploadedAt: new Date() } } },
    `Document joint : ${DOCUMENTS_DOSSIER[document]}`);
}

/** Déclarer l'expédition (rapport d'inspection exigé avant le départ). */
export async function declarerExpedition(jeton, { transporteur, suivi, type, depart, arriveePrevue } = {}) {
  const tx = await dossierOuvert(jeton);
  if (!AVANT_DEPART.includes(tx.status)) throw new IntervenantError(409, "L'expédition est déjà déclarée.", "DEJA_EXPEDIE");
  if (!String(transporteur || "").trim()) throw new IntervenantError(400, "Indiquez le transporteur ou la compagnie maritime.");
  return viaEspaceExportateur(tx, "markShipped", {
    carrier: String(transporteur).trim().slice(0, 120),
    trackingNumber: String(suivi || "").trim().slice(0, 120) || null,
    shippingType: TYPES_TRANSPORT.includes(type) ? type : null,
    departureDate: depart || null,
    estimatedArrival: arriveePrevue || null,
  }, "Expédition déclarée");
}

/** Mettre à jour le transport (position, arrivée prévue). */
export async function majTransport(jeton, { etat, arriveePrevue } = {}) {
  const tx = await dossierOuvert(jeton);
  if (!EN_ROUTE.includes(tx.status)) throw new IntervenantError(409, "Déclarez d'abord l'expédition.", "PAS_EXPEDIE");
  const texte = String(etat || "").trim().slice(0, 200);
  if (!texte && !arriveePrevue) throw new IntervenantError(400, "Indiquez où en est le transport.");
  return viaEspaceExportateur(tx, "updateTracking", { currentStatus: texte || null, estimatedArrival: arriveePrevue || null }, `Transport mis à jour${texte ? ` : ${texte}` : ""}`);
}
