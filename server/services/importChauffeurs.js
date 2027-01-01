// Import de profils chauffeurs par fichier (lot I4, 01/01/2027).
//
// Même principe que l'import d'activités (services/importActivites.js) : CSV
// « ; » ou « , », ou .xlsx, une ligne par chauffeur. Une ligne COMPLÈTE (nom,
// titre, expérience, ville, jours, ce que comprend le prix, au moins un tarif,
// véhicule décrit et photographié s'il conduit le sien) est enregistrée comme
// une publication à la main, puis publiée par le contrôle du dossier
// (evaluerPartenaire). Une ligne incomplète n'est pas enregistrée : elle
// revient avec ce qui manque et ce qu'elle contenait (`brouillon`), et le
// formulaire chauffeur s'ouvre pré-rempli (« Publier cette ligne »).
//
// Les documents (permis, pièces du véhicule) ne passent jamais par le fichier.
// Une société répond de ses chauffeurs : leur permis lui est facultatif
// (31/12/2026). Un chauffeur indépendant joint son permis dans le formulaire :
// ses lignes reviennent toujours à compléter.
import { normaliserFicheChauffeur, JOURS } from "../utils/ficheChauffeur.js";
import { LICENSE_CATEGORIES } from "../constants/licenseCategories.js";

const norm = (h) => String(h ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Colonnes du modèle (première colonne de chaque liste) et alias acceptés.
export const COLONNES_CHAUFFEUR = {
  prenom:          ["prenom", "firstname", "first name"],
  nom:             ["nom", "lastname", "last name", "nom de famille"],
  titre:           ["titre", "title", "service"],
  description:     ["description", "descriptif", "presentation"],
  ville:           ["ville", "city", "ville principale"],
  villes:          ["villes", "villes couvertes", "zones", "cities"],
  longueDistance:  ["longue_distance", "longue distance", "longues distances", "long distance"],
  disponibilite:   ["disponibilite", "availability"],
  jours:           ["jours", "jours disponibles", "days"],
  heureDebut:      ["debut", "heure debut", "start"],
  heureFin:        ["fin", "heure fin", "end"],
  nuit:            ["nuit", "service de nuit", "night"],
  experience:      ["experience_ans", "experience", "annees experience", "experience annees"],
  langues:         ["langues", "languages"],
  permis:          ["permis", "categories permis", "permis categorie", "license"],
  permisExpiration:["permis_expiration", "fin validite permis", "permis expiration"],
  avecVehicule:    ["avec_vehicule", "avec vehicule", "vehicule personnel", "own vehicle"],
  marque:          ["marque_vehicule", "marque vehicule", "marque"],
  modele:          ["modele_vehicule", "modele vehicule", "modele"],
  annee:           ["annee_vehicule", "annee vehicule", "annee"],
  places:          ["places", "places passagers", "seats"],
  bagages:         ["bagages", "luggage"],
  climatisation:   ["climatisation", "clim", "air conditioning"],
  tarifJour:       ["tarif_jour", "tarif journee", "prix jour", "day rate"],
  tarifDemi:       ["tarif_demi_journee", "tarif demi journee", "demi journee", "half day"],
  tarifHeure:      ["tarif_heure", "prix heure", "hour rate"],
  tarifMois:       ["tarif_mois", "prix mois", "month rate"],
  devise:          ["devise", "currency"],
  heuresParJour:   ["heures_par_jour", "heures par journee", "heures journee"],
  heureSup:        ["heure_sup", "heure supplementaire", "prix heure sup"],
  carburant:       ["carburant_inclus", "carburant"],
  peage:           ["peage_inclus", "peage"],
  parking:         ["parking_inclus", "parking"],
  attente:         ["attente_gratuite_min", "attente gratuite", "attente"],
  photos:          ["photos_vehicule", "photos", "photo vehicule", "images"],
};

// Modèle téléchargeable (même ordre que COLONNES_CHAUFFEUR), avec deux lignes
// d'exemple : un chauffeur avec son véhicule, un chauffeur sans véhicule.
export const MODELE_IMPORT_CHAUFFEURS = "prenom;nom;titre;description;ville;villes;longue_distance;disponibilite;jours;debut;fin;nuit;experience_ans;langues;permis;permis_expiration;avec_vehicule;marque_vehicule;modele_vehicule;annee_vehicule;places;bagages;climatisation;tarif_jour;tarif_demi_journee;tarif_heure;tarif_mois;devise;heures_par_jour;heure_sup;carburant_inclus;peage_inclus;parking_inclus;attente_gratuite_min;photos_vehicule\n"
  + "Youssef;Benali;Chauffeur privé, transferts aéroport;Accueil pancarte, anglais courant;Casablanca;Rabat | Marrakech;oui;Temps plein;lun,mar,mer,jeu,ven,sam;08:00;20:00;non;8;fr,ar,en;B;2030-06-30;oui;Toyota;Corolla;2022;4;3;oui;600;350;90;;MAD;8;80;oui;non;non;15;https://exemple.com/corolla.jpg\n"
  + "Hamid;Alaoui;Chauffeur au volant de votre véhicule;;Casablanca;;non;En semaine;lun,mar,mer,jeu,ven;07:00;19:00;non;12;fr,ar;B | D;;non;;;;;;;500;300;80;9000;MAD;8;;non;non;non;15;\n";

function lecteur(row) {
  const parNom = {};
  for (const [k, v] of Object.entries(row || {})) parNom[norm(k)] = v;
  return (cle) => {
    for (const alias of COLONNES_CHAUFFEUR[cle]) {
      const v = parNom[norm(alias)];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
    }
    return undefined;
  };
}

// oui / non → true / false ; vide ou illisible → null (à préciser).
const ouiNon = (v) => {
  if (v === undefined) return null;
  const n = norm(v);
  if (["oui", "o", "yes", "y", "true", "1", "x", "inclus", "included"].includes(n)) return true;
  if (["non", "n", "no", "false", "0", "en plus", "non inclus", "not included"].includes(n)) return false;
  return null;
};
const nombre = (v) => {
  if (v === undefined) return undefined;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
};
const heure = (v) => {
  if (!v) return null;
  const m = String(v).trim().match(/^(\d{1,2})[:hH.](\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]); const mn = Number(m[2] || 0);
  return h <= 23 && mn <= 59 ? `${String(h).padStart(2, "0")}:${String(mn).padStart(2, "0")}` : null;
};
const liste = (v) => (v ? String(v).split(/[|;,/]+/).map((x) => x.trim()).filter(Boolean) : []);

const JOURS_ALIAS = { lun: "lun", lundi: "lun", mon: "lun", monday: "lun", mar: "mar", mardi: "mar", tue: "mar", tuesday: "mar",
  mer: "mer", mercredi: "mer", wed: "mer", wednesday: "mer", jeu: "jeu", jeudi: "jeu", thu: "jeu", thursday: "jeu",
  ven: "ven", vendredi: "ven", fri: "ven", friday: "ven", sam: "sam", samedi: "sam", sat: "sam", saturday: "sam",
  dim: "dim", dimanche: "dim", sun: "dim", sunday: "dim" };
function lireJours(v) {
  if (!v) return [];
  const n = norm(v);
  if (["tous", "tous les jours", "7/7", "7j/7", "all", "everyday"].includes(n)) return [...JOURS];
  const j = new Set(n.split(/[\s,;|/]+/).map((x) => JOURS_ALIAS[x]).filter(Boolean));
  return JOURS.filter((x) => j.has(x));
}

// Langues proposées par le formulaire (VendorSubmit.jsx, LANGUES).
const LANGUES = { fr: "Français", francais: "Français", french: "Français", en: "Anglais", anglais: "Anglais", english: "Anglais",
  ar: "Arabe", arabe: "Arabe", arabic: "Arabe", wo: "Wolof", wolof: "Wolof", pt: "Portugais", portugais: "Portugais", portuguese: "Portugais",
  es: "Espagnol", espagnol: "Espagnol", spanish: "Espagnol" };
const lireLangues = (v) => [...new Set(liste(v).map((x) => LANGUES[norm(x)]).filter(Boolean))];

const DISPONIBILITES = { "temps plein": "Temps plein", "plein temps": "Temps plein", "full time": "Temps plein", weekends: "Weekends",
  "week-end": "Weekends", "week-ends": "Weekends", weekend: "Weekends", soirees: "Soirées", soir: "Soirées", "sur demande": "Sur demande",
  "a la demande": "Sur demande", "en semaine": "En semaine", semaine: "En semaine" };

const libelleExperience = (n) => (n < 1 ? "Moins d'un an" : `${n} an${n > 1 ? "s" : ""}`);

/**
 * Lit une ligne du fichier.
 * @returns {{ corps: object, photos: string[], brouillon: object }}
 *  - corps : champs prêts pour la création (mêmes noms que createDriver) ;
 *  - brouillon : état `driver` du formulaire chauffeur (VendorSubmit.jsx) et
 *    montants tapés, pour le pré-remplir si la ligne est incomplète (jamais de
 *    photo ni de document).
 */
export function lireLigneChauffeur(row) {
  const val = lecteur(row);
  const experienceAnnees = nombre(val("experience"));
  const exp = experienceAnnees !== undefined && experienceAnnees >= 0 && experienceAnnees <= 60 ? Math.round(experienceAnnees) : undefined;
  const ville = (val("ville") || "").slice(0, 60);
  const villesCouvertes = [...new Set(liste(val("villes")).map((v) => v.slice(0, 60)))].filter((v) => v !== ville).slice(0, 20);
  const permis = [...new Set(liste(val("permis")).map((p) => p.toUpperCase().replace(/\s/g, "")))].filter((p) => LICENSE_CATEGORIES.includes(p));
  const vehiculePersonnel = ouiNon(val("avecVehicule")) === true;
  const langues = lireLangues(val("langues"));
  const photos = vehiculePersonnel
    ? String(val("photos") || "").split(/[|;\s]+/).map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u) && u.length <= 2048).slice(0, 8)
    : [];
  const tarifs = { tarif: nombre(val("tarifJour")), tarifDemiJournee: nombre(val("tarifDemi")), tarifHeure: nombre(val("tarifHeure")), tarifMois: nombre(val("tarifMois")) };
  for (const k of Object.keys(tarifs)) if (!(tarifs[k] > 0)) delete tarifs[k];
  const heuresParJournee = nombre(val("heuresParJour"));
  const heureSup = nombre(val("heureSup"));
  const attente = nombre(val("attente"));
  const permisExpiration = val("permisExpiration") && !Number.isNaN(new Date(val("permisExpiration")).getTime()) ? val("permisExpiration").slice(0, 10) : "";

  const corps = {
    firstName: (val("prenom") || "").slice(0, 60),
    lastName: (val("nom") || "").slice(0, 60),
    title: (val("titre") || "").slice(0, 120),
    description: (val("description") || "").slice(0, 3000),
    ville,
    villesCouvertes,
    longueDistance: ouiNon(val("longueDistance")) === true,
    disponibilite: DISPONIBILITES[norm(val("disponibilite") || "")] || "Temps plein",
    horaires: { jours: lireJours(val("jours")), debut: heure(val("heureDebut")) || "08:00", fin: heure(val("heureFin")) || "20:00", nuit: ouiNon(val("nuit")) === true },
    experienceAnnees: exp ?? "",
    experience: exp !== undefined ? libelleExperience(exp) : "",
    langues: langues.length ? langues : ["Français"],
    permisCategorie: permis.length ? permis : ["B"],
    permisExpiration,
    vehiculePersonnel,
    vehicule: vehiculePersonnel
      ? { marque: (val("marque") || "").slice(0, 40), modele: (val("modele") || "").slice(0, 40), annee: nombre(val("annee")) ?? "",
        places: nombre(val("places")) ?? "", bagages: nombre(val("bagages")) ?? "", climatisation: ouiNon(val("climatisation")) ?? true }
      : undefined,
    ...tarifs,
    devise: val("devise") ? String(val("devise")).toUpperCase().slice(0, 3) : null,
    heuresParJournee: heuresParJournee >= 1 && heuresParJournee <= 24 ? Math.round(heuresParJournee) : 8,
    ...(heureSup > 0 ? { tarifHeureSup: heureSup } : {}),
    inclus: { carburant: ouiNon(val("carburant")), peage: ouiNon(val("peage")), parking: ouiNon(val("parking")) },
    attente: { gratuiteMinutes: attente >= 0 && attente <= 240 ? Math.round(attente) : 15, prixHeure: "" },
  };

  // Brouillon du formulaire : montants en texte sous les noms de saisie
  // (tarifEntry…), pris seulement dans la devise du pays — le contrôleur
  // retire les montants d'une autre devise (zéro conversion).
  const texte = (n) => (n === undefined ? "" : String(n));
  const driver = Object.fromEntries(Object.entries({ ...corps, devise: undefined, tarif: texte(tarifs.tarif), tarifDemiJournee: texte(tarifs.tarifDemiJournee),
    tarifHeure: texte(tarifs.tarifHeure), tarifMois: texte(tarifs.tarifMois), tarifHeureSup: heureSup > 0 ? String(heureSup) : "" })
    .filter(([, v]) => v !== undefined && v !== null));
  if (!vehiculePersonnel) delete driver.vehicule;
  const brouillon = {
    driver,
    tarifEntry: texte(tarifs.tarif), tarifDemiJourneeEntry: texte(tarifs.tarifDemiJournee),
    tarifHeureEntry: texte(tarifs.tarifHeure), tarifMoisEntry: texte(tarifs.tarifMois),
  };
  return { corps, photos, brouillon };
}

// Retire d'un brouillon les montants saisis dans une autre devise que celle
// du pays : le formulaire les lirait dans la devise du pays.
export function brouillonSansMontants(brouillon) {
  const driver = { ...brouillon.driver, tarif: "", tarifDemiJournee: "", tarifHeure: "", tarifMois: "", tarifHeureSup: "" };
  return { driver, tarifEntry: "", tarifDemiJourneeEntry: "", tarifHeureEntry: "", tarifMoisEntry: "" };
}

/**
 * Ce qui empêche d'enregistrer la ligne telle quelle (liste vide = publiable).
 * Mêmes règles que le formulaire chauffeur et createDriver (fiche exigée).
 * @param {{ corps, photos }} lue
 * @param {{ permisFacultatif: boolean }} o  société : permis de chaque chauffeur facultatif
 */
export function manquesChauffeur({ corps, photos }, { permisFacultatif = false } = {}) {
  const manques = [];
  if (!corps.firstName) manques.push("Prénom du chauffeur requis");
  if (!corps.lastName) manques.push("Nom du chauffeur requis");
  if (!corps.title) manques.push("Titre du service requis (ex. Chauffeur privé, transferts aéroport)");
  if (!corps.experience) manques.push("Années d'expérience requises");
  if (!corps.ville && !corps.villesCouvertes.length) manques.push("Ville principale requise");
  if (!corps.horaires.jours.length) manques.push("Indiquez au moins un jour de disponibilité");
  const i = corps.inclus;
  if ([i.carburant, i.peage, i.parking].some((x) => x === null)) manques.push("Précisez ce que comprend le prix : carburant, péage et parking (oui ou non)");
  if (!["tarif", "tarifDemiJournee", "tarifHeure", "tarifMois"].some((k) => corps[k] > 0)) manques.push("Indiquez au moins un tarif (heure, demi-journée, journée ou mois)");
  if (corps.permisExpiration && new Date(corps.permisExpiration) < new Date()) manques.push("Permis expiré : il ne peut pas servir à publier un profil chauffeur");
  if (corps.vehiculePersonnel) {
    const v = corps.vehicule || {};
    if (!v.marque || !v.modele || !(Number(v.places) > 0)) manques.push("Véhicule : marque, modèle et nombre de places passagers");
    if (!photos.length) manques.push("Au moins une photo du véhicule (lien http)");
  }
  if (!permisFacultatif) manques.push("Permis de conduire à joindre dans le formulaire");
  // Contrôle final du serveur (formats des horaires, années, places…).
  const fiche = normaliserFicheChauffeur(corps, { exiger: true, vehiculePersonnel: corps.vehiculePersonnel });
  if (fiche.error && !manques.length) manques.push(fiche.error);
  return { manques, fiche };
}
