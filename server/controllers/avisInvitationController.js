import crypto from "crypto";
import logger from "../utils/logger.js";
import AvisInvitation from "../models/AvisInvitation.js";
import Review from "../models/Review.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";

// ── Invitations à noter un loueur (exploitant, 2026-12-06) ─────────────────
// Voir models/AvisInvitation.js. Le loueur crée un lien personnel, l'envoie à
// un client qu'il a servi hors du site (WhatsApp, e-mail…), le client se
// connecte et note. L'avis cible le loueur (targetType "partner") et porte
// origine "hors_site".

const DUREE_VALIDITE_JOURS = 60;
const MAX_INVITATIONS_EN_ATTENTE = 200;

const APP_URL = () => process.env.APP_URL || "https://vit-auto.com";
const lienDe = (jeton) => `${APP_URL()}/avis/${jeton}`;
const estExpiree = (inv) => !inv.utiliseeLe && inv.expireLe < new Date();

function nomDuLoueur(u) {
  return u?.business?.companyName || [u?.firstName, u?.lastName].filter(Boolean).join(" ") || "Loueur VIT AUTO";
}

// POST /api/reviews/invitations — le loueur crée un lien.
export const creerInvitation = async (req, res) => {
  try {
    if (req.user.role !== "partenaire") {
      return res.status(403).json({ message: "Réservé aux partenaires." });
    }
    const enAttente = await AvisInvitation.countDocuments({
      partenaire: req.user._id, utiliseeLe: null, expireLe: { $gt: new Date() },
    });
    if (enAttente >= MAX_INVITATIONS_EN_ATTENTE) {
      return res.status(429).json({ message: `Vous avez déjà ${enAttente} invitations en attente. Attendez qu'elles soient utilisées ou expirées.` });
    }
    const repere = String(req.body?.repere || "").trim().slice(0, 80);
    const invitation = await AvisInvitation.create({
      partenaire: req.user._id,
      jeton: crypto.randomBytes(24).toString("base64url"),
      repere,
      expireLe: new Date(Date.now() + DUREE_VALIDITE_JOURS * 24 * 3600 * 1000),
    });
    res.status(201).json({
      invitation: { _id: invitation._id, repere, expireLe: invitation.expireLe, statut: "en_attente" },
      lien: lienDe(invitation.jeton),
      loueur: nomDuLoueur(req.user),
    });
  } catch (err) {
    logger.error("creerInvitation:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/reviews/invitations/mine — les invitations du loueur et leur statut.
export const mesInvitations = async (req, res) => {
  try {
    const liste = await AvisInvitation.find({ partenaire: req.user._id })
      .sort({ createdAt: -1 }).limit(50)
      .populate("avis", "note commentaire createdAt")
      .lean();
    res.json({
      invitations: liste.map((inv) => ({
        _id: inv._id,
        repere: inv.repere,
        createdAt: inv.createdAt,
        expireLe: inv.expireLe,
        statut: inv.utiliseeLe ? "utilisee" : estExpiree(inv) ? "expiree" : "en_attente",
        lien: inv.utiliseeLe || estExpiree(inv) ? null : lienDe(inv.jeton),
        avis: inv.avis ? { note: inv.avis.note, commentaire: inv.avis.commentaire, createdAt: inv.avis.createdAt } : null,
      })),
    });
  } catch (err) {
    logger.error("mesInvitations:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/reviews/invitations/:jeton — public : à qui l'avis s'adresse.
export const lireInvitation = async (req, res) => {
  try {
    const inv = await AvisInvitation.findOne({ jeton: String(req.params.jeton) }).lean();
    if (!inv) return res.status(404).json({ message: "Ce lien d'avis n'existe pas." });
    const loueur = await User.findById(inv.partenaire).select("firstName lastName business.companyName business.logo defaultLocation.city isActive").lean();
    if (!loueur?.isActive) return res.status(404).json({ message: "Ce lien d'avis n'existe pas." });
    res.json({
      loueur: { _id: loueur._id, nom: nomDuLoueur(loueur), logo: loueur.business?.logo || null, ville: loueur.defaultLocation?.city || null },
      statut: inv.utiliseeLe ? "utilisee" : estExpiree(inv) ? "expiree" : "en_attente",
    });
  } catch (err) {
    logger.error("lireInvitation:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/reviews/invitations/:jeton — le client connecté dépose son avis.
export const deposerAvisInvite = async (req, res) => {
  const note = Number(req.body?.note);
  const commentaire = String(req.body?.commentaire || "").trim().slice(0, 1000);
  if (!Number.isInteger(note) || note < 1 || note > 5) {
    return res.status(400).json({ message: "Note entre 1 et 5." });
  }
  let reservee = null;
  try {
    const inv = await AvisInvitation.findOne({ jeton: String(req.params.jeton) }).lean();
    if (!inv) return res.status(404).json({ message: "Ce lien d'avis n'existe pas." });
    if (inv.utiliseeLe) return res.status(409).json({ message: "Ce lien a déjà servi : un avis a été déposé." });
    if (estExpiree(inv)) return res.status(410).json({ message: "Ce lien a expiré. Demandez-en un nouveau au loueur." });
    if (String(inv.partenaire) === String(req.user._id)) {
      return res.status(403).json({ message: "Vous ne pouvez pas noter votre propre agence." });
    }
    const dejaNote = await Review.exists({ origine: "hors_site", reviewer: req.user._id, targetId: inv.partenaire });
    if (dejaNote) return res.status(409).json({ message: "Vous avez déjà noté ce loueur." });

    // Réservation atomique du lien : deux envois simultanés ne créent jamais
    // deux avis.
    reservee = await AvisInvitation.findOneAndUpdate(
      { _id: inv._id, utiliseeLe: null },
      { $set: { utiliseeLe: new Date() } },
      { returnDocument: "after" },
    );
    if (!reservee) return res.status(409).json({ message: "Ce lien a déjà servi : un avis a été déposé." });

    const review = await Review.create({
      reviewer: req.user._id,
      targetType: "partner",
      targetId: inv.partenaire,
      origine: "hors_site",
      invitation: inv._id,
      note,
      commentaire,
    });
    await AvisInvitation.updateOne({ _id: inv._id }, { $set: { avis: review._id } });

    const titre = "Nouvel avis sur votre agence ⭐";
    const message = `${req.user.firstName || "Un client"} a laissé un avis ${note}/5 sur votre agence, grâce à votre invitation.`;
    const doc = await Notification.create({ user: inv.partenaire, type: "new_review", titre, message, lien: "/vendor/dashboard?tab=clients" });
    global._io?.to(`user_${inv.partenaire}`).emit("notification_new", {
      _id: doc._id, type: "new_review", titre, message, lien: doc.lien, lu: false, createdAt: doc.createdAt,
    });

    res.status(201).json({ review: { _id: review._id, note, commentaire, origine: "hors_site" } });
  } catch (err) {
    // Échec après réservation du lien : on le rend de nouveau utilisable.
    if (reservee) await AvisInvitation.updateOne({ _id: reservee._id, avis: null }, { $set: { utiliseeLe: null } }).catch(() => {});
    if (err.code === 11000) return res.status(409).json({ message: "Vous avez déjà noté ce loueur." });
    logger.error("deposerAvisInvite:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
