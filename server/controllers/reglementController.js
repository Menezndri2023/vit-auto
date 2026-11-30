// Règlement des sommes dues à VIT GLOBAL (référentiel financier v1.0) —
// points d'entrée HTTP. Toute la logique est dans
// services/finance/reglementsVitAuto.js.
import logger from "../utils/logger.js";
import ReglementVitAuto from "../models/ReglementVitAuto.js";
import {
  ReglementError, declarerVirement, confirmerDeclaration, saisirReglement, rejeterDeclaration, rembourserReglement,
  sommesDuesDuPartenaire, listerReglementsAdmin, syntheseRevenusPropres,
} from "../services/finance/reglementsVitAuto.js";
import { coordonneesBancaires } from "../services/finance/configFinance.js";
import { generateGenericReceiptPDF } from "../utils/pdfGenerator.js";
import { COMPANY_LEGAL } from "../constants/company.js";
import { signerDocumentsDansPayload } from "../utils/signerDocuments.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
function repondreErreur(res, err, contexte) {
  if (err instanceof ReglementError) return res.status(err.status).json({ message: err.message, code: err.code });
  logger.error(`${contexte}:`, err);
  return res.status(500).json({ message: "Erreur serveur." });
}

const cibleDuCorps = (b = {}) => ({ type: b.cible?.type, id: b.cible?.id, entree: b.cible?.entree || null });

// ── Partenaire ──────────────────────────────────────────────────────────────
export const mesSommesDues = async (req, res) => {
  try { res.json(await sommesDuesDuPartenaire(req.user._id)); }
  catch (err) { repondreErreur(res, err, "mesSommesDues"); }
};

export const declarer = async (req, res) => {
  try {
    const b = req.body || {};
    const r = await declarerVirement({
      user: req.user, cible: cibleDuCorps(b), montant: b.montant, devise: b.devise,
      dateOperation: b.dateOperation, referenceVirement: b.referenceVirement, justificatif: b.justificatif,
    });
    res.status(201).json({ ...r, message: "Virement déclaré. Il sera rapproché de nos relevés ; la somme reste due jusqu'à cette vérification." });
  } catch (err) { repondreErreur(res, err, "declarerVirement"); }
};

// Reçu d'un règlement CONFIRMÉ (pièce remise au partenaire ; la facture
// fiscale définitive reste soumise à la politique fiscale, §16).
export const recuReglement = async (req, res) => {
  try {
    const r = await ReglementVitAuto.findById(req.params.id).populate("partenaire", "firstName lastName email").lean();
    if (!r) return res.status(404).json({ message: "Règlement introuvable." });
    const proprietaire = String(r.partenaire?._id) === String(req.user._id);
    if (!agitEnAdmin(req, "finance") && !proprietaire) return res.status(403).json({ message: "Accès refusé." });
    if (r.statut !== "confirme") return res.status(409).json({ message: "Seul un règlement confirmé donne lieu à un reçu." });
    const coords = await coordonneesBancaires();
    generateGenericReceiptPDF({
      titreDocument: "REÇU DE RÈGLEMENT",
      reference: `REG-${String(r._id).slice(-8).toUpperCase()}`,
      paidAt: r.verifieLe,
      method: "Virement bancaire",
      referencePayeur: r.referenceVirement || r.referenceBancaire || null,
      beneficiaire: coords.beneficiaire || COMPANY_LEGAL,
      clientName: `${r.partenaire?.firstName || ""} ${r.partenaire?.lastName || ""}`.trim() || "—",
      clientEmail: r.partenaire?.email || "—",
      title: r.libelle || r.reference,
      description: `Référence de paiement : ${r.reference}${r.montantImpute != null && r.deviseConfirmee !== r.deviseDu ? ` — imputé : ${r.montantImpute} ${r.deviseDu}` : ""}`,
      amount: r.montantConfirme,
      currency: r.deviseConfirmee,
      mention: `Reçu attestant la réception des fonds par VIT GLOBAL après rapprochement bancaire. Il ne remplace pas la facture.${
        (r.montantRembourse || 0) > 0 ? ` Remboursé depuis par VIT GLOBAL : ${r.montantRembourse} ${r.deviseConfirmee} (${(r.remboursements || []).map((x) => `réf. ${x.referenceBancaire}`).join(", ")}).` : ""}`,
    }, res);
  } catch (err) { repondreErreur(res, err, "recuReglement"); }
};

// ── Administration (finance) ────────────────────────────────────────────────
export const adminLister = async (req, res) => {
  try { res.json(await listerReglementsAdmin({ statut: req.query.statut || "declare", page: req.query.page, limit: req.query.limit })); }
  catch (err) { repondreErreur(res, err, "adminListerReglements"); }
};

export const adminSynthese = async (_req, res) => {
  try { res.json(await syntheseRevenusPropres()); }
  catch (err) { repondreErreur(res, err, "syntheseRevenusPropres"); }
};

export const adminConfirmer = async (req, res) => {
  try {
    const r = await confirmerDeclaration({ admin: req.user, id: req.params.id, saisie: req.body || {} });
    res.json({ ...r, message: r.active ? "Règlement confirmé : activation faite." : r.etat?.reste > 0 ? `Règlement confirmé. Reste dû : ${r.etat.reste} ${r.etat.devise}.` : "Règlement confirmé : somme soldée." });
  } catch (err) { repondreErreur(res, err, "adminConfirmerReglement"); }
};

export const adminSaisir = async (req, res) => {
  try {
    const b = req.body || {};
    const r = await saisirReglement({ admin: req.user, cible: cibleDuCorps(b), saisie: b, dateOperation: b.dateOperation });
    res.status(201).json({ ...r, message: r.active ? "Règlement enregistré : activation faite." : r.etat?.reste > 0 ? `Règlement enregistré. Reste dû : ${r.etat.reste} ${r.etat.devise}.` : "Règlement enregistré : somme soldée." });
  } catch (err) { repondreErreur(res, err, "adminSaisirReglement"); }
};

export const adminRejeter = async (req, res) => {
  try {
    const r = await rejeterDeclaration({ admin: req.user, id: req.params.id, motif: req.body?.motif });
    res.json({ ...r, message: "Déclaration rejetée ; le partenaire est prévenu." });
  } catch (err) { repondreErreur(res, err, "adminRejeterReglement"); }
};

// Enregistre un remboursement DÉJÀ EXÉCUTÉ depuis la banque de VIT GLOBAL.
export const adminRembourser = async (req, res) => {
  try {
    const b = req.body || {};
    const r = await rembourserReglement({
      admin: req.user, id: req.params.id, montant: b.montant, montantDesimpute: b.montantDesimpute,
      referenceBancaire: b.referenceBancaire, motif: b.motif, dateOperation: b.dateOperation,
    });
    res.json({ ...r, message: `Remboursement enregistré ; le partenaire est prévenu.${r.avertissement ? ` ${r.avertissement}` : ""}` });
  } catch (err) { repondreErreur(res, err, "adminRembourserReglement"); }
};

// Pièce jointe d'un règlement (justificatif du partenaire ou preuve de
// rapprochement) : URL signée, réservée à la finance.
export const adminPiece = async (req, res) => {
  try {
    const r = await ReglementVitAuto.findById(req.params.id).select("justificatif preuve").lean();
    if (!r) return res.status(404).json({ message: "Règlement introuvable." });
    const piece = req.query.quelle === "preuve" ? r.preuve : r.justificatif;
    if (!piece?.url) return res.status(404).json({ message: "Aucune pièce jointe." });
    res.json({ nom: piece.nom, type: piece.type, url: signerDocumentsDansPayload(piece.url) });
  } catch (err) { repondreErreur(res, err, "adminPieceReglement"); }
};
