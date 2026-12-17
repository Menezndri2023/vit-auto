import AlerteRecherche, { MAX_ALERTES_PAR_COMPTE } from "../models/AlerteRecherche.js";
import { libelleAlerte } from "../services/alertesRecherche.js";
import logger from "../utils/logger.js";

// Alertes de recherche (lot 4, exploitant 2026-12-17) — voir
// services/alertesRecherche.js pour l'envoi.
const CATEGORIES = ["SUV", "Berline", "Sportif", "Citadine", "Monospace", "Pick-up", "Cabriolet", "Utilitaire"];
const vue = (a) => ({ id: String(a._id), libelle: a.libelle, criteres: a.criteres, actif: a.actif, dernierEnvoi: a.dernierEnvoi, createdAt: a.createdAt });

export const mesAlertes = async (req, res) => {
  const alertes = await AlerteRecherche.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ alertes: alertes.map(vue), max: MAX_ALERTES_PAR_COMPTE });
};

export const creerAlerte = async (req, res) => {
  try {
    const b = req.body || {};
    if (!["Louer", "Acheter"].includes(b.mode)) {
      return res.status(400).json({ message: "Une alerte porte sur des véhicules à louer ou à acheter." });
    }
    const criteres = {
      mode: b.mode,
      country: /^[A-Za-z]{2}$/.test(b.country || "") ? b.country.toUpperCase() : null,
      lieu: String(b.lieu || "").trim().slice(0, 80) || null,
      vehicleType: CATEGORIES.includes(b.vehicleType) ? b.vehicleType : null,
      etat: ["Neuf", "Occasion"].includes(b.etat) ? b.etat : null,
    };
    const existantes = await AlerteRecherche.find({ user: req.user._id }).lean();
    const doublon = existantes.find((a) => JSON.stringify({ ...a.criteres }) === JSON.stringify(criteres) && a.actif);
    if (doublon) return res.status(200).json({ alerte: vue(doublon), message: "Cette alerte existe déjà." });
    if (existantes.filter((a) => a.actif).length >= MAX_ALERTES_PAR_COMPTE) {
      return res.status(409).json({ message: `Vous avez déjà ${MAX_ALERTES_PAR_COMPTE} alertes actives : supprimez-en une pour en créer une autre.` });
    }
    const alerte = await AlerteRecherche.create({ user: req.user._id, criteres, libelle: libelleAlerte(criteres) });
    res.status(201).json({ alerte: vue(alerte), message: "Alerte créée : vous serez prévenu des nouvelles annonces, au plus une fois par jour." });
  } catch (err) {
    logger.error("creerAlerte:", err);
    res.status(500).json({ message: "Impossible de créer l'alerte." });
  }
};

export const supprimerAlerte = async (req, res) => {
  const r = await AlerteRecherche.deleteOne({ _id: req.params.id, user: req.user._id });
  if (!r.deletedCount) return res.status(404).json({ message: "Alerte introuvable." });
  res.json({ message: "Alerte supprimée." });
};

// Désabonnement en un clic depuis l'e-mail : le jeton suffit, sans connexion.
export const desabonner = async (req, res) => {
  const jeton = String(req.params.jeton || "");
  if (!/^[a-f0-9]{48}$/.test(jeton)) return res.status(404).json({ message: "Lien invalide." });
  const a = await AlerteRecherche.findOneAndUpdate({ jeton }, { $set: { actif: false } }, { new: true }).lean();
  if (!a) return res.status(404).json({ message: "Lien invalide ou alerte déjà supprimée." });
  res.json({ message: `Vous ne recevrez plus l'alerte « ${a.libelle} ».`, libelle: a.libelle });
};
