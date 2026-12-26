import AlerteRecherche, { MAX_ALERTES_PAR_COMPTE, MODES_ALERTE } from "../models/AlerteRecherche.js";
import { PART_CATEGORIES } from "../constants/spareParts.js";
import { ACTIVITY_TYPES } from "../constants/activityTypes.js";
import { deviseDuPays } from "../utils/montantLocal.js";
import { libelleAlerte, lienCatalogue } from "../services/alertesRecherche.js";
import logger from "../utils/logger.js";

// Alertes de recherche (lot 4, exploitant 2026-12-17) — voir
// services/alertesRecherche.js pour l'envoi.
const CATEGORIES = ["SUV", "Berline", "Sportif", "Citadine", "Monospace", "Pick-up", "Cabriolet", "Utilitaire"];
const vue = (a) => ({ id: String(a._id), libelle: a.libelle, criteres: a.criteres, lien: lienCatalogue(a.criteres), actif: a.actif, dernierEnvoi: a.dernierEnvoi, createdAt: a.createdAt });

export const mesAlertes = async (req, res) => {
  const alertes = await AlerteRecherche.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ alertes: alertes.map(vue), max: MAX_ALERTES_PAR_COMPTE });
};

export const creerAlerte = async (req, res) => {
  try {
    const b = req.body || {};
    if (!MODES_ALERTE.includes(b.mode)) {
      return res.status(400).json({ message: "Une alerte porte sur des véhicules à louer ou à acheter, des pièces, des loisirs ou des chauffeurs." });
    }
    const vehicule = b.mode === "Louer" || b.mode === "Acheter";
    const country = /^[A-Za-z]{2}$/.test(b.country || "") ? b.country.toUpperCase() : null;
    // Prix max : véhicules seulement, et seulement avec un pays — la devise est
    // celle du pays, fixée ici par le serveur (jamais convertie).
    const prix = Number(b.prixMax);
    const prixMax = vehicule && country && Number.isFinite(prix) && prix > 0 ? Math.round(prix) : null;
    const categories = b.mode === "Pieces" ? PART_CATEGORIES : b.mode === "Autres" ? ACTIVITY_TYPES : [];
    const criteres = {
      mode: b.mode,
      country,
      lieu: String(b.lieu || "").trim().slice(0, 80) || null,
      vehicleType: vehicule && CATEGORIES.includes(b.vehicleType) ? b.vehicleType : null,
      etat: b.mode === "Acheter" && ["Neuf", "Occasion"].includes(b.etat) ? b.etat : null,
      categorie: categories.includes(b.categorie) ? b.categorie : null,
      prixMax,
      devise: prixMax != null ? await deviseDuPays(country) : null,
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
  const a = await AlerteRecherche.findOneAndUpdate({ jeton }, { $set: { actif: false } }, { returnDocument: "after" }).lean();
  if (!a) return res.status(404).json({ message: "Lien invalide ou alerte déjà supprimée." });
  res.json({ message: `Vous ne recevrez plus l'alerte « ${a.libelle} ».`, libelle: a.libelle });
};
