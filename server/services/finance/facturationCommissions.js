// ── Émission des factures de commission (pôle Finance, 13/12/2026) ─────────
//
// Un seul chemin pour la génération automatique du mois et le bouton admin
// « Générer » d'un partenaire. Décisions de l'exploitant du 13/12/2026 :
//   · les commissions de VENTE de véhicule (2 %) et d'IMPORT-EXPORT, inscrites
//     au registre (CommissionLedger, platform_fee) mais jamais facturées,
//     entrent dans la facture mensuelle, en lignes « vente » / « import-export » ;
//   · une facture PAR DEVISE : des commandes en DH et en euros le même mois
//     donnaient « devises_multiples » et AUCUNE facture, sans alerte. Jamais de
//     conversion (règle « zéro conversion »).
// Aucun taux ni assiette ne change : chaque ligne reprend la commission déjà
// calculée sur la réservation ou au registre.
import logger from "../../utils/logger.js";
import { arrondirLocal, formaterMontant } from "../../utils/montantLocal.js";
import Invoice from "../../models/Invoice.js";
import Booking from "../../models/Booking.js";
import CommissionLedger from "../../models/CommissionLedger.js";
import SalesLead from "../../models/SalesLead.js";
import Vehicle from "../../models/Vehicle.js";
import IETransaction from "../../models/IETransaction.js";
import ImportExportListing from "../../models/ImportExportListing.js";
import Notification from "../../models/Notification.js";
import User from "../../models/User.js";
import { dispatch } from "../../queue/index.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { prochainNumero, formatReference } from "../../utils/sequence.js";

// Bornes du mois, comme la génération l'a toujours fait (heure de l'instance).
export const bornesMois = (month, year) => ({ debut: new Date(year, month - 1, 1), fin: new Date(year, month, 1) });

const cleGroupe = (partnerId, businessId) => `${partnerId}::${businessId || "none"}`;

// Ligne de facture d'une réservation terminée (inchangée depuis l'origine).
export const ligneReservation = (b) => ({
  booking:            b._id,
  bookingRef:         b.reference || b._id.toString(),
  serviceType:        b.type,
  montantTransaction: b.transaction?.finalAmount || b.montantTotal || 0,
  commissionRate:     b.commissionRate || 0,
  commissionAmount:   b.commissionAmount || 0,
  devise:             b.devise || "USD",
  completedAt:        b.paidAt,
});

// Commissions de vente et d'import-export du registre à facturer :
//   · vente : confirmée (la vente déclarée a été validée), datée à la confirmation ;
//   · import-export : inscrite quand l'exportateur confirme le règlement direct
//     (elle naît « pending »), datée à son inscription.
// Montant nul (vente hors fenêtre d'attribution) : rien à facturer.
export function filtreRegistreAFacturer({ debut = null, fin = null, partnerId = null } = {}) {
  const date = (champ) => (debut || fin ? { [champ]: { ...(debut ? { $gte: debut } : {}), ...(fin ? { $lt: fin } : {}) } } : {});
  return {
    type: "platform_fee",
    invoice: null,
    commissionAmount: { $gt: 0 },
    partnerId: partnerId || { $ne: null },
    $or: [
      { transactionType: "sale", status: "confirmed", ...date("confirmedAt") },
      { transactionType: "import_export", status: { $in: ["pending", "confirmed"] }, ...date("createdAt") },
      // Formules et mises en avant commandées (01/01/2027) : facturées le mois
      // de la commande (services/finance/facturationFormules.js).
      { transactionType: { $in: ["subscription", "boost"] }, status: "pending", ...date("createdAt") },
    ],
  };
}

// Lignes de facture du registre, avec l'entité (PartnerBusiness) de
// l'annonce d'origine — une facture par entité, comme pour les réservations.
export async function elementsRegistre({ debut, fin, partnerId = null }) {
  const lignes = await CommissionLedger.find(filtreRegistreAFacturer({ debut, fin, partnerId })).limit(0).lean();
  if (!lignes.length) return [];

  const idsVente = lignes.filter((l) => l.transactionType === "sale").map((l) => l.transactionId);
  const idsIE = lignes.filter((l) => l.transactionType === "import_export").map((l) => l.transactionId);
  const [leads, txs] = await Promise.all([
    idsVente.length ? SalesLead.find({ _id: { $in: idsVente } }).select("reference vehicle").lean() : [],
    idsIE.length ? IETransaction.find({ _id: { $in: idsIE } }).select("reference listing").lean() : [],
  ]);
  const [vehicules, annonces] = await Promise.all([
    leads.length ? Vehicle.find({ _id: { $in: leads.map((l) => l.vehicle).filter(Boolean) } }).select("business").lean() : [],
    txs.length ? ImportExportListing.find({ _id: { $in: txs.map((t) => t.listing).filter(Boolean) } }).select("business").lean() : [],
  ]);
  const entiteVehicule = new Map(vehicules.map((v) => [String(v._id), v.business ? String(v.business) : null]));
  const entiteAnnonce = new Map(annonces.map((a) => [String(a._id), a.business ? String(a.business) : null]));
  const parLead = new Map(leads.map((l) => [String(l._id), l]));
  const parTx = new Map(txs.map((t) => [String(t._id), t]));

  return lignes.map((l) => {
    // Formule ou mise en avant : ligne du compte (aucune entité), montant dû
    // tel quel — ce n'est pas une commission sur une transaction.
    if (["subscription", "boost"].includes(l.transactionType)) {
      const devise = l.currency || "USD";
      return {
        partnerId: String(l.partnerId),
        businessId: null,
        ledgerId: l._id,
        ligne: {
          ledger:             l._id,
          bookingRef:         l.reference || String(l.transactionId).slice(-8).toUpperCase(),
          serviceType:        l.transactionType === "subscription" ? "abonnement" : "mise_en_avant",
          libelle:            l.libelle || null,
          montantTransaction: l.grossAmount || 0,
          commissionRate:     0,
          commissionAmount:   l.commissionAmount || 0,
          devise,
          completedAt:        l.createdAt,
        },
      };
    }
    const vente = l.transactionType === "sale";
    const source = vente ? parLead.get(l.transactionId) : parTx.get(l.transactionId);
    const businessId = vente
      ? (source?.vehicle ? entiteVehicule.get(String(source.vehicle)) ?? null : null)
      : (source?.listing ? entiteAnnonce.get(String(source.listing)) ?? null : null);
    const devise = l.currency || "USD";
    return {
      partnerId: String(l.partnerId),
      businessId,
      ledgerId: l._id,
      ligne: {
        ledger:             l._id,
        bookingRef:         source?.reference || (vente ? "Vente" : "Import-export") + ` ${String(l.transactionId).slice(-8).toUpperCase()}`,
        serviceType:        vente ? "vente" : "import-export",
        montantTransaction: l.grossAmount || 0,
        // Le registre stocke un pourcentage (2 = 2 %) ; la facture, comme les
        // réservations, une fraction (0,02).
        commissionRate:     (l.commissionRate || 0) / 100,
        commissionAmount:   l.commissionAmount || 0,
        devise,
        completedAt:        (vente ? l.confirmedAt : l.createdAt) || l.createdAt,
      },
    };
  });
}

// Numéro suivant de l'année (28/12/2026) : compteur atomique partagé
// (utils/sequence.js), amorcé sur le PLUS GRAND numéro existant. L'ancien
// « nombre de factures + 1 » redonnait un numéro déjà pris dès qu'un trou
// existait ou que l'admin et le planificateur créaient en même temps : l'index
// unique refusait la création (code 11000), lu comme « facture déjà
// existante » — le partenaire n'était alors jamais facturé.
export const plusGrandNumero = async (Modele, prefixe) => {
  const dernier = await Modele.findOne({ reference: { $regex: new RegExp(`^${prefixe}-\\d+$`) } })
    .sort({ reference: -1 }).select("reference").lean();
  return dernier ? Number(dernier.reference.split("-").pop()) || 0 : 0;
};

export async function referenceFacture(year) {
  const n = await prochainNumero(`facture-${year}`, () => plusGrandNumero(Invoice, `FACT-${year}`));
  return formatReference("FACT", year, n);
}

// Le registre suit la facture (28/12/2026). Une facture réglée laissait ses
// commissions « en attente » au registre : le partenaire qui avait payé voyait
// encore la somme dans « Commissions dues à VIT AUTO ». Lignes concernées :
// celles du registre rattachées à la facture (vente, import-export) et celles
// des réservations facturées (transactionId = réservation). Seules les
// créances (platform_fee) bougent ; un reversement n'est jamais touché.
export async function synchroniserRegistreFacture(invoice) {
  if (!invoice?._id) return 0;
  const idsResa = (invoice.lines || []).filter((l) => l.booking).map((l) => String(l.booking));
  const idsRegistre = (invoice.lines || []).filter((l) => l.ledger).map((l) => l.ledger);
  const ou = [{ invoice: invoice._id }];
  if (idsRegistre.length) ou.push({ _id: { $in: idsRegistre } });
  if (idsResa.length) ou.push({ transactionType: "booking", transactionId: { $in: idsResa } });
  const base = { type: "platform_fee", $or: ou };
  const maintenant = new Date();
  const fixe = { paid: "paid", cancelled: "cancelled", disputed: "disputed" }[invoice.status];
  if (fixe) {
    const r = await CommissionLedger.updateMany({ ...base, status: { $ne: fixe } }, {
      $set: { status: fixe, invoice: invoice._id, updatedAt: maintenant, ...(fixe === "paid" ? { paidAt: invoice.paidAt || maintenant } : {}) },
    });
    return r.modifiedCount || 0;
  }
  // Facture due (en attente, partiellement réglée, en retard) : retour à l'état
  // d'origine de la créance — « confirmée » pour une vente, « en attente » sinon.
  const [a, b] = await Promise.all([
    CommissionLedger.updateMany({ ...base, transactionType: "sale", status: { $ne: "confirmed" } }, { $set: { status: "confirmed", invoice: invoice._id, paidAt: null, updatedAt: maintenant } }),
    CommissionLedger.updateMany({ ...base, transactionType: { $ne: "sale" }, status: { $ne: "pending" } }, { $set: { status: "pending", invoice: invoice._id, paidAt: null, updatedAt: maintenant } }),
  ]);
  return (a.modifiedCount || 0) + (b.modifiedCount || 0);
}

function marquerEnvoyee(invoiceId) {
  return Invoice.updateOne({ _id: invoiceId }, { $set: { envoyeeLe: new Date() }, $push: { relances: { type: "emission", numero: 1, envoyeeLe: new Date() } } });
}

async function prevenirPartenaire(invoice) {
  const notif = {
    type:    "system",
    titre:   "📄 Nouvelle facture disponible",
    message: `Votre facture ${invoice.reference} de ${formaterMontant(invoice.totalCommission, invoice.devise)} est disponible. Échéance : ${invoice.dueDate.toLocaleDateString("fr-FR")}.`,
    lien:    "/vendor/dashboard",
  };
  const doc = await Notification.create({ user: invoice.partner, ...notif }).catch(() => null);
  if (doc && global._io) {
    global._io.to(`user_${invoice.partner}`).emit("notification_new", { _id: doc._id, ...notif, lu: false, createdAt: doc.createdAt });
  }
  const partner = await User.findById(invoice.partner).select("email firstName");
  if (partner?.email) {
    dispatch.partnerInvoiceReady(invoice, partner.email, invoice.partner, partner.firstName)
      .then(() => marquerEnvoyee(invoice._id))
      .catch(nonBloquant("facturationCommissions"));
  }
}

/**
 * Émet les factures d'un groupe (partenaire, entité) pour un mois : une par
 * devise. `reservations` = documents Booking ; `registre` = elementsRegistre().
 * Idempotent : une devise déjà facturée pour ce mois n'est pas refacturée.
 * @returns {Array<{ partnerId, businessId, devise, status, reference?, totalCommission?, lines? , invoice? }>}
 */
export async function emettreFacturesGroupe({ partnerId, businessId = null, month, year, reservations = [], registre = [] }) {
  const parDevise = new Map();
  const ajouter = (devise, cle, valeur) => {
    if (!parDevise.has(devise)) parDevise.set(devise, { lignes: [], reservations: [], registre: [] });
    const g = parDevise.get(devise);
    g.lignes.push(valeur.ligne);
    g[cle].push(valeur.id);
  };
  for (const b of reservations) { const ligne = ligneReservation(b); ajouter(ligne.devise, "reservations", { ligne, id: b._id }); }
  for (const r of registre) ajouter(r.ligne.devise, "registre", { ligne: r.ligne, id: r.ledgerId });

  const resultats = [];
  for (const [devise, g] of parDevise) {
    const base = { partnerId: String(partnerId), businessId: businessId || null, devise };
    const existante = await Invoice.findOne({ partner: partnerId, businessId: businessId || null, month, year, devise });
    if (existante) { resultats.push({ ...base, status: "already_exists", reference: existante.reference }); continue; }

    const totalCommission = arrondirLocal(g.lignes.reduce((s, l) => s + (l.commissionAmount || 0), 0), devise);
    let invoice = null;
    let erreur = null;
    // Jusqu'à 5 essais : un numéro pris entre la lecture et l'écriture (création
    // concurrente) se refait avec le suivant ; seul un doublon sur la clé
    // (partenaire, entité, mois, devise) signifie « déjà facturé ».
    for (let essai = 0; essai < 5 && !invoice && !erreur; essai++) {
      try {
        invoice = await Invoice.create({
          reference: await referenceFacture(year),
          partner: partnerId,
          businessId: businessId || null,
          month, year,
          lines: g.lignes,
          totalCommission,
          devise,
          status: "pending",
          dueDate: new Date(year, month, 15), // 15 du mois suivant
        });
      } catch (err) {
        const surReference = err?.code === 11000 && (err.keyPattern?.reference || /reference/.test(err.message || ""));
        if (surReference) continue;
        erreur = err;
      }
    }
    if (!invoice) {
      if (erreur?.code === 11000) { resultats.push({ ...base, status: "already_exists" }); continue; }
      const message = erreur?.message || "numéro de facture indisponible après 5 essais";
      logger.error("emettreFacturesGroupe :", erreur || message);
      resultats.push({ ...base, status: "error", message });
      continue;
    }
    if (g.reservations.length) {
      await Booking.updateMany({ _id: { $in: g.reservations } }, { invoiced: true, invoice: invoice._id });
    }
    if (g.registre.length) {
      await CommissionLedger.updateMany({ _id: { $in: g.registre } }, { $set: { invoice: invoice._id, updatedAt: new Date() } });
    }
    if (g.reservations.length) {
      // La créance de chaque réservation facturée pointe vers sa facture.
      await CommissionLedger.updateMany(
        { transactionType: "booking", type: "platform_fee", transactionId: { $in: g.reservations.map(String) }, invoice: null },
        { $set: { invoice: invoice._id, updatedAt: new Date() } },
      );
    }
    await prevenirPartenaire(invoice);
    resultats.push({ ...base, status: "created", reference: invoice.reference, totalCommission, lines: g.lignes.length, invoice });
  }
  return resultats;
}

/** Regroupe réservations et lignes du registre par (partenaire, entité). */
export function regrouper(reservations, registre) {
  const groupes = new Map();
  const groupe = (partnerId, businessId) => {
    const cle = cleGroupe(partnerId, businessId);
    if (!groupes.has(cle)) groupes.set(cle, { partnerId, businessId, reservations: [], registre: [] });
    return groupes.get(cle);
  };
  for (const b of reservations) {
    const source = b.vehicle || b.driver || b.activity || b.part;
    const ownerId = source?.owner?.toString();
    if (!ownerId) continue;
    groupe(ownerId, source?.business?.toString() || null).reservations.push(b);
  }
  for (const r of registre) groupe(r.partnerId, r.businessId).registre.push(r);
  return [...groupes.values()];
}

/**
 * Mois clos qui ont encore quelque chose à facturer (réservation terminée non
 * facturée, commission de vente ou d'import-export non facturée), du plus
 * ancien au plus récent. Le planificateur ne regardait que les deux derniers
 * mois : un oubli plus ancien n'était jamais rattrapé.
 */
export async function moisAvecReste(maintenant = new Date(), max = 24) {
  const debutCourant = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
  const [resa, registre] = await Promise.all([
    Booking.aggregate([
      { $match: { status: "completed", invoiced: { $ne: true }, paidAt: { $ne: null, $lt: debutCourant } } },
      { $group: { _id: { y: { $year: "$paidAt" }, m: { $month: "$paidAt" } } } },
    ]),
    CommissionLedger.find(filtreRegistreAFacturer({ fin: debutCourant })).select("transactionType confirmedAt createdAt").limit(0).lean(),
  ]);
  const mois = new Set(resa.map((r) => `${r._id.y}-${r._id.m}`));
  for (const l of registre) {
    const d = (l.transactionType === "sale" ? l.confirmedAt : l.createdAt) || l.createdAt;
    if (d) mois.add(`${d.getFullYear()}-${d.getMonth() + 1}`);
  }
  return [...mois]
    .map((k) => { const [year, month] = k.split("-").map(Number); return { month, year }; })
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .slice(-max);
}
