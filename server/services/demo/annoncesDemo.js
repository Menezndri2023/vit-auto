// ═══════════════════════════════════════════════════════════════════════════
// Annonces de DÉMONSTRATION (exploitant, 2026-11-29)
// ═══════════════════════════════════════════════════════════════════════════
// « Marquer d'un indice que c'est bien une démonstration ; mettre une annonce
// démonstrative pour tous les pays et services qui n'en ont pas ; les retirer
// dès qu'il y a de vraies annonces. »
//
//   - une annonce par service (location, vente, chauffeur, activité, pièce)
//     et par pays actif (CountryConfig) qui n'a AUCUNE annonce réelle publiée
//     de ce service ;
//   - publiées par un compte dédié « VIT AUTO — Démonstration », avec une
//     illustration neutre (jamais la photo d'un vrai véhicule) ;
//   - badge « Démonstration » partout, jamais réservables (409
//     ANNONCE_DEMONSTRATION), jamais comptées, jamais en vitrine ;
//   - masquées dès qu'une annonce réelle répond à la même recherche
//     (regleDemo.js), et SUPPRIMÉES chaque jour pour un pays/service qui a
//     désormais des annonces réelles (nettoyerDemos).
// Les annonces du compte de vérification Apple (« Review Auto Demo ») sont
// marquées démonstration elles aussi.
import crypto from "crypto";
import User from "../../models/User.js";
import Vehicle from "../../models/Vehicle.js";
import Driver from "../../models/Driver.js";
import Activity from "../../models/Activity.js";
import SparePart from "../../models/SparePart.js";
import CountryConfig from "../../models/CountryConfig.js";
import logger from "../../utils/logger.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { avecVerrou } from "../../utils/schedulerLock.js";
import { conversionVersDevise } from "../../utils/prixAnnonce.js";
import { deviseDuPays } from "../../utils/montantLocal.js";
import { conversionTarifsVersDevise } from "../../utils/prixTarifs.js";
import { conversionPiece } from "../../utils/prixPiece.js";

export const EMAIL_COMPTE_DEMO = "demonstration@vit-auto.com";
// Compte créé pour la vérification de l'App Store (annonces à Abidjan).
export const COMPTE_REVUE_APPLE = "6aac410b57bd1d9862728642";

// Chemin RELATIF : l'illustration est servie par le site lui-même (dossier
// public/demo, embarqué aussi dans les applications). Une adresse absolue
// vers vit-auto.com cassait l'image partout ailleurs (vérification locale,
// préproduction, première mise en ligne).
const image = (nom) => `/demo/${nom}.svg`;

const VILLES = {
  MA: "Casablanca", FR: "Paris", CI: "Abidjan", SN: "Dakar", BJ: "Cotonou", TG: "Lomé", ML: "Bamako",
  BF: "Ouagadougou", NE: "Niamey", GN: "Conakry", CM: "Douala", GA: "Libreville", CG: "Brazzaville",
  CD: "Kinshasa", DZ: "Alger", TN: "Tunis", BE: "Bruxelles", ES: "Madrid", CH: "Genève", DE: "Berlin",
  IT: "Rome", NL: "Amsterdam", GB: "Londres", US: "New York", CA: "Montréal", CN: "Shanghai",
  AE: "Dubaï", MR: "Nouakchott", NG: "Lagos", GH: "Accra",
};

const DESCRIPTION = "Annonce de démonstration : elle montre à quoi ressemblera ce service dans votre pays. "
  + "Elle ne se réserve pas et disparaît dès qu'un partenaire publie une annonce réelle. "
  + "Vous êtes professionnel ? Rejoignez VIT AUTO et publiez la vôtre.";

// Un service = un modèle, le filtre « service » et le gabarit de l'annonce.
export const SERVICES_DEMO = {
  location: {
    Modele: Vehicle,
    filtre: { type: "location" },
    gabarit: (pays, ville, owner) => ({
      title: "Démonstration — Citadine à louer", marque: "Exemple", modele: "Citadine", annee: 2024,
      type: "location", vehicleType: "Citadine", carburant: "Essence", transmission: "Manuelle",
      pricePerDay: 30, caution: 0, ville, country: pays, images: [image("location")],
      description: DESCRIPTION, owner,
    }),
  },
  vente: {
    Modele: Vehicle,
    filtre: { type: "vente" },
    gabarit: (pays, ville, owner) => ({
      title: "Démonstration — SUV à vendre", marque: "Exemple", modele: "SUV", annee: 2022,
      type: "vente", vehicleType: "SUV", carburant: "Diesel", transmission: "Automatique",
      priceForSale: 15000, pricePerDay: 0, ville, country: pays, images: [image("vente")],
      description: DESCRIPTION, owner,
    }),
  },
  chauffeur: {
    Modele: Driver,
    filtre: {},
    gabarit: (pays, ville, owner) => ({
      firstName: "Chauffeur", lastName: "Démonstration", title: "Démonstration — Chauffeur privé",
      tarifHeure: 10, disponibilite: "Sur demande", zone: ville, experience: "Exemple",
      profilePhoto: image("chauffeur"), country: pays, description: DESCRIPTION, owner,
    }),
  },
  activite: {
    Modele: Activity,
    filtre: {},
    gabarit: (pays, ville, owner) => ({
      activityType: "QUAD", title: "Démonstration — Activité de loisirs", price: 40, priceUnit: "per_person",
      durationMinutes: 120, capacity: 4, images: [image("activite")], ville, country: pays,
      description: DESCRIPTION, owner,
    }),
  },
  piece: {
    Modele: SparePart,
    filtre: {},
    gabarit: (pays, ville, owner) => ({
      category: "FREINAGE", title: "Démonstration — Plaquettes de frein", price: 25,
      compatibility: [{ marque: "Exemple" }], images: [image("piece")], ville, country: pays,
      description: DESCRIPTION, owner,
    }),
  },
};

const COMMUN = { status: "approved", available: true, demo: true };

async function compteDemo() {
  const existant = await User.findOne({ email: EMAIL_COMPTE_DEMO });
  if (existant) return existant;
  return User.create({
    firstName: "VIT AUTO", lastName: "Démonstration", email: EMAIL_COMPTE_DEMO,
    password: crypto.randomBytes(32).toString("hex"), role: "partenaire",
    emailVerified: true, validationPartenaire: { statut: "valide" },
  });
}

/** Marque démonstration les annonces du compte de vérification Apple. */
export async function marquerCompteRevue() {
  const owner = COMPTE_REVUE_APPLE;
  const r = await Promise.all([Vehicle, Driver, Activity, SparePart].map((M) => M.updateMany({ owner, demo: { $ne: true } }, { $set: { demo: true } })));
  return r.reduce((n, x) => n + (x.modifiedCount || 0), 0);
}

/** Crée les démonstrations manquantes ; idempotent. */
export async function semerDemos() {
  const pays = await CountryConfig.find({ active: { $ne: false } }).select("code").lean();
  const owner = (await compteDemo())._id;
  let crees = 0;
  for (const { code } of pays) {
    const ville = VILLES[code] || code;
    for (const [service, { Modele, filtre, gabarit }] of Object.entries(SERVICES_DEMO)) {
      const base = { ...filtre, country: code, status: "approved" };
      const [reel, demo] = await Promise.all([
        Modele.exists({ ...base, demo: { $ne: true } }),
        Modele.exists({ ...filtre, country: code, demo: true }),
      ]);
      if (reel || demo) continue;
      try {
        const cree = await Modele.create({ ...gabarit(code, ville, owner), ...COMMUN });
        crees += 1;
        // Montants dans la devise du pays (2026-12-03 : véhicules au lot 2,
        // chauffeurs et activités au lot 3b-1, pièces au lot 4a). Sans taux
        // actif, la démonstration reste lisible en USD (prixDevise vide).
        const devise = await deviseDuPays(code);
        const objet = cree.toObject();
        const set = Modele === Vehicle ? await conversionVersDevise(objet, devise).catch(() => null)
          : Modele === Driver ? await conversionTarifsVersDevise(objet, "chauffeur", devise).catch(() => null)
          : Modele === Activity ? await conversionTarifsVersDevise(objet, "activite", devise).catch(() => null)
          : Modele === SparePart ? await conversionPiece(objet, devise).catch(() => null)
          : null;
        if (set) await Modele.updateOne({ _id: cree._id }, { $set: set });
      } catch (err) {
        logger.warn(`[annoncesDemo] ${service} ${code} non créée : ${err.message}`);
      }
    }
  }
  return { crees };
}

/** Supprime les démonstrations d'un pays/service qui a désormais une annonce réelle. */
export async function nettoyerDemos() {
  let supprimees = 0;
  for (const { Modele, filtre } of Object.values(SERVICES_DEMO)) {
    const demos = await Modele.find({ ...filtre, demo: true, owner: { $ne: COMPTE_REVUE_APPLE } }).select("_id country").lean();
    for (const d of demos) {
      if (await Modele.exists({ ...filtre, country: d.country, status: "approved", demo: { $ne: true } })) {
        await Modele.deleteOne({ _id: d._id, demo: true });
        supprimees += 1;
      }
    }
  }
  return { supprimees };
}

let _interval = null;
export function startDemoScheduler() {
  if (_interval) return;
  // Chaque jour : retirer celles que des annonces réelles remplacent, puis
  // créer celles d'un pays nouvellement activé.
  const cycle = () => avecVerrou("annoncesDemo", 30 * 60 * 1000, async () => ({ ...(await nettoyerDemos()), ...(await semerDemos()) }))
    .then((r) => { if (r?.result?.supprimees || r?.result?.crees) logger.info(`[annoncesDemo] ${r.result.supprimees} retirée(s), ${r.result.crees} créée(s)`); })
    .catch(nonBloquant("annoncesDemo"));
  setTimeout(cycle, 11 * 60 * 1000);
  _interval = setInterval(cycle, 24 * 3600 * 1000);
}
