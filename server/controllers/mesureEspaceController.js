import { createHash } from "node:crypto";
import MesureEspacePartenaire from "../models/MesureEspacePartenaire.js";
import logger from "../utils/logger.js";

// Rubriques mesurées, par espace (étape 5 du programme de consolidation,
// 2026-12-09). Toute autre valeur est ignorée : le compteur ne peut pas être
// rempli de clés arbitraires.
export const RUBRIQUES_MESUREES = {
  // + groupe « Outils Pro » (un seul espace partenaire, 01/01/2027).
  "mon-espace":     ["dashboard", "commandes", "opportunites", "annonces", "entreprises", "calendrier", "clients", "documents", "finances", "reservations",
    "prospects", "vitrine", "statistiques", "equipe", "api", "assistance"],
  // Anciennes pages (redirigées depuis le 01/01/2027) : gardées pour l'historique.
  "espace-pro":     ["stats", "equipe", "api", "support"],
  "outils-avances": ["home", "onboarding", "company", "showroom", "fleet", "leads", "quotes", "analytics", "performance"],
};

const jourUTC = (d = new Date()) => d.toISOString().slice(0, 10);

// Empreinte d'un partenaire : permet de compter les partenaires DISTINCTS sans
// conserver leur identifiant (non réversible, propre à cette mesure).
const empreinte = (userId) => createHash("sha256").update(`mesure-espace:${userId}`).digest("hex").slice(0, 16);

// POST /api/analytics/espace-partenaire  { espace, rubrique }
// Répond toujours 204 : la mesure ne doit jamais gêner le partenaire.
export const noterOuvertureEspace = async (req, res) => {
  res.status(204).end();
  try {
    const { espace, rubrique } = req.body || {};
    if (!RUBRIQUES_MESUREES[espace]?.includes(rubrique)) return;
    // Seuls les vrais partenaires comptent : ni admin, ni compte de test.
    if (req.user?.role !== "partenaire" || req.user?.isTestAccount) return;
    await MesureEspacePartenaire.updateOne(
      { jour: jourUTC(), espace, rubrique },
      { $inc: { ouvertures: 1 }, $addToSet: { empreintes: empreinte(req.user._id) } },
      { upsert: true },
    );
  } catch (err) {
    logger.warn("noterOuvertureEspace:", err.message);
  }
};

// Agrégat sur les `jours` derniers jours : ouvertures et partenaires distincts
// par espace et par rubrique. Les rubriques jamais ouvertes figurent à 0.
export async function calculerUsageEspaces(jours = 90) {
  const depuis = jourUTC(new Date(Date.now() - (jours - 1) * 864e5));
  const lignes = await MesureEspacePartenaire.find({ jour: { $gte: depuis } }).lean();
  const parCle = new Map();
  const partenairesEspace = {};
  let premierJour = null;
  for (const l of lignes) {
    const cle = `${l.espace}|${l.rubrique}`;
    const acc = parCle.get(cle) || { ouvertures: 0, empreintes: new Set() };
    acc.ouvertures += l.ouvertures || 0;
    (l.empreintes || []).forEach((e) => acc.empreintes.add(e));
    parCle.set(cle, acc);
    (partenairesEspace[l.espace] ||= new Set());
    (l.empreintes || []).forEach((e) => partenairesEspace[l.espace].add(e));
    if (!premierJour || l.jour < premierJour) premierJour = l.jour;
  }
  const espaces = Object.entries(RUBRIQUES_MESUREES).map(([espace, rubriques]) => ({
    espace,
    partenaires: partenairesEspace[espace]?.size || 0,
    rubriques: rubriques.map((rubrique) => {
      const acc = parCle.get(`${espace}|${rubrique}`);
      return { rubrique, ouvertures: acc?.ouvertures || 0, partenaires: acc?.empreintes.size || 0 };
    }),
  }));
  return { jours, depuis, premiereMesure: premierJour, espaces };
}

// GET /api/analytics/espaces-partenaire?jours=90  (admin)
export const usageEspaces = async (req, res) => {
  try {
    const jours = Math.min(Math.max(parseInt(req.query.jours, 10) || 90, 1), 365);
    res.json(await calculerUsageEspaces(jours));
  } catch (err) {
    logger.error("usageEspaces:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
