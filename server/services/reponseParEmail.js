// ═══════════════════════════════════════════════════════════════════════════
// RÉPONDRE DEPUIS L'E-MAIL (lot D3, 22/12/2026 ; étendu le même jour)
// ═══════════════════════════════════════════════════════════════════════════
// Les e-mails de nouvelle demande portent des boutons (Accepter / Refuser, ou
// Décliner). Chacun ouvre /reponse-reservation?j=<jeton>&choix=… : une PAGE DE
// CONFIRMATION, jamais une action au simple chargement (les antivirus et
// aperçus de messagerie ouvrent les liens tout seuls).
//
// Types couverts : réservation (r), demande d'essai (e), réservation
// import-export (i), sollicitation logistique (l — décliner seulement :
// accepter = chiffrer un devis, dans l'espace prestataire).
//
// Le jeton :
//  • désigne UNE demande et SON destinataire, signé HMAC (JWT_SECRET) —
//    aucun stockage, comparaison à temps constant ;
//  • expire : délai de réponse pour une réservation, 72 h pour les autres
//    (délai de réponse retenu le 13/12 pour réservations et logistique) ;
//  • ne sert qu'une fois : il n'agit que sur une demande encore en attente ;
//    traitée, le lien affiche « déjà traitée ».
// Chaque réponse passe par le MÊME code que le tableau de bord (service ou
// contrôleur existant, contrôle du propriétaire compris), source EMAIL.
import crypto from "crypto";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import DemandeLogistique from "../models/DemandeLogistique.js";
import Prestataire from "../models/Prestataire.js";
import { DELAI_REPONSE_MS } from "../utils/partnerResponseReminders.js";
import { PARTNER_CANCEL_REASONS } from "../constants/bookingCancelReasons.js";
import { STATUTS_TERMINAUX } from "../constants/logistique.js";
import { invokeController } from "../utils/invokeController.js";

const PREFIXE = "reponse-reservation:";
export const VALIDITE_AUTRES_MS = 72 * 3600 * 1000;
// Motifs proposés sur la page : ceux d'un partenaire, hors codes système.
export const MOTIFS_REFUS_EMAIL = PARTNER_CANCEL_REASONS
  .filter(([code]) => !["partner_no_response", "solde_non_regle", "financement_refuse"].includes(code));
const MOTIFS_ESSAI = [["vehicle_unavailable", "Véhicule indisponible / déjà vendu"], ["other", "Autre motif"]];
// Mêmes libellés que le bloc « À traiter » (src/components/ATraiter).
const MOTIFS_IE = [
  ["Véhicule plus disponible", "Véhicule plus disponible"],
  ["Prix ou informations de l'annonce à corriger", "Prix ou informations de l'annonce à corriger"],
  ["Destination non desservie", "Destination non desservie"],
  ["Autre raison", "Autre raison"],
];
const MOTIFS_LOGISTIQUE = [
  ["Trajet non desservi", "Trajet non desservi"],
  ["Pas de disponibilité à ces dates", "Pas de disponibilité à ces dates"],
  ["Marchandise ou véhicule hors de notre activité", "Marchandise ou véhicule hors de notre activité"],
  ["Autre raison", "Autre raison"],
];
// Heure proposée par défaut selon la plage demandée par le client.
const HEURE_PLAGE = { morning: "10:00", afternoon: "15:00", evening: "18:30" };

const secret = () => process.env.JWT_SECRET || "vit-auto-dev";
const b64 = (s) => Buffer.from(s).toString("base64url");
const signer = (charge) => crypto.createHmac("sha256", secret()).update(PREFIXE + charge).digest("base64url");
const siteUrl = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");
const estId = (v) => /^[a-f\d]{24}$/i.test(String(v));
const TYPES = { r: "reservation", e: "essai", i: "import_export", l: "logistique" };
const CODE_TYPE = Object.fromEntries(Object.entries(TYPES).map(([c, t]) => [t, c]));

// `bookingId` reste accepté (liens de réservation déjà envoyés).
export function creerJetonReponse({ bookingId, id = bookingId, partnerId, expireLe, type = "reservation" }) {
  const t = CODE_TYPE[type] || "r";
  const charge = b64(JSON.stringify({ b: String(id), u: String(partnerId), e: new Date(expireLe).getTime(), ...(t !== "r" ? { t } : {}) }));
  return `${charge}.${signer(charge)}`;
}

// → { type, id, bookingId, partnerId, expireLe } ; null si falsifié ou illisible.
// L'expiration n'est PAS refusée ici : la page doit pouvoir dire « délai
// dépassé » plutôt que « lien invalide ».
export function lireJetonReponse(jeton) {
  const [charge, signature] = String(jeton || "").split(".");
  if (!charge || !signature) return null;
  const attendu = Buffer.from(signer(charge));
  const recu = Buffer.from(signature);
  if (recu.length !== attendu.length || !crypto.timingSafeEqual(recu, attendu)) return null;
  try {
    const { b, u, e, t = "r" } = JSON.parse(Buffer.from(charge, "base64url").toString());
    if (!estId(b) || !estId(u) || !Number.isFinite(e) || !TYPES[t]) return null;
    return { type: TYPES[t], id: b, bookingId: b, partnerId: u, expireLe: new Date(e) };
  } catch { return null; }
}

const lien = (j, choix) => `${siteUrl()}/reponse-reservation?j=${encodeURIComponent(j)}&choix=${choix}`;
const deuxBoutons = (j) => [
  { libelle: "Accepter", url: lien(j, "accepter"), style: "principal" },
  { libelle: "Refuser", url: lien(j, "refuser"), style: "secondaire" },
];

// Boutons de l'e-mail de réservation. Leasing exclu : la réponse passe par
// l'étude du financement, à faire dans l'espace partenaire.
export function boutonsReponseEmail(booking, partnerId, notifieLe = new Date()) {
  if (!booking?._id || !partnerId || booking.type === "leasing" || booking.status !== "pending") return [];
  return deuxBoutons(creerJetonReponse({ id: booking._id, partnerId, expireLe: new Date(new Date(notifieLe).getTime() + DELAI_REPONSE_MS) }));
}

/** Boutons d'une demande d'essai, d'une réservation import-export ou d'une sollicitation logistique. */
export function boutonsDemandeEmail(type, id, destinataireId, maintenant = new Date()) {
  if (!id || !destinataireId || !["essai", "import_export", "logistique"].includes(type)) return [];
  const j = creerJetonReponse({ type, id, partnerId: destinataireId, expireLe: new Date(new Date(maintenant).getTime() + VALIDITE_AUTRES_MS) });
  if (type === "logistique") {
    return [
      { libelle: "Envoyer un devis", url: `${siteUrl()}/transit/logistique/${id}`, style: "principal" },
      { libelle: "Décliner", url: lien(j, "refuser"), style: "secondaire" },
    ];
  }
  return deuxBoutons(j);
}

const nomCourt = (p, n) => [p, n ? `${String(n).trim()[0]}.` : null].filter(Boolean).join(" ") || "Client";
const jour = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const motifsVue = (liste) => liste.map(([code, libelle]) => ({ code, libelle }));

// ── Un module par type : lire (état + résumé, aucune écriture) et répondre ──
const MODULES = {
  reservation: {
    async lire(id, partnerId) {
      const b = await Booking.findById(id)
        .select("reference type status adminValidation.status clientInfo.firstName clientInfo.lastName startDate endDate location.startDate location.endDate chauffeur.date vehicle driver activity part")
        .populate("vehicle", "title owner").populate("driver", "firstName lastName owner")
        .populate("activity", "title owner").populate("part", "title owner").lean();
      const ressource = b && (b.vehicle || b.driver || b.activity || b.part);
      if (!ressource || String(ressource.owner) !== partnerId) return null;
      const debut = b.location?.startDate || b.startDate || b.chauffeur?.date;
      const fin = b.location?.endDate || b.endDate;
      return {
        enAttente: b.status === "pending" && b.adminValidation?.status === "approved",
        statut: b.status,
        resume: {
          libelle: "Réservation",
          reference: b.reference,
          titre: b.vehicle?.title || b.activity?.title || b.part?.title
            || (b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim() : null) || "Réservation",
          client: nomCourt(b.clientInfo?.firstName, b.clientInfo?.lastName),
          detail: debut ? (fin ? `Du ${jour(debut)} au ${jour(fin)}` : `Le ${jour(debut)}`) : null,
        },
        motifs: MOTIFS_REFUS_EMAIL,
      };
    },
    async repondre(id, partnerId, { choix, motif }) {
      const service = await import("./bookingActionService.js");
      return choix === "accepter"
        ? service.acceptBooking({ bookingId: id, actorId: partnerId, source: "EMAIL" })
        : service.rejectBooking({ bookingId: id, actorId: partnerId, reasonCode: motif, source: "EMAIL" });
    },
  },

  essai: {
    async lire(id, partnerId) {
      const l = await SalesLead.findById(id)
        .select("partner status reference requestType listingSnapshot.title client.firstName client.lastName requested.date requested.slot requested.customSlot").lean();
      if (!l || String(l.partner) !== partnerId) return null;
      const avecRdv = l.requestType !== "callback";
      return {
        enAttente: l.status === "SENT_TO_PARTNER",
        statut: l.status,
        resume: {
          libelle: avecRdv ? "Demande d'essai" : "Rappel demandé",
          reference: l.reference,
          titre: l.listingSnapshot?.title || "Véhicule",
          client: nomCourt(l.client?.firstName, l.client?.lastName),
          detail: avecRdv && l.requested?.date ? `Le ${jour(l.requested.date)}${l.requested.customSlot ? ` (${l.requested.customSlot})` : ""}` : null,
        },
        motifs: MOTIFS_ESSAI,
        // Pour accepter un essai, l'heure exacte du rendez-vous est demandée.
        champs: avecRdv ? { heure: HEURE_PLAGE[l.requested?.slot] || "10:00", adresse: true } : null,
      };
    },
    async repondre(id, partnerId, { choix, motif, note, heure, adresse }) {
      const svc = await import("./salesLeadService.js");
      const lead = await SalesLead.findById(id);
      try {
        if (choix === "accepter") {
          if (lead.requestType !== "callback" && !/^\d{2}:\d{2}$/.test(String(heure || ""))) {
            return { statusCode: 400, body: { message: "Indiquez l'heure du rendez-vous." } };
          }
          await svc.partnerAccept(lead, { actorId: partnerId, source: "EMAIL", time: heure || null, address: adresse || null, date: lead.requested?.date });
        } else {
          await svc.partnerRefuse(lead, { actorId: partnerId, source: "EMAIL", reason: motif, note: note || null });
        }
        return { statusCode: 200, body: {} };
      } catch (err) {
        return { statusCode: err.status || err.statusCode || 409, body: { message: err.message || "Action impossible." } };
      }
    },
  },

  import_export: {
    async lire(id, partnerId) {
      const t = await IETransaction.findById(id).select("partner client listing status directPurchase adminValidation.status createdAt")
        .populate("listing", "title").populate("client", "firstName lastName").lean();
      if (!t || String(t.partner) !== partnerId) return null;
      const visible = t.directPurchase !== true || t.adminValidation?.status === "approved";
      return {
        enAttente: t.status === "reserved" && visible,
        statut: t.status,
        resume: {
          libelle: "Réservation import-export",
          reference: String(t._id).slice(-8).toUpperCase(),
          titre: t.listing?.title || "Annonce import-export",
          client: nomCourt(t.client?.firstName, t.client?.lastName),
          detail: null,
        },
        motifs: MOTIFS_IE,
      };
    },
    async repondre(id, partnerId, { choix, motif, note }) {
      const ctrl = await import("../controllers/ieTransactionController.js");
      const user = { _id: partnerId, role: "partenaire" };
      return choix === "accepter"
        ? invokeController(ctrl.confirmReservation, { params: { id }, user, source: "EMAIL" })
        : invokeController(ctrl.cancelTransaction, { params: { id }, body: { reason: [motif, note].filter(Boolean).join(" — ") }, user, source: "EMAIL" });
    },
  },

  logistique: {
    accepterParEmail: false,
    async lire(id, userId) {
      const prest = await Prestataire.findOne({ user: userId, statut: "actif" }).select("_id").lean();
      if (!prest) return null;
      const d = await DemandeLogistique.findById(id).select("reference statut typeBesoin depart arrivee sollicitations").lean();
      const s = d?.sollicitations?.find((x) => String(x.prestataire) === String(prest._id));
      if (!s) return null;
      return {
        enAttente: s.reponse === "en_attente" && !STATUTS_TERMINAUX.includes(d.statut),
        statut: s.reponse !== "en_attente" ? `reponse_${s.reponse}` : d.statut,
        resume: {
          libelle: "Demande logistique",
          reference: d.reference,
          titre: `${d.depart?.ville || "?"} → ${d.arrivee?.ville || "?"}`,
          client: null,
          detail: [d.depart?.pays, d.arrivee?.pays].filter(Boolean).join(" → ") || null,
        },
        motifs: MOTIFS_LOGISTIQUE,
        lienAccepter: `/transit/logistique/${id}`,
      };
    },
    async repondre(id, userId, { motif, note }) {
      const ctrl = await import("../controllers/logistiqueController.js");
      return invokeController(ctrl.repondreSollicitation, {
        params: { id }, body: { reponse: "decline", message: [motif, note].filter(Boolean).join(" — ") },
        user: { _id: userId, role: "prestataire" }, source: "EMAIL",
      });
    },
  },
};

// État de la demande désignée par le jeton (aucune écriture).
export async function etatReponse(jeton, maintenant = new Date()) {
  const j = lireJetonReponse(jeton);
  if (!j) return { etat: "invalide" };
  const vue = await MODULES[j.type].lire(j.id, j.partnerId).catch(() => null);
  if (!vue) return { etat: "invalide" };
  const base = { type: j.type, ...vue.resume, expireLe: j.expireLe, accepterParEmail: MODULES[j.type].accepterParEmail !== false };
  if (!vue.enAttente) return { etat: "deja_traitee", statut: vue.statut, ...base };
  if (maintenant > j.expireLe) return { etat: "expire", ...base };
  return {
    etat: "a_traiter", ...base,
    motifs: motifsVue(vue.motifs),
    ...(vue.champs ? { champs: vue.champs } : {}),
    ...(vue.lienAccepter ? { lienAccepter: vue.lienAccepter } : {}),
  };
}

// Exécute la réponse confirmée sur la page. → { statusCode, body }
export async function repondreParEmail({ jeton, choix, motif, note, heure, adresse }) {
  const etat = await etatReponse(jeton);
  if (etat.etat === "invalide") return { statusCode: 400, body: { message: "Lien invalide." } };
  if (etat.etat === "deja_traitee") return { statusCode: 409, body: { message: "Cette demande a déjà été traitée.", etat } };
  if (etat.etat === "expire") return { statusCode: 410, body: { message: "Le délai de réponse est dépassé.", etat } };
  if (!["accepter", "refuser"].includes(choix)) return { statusCode: 400, body: { message: "Réponse inconnue." } };
  if (choix === "accepter" && !etat.accepterParEmail) return { statusCode: 400, body: { message: "Cette demande se traite depuis votre espace." } };
  if (choix === "refuser" && !etat.motifs.some((m) => m.code === motif)) {
    return { statusCode: 400, body: { message: "Choisissez le motif du refus." } };
  }
  const { type, id, partnerId } = lireJetonReponse(jeton);
  const propre = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const r = await MODULES[type].repondre(id, partnerId, { choix, motif, note: propre(note, 300), heure: propre(heure, 5), adresse: propre(adresse, 300) });
  if (r.statusCode >= 400) return { statusCode: r.statusCode, body: { message: r.body?.message || "Action impossible." } };
  return { statusCode: 200, body: { ok: true, choix, type, reference: etat.reference } };
}
