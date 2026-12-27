// Lignes rédigées par le serveur, rendues dans la langue du visiteur
// (2026-12-27) : « Bon à savoir » (codes `bonASavoirDetail`, voir
// server/utils/bonASavoir.js), conditions d'annulation communes (par leur
// code) et délai de réponse médian (par sa durée). En français, ou quand un
// code est inconnu (ancien serveur, nouvelle ligne pas encore traduite), le
// texte du serveur s'affiche tel quel.

import { INCOTERMS } from "../constants/incoterms";

// Valeurs qui sont des codes à traduire (listes jointes avec le séparateur de la langue).
const CODES = { jours: "horaires.jour.", inclus: "bas.incl.", langues: "bas.langue.", equip: "bas.eq.", mode: "bas.tr." };

const locale = (lang) => (lang === "zh" ? "zh-Hans" : lang === "fr" ? "fr-FR" : lang || "fr-FR");
const tr = (t, cle, repli) => { const x = t(cle); return x === cle ? repli : x; };

function valeurs(t, lang, v = {}) {
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const pre = CODES[k];
    if (pre) out[k] = (Array.isArray(x) ? x : [x]).map((c) => tr(t, pre + c, c)).join(t("horaires.sep"));
    else if (k === "date" && /^\d{4}-\d{2}-\d{2}$/.test(x)) out[k] = new Date(`${x}T00:00:00Z`).toLocaleDateString(locale(lang), { timeZone: "UTC" });
    else if (k === "km" && typeof x === "number") out[k] = x.toLocaleString(locale(lang));
    // Politique d'annulation : commune traduite par son code, sinon le texte de l'admin/du partenaire.
    else if (k === "ann") out[k] = x ? tr(t, `ann.${x}`, v.libelle || "") : (v.libelle || "");
    else out[k] = x;
    if (k === "inc") out.resume = tr(t, `bas.inc.${x}`, INCOTERMS.find((i) => i.code === x)?.summary || "");
  }
  return out;
}

/** Une ligne composée depuis son code, ou null si un code est inconnu. */
export function composerLigne(t, lang, d) {
  if (!d?.c) return null;
  const morceaux = [d, ...(d.plus || [])];
  let texte = "";
  for (const m of morceaux) {
    const cle = `bas.${m.c}`;
    if (t(cle) === cle) return null;
    texte += t(cle, valeurs(t, lang, m.v));
  }
  return texte;
}

/** Lignes « Bon à savoir » à afficher (textes du serveur + codes, même ordre). */
export function lignesBonASavoir(t, lang, textes = [], detail = []) {
  if (lang === "fr" || !Array.isArray(detail) || detail.length !== textes.length) return textes;
  return textes.map((fr, i) => composerLigne(t, lang, detail[i]) ?? fr);
}

/** Condition d'annulation : commune traduite par son code, sinon le texte du partenaire. */
export function libelleAnnulation(t, annulation) {
  if (!annulation) return "";
  return annulation.code ? tr(t, `ann.${annulation.code}`, annulation.libelle) : annulation.libelle;
}

/** « en moins d'une heure »… depuis la durée médiane (mêmes seuils que le serveur). */
export function libelleDelaiReponse(t, delai) {
  const min = delai?.medianeMinutes;
  if (min == null) return delai?.libelle || "";
  if (min <= 15) return t("delai.15");
  if (min <= 60) return t("delai.1h");
  if (min <= 24 * 60) return t("delai.h", { n: Math.round(min / 60) });
  return t("delai.jours");
}
