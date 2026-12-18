// ── Alertes de recherche (lot 4, exploitant 2026-12-17) ─────────────────────
//
// Une fois par heure, sous verrou : pour chaque alerte active qui n'a rien
// envoyé depuis 24 h, on cherche les véhicules publiés depuis sa dernière
// vérification et qui correspondent à ses critères — mêmes règles que le
// filtre du catalogue (Catalogue.jsx). S'il y en a, UNE notification part :
// l'application, et l'e-mail par le hook de models/Notification.js (qui
// respecte la préférence « e-mails de rappel », les comptes de test,
// supprimés ou bloqués). Au plus un envoi par alerte et par jour.
import AlerteRecherche from "../models/AlerteRecherche.js";
import Vehicle from "../models/Vehicle.js";
import SparePart from "../models/SparePart.js";
import Activity from "../models/Activity.js";
import Driver from "../models/Driver.js";
import { deviseDesPrix } from "../utils/prixAnnonce.js";
import { formaterMontant } from "../utils/montantLocal.js";
import { PART_CATEGORY_LABELS } from "../constants/spareParts.js";
import { ACTIVITY_TYPE_LABELS } from "../constants/activityTypes.js";
import Notification from "../models/Notification.js";
import { idsPartenairesInjoignables } from "../utils/comptesDeTest.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import logger from "../utils/logger.js";

const JOUR = 864e5;
const MAX_TITRES = 5;
const appUrl = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");

const contient = (champs, q) => champs.some((x) => String(x || "").toLowerCase().includes(q));

/** Texte où chercher le « lieu / mot-clé » saisi, selon le type d'annonce (comme le catalogue). */
const TEXTE = {
  Louer:     (v) => [v.title, v.description, v.ville, v.adresse, v.marque],
  Acheter:   (v) => [v.title, v.description, v.ville, v.adresse, v.marque],
  Pieces:    (p) => [p.title, p.reference, p.brand, p.compatibilityText, p.ville,
    ...(p.compatibility || []).map((c) => `${c.marque || ""} ${c.modele || ""}`)],
  Autres:    (a) => [a.title, a.ville],
  Chauffeur: (d) => [`${d.firstName || ""} ${d.lastName || ""}`, d.zone, d.ville, d.title],
};

/**
 * Même règle que le filtre du catalogue, critère par critère. Le prix max
 * n'est comparé que si l'annonce est dans la devise de l'alerte : jamais de
 * conversion (une annonce dans une autre devise reste signalée, comme elle
 * reste visible au catalogue — utils/filtrePrix.js côté front).
 */
export function correspond(v, c) {
  if (!v || !c || !TEXTE[c.mode]) return false;
  if (c.mode === "Louer" || c.mode === "Acheter") {
    if ((c.mode === "Louer" ? "location" : "vente") !== v.type) return false;
    if (c.vehicleType && v.vehicleType !== c.vehicleType) return false;
    if (c.etat === "Neuf" && v.etat !== "Neuf") return false;
    if (c.etat === "Occasion" && (!v.etat || v.etat === "Neuf")) return false;
    if (c.prixMax != null && c.devise && deviseDesPrix(v) === c.devise) {
      const prix = Number(c.mode === "Louer" ? v.pricePerDay : v.priceForSale);
      if (Number.isFinite(prix) && prix > 0 && prix > c.prixMax) return false;
    }
  }
  if (c.mode === "Pieces" && c.categorie && v.category !== c.categorie) return false;
  if (c.mode === "Autres" && c.categorie && v.activityType !== c.categorie) return false;
  if (c.country && v.country && v.country !== c.country) return false;
  const q = (c.lieu || "").trim().toLowerCase();
  if (q && !contient(TEXTE[c.mode](v), q)) return false;
  return true;
}

/** Lien du catalogue qui rejoue la recherche de l'alerte. */
export function lienCatalogue(c) {
  const p = new URLSearchParams({ mode: c.mode });
  if (c.lieu) p.set("location", c.lieu);
  if (c.vehicleType) p.set("type", c.vehicleType);
  if (c.etat) p.set("etat", c.etat);
  if (c.mode === "Pieces" && c.categorie) p.set("partCategory", c.categorie);
  if (c.mode === "Autres" && c.categorie) p.set("activityType", c.categorie);
  if (c.prixMax != null) p.set("prixMax", String(c.prixMax));
  return `/catalogue?${p.toString()}`;
}

const NOM_MODE = { Louer: "Location", Acheter: "Achat", Pieces: "Pièces", Autres: "Loisirs", Chauffeur: "Chauffeur" };

/** Libellé lisible : « Location · SUV · Marrakech · ≤ 500 DH/jour ». */
export function libelleAlerte(c) {
  const prix = c.prixMax != null && c.devise
    ? `≤ ${formaterMontant(c.prixMax, c.devise)}${c.mode === "Louer" ? "/jour" : ""}` : null;
  const categorie = c.categorie
    ? (c.mode === "Pieces" ? PART_CATEGORY_LABELS : ACTIVITY_TYPE_LABELS)[c.categorie] || c.categorie : null;
  return [NOM_MODE[c.mode] || c.mode, c.vehicleType, c.etat, categorie, c.lieu, prix].filter(Boolean).join(" · ");
}

// Publiée depuis `depuis` : approuvée à cette date (historique), ou créée
// directement en ligne.
const publieeDepuis = (depuis) => ({
  status: "approved",
  $or: [
    { statusHistory: { $elemMatch: { status: "approved", changedAt: { $gt: depuis } } } },
    { createdAt: { $gt: depuis } },
  ],
});

// Annonces publiées (fiches pièces, loisirs, chauffeurs) : créées en ligne,
// ou publiées automatiquement (publieAutoLe) depuis `depuis`.
const publieeDepuisFiche = (depuis) => ({
  status: "approved",
  $or: [{ createdAt: { $gt: depuis } }, { publieAutoLe: { $gt: depuis } }],
});

const SOURCES = {
  Louer:     { modele: () => Vehicle,  filtre: (d) => ({ ...publieeDepuis(d), type: "location" }),
    champs: "title description ville adresse marque type country vehicleType etat owner pricePerDay prixDevise" },
  Acheter:   { modele: () => Vehicle,  filtre: (d) => ({ ...publieeDepuis(d), type: "vente" }),
    champs: "title description ville adresse marque type country vehicleType etat owner priceForSale prixDevise" },
  Pieces:    { modele: () => SparePart, filtre: publieeDepuisFiche,
    champs: "title reference brand compatibilityText compatibility ville country category owner" },
  Autres:    { modele: () => Activity,  filtre: publieeDepuisFiche, champs: "title ville country activityType owner" },
  Chauffeur: { modele: () => Driver,    filtre: publieeDepuisFiche, champs: "title firstName lastName zone ville country owner" },
};

const titreAnnonce = (x) => x.title || `${x.firstName || ""} ${x.lastName || ""}`.trim() || "Annonce";

export async function verifierAlertes(maintenant = new Date()) {
  const alertes = await AlerteRecherche.find({
    actif: true,
    $or: [{ dernierEnvoi: null }, { dernierEnvoi: { $lte: new Date(maintenant.getTime() - JOUR) } }],
  }).limit(2000);
  if (!alertes.length) return { envoyees: 0 };

  const injoignables = new Set((await idsPartenairesInjoignables()).map(String));
  let envoyees = 0;
  for (const a of alertes) {
    try {
      const source = SOURCES[a.criteres.mode];
      if (!source) continue;
      const filtre = source.filtre(a.derniereVerification);
      if (a.criteres.country) filtre.country = { $in: [a.criteres.country, null] };
      const candidats = await source.modele().find(filtre)
        .select(source.champs)
        .sort({ createdAt: -1 }).limit(200).lean();
      const trouves = candidats.filter((v) =>
        correspond(v, a.criteres)
        && String(v.owner) !== String(a.user)
        && !injoignables.has(String(v.owner)));

      a.derniereVerification = maintenant;
      if (trouves.length) {
        const n = trouves.length;
        const titres = trouves.slice(0, MAX_TITRES).map((v) => `• ${titreAnnonce(v)}${v.ville || v.zone ? ` (${v.ville || v.zone})` : ""}`).join("\n");
        const reste = n > MAX_TITRES ? `\n… et ${n - MAX_TITRES} autre${n - MAX_TITRES > 1 ? "s" : ""}.` : "";
        await Notification.create({
          user: a.user,
          type: "alerte_recherche",
          titre: `${n} nouvelle${n > 1 ? "s" : ""} annonce${n > 1 ? "s" : ""} pour votre alerte « ${a.libelle} »`,
          message: `${titres}${reste}\n\nNe plus recevoir cette alerte : ${appUrl()}/alertes/desabonner/${a.jeton}`,
          lien: lienCatalogue(a.criteres),
        });
        a.dernierEnvoi = maintenant;
        envoyees++;
      }
      await a.save();
    } catch (err) {
      logger.warn("alerte de recherche (non bloquant) :", err.message);
    }
  }
  if (envoyees) logger.info(`Alertes de recherche envoyées : ${envoyees}`);
  return { envoyees };
}

let _interval = null;
export function startAlertesRechercheScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("alertesRecherche", 30 * 60 * 1000, () => verifierAlertes()).catch(nonBloquant("alertesRecherche"));
  setTimeout(cycle, 15 * 60 * 1000);
  _interval = setInterval(cycle, 60 * 60 * 1000);
  _interval.unref?.();
}
