import ImportCostConfig from "../models/ImportCostConfig.js";
import ShippingLaneRate from "../models/ShippingLaneRate.js";
import { facteurEntre, TauxIndisponible } from "../utils/prixAnnonce.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { deviseDestination, deviseBareme } from "../utils/deviseImport.js";
import { computeImportEstimateFee } from "./pricingEngine.js";
import { getIncoterm } from "../constants/incoterms.js";
import { resolveOriginCode } from "../constants/importOrigins.js";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ── Frais de service VIT AUTO (Import) — hybride avec plancher/plafond ───────
// Barème éditable depuis l'admin (PricingConfig.importEstimateFee — voir
// pricingEngine.computeImportEstimateFee()). Distinct de la commission
// import_export prélevée sur le partenaire à la libération des fonds —
// celle-ci est un frais de service facturé à l'ACHETEUR, visible dans son devis.
export async function computeImportServiceFee(montant, devise = "USD") {
  return computeImportEstimateFee(montant, devise);
}

// ── Moteur de calcul du coût total d'importation ─────────────────────────────
// Simplification volontaire (v1 "Estimation" — voir la demande utilisateur
// pour les 3 niveaux prévus : Estimation / Devis partenaire / Prix garanti,
// seule l'Estimation est construite ici) : douane à taux fixe par pays,
// indépendant de l'âge/la cylindrée du véhicule — un raffinement possible,
// pas un objectif de cette version.
//
// Devise (lot 4c, exploitant 2026-12-03 « zéro conversion ») : tout le devis
// est calculé et rendu dans la devise du CLIENT, celle du pays de destination
// (DH pour le Maroc). Les frais du barème y sont saisis directement ; seuls le
// prix de l'exportateur et un fret coté dans une autre devise sont convertis,
// une fois — la seule conversion que la règle autorise. Plus de pivot USD.
//
// `incoterm` : règle de vente déclarée par l'exportateur. Elle détermine ce qui
// est DÉJÀ inclus dans son prix, donc ce que l'acheteur doit encore payer.
// Sans elle, le moteur ajoutait systématiquement fret, assurance et frais de
// chargement — y compris sur une annonce en CIF, où l'exportateur les a déjà
// facturés : le total était alors surestimé de plusieurs centaines de dollars,
// et l'acheteur renonçait sur un chiffre faux.
//
// La matrice de responsabilités par étape vit dans constants/incoterms.js —
// une seule source, partagée avec l'affichage.
export async function computeImportCost({ vehiclePrice, currency, sourceCountry, destCountry, destCity, vehicleYear, incoterm = null }) {
  if (!destCountry) {
    return { available: false, message: "Pays de destination requis." };
  }
  const destRe = new RegExp(`^${escapeRegex(destCountry)}$`, "i");
  const config = await ImportCostConfig.findOne({ country: destRe, active: true }).lean();
  if (!config) {
    return { available: false, message: `Aucun barème d'importation configuré pour "${destCountry}" pour le moment.` };
  }

  let lane = null;
  if (sourceCountry) {
    const sourceRe = new RegExp(`^${escapeRegex(sourceCountry)}$`, "i");
    lane = await ShippingLaneRate.findOne({ sourceCountry: sourceRe, destCountry: destRe, active: true }).lean();
  }

  // Surtaxe véhicule d'occasion au-delà du seuil d'âge (désactivée par défaut,
  // voir ImportCostConfig.ageSurchargePercent) — approximation simple, pas un
  // barème progressif par tranche d'âge réel.
  const vehicleAgeYears = vehicleYear ? new Date().getFullYear() - vehicleYear : null;
  const ageSurchargeApplies = vehicleAgeYears != null
    && config.ageSurchargePercent > 0
    && vehicleAgeYears > config.ageSurchargeThresholdYears;
  // ── Limite d'âge : interdiction, pas surtaxe ────────────────────────────
  // Au Maroc, un véhicule particulier de plus de 5 ans ne peut PAS être
  // importé. Ce n'est pas une pénalité tarifaire : le véhicule est refusé.
  // Chiffrer une importation impossible serait la pire des réponses.
  // Vérifiée AVANT toute conversion : un refus ne dépend d'aucun taux.
  if (config.maxVehicleAgeYears != null && vehicleAgeYears != null
      && vehicleAgeYears > config.maxVehicleAgeYears) {
    return {
      available: false,
      importAllowed: false,
      reason: "AGE_LIMIT",
      maxVehicleAgeYears: config.maxVehicleAgeYears,
      vehicleAgeYears,
      message: `Ce véhicule a ${vehicleAgeYears} ans. « ${destCountry} » n'autorise l'importation que jusqu'à ${config.maxVehicleAgeYears} ans.`,
    };
  }

  // Devise du client : celle du barème quand il est saisi en devise locale,
  // sinon celle du pays de destination, à défaut celle de l'annonce.
  const deviseVendeur = String(currency || "USD").toUpperCase();
  const candidates = config.devise
    ? [String(config.devise).toUpperCase()]
    // Barème encore en USD (ancien format) et devise du pays sans taux du
    // jour : devis dans la devise de l'annonce, comme avant le lot 4c,
    // plutôt qu'aucun devis.
    : [...new Set([(await deviseDestination(destCountry)) || deviseVendeur, deviseVendeur])];
  let deviseClient, fPrix, fBareme, fLiaison, manque = null;
  for (const d of candidates) {
    try {
      [fPrix, fBareme, fLiaison] = await Promise.all([
        facteurEntre(deviseVendeur, d),
        facteurEntre(deviseBareme(config), d),
        lane ? facteurEntre(deviseBareme(lane), d) : 1,
      ]);
      deviseClient = d;
      break;
    } catch (e) {
      if (!(e instanceof TauxIndisponible)) throw e;
      manque = manque || e.devise;
    }
  }
  if (!deviseClient) {
    return { available: false, message: `Devise "${manque || deviseVendeur}" non supportée pour le moment.` };
  }
  const bareme = (champ, defaut = 0) => (config[champ] ?? defaut) * fBareme;
  const prixVehicule = vehiclePrice * fPrix;

  // Qui paie quoi, selon l'Incoterm. Sans Incoterm déclaré, on retient
  // l'hypothèse la plus prudente pour l'acheteur — tout à sa charge — qui est
  // aussi le comportement antérieur : mieux vaut annoncer un coût trop élevé
  // qu'une bonne surprise qui n'arrivera pas.
  const regle = incoterm ? getIncoterm(incoterm) : null;
  const aLaChargeDeLAcheteur = (etape) =>
    !regle || regle.responsibilities?.[etape] !== "vendeur";

  // Barème antérieur au champ defaultInlandTransportUSD : valeur générique du
  // modèle (150 $US) convertie dans la devise du client, jamais 150 DH.
  let transportDefaut;
  if (config.defaultInlandTransportUSD != null) transportDefaut = bareme("defaultInlandTransportUSD");
  else transportDefaut = 150 * await facteurEntre("USD", deviseClient).catch(() => 0);
  const inlandTransport = lane?.inlandTransportUSD != null ? lane.inlandTransportUSD * fLiaison : transportDefaut;
  const seaFreight      = lane?.seaFreightUSD != null ? lane.seaFreightUSD * fLiaison : bareme("defaultSeaFreightUSD");
  const insurance       = prixVehicule * (config.insurancePercent / 100);
  const portFees        = bareme("portFeesFixedUSD");

  // ── Droit d'importation : dépend aussi de l'ORIGINE ─────────────────────
  // Un accord commercial entre le pays de destination et le pays d'origine
  // change le taux du tout au tout — 2,5 % pour un véhicule d'origine UE
  // entrant au Maroc contre 17,5 % pour un véhicule chinois. Retenir un taux
  // unique revenait à se tromper pour la moitié du catalogue.
  const origine = resolveOriginCode(sourceCountry);
  const regimePreferentiel = origine
    ? (config.preferentialDuty || []).find((r) => (r.origins || []).includes(origine))
    : null;
  const baseDutyPercent = regimePreferentiel ? regimePreferentiel.percent : config.customsDutyPercent;
  const effectiveDutyPercent = baseDutyPercent + (ageSurchargeApplies ? config.ageSurchargePercent : 0);

  // CIF = Cost + Insurance + Freight, base standard des droits de douane.
  const cifBase = prixVehicule + seaFreight + insurance;

  // Deux façons de publier une fiscalité douanière, et les confondre fausse le
  // devis de plusieurs points — voir ImportCostConfig.rateBasis.
  const tauxDirects = config.rateBasis === "effective_cif";

  const customsDuty = cifBase * (effectiveDutyPercent / 100);

  // Taxe parafiscale : pourcentage du CIF. En mode empilé, elle entre DANS
  // l'assiette de la TVA — au Maroc, l'assiette est CIF + droits +
  // parafiscale, pas CIF + droits ; l'omettre sous-évaluait la TVA elle-même.
  const parafiscal = cifBase * ((config.parafiscalPercent || 0) / 100);

  // En taux directs, la TVA publiée est déjà rapportée au CIF : la recalculer
  // en l'empilant donnerait un autre chiffre que celui de l'administration.
  const vat = tauxDirects
    ? cifBase * (config.vatPercent / 100)
    : (cifBase + customsDuty + parafiscal) * (config.vatPercent / 100);

  // Droit d'enregistrement — existe au Sénégal, absent au Maroc.
  const registration = cifBase * ((config.registrationPercent || 0) / 100);

  const transit = bareme("transitFixedFeeUSD") + bareme("redevancesFixedFeeUSD");
  const delivery = bareme("deliveryFixedFeeUSD");

  // Montants arrondis à l'unité de la devise du client (dirham, franc CFA) ou
  // au centime (euro) : chaque ligne est arrondie UNE fois, et les totaux sont
  // la somme des lignes affichées — l'acheteur peut refaire l'addition.
  const r = (n) => arrondirLocal(n, deviseClient);
  const L = {
    vehiclePrice: r(prixVehicule),
    inlandTransport: r(inlandTransport),
    seaFreight: r(seaFreight),
    insurance: r(insurance),
    portFees: r(portFees),
    customsDuty: r(customsDuty),
    parafiscal: r(parafiscal),
    registration: r(registration),
    vat: r(vat),
    transit: r(transit),
    delivery: r(delivery),
  };
  L.customs = r(L.customsDuty + L.parafiscal + L.vat + L.registration + L.transit);
  L.commission = r(await computeImportServiceFee(prixVehicule, deviseClient));

  // Ce que l'ACHETEUR paie encore, en plus du prix de l'exportateur.
  //
  // La base CIF ci-dessus reste entière, quel que soit le payeur : la douane
  // valorise la marchandise rendue frontière, elle ne s'intéresse pas à qui a
  // réglé le fret. Ce sont les postes RESTANT À CHARGE qui varient — sur une
  // annonce CIF, l'exportateur a déjà facturé fret et assurance, les rajouter
  // au devis de l'acheteur revenait à les compter deux fois.
  //
  // La commission VIT AUTO est toujours due par l'acheteur : elle ne relève
  // d'aucun Incoterm, c'est le prix du service de la plateforme.
  const aCharge = {
    inlandTransport: aLaChargeDeLAcheteur("loadingAtOrigin"),
    seaFreight:      aLaChargeDeLAcheteur("mainCarriage"),
    insurance:       aLaChargeDeLAcheteur("insurance"),
    portFees:        aLaChargeDeLAcheteur("deliveryAtDestination"),
    customs:         aLaChargeDeLAcheteur("importCustoms"),
    delivery:        aLaChargeDeLAcheteur("deliveryAtDestination"),
  };

  const totalServices = r(
      (aCharge.inlandTransport ? L.inlandTransport : 0)
    + (aCharge.seaFreight      ? L.seaFreight      : 0)
    + (aCharge.insurance       ? L.insurance       : 0)
    + (aCharge.portFees        ? L.portFees        : 0)
    + (aCharge.customs         ? L.customs         : 0)
    + (aCharge.delivery        ? L.delivery        : 0));
  const grandTotal = r(L.vehiclePrice + totalServices + L.commission);

  return {
    available: true,
    currency: deviseClient,
    // Prix de l'exportateur dans SA devise : c'est ce montant-là qu'il
    // attend, la ligne `vehiclePrice` n'en est que la conversion pour le client.
    prixVendeur: { montant: vehiclePrice, devise: deviseVendeur },
    tauxConversion: deviseVendeur === deviseClient ? null : fPrix,
    sourceCountry: sourceCountry || null,
    destCountry,
    destCity: destCity || null,
    laneConfigured: !!lane,
    ageSurchargeApplied: ageSurchargeApplies,
    breakdown: {
      vehiclePrice:    L.vehiclePrice,
      inlandTransport: L.inlandTransport,
      seaFreight:      L.seaFreight,
      insurance:       L.insurance,
      portFees:        L.portFees,
      customs:         L.customs,
      delivery:        L.delivery,
      commission:      L.commission,

      // Détail du poste « customs », ajouté sans le modifier : les écrans qui
      // affichent déjà le total agrégé restent justes. `customs` mélangeait
      // droits de douane, TVA, transit et redevances en un seul montant — le
      // poste le plus lourd et le plus opaque de l'opération, celui qu'un
      // acheteur veut précisément décomposer avant de s'engager.
      customsDuty:  L.customsDuty,
      parafiscal:   L.parafiscal,
      registration: L.registration,
      vat:          L.vat,
      transit:      L.transit,
    },

    // Incoterm retenu et postes déjà couverts par le vendeur — l'acheteur doit
    // voir POURQUOI une ligne ne lui est pas facturée, sinon il croit à un
    // oubli et redemande un devis.
    incoterm: incoterm || null,
    borneByBuyer: aCharge,

    // Taux appliqués, pour que l'acheteur puisse recouper le calcul avec le
    // barème officiel de son pays plutôt que de faire confiance à un total.
    importAllowed: true,
    rates: {
      customsDutyPercent: effectiveDutyPercent,
      parafiscalPercent:   config.parafiscalPercent || 0,
      registrationPercent: config.registrationPercent || 0,
      rateBasis:           config.rateBasis || "nested",
      vatPercent:         config.vatPercent,
      insurancePercent:   config.insurancePercent,
      // Nommer l'accord appliqué : un acheteur qui voit 2,5 % au lieu de 17,5 %
      // doit savoir pourquoi, sinon il croit à une erreur.
      preferentialRegime: regimePreferentiel?.label || null,
      origin: origine,
    },
    totalServices,
    grandTotal,
    computedAt: new Date(),
  };
}

// Devis d'une ANNONCE pour une destination : prix et Incoterm de la variante
// demandée (sinon ceux de l'annonce). Utilisé par le devis public, la
// réservation ET l'achat direct, pour que le prix payé soit celui affiché —
// l'achat direct ignorait l'Incoterm et refacturait fret et assurance sur une
// annonce CIF.
export async function computeImportCostForListing(listing, { destCountry, destCity = null, incoterm = null } = {}) {
  const variante = (listing.incotermPricing || []).find((v) => v.incoterm === incoterm);
  const incotermRetenu = variante ? variante.incoterm : (listing.incoterm || null);
  const prixRetenu = variante?.price ?? listing.price;
  const result = await computeImportCost({
    vehiclePrice:  prixRetenu,
    incoterm:      incotermRetenu,
    currency:      listing.currency,
    sourceCountry: listing.sourceCountry,
    vehicleYear:   listing.year,
    destCountry,
    destCity,
  });
  const prixConnu = variante ? variante.price != null : listing.price != null;
  return { ...result, prixRetenu, incotermRetenu, prixConnu };
}

// Découpe un devis en quatre parts, selon ce qui reste à la charge de
// l'acheteur. La somme est exactement grandTotal (l'arrondi va aux frais VIT AUTO).
export function ventilerDevis(est) {
  const b = est.breakdown || {};
  const c = est.borneByBuyer || {};
  const r2 = (n) => arrondirLocal(n || 0, est.currency);
  const exportateur = r2(b.vehiclePrice);
  const logistique = r2(
    (c.inlandTransport ? b.inlandTransport : 0) + (c.seaFreight ? b.seaFreight : 0)
    + (c.insurance ? b.insurance : 0) + (c.portFees ? b.portFees : 0) + (c.delivery ? b.delivery : 0));
  const droitsTaxes = r2(c.customs ? b.customs : 0);
  const fraisVitAuto = r2((est.grandTotal || 0) - exportateur - logistique - droitsTaxes);
  return {
    exportateur, logistique, droitsTaxes, fraisVitAuto, currency: est.currency || null,
    // Ce que l'exportateur attend réellement, dans sa devise (lot 4c).
    prixVendeur: est.prixVendeur || null,
  };
}
