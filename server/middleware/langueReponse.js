// ── Messages du serveur dans la langue de l'utilisateur (30/12/2026) ───────
//
// Le site envoie l'en-tête X-Langue (fr, en, ar, es, zh) avec chaque appel à
// l'API (src/utils/fetchSession.js). Ce middleware enveloppe `res.json` : si
// la langue n'est pas le français et que le corps porte un `message` (ou des
// `errors[].message`) présent mot pour mot dans constants/messagesServeur.js,
// il est remplacé par sa traduction. Tout le reste est rendu intact — codes,
// montants, identifiants — et un message inconnu reste en français.
import { MESSAGES_SERVEUR, LANGUES_MESSAGES } from "../constants/messagesServeur.js";

export const langueDe = (req) => {
  const l = String(req.get?.("x-langue") || "").trim().toLowerCase().slice(0, 5);
  return LANGUES_MESSAGES.includes(l) ? l : "fr";
};

export const traduireMessage = (texte, langue) => {
  if (langue === "fr" || typeof texte !== "string") return texte;
  return MESSAGES_SERVEUR[texte]?.[langue] || texte;
};

// Champs texte (`message`, `error`) et listes de détails (`details` de
// middleware/validate.js, `errors` ailleurs) dont chaque `message` est traduit.
const CHAMPS_TEXTE = ["message", "error"];
const CHAMPS_LISTE = ["details", "errors"];

const traduireCorps = (corps, langue) => {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return corps;
  let copie = null;
  for (const champ of CHAMPS_TEXTE) {
    if (typeof corps[champ] !== "string") continue;
    const t = traduireMessage(corps[champ], langue);
    if (t !== corps[champ]) { copie = copie || { ...corps }; copie[champ] = t; }
  }
  for (const champ of CHAMPS_LISTE) {
    const liste = corps[champ];
    if (!Array.isArray(liste) || !liste.some((e) => typeof e?.message === "string" && MESSAGES_SERVEUR[e.message])) continue;
    copie = copie || { ...corps };
    copie[champ] = liste.map((e) => (typeof e?.message === "string" ? { ...e, message: traduireMessage(e.message, langue) } : e));
  }
  return copie || corps;
};

export function langueReponse(req, res, next) {
  const langue = langueDe(req);
  req.langue = langue;
  if (langue === "fr") return next();
  const json = res.json.bind(res);
  res.json = (corps) => json(traduireCorps(corps, langue));
  return next();
}
