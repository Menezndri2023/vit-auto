import mongoose from "mongoose";
import { escapeHtml } from "../services/communication/templates/shared/components.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { clauseHorsComptesDeTest } from "../utils/comptesDeTest.js";
import logger from "../utils/logger.js";
import Lead from "../models/Lead.js";
import Quote from "../models/Quote.js";
import PartnerShowroom from "../models/PartnerShowroom.js";
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import User from "../models/User.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { sendViaEmail, sendViaSms } from "../services/communication/CommunicationService.js";
import { refusDePublication } from "../utils/publishingGate.js";
import { nonBloquant, signalerNonBloquant } from "../utils/nonBloquant.js";
import { slugUnique } from "../utils/slugPartenaire.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { deviseDuPaysConnu } from "../utils/deviseImport.js";
import { partenairesReels, evaluerActivations } from "../services/activationPartenaire.js";
import Subscription from "../models/Subscription.js";
import { planActifDe } from "../services/planAccess.js";
import { finOffreFondateur } from "../services/fondateur.js";
import { LIBELLE_PLAN } from "../constants/planFeatures.js";
const APP_URL = process.env.APP_URL || "https://vit-auto.com";

// Bug réel corrigé (audit exhaustif routes) : getLead/updateLead/
// addLeadFollowUp/addLeadMessage/deleteLead et getQuote/updateQuote/
// deleteQuote filtraient tous par {_id, partnerId: req.user._id} — or
// routes/pms.js autorise explicitement role==="admin" à passer le middleware
// isPartner. L'ID d'un admin ne correspond jamais au partnerId propriétaire
// d'un lead/devis : ces routes renvoyaient donc systématiquement 404 pour un
// admin, malgré l'intention de lui donner accès (même classe de bug déjà
// corrigée dans importExportController.updateListing). Pas un trou de
// sécurité (l'admin était sous-provisionné, pas sur-exposé) mais une gestion
// admin des leads/devis PMS non fonctionnelle.
function pmsOwnerFilter(req) {
  return agitEnAdmin(req, "partners")
    ? { _id: req.params.id }
    : { _id: req.params.id, partnerId: req.user._id };
}

// Champs autorisés à la création d'un lead (sous-ensemble strict)
const LEAD_CREATE_FIELDS = [
  "buyer", "vehicle", "budget", "destinationCountry", "destinationPort",
  "source", "status", "urgency", "internalNotes", "businessId",
];

// Champs autorisés pour la mise à jour d'un lead (empêche l'injection de partnerId)
const LEAD_UPDATE_FIELDS = [
  "buyer", "vehicle", "budget", "destinationCountry", "destinationPort",
  "source", "status", "urgency", "score", "assignedTo",
  "internalNotes", "lostReason", "nextFollowUpAt", "firstContactAt", "closedAt", "businessId",
];

// Champs autorisés pour la mise à jour d'un devis
// "leadId" manquait jusqu'ici : un devis créé depuis un lead n'y était jamais
// réellement rattaché (createQuote l'ignorait silencieusement), rendant tout
// le suivi devis↔lead impossible malgré leadId existant sur le modèle Quote.
const QUOTE_UPDATE_FIELDS = [
  "leadId", "buyer", "vehicles", "lines", "subtotal", "discount", "discountAmount",
  "taxRate", "taxAmount", "total", "currency", "incoterm", "paymentTerms",
  "paymentMethod", "portOfLoading", "portOfDischarge", "deliveryTime",
  "validityDays", "validUntil", "notes", "conditions", "status", "businessId",
];

// Champs autorisés pour l'upsert showroom
const SHOWROOM_SAFE_FIELDS = [
  "logo", "banner", "coverVideo", "companyName", "tagline", "description",
  "foundedYear", "employeesCount", "showroomSurface", "annualCapacity",
  "brands", "vehicleTypes", "exportCountries", "exportPorts",
  "address", "city", "country", "mapLat", "mapLng",
  "phone", "whatsapp", "wechat", "email", "website", "social",
  "openingHours", "photos", "videos", "team", "certifications", "stats",
];

function pick(obj, fields) {
  const picked = Object.fromEntries(fields.filter((k) => k in obj).map((k) => [k, obj[k]]));
  // "" (option "— Non rattaché —" du sélecteur d'entité) doit désenregistrer
  // le rattachement, pas être castée comme ObjectId (CastError sinon).
  if (picked.businessId === "") picked.businessId = null;
  return picked;
}

// Calcule les totaux d'un devis à partir de ses lignes
function calcTotals(data) {
  // Les montants ne sont jamais dérivés d'une valeur envoyée telle quelle par
  // l'appelant — recalculés uniquement depuis `lines`. Sans lignes dans cette
  // mise à jour, on retire les champs de total de `data` plutôt que de les
  // laisser passer tels quels (sinon un appel direct à l'API, hors UI, peut
  // fixer un total arbitraire — bug réel trouvé en audit).
  if (!data.lines?.length) {
    // eslint-disable-next-line no-unused-vars -- exclusion : montants toujours recalculés serveur
  const { subtotal, discountAmount, taxAmount, total, ...rest } = data;
    return rest;
  }
  const subtotal      = data.lines.reduce((s, l) => s + (Number(l.qty) || 1) * (Number(l.unitPrice) || 0), 0);
  const discount      = Number(data.discount) || 0;
  const taxRate       = Number(data.taxRate) || 0;
  const discountAmount = Math.round(subtotal * (discount / 100));
  const afterDiscount  = subtotal - discountAmount;
  const taxAmount      = Math.round(afterDiscount * (taxRate / 100));
  return { ...data, subtotal, discountAmount, taxAmount, total: afterDiscount + taxAmount };
}

// Requête bookings pour un partenaire (via ses véhicules et chauffeurs).
// businessId optionnel : Booking n'a pas de champ business propre (les
// commandes ne sont pas dupliquées par entité), donc la segmentation passe
// par une jointure sur Vehicle.business / Driver.business — la même entité
// que celle choisie à la publication (voir vehicleController.createVehicle).
async function getPartnerBookings(partnerId, businessId) {
  const vehicleFilter = { owner: partnerId };
  const driverFilter   = { owner: partnerId };
  if (businessId) {
    vehicleFilter.business = businessId;
    driverFilter.business  = businessId;
  }
  const [vehicles, drivers] = await Promise.all([
    Vehicle.find(vehicleFilter).limit(0).select("_id"),
    Driver.find(driverFilter).limit(0).select("_id"),
  ]);
  const vehicleIds = vehicles.map((v) => v._id);
  const driverIds  = drivers.map((d) => d._id);
  if (vehicleIds.length === 0 && driverIds.length === 0) return [];
  return Booking.find({
    // Bug réel corrigé (audit Booking Engine 2026-09) : contrairement à toute
    // autre requête partenaire du code (bookingController.js getPartnerBookings/
    // getPartnerStats/getPartnerAnalytics/exportPartnerBookings), cette
    // fonction ne filtrait pas sur adminValidation.status — les stats PMS
    // (getPMSOverview/getPerformanceScore) comptaient donc des réservations
    // que le partenaire n'était censé voir nulle part ailleurs.
    "adminValidation.status": "approved",
    $or: [
      ...(vehicleIds.length ? [{ vehicle: { $in: vehicleIds } }] : []),
      ...(driverIds.length  ? [{ driver:  { $in: driverIds } }]  : []),
    ],
  }).limit(0) /* statistiques partenaire : exactes */.lean();
}

// Échappe les caractères spéciaux pour une regex sûre
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Un businessId n'est accepté que s'il appartient bien au partenaire courant
// (IDOR sinon : n'importe quel partenaire pourrait rattacher son lead/devis à
// l'entité d'un autre partenaire, ou l'utiliser comme filtre pour lire les
// données d'un autre partenaire).
async function assertOwnBusiness(businessId, partnerId) {
  if (!businessId) return true;
  if (!mongoose.Types.ObjectId.isValid(businessId)) return false;
  const business = await PartnerBusiness.findOne({ _id: businessId, owner: partnerId }).select("_id").lean();
  return !!business;
}

// Filtre businessId sûr pour les listes (GET) — ignoré silencieusement si
// invalide ou hors périmètre plutôt que de faire échouer la requête, puisque
// c'est un simple filtre optionnel de confort.
async function safeBusinessFilter(rawBusinessId, partnerId) {
  if (!rawBusinessId || !mongoose.Types.ObjectId.isValid(rawBusinessId)) return undefined;
  // partnerId null = administrateur non restreint à un partenaire : il n'y a
  // aucun propriétaire à vérifier, l'entreprise ciblée suffit.
  if (!partnerId) return rawBusinessId;
  const owned = await assertOwnBusiness(rawBusinessId, partnerId);
  return owned ? rawBusinessId : undefined;
}

// Partenaire ciblé par une LISTE PMS. Un administrateur supervise TOUS les
// partenaires : le restreindre à son propre identifiant lui donnait des listes
// systématiquement vides, puisqu'il ne possède aucune donnée PMS. C'est le
// trou jumeau de celui corrigé sur les routes unitaires (voir pmsOwnerFilter
// ci-dessus), resté entier sur les listes et la vue d'ensemble. `?partnerId=`
// lui permet de cibler un partenaire précis ; sans lui, il voit tout.
// Renvoie null pour « aucune restriction » — jamais confondu avec un id.
function pmsTargetPartner(req) {
  if (!agitEnAdmin(req, "partners")) return req.user._id;
  const asked = req.query.partnerId;
  return mongoose.Types.ObjectId.isValid(asked) ? asked : null;
}

// ══════════════════════════════════════════════════════════════
// ANALYTICS — Vue globale pour le dashboard PMS
// ══════════════════════════════════════════════════════════════
export async function getPMSOverview(req, res) {
  try {
    // Un admin qui passe ?partnerId= inspecte le tableau de bord DE CE
    // partenaire (sa vue globale à lui reste getAdminPMSStats).
    const partnerId = pmsTargetPartner(req) || req.user._id;
    const businessId = await safeBusinessFilter(req.query.businessId, partnerId);
    const leadFilter  = { partnerId, ...(businessId ? { businessId } : {}) };
    const quoteFilter = { partnerId, ...(businessId ? { businessId } : {}) };
    const vehicleFilter = { owner: partnerId, ...(businessId ? { business: businessId } : {}) };

    const [leads, quotes, bookings, vehicles, showroom] = await Promise.all([
      Lead.find(leadFilter).limit(0).lean(), // statistiques : exactes
      Quote.find(quoteFilter).limit(0).lean(),
      getPartnerBookings(partnerId, businessId),
      Vehicle.find(vehicleFilter).limit(0).select("-images").lean(),
      PartnerShowroom.findOne({ partnerId }).lean(),
    ]);

    const leadsStats = {
      total:         leads.length,
      nouveau:       leads.filter((l) => l.status === "nouveau").length,
      contacte:      leads.filter((l) => l.status === "contacte").length,
      en_discussion: leads.filter((l) => l.status === "en_discussion").length,
      devis_envoye:  leads.filter((l) => l.status === "devis_envoye").length,
      negociation:   leads.filter((l) => l.status === "negociation").length,
      gagne:         leads.filter((l) => l.status === "gagne").length,
      perdu:         leads.filter((l) => l.status === "perdu").length,
      conversionRate: leads.length > 0
        ? Math.round((leads.filter((l) => l.status === "gagne").length / leads.length) * 100)
        : 0,
    };

    const quotesStats = {
      total:     quotes.length,
      // Bug réel corrigé (audit) : "vu" (acheteur ayant ouvert le lien public,
      // voir respondPublicQuote) sortait un devis de ce compteur alors qu'il a
      // bien été envoyé — la carte "Devis envoyés" retombait à 0 dès que tous
      // les destinataires avaient ouvert leur devis, ce qui est trompeur.
      envoye:    quotes.filter((q) => ["envoye", "vu"].includes(q.status)).length,
      accepte:   quotes.filter((q) => q.status === "accepte").length,
      brouillon: quotes.filter((q) => q.status === "brouillon").length,
    };

    // Chiffre d'affaires par devise (zéro conversion, lot 3b-2) : `revenue`
    // est celui de la devise la plus fréquente, `revenueParDevise` le détail.
    const parDev = {};
    for (const b of bookings) {
      const d = b.devise || "USD";
      const e = parDev[d] || (parDev[d] = { devise: d, count: 0, montant: 0 });
      e.count += 1; e.montant += b.montantTotal || 0;
    }
    const revenueParDevise = Object.values(parDev).sort((a, b) => b.count - a.count).map((e) => ({ ...e, montant: arrondirLocal(e.montant, e.devise) }));
    const revenue = revenueParDevise[0]?.montant || 0;
    const deviseRevenue = revenueParDevise[0]?.devise || null;

    const leadsByCountry = leads.reduce((acc, l) => {
      const c = l.buyer?.country || l.destinationCountry || "Inconnu";
      acc[c] = (acc[c] || 0) + 1;
      return acc;
    }, {});

    const now = new Date();
    const monthlyLeads = Array.from({ length: 6 }, (_, i) => {
      const d    = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      return {
        month: d.toLocaleDateString("fr-FR", { month: "short" }),
        // Premier jour du mois : le site affiche le mois dans la langue de la page.
        debut: d.toISOString(),
        count: leads.filter((l) => {
          const t = new Date(l.createdAt);
          return t >= d && t < next;
        }).length,
      };
    });

    res.json({
      leadsStats,
      quotesStats,
      vehicles:  { total: vehicles.length, available: vehicles.filter((v) => v.available).length },
      revenue,
      deviseRevenue,
      revenueParDevise,
      bookings:  { total: bookings.length },
      showroom:  showroom ? { isPublished: showroom.isPublished, viewCount: showroom.viewCount } : null,
      leadsByCountry,
      monthlyLeads,
    });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ══════════════════════════════════════════════════════════════
// LEADS
// ══════════════════════════════════════════════════════════════
export async function getLeads(req, res) {
  try {
    const { status, page = 1 } = req.query;
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const target = pmsTargetPartner(req);
    const filter = target ? { partnerId: target } : {};
    if (status) filter.status = status;
    const businessId = await safeBusinessFilter(req.query.businessId, target);
    if (businessId) filter.businessId = businessId;

    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("assignedTo", "firstName lastName")
        // Sans le partenaire, une liste multi-partenaires (vue admin) est
        // illisible : chaque ligne doit dire à qui elle appartient.
        .populate("partnerId", "firstName lastName email business.companyName"),
      Lead.countDocuments(filter),
    ]);

    res.json({ leads, total, pages: Math.ceil(total / limit), page: Number(page) });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

export async function createLead(req, res) {
  try {
    const safe = pick(req.body, LEAD_CREATE_FIELDS);
    if (safe.businessId && !(await assertOwnBusiness(safe.businessId, req.user._id))) {
      return res.status(400).json({ message: "Entreprise introuvable." });
    }
    // Sans entité explicitement choisie, hérite de celle du véhicule ciblé —
    // même logique que Vehicle.business à la publication (voir vehicleController).
    if (!safe.businessId && safe.vehicle?.listingId) {
      const targetVehicle = await Vehicle.findOne({ _id: safe.vehicle.listingId, owner: req.user._id }).select("business").lean();
      if (targetVehicle?.business) safe.businessId = targetVehicle.business;
    }
    // Budget dans la devise choisie, sinon celle du pays du partenaire (lot 5b-2).
    if (!safe.budget?.currency) safe.budget = { ...(safe.budget || {}), currency: await deviseDuPaysConnu(req.user?.country) };
    const lead = await Lead.create({ ...safe, partnerId: req.user._id });
    res.status(201).json(lead);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function getLead(req, res) {
  try {
    const lead = await Lead.findOne(pmsOwnerFilter(req))
      .populate("assignedTo", "firstName lastName email");
    if (!lead) return res.status(404).json({ message: "Lead introuvable" });
    res.json(lead);
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

export async function updateLead(req, res) {
  try {
    const safe = pick(req.body, LEAD_UPDATE_FIELDS);
    if (safe.businessId && !(await assertOwnBusiness(safe.businessId, req.user._id))) {
      return res.status(400).json({ message: "Entreprise introuvable." });
    }
    const lead = await Lead.findOneAndUpdate(
      pmsOwnerFilter(req),
      { $set: { ...safe, updatedAt: new Date() } },
      { returnDocument: "after", runValidators: true }
    );
    if (!lead) return res.status(404).json({ message: "Lead introuvable" });
    res.json(lead);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function addLeadFollowUp(req, res) {
  try {
    const { note, method, outcome, nextAction } = req.body;
    const lead = await Lead.findOne(pmsOwnerFilter(req));
    if (!lead) return res.status(404).json({ message: "Lead introuvable" });
    lead.followUps.push({ note, method, outcome, date: new Date(),
      nextAction: nextAction ? new Date(nextAction) : undefined });
    if (nextAction) lead.nextFollowUpAt = new Date(nextAction);
    await lead.save();
    res.json(lead);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function addLeadMessage(req, res) {
  try {
    const { text, channel } = req.body;
    if (!text?.trim()) return res.status(400).json({ message: "Message vide" });
    const lead = await Lead.findOne(pmsOwnerFilter(req));
    if (!lead) return res.status(404).json({ message: "Lead introuvable" });
    lead.messages.push({ from: "partner", text: text.trim(), channel: channel || "platform" });
    if (!lead.firstContactAt) lead.firstContactAt = new Date();
    if (lead.status === "nouveau") lead.status = "contacte";
    await lead.save();
    res.json(lead);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function deleteLead(req, res) {
  try {
    const lead = await Lead.findOneAndDelete(pmsOwnerFilter(req));
    if (!lead) return res.status(404).json({ message: "Lead introuvable" });
    res.json({ message: "Lead supprimé" });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ══════════════════════════════════════════════════════════════
// QUOTES (DEVIS)
// ══════════════════════════════════════════════════════════════
export async function getQuotes(req, res) {
  try {
    const { status, page = 1 } = req.query;
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const target = pmsTargetPartner(req);
    const filter = target ? { partnerId: target } : {};
    if (status) filter.status = status;
    const businessId = await safeBusinessFilter(req.query.businessId, target);
    if (businessId) filter.businessId = businessId;

    const [quotes, total] = await Promise.all([
      Quote.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate("partnerId", "firstName lastName email business.companyName"),
      Quote.countDocuments(filter),
    ]);

    res.json({ quotes, total, pages: Math.ceil(total / limit) });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── Notifie l'acheteur (email/SMS + lien public) et synchronise le lead ─────
// Extrait de sendQuote pour être aussi appelé depuis createQuote : le
// constructeur de devis (PartnerPMSDashboard.jsx) peut créer ET envoyer en une
// seule action ("Créer & Envoyer" → POST /quotes avec status="envoye"
// directement, sans jamais appeler POST /quotes/:id/send) — sans ce partage,
// la notification acheteur ne partait que si le devis passait d'abord par le
// statut "brouillon" puis un envoi séparé.
async function dispatchQuoteToBuyer(quote, partnerId) {
  const partner = await User.findById(partnerId).select("firstName lastName business.name").lean();
  const partnerName = partner?.business?.name || `${partner?.firstName || ""} ${partner?.lastName || ""}`.trim() || "VIT AUTO";
  const totalFmt = `${Number(quote.total || 0).toLocaleString("fr-FR")} ${quote.currency}`;
  const quoteLink = `${APP_URL}/quote/${quote.publicToken}`;

  if (quote.buyer?.email) {
    sendViaEmail({
      to: quote.buyer.email,
      subject: `Devis ${quote.quoteNumber} — ${partnerName}`,
      html: `<p>Bonjour ${escapeHtml(quote.buyer.name || "")},</p>
        <p>${escapeHtml(partnerName)} vous a envoyé un devis pour votre projet d'importation :</p>
        <p><strong>Devis n°${escapeHtml(quote.quoteNumber)}</strong><br/>Montant total : <strong>${escapeHtml(totalFmt)}</strong></p>
        <p><a href="${quoteLink}">👉 Consulter le devis en détail et répondre</a></p>
        <p>Vous pourrez accepter ou refuser directement en ligne, sans créer de compte.</p>`,
    }).catch((err) => logger.error("dispatchQuoteToBuyer email:", err));
  }
  if (quote.buyer?.phone) {
    sendViaSms({
      to: quote.buyer.phone,
      message: `VIT AUTO : ${partnerName} vous a envoyé le devis ${quote.quoteNumber} (${totalFmt}). Consultez-le et répondez ici : ${quoteLink}`,
    }).catch((err) => logger.error("dispatchQuoteToBuyer sms:", err));
  }

  if (quote.leadId) {
    // Filtré par partnerId en défense en profondeur (voir updateQuote — leadId
    // est désormais validé à l'écriture, mais un devis créé avant ce correctif
    // pourrait encore porter un leadId hors périmètre).
    await Lead.findOneAndUpdate({ _id: quote.leadId, partnerId }, { status: "devis_envoye", quoteId: quote._id }).catch(nonBloquant("pmsController"));
  }
}

export async function createQuote(req, res) {
  try {
    const safe = pick(req.body, QUOTE_UPDATE_FIELDS);
    // Un leadId hors périmètre (autre partenaire) ne doit jamais être accepté
    // silencieusement — même garde que les autres endpoints partnerId-scopés.
    let leadForBusiness = null;
    if (safe.leadId) {
      leadForBusiness = await Lead.findOne({ _id: safe.leadId, partnerId: req.user._id }).select("_id businessId");
      if (!leadForBusiness) return res.status(400).json({ message: "Lead introuvable." });
    }
    if (safe.businessId && !(await assertOwnBusiness(safe.businessId, req.user._id))) {
      return res.status(400).json({ message: "Entreprise introuvable." });
    }
    // Sans entité explicitement choisie, hérite de celle du lead d'origine.
    if (!safe.businessId && leadForBusiness?.businessId) {
      safe.businessId = leadForBusiness.businessId;
    }
    // Devis dans la devise choisie, sinon celle du pays du partenaire ; lignes
    // et véhicules sans devise → celle du devis (lot 5b-2, jamais USD par défaut).
    if (!safe.currency) safe.currency = await deviseDuPaysConnu(req.user?.country);
    for (const cle of ["lines", "vehicles"]) {
      if (Array.isArray(safe[cle])) safe[cle] = safe[cle].map((l) => (l && !l.currency ? { ...l, currency: safe.currency } : l));
    }
    const data = calcTotals({ ...safe, partnerId: req.user._id });
    const quote = await Quote.create(data);

    if (quote.leadId) {
      await Lead.findByIdAndUpdate(quote.leadId, { quoteId: quote._id }).catch(nonBloquant("pmsController"));
    }
    if (quote.status === "envoye") {
      quote.sentAt = new Date();
      await quote.save();
      await dispatchQuoteToBuyer(quote, req.user._id);
    }

    res.status(201).json(quote);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function getQuote(req, res) {
  try {
    const quote = await Quote.findOne(pmsOwnerFilter(req));
    if (!quote) return res.status(404).json({ message: "Devis introuvable" });
    res.json(quote);
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

export async function updateQuote(req, res) {
  try {
    const safe = pick(req.body, QUOTE_UPDATE_FIELDS);
    // Même garde que createQuote — sans elle, un partenaire pouvait rattacher
    // son devis au Lead d'UN AUTRE partenaire (IDOR), qui se retrouvait ensuite
    // modifié en écriture par dispatchQuoteToBuyer/respondPublicQuote.
    if (safe.leadId) {
      const lead = await Lead.findOne({ _id: safe.leadId, partnerId: req.user._id }).select("_id");
      if (!lead) return res.status(400).json({ message: "Lead introuvable." });
    }
    if (safe.businessId && !(await assertOwnBusiness(safe.businessId, req.user._id))) {
      return res.status(400).json({ message: "Entreprise introuvable." });
    }
    const data = calcTotals({ ...safe, updatedAt: new Date() });
    const quote = await Quote.findOneAndUpdate(
      pmsOwnerFilter(req),
      { $set: data },
      { returnDocument: "after", runValidators: true }
    );
    if (!quote) return res.status(404).json({ message: "Devis introuvable" });
    res.json(quote);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

// Le passage à "envoye" ne notifiait jamais réellement l'acheteur — le
// partenaire croyait le devis transmis alors que rien ne partait jamais vers
// buyer.email/buyer.phone (saisis au formulaire mais jamais utilisés). Le
// message ne contenait qu'un résumé texte SANS AUCUN LIEN — l'acheteur
// n'avait aucun moyen de consulter le détail ni de répondre en ligne. Manque
// réel trouvé en audit, corrigé par dispatchQuoteToBuyer (lien public).
export async function sendQuote(req, res) {
  try {
    const quote = await Quote.findOneAndUpdate(
      { _id: req.params.id, partnerId: req.user._id, status: { $in: ["brouillon", "envoye"] } },
      { $set: { status: "envoye", sentAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!quote) return res.status(404).json({ message: "Devis introuvable ou non modifiable" });

    await dispatchQuoteToBuyer(quote, req.user._id);

    res.json(quote);
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── Consultation publique d'un devis (acheteur, sans compte) ────────────────
// Aucune route publique n'existait — le lien envoyé par email/SMS ci-dessus
// menait nulle part avant cet ajout. Le statut passe à "vu" au premier accès
// (viewedAt), jamais recalculé ensuite si déjà répondu/expiré.
export async function getPublicQuote(req, res) {
  try {
    const quote = await Quote.findOne({ publicToken: req.params.token });
    if (!quote) return res.status(404).json({ message: "Devis introuvable." });

    if (quote.status === "envoye") {
      quote.status = "vu";
      quote.viewedAt = new Date();
      await quote.save();
    }

    res.json(quote);
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── Réponse publique de l'acheteur (accepter/refuser) ───────────────────────
export async function respondPublicQuote(req, res) {
  try {
    const { action } = req.body;
    if (!["accept", "refuse"].includes(action)) {
      return res.status(400).json({ message: "Action invalide." });
    }

    const quote = await Quote.findOne({ publicToken: req.params.token });
    if (!quote) return res.status(404).json({ message: "Devis introuvable." });
    if (!["envoye", "vu"].includes(quote.status)) {
      return res.status(409).json({ message: "Ce devis a déjà reçu une réponse ou n'est plus disponible." });
    }

    quote.status = action === "accept" ? "accepte" : "refuse";
    quote.answeredAt = new Date();
    await quote.save();

    if (quote.leadId) {
      // Filtré par partnerId (celui du devis lui-même) en défense en
      // profondeur — route publique sans authentification, voir dispatchQuoteToBuyer.
      await Lead.findOneAndUpdate({ _id: quote.leadId, partnerId: quote.partnerId }, {
        status: action === "accept" ? "negociation" : "perdu",
        ...(action === "refuse" ? { lostReason: "Devis refusé par l'acheteur" } : {}),
      }).catch(nonBloquant("pmsController"));
    }

    // Notifier le partenaire de la réponse — sans quoi il ne l'apprendrait
    // qu'en revérifiant manuellement le statut du devis.
    try {
      const Notification = (await import("../models/Notification.js")).default;
      const quoteRespNotif = {
        // Devis accepté = transaction : e-mail toujours envoyé (TYPES_TRANSACTION).
        type: action === "accept" ? "pms_devis_accepte" : "system",
        titre: action === "accept" ? "✅ Devis accepté" : "❌ Devis refusé",
        message: `${quote.buyer?.name || "L'acheteur"} a ${action === "accept" ? "accepté" : "refusé"} le devis ${quote.quoteNumber}.`,
        lien: "/vendor/dashboard?tab=prospects&vue=devis",
      };
      const quoteRespNotifDoc = await Notification.create({ user: quote.partnerId, ...quoteRespNotif });
      if (action === "accept") {
        const { dispatch } = await import("../queue/index.js");
        dispatch.nouvelleDemandePartenaire(quote.partnerId, {
          demande:   "un devis accepté",
          detail:    `${quote.buyer?.name || "Le client"} a accepté votre devis`,
          reference: quote.quoteNumber,
        }).catch((e) => signalerNonBloquant("pmsController", e));
      }
      if (global._io) {
        global._io.to(`user_${quote.partnerId}`).emit("notification_new", {
          _id: quoteRespNotifDoc._id, ...quoteRespNotif, lu: false, createdAt: quoteRespNotifDoc.createdAt,
        });
      }
    } catch (err) { signalerNonBloquant("pmsController", err); }

    res.json(quote);
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

export async function deleteQuote(req, res) {
  try {
    const quote = await Quote.findOneAndDelete(pmsOwnerFilter(req));
    if (!quote) return res.status(404).json({ message: "Devis introuvable" });
    res.json({ message: "Devis supprimé" });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ══════════════════════════════════════════════════════════════
// SHOWROOM
// ══════════════════════════════════════════════════════════════
export async function getMyShowroom(req, res) {
  try {
    const showroom = await PartnerShowroom.findOne({ partnerId: req.user._id }).lean();
    res.json(showroom || { partnerId: req.user._id, isPublished: false });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// Slug public du showroom (/showroom/:slug). Le modèle le dérive du nom dans
// un hook pre("save") — que findOneAndUpdate n'exécute JAMAIS : un showroom
// créé puis publié par ces deux routes n'avait pas d'adresse publique, et la
// vignette de la vitrine pointait sur /showroom/undefined (audit des parcours,
// 2026-09-15). Calculé ici, unique, avec repli sur l'identifiant du partenaire
// quand le nom n'est pas encore renseigné.
// Normalisation partagée avec la vitrine /p/:slug (utils/slugPartenaire.js) :
// une même entreprise doit s'écrire pareil sur ses deux pages publiques.
async function slugDisponible(base, partnerId) {
  return slugUnique(base, {
    collection: PartnerShowroom,
    proprietaire: partnerId,
    exclure: { partnerId: { $ne: partnerId } },
  });
}

export async function upsertShowroom(req, res) {
  try {
    const safe = pick(req.body, SHOWROOM_SAFE_FIELDS);
    const existant = await PartnerShowroom.findOne({ partnerId: req.user._id }).select("slug companyName isPublished").lean();
    const nom = safe.companyName ?? existant?.companyName;
    // Le slug suit le nom tant que le showroom n'est pas publié ; publié, il
    // reste stable (une adresse partagée ne doit pas casser au premier renommage).
    if (!existant?.slug || (!existant?.isPublished && safe.companyName && safe.companyName !== existant?.companyName)) {
      safe.slug = await slugDisponible(nom, req.user._id);
    }
    const showroom = await PartnerShowroom.findOneAndUpdate(
      { partnerId: req.user._id },
      { $set: { ...safe, updatedAt: new Date() }, $setOnInsert: { partnerId: req.user._id } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
    res.json(showroom);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function publishShowroom(req, res) {
  try {
    // Bug réel corrigé (audit) : contrairement à toute autre annonce publique
    // du site (véhicule, chauffeur, Import/Export), publier un showroom ne
    // vérifiait AUCUNE identité/certification — un compte "partenaire" tout
    // juste inscrit (email+téléphone vérifiés, rien d'autre) pouvait publier
    // instantanément une page publique dans l'annuaire showrooms, visible de
    // tous. Même garde que vehicleController.createVehicle/driverController
    // .createDriver : Founding Partner toujours exempté, sinon KYC identité
    // pour un particulier, certification pour une entreprise.
    const refus = refusDePublication(req.user, "publier votre showroom");
    if (refus) return res.status(403).json(refus);

    // Upsert : crée le showroom s'il n'existe pas encore, puis publie — avec
    // un slug garanti, sans quoi la page publique n'existe pas.
    const existant = await PartnerShowroom.findOne({ partnerId: req.user._id }).select("slug companyName").lean();
    const set = { isPublished: true, publishedAt: new Date() };
    if (!existant?.slug) set.slug = await slugDisponible(existant?.companyName, req.user._id);
    const showroom = await PartnerShowroom.findOneAndUpdate(
      { partnerId: req.user._id },
      { $set: set, $setOnInsert: { partnerId: req.user._id } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
    res.json(showroom);
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

export async function getPublicShowroom(req, res) {
  try {
    const { id } = req.params;
    const isMongoId = /^[0-9a-f]{24}$/i.test(id);
    const filter = isMongoId
      ? { partnerId: id, isPublished: true }
      : { slug: id, isPublished: true };

    const showroom = await PartnerShowroom.findOne(filter).lean();
    if (!showroom) return res.status(404).json({ message: "Showroom non trouvé" });

    // Incrémenter les vues sans bloquer la réponse
    PartnerShowroom.findByIdAndUpdate(showroom._id, { $inc: { viewCount: 1 } }).exec();

    // Route publique, sans authentification — subscription/kycStatus (plan,
    // statut de facturation, vérification interne) ne doivent jamais y fuiter :
    // seul isFounder est réellement exploité par PartnerShowroomPublic.jsx.
    const partner = await User.findById(showroom.partnerId)
      .select("firstName lastName isFounder country partnerRating")
      .lean();

    // Aucun contact direct partenaire n'est plus jamais exposé (audit 2026-08) :
    // phone/whatsapp/email étaient renvoyés bruts via le spread du document
    // showroom complet — retirés explicitement, le frontend doit utiliser le
    // service client centralisé (customerServiceContact.js) ou le chat supervisé.
    // eslint-disable-next-line no-unused-vars -- exclusion : contacts jamais exposés
    const { phone, whatsapp, wechat, email, ...safeShowroom } = showroom;
    res.json({ ...safeShowroom, partnerInfo: partner });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

export async function getPublicShowrooms(req, res) {
  try {
    const { country, brand, page = 1 } = req.query;
    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const filter = { isPublished: true };

    // Annuaire PUBLIC : les comptes de test n'y figurent pas. Ils restent
    // pleinement fonctionnels et visibles côté administration.
    const horsTest = await clauseHorsComptesDeTest("partnerId");
    if (horsTest) Object.assign(filter, horsTest);

    if (country) filter.exportCountries = { $in: [country] };
    if (brand) {
      // Échappement ReDoS : caractères spéciaux neutralisés
      // `String()` et plafond de longueur : sans eux, `?brand[]=a&brand[]=b`
      // (tableau) faisait planter escapeRegex en 500.
      filter.brands = { $in: [new RegExp(escapeRegex(String(brand).slice(0, 100)), "i")] };
    }

    const [showrooms, total] = await Promise.all([
      PartnerShowroom.find(filter)
        // Annuaire public : jamais de contact direct (audit 2026-11-30 — la
        // fiche était protégée depuis 2026-08, la liste livrait encore
        // téléphone, WhatsApp, WeChat et e-mail de chaque partenaire).
        .select("-photos -videos -team -openingHours -phone -whatsapp -wechat -email")
        .sort({ "trustScore.overall": -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PartnerShowroom.countDocuments(filter),
    ]);

    res.json({ showrooms, total, pages: Math.ceil(total / limit) });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ══════════════════════════════════════════════════════════════
// PERFORMANCE SCORE (calcul en temps réel)
// ══════════════════════════════════════════════════════════════
export async function getPerformanceScore(req, res) {
  try {
    const partnerId = req.user._id;

    const [leads, quotes, bookings] = await Promise.all([
      Lead.find({ partnerId }).limit(0).lean(),
      Quote.find({ partnerId }).limit(0).lean(),
      getPartnerBookings(partnerId),
    ]);

    const totalOrders      = bookings.length;
    const completed        = bookings.filter((b) => b.status === "completed").length;
    const cancelled        = bookings.filter((b) => b.status === "cancelled").length;
    const leadsTotal       = leads.length;
    const leadsWon         = leads.filter((l) => l.status === "gagne").length;
    const quotesAccepted   = quotes.filter((q) => q.status === "accepte").length;
    const quotesTotal      = quotes.filter((q) => q.status !== "brouillon").length;

    const completionRate   = totalOrders > 0 ? Math.round((completed / totalOrders) * 100) : 0;
    const cancellationRate = totalOrders > 0 ? Math.round((cancelled / totalOrders) * 100) : 0;
    const conversionRate   = leadsTotal   > 0 ? Math.round((leadsWon / leadsTotal) * 100) : 0;
    const quoteRate        = quotesTotal  > 0 ? Math.round((quotesAccepted / quotesTotal) * 100) : 0;

    // Score /100 — pondération selon l'activité réelle
    const hasActivity = totalOrders + leadsTotal + quotesTotal > 0;
    const score = hasActivity
      ? Math.min(Math.round(
          completionRate   * 0.35 +
          (100 - cancellationRate) * 0.20 +
          conversionRate   * 0.25 +
          quoteRate        * 0.20
        ), 100)
      : 0;

    // Mise à jour du trust score du showroom (sans bloquer si absent)
    PartnerShowroom.findOneAndUpdate(
      { partnerId },
      { $set: {
        "trustScore.overall":          score,
        "trustScore.completionRate":   completionRate,
        "trustScore.cancellationRate": cancellationRate,
        "trustScore.lastUpdated":      new Date(),
      } }
    ).exec();

    res.json({
      score,
      completionRate,
      cancellationRate,
      conversionRate,
      quoteRate,
      totalOrders,
      completed,
      cancelled,
      leadsTotal,
      leadsWon,
      quotesTotal,
      quotesAccepted,
    });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── ADMIN — Stats globales PMS ────────────────────────────────────────────────
export async function getAdminPMSStats(req, res) {
  try {
    const [totalShowrooms, publishedShowrooms, totalLeads, wonLeads, totalQuotes, acceptedQuotes] = await Promise.all([
      PartnerShowroom.countDocuments(),
      PartnerShowroom.countDocuments({ isPublished: true }),
      Lead.countDocuments(),
      Lead.countDocuments({ status: "gagne" }),
      Quote.countDocuments(),
      Quote.countDocuments({ status: "accepte" }),
    ]);
    res.json({ totalShowrooms, publishedShowrooms, totalLeads, wonLeads, totalQuotes, acceptedQuotes });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── ADMIN — Vitrines de TOUS les partenaires réels (29/12/2026) ──────────────
// L'onglet « Vitrines partenaires » ne lisait que les showrooms de l'espace pro
// (PartnerShowroom), une option que chaque partenaire configure lui-même :
// 0 en production pour 22 partenaires réels, l'onglet paraissait vide alors
// que chaque partenaire a sa page publique (/partner/:id, ou /p/:slug). On part
// donc des partenaires réels (comptes de test exclus, même source que la
// Direction) et on donne pour chacun ce que voit un visiteur : ses offres en
// ligne par métier (approuvées, disponibles, chiffrées — mêmes critères que
// l'activation), l'adresse de sa page et son showroom s'il en a un.
export async function getAdminVitrines(req, res) {
  try {
    const partenaires = await partenairesReels();
    const ids = partenaires.map((p) => p._id);
    const [activations, entreprises, showrooms, slugs, abonnements] = await Promise.all([
      evaluerActivations(partenaires),
      PartnerBusiness.find({ owner: { $in: ids } }).select("owner companyName isDefault createdAt").sort({ isDefault: -1, createdAt: 1 }).lean(),
      PartnerShowroom.find({ partnerId: { $in: ids } }).select("partnerId companyName slug isPublished viewCount").lean(),
      User.find({ _id: { $in: ids } }).select("vitrineSlug lastLogin isActive kycStatus").lean(),
      Subscription.find({ vendor: { $in: ids } }).select("vendor plan planDetails").lean(),
    ]);
    // Formule RÉELLEMENT en vigueur (29/12/2026), même règle que planEffectif :
    // abonnement payant actif et non échu, sinon Offre Partenaire Fondateur en
    // cours (= Pro), sinon Gratuit — avec la date de fin de ce qui s'applique.
    const maintenant = new Date();
    const abonnementDe = new Map(abonnements.map((a) => [String(a.vendor), a]));
    const finsFondateur = new Map(await Promise.all(partenaires.filter((p) => p.isFounder)
      .map(async (p) => [String(p._id), await finOffreFondateur(p._id)])));
    const formuleDe = (k) => {
      const sub = abonnementDe.get(k);
      if (planActifDe(sub)) return { code: sub.plan, libelle: LIBELLE_PLAN[sub.plan] || sub.plan, origine: "abonnement", jusqua: sub.planDetails.endDate };
      const fin = finsFondateur.get(k);
      if (fin && fin > maintenant) return { code: "business", libelle: LIBELLE_PLAN.business, origine: "fondateur", jusqua: fin };
      return { code: "free", libelle: LIBELLE_PLAN.free, origine: fin ? "fondateur_termine" : "gratuit", jusqua: null };
    };
    const entrepriseDe = new Map();
    for (const b of entreprises) if (!entrepriseDe.has(String(b.owner))) entrepriseDe.set(String(b.owner), b.companyName);
    const showroomDe = new Map(showrooms.map((s) => [String(s.partnerId), s]));
    const complementDe = new Map(slugs.map((u) => [String(u._id), u]));
    const vitrines = partenaires.map((p) => {
      const k = String(p._id);
      const a = activations.get(k);
      const c = complementDe.get(k) || {};
      const sh = showroomDe.get(k);
      return {
        _id: p._id,
        prenom: p.firstName || "", nom: p.lastName || "", email: p.email || "", telephone: p.phone || "",
        entreprise: entrepriseDe.get(k) || null,
        metier: p.partnerActivity || null,
        pays: p.country || null,
        isFounder: !!p.isFounder,
        validationPartenaire: p.validationPartenaire || null,
        kycStatus: c.kycStatus || null,
        isActive: c.isActive !== false,
        derniereConnexion: c.lastLogin || null,
        inscritLe: p.createdAt || null,
        formule: formuleDe(k),
        statut: a?.statut || "inscrit",
        manquants: a?.manquants || [],
        offres: a?.offres || { vehicules: 0, chauffeurs: 0, activites: 0, pieces: 0, annoncesExport: 0, total: 0 },
        demandesRecues: a?.premieresDemandes?.recues || 0,
        adresse: c.vitrineSlug ? `/p/${c.vitrineSlug}` : `/partner/${k}`,
        adresseCourte: !!c.vitrineSlug,
        showroom: sh ? { _id: sh._id, nom: sh.companyName || null, slug: sh.slug || null, publie: !!sh.isPublished, vues: sh.viewCount || 0 } : null,
      };
    }).sort((x, y) => y.offres.total - x.offres.total || new Date(y.inscritLe || 0) - new Date(x.inscritLe || 0));
    const enLigne = vitrines.filter((v) => v.offres.total > 0).length;
    res.json({
      vitrines,
      resume: {
        partenaires: vitrines.length,
        avecOffresEnLigne: enLigne,
        sansOffre: vitrines.length - enLigne,
        offresEnLigne: vitrines.reduce((n, v) => n + v.offres.total, 0),
        adressesCourtes: vitrines.filter((v) => v.adresseCourte).length,
        showrooms: showrooms.length,
        parFormule: vitrines.reduce((acc, v) => {
          const cle = v.formule.origine === "fondateur" ? "fondateur" : v.formule.code === "free" ? "gratuit" : v.formule.libelle;
          acc[cle] = (acc[cle] || 0) + 1;
          return acc;
        }, {}),
      },
    });
  } catch (err) {
    logger.error("[PMS] vitrines", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── ADMIN — Liste tous les showrooms partenaires ──────────────────────────────
export async function getAdminShowrooms(req, res) {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const page  = Math.max(Number(req.query.page) || 1, 1);
    const filter = {};
    if (req.query.published === "true")  filter.isPublished = true;
    if (req.query.published === "false") filter.isPublished = false;

    const [showrooms, total] = await Promise.all([
      PartnerShowroom.find(filter)
        .populate("partnerId", "firstName lastName email phone kycStatus isFounder validationPartenaire.statut validationPartenaire.entrepriseVerifiee isActive role")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PartnerShowroom.countDocuments(filter),
    ]);
    res.json({ showrooms, total });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}

// ── ADMIN — Forcer publication / dépublication d'un showroom ─────────────────
export async function adminToggleShowroom(req, res) {
  try {
    const showroom = await PartnerShowroom.findById(req.params.id);
    if (!showroom) return res.status(404).json({ message: "Showroom introuvable" });
    showroom.isPublished = !showroom.isPublished;
    await showroom.save();
    res.json({ isPublished: showroom.isPublished });
  } catch (err) {
    logger.error("[PMS]", err);
    res.status(500).json({ message: "Erreur serveur. Réessayez dans un instant." });
  }
}
