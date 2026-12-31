// ── Notifications dans la langue de la personne qui les lit (30/12/2026) ───
//
// Une notification est enregistrée en français au moment où elle est créée,
// par l'un des quelque 90 endroits du serveur qui en produisent. Plutôt que de
// modifier chacun d'eux, le texte est traduit À LA LECTURE (GET
// /api/notifications, langue de l'en-tête X-Langue) : chaque modèle français de
// constants/notificationsTraduites.js — « Votre réservation {0} est
// confirmée. » — devient une expression qui reconnaît le texte enregistré et
// en recopie les valeurs variables (référence, nom, montant, date) dans la
// traduction. Les notifications déjà reçues sont donc traduites elles aussi.
// Un texte qu'aucun modèle ne reconnaît reste en français, intact.
// Le pictogramme de tête (« ✅ », « 🚗 »…) est conservé tel quel.
import { NOTIFICATIONS_TRADUITES, FRAGMENTS_VALEURS } from "../constants/notificationsTraduites.js";

const LANGUES = ["en", "ar", "es", "zh"];
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Pictogrammes, espaces et ponctuation de tête : ni lettre ni chiffre ni guillemet.
const TETE = /^[^\p{L}\p{N}«"'“({]+/u;
const separerTete = (texte) => {
  const m = String(texte).match(TETE);
  return m ? [m[0], texte.slice(m[0].length)] : ["", texte];
};

// Modèles compilés une fois : du plus long texte fixe au plus court, pour qu'un
// modèle précis passe avant un modèle plus général qui le recouvrirait.
let COMPILES = null;
function compiles() {
  if (COMPILES) return COMPILES;
  COMPILES = NOTIFICATIONS_TRADUITES.map(([fr, ...trads]) => {
    const [, corps] = separerTete(fr);
    const morceaux = corps.split(/\{(\d+)\}/);
    let source = "^";
    const ordre = [];
    morceaux.forEach((m, i) => {
      if (i % 2) { source += "([\\s\\S]*?)"; ordre.push(Number(m)); } else source += echapper(m);
    });
    source += "$";
    const fixe = morceaux.filter((_, i) => i % 2 === 0).join("").length;
    const t = Object.fromEntries(LANGUES.map((l, i) => [l, trads[i] ? separerTete(trads[i])[1] : null]));
    return { re: new RegExp(source, "u"), ordre, t, fixe, exact: ordre.length === 0 ? corps : null };
  }).sort((a, b) => b.fixe - a.fixe);
  return COMPILES;
}

// ── Valeurs variables : dates, heures et fragments français ─────────────────
const LOCALES = { en: "en-GB", ar: "ar-MA", es: "es-ES", zh: "zh-CN" };
const JOURS = "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche";
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const DATE_LONGUE = new RegExp(`(?:${JOURS}) (\\d{1,2}) (${MOIS.join("|")}) (\\d{4})`, "gu");
const HEURE = { en: " at $1", ar: " الساعة $1", es: " a las $1", zh: " $1" };

function traduireValeur(v, langue) {
  if (!v) return v;
  let r = v.replace(DATE_LONGUE, (x, j, m, a) => {
    const d = new Date(Date.UTC(Number(a), MOIS.indexOf(m), Number(j), 12));
    return d.toLocaleDateString(LOCALES[langue], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  });
  r = r.replace(/ à (\d{1,2}:\d{2})/gu, HEURE[langue]);
  const i = LANGUES.indexOf(langue) + 1;
  for (const f of FRAGMENTS_VALEURS) r = r.split(f[0]).join(f[i]);
  return r;
}

export function traduireTexteNotification(texte, langue) {
  if (!texte || typeof texte !== "string" || !LANGUES.includes(langue)) return texte;
  const [tete, corps] = separerTete(texte);
  for (const m of compiles()) {
    if (!m.t[langue]) continue;
    if (m.exact !== null) { if (corps === m.exact) return tete + m.t[langue]; continue; }
    const r = corps.match(m.re);
    if (!r) continue;
    const valeurs = {};
    m.ordre.forEach((n, i) => { valeurs[n] = traduireValeur(r[i + 1], langue); });
    return tete + m.t[langue].replace(/\{(\d+)\}/g, (x, n) => (valeurs[n] !== undefined ? valeurs[n] : x));
  }
  return texte;
}

/** Copie de la notification avec titre et message traduits (objet simple). */
export function traduireNotification(notif, langue) {
  if (!notif || langue === "fr" || !LANGUES.includes(langue)) return notif;
  const o = typeof notif.toObject === "function" ? notif.toObject() : { ...notif };
  o.titre = traduireTexteNotification(o.titre, langue);
  o.message = traduireTexteNotification(o.message, langue);
  return o;
}

export const _modelesCompiles = () => compiles();
