import logger from "../utils/logger.js";
import ImportExportListing from "../models/ImportExportListing.js";
import ImportCostConfig from "../models/ImportCostConfig.js";
import ShippingLaneRate from "../models/ShippingLaneRate.js";
import { computeImportCostForListing } from "../services/importCostEngine.js";
import { deviseDestination, conversionBareme, CHAMPS_BAREME, CHAMPS_LIAISON, nomsActuelsBareme } from "../utils/deviseImport.js";
import { TauxIndisponible } from "../utils/prixAnnonce.js";

const echapper = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const deviseSaisie = (v) => (typeof v === "string" && /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : null);

// Devise d'une liaison : celle du barème du pays de destination, à défaut
// celle du pays lui-même (lot 4c — montants saisis dans la devise du client).
async function deviseDeLiaison(destCountry) {
  const conf = await ImportCostConfig.findOne({ country: new RegExp(`^${echapper(destCountry)}$`, "i") }).select("devise").lean();
  return conf?.devise || (await deviseDestination(destCountry)) || null;
}

// ── GET /api/import-cost/listings/:id/estimate — devis acheteur (public) ────
// L'acheteur choisit un pays (et éventuellement une ville) de destination sur
// la fiche annonce — voir IEListingDetail.jsx. Réservé aux annonces déjà
// approuvées (même règle de visibilité que getListingById).
export const getListingCostEstimate = async (req, res) => {
  try {
    const { destCountry, destCity } = req.query;
    if (!destCountry) return res.status(400).json({ message: "Pays de destination requis." });

    const listing = await ImportExportListing.findById(req.params.id)
      .select("price incoterm incotermPricing currency sourceCountry year status").lean();
    if (!listing) return res.status(404).json({ message: "Annonce introuvable." });
    if (listing.status !== "approved") return res.status(404).json({ message: "Annonce introuvable." });

    // L'Incoterm de l'exportateur dit ce qui est DÉJÀ inclus dans son prix.
    // Sans lui, le moteur ajoutait fret, assurance et chargement même sur une
    // annonce en CIF où l'exportateur les avait déjà facturés : le total était
    // surestimé de plusieurs centaines de dollars, et l'acheteur renonçait sur
    // un chiffre faux.
    //
    // L'acheteur peut demander une autre règle parmi celles que l'exportateur
    // accepte (`incotermPricing`) : le prix change alors avec elle.
    const demande = String(req.query.incoterm || "").toUpperCase();
    const { prixRetenu, incotermRetenu, prixConnu, ...result } = await computeImportCostForListing(listing, { destCountry, destCity, incoterm: demande });
    res.json({
      ...result,
      // L'acheteur doit savoir sur quelle base le total a été calculé, sans
      // quoi il ne peut ni le recouper ni le contester.
      basePrice: {
        amount:   prixRetenu,
        incoterm: incotermRetenu,
        // Une variante acceptée mais sans prix convenu : l'annonce affichera un
        // tiret, jamais un montant deviné.
        priceKnown: prixConnu,
      },
      // Règles que l'exportateur accepte, avec leur prix quand il est fixé.
      incotermOptions: [
        { incoterm: listing.incoterm || null, price: listing.price, isDefault: true },
        ...(listing.incotermPricing || []).map((v) => ({ incoterm: v.incoterm, price: v.price, isDefault: false })),
      ].filter((o) => o.incoterm),
    });
  } catch (err) {
    logger.error("getListingCostEstimate:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ADMIN — Barèmes pays (ImportCostConfig)
// ═══════════════════════════════════════════════════════════════════════════
export const getCostConfigs = async (req, res) => {
  try {
    const configs = await ImportCostConfig.find().sort({ country: 1 }).lean();
    res.json({ configs });
  } catch (err) {
    logger.error("getCostConfigs:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

const COST_CONFIG_FIELDS = [
  "country", "customsDutyPercent", "vatPercent", "transitFixedFee", "redevancesFixedFee",
  "portFeesFixed", "deliveryFixedFee", "insurancePercent", "defaultSeaFreight",
  "defaultInlandTransport", "ageSurchargeThresholdYears", "ageSurchargePercent", "active",
];

export const upsertCostConfig = async (req, res) => {
  try {
    nomsActuelsBareme(req.body);
    const { country } = req.body;
    if (!country) return res.status(400).json({ message: "Pays requis." });

    const payload = {};
    for (const key of COST_CONFIG_FIELDS) {
      if (req.body[key] !== undefined) payload[key] = req.body[key];
    }
    payload.updatedBy = req.user._id;
    // Montants saisis dans la devise du pays de destination (lot 4c) : posée
    // à la création, jamais changée en silence — changer la devise d'un
    // barème réinterpréterait tous ses montants.
    // Les montants que l'admin n'a pas saisis (anciens USD, ou valeurs par
    // défaut du modèle, en USD) sont convertis une fois dans cette devise :
    // sans cela, 150 $US de transit deviendraient 150 DH.
    const existant = await ImportCostConfig.findOne({ country: new RegExp(`^${echapper(country)}$`, "i") }).lean();
    if (!existant?.devise) {
      const devise = deviseSaisie(req.body.devise) || await deviseDestination(country);
      if (!devise) return res.status(400).json({ code: "DEVISE_REQUISE", message: "Devise du pays de destination inconnue : précisez-la (ex. MAD, XOF)." });
      const base = existant || new ImportCostConfig({ country }).toObject();
      try {
        const $set = await conversionBareme({ ...base, devise: null }, CHAMPS_BAREME.filter((c) => payload[c] === undefined), devise);
        Object.assign(payload, $set || {}, { devise });
      } catch (e) {
        if (e instanceof TauxIndisponible) return res.status(409).json({ code: "TAUX_INDISPONIBLE", message: e.message });
        throw e;
      }
    }

    const config = await ImportCostConfig.findOneAndUpdate(
      { country: new RegExp(`^${echapper(country)}$`, "i") },
      payload,
      { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json({ config });
  } catch (err) {
    logger.error("upsertCostConfig:", err);
    if (err.code === 11000) return res.status(409).json({ message: "Un barème existe déjà pour ce pays." });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const deleteCostConfig = async (req, res) => {
  try {
    await ImportCostConfig.findByIdAndDelete(req.params.id);
    res.json({ message: "Barème supprimé." });
  } catch (err) {
    logger.error("deleteCostConfig:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ADMIN — Liaisons de fret (ShippingLaneRate)
// ═══════════════════════════════════════════════════════════════════════════
export const getLaneRates = async (req, res) => {
  try {
    const lanes = await ShippingLaneRate.find().sort({ sourceCountry: 1, destCountry: 1 }).lean();
    res.json({ lanes });
  } catch (err) {
    logger.error("getLaneRates:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const createLaneRate = async (req, res) => {
  try {
    nomsActuelsBareme(req.body);
    const { sourceCountry, destCountry, seaFreight } = req.body;
    if (!sourceCountry || !destCountry || !seaFreight) {
      return res.status(400).json({ message: "Pays d'origine, pays de destination et tarif de fret requis." });
    }
    const devise = deviseSaisie(req.body.devise) || await deviseDeLiaison(destCountry);
    if (!devise) return res.status(400).json({ code: "DEVISE_REQUISE", message: "Devise du pays de destination inconnue : précisez-la (ex. MAD, XOF)." });
    const lane = await ShippingLaneRate.create({
      sourceCountry, destCountry, devise,
      seaFreight: Number(seaFreight),
      inlandTransport: req.body.inlandTransport != null ? Number(req.body.inlandTransport) : undefined,
      carrier: req.body.carrier || null,
      estimatedDelayDays: req.body.estimatedDelayDays ? Number(req.body.estimatedDelayDays) : null,
      updatedBy: req.user._id,
    });
    res.status(201).json({ lane });
  } catch (err) {
    logger.error("createLaneRate:", err);
    if (err.code === 11000) return res.status(409).json({ message: "Cette liaison existe déjà." });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

const LANE_FIELDS = ["seaFreight", "inlandTransport", "carrier", "estimatedDelayDays", "active"];

export const updateLaneRate = async (req, res) => {
  try {
    nomsActuelsBareme(req.body);
    const payload = {};
    for (const key of LANE_FIELDS) {
      if (req.body[key] !== undefined) payload[key] = req.body[key];
    }
    payload.updatedBy = req.user._id;
    // Liaison encore en USD : devise du client posée, montants non saisis
    // convertis une fois (lot 4c).
    const avant = await ShippingLaneRate.findById(req.params.id).lean();
    if (!avant) return res.status(404).json({ message: "Liaison introuvable." });
    if (!avant.devise) {
      const devise = await deviseDeLiaison(avant.destCountry);
      if (devise) {
        try {
          const $set = await conversionBareme(avant, CHAMPS_LIAISON.filter((c) => payload[c] === undefined), devise);
          Object.assign(payload, $set || {}, { devise });
        } catch (e) {
          if (e instanceof TauxIndisponible) return res.status(409).json({ code: "TAUX_INDISPONIBLE", message: e.message });
          throw e;
        }
      }
    }
    const lane = await ShippingLaneRate.findByIdAndUpdate(req.params.id, payload, { returnDocument: "after", runValidators: true });
    if (!lane) return res.status(404).json({ message: "Liaison introuvable." });
    res.json({ lane });
  } catch (err) {
    logger.error("updateLaneRate:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const deleteLaneRate = async (req, res) => {
  try {
    await ShippingLaneRate.findByIdAndDelete(req.params.id);
    res.json({ message: "Liaison supprimée." });
  } catch (err) {
    logger.error("deleteLaneRate:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
