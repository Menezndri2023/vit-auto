// ═══════════════════════════════════════════════════════════════════════════
// Règlement des sommes dues À VIT GLOBAL — circuit A du référentiel financier
// v1.0 (2026-11-28), phases 3 et 4 : virement bancaire, rapprochement,
// règlements partiels, activation après confirmation.
//
// Trois créances existaient déjà, chacune avec sa propre confirmation
// manuelle ; ce service leur donne UN circuit de règlement commun sans en
// créer une quatrième :
//   - facture de commissions  → Invoice (registre des commissions inchangé) ;
//   - commande d'abonnement   → ligne « pending » de Subscription.paymentHistory ;
//   - commande de mise en avant → ligne non payée de Subscription.boosts ;
//   - frais d'accompagnement import → DossierImport.pack (payés par le client
//     importateur, revenu propre de VIT GLOBAL ; ajouté le 2026-11-29).
//
// Règles tenues ici :
//   - une déclaration de virement n'est jamais une preuve : elle ne compte
//     pas dans le payé et n'active rien ;
//   - seul un administrateur finance confirme, après avoir constaté le crédit
//     (référence bancaire ou preuve, source du rapprochement) ;
//   - le payé = somme des règlements CONFIRMÉS, imputés dans la devise de la
//     créance (conversion saisie, jamais silencieuse) ;
//   - l'abonnement et la mise en avant ne s'activent qu'une fois le montant
//     dû entièrement confirmé, par les fonctions d'activation existantes
//     (subscriptionController) : mêmes durées, mêmes effets, mêmes codes promo.
// Rien ici ne touche aux sommes dues aux partenaires ni aux paiements clients.
// ═══════════════════════════════════════════════════════════════════════════
import mongoose from "mongoose";
import ReglementVitAuto, { TYPES_CIBLE, SOURCES_RAPPROCHEMENT } from "../../models/ReglementVitAuto.js";
import Invoice from "../../models/Invoice.js";
import Subscription from "../../models/Subscription.js";
import { LIBELLE_PLAN } from "../../constants/planFeatures.js";
import DossierImport from "../../models/DossierImport.js";
import Notification from "../../models/Notification.js";
import AuditLog from "../../models/AuditLog.js";
import logger from "../../utils/logger.js";
import { notifyAdmins } from "../../utils/notifyAdmins.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { validateDocumentDataUri } from "../../utils/imageValidation.js";
import { uploadDocument, FOLDERS } from "../../config/imagekit.js";
import { arrondiDevise } from "../payment/montants.js";
import { coordonneesBancaires } from "./configFinance.js";


// Montant et devise d'une commande de mise en avant (anciennes commandes en
// USD reprises telles quelles dans montant/devise, lot 5b 3-0).
const montantBoost = (b) => b?.montant || 0;
const deviseBoost  = (b) => b?.devise || "USD";

export class ReglementError extends Error {
  constructor(status, message, code = null) { super(message); this.name = "ReglementError"; this.status = status; this.code = code; }
}
const refus = (status, message, code) => { throw new ReglementError(status, message, code); };

// Tolérance d'arrondi pour dire « entièrement réglé ».
const EPS = 0.005;
const MAX_DECLARATIONS_EN_ATTENTE = 5;
const MAX_PIECE_OCTETS = 8 * 1024 * 1024;
const MOIS = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
// Noms commerciaux : table unique (constants/planFeatures.js) — plus d'« Abonnement Essentiel » (26/12/2026).
const LIBELLES_PLAN = LIBELLE_PLAN;
const LIBELLES_BOOST = { "24h": "24 heures", "7d": "7 jours", "30d": "30 jours", international: "internationale" };

const estId = (v) => v != null && mongoose.Types.ObjectId.isValid(String(v));
const arrondi = (n, devise = "USD") => arrondiDevise(Number(n) || 0, devise);

/** Référence de paiement d'une commande d'abonnement ou de mise en avant (stable : dérivée de l'_id). */
export function referenceCommande(type, ligne) {
  const prefixe = type === "abonnement" ? "ABO" : "BST";
  const date = ligne?.demandeeLe || ligne?.paidAt || ligne?._id?.getTimestamp?.() || new Date();
  return `VA-${prefixe}-${new Date(date).getFullYear()}-${String(ligne?._id || "").slice(-8).toUpperCase()}`;
}

// ── Lecture d'une créance ──────────────────────────────────────────────────
// Renvoie une vue uniforme : { type, id, entree, partenaireId, reference,
// libelle, du, devise, echeance, statut, ferme, gele, doc, sub, ligne }.
export async function chargerCible({ type, id, entree } = {}) {
  if (!TYPES_CIBLE.includes(type)) refus(400, "Type de somme due inconnu.");
  if (!estId(id)) refus(400, "Identifiant invalide.");

  if (type === "facture_commission") {
    const doc = await Invoice.findById(id);
    if (!doc) refus(404, "Facture introuvable.");
    return {
      type, id: String(doc._id), entree: null, doc,
      partenaireId: String(doc.partner?._id || doc.partner),
      reference: doc.reference,
      libelle: `Facture ${MOIS[doc.month] || ""} ${doc.year}`.replace(/\s+/g, " ").trim(),
      du: arrondi(doc.totalCommission, doc.devise), devise: doc.devise || "USD",
      echeance: doc.dueDate || null, statut: doc.status,
      ferme: ["paid", "cancelled"].includes(doc.status),
      gele: doc.status === "disputed",
    };
  }

  if (type === "frais_import") {
    const doc = await DossierImport.findById(id);
    if (!doc) refus(404, "Dossier d'importation introuvable.");
    const statut = doc.pack?.statut || "a_regler";
    return {
      type, id: String(doc._id), entree: null, doc,
      partenaireId: String(doc.client),
      reference: doc.reference,
      libelle: `Accompagnement import${doc.pack?.code ? ` ${doc.pack.code}` : ""}`,
      du: arrondi(doc.pack?.prix || 0, doc.pack?.devise || "USD"), devise: doc.pack?.devise || "USD",
      echeance: null, statut,
      ferme: ["regle", "offert"].includes(statut),
      gele: doc.statut === "annule",
    };
  }

  if (!estId(entree)) refus(400, "Ligne de commande invalide.");
  const sub = await Subscription.findById(id);
  if (!sub) refus(404, "Commande introuvable.");
  const base = { type, id: String(sub._id), entree: String(entree), sub, partenaireId: String(sub.vendor), devise: "USD", echeance: null, gele: false };

  if (type === "abonnement") {
    const ligne = sub.paymentHistory.id(entree);
    if (!ligne) refus(404, "Commande d'abonnement introuvable.");
    return {
      ...base, ligne,
      reference: ligne.reference || referenceCommande("abonnement", ligne),
      libelle: `Abonnement ${LIBELLES_PLAN[ligne.planTier] || ligne.planTier}${ligne.dureeMois > 1 ? ` — ${ligne.dureeMois} mois` : ""}`,
      // Devise de la commande : MAD pour les prix officiels en dirhams
      // (2026-12-02), USD pour les commandes antérieures.
      devise: ligne.devise || "USD",
      du: arrondi(ligne.amount, ligne.devise || "USD"), statut: ligne.status,
      ferme: ligne.status !== "pending",
    };
  }

  const ligne = sub.boosts.id(entree);
  if (!ligne) refus(404, "Commande de mise en avant introuvable.");
  return {
    ...base, ligne,
    reference: ligne.reference || referenceCommande("boost", ligne),
    libelle: `Mise en avant ${LIBELLES_BOOST[ligne.tier] || ligne.tier}`,
    devise: deviseBoost(ligne),
    du: arrondi(montantBoost(ligne), deviseBoost(ligne)), statut: ligne.isActive ? "active" : ligne.paidAt ? "reglee" : "pending",
    ferme: Boolean(ligne.isActive || ligne.paidAt),
  };
}

export const filtreCible = (c) => (c.type === "facture_commission"
  ? { "cible.type": c.type, "cible.invoice": new mongoose.Types.ObjectId(c.id) }
  : c.type === "frais_import"
    ? { "cible.type": c.type, "cible.dossier": new mongoose.Types.ObjectId(c.id) }
    : { "cible.type": c.type, "cible.subscription": new mongoose.Types.ObjectId(c.id), "cible.entree": new mongoose.Types.ObjectId(c.entree) });

/** Sous-document `cible` d'un règlement, depuis une créance chargée. */
const cibleDoc = (c) => ({
  type: c.type,
  invoice: c.type === "facture_commission" ? c.id : null,
  subscription: ["abonnement", "boost"].includes(c.type) ? c.id : null,
  entree: c.entree,
  dossier: c.type === "frais_import" ? c.id : null,
});
/** Identifiant de la créance visée par un règlement enregistré. */
const idCibleDe = (r) => String(r.cible.invoice || r.cible.subscription || r.cible.dossier);
/** Où le payeur suit cette somme : Finances (partenaire) ou son dossier d'import (client). */
const lienPour = (type, id) => (type === "frais_import" ? `/mes-importations/${id}` : "/vendor/dashboard?tab=finances");

/** État de règlement à partir d'une liste de règlements de la créance. */
export function etatDepuis(cible, reglements) {
  const confirmes = reglements.filter((r) => r.statut === "confirme");
  const declares = reglements.filter((r) => r.statut === "declare");
  // Payé net : imputé moins ce qui a été retiré de la créance par un remboursement.
  const regle = arrondi(confirmes.reduce((s, r) => s + (Number(r.montantImpute) || 0) - (Number(r.montantDesimpute) || 0), 0), cible.devise);
  return {
    du: cible.du,
    devise: cible.devise,
    regle,
    reste: Math.max(arrondi(cible.du - regle, cible.devise), 0),
    enVerification: declares.map((r) => ({ _id: r._id, montantDeclare: r.montantDeclare, deviseDeclaree: r.deviseDeclaree, dateOperation: r.dateOperation, referenceVirement: r.referenceVirement, createdAt: r.createdAt })),
  };
}

export async function etatCible(cible) {
  const reglements = await ReglementVitAuto.find(filtreCible(cible)).lean();
  return etatDepuis(cible, reglements);
}

/** Statut d'une facture d'après les règlements confirmés (contestée/annulée restent figées). */
export function statutFacture(invoice, regle, now = new Date()) {
  if (["cancelled", "disputed"].includes(invoice.status)) return invoice.status;
  const du = Number(invoice.totalCommission) || 0;
  if (regle >= du - EPS) return "paid";
  if (invoice.dueDate && new Date(invoice.dueDate) < now) return "overdue";
  if (regle > 0) return "partially_paid";
  return "pending";
}

// ── Pièces jointes (justificatif du partenaire, preuve de l'administrateur) ─
async function deposer(piece, prefixe) {
  if (!piece?.fichier) return null;
  const check = validateDocumentDataUri(piece.fichier, MAX_PIECE_OCTETS);
  if (!check.ok) refus(400, check.message);
  const envoi = await uploadDocument(piece.fichier, `${FOLDERS.docs}/reglements`, `${prefixe}_${Date.now()}`);
  if (!envoi?.url) refus(503, "Dépôt de la pièce indisponible pour le moment : réessayez, ou enregistrez sans pièce jointe.");
  return { nom: String(piece.nom || "Justificatif").trim().slice(0, 200), url: envoi.url, type: check.detectedType || null };
}

function dateValide(v, { requise, libelle }) {
  if (v == null || v === "") { if (requise) refus(400, `${libelle} requise.`); return null; }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) refus(400, `${libelle} illisible.`);
  if (d.getTime() > Date.now() + 24 * 3600 * 1000) refus(400, `${libelle} : elle ne peut pas être dans le futur.`);
  return d;
}

async function notifierPartenaire(userId, titre, message, lien = "/vendor/dashboard?tab=finances") {
  const notif = await Notification.create({ user: userId, type: "payment_received", titre, message, lien }).catch(() => null);
  if (notif && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", { _id: notif._id, type: notif.type, titre, message, lien: notif.lien, lu: false, createdAt: notif.createdAt });
  }
}

const audit = (actorId, action, reglement, changes) => AuditLog.create({
  userId: actorId, userRole: "admin", action, resource: "ReglementVitAuto", resourceId: String(reglement._id), changes, success: true,
}).catch(nonBloquant("reglementsVitAuto"));

// ═══════════════════════════════════════════════════════════════════════════
// 1. Le partenaire déclare un virement
// ═══════════════════════════════════════════════════════════════════════════
export async function declarerVirement({ user, cible: ref, montant, devise, dateOperation, referenceVirement, justificatif }) {
  const cible = await chargerCible(ref);
  if (cible.partenaireId !== String(user._id)) refus(403, "Cette somme due ne concerne pas votre compte.");
  if (cible.gele) refus(409, "Cette facture est contestée : l'équipe finance revient vers vous avant tout règlement.", "FACTURE_CONTESTEE");
  if (cible.ferme) refus(409, "Cette somme est déjà réglée ou n'est plus en attente.", "DEJA_REGLEE");
  if (!(cible.du > 0)) refus(409, "Aucun montant n'est dû sur cette commande.");

  const coords = await coordonneesBancaires();
  if (!coords.renseignees) refus(409, "Les coordonnées de virement de VIT AUTO ne sont pas encore publiées : contactez le support avant tout virement.", "COORDONNEES_NON_RENSEIGNEES");

  const m = Number(montant);
  if (!Number.isFinite(m) || m <= 0) refus(400, "Indiquez le montant viré (supérieur à zéro).");
  const dev = String(devise || "").trim().toUpperCase();
  if (!coords.devises.includes(dev)) refus(400, `Devise non acceptée sur ce compte. Devises acceptées : ${coords.devises.join(", ")}.`);
  const date = dateValide(dateOperation, { requise: true, libelle: "Date du virement" });
  const refVir = referenceVirement ? String(referenceVirement).trim().slice(0, 120) : null;

  const existants = await ReglementVitAuto.find({ ...filtreCible(cible), statut: "declare" }).lean();
  if (existants.length >= MAX_DECLARATIONS_EN_ATTENTE) refus(409, "Plusieurs déclarations attendent déjà leur vérification : patientez ou contactez le support.");
  const jour = date.toISOString().slice(0, 10);
  if (existants.some((r) => r.montantDeclare === m && r.deviseDeclaree === dev && r.dateOperation?.toISOString().slice(0, 10) === jour)) {
    refus(409, "Ce virement est déjà déclaré (même montant, même date) : il attend sa vérification.", "DECLARATION_EN_DOUBLE");
  }

  const piece = await deposer(justificatif, `virement_${cible.reference}`);
  const reglement = await ReglementVitAuto.create({
    cible: cibleDoc(cible),
    partenaire: user._id, reference: cible.reference, libelle: cible.libelle, montantDu: cible.du, deviseDu: cible.devise,
    origine: "declaration_partenaire", statut: "declare",
    montantDeclare: arrondi(m, dev), deviseDeclaree: dev, dateOperation: date, referenceVirement: refVir, justificatif: piece,
  });
  if (cible.type === "frais_import") {
    // Le dossier affiche « déclaré » au client et au conseiller.
    await DossierImport.updateOne({ _id: cible.id, "pack.statut": { $in: ["a_regler", "declare"] } },
      { $set: { "pack.statut": "declare", "pack.referenceReglement": refVir || cible.reference, "pack.declareLe": new Date() } });
  }

  notifyAdmins(
    "payment_received",
    "Virement déclaré, à rapprocher",
    `${user.firstName || "Un partenaire"} ${user.lastName || ""} déclare un virement de ${reglement.montantDeclare} ${dev} pour ${cible.libelle} (réf. ${cible.reference}). Vérifiez le crédit sur le compte avant de confirmer.`.replace(/\s+/g, " "),
    "/admin?tab=paiements"
  ).catch(nonBloquant("reglementsVitAuto"));

  return { reglement, etat: await etatCible(cible) };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. L'administrateur rapproche : contrôle commun à la confirmation d'une
//    déclaration et à la saisie directe d'un règlement reçu.
// ═══════════════════════════════════════════════════════════════════════════
function controlerRapprochement(cible, etat, saisie, { declare = null, sansReference = false } = {}) {
  const montantConfirme = Number(saisie.montantConfirme);
  if (!Number.isFinite(montantConfirme) || montantConfirme <= 0) refus(400, "Indiquez le montant effectivement reçu sur le compte.");
  const deviseConfirmee = String(saisie.deviseConfirmee || declare?.deviseDeclaree || cible.devise).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(deviseConfirmee)) refus(400, "Devise reçue invalide.");

  let montantImpute; let tauxConversion = null; let sourceTaux = null;
  if (deviseConfirmee === cible.devise) {
    montantImpute = arrondi(montantConfirme, cible.devise);
  } else {
    // Q4 : aucune conversion silencieuse — le montant imputé, le taux et sa source sont saisis.
    montantImpute = Number(saisie.montantImpute);
    tauxConversion = Number(saisie.tauxConversion);
    sourceTaux = saisie.sourceTaux ? String(saisie.sourceTaux).trim().slice(0, 120) : "";
    if (!Number.isFinite(montantImpute) || montantImpute <= 0 || !Number.isFinite(tauxConversion) || tauxConversion <= 0 || !sourceTaux) {
      refus(400, `Reçu en ${deviseConfirmee}, dû en ${cible.devise} : indiquez le montant imputé en ${cible.devise}, le taux appliqué et sa source.`, "CONVERSION_REQUISE");
    }
    montantImpute = arrondi(montantImpute, cible.devise);
  }
  if (montantImpute > etat.reste + EPS) {
    refus(409, `Le montant imputé (${montantImpute} ${cible.devise}) dépasse le reste dû (${etat.reste} ${cible.devise}). Imputez au plus le reste et notez l'écart.`, "DEPASSE_LE_DU");
  }

  const referenceBancaire = saisie.referenceBancaire ? String(saisie.referenceBancaire).trim().slice(0, 120) : null;
  const sourceRapprochement = sansReference ? "confirmation_admin" : saisie.sourceRapprochement;
  if (!sansReference) {
    if (!SOURCES_RAPPROCHEMENT.includes(sourceRapprochement) || sourceRapprochement === "confirmation_admin") {
      refus(400, "Indiquez la source du rapprochement : relevé bancaire, avis de la banque ou autre.");
    }
    if (!referenceBancaire && !saisie.preuve?.fichier) refus(400, "Indiquez la référence de l'opération sur le relevé, ou joignez la preuve.", "PREUVE_REQUISE");
  }

  let ecart = null;
  if (declare && declare.deviseDeclaree === deviseConfirmee) {
    ecart = arrondi(montantConfirme - declare.montantDeclare, deviseConfirmee);
    if (Math.abs(ecart) < EPS) ecart = 0;
  }
  const noteEcart = saisie.noteEcart ? String(saisie.noteEcart).trim().slice(0, 500) : null;
  if (ecart && !noteEcart) refus(400, `Écart de ${ecart} ${deviseConfirmee} entre le déclaré et le reçu : expliquez-le.`, "ECART_A_EXPLIQUER");

  return { montantConfirme: arrondi(montantConfirme, deviseConfirmee), deviseConfirmee, montantImpute, tauxConversion, sourceTaux, referenceBancaire, sourceRapprochement, ecart, noteEcart };
}

/** Confirme une déclaration de virement après constat du crédit. */
export async function confirmerDeclaration({ admin, id, saisie = {} }) {
  if (!estId(id)) refus(400, "Identifiant invalide.");
  const declare = await ReglementVitAuto.findById(id).lean();
  if (!declare) refus(404, "Déclaration introuvable.");
  if (declare.statut !== "declare") refus(409, "Cette déclaration a déjà été traitée.", "DEJA_TRAITEE");
  const cible = await chargerCible({ type: declare.cible.type, id: idCibleDe(declare), entree: declare.cible.entree });
  if (cible.ferme) refus(409, "La somme est déjà réglée : rejetez cette déclaration (trop-perçu à traiter hors plateforme).", "DEJA_REGLEE");
  if (cible.gele) refus(409, "Facture contestée : tranchez la contestation avant d'imputer un règlement.", "FACTURE_CONTESTEE");
  const etat = await etatCible(cible);
  const valeurs = controlerRapprochement(cible, etat, saisie, { declare });
  const preuve = await deposer(saisie.preuve, `rapprochement_${cible.reference}`);

  // Transition atomique : deux administrateurs ne confirment jamais deux fois la même déclaration.
  const reglement = await ReglementVitAuto.findOneAndUpdate(
    { _id: id, statut: "declare" },
    { $set: { ...valeurs, preuve, statut: "confirme", verifiePar: admin?._id ?? null, verifieLe: new Date() } },
    { returnDocument: "after" }
  );
  if (!reglement) refus(409, "Cette déclaration vient d'être traitée par un autre administrateur.", "DEJA_TRAITEE");
  audit(admin?._id ?? null, "reglement.confirme", reglement, { after: valeurs });
  const effet = await appliquerReglements(cible, { actorId: admin?._id ?? null });
  return { reglement, ...effet };
}

/** Enregistre un règlement reçu sans déclaration préalable (constaté sur le relevé). */
export async function saisirReglement({ admin, cible: ref, saisie = {}, sansReference = false, dateOperation = null }) {
  const cible = await chargerCible(ref);
  if (cible.ferme) refus(409, "Cette somme est déjà réglée ou n'est plus en attente.", "DEJA_REGLEE");
  if (cible.gele) refus(409, "Facture contestée : tranchez la contestation avant d'imputer un règlement.", "FACTURE_CONTESTEE");
  const etat = await etatCible(cible);
  if (!(etat.reste > 0)) refus(409, "Rien ne reste à régler.");
  const valeurs = controlerRapprochement(cible, etat, saisie, { sansReference });
  const preuve = await deposer(saisie.preuve, `rapprochement_${cible.reference}`);
  const reglement = await ReglementVitAuto.create({
    cible: cibleDoc(cible),
    partenaire: cible.partenaireId, reference: cible.reference, libelle: cible.libelle, montantDu: cible.du, deviseDu: cible.devise,
    origine: "saisie_admin", statut: "confirme",
    dateOperation: dateValide(dateOperation ?? saisie.dateOperation, { requise: false, libelle: "Date de l'opération" }),
    ...valeurs, preuve, verifiePar: admin?._id ?? null, verifieLe: new Date(),
  });
  audit(admin?._id ?? null, "reglement.saisi", reglement, { after: valeurs });
  const effet = await appliquerReglements(cible, { actorId: admin?._id ?? null });
  return { reglement, ...effet };
}

/** Rejette une déclaration (virement introuvable, montant faux…) avec un motif. */
export async function rejeterDeclaration({ admin, id, motif }) {
  if (!estId(id)) refus(400, "Identifiant invalide.");
  const m = String(motif || "").trim();
  if (m.length < 5) refus(400, "Le motif du rejet est obligatoire (5 caractères au moins) : le partenaire le lira.");
  const reglement = await ReglementVitAuto.findOneAndUpdate(
    { _id: id, statut: "declare" },
    { $set: { statut: "rejete", motifRejet: m.slice(0, 500), verifiePar: admin?._id ?? null, verifieLe: new Date() } },
    { returnDocument: "after" }
  );
  if (!reglement) {
    const existe = await ReglementVitAuto.exists({ _id: id });
    refus(existe ? 409 : 404, existe ? "Cette déclaration a déjà été traitée." : "Déclaration introuvable.", existe ? "DEJA_TRAITEE" : null);
  }
  audit(admin?._id ?? null, "reglement.rejete", reglement, { after: { motif: m } });
  if (reglement.cible.type === "frais_import") {
    const encore = await ReglementVitAuto.exists({ "cible.dossier": reglement.cible.dossier, statut: "declare" });
    if (!encore) await DossierImport.updateOne({ _id: reglement.cible.dossier, "pack.statut": "declare" }, { $set: { "pack.statut": "a_regler" } });
  }
  await notifierPartenaire(reglement.partenaire, "Virement non retrouvé",
    `Votre déclaration de virement de ${reglement.montantDeclare} ${reglement.deviseDeclaree} (réf. ${reglement.reference}) n'a pas été rapprochée : ${m}. La somme reste due ; contactez le support si besoin.`,
    lienPour(reglement.cible.type, idCibleDe(reglement)));
  return { reglement };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2 bis. Remboursement d'un virement reçu — enregistré, jamais exécuté.
//   L'administrateur fait le virement retour depuis la banque de VIT GLOBAL,
//   puis l'enregistre ici (référence + motif obligatoires). Deux cas :
//   - trop-perçu rendu : montantDesimpute = 0, la créance reste soldée ;
//   - règlement annulé (erreur, facture à annuler) : montantDesimpute > 0, la
//     créance redevient due d'autant (une facture repasse « à régler »).
//   Un abonnement ou une mise en avant déjà activés ne sont JAMAIS coupés
//   automatiquement (les contrats ne se modifient pas d'eux-mêmes) : la
//   réponse le signale, la décision reste à l'administrateur.
// ═══════════════════════════════════════════════════════════════════════════
export async function rembourserReglement({ admin, id, montant, montantDesimpute = 0, referenceBancaire, motif, dateOperation = null }) {
  if (!estId(id)) refus(400, "Identifiant invalide.");
  const r = await ReglementVitAuto.findById(id).lean();
  if (!r) refus(404, "Règlement introuvable.");
  if (r.statut !== "confirme") refus(409, "Seul un règlement confirmé (argent reçu) peut être remboursé.", "NON_CONFIRME");

  const dev = r.deviseConfirmee || r.deviseDu;
  const dejaRembourse = Number(r.montantRembourse) || 0;
  const dejaDesimpute = Number(r.montantDesimpute) || 0;
  const m = Number(montant);
  if (!Number.isFinite(m) || m <= 0) refus(400, "Indiquez le montant remboursé (supérieur à zéro).");
  const rembourse = arrondi(m, dev);
  const disponible = arrondi((Number(r.montantConfirme) || 0) - dejaRembourse, dev);
  if (rembourse > disponible + EPS) refus(409, `Au plus ${disponible} ${dev} peuvent encore être remboursés sur ce règlement.`, "DEPASSE_LE_RECU");

  const d = montantDesimpute === "" || montantDesimpute == null ? 0 : Number(montantDesimpute);
  if (!Number.isFinite(d) || d < 0) refus(400, "Montant retiré de la créance invalide (0 pour un trop-perçu rendu).");
  const desimpute = arrondi(d, r.deviseDu);
  const desimputable = arrondi((Number(r.montantImpute) || 0) - dejaDesimpute, r.deviseDu);
  if (desimpute > desimputable + EPS) refus(409, `Au plus ${desimputable} ${r.deviseDu} peuvent être retirés de la créance.`, "DEPASSE_L_IMPUTE");
  if (dev === r.deviseDu && desimpute > rembourse + EPS) refus(400, "Le montant retiré de la créance ne peut pas dépasser le montant remboursé.");

  const refBanque = String(referenceBancaire || "").trim().slice(0, 120);
  if (!refBanque) refus(400, "Indiquez la référence du virement de remboursement (relevé de VIT GLOBAL).", "PREUVE_REQUISE");
  const mot = String(motif || "").trim();
  if (mot.length < 5) refus(400, "Le motif du remboursement est obligatoire (5 caractères au moins) : le partenaire le lira.");
  const date = dateValide(dateOperation, { requise: false, libelle: "Date du remboursement" });

  const ligne = { montant: rembourse, devise: dev, montantDesimpute: desimpute, referenceBancaire: refBanque, motif: mot.slice(0, 500), dateOperation: date, par: admin?._id ?? null, le: new Date() };
  // Garde de concurrence : la mise à jour n'a lieu que si personne n'a
  // remboursé entre la lecture et l'écriture (jamais deux fois le même argent).
  const tel = (v) => (v ? v : { $in: [0, null] });
  const maj = await ReglementVitAuto.findOneAndUpdate(
    { _id: id, statut: "confirme", montantRembourse: tel(r.montantRembourse), montantDesimpute: tel(r.montantDesimpute) },
    { $push: { remboursements: ligne }, $set: { montantRembourse: arrondi(dejaRembourse + rembourse, dev), montantDesimpute: arrondi(dejaDesimpute + desimpute, r.deviseDu) } },
    { returnDocument: "after" }
  );
  if (!maj) refus(409, "Ce règlement vient d'être modifié par un autre administrateur : rechargez.", "DEJA_TRAITEE");
  audit(admin?._id ?? null, "reglement.rembourse", maj, { after: ligne });

  let avertissement = null;
  const cible = { type: r.cible.type, id: idCibleDe(r), entree: r.cible.entree ? String(r.cible.entree) : null, devise: r.deviseDu };
  if (desimpute > 0 && r.cible.type === "facture_commission") {
    const inv = await Invoice.findById(cible.id);
    if (inv) {
      const etat = etatDepuis({ ...cible, du: arrondi(inv.totalCommission, inv.devise) }, await ReglementVitAuto.find(filtreCible(cible)).lean());
      inv.montantRegle = etat.regle;
      const statut = statutFacture({ status: inv.status === "paid" ? "pending" : inv.status, totalCommission: inv.totalCommission, dueDate: inv.dueDate }, etat.regle);
      if (inv.status === "paid" && statut !== "paid") inv.paidAt = null;
      inv.status = statut;
      await inv.save();
      const { synchroniserRegistreFacture } = await import("./facturationCommissions.js");
      await synchroniserRegistreFacture(inv);
    }
  } else if (desimpute > 0 && r.cible.type === "frais_import") {
    avertissement = "Le dossier d'importation reste ouvert : aucune étape n'est annulée automatiquement. Décidez de sa suite avec le conseiller.";
  } else if (desimpute > 0) {
    avertissement = r.cible.type === "abonnement"
      ? "L'abonnement reste actif : aucune résiliation automatique. Ajustez-le vous-même si le remboursement l'exige."
      : "La mise en avant reste active : aucun retrait automatique. Arrêtez-la vous-même si le remboursement l'exige.";
  }
  await notifierPartenaire(r.partenaire, "Remboursement effectué",
    `VIT GLOBAL vous a remboursé ${rembourse} ${dev} sur votre règlement ${r.reference} (virement réf. ${refBanque}) : ${mot}.`,
    lienPour(r.cible.type, cible.id));
  return { reglement: maj, avertissement };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2 ter. Reprise de l'historique (une fois, au démarrage) : les sommes
//   confirmées AVANT ce circuit — bouton « Confirmer » d'un abonnement ou d'une
//   mise en avant payante, facture marquée payée — reçoivent leur règlement
//   confirmé (origine « reprise_historique », source « confirmation_admin »),
//   daté de leur paiement d'origine. Idempotent : une créance qui a déjà un
//   règlement confirmé n'est pas reprise. Rien n'est activé ni notifié.
// ═══════════════════════════════════════════════════════════════════════════
export async function reprendreHistorique() {
  const existants = await ReglementVitAuto.find({ statut: "confirme" }).select("cible").lean();
  const deja = new Set(existants.map((r) => (r.cible.type === "facture_commission" ? `f:${r.cible.invoice}`
    : r.cible.type === "frais_import" ? `frais_import:${r.cible.dossier}` : `${r.cible.type}:${r.cible.entree}`)));
  const base = (champs) => ({
    origine: "reprise_historique", statut: "confirme", moyen: "virement",
    sourceRapprochement: "confirmation_admin", verifiePar: null, ...champs,
  });
  const docs = [];

  for (const inv of await Invoice.find({ status: "paid", totalCommission: { $gt: 0 } }).lean()) {
    if (deja.has(`f:${inv._id}`)) continue;
    const du = arrondi(inv.totalCommission, inv.devise); const devise = inv.devise || "USD";
    const quand = inv.paidAt || inv.updatedAt || inv.createdAt;
    docs.push(base({
      cible: { type: "facture_commission", invoice: inv._id }, partenaire: inv.partner, reference: inv.reference,
      libelle: `Facture ${MOIS[inv.month] || ""} ${inv.year}`.replace(/\s+/g, " ").trim(), montantDu: du, deviseDu: devise,
      montantConfirme: du, deviseConfirmee: devise, montantImpute: du, dateOperation: quand, verifieLe: quand,
    }));
  }

  for (const d of await DossierImport.find({ "pack.statut": "regle", "pack.prix": { $gt: 0 } }).lean()) {
    if (deja.has(`frais_import:${d._id}`)) continue;
    const devise = d.pack.devise || "USD"; const du = arrondi(d.pack.prix, devise);
    const quand = d.pack.regleLe || d.updatedAt || d.createdAt;
    docs.push(base({
      cible: { type: "frais_import", dossier: d._id }, partenaire: d.client, reference: d.reference,
      libelle: `Accompagnement import${d.pack.code ? ` ${d.pack.code}` : ""}`, montantDu: du, deviseDu: devise,
      montantConfirme: du, deviseConfirmee: devise, montantImpute: du, referenceBancaire: d.pack.referenceReglement || null,
      dateOperation: quand, verifieLe: quand,
    }));
  }

  for (const sub of await Subscription.find({ $or: [{ "paymentHistory.status": "completed" }, { "boosts.paidAt": { $ne: null } }] }).lean()) {
    for (const l of sub.paymentHistory || []) {
      if (l.status !== "completed" || !(l.amount > 0) || deja.has(`abonnement:${l._id}`)) continue;
      const dev = l.devise || "USD"; const du = arrondi(l.amount, dev);
      docs.push(base({
        cible: { type: "abonnement", subscription: sub._id, entree: l._id }, partenaire: sub.vendor,
        reference: l.reference || referenceCommande("abonnement", l), libelle: `Abonnement ${LIBELLES_PLAN[l.planTier] || l.planTier}${l.dureeMois === 12 ? " — 12 mois" : ""}`,
        montantDu: du, deviseDu: dev, montantConfirme: du, deviseConfirmee: dev, montantImpute: du, dateOperation: l.paidAt, verifieLe: l.paidAt,
      }));
    }
    for (const b of sub.boosts || []) {
      // Montant 0 = mise en avant incluse dans le plan : rien n'a été payé.
      if (!b.paidAt || !(montantBoost(b) > 0) || deja.has(`boost:${b._id}`)) continue;
      const devB = deviseBoost(b); const du = arrondi(montantBoost(b), devB);
      docs.push(base({
        cible: { type: "boost", subscription: sub._id, entree: b._id }, partenaire: sub.vendor,
        reference: b.reference || referenceCommande("boost", b), libelle: `Mise en avant ${LIBELLES_BOOST[b.tier] || b.tier}`,
        montantDu: du, deviseDu: devB, montantConfirme: du, deviseConfirmee: devB, montantImpute: du, dateOperation: b.paidAt, verifieLe: b.paidAt,
      }));
    }
  }
  if (docs.length) await ReglementVitAuto.insertMany(docs);
  logger.info?.(`[reglementsVitAuto] reprise de l'historique : ${docs.length} règlement(s) confirmé(s) reconstitué(s).`);
  return { repris: docs.length };
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Effet des règlements confirmés sur la créance
// ═══════════════════════════════════════════════════════════════════════════
export async function appliquerReglements(cible, { actorId = null } = {}) {
  const etat = await etatCible(cible);
  const solde = etat.reste <= EPS;

  if (cible.type === "facture_commission") {
    const inv = await Invoice.findById(cible.id);
    const avant = inv.status;
    inv.montantRegle = etat.regle;
    inv.status = statutFacture(inv, etat.regle);
    if (inv.status === "paid" && !inv.paidAt) { inv.paidAt = new Date(); inv.paymentMethod = inv.paymentMethod || "virement"; }
    await inv.save();
    const { synchroniserRegistreFacture } = await import("./facturationCommissions.js");
    await synchroniserRegistreFacture(inv);
    if (inv.status === "paid" && avant !== "paid") {
      // Formule suspendue par cette facture impayée : rétablie (01/01/2027).
      const { retablirFormuleApresReglement } = await import("./facturationFormules.js");
      await retablirFormuleApresReglement(inv).catch(nonBloquant("reglementsVitAuto"));
      inv.relances.push({ type: "paiement_confirme", envoyeeLe: new Date() });
      await inv.save();
      await notifierPartenaire(inv.partner, "Facture réglée", `Votre facture ${inv.reference} est entièrement réglée. Merci.`);
    } else if (inv.status !== "paid") {
      await notifierPartenaire(inv.partner, "Règlement reçu", `Un règlement est imputé sur votre facture ${inv.reference} (total confirmé : ${etat.regle} ${etat.devise}). Reste à régler : ${etat.reste} ${etat.devise}.`);
    }
    return { etat, statut: inv.status, active: false };
  }

  if (cible.type === "frais_import") {
    if (!solde) {
      await notifierPartenaire(cible.partenaireId, "Règlement reçu", `Un règlement est imputé sur les frais d'accompagnement du dossier ${cible.reference}. Reste à régler : ${etat.reste} ${etat.devise}.`, lienPour(cible.type, cible.id));
      return { etat, statut: "partiel", active: false };
    }
    // Solde confirmé : même effet que l'ancienne confirmation du conseiller
    // (statut « réglé », étape « frais réglés »), une seule fois.
    const maj = await DossierImport.findOneAndUpdate(
      { _id: cible.id, "pack.statut": { $nin: ["regle", "offert"] } },
      { $set: { "pack.statut": "regle", "pack.regleLe": new Date() } }, { returnDocument: "after" });
    if (maj && maj.etape !== "pack_regle") {
      const { avancerDossier } = await import("../dossierImportService.js");
      await avancerDossier(maj, "pack_regle", { note: "Frais d'accompagnement reçus — votre conseiller lance les recherches.", par: actorId });
    }
    return { etat, statut: maj ? "active" : "deja_traitee", active: Boolean(maj) };
  }

  if (!solde) {
    await notifierPartenaire(cible.partenaireId, "Règlement reçu", `Un règlement est imputé sur votre commande ${cible.reference}. Reste à régler : ${etat.reste} ${etat.devise} ; ${cible.type === "abonnement" ? "l'abonnement" : "la mise en avant"} s'activera dès le solde reçu.`);
    return { etat, statut: "partiel", active: false };
  }

  // Montant entièrement confirmé : activation par les fonctions existantes.
  const { activerPlanPaye, activerBoostPaye } = await import("../../controllers/subscriptionController.js");
  const sub = await Subscription.findById(cible.id);
  if (cible.type === "abonnement") {
    const ligne = sub.paymentHistory.id(cible.entree);
    const r = await activerPlanPaye(sub, ligne);
    return { etat, statut: r.ok ? "active" : "deja_traitee", active: r.ok, message: r.message };
  }
  const boost = sub.boosts.id(cible.entree);
  const r = await activerBoostPaye(sub, boost);
  logger.info?.(`[reglementsVitAuto] mise en avant ${cible.reference} activée par ${actorId || "système"}`);
  return { etat, statut: r.ok ? "active" : "deja_traitee", active: r.ok, message: r.message };
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. Lectures
// ═══════════════════════════════════════════════════════════════════════════
const resume = (r) => ({
  _id: r._id, reference: r.reference, libelle: r.libelle, statut: r.statut, origine: r.origine,
  cible: r.cible, montantDu: r.montantDu, deviseDu: r.deviseDu,
  montantDeclare: r.montantDeclare, deviseDeclaree: r.deviseDeclaree, dateOperation: r.dateOperation, referenceVirement: r.referenceVirement,
  aJustificatif: Boolean(r.justificatif?.url),
  montantConfirme: r.montantConfirme, deviseConfirmee: r.deviseConfirmee, montantImpute: r.montantImpute,
  verifieLe: r.verifieLe, motifRejet: r.motifRejet, createdAt: r.createdAt,
  montantRembourse: r.montantRembourse || 0, montantDesimpute: r.montantDesimpute || 0,
  remboursements: (r.remboursements || []).map((x) => ({ montant: x.montant, devise: x.devise, montantDesimpute: x.montantDesimpute, referenceBancaire: x.referenceBancaire, motif: x.motif, le: x.le })),
});

/** Ce que le partenaire doit à VIT AUTO, ce qu'il a déclaré, ce qui est confirmé. */
export async function sommesDuesDuPartenaire(userId) {
  const [coordonnees, invoices, sub, reglements, dossiers] = await Promise.all([
    coordonneesBancaires(),
    Invoice.find({ partner: userId }).sort({ year: -1, month: -1 }).limit(60).populate("businessId", "companyName").lean(),
    Subscription.findOne({ vendor: userId }).lean(),
    ReglementVitAuto.find({ partenaire: userId }).sort({ createdAt: -1 }).limit(300).lean(),
    DossierImport.find({ client: userId, "pack.statut": { $in: ["a_regler", "declare"] }, "pack.prix": { $gt: 0 }, statut: { $ne: "annule" } }).select("reference pack").lean(),
  ]);
  const parCle = new Map();
  for (const r of reglements) {
    const cle = r.cible.type === "facture_commission" ? `f:${r.cible.invoice}`
      : r.cible.type === "frais_import" ? `frais_import:${r.cible.dossier}` : `${r.cible.type}:${r.cible.entree}`;
    if (!parCle.has(cle)) parCle.set(cle, []);
    parCle.get(cle).push(r);
  }

  const dues = [];
  for (const inv of invoices) {
    if (inv.status === "cancelled") continue;
    const cible = { type: "facture_commission", id: String(inv._id), devise: inv.devise || "USD", du: arrondi(inv.totalCommission, inv.devise) };
    dues.push({
      type: cible.type, id: cible.id, entree: null, reference: inv.reference,
      libelle: `Facture ${MOIS[inv.month] || ""} ${inv.year}${inv.businessId?.companyName ? ` — ${inv.businessId.companyName}` : ""}`,
      statut: inv.status, echeance: inv.dueDate || null, pdf: `/api/invoices/${inv._id}/pdf`,
      ...etatDepuis(cible, parCle.get(`f:${inv._id}`) || []),
    });
  }
  for (const ligne of sub?.paymentHistory || []) {
    if (ligne.status !== "pending" || !(ligne.amount > 0)) continue;
    const cible = { type: "abonnement", devise: ligne.devise || "USD", du: arrondi(ligne.amount, ligne.devise || "USD") };
    dues.push({
      type: "abonnement", id: String(sub._id), entree: String(ligne._id), reference: ligne.reference || referenceCommande("abonnement", ligne),
      libelle: `Abonnement ${LIBELLES_PLAN[ligne.planTier] || ligne.planTier}${ligne.dureeMois > 1 ? ` — ${ligne.dureeMois} mois` : ""}`, statut: "pending", echeance: null,
      ...etatDepuis(cible, parCle.get(`abonnement:${ligne._id}`) || []),
    });
  }
  for (const ligne of sub?.boosts || []) {
    if (ligne.isActive || ligne.paidAt || !(montantBoost(ligne) > 0)) continue;
    const cible = { type: "boost", devise: deviseBoost(ligne), du: arrondi(montantBoost(ligne), deviseBoost(ligne)) };
    dues.push({
      type: "boost", id: String(sub._id), entree: String(ligne._id), reference: ligne.reference || referenceCommande("boost", ligne),
      libelle: `Mise en avant ${LIBELLES_BOOST[ligne.tier] || ligne.tier}`, statut: "pending", echeance: null,
      ...etatDepuis(cible, parCle.get(`boost:${ligne._id}`) || []),
    });
  }

  for (const d of dossiers) {
    const devise = d.pack.devise || "USD";
    const cible = { type: "frais_import", devise, du: arrondi(d.pack.prix, devise) };
    dues.push({
      type: "frais_import", id: String(d._id), entree: null, reference: d.reference,
      libelle: `Accompagnement import${d.pack.code ? ` ${d.pack.code}` : ""}`, statut: "pending", echeance: null,
      ...etatDepuis(cible, parCle.get(`frais_import:${d._id}`) || []),
    });
  }

  const ouvertes = dues.filter((d) => d.reste > 0 && !["paid", "disputed"].includes(d.statut));
  // Formules et mises en avant commandées, pas encore facturées (01/01/2027) :
  // le partenaire voit ce que sa prochaine facture reprendra. Rien à régler
  // avant la facture — elles ne comptent pas dans le reste dû.
  const { commandesAFacturer } = await import("./facturationFormules.js");
  const aFacturer = (await commandesAFacturer({ partnerId: userId })).map((l) => ({
    reference: l.reference, libelle: l.libelle, montant: l.commissionAmount, devise: l.currency, le: l.createdAt,
  }));
  return {
    aFacturer,
    coordonnees: coordonnees.renseignees ? coordonnees : { renseignees: false, contact: coordonnees.contact },
    dues,
    // Un total PAR DEVISE (28/12/2026) : additionner des DH et des € n'a pas
    // de sens (règle « zéro conversion »).
    totalResteParDevise: ouvertes.reduce((acc, d) => ({ ...acc, [d.devise]: arrondi((acc[d.devise] || 0) + d.reste, d.devise) }), {}),
    reglements: reglements.map(resume),
  };
}

export async function listerReglementsAdmin({ statut = "declare", page = 1, limit = 50 } = {}) {
  const filtre = statut && statut !== "tous" ? { statut } : {};
  const l = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const p = Math.max(Number(page) || 1, 1);
  const [reglements, total] = await Promise.all([
    ReglementVitAuto.find(filtre).sort({ createdAt: statut === "declare" ? 1 : -1 }).skip((p - 1) * l).limit(l)
      .populate("partenaire", "firstName lastName email phone").populate("verifiePar", "firstName lastName").lean(),
    ReglementVitAuto.countDocuments(filtre),
  ]);
  return { reglements, total, page: p, pages: Math.ceil(total / l) };
}

/** Revenus propres de VIT AUTO effectivement reçus (règlements confirmés) et restes dus. */
export async function syntheseRevenusPropres() {
  const [recus, imputes, enVerification, factures, commandes, packs] = await Promise.all([
    // Reçus NETS des remboursements faits par VIT GLOBAL.
    ReglementVitAuto.aggregate([
      { $match: { statut: "confirme" } },
      { $group: { _id: { type: "$cible.type", devise: "$deviseConfirmee" }, montant: { $sum: { $subtract: ["$montantConfirme", { $ifNull: ["$montantRembourse", 0] }] } }, rembourse: { $sum: { $ifNull: ["$montantRembourse", 0] } }, nombre: { $sum: 1 } } },
    ]),
    ReglementVitAuto.aggregate([
      { $match: { statut: "confirme" } },
      { $group: { _id: { type: "$cible.type", devise: "$deviseDu" }, montant: { $sum: { $subtract: ["$montantImpute", { $ifNull: ["$montantDesimpute", 0] }] } } } },
    ]),
    ReglementVitAuto.aggregate([
      { $match: { statut: "declare" } },
      { $group: { _id: "$deviseDeclaree", montant: { $sum: "$montantDeclare" }, nombre: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: { status: { $in: ["pending", "partially_paid", "overdue"] } } },
      { $group: { _id: { status: "$status", devise: "$devise" }, reste: { $sum: { $subtract: ["$totalCommission", { $ifNull: ["$montantRegle", 0] }] } }, nombre: { $sum: 1 } } },
    ]),
    Subscription.aggregate([
      { $project: { plans: { $filter: { input: { $ifNull: ["$paymentHistory", []] }, as: "p", cond: { $and: [{ $eq: ["$$p.status", "pending"] }, { $gt: ["$$p.amount", 0] }] } } },
        boosts: { $filter: { input: { $ifNull: ["$boosts", []] }, as: "b", cond: { $and: [{ $ne: ["$$b.isActive", true] }, { $not: ["$$b.paidAt"] }, { $gt: [{ $ifNull: ["$$b.montant", 0] }, 0] }] } } } } },
      // Nombre seulement : les commandes sont dans plusieurs devises (DH, €,
      // FCFA…) depuis le 2026-12-03, un total unique n'aurait pas de sens.
      { $group: { _id: null, plans: { $sum: { $size: "$plans" } }, boosts: { $sum: { $size: "$boosts" } } } },
    ]),
    DossierImport.countDocuments({ "pack.statut": { $in: ["a_regler", "declare"] }, "pack.prix": { $gt: 0 }, statut: { $ne: "annule" } }),
  ]);
  return {
    recus: recus.map((r) => ({ type: r._id.type, devise: r._id.devise, montant: arrondi(r.montant, r._id.devise), rembourse: arrondi(r.rembourse, r._id.devise), nombre: r.nombre })),
    imputes: imputes.map((r) => ({ type: r._id.type, devise: r._id.devise, montant: arrondi(r.montant, r._id.devise) })),
    enVerification: enVerification.map((r) => ({ devise: r._id, montant: arrondi(r.montant, r._id), nombre: r.nombre })),
    facturesOuvertes: factures.map((r) => ({ statut: r._id.status, devise: r._id.devise, reste: arrondi(r.reste, r._id.devise), nombre: r.nombre })),
    commandesEnAttente: { abonnements: commandes[0]?.plans || 0, boosts: commandes[0]?.boosts || 0, fraisImport: packs },
  };
}
