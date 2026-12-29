import logger from "../utils/logger.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { listerTransactions, syntheseTransactions, commissionsRegistre } from "../services/registreTransactions.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";
import { planEffectif, planOuvre, messageRefus } from "../services/planAccess.js";

// Page des statistiques (/stats, 29/12/2026) : les VRAIS chiffres, tous
// services, lus dans le registre unique des transactions — toute la
// plateforme pour l'administration (poste finance), ses propres transactions
// pour un partenaire. Montants par devise, jamais convertis ni additionnés
// entre devises. Pour un partenaire, les totaux (ce qui le concerne en
// argent) restent visibles quelle que soit sa formule ; l'évolution mensuelle
// et le classement sont des statistiques, réservées à l'Espace Pro
// (constants/planFeatures.js fait autorité).

const PERIODES = [7, 30, 90, 365];

async function offres(partenaire) {
  const test = partenaire ? [] : await idsComptesDeTest();
  const proprio = (champ) => (partenaire ? { [champ]: partenaire } : test.length ? { [champ]: { $nin: test } } : {});
  const compter = (M, champ, filtre) => M.countDocuments({ ...proprio(champ), ...filtre });
  const modeles = [[Vehicle, "owner"], [Driver, "owner"], [Activity, "owner"], [SparePart, "owner"], [ImportExportListing, "partner"]];
  const [publiees, enAttente] = await Promise.all([
    Promise.all(modeles.map(([M, c]) => compter(M, c, { status: "approved" }))),
    Promise.all(modeles.map(([M, c]) => compter(M, c, { status: "pending" }))),
  ]);
  const somme = (t) => t.reduce((a, b) => a + b, 0);
  return { publiees: somme(publiees), enAttente: somme(enAttente) };
}

export const statistiquesTransactions = async (req, res) => {
  try {
    const role = req.user?.role;
    if (role !== "admin" && role !== "partenaire") return res.status(403).json({ message: "Accès réservé aux partenaires et à l'administration." });
    const jours = PERIODES.includes(Number(req.query.jours)) ? Number(req.query.jours) : 30;
    const maintenant = new Date();
    const depuis = new Date(maintenant.getTime() - jours * 86_400_000);
    const debutSixMois = new Date(maintenant.getFullYear(), maintenant.getMonth() - 5, 1);
    const partenaire = role === "admin" ? null : req.user._id;

    const [lignes, lignesSixMois, commissions, mesOffres] = await Promise.all([
      listerTransactions({ partenaire, depuis, jusqua: maintenant }),
      listerTransactions({ partenaire, depuis: debutSixMois, jusqua: maintenant }),
      commissionsRegistre({ partenaire, depuis, jusqua: maintenant }),
      offres(partenaire),
    ]);
    const synthese = syntheseTransactions(lignes, { maintenant });
    const parMois = syntheseTransactions(lignesSixMois, { maintenant }).parMois;

    let detailVerrouille = null;
    if (partenaire && !planOuvre(await planEffectif(partenaire), "statistiques")) detailVerrouille = messageRefus("statistiques");

    res.json({
      portee: partenaire ? "partenaire" : "plateforme",
      jours, depuis, jusqua: maintenant,
      ...synthese,
      parMois: detailVerrouille ? null : parMois,
      classement: detailVerrouille ? null : synthese.classement,
      detailVerrouille,
      commissions,
      offres: mesOffres,
    });
  } catch (err) {
    logger.error("statistiquesTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
