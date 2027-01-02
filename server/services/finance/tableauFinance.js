// ═══════════════════════════════════════════════════════════════════════════
// TABLEAU DE BORD FINANCIER ET RELEVÉ DE COMPTE DU PARTENAIRE (lot F4,
// 02/01/2027)
// ═══════════════════════════════════════════════════════════════════════════
// Ce que VIT AUTO réclame à ses partenaires (commissions, formules, mises en
// avant) et ce qu'il a effectivement reçu, MOIS PAR MOIS et PAR DEVISE — jamais
// additionné entre devises, jamais converti (règle « zéro conversion »).
//
//   · à facturer  : ce qui entrera dans la prochaine facture mensuelle
//                   (réservations terminées non facturées, commissions de vente
//                   et d'import-export, formules et mises en avant commandées) ;
//   · facturé     : total des factures émises, par mois de la facture (hors
//                   factures annulées) ;
//   · encaissé    : règlements CONFIRMÉS reçus sur le compte de VIT GLOBAL,
//                   nets des remboursements, par mois de l'opération — une
//                   déclaration du partenaire ne compte jamais ;
//   · reste dû    : factures ouvertes (émises, en partie réglées, en retard),
//                   dont la part dont l'échéance est passée ;
//   · en vérification : virements déclarés, pas encore rapprochés.
//
// Comptes de test exclus partout, comme dans la Direction.
//
// Relevé de compte : pour UN partenaire et une devise, la suite chronologique
// des factures émises (débit) et des règlements confirmés (crédit), avec le
// solde courant. Solde positif = somme due à VIT AUTO.
// ═══════════════════════════════════════════════════════════════════════════
import mongoose from "mongoose";
import Invoice from "../../models/Invoice.js";
import Booking from "../../models/Booking.js";
import CommissionLedger from "../../models/CommissionLedger.js";
import ReglementVitAuto from "../../models/ReglementVitAuto.js";
import Subscription from "../../models/Subscription.js";
import User from "../../models/User.js";
import { arrondiDevise } from "../payment/montants.js";
import { idsComptesDeTest } from "../../utils/comptesDeTest.js";
import { filtreRegistreAFacturer } from "./facturationCommissions.js";

const JOUR_MS = 24 * 60 * 60 * 1000;
const MOIS = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const OUVERTES = ["pending", "partially_paid", "overdue"];

/** Nom affiché d'un partenaire : raison sociale, nom d'entreprise, sinon prénom et nom. */
export const nomPartenaire = (u) => (u
  ? (u.documentsPro?.raisonSociale || u.business?.companyName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || "—")
  : "—");
const arrondi = (n, devise = "USD") => arrondiDevise(Number(n) || 0, devise);
export const cleMois = (d) => { const x = new Date(d); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`; };

/** Les `nb` derniers mois (clés AAAA-MM), du plus ancien au mois en cours. */
export function derniersMois(maintenant = new Date(), nb = 12) {
  const m = new Date(maintenant);
  return Array.from({ length: nb }, (_, i) => cleMois(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() - (nb - 1 - i), 1)));
}

// Nature d'une somme réclamée : commissions (réservations, ventes,
// import-export), abonnements, mises en avant, accompagnement import.
const NATURE_REGISTRE = { subscription: "abonnements", boost: "misesEnAvant", sale: "commissions", import_export: "commissions" };
const NATURE_REGLEMENT = { facture_commission: "factures", abonnement: "abonnements", boost: "misesEnAvant", frais_import: "accompagnementImport" };

function parDevise(acc, devise) {
  const d = devise || "USD";
  if (!acc.has(d)) {
    acc.set(d, {
      devise: d,
      aFacturer: { commissions: 0, abonnements: 0, misesEnAvant: 0, total: 0, lignes: 0 },
      resteDu: { total: 0, enRetard: 0, factures: 0, facturesEnRetard: 0 },
      enVerification: { montant: 0, nombre: 0 },
      encaisseParNature: { factures: 0, abonnements: 0, misesEnAvant: 0, accompagnementImport: 0 },
      mois: new Map(),
    });
  }
  return acc.get(d);
}
function caseMois(entree, cle) {
  if (!entree.mois.has(cle)) entree.mois.set(cle, { facture: 0, encaisse: 0 });
  return entree.mois.get(cle);
}

export async function tableauFinance({ maintenant = new Date(), nbMois = 12 } = {}) {
  const mois = derniersMois(maintenant, nbMois);
  const [an0, m0] = mois[0].split("-").map(Number);
  const debut = new Date(Date.UTC(an0, m0 - 1, 1));
  const test = await idsComptesDeTest();
  const horsTest = (champ) => (test.length ? { [champ]: { $nin: test } } : {});

  const filtreRegistre = filtreRegistreAFacturer({});
  if (test.length) filtreRegistre.partnerId = { $ne: null, $nin: test };

  const [reservations, registre, facturesPeriode, ouvertes, encaisses, declares, suspendues] = await Promise.all([
    Booking.aggregate([
      { $match: { status: "completed", invoiced: false, commissionAmount: { $gt: 0 }, ...horsTest("client") } },
      { $group: { _id: "$devise", montant: { $sum: "$commissionAmount" }, lignes: { $sum: 1 } } },
    ]),
    CommissionLedger.aggregate([
      { $match: filtreRegistre },
      { $group: { _id: { devise: "$currency", type: "$transactionType" }, montant: { $sum: "$commissionAmount" }, lignes: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: { status: { $ne: "cancelled" }, $expr: { $gte: [{ $add: [{ $multiply: ["$year", 100] }, "$month"] }, an0 * 100 + m0] }, ...horsTest("partner") } },
      { $group: { _id: { devise: "$devise", year: "$year", month: "$month" }, montant: { $sum: "$totalCommission" }, nombre: { $sum: 1 } } },
    ]),
    Invoice.find({ status: { $in: OUVERTES }, ...horsTest("partner") })
      .select("partner devise totalCommission montantRegle dueDate status reference").lean(),
    ReglementVitAuto.aggregate([
      { $match: { statut: "confirme", ...horsTest("partenaire") } },
      { $project: { devise: { $ifNull: ["$deviseConfirmee", "$deviseDu"] }, type: "$cible.type",
        le: { $ifNull: ["$dateOperation", { $ifNull: ["$verifieLe", "$createdAt"] }] },
        net: { $subtract: [{ $ifNull: ["$montantConfirme", 0] }, { $ifNull: ["$montantRembourse", 0] }] } } },
      { $group: { _id: { devise: "$devise", type: "$type", mois: { $dateToString: { format: "%Y-%m", date: "$le" } } }, montant: { $sum: "$net" } } },
    ]),
    ReglementVitAuto.aggregate([
      { $match: { statut: "declare", ...horsTest("partenaire") } },
      { $group: { _id: "$deviseDeclaree", montant: { $sum: "$montantDeclare" }, nombre: { $sum: 1 } } },
    ]),
    Subscription.countDocuments({ "planDetails.suspendueImpaye.facture": { $ne: null }, ...horsTest("vendor") }),
  ]);

  const acc = new Map();
  for (const r of reservations) {
    const e = parDevise(acc, r._id);
    e.aFacturer.commissions += r.montant; e.aFacturer.lignes += r.lignes;
  }
  for (const r of registre) {
    const e = parDevise(acc, r._id.devise);
    e.aFacturer[NATURE_REGISTRE[r._id.type] || "commissions"] += r.montant; e.aFacturer.lignes += r.lignes;
  }
  for (const r of facturesPeriode) {
    const cle = `${r._id.year}-${String(r._id.month).padStart(2, "0")}`;
    if (!mois.includes(cle)) continue;
    caseMois(parDevise(acc, r._id.devise), cle).facture += r.montant;
  }
  const debiteurs = new Map();
  for (const f of ouvertes) {
    const devise = f.devise || "USD";
    const reste = Math.max(0, (f.totalCommission || 0) - (f.montantRegle || 0));
    if (!(reste > 0)) continue;
    const enRetard = f.status === "overdue" || (f.dueDate && new Date(f.dueDate) < maintenant);
    const e = parDevise(acc, devise);
    e.resteDu.total += reste; e.resteDu.factures += 1;
    if (enRetard) { e.resteDu.enRetard += reste; e.resteDu.facturesEnRetard += 1; }
    const cle = `${f.partner}|${devise}`;
    if (!debiteurs.has(cle)) debiteurs.set(cle, { partenaire: String(f.partner), devise, reste: 0, enRetard: 0, factures: 0, plusAncienneEcheance: null });
    const d = debiteurs.get(cle);
    d.reste += reste; d.factures += 1;
    if (enRetard) d.enRetard += reste;
    if (f.dueDate && (!d.plusAncienneEcheance || new Date(f.dueDate) < d.plusAncienneEcheance)) d.plusAncienneEcheance = new Date(f.dueDate);
  }
  for (const r of encaisses) {
    const e = parDevise(acc, r._id.devise);
    if (r._id.mois >= mois[0]) e.encaisseParNature[NATURE_REGLEMENT[r._id.type] || "factures"] += r.montant;
    if (mois.includes(r._id.mois)) caseMois(e, r._id.mois).encaisse += r.montant;
  }
  for (const r of declares) {
    const e = parDevise(acc, r._id);
    e.enVerification.montant += r.montant; e.enVerification.nombre += r.nombre;
  }

  // Débiteurs : les 20 premiers, retard d'abord, puis reste dû.
  const top = [...debiteurs.values()].sort((a, b) => b.enRetard - a.enRetard || b.reste - a.reste).slice(0, 20);
  const users = top.length
    ? await User.find({ _id: { $in: top.map((d) => d.partenaire) } }).select("firstName lastName email business.companyName documentsPro.raisonSociale").lean()
    : [];
  const parId = new Map(users.map((u) => [String(u._id), u]));

  const courant = mois.at(-1);
  const devises = [...acc.values()].map((e) => {
    const r = (n) => arrondi(n, e.devise);
    return {
      devise: e.devise,
      aFacturer: { commissions: r(e.aFacturer.commissions), abonnements: r(e.aFacturer.abonnements), misesEnAvant: r(e.aFacturer.misesEnAvant),
        total: r(e.aFacturer.commissions + e.aFacturer.abonnements + e.aFacturer.misesEnAvant), lignes: e.aFacturer.lignes },
      resteDu: { total: r(e.resteDu.total), enRetard: r(e.resteDu.enRetard), factures: e.resteDu.factures, facturesEnRetard: e.resteDu.facturesEnRetard },
      enVerification: { montant: r(e.enVerification.montant), nombre: e.enVerification.nombre },
      moisCourant: { facture: r(e.mois.get(courant)?.facture), encaisse: r(e.mois.get(courant)?.encaisse) },
      periode: {
        facture: r(mois.reduce((t, k) => t + (e.mois.get(k)?.facture || 0), 0)),
        encaisse: r(mois.reduce((t, k) => t + (e.mois.get(k)?.encaisse || 0), 0)),
        encaisseParNature: Object.fromEntries(Object.entries(e.encaisseParNature).map(([k, v]) => [k, r(v)])),
      },
      mois: mois.map((k) => ({ mois: k, facture: r(e.mois.get(k)?.facture), encaisse: r(e.mois.get(k)?.encaisse) })),
    };
  }).sort((a, b) => (b.resteDu.total + b.aFacturer.total + b.periode.facture) - (a.resteDu.total + a.aFacturer.total + a.periode.facture) || a.devise.localeCompare(b.devise));

  return {
    genereLe: maintenant,
    depuis: debut,
    mois,
    devises,
    formulesSuspendues: suspendues,
    debiteurs: top.map((d) => {
      const u = parId.get(d.partenaire);
      return {
        partenaire: { _id: d.partenaire, nom: u ? nomPartenaire(u) : "Compte supprimé", email: u?.email || null },
        devise: d.devise, reste: arrondi(d.reste, d.devise), enRetard: arrondi(d.enRetard, d.devise), factures: d.factures,
        plusAncienneEcheance: d.plusAncienneEcheance,
        joursDeRetard: d.enRetard > 0 && d.plusAncienneEcheance ? Math.max(0, Math.floor((maintenant - d.plusAncienneEcheance) / JOUR_MS)) : 0,
      };
    }),
    exclus: { comptesTest: test.length },
  };
}

// ── Relevé de compte ───────────────────────────────────────────────────────

const LIBELLE_TYPE = { abonnement: "Abonnement", boost: "Mise en avant", frais_import: "Accompagnement import" };

/** Bornes de période : dates AAAA-MM-JJ (incluses). Par défaut : 12 derniers mois. */
export function bornesReleve({ depuis, jusqua } = {}, maintenant = new Date()) {
  const date = (v) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return null;
    const d = new Date(`${v}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const fin = date(jusqua) ? new Date(date(jusqua).getTime() + JOUR_MS) : new Date(maintenant);
  // Par défaut : les 12 mois qui se terminent au dernier jour inclus.
  const dernier = new Date(fin.getTime() - 1);
  const debut = date(depuis) || new Date(Date.UTC(dernier.getUTCFullYear(), dernier.getUTCMonth() - 11, 1));
  return debut < fin ? { debut, fin } : { debut: new Date(fin.getTime() - JOUR_MS), fin };
}

/**
 * Mouvements du compte d'un partenaire, toutes devises, du plus ancien au plus
 * récent : facture émise (débit), facture annulée (crédit du même montant),
 * règlement confirmé (crédit, dans la devise de la somme réglée), règlement
 * remboursé (débit de la part retirée du payé). Les commandes anciennes
 * réglées par virement (avant la facture mensuelle) apparaissent avec leur
 * règlement, pour que le solde reste juste.
 */
async function mouvementsDuPartenaire(partnerId) {
  const id = new mongoose.Types.ObjectId(String(partnerId));
  const [factures, reglements] = await Promise.all([
    Invoice.find({ partner: id }).select("reference month year devise totalCommission createdAt status decisionStatut businessId")
      .populate("businessId", "companyName").limit(0).lean(),
    ReglementVitAuto.find({ partenaire: id, statut: "confirme" }).limit(0).lean(),
  ]);
  const m = [];
  for (const f of factures) {
    const devise = f.devise || "USD";
    const libelle = `Facture ${MOIS[f.month] || ""} ${f.year}${f.businessId?.companyName ? ` — ${f.businessId.companyName}` : ""}`;
    m.push({ date: f.createdAt, nature: "facture", reference: f.reference, libelle, mois: f.month, annee: f.year, entite: f.businessId?.companyName || null, devise, debit: arrondi(f.totalCommission, devise), credit: 0 });
    if (f.status === "cancelled") {
      m.push({ date: f.decisionStatut?.le || f.createdAt, nature: "annulation", reference: f.reference,
        libelle: `Annulation de la facture${f.decisionStatut?.motif ? ` — ${f.decisionStatut.motif}` : ""}`, motif: f.decisionStatut?.motif || null, devise, debit: 0, credit: arrondi(f.totalCommission, devise) });
    }
  }
  // Commandes réglées hors facture (ancien circuit) : un débit par commande.
  const commandesVues = new Set();
  for (const r of reglements.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))) {
    const devise = r.deviseDu || "USD";
    const le = r.dateOperation || r.verifieLe || r.createdAt;
    if (r.cible?.type && r.cible.type !== "facture_commission") {
      const cle = `${r.cible.type}:${r.cible.entree || r.cible.dossier}`;
      if (!commandesVues.has(cle)) {
        commandesVues.add(cle);
        // La commande précède toujours son règlement dans le relevé.
        const dateCommande = new Date(Math.min(new Date(r.createdAt).getTime(), new Date(le).getTime()));
        m.push({ date: dateCommande, nature: "commande", reference: r.reference,
          libelle: r.libelle || LIBELLE_TYPE[r.cible.type] || "Commande", type: r.cible.type, devise, debit: arrondi(r.montantDu ?? r.montantImpute, devise), credit: 0 });
      }
    }
    const refBanque = r.referenceBancaire || r.referenceVirement || null;
    m.push({ date: le, nature: "reglement", reference: r.reference, referenceBancaire: refBanque,
      libelle: `Règlement reçu${refBanque ? ` — réf. ${refBanque}` : ""}`,
      devise, debit: 0, credit: arrondi(r.montantImpute ?? r.montantConfirme, devise) });
    for (const x of r.remboursements || []) {
      if (!(x.montantDesimpute > 0)) continue;
      m.push({ date: x.dateOperation || x.le, nature: "remboursement", reference: r.reference,
        libelle: `Remboursement — ${x.motif}`, motif: x.motif, devise, debit: arrondi(x.montantDesimpute, devise), credit: 0 });
    }
  }
  // Ordre stable : date, puis débit avant crédit le même instant.
  return m.sort((a, b) => new Date(a.date) - new Date(b.date) || (b.debit > 0) - (a.debit > 0));
}

/**
 * Relevé de compte d'un partenaire sur une période : par devise, solde
 * d'ouverture, mouvements de la période avec solde courant, totaux, solde de
 * clôture. Aucune conversion entre devises.
 */
export async function releveDeCompte(partnerId, periode = {}, maintenant = new Date()) {
  const { debut, fin } = bornesReleve(periode, maintenant);
  const mouvements = await mouvementsDuPartenaire(partnerId);
  const comptes = new Map();
  for (const mv of mouvements) {
    if (!comptes.has(mv.devise)) comptes.set(mv.devise, { devise: mv.devise, soldeOuverture: 0, totalDebit: 0, totalCredit: 0, lignes: [] });
    const c = comptes.get(mv.devise);
    const d = new Date(mv.date);
    if (d >= fin) continue;
    if (d < debut) { c.soldeOuverture += mv.debit - mv.credit; continue; }
    c.totalDebit += mv.debit; c.totalCredit += mv.credit;
    c.lignes.push(mv);
  }
  const devises = [...comptes.values()].map((c) => {
    const r = (n) => arrondi(n, c.devise);
    let solde = c.soldeOuverture;
    const lignes = c.lignes.map((l) => { solde += l.debit - l.credit; return { ...l, solde: r(solde) }; });
    return { devise: c.devise, soldeOuverture: r(c.soldeOuverture), totalDebit: r(c.totalDebit), totalCredit: r(c.totalCredit), soldeCloture: r(solde), lignes };
  }).filter((c) => c.lignes.length || c.soldeOuverture !== 0)
    .sort((a, b) => a.devise.localeCompare(b.devise));
  return { depuis: debut, jusqua: new Date(fin.getTime() - 1), genereLe: maintenant, devises };
}
