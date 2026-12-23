/**
 * VIT AUTO — Relance automatique des dossiers partenaire incomplets
 *
 * Couvre les systèmes de vérification partenaire (Founding Partner
 * onboarding — brouillon incomplet ET LOI/Accord envoyés mais jamais signés,
 * Vérification Partenaire, Certification 7 niveaux) : un dossier resté
 * incomplet ou bloqué (documents manquants, brouillon jamais soumis, lien de
 * signature jamais utilisé) ne recevait jusqu'ici aucune relance sauf action
 * manuelle admin ponctuelle.
 *
 * Volontairement PAS un job BullMQ : le quota Redis (Upstash) est déjà sous
 * tension (voir queue/connection.js) — un setInterval en mémoire suffit pour
 * un scan quotidien et n'ajoute aucune charge Redis. dispatch.* garde de
 * toute façon son repli synchrone si Redis est indisponible.
 */
import crypto from "crypto";
import logger from "./logger.js";
import { avecVerrou } from "./schedulerLock.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import { evaluerPartenaire, DOCUMENTS_PARTENAIRE } from "../services/validationPartenaire.js";
import Vehicle from "../models/Vehicle.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import Driver from "../models/Driver.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { dispatch } from "../queue/index.js";
import { nonBloquant } from "./nonBloquant.js";
import { EMAIL_COMPTE_DEMO } from "../services/demo/annoncesDemo.js";

const APP_URL = process.env.APP_URL || "https://vit-auto.com";

const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours entre deux relances du même dossier
const STALE_MS    = 3 * 24 * 60 * 60 * 1000; // ignore les dossiers créés il y a moins de 3 jours

// Au-delà, on se tait. Un partenaire qui n'a pas complété son dossier après
// trois rappels ne le fera pas au quatrième : insister ne convertit personne,
// entraîne les plaintes pour courrier indésirable et abîme la réputation
// d'envoi pour ceux qui attendent une confirmation de réservation. La relance
// reprend d'elle-même dès que la liste des pièces manquantes change.
const MAX_RELANCES = 3;

function isDue(lastReminderSentAt, reminderCount = 0) {
  if (reminderCount >= MAX_RELANCES) return false;
  return !lastReminderSentAt || (Date.now() - new Date(lastReminderSentAt).getTime()) > COOLDOWN_MS;
}

// Relance manuelle demandée par l'admin (sans délai) : mêmes pièces que la
// relance automatique, jamais à un partenaire déjà validé.
export async function relancerValidation(userId) {
  const r = await evaluerPartenaire(userId);
  if (!r) return { erreur: "Partenaire introuvable." };
  if (r.statut === "suspendu") return { erreur: "Dossier suspendu : aucune relance." };
  if (!r.manquants.length) return { erreur: "Aucune pièce ne manque à ce partenaire." };
  const missingDocs = r.manquants.map((c) => DOCUMENTS_PARTENAIRE[c]?.libelle || c);
  const ok = await sendReminder(demandePieces(userId, r));
  return ok ? { missingDocs } : { erreur: "Utilisateur introuvable." };
}

// Relance des pièces exigées (validation du partenaire). Partenaire déjà
// validé (exigence ajoutée le 13/12/2026, identité pour tous) : la pièce est
// DEMANDÉE, son compte reste actif — application, e-mail ET WhatsApp.
function demandePieces(userId, r) {
  const missingDocs = r.manquants.map((c) => DOCUMENTS_PARTENAIRE[c]?.libelle || c);
  const portalPath = DOCUMENTS_PARTENAIRE[r.manquants[0]]?.lien || "/vendor/dashboard";
  if (r.statut !== "valide") return { userId, companyName: null, missingDocs, portalPath };
  return {
    userId, companyName: null, missingDocs, portalPath,
    compteActif: true,
    titre: "📋 Pièce demandée — votre compte reste actif",
    message: `VIT AUTO demande désormais à tous ses partenaires : ${missingDocs.join(", ")}. Votre compte reste actif et vos offres restent en ligne ; merci de compléter votre dossier.`,
    whatsapp: { demande: "une pièce à compléter dans votre dossier", detail: `${missingDocs.join(", ")} — votre compte reste actif.`, reference: "Mon dossier" },
  };
}

export async function sendReminder({ userId, companyName, missingDocs, portalPath, titre: titreDemande, message: messageDemande, whatsapp, compteActif = false, badgeEntreprise = false, premiereAnnonce = null, typeNotif = "dossier_partenaire" }) {
  const user = await User.findById(userId).select("firstName email").lean();
  if (!user) return false;
  const titre   = titreDemande || "📋 Dossier partenaire incomplet";
  const message = messageDemande || `Il manque des documents dans votre dossier : ${missingDocs.join(", ")}. Complétez-le pour accélérer sa vérification.`;
  // skipEmail : l'e-mail dédié part juste en dessous — sans ce drapeau, le
  // filet e-mail des notifications envoyait une SECONDE copie (relevé du
  // 09/10/2026 : chaque relance arrivait en double dans la boîte du partenaire).
  const notif = await Notification.create({ user: userId, titre, message, type: typeNotif, lien: portalPath || null, skipEmail: true }).catch(() => null);
  // "notification_new" (pas "notification") + payload complet — voir
  // insuranceController.notify, même correctif (bug réel trouvé en audit).
  if (notif && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", {
      _id: notif._id, type: typeNotif, titre, message, lien: portalPath || null, lu: false, createdAt: notif.createdAt,
    });
  }
  if (user.email) {
    await dispatch.partnerDocumentsMissing(user.email, String(userId), {
      firstName: user.firstName, companyName, missingDocs, portalPath, compteActif, badgeEntreprise, premiereAnnonce,
    }).catch((e) => logger.error("dispatch.partnerDocumentsMissing:", e.message));
  }
  // WhatsApp (modèle approuvé nouvelle_demande_partenaire) : silencieux sans
  // numéro, jamais bloquant.
  if (whatsapp) dispatch.nouvelleDemandePartenaire(userId, whatsapp).catch(nonBloquant("partnerReminders"));
  return true;
}

// ── Pièces manquantes pour la validation du partenaire ─────────────────────
// Une SEULE relance par partenaire (règle de l'exploitant, 2026-10-09), qui
// liste les pièces exigées pour SON métier et SON entité
// (services/validationPartenaire.js) : permis et CV pour un chauffeur, pièce
// d'identité pour un particulier, registre de commerce pour une entreprise…
// Un partenaire validé, fondateur, suspendu, de test ou supprimé n'en reçoit
// aucune. Elle remplace quatre relances qui demandaient toutes des documents
// d'entreprise, à tous, y compris à des chauffeurs déjà en règle.
// Le compte de démonstration (annonces d'illustration) n'est jamais relancé :
// trois relances partaient vers notre propre adresse, sur le quota d'e-mails.
const joignable = (u) => !u?.isTestAccount && !u?.deletedAt && u?.isActive !== false && u?.email !== EMAIL_COMPTE_DEMO;

async function checkValidationPartenaires() {
  const partenaires = await User.find({ role: "partenaire", deletedAt: null, isActive: { $ne: false }, isTestAccount: { $ne: true }, email: { $ne: EMAIL_COMPTE_DEMO } })
    .select("_id createdAt partnerActivity partnerActivities validationPartenaire.relances validationPartenaire.relanceBadge validationPartenaire.relancePremiereAnnonce validationPartenaire.valideLe")
    .lean();
  let sent = 0;
  for (const p of partenaires) {
    const r = await evaluerPartenaire(p._id);
    if (await relancerPremiereAnnonce(p, r)) { sent++; continue; }
    if (await relancerBadgeEntreprise(p, r)) { sent++; continue; }
    // À compléter, ou validé avec une pièce DEMANDÉE (exigence ajoutée) ;
    // jamais un dossier suspendu.
    if (!r || r.statut === "suspendu" || !r.manquants.length) continue;
    if (Date.now() - new Date(p.createdAt).getTime() < STALE_MS) continue;
    // Le compteur repart quand la liste des pièces manquantes change : le
    // partenaire a avancé, il redevient joignable.
    const signature = r.manquants.join(",");
    const rel = p.validationPartenaire?.relances || {};
    const nombre = rel.signature === signature ? rel.nombre || 0 : 0;
    if (!isDue(rel.signature === signature ? rel.derniere : null, nombre)) continue;
    const ok = await sendReminder(demandePieces(p._id, r));
    if (ok) {
      await User.updateOne({ _id: p._id }, { $set: {
        "validationPartenaire.relances.nombre": nombre + 1,
        "validationPartenaire.relances.derniere": new Date(),
        "validationPartenaire.relances.signature": signature,
      } });
      sent++;
    }
  }
  return sent;
}

// ── Première annonce : UNE relance (exploitant, lot C, 21/12/2026) ──────────
// Un partenaire validé qui n'a encore rien publié (relevé du 21/12 : 4 sur 9)
// n'était relancé par personne. Une seule invitation, 3 jours après sa
// validation, application + e-mail (pas de WhatsApp, décision de l'exploitant).
// Jamais avant le 25/12 (texte relu par l'exploitant ; surcharge de test :
// RELANCE_PREMIERE_ANNONCE_DEBUT). Passe AVANT le badge : publier d'abord.
const ACTION_PUBLICATION = {
  chauffeur:   { libelle: "votre profil chauffeur", bouton: "Publier mon profil", lien: "/vendor?type=chauffeur" },
  loisirs:     { libelle: "votre première activité", bouton: "Publier une activité", lien: "/vendor/submit-activity" },
  pieces:      { libelle: "votre première pièce", bouton: "Publier une pièce", lien: "/vendor/submit-part" },
  exportateur: { libelle: "votre première annonce export", bouton: "Publier une annonce export", lien: "/importer-dashboard" },
};
const ACTION_PAR_DEFAUT = { libelle: "votre première annonce", bouton: "Publier ma première annonce", lien: "/vendor/dashboard" };

export async function nombreAnnonces(userId) {
  const n = await Promise.all([
    Vehicle.countDocuments({ owner: userId }),
    Activity.countDocuments({ owner: userId }),
    SparePart.countDocuments({ owner: userId }),
    Driver.countDocuments({ owner: userId }),
    ImportExportListing.countDocuments({ partner: userId }),
  ]);
  return n.reduce((a, b) => a + b, 0);
}

async function relancerPremiereAnnonce(p, r) {
  if (!r || r.statut !== "valide" || r.manquants.length) return false;
  if (p.validationPartenaire?.relancePremiereAnnonce) return false;
  const debut = new Date(process.env.RELANCE_PREMIERE_ANNONCE_DEBUT || "2026-12-22T00:00:00Z").getTime();
  const depuis = Math.max(new Date(p.validationPartenaire?.valideLe || p.createdAt).getTime(), debut);
  if (Date.now() - depuis < STALE_MS) return false;
  if (await nombreAnnonces(p._id) > 0) return false;
  // Un seul métier connu : bouton direct vers SON formulaire ; sinon l'espace
  // partenaire, dont la carte « Démarrer » propose le bon bouton.
  const metiers = [...new Set([p.partnerActivity, ...(p.partnerActivities || [])].filter(Boolean))];
  const action = (metiers.length === 1 && ACTION_PUBLICATION[metiers[0]]) || ACTION_PAR_DEFAUT;
  const ok = await sendReminder({
    userId: p._id, companyName: null, portalPath: action.lien, missingDocs: [],
    premiereAnnonce: action,
    // Pas une pièce à fournir : type « system », comme les annonces incomplètes.
    typeNotif: "system",
    titre: "🚀 Votre compte est prêt : publiez votre première annonce",
    message: `Votre compte partenaire est validé. Publiez ${action.libelle} pour être visible des clients de votre ville : c'est gratuit et cela prend quelques minutes.`,
  });
  if (ok) await User.updateOne({ _id: p._id }, { $set: { "validationPartenaire.relancePremiereAnnonce": new Date() } });
  return ok;
}

// ── Badge « Entreprise vérifiée » : UNE relance (exploitant, 21/12/2026) ────
// Le registre de commerce, facultatif pour publier, est OBLIGATOIRE pour le
// badge (exploitant, 21/12/2026) ; le partenaire validé qui ne l'a pas
// déposé est invité une seule fois, 3 jours après sa validation, à le fournir
// pour obtenir le badge. Application + e-mail ; pas de WhatsApp (le seul
// modèle approuvé parle d'une demande client à traiter).
async function relancerBadgeEntreprise(p, r) {
  if (!r || r.statut !== "valide" || r.manquants.length) return false;
  if (!(r.facultatifs || []).some((f) => f.code === "registre" && !f.fournie)) return false;
  if (p.validationPartenaire?.relanceBadge) return false;
  // Point de départ : la validation, et jamais avant la mise en service de
  // cette relance (21/12/2026) — aucun envoi avant le 24/12, le temps que
  // l'exploitant relise le message (RELANCE_BADGE_DEBUT : surcharge de test).
  const debut = new Date(process.env.RELANCE_BADGE_DEBUT || "2026-12-21T00:00:00Z").getTime();
  const depuis = Math.max(new Date(p.validationPartenaire?.valideLe || p.createdAt).getTime(), debut);
  if (Date.now() - depuis < STALE_MS) return false;
  const ok = await sendReminder({
    userId: p._id, companyName: null, portalPath: "/vendor/dossier", badgeEntreprise: true,
    missingDocs: [DOCUMENTS_PARTENAIRE.registre.libelle],
    titre: "🏢 Obtenez le badge « Entreprise vérifiée »",
    message: "Votre compte est validé. Pour obtenir le badge « Entreprise vérifiée » sur vos annonces, déposez votre registre de commerce dans Mon dossier : notre équipe le contrôle, puis le badge s'affiche.",
  });
  if (ok) await User.updateOne({ _id: p._id }, { $set: { "validationPartenaire.relanceBadge": new Date() } });
  return ok;
}

// ── Founding Partner — LOI/Accord envoyés mais jamais signés ───────────────
// Comble un angle mort réel : checkFoundingPartnerDrafts ne couvre que
// brouillon/info_demandee — un dossier bloqué à loi_envoyee ou accord_envoye
// (lien de signature expiré, cassé, ou simplement oublié) ne recevait
// jusqu'ici AUCUNE relance automatique, alors que c'est précisément l'étape
// qui empêche le dossier d'avancer. Régénère un token frais (l'ancien peut
// avoir expiré) et renvoie un seul email via documentsReadyReminder.
async function checkFoundingPartnerPendingSignature() {
  const docs = await PartnerOnboarding.find({ status: { $in: ["loi_envoyee", "accord_envoye"] } })
    .select("userId companyInfo status referenceNumber lastReminderSentAt reminderCount updatedAt")
    .populate("userId", "firstName email isTestAccount deletedAt isActive validationPartenaire.statut")
    .lean();
  let sent = 0;
  for (const doc of docs) {
    if (!doc.userId?.email || !joignable(doc.userId)) continue;
    // Un partenaire validé ne reçoit plus aucune relance liée à son dossier
    // (règle de l'exploitant, 2026-10-10) : l'Offre Partenaire Fondateur
    // n'est pas une pièce de validation, sa signature reste à son initiative.
    if (doc.userId.validationPartenaire?.statut === "valide") continue;
    if (Date.now() - new Date(doc.updatedAt).getTime() < STALE_MS) continue;
    if (!isDue(doc.lastReminderSentAt, doc.reminderCount)) continue;

    const isLoiStep = doc.status === "loi_envoyee";
    const token = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const signLink = `${APP_URL}/sign/${token}`;
    const field = isLoiStep ? "loi" : "agreement";

    await PartnerOnboarding.updateOne({ _id: doc._id }, {
      $set: {
        [`${field}.signingToken`]: token,
        [`${field}.signingTokenExpires`]: expires,
        [`${field}.sentAt`]: new Date(),
        lastReminderSentAt: new Date(),
      },
      $inc: { reminderCount: 1 },
    });

    const titre = "✍️ Signature en attente";
    const message = `Votre ${isLoiStep ? "Lettre d'Intention" : "Accord de Partenariat Fondateur"} attend toujours votre signature — votre dossier de l'Offre Partenaire Fondateur ne peut pas avancer sans elle.`;
    const notif = await Notification.create({ user: doc.userId._id, titre, message, type: "system", lien: "/partner-onboarding", skipEmail: true }).catch(() => null);
    if (notif && global._io) {
      global._io.to(`user_${doc.userId._id}`).emit("notification_new", {
        _id: notif._id, type: "dossier_partenaire", titre, message, lien: "/partner-onboarding", lu: false, createdAt: notif.createdAt,
      });
    }

    await dispatch.documentsReadyReminder(String(doc.userId._id), doc.userId.email, {
      firstName:       doc.userId.firstName,
      companyName:     doc.companyInfo?.legalName || doc.userId.firstName,
      referenceNumber: doc.referenceNumber,
      loiUrl:          isLoiStep ? signLink : null,
      agreementUrl:    isLoiStep ? null : signLink,
      expiresAt:       expires,
    }).catch((e) => logger.error("dispatch.documentsReadyReminder:", e.message));

    sent++;
  }
  return sent;
}

// ── Annonces incomplètes ───────────────────────────────────────────────────
// Une annonce sans prix ne peut être ni publiée ni réservée : elle reste en
// brouillon indéfiniment, et le partenaire l'ignore souvent — il a déposé sa
// flotte et croit le travail fait. C'est le cas de 32 véhicules d'un même
// partenaire, complets par ailleurs (ville, photos, contact) et bloqués sur ce
// seul champ.
//
// Le compteur de relance vit sur l'utilisateur et non sur l'annonce : un
// partenaire ayant trente annonces incomplètes doit recevoir UN message, pas
// trente.
async function checkIncompleteListings() {
  const incompletes = await Vehicle.aggregate([
    { $match: {
        status: { $in: ["draft", "pending"] },
        $or: [
          { type: "location", $or: [{ pricePerDay: null }, { pricePerDay: 0 }, { pricePerDay: { $exists: false } }] },
          { type: "vente",    $or: [{ priceForSale: null }, { priceForSale: 0 }, { priceForSale: { $exists: false } }] },
        ],
    } },
    { $group: { _id: "$owner", n: { $sum: 1 }, exemples: { $push: "$title" } } },
  ]);

  let sent = 0;
  for (const grp of incompletes) {
    const user = await User.findById(grp._id).select("firstName email lastListingReminderAt listingReminderCount isTestAccount deletedAt isActive").lean();
    if (!user?.email || !joignable(user)) continue;
    if (!isDue(user.lastListingReminderAt, user.listingReminderCount)) continue;

    await User.updateOne({ _id: grp._id }, { $set: { lastListingReminderAt: new Date() }, $inc: { listingReminderCount: 1 } });

    const titre = "🚗 Annonces à compléter";
    const message = `${grp.n} de vos annonce${grp.n > 1 ? "s sont incomplètes" : " est incomplète"} : il manque le tarif, sans lequel elle${grp.n > 1 ? "s ne peuvent" : " ne peut"} être publiée${grp.n > 1 ? "s" : ""} ni réservée${grp.n > 1 ? "s" : ""}. Exemples : ${grp.exemples.slice(0, 3).join(", ")}.`;
    const notif = await Notification.create({ user: grp._id, titre, message, type: "system", lien: "/vendor/dashboard", skipEmail: true }).catch(() => null);
    if (notif && global._io) {
      global._io.to(`user_${grp._id}`).emit("notification_new", {
        _id: notif._id, type: "dossier_partenaire", titre, message, lien: "/vendor/dashboard", lu: false, createdAt: notif.createdAt,
      });
    }
    // Réutilise le gabarit « dossier incomplet » : le besoin est le même —
    // dire ce qui manque et où le compléter.
    await dispatch.partnerDocumentsMissing(user.email, String(grp._id), {
      firstName: user.firstName,
      companyName: null,
      missingDocs: [`Tarif manquant sur ${grp.n} annonce${grp.n > 1 ? "s" : ""}`],
      portalPath: "/vendor/dashboard",
    }).catch((e) => logger.error("dispatch.partnerDocumentsMissing (annonces):", e.message));

    sent++;
  }
  return sent;
}

export async function checkAndSendPartnerReminders() {
  try {
    // Séquentiel : la validation est évaluée (et enregistrée) avant tout le reste.
    const validation = await checkValidationPartenaires();
    const [fpSig, annonces] = await Promise.all([
      checkFoundingPartnerPendingSignature(),
      checkIncompleteListings(),
    ]);
    const total = validation + fpSig + annonces;
    if (total > 0) {
      logger.info("[PartnerReminders] Relances envoyées", { validation, foundingPartnerSignature: fpSig, annoncesIncompletes: annonces });
    }
    return total;
  } catch (err) {
    logger.error("checkAndSendPartnerReminders:", err);
    return 0;
  }
}

// ── Démarrage : premier passage différé, puis toutes les 24h ──────────────
// Chaque cycle passe par le verrou partagé entre instances (voir
// utils/schedulerLock.js) : jamais deux exécutions simultanées du même cycle.
let _interval = null;
export function startPartnerReminderScheduler() {
  if (_interval) return;
  setTimeout(() => avecVerrou("partnerReminders", 30 * 60 * 1000, () => checkAndSendPartnerReminders()).catch(nonBloquant("partnerReminders")), 5 * 60 * 1000); // 5 min après le démarrage
  _interval = setInterval(() => avecVerrou("partnerReminders", 30 * 60 * 1000, () => checkAndSendPartnerReminders()).catch(nonBloquant("partnerReminders")), 24 * 60 * 60 * 1000);
}
