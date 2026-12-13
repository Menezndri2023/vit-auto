// Horaires du partenaire loisirs (exploitant, 2026-12-12) — miroir de
// server/utils/ficheActivite.js (heureLocale, controleHoraireActivite). Le
// serveur reste seul garant : ce contrôle évite seulement au client d'envoyer
// un départ impossible.

export const LIBELLES_JOURS = { lun: "lundi", mar: "mardi", mer: "mercredi", jeu: "jeudi", ven: "vendredi", sam: "samedi", dim: "dimanche" };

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
const fuseauDuPays = (pays) => FUSEAUX[String(pays || "").toUpperCase()] || "Africa/Casablanca";
const JOUR_EN = { Mon: "lun", Tue: "mar", Wed: "mer", Thu: "jeu", Fri: "ven", Sat: "sam", Sun: "dim" };

export function heureLocale(instant, pays) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: fuseauDuPays(pays), weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
  return { jour: JOUR_EN[parts.weekday], hhmm: `${parts.hour}:${parts.minute}` };
}

/** Message lisible si le départ sort des horaires, sinon null. */
export function controleHoraireActivite(horaires, { debut, dureeMinutes = 60, pays } = {}) {
  if (!horaires?.jours?.length || !debut) return null;
  const d = new Date(debut);
  if (Number.isNaN(d.getTime())) return null;
  const { jour, hhmm } = heureLocale(d, pays);
  if (!horaires.jours.includes(jour)) {
    return `Le partenaire n'accueille pas le ${LIBELLES_JOURS[jour]} : choisissez ${horaires.jours.map((j) => LIBELLES_JOURS[j]).join(", ")}.`;
  }
  const fin = heureLocale(new Date(d.getTime() + dureeMinutes * 60000), pays);
  if (hhmm < horaires.debut || fin.jour !== jour || fin.hhmm > horaires.fin) {
    return `Le partenaire accueille de ${horaires.debut} à ${horaires.fin} : la sortie (${dureeMinutes} min) doit commencer après l'ouverture et finir avant la fermeture.`;
  }
  return null;
}

/** « tous les jours » ou « lundi, mardi… », de HH:MM à HH:MM. */
export function libelleHoraires(h) {
  if (!h?.jours?.length) return "";
  const jours = h.jours.length === 7 ? "tous les jours" : h.jours.map((j) => LIBELLES_JOURS[j]).join(", ");
  return `${jours}, de ${h.debut} à ${h.fin}`;
}
