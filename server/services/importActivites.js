// Import d'activités de loisirs par fichier (lot I2, 31/12/2026).
//
// Même principe que l'import de pièces (partController.importParts) : CSV « ; »
// ou « , », ou .xlsx, une ligne par activité. Une ligne COMPLÈTE (type, titre,
// prix, au moins une photo par lien, fiche activité complète : âge, inclus,
// rendez-vous, niveau, horaires) est publiée directement, comme une
// publication à la main. Une ligne incomplète n'est pas publiée : elle revient
// avec ce qu'elle contenait (`brouillon`), et le formulaire d'activité s'ouvre
// pré-rempli pour la terminer (« Publier cette ligne »).
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS, ACTIVITY_PRICE_UNITS } from "../constants/activityTypes.js";
import { normaliserFicheActivite, INCLUS_ACTIVITE, JOURS, LANGUES_ACTIVITE, HORAIRES_DEFAUT } from "../utils/ficheActivite.js";

const norm = (h) => String(h ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Colonnes du modèle (première colonne de chaque liste) et alias acceptés.
export const COLONNES_ACTIVITE = {
  type:            ["type", "activite", "type activite", "activity", "activitytype"],
  titre:           ["titre", "title", "nom"],
  description:     ["description", "descriptif"],
  prix:            ["prix", "price", "tarif"],
  devise:          ["devise", "currency"],
  unite:           ["unite", "unite prix", "priceunit", "par"],
  duree:           ["duree", "duree minutes", "duration", "durationminutes"],
  capacite:        ["capacite", "places", "capacity", "participants max"],
  ville:           ["ville", "city"],
  adresse:         ["adresse", "address"],
  rendezVous:      ["rendez_vous", "rendez-vous", "point de rendez-vous", "point rendez vous", "meeting point"],
  ageMin:          ["age_min", "age minimum", "agemin", "age"],
  debutants:       ["debutants", "debutants acceptes", "beginners"],
  restrictions:    ["restrictions", "conditions"],
  equipement:      ["equipement", "equipment"],
  encadrement:     ["encadrement", "moniteur", "guide"],
  assurance:       ["assurance", "insurance"],
  transport:       ["transport"],
  jours:           ["jours", "jours ouverts", "days"],
  heureDebut:      ["debut", "ouverture", "heure debut", "open"],
  heureFin:        ["fin", "fermeture", "heure fin", "close"],
  langues:         ["langues", "languages"],
  photos:          ["photos", "images", "photo"],
};

// Modèle téléchargeable (même ordre que COLONNES_ACTIVITE), avec une ligne d'exemple.
export const MODELE_IMPORT_ACTIVITES = "type;titre;description;prix;devise;unite;duree;capacite;ville;adresse;rendez_vous;age_min;debutants;restrictions;equipement;encadrement;assurance;transport;jours;debut;fin;langues;photos\n"
  + "Quad;Balade en quad 2 h dans la forêt;Départ du centre, casque fourni;450;MAD;par personne;120;8;Tanger;Route de Rmilat;Parking du centre Achakar;16;oui;Pas de femme enceinte;oui;oui;oui;non;lun,mar,mer,jeu,ven,sam,dim;09:00;18:00;fr,ar,en;https://exemple.com/quad1.jpg | https://exemple.com/quad2.jpg\n";

function lecteur(row) {
  const parNom = {};
  for (const [k, v] of Object.entries(row || {})) parNom[norm(k)] = v;
  return (cle) => {
    for (const alias of COLONNES_ACTIVITE[cle]) {
      const v = parNom[norm(alias)];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
    }
    return undefined;
  };
}

const TYPE_PAR_LIBELLE = Object.fromEntries([
  ...ACTIVITY_TYPES.map((k) => [norm(k), k]),
  ...Object.entries(ACTIVITY_TYPE_LABELS).map(([k, l]) => [norm(l), k]),
  [norm("jet ski"), "JETSKI"], [norm("jet-ski"), "JETSKI"], [norm("croisiere"), "CROISIERE"], [norm("yacht"), "CROISIERE"],
  [norm("montgolfiere"), "MONTGOLFIERE"], [norm("plongee"), "PLONGEE"], [norm("autre"), "AUTRE"],
]);
export const resoudreTypeActivite = (v) => (v ? TYPE_PAR_LIBELLE[norm(v)] || null : null);

// oui / non → true / false ; vide ou illisible → null (à préciser).
const ouiNon = (v) => {
  if (v === undefined) return null;
  const n = norm(v);
  if (["oui", "o", "yes", "y", "true", "1", "x", "inclus", "included"].includes(n)) return true;
  if (["non", "n", "no", "false", "0", "non inclus", "not included"].includes(n)) return false;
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
const JOURS_ALIAS = { lun: "lun", lundi: "lun", mon: "lun", monday: "lun", mar: "mar", mardi: "mar", tue: "mar", tuesday: "mar",
  mer: "mer", mercredi: "mer", wed: "mer", wednesday: "mer", jeu: "jeu", jeudi: "jeu", thu: "jeu", thursday: "jeu",
  ven: "ven", vendredi: "ven", fri: "ven", friday: "ven", sam: "sam", samedi: "sam", sat: "sam", saturday: "sam",
  dim: "dim", dimanche: "dim", sun: "dim", sunday: "dim" };
function lireJours(v) {
  if (!v) return null;
  const n = norm(v);
  if (["tous", "tous les jours", "7/7", "7j/7", "all", "everyday"].includes(n)) return [...JOURS];
  const j = new Set(n.split(/[\s,;|/]+/).map((x) => JOURS_ALIAS[x]).filter(Boolean));
  return j.size ? JOURS.filter((x) => j.has(x)) : null;
}

/**
 * Lit une ligne du fichier.
 * @returns {{ corps: object, photos: string[], brouillon: object }}
 *  - corps : champs prêts pour la création (mêmes noms que createActivity) ;
 *  - brouillon : mêmes valeurs, pour pré-remplir le formulaire si la ligne est
 *    incomplète (jamais de photo : le partenaire les ajoute dans le formulaire).
 */
export function lireLigneActivite(row) {
  const val = lecteur(row);
  const activityType = resoudreTypeActivite(val("type"));
  const unite = norm(val("unite") || "");
  const priceUnit = /session|seance|groupe|forfait/.test(unite) ? "per_session" : "per_person";
  const jours = lireJours(val("jours"));
  const debut = heure(val("heureDebut"));
  const fin = heure(val("heureFin"));
  const horaires = jours || debut || fin
    ? { jours: jours || [...HORAIRES_DEFAUT.jours], debut: debut || HORAIRES_DEFAUT.debut, fin: fin || HORAIRES_DEFAUT.fin }
    : undefined;
  const inclus = Object.fromEntries(Object.keys(INCLUS_ACTIVITE).map((k) => [k, ouiNon(val(k))]));
  const langues = val("langues")
    ? norm(val("langues")).split(/[\s,;|/]+/).filter((c) => Object.keys(LANGUES_ACTIVITE).includes(c))
    : undefined;
  const photos = String(val("photos") || "").split(/[|;\s]+/).map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u) && u.length <= 2048).slice(0, 8);
  const ageMin = nombre(val("ageMin"));

  const corps = {
    activityType,
    title: (val("titre") || "").slice(0, 200),
    description: (val("description") || "").slice(0, 3000),
    price: nombre(val("prix")),
    devise: val("devise") ? String(val("devise")).toUpperCase().slice(0, 3) : null,
    priceUnit: ACTIVITY_PRICE_UNITS.includes(priceUnit) ? priceUnit : "per_person",
    durationMinutes: nombre(val("duree")),
    capacity: nombre(val("capacite")),
    ville: (val("ville") || "").slice(0, 120),
    adresse: (val("adresse") || "").slice(0, 300),
    ageMin: ageMin === undefined ? "" : ageMin,
    inclus,
    pointRendezVous: val("rendezVous") || "",
    debutantAccepte: ouiNon(val("debutants")),
    restrictions: val("restrictions") || "",
    ...(horaires ? { horaires } : {}),
    ...(langues ? { langues } : {}),
  };
  const brouillon = Object.fromEntries(Object.entries({ ...corps, devise: undefined })
    .filter(([, v]) => v !== undefined && v !== null && v !== ""));
  return { corps, photos, brouillon };
}

/**
 * Ce qui empêche de publier la ligne telle quelle (liste vide = publiable).
 * Même contrôle que createActivity avec la fiche exigée.
 */
export function manquesActivite({ corps, photos }) {
  const manques = [];
  if (!corps.activityType) manques.push("Type d'activité inconnu (Quad, Surf, Jetski, Bateau, Karting…)");
  if (!corps.title) manques.push("Titre requis");
  if (!(Number(corps.price) > 0)) manques.push("Prix requis");
  if (!photos.length) manques.push("Au moins une photo (lien http) est requise");
  const fiche = normaliserFicheActivite(corps, { exiger: true });
  manques.push(...fiche.erreurs);
  return { manques, fiche };
}
