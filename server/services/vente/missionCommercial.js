// ═══════════════════════════════════════════════════════════════════════════
// LIEN DE MISSION DU COMMERCIAL (lot Vendeur, 24/12/2026)
//
// Plan validé par l'exploitant : chez un vendeur ou un concessionnaire, c'est
// souvent un commercial salarié, sans compte, qui reçoit le client pour
// l'essai. Le gérant lui envoie un LIEN (WhatsApp ou SMS depuis son
// téléphone) qui montre :
//   · le véhicule, la date, l'heure, le lieu et les instructions du rendez-vous ;
//   · le client en « Prénom I. », SANS téléphone ni e-mail : le gérant reste
//     l'interlocuteur du client (contacts masqués) ;
// et qui permet d'envoyer le COMPTE RENDU après l'essai (essai réalisé et avis
// du client, client absent, essai reporté). Le compte rendu passe par la MÊME
// fonction que le tableau de bord (salesLeadService.reportOutcome) : mêmes
// transitions, mêmes messages au client. La vente, elle, reste déclarée par le
// gérant (prix final, commission).
//
// Le lien cesse de marcher quand le dossier est clos (vendu, perdu, annulé),
// sept jours après le rendez-vous, ou quand le gérant le recrée.
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "crypto";
import mongoose from "mongoose";
import SalesLead from "../../models/SalesLead.js";
import { reportOutcome, LeadError } from "../salesLeadService.js";
import { notifyPartner } from "../salesLeadNotifier.js";
import { SALE_LEAD_LABELS } from "../../constants/leadWorkflows.js";
import { IntervenantError } from "../chauffeur/intervenants.js";

const JETON_RE = /^[A-Za-z0-9_-]{32,64}$/;
// Le lien s'émet une fois le rendez-vous d'essai convenu.
export const STATUTS_LIEN_ESSAI = ["PARTNER_ACCEPTED", "CUSTOMER_CONFIRMED", "TEST_DRIVE_SCHEDULED", "CUSTOMER_NO_SHOW"];
// Compte rendu possible sur un essai programmé (ou un client absent qui revient).
const STATUTS_RAPPORT = ["TEST_DRIVE_SCHEDULED", "CUSTOMER_NO_SHOW"];
const TERMINAUX = ["SOLD", "LOST", "CANCELLED"];
const SEPT_JOURS = 7 * 24 * 3600 * 1000;
// « Essai réalisé » ou « client absent » : pas avant 30 min avant l'heure prévue.
const AVANCE_MAX_MS = 30 * 60 * 1000;

// Compte rendu du commercial → résultat du tableau de bord.
export const RESULTATS = {
  interesse:      { testDrive: "completed", commercial: "interested",     libelle: "Essai réalisé — client intéressé" },
  negociation:    { testDrive: "completed", commercial: "negotiation",    libelle: "Essai réalisé — négociation en cours" },
  pas_interesse:  { testDrive: "completed", commercial: "not_interested", libelle: "Essai réalisé — client pas intéressé" },
  realise:        { testDrive: "completed", commercial: null,             libelle: "Essai réalisé" },
  absent:         { testDrive: "no_show",   commercial: null,             libelle: "Client absent" },
  reporte:        { testDrive: "postponed", commercial: null,             libelle: "Essai reporté" },
};

const nouveauJeton = () => crypto.randomBytes(32).toString("base64url");
const origine = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/+$/, "");
const fmt = (d) => (d ? new Date(d).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" }) : "");
const prenomInitiale = (c = {}) => {
  const initiale = (c.lastName || "").slice(0, 1);
  return [c.firstName || "", initiale ? `${initiale}.` : ""].filter(Boolean).join(" ") || null;
};
const versIntervenant = (e) => (e instanceof LeadError ? new IntervenantError(e.statusCode || 400, e.message, e.code || null) : e);

/** Le gérant crée (ou recrée) le lien du commercial pour cet essai. */
export async function emettreLienCommercial({ leadId, user, intervenant }) {
  if (!mongoose.Types.ObjectId.isValid(String(leadId))) throw new IntervenantError(404, "Dossier introuvable.");
  const lead = await SalesLead.findById(leadId);
  if (!lead) throw new IntervenantError(404, "Dossier introuvable.");
  const estAdmin = user?.role === "admin";
  if (!estAdmin && String(lead.partner) !== String(user?._id || "")) throw new IntervenantError(403, "Accès refusé.");
  if (lead.requestType !== "test_drive" || !STATUTS_LIEN_ESSAI.includes(lead.status)) {
    throw new IntervenantError(409, lead.status === "SENT_TO_PARTNER"
      ? "Acceptez d'abord la demande : le lien sert au commercial une fois le rendez-vous d'essai convenu."
      : "Pas de lien de mission à cette étape : il sert pour un essai à venir.", "STATUT_LIEN");
  }
  const jeton = nouveauJeton();
  const prenom = String(intervenant || "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  await SalesLead.updateOne({ _id: lead._id }, {
    $set: { "mission.jeton": jeton, "mission.emisLe": new Date(), "mission.intervenant": prenom, updatedAt: new Date() },
    $push: { history: { action: "lien_commercial_emis", actorType: estAdmin ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD", ...(prenom ? { metadata: { intervenant: prenom } } : {}) } },
  });
  const lien = `${origine()}/mission/${jeton}`;
  const rdv = lead.appointment?.date || lead.requested?.date;
  const message = `Bonjour${prenom ? ` ${prenom}` : ""}, voici l'essai du véhicule ${lead.listingSnapshot?.title || ""} (VIT AUTO ${lead.reference || ""}${rdv ? `, le ${fmt(rdv)}` : ""}). `
    + `Ouvrez ce lien pour voir le rendez-vous, puis envoyez votre compte rendu après l'essai : ${lien}`;
  return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: null };
}

/** Le dossier de ce jeton, ou null si le jeton n'est pas un lien de commercial. */
export async function trouverEssai(jeton) {
  if (!JETON_RE.test(String(jeton || ""))) return null;
  return SalesLead.findOne({ "mission.jeton": jeton });
}

function expire(lead, maintenant = Date.now()) {
  if (TERMINAUX.includes(lead.status)) return true;
  const rdv = lead.appointment?.endAt || lead.appointment?.date;
  return Boolean(rdv && maintenant > new Date(rdv).getTime() + SEPT_JOURS);
}

async function essaiOuvert(jeton) {
  const lead = await trouverEssai(jeton);
  if (!lead || expire(lead)) throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  return lead;
}

const tropTot = (lead, maintenant = Date.now()) => {
  const d = lead.appointment?.date;
  return d && maintenant < new Date(d).getTime() - AVANCE_MAX_MS ? new Date(new Date(d).getTime() - AVANCE_MAX_MS) : null;
};

/** Vue du commercial : le rendez-vous, sans coordonnées ni montant. */
export async function lireEssai(jeton) {
  const lead = await essaiOuvert(jeton);
  const v = lead.listingSnapshot || {};
  const rapport = STATUTS_RAPPORT.includes(lead.status);
  return {
    type: "essai",
    reference: lead.reference || null,
    intervenant: lead.mission?.intervenant || null,
    statut: lead.status,
    statutLibelle: SALE_LEAD_LABELS[lead.status] || lead.status,
    vehicule: v.title || [v.marque, v.modele].filter(Boolean).join(" ") || null,
    annee: v.annee || null,
    client: prenomInitiale(lead.client),
    financement: Boolean(lead.flags?.financing),
    rendezVous: {
      date: lead.appointment?.date || lead.requested?.date || null,
      heure: lead.appointment?.time || null,
      lieu: lead.appointment?.address || null,
      instructions: lead.appointment?.instructions || null,
      confirme: lead.status === "TEST_DRIVE_SCHEDULED" || lead.status === "CUSTOMER_NO_SHOW",
    },
    rapport: rapport ? { possible: true, disponibleA: tropTot(lead) } : null,
    dernierRapport: lead.outcome?.reportedAt ? { le: lead.outcome.reportedAt, essai: lead.outcome.testDrive || null, avis: lead.outcome.commercial || null } : null,
  };
}

/** Le commercial envoie son compte rendu : même fonction que le tableau de bord. */
export async function rapportEssai(jeton, { resultat, note, nouvelleDate, nouvelleHeure } = {}) {
  const lead = await essaiOuvert(jeton);
  const r = RESULTATS[resultat];
  if (!r) throw new IntervenantError(400, "Choisissez le résultat de l'essai.");
  if (!STATUTS_RAPPORT.includes(lead.status)) {
    throw new IntervenantError(409, lead.status === "TEST_DRIVE_COMPLETED" || lead.status === "CUSTOMER_INTERESTED" || lead.status === "NEGOTIATION"
      ? "Le compte rendu de cet essai est déjà enregistré." : "Le rendez-vous n'est pas encore confirmé par le client.", "ETAPE_INVALIDE");
  }
  if (r.testDrive !== "postponed" && tropTot(lead)) {
    throw new IntervenantError(409, `L'essai est prévu le ${fmt(lead.appointment.date)} : le compte rendu s'envoie à partir de 30 minutes avant.`, "TROP_TOT");
  }
  const qui = lead.mission?.intervenant;
  const texte = String(note || "").trim().slice(0, 900);
  try {
    await reportOutcome(lead, {
      actorId: lead.partner, source: "MISSION", testDrive: r.testDrive, commercial: r.commercial,
      note: [qui ? `Compte rendu de ${qui}` : "Compte rendu du commercial", texte].filter(Boolean).join(" : "),
      newDate: nouvelleDate || null, newTime: nouvelleHeure || null,
    });
  } catch (e) { throw versIntervenant(e); }
  // Le gérant est prévenu : c'est lui qui rappelle le client ou déclare la vente.
  await notifyPartner(lead, {
    titre: "📝 Compte rendu d'essai",
    message: `${lead.reference} — ${lead.listingSnapshot?.title || ""} : ${r.libelle}${qui ? ` (${qui})` : ""}.${texte ? ` « ${texte.slice(0, 200)} »` : ""}`,
  }).catch(() => {});
  return { ok: true, statut: lead.status, libelle: r.libelle };
}
