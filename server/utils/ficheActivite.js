// Fiche activité complète (exploitant, 2026-12-12) : âge minimum, ce qui est
// inclus, point de rendez-vous, niveau et conditions OBLIGATOIRES et affichés
// au client ; horaires du partenaire (le client ne réserve qu'un départ
// possible). Même principe que utils/ficheVente.js et utils/ficheLocation.js.
//
// `exiger` : le formulaire actuel envoie `ficheActivite: 2` et doit tout
// renseigner. Une application mobile déjà installée (ancien format) continue
// de publier : ses valeurs sont seulement contrôlées si elles sont présentes.

export const VERSION_FICHE_ACTIVITE = 2;
export const INCLUS_ACTIVITE = Object.freeze({
  equipement:  "équipement",
  encadrement: "encadrement / moniteur",
  assurance:   "assurance",
  transport:   "transport",
});
export const JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
// Langues parlées pendant l'activité (optionnel, 22/12/2026), dans cet ordre.
export const LANGUES_ACTIVITE = Object.freeze({ fr: "français", ar: "arabe", zgh: "amazigh", en: "anglais", es: "espagnol", de: "allemand", it: "italien" });
export const LIBELLES_JOURS = { lun: "lundi", mar: "mardi", mer: "mercredi", jeu: "jeudi", ven: "vendredi", sam: "samedi", dim: "dimanche" };
export const HORAIRES_DEFAUT = Object.freeze({ jours: [...JOURS], debut: "09:00", fin: "18:00" });

// Fuseau du pays de l'activité : l'heure choisie par le client arrive en
// heure universelle, les horaires du partenaire sont en heure locale.
const FUSEAUX = {
  MA: "Africa/Casablanca", DZ: "Africa/Algiers", TN: "Africa/Tunis", EG: "Africa/Cairo", MR: "Africa/Nouakchott",
  SN: "Africa/Dakar", CI: "Africa/Abidjan", ML: "Africa/Bamako", BF: "Africa/Ouagadougou", NE: "Africa/Niamey",
  GN: "Africa/Conakry", TG: "Africa/Lome", BJ: "Africa/Porto-Novo", GH: "Africa/Accra", NG: "Africa/Lagos",
  CM: "Africa/Douala", GA: "Africa/Libreville", CG: "Africa/Brazzaville", CD: "Africa/Kinshasa", TD: "Africa/Ndjamena",
  FR: "Europe/Paris", BE: "Europe/Brussels", ES: "Europe/Madrid", PT: "Europe/Lisbon", IT: "Europe/Rome",
  DE: "Europe/Berlin", NL: "Europe/Amsterdam", CH: "Europe/Zurich", GB: "Europe/London", LU: "Europe/Luxembourg",
  AE: "Asia/Dubai", SA: "Asia/Riyadh", QA: "Asia/Qatar", TR: "Europe/Istanbul", CN: "Asia/Shanghai",
  US: "America/New_York", CA: "America/Toronto",
};
export const fuseauDuPays = (pays) => FUSEAUX[String(pays || "").toUpperCase()] || "Africa/Casablanca";

const vide = (v) => v === undefined || v === null || v === "";
const booleen = (v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);
const heure = (h) => (typeof h === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : null);
const texte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * @returns {{ champs: object, erreurs: string[] }}
 */
export function normaliserFicheActivite(body = {}, { exiger = false } = {}) {
  const champs = {};
  const erreurs = [];
  const present = (k) => body[k] !== undefined;

  // ── Âge minimum (0 = tout âge) ──
  if (present("ageMin")) {
    if (vide(body.ageMin)) champs.ageMin = null;
    else {
      const n = Math.round(Number(body.ageMin));
      if (!Number.isFinite(n) || n < 0 || n > 99) erreurs.push("Âge minimum : entre 0 (tout âge) et 99 ans.");
      else champs.ageMin = n;
    }
  }
  if (exiger && champs.ageMin == null) erreurs.push("Indiquez l'âge minimum des participants (0 si tout âge).");

  // ── Ce qui est inclus ──
  if (present("inclus") && body.inclus && typeof body.inclus === "object") {
    const inclus = {};
    for (const k of Object.keys(INCLUS_ACTIVITE)) inclus[k] = booleen(body.inclus[k]);
    champs.inclus = inclus;
  }
  if (exiger && Object.keys(INCLUS_ACTIVITE).some((k) => champs.inclus?.[k] == null)) {
    erreurs.push("Précisez ce qui est inclus : équipement, encadrement, assurance et transport (inclus ou non).");
  }

  // ── Point de rendez-vous ──
  if (present("pointRendezVous")) champs.pointRendezVous = texte(body.pointRendezVous, 200) || null;
  if (exiger && !(champs.pointRendezVous && champs.pointRendezVous.length >= 3)) erreurs.push("Indiquez le point de rendez-vous (adresse ou repère).");

  // ── Niveau et conditions ──
  if (present("debutantAccepte")) champs.debutantAccepte = booleen(body.debutantAccepte);
  if (present("restrictions")) champs.restrictions = texte(body.restrictions, 300) || null;
  if (exiger && champs.debutantAccepte == null) erreurs.push("Précisez si les débutants sont acceptés.");

  // ── Langues parlées (optionnel) : codes connus seulement, sans doublon ──
  if (present("langues")) {
    const l = Array.isArray(body.langues) ? body.langues.map((x) => String(x).trim().toLowerCase()) : [];
    champs.langues = Object.keys(LANGUES_ACTIVITE).filter((c) => l.includes(c));
  }

  // ── Horaires du partenaire ──
  if (present("horaires") && body.horaires && typeof body.horaires === "object") {
    const h = body.horaires;
    const jours = Array.isArray(h.jours) ? JOURS.filter((j) => h.jours.includes(j)) : [];
    const debut = heure(h.debut) || HORAIRES_DEFAUT.debut;
    const fin = heure(h.fin) || HORAIRES_DEFAUT.fin;
    if (!jours.length) erreurs.push("Horaires : cochez au moins un jour.");
    else if (debut >= fin) erreurs.push("Horaires : l'heure de fin doit suivre l'heure de début.");
    else champs.horaires = { jours, debut, fin };
  } else if (exiger) {
    erreurs.push("Indiquez vos jours et horaires d'ouverture.");
  }

  return { champs, erreurs };
}

/** Jour (lun…dim) et heure HH:MM d'un instant, dans le fuseau du pays. */
export function heureLocale(instant, pays) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: fuseauDuPays(pays), weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
  const JOUR_EN = { Mon: "lun", Tue: "mar", Wed: "mer", Thu: "jeu", Fri: "ven", Sat: "sam", Sun: "dim" };
  return { jour: JOUR_EN[parts.weekday], hhmm: `${parts.hour}:${parts.minute}` };
}

/**
 * Le départ demandé tombe-t-il dans les horaires du partenaire ? La sortie
 * doit commencer après l'ouverture et finir avant la fermeture.
 * @returns {string|null} message lisible, ou null si c'est possible (ou si
 *   l'annonce n'a pas d'horaires — ancienne annonce).
 */
export function controleHoraireActivite(horaires, { debut, dureeMinutes = 60, pays } = {}) {
  if (!horaires?.jours?.length || !debut) return null;
  const d = new Date(debut);
  if (Number.isNaN(d.getTime())) return null;
  const { jour, hhmm } = heureLocale(d, pays);
  if (!horaires.jours.includes(jour)) {
    return `Le partenaire n'accueille pas le ${LIBELLES_JOURS[jour]} : choisissez ${horaires.jours.map((j) => LIBELLES_JOURS[j]).join(", ")}.`;
  }
  const fin = heureLocale(new Date(d.getTime() + dureeMinutes * 60000), pays);
  const finOk = fin.jour === jour && fin.hhmm <= horaires.fin;
  if (hhmm < horaires.debut || !finOk) {
    return `Le partenaire accueille de ${horaires.debut} à ${horaires.fin} : la sortie (${dureeMinutes} min) doit commencer après l'ouverture et finir avant la fermeture.`;
  }
  return null;
}

/** Lignes « Bon à savoir » de la fiche activité, mêmes libellés partout. */
export function resumeFicheActivite(a) {
  if (!a) return [];
  const l = [];
  if (a.ageMin === 0) l.push("Tout âge");
  else if (a.ageMin > 0) l.push(`Âge minimum : ${a.ageMin} ans`);
  const inclus = Object.entries(INCLUS_ACTIVITE).filter(([k]) => a.inclus?.[k] === true).map(([, v]) => v);
  const nonInclus = Object.entries(INCLUS_ACTIVITE).filter(([k]) => a.inclus?.[k] === false).map(([, v]) => v);
  if (inclus.length) l.push(`Inclus : ${inclus.join(", ")}`);
  if (nonInclus.length) l.push(`Non inclus : ${nonInclus.join(", ")}`);
  if (a.debutantAccepte === true) l.push("Débutants acceptés");
  else if (a.debutantAccepte === false) l.push("Expérience requise, débutants non acceptés");
  if (a.restrictions) l.push(`Conditions : ${a.restrictions}`);
  if (a.pointRendezVous) l.push(`Rendez-vous : ${a.pointRendezVous}`);
  const langues = (a.langues || []).map((c) => LANGUES_ACTIVITE[c]).filter(Boolean);
  if (langues.length) l.push(`Langues parlées : ${langues.join(", ")}`);
  if (a.horaires?.jours?.length) {
    const tous = a.horaires.jours.length === 7;
    l.push(`Horaires : ${tous ? "tous les jours" : a.horaires.jours.map((j) => LIBELLES_JOURS[j]).join(", ")}, de ${a.horaires.debut} à ${a.horaires.fin}`);
  }
  return l;
}
