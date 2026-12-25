// ══════════════════════════════════════════════════════════════════════════════
// Assistant VIT AUTO — moteur de compréhension (2026-12-15)
// ══════════════════════════════════════════════════════════════════════════════
// Remplace l'ancien VirtualAssistant.js, qui cherchait des sous-chaînes dans le
// message et rendait la PREMIÈRE réponse trouvée : « book » contient « ok » et
// déclenchait « Avec plaisir ! », « hier » contient « hi » et déclenchait
// « Bonjour ! ». Ici :
//  • le message est normalisé (minuscules, sans accents) puis découpé en mots ;
//  • un mot-clé simple doit être un mot ENTIER, ou le début d'un mot s'il se
//    termine par « * » (« reserv* » couvre réserver, réservation…) ;
//  • un mot-clé de plusieurs mots est cherché tel quel dans la phrase ;
//  • un mot-clé terminé par « ~ » est un simple indice de contexte (poids ½) :
//    « ma réservation » ne doit pas l'emporter sur « annuler » ;
//  • chaque intention reçoit un score (somme des mots-clés trouvés, bonus si
//    la page ouverte la concerne) et la meilleure l'emporte ;
//  • une intention réservée à un rôle (partenaire, client) n'est jamais
//    proposée à un autre.
// Aucune donnée ne quitte le navigateur : rien n'est envoyé à un service tiers.

export const LANGUES_ASSISTANT = ["fr", "en", "ar", "es", "zh"];

// Texte multilingue → chaîne dans la langue demandée (repli sur le français).
export function texte(valeur, lang = "fr", vars = {}) {
  if (valeur == null) return "";
  const brut = typeof valeur === "string" ? valeur : (valeur[lang] || valeur.fr || "");
  return brut.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
}

export function normaliser(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const mots = (s) => normaliser(s).split(" ").filter(Boolean);

// Le chinois ne sépare pas ses mots par des espaces : un mot-clé chinois est
// cherché comme sous-chaîne (il n'y a pas d'autre découpage fiable ici).
const contientHan = (s) => /\p{Script=Han}/u.test(s);

export function correspond(motCle, message) {
  motCle = motCle.replace(/~$/, "");
  const cle = normaliser(motCle.replace(/\*$/, ""));
  if (!cle) return false;
  const phrase = normaliser(message);
  if (contientHan(cle)) return phrase.includes(cle);
  if (cle.includes(" ")) return ` ${phrase} `.includes(` ${cle} `);
  const liste = mots(message);
  return motCle.endsWith("*") ? liste.some((m) => m.startsWith(cle)) : liste.includes(cle);
}

const SALUTATIONS = ["bonjour", "bonsoir", "salut", "coucou", "hello", "hi", "hey", "salam", "hola", "buenos dias", "مرحبا", "السلام عليكم", "你好", "您好"];
const REMERCIEMENTS = ["merci", "thanks", "thank you", "gracias", "شكرا", "谢谢", "parfait", "super"];

// Message court et fait UNIQUEMENT de politesse : on y répond comme tel.
// Une vraie question qui commence par « Bonjour » part vers les intentions.
// Toléré en plus : un mot (« merci beaucoup », « bonjour Sara »).
function seulement(message, liste) {
  let phrase = ` ${normaliser(message)} `;
  let trouve = false;
  for (const m of liste) {
    const cle = ` ${normaliser(m)} `;
    if (phrase.includes(cle)) { trouve = true; phrase = phrase.split(cle).join(" "); }
  }
  return trouve && mots(phrase).length <= 1;
}

export function analyser(message) {
  if (seulement(message, SALUTATIONS)) return "salutation";
  if (seulement(message, REMERCIEMENTS)) return "remerciement";
  return null;
}

// Score d'une intention pour ce message, dans ce contexte (0 = hors sujet).
export function score(intention, message, ctx = {}) {
  if (intention.roles && !intention.roles.includes(ctx.role || "visiteur")) return 0;
  const cles = [...(intention.mots?.fr || []), ...LANGUES_ASSISTANT.filter((l) => l !== "fr").flatMap((l) => intention.mots?.[l] || [])];
  let s = 0;
  for (const c of cles) if (correspond(c, message)) s += c.endsWith("~") ? 0.5 : c.includes(" ") ? 2 : 1;
  if (s && intention.pages?.includes(ctx.page)) s += 1;
  return s;
}

// Meilleure intention, ou null. En cas d'égalité, l'ordre de la liste départage
// (les intentions les plus précises sont placées en premier).
export function meilleureIntention(message, intentions, ctx = {}) {
  let meilleure = null;
  let max = 0;
  for (const it of intentions) {
    const s = score(it, message, ctx);
    if (s > max) { max = s; meilleure = it; }
  }
  return meilleure;
}
