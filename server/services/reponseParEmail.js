// ═══════════════════════════════════════════════════════════════════════════
// RÉPONDRE À UNE RÉSERVATION DEPUIS L'E-MAIL (lot D3, 22/12/2026)
// ═══════════════════════════════════════════════════════════════════════════
// L'e-mail « Nouvelle commande transmise » porte deux boutons, Accepter et
// Refuser. Chacun ouvre /reponse-reservation?j=<jeton>&choix=… : une PAGE DE
// CONFIRMATION, jamais une action au simple chargement (les antivirus et
// aperçus de messagerie ouvrent les liens tout seuls).
//
// Le jeton :
//  • désigne UNE réservation et SON partenaire, signé HMAC (JWT_SECRET) —
//    aucun stockage, comparaison à temps constant ;
//  • expire avec le délai de réponse (DELAI_REPONSE_MS après la transmission) ;
//  • ne sert qu'une fois : il n'agit que sur une réservation encore « en
//    attente » ; acceptée, refusée ou expirée, le lien affiche « déjà traitée ».
// L'action passe par bookingActionService — exactement le même chemin que le
// tableau de bord et les boutons WhatsApp (contrôle du propriétaire compris).
import crypto from "crypto";
import Booking from "../models/Booking.js";
import { DELAI_REPONSE_MS } from "../utils/partnerResponseReminders.js";
import { PARTNER_CANCEL_REASONS } from "../constants/bookingCancelReasons.js";

const PREFIXE = "reponse-reservation:";
// Motifs proposés sur la page : ceux d'un partenaire, hors codes système.
export const MOTIFS_REFUS_EMAIL = PARTNER_CANCEL_REASONS
  .filter(([code]) => !["partner_no_response", "solde_non_regle", "financement_refuse"].includes(code));

const secret = () => process.env.JWT_SECRET || "vit-auto-dev";
const b64 = (s) => Buffer.from(s).toString("base64url");
const signer = (charge) => crypto.createHmac("sha256", secret()).update(PREFIXE + charge).digest("base64url");
const siteUrl = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");

export function creerJetonReponse({ bookingId, partnerId, expireLe }) {
  const charge = b64(JSON.stringify({ b: String(bookingId), u: String(partnerId), e: new Date(expireLe).getTime() }));
  return `${charge}.${signer(charge)}`;
}

// → { bookingId, partnerId, expireLe } ; null si falsifié ou illisible.
// L'expiration n'est PAS refusée ici : la page doit pouvoir dire « délai
// dépassé » plutôt que « lien invalide ».
export function lireJetonReponse(jeton) {
  const [charge, signature] = String(jeton || "").split(".");
  if (!charge || !signature) return null;
  const attendu = Buffer.from(signer(charge));
  const recu = Buffer.from(signature);
  if (recu.length !== attendu.length || !crypto.timingSafeEqual(recu, attendu)) return null;
  try {
    const { b, u, e } = JSON.parse(Buffer.from(charge, "base64url").toString());
    if (!/^[a-f\d]{24}$/i.test(b) || !/^[a-f\d]{24}$/i.test(u) || !Number.isFinite(e)) return null;
    return { bookingId: b, partnerId: u, expireLe: new Date(e) };
  } catch { return null; }
}

// Boutons de l'e-mail. Leasing exclu : la réponse passe par l'étude du
// financement, à faire dans l'espace partenaire.
export function boutonsReponseEmail(booking, partnerId, notifieLe = new Date()) {
  if (!booking?._id || !partnerId || booking.type === "leasing" || booking.status !== "pending") return [];
  const j = creerJetonReponse({ bookingId: booking._id, partnerId, expireLe: new Date(new Date(notifieLe).getTime() + DELAI_REPONSE_MS) });
  const url = (choix) => `${siteUrl()}/reponse-reservation?j=${encodeURIComponent(j)}&choix=${choix}`;
  return [
    { libelle: "Accepter", url: url("accepter"), style: "principal" },
    { libelle: "Refuser", url: url("refuser"), style: "secondaire" },
  ];
}

const nomCourt = (p, n) => [p, n ? `${String(n).trim()[0]}.` : null].filter(Boolean).join(" ") || "Client";
const jour = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

// État de la demande désignée par le jeton (aucune écriture).
export async function etatReponse(jeton, maintenant = new Date()) {
  const j = lireJetonReponse(jeton);
  if (!j) return { etat: "invalide" };
  const b = await Booking.findById(j.bookingId)
    .select("reference type status adminValidation.status clientInfo.firstName clientInfo.lastName startDate endDate location.startDate location.endDate chauffeur.date vehicle driver activity part")
    .populate("vehicle", "title owner").populate("driver", "firstName lastName owner")
    .populate("activity", "title owner").populate("part", "title owner").lean();
  if (!b) return { etat: "invalide" };
  const ressource = b.vehicle || b.driver || b.activity || b.part;
  if (!ressource || String(ressource.owner) !== j.partnerId) return { etat: "invalide" };
  const debut = b.location?.startDate || b.startDate || b.chauffeur?.date;
  const fin = b.location?.endDate || b.endDate;
  const resume = {
    reference: b.reference,
    titre: b.vehicle?.title || b.activity?.title || b.part?.title
      || (b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim() : null) || "Réservation",
    client: nomCourt(b.clientInfo?.firstName, b.clientInfo?.lastName),
    detail: debut ? (fin ? `Du ${jour(debut)} au ${jour(fin)}` : `Le ${jour(debut)}`) : null,
    expireLe: j.expireLe,
  };
  if (b.status !== "pending" || b.adminValidation?.status !== "approved") return { etat: "deja_traitee", statut: b.status, ...resume };
  if (maintenant > j.expireLe) return { etat: "expire", ...resume };
  return { etat: "a_traiter", ...resume, motifs: MOTIFS_REFUS_EMAIL.map(([code, libelle]) => ({ code, libelle })) };
}

// Exécute la réponse confirmée sur la page. → { statusCode, body }
export async function repondreParEmail({ jeton, choix, motif }) {
  const etat = await etatReponse(jeton);
  if (etat.etat === "invalide") return { statusCode: 400, body: { message: "Lien invalide." } };
  if (etat.etat === "deja_traitee") return { statusCode: 409, body: { message: "Cette demande a déjà été traitée.", etat } };
  if (etat.etat === "expire") return { statusCode: 410, body: { message: "Le délai de réponse est dépassé.", etat } };
  if (choix === "refuser" && !MOTIFS_REFUS_EMAIL.some(([code]) => code === motif)) {
    return { statusCode: 400, body: { message: "Choisissez le motif du refus." } };
  }
  if (!["accepter", "refuser"].includes(choix)) return { statusCode: 400, body: { message: "Réponse inconnue." } };
  const { bookingId, partnerId } = lireJetonReponse(jeton);
  const service = await import("./bookingActionService.js");
  const r = choix === "accepter"
    ? await service.acceptBooking({ bookingId, actorId: partnerId, source: "EMAIL" })
    : await service.rejectBooking({ bookingId, actorId: partnerId, reasonCode: motif, source: "EMAIL" });
  if (r.statusCode >= 400) return { statusCode: r.statusCode, body: { message: r.body?.message || "Action impossible." } };
  return { statusCode: 200, body: { ok: true, choix, reference: etat.reference } };
}
