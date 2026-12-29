import logger from "../utils/logger.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { listerTransactions, syntheseTransactions, commissionsRegistre } from "../services/registreTransactions.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";
import { planEffectif, planOuvre, messageRefus } from "../services/planAccess.js";
import User from "../models/User.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { csvRow } from "../utils/csv.js";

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

// ── Export du registre des transactions (29/12/2026) ───────────────────────
// Pour la comptabilité : TOUTES les transactions de tous les services (l'export
// des réservations ne couvrait ni les ventes, ni l'import-export, ni la
// logistique), chacune dans sa devise, jamais convertie. L'administration
// (poste finance) exporte la plateforme, logistique comprise ; un partenaire
// exporte ses propres transactions. Période : jours=7|30|90|365, ou tout.
const LIBELLE_SERVICE = { location: "Location", chauffeur: "Chauffeur", loisirs: "Loisirs", pieces: "Pièces détachées", leasing: "Leasing", essai: "Essai", vente: "Vente", import_export: "Import-export", logistique: "Logistique" };
const LIBELLE_STATUT = { en_cours: "En cours", terminee: "Terminée", annulee: "Annulée", litige: "Litige" };
const dateCsv = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export const exporterTransactions = async (req, res) => {
  try {
    const role = req.user?.role;
    if (role !== "admin" && role !== "partenaire") return res.status(403).json({ message: "Accès réservé aux partenaires et à l'administration." });
    const admin = role === "admin";
    const jours = PERIODES.includes(Number(req.query.jours)) ? Number(req.query.jours) : null;
    const maintenant = new Date();
    const depuis = jours ? new Date(maintenant.getTime() - jours * 86_400_000) : null;
    const lignes = await listerTransactions({ partenaire: admin ? null : req.user._id, depuis, jusqua: maintenant, avecLogistique: admin });
    lignes.sort((a, b) => b.creeLe - a.creeLe);

    const ids = [...new Set(lignes.flatMap((l) => [l.client, admin ? l.partenaire : null]).filter(Boolean))];
    const [personnes, entreprises] = await Promise.all([
      User.find({ _id: { $in: ids } }).select("firstName lastName email").lean(),
      admin ? PartnerBusiness.find({ owner: { $in: ids } }).select("owner companyName isDefault createdAt").sort({ isDefault: -1, createdAt: 1 }).lean() : [],
    ]);
    const nomDe = new Map(personnes.map((u) => [String(u._id), `${u.firstName || ""} ${u.lastName || ""}`.trim()]));
    const emailDe = new Map(personnes.map((u) => [String(u._id), u.email || ""]));
    const entrepriseDe = new Map();
    for (const b of entreprises) if (!entrepriseDe.has(String(b.owner))) entrepriseDe.set(String(b.owner), b.companyName);

    const entete = ["Créée le", "Terminée le", "Service", "Référence", "Objet", "Statut", "Montant", "Devise", "Commission VIT AUTO", "Client"];
    if (admin) entete.push("E-mail du client", "Partenaire", "E-mail du partenaire");
    const corps = lignes.map((l) => {
      const ligne = [dateCsv(l.creeLe), dateCsv(l.termineLe), LIBELLE_SERVICE[l.service] || l.service, l.reference || "", l.libelle || "",
        LIBELLE_STATUT[l.statut] || l.statut, l.montant ?? "", l.devise || "", l.commission ?? "", nomDe.get(l.client) || ""];
      if (admin) ligne.push(emailDe.get(l.client) || "", entrepriseDe.get(l.partenaire) || nomDe.get(l.partenaire) || "", emailDe.get(l.partenaire) || "");
      return ligne;
    });
    const csv = [entete, ...corps].map(csvRow).join("\n");
    const nom = `vit-auto-transactions-${jours ? `${jours}j` : "tout"}-${maintenant.toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${nom}"`);
    res.send(`\uFEFF${csv}`);
  } catch (err) {
    logger.error("exporterTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
