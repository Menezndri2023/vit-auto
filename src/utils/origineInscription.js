// Origine d'une inscription (2026-12-16) : d'où vient un nouveau partenaire ?
//
// La page /partenaires ajoute `from=partenaires` à ses liens d'inscription et
// y recopie les paramètres `utm_*` de l'adresse par laquelle le visiteur est
// arrivé (campagne, publication, e-mail). Register.jsx relit ces paramètres et
// les envoie une seule fois avec la création du compte ; le serveur les range
// sur le compte, et le tableau de Direction compte les inscriptions par origine.
//
// Mémoire de SESSION (22/12/2026, accord de l'exploitant) : les `utm_*` de
// l'adresse d'arrivée sont gardés le temps de l'onglet (sessionStorage, effacé
// à sa fermeture ; ni cookie, ni stockage durable). Un visiteur venu d'une
// publicité qui consulte d'autres pages avant de s'inscrire garde ainsi son
// origine — sans cela, 208 visites Meta du 21-22/12 restaient invisibles.
// Premier contact de la session seulement : une navigation interne ne
// remplace jamais la source d'arrivée.

export const PARAMS_ORIGINE = ["from", "utm_source", "utm_medium", "utm_campaign"];
const CLE_SESSION = "vitauto_origine";
const UTM = PARAMS_ORIGINE.slice(1);

const stockage = () => { try { return typeof window !== "undefined" ? window.sessionStorage : null; } catch { return null; } };

/** Retient les utm de l'adresse d'arrivée pour la session (premier contact). */
export function retenirOrigineSession(search = "", store = stockage()) {
  if (!store) return;
  try {
    if (store.getItem(CLE_SESSION)) return;
    const entrants = new URLSearchParams(search);
    const utm = {};
    for (const cle of UTM) {
      const v = nettoyerValeurOrigine(entrants.get(cle));
      if (v) utm[cle] = v;
    }
    if (Object.keys(utm).length) store.setItem(CLE_SESSION, JSON.stringify(utm));
  } catch { /* stockage refusé (navigation privée) : on s'en passe */ }
}

/** utm retenus pour la session, ou {}. */
export function origineSession(store = stockage()) {
  try {
    const brut = JSON.parse(store?.getItem(CLE_SESSION) || "{}");
    const utm = {};
    for (const cle of UTM) {
      const v = nettoyerValeurOrigine(brut?.[cle]);
      if (v) utm[cle] = v;
    }
    return utm;
  } catch { return {}; }
}

// utm de l'adresse s'il y en a, sinon ceux de la session.
function utmEffectifs(lire, store) {
  const presents = {};
  for (const cle of UTM) {
    const v = nettoyerValeurOrigine(lire(cle));
    if (v) presents[cle] = v;
  }
  return Object.keys(presents).length ? presents : origineSession(store);
}

/** Valeur courte, en minuscules, limitée à [a-z0-9._-] ; vide → null. */
export function nettoyerValeurOrigine(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return s || null;
}

/**
 * Lien d'inscription qui porte l'origine : `base` (ex. « /register?role=partenaire »),
 * `from` (la page qui envoie), et les `utm_*` présents dans `search`.
 */
export function lienAvecOrigine(base, from, search = "", store = stockage()) {
  const [chemin, requete = ""] = base.split("?");
  const params = new URLSearchParams(requete);
  const f = nettoyerValeurOrigine(from);
  if (f) params.set("from", f);
  const entrants = new URLSearchParams(search);
  for (const [cle, v] of Object.entries(utmEffectifs((c) => entrants.get(c), store))) params.set(cle, v);
  const qs = params.toString();
  return qs ? `${chemin}?${qs}` : chemin;
}

/** Origine lue dans l'adresse de la page d'inscription (utm de la session à défaut), ou undefined. */
export function lireOrigine(searchParams, store = stockage()) {
  const origine = {};
  const from = nettoyerValeurOrigine(searchParams.get("from"));
  if (from) origine.from = from;
  Object.assign(origine, utmEffectifs((c) => searchParams.get(c), store));
  return Object.keys(origine).length ? origine : undefined;
}

// Publicité de recrutement → métier (23/12/2026). Les quatre publicités Meta
// menaient toutes à la même page générale : celui qui cliquait sur « Quad,
// jet-ski » arrivait sur un titre général. Le métier adapte l'accroche de la
// page Partenaires et présélectionne le métier dans le formulaire.
const METIER_DE_CAMPAGNE = {
  "recrutement-location": "loueur",
  "recrutement-vente": "vendeur",
  "recrutement-pieces": "pieces",
  "recrutement-loisirs": "loisirs",
};

// Les e-mails de recrutement nomment la campagne d'après le secteur de la
// fiche CRM (« recrutement-location-de-voitures », « recrutement-chauffeur-prive »,
// « recrutement-pieces-detachees »… — server/services/campagneRecrutement.js) :
// seuls les noms courts des publicités étaient reconnus, et les prospects
// e-mail arrivaient sur la page générique avec « Loueur » présélectionné, même
// chauffeurs (26/12/2026). Reconnaissance par mot-clé en repli.
const MOTS_METIER = [
  [/chauffeur/, "chauffeur"],
  [/loisir|activite|excursion/, "loisirs"],
  [/piece/, "pieces"],
  [/location|loueur/, "loueur"],
  [/vente|vendeur|concession/, "vendeur"],
];

/** Métier visé par la campagne d'arrivée (adresse, sinon session), ou null. */
export function metierDeCampagne(search = "", store = stockage()) {
  const entrants = new URLSearchParams(search);
  const campagne = String(utmEffectifs((c) => entrants.get(c), store).utm_campaign || "").toLowerCase();
  if (!campagne) return null;
  if (METIER_DE_CAMPAGNE[campagne]) return METIER_DE_CAMPAGNE[campagne];
  if (!campagne.startsWith("recrutement")) return null;
  return MOTS_METIER.find(([re]) => re.test(campagne))?.[1] || null;
}

// Entonnoir des campagnes (23/12/2026) : visite de /partenaires, appui sur
// « S'inscrire », ouverture du formulaire. Un compteur anonyme côté serveur
// (aucun cookie, aucun identifiant), une seule fois par étape et par onglet.
// Sans campagne dans l'adresse ou la session, rien n'est envoyé.
const CLE_ETAPES = "vitauto_etapes_campagne";
export function signalerEtapeCampagne(etape, search = "", store = stockage()) {
  try {
    const entrants = new URLSearchParams(search);
    const utm = utmEffectifs((c) => entrants.get(c), store);
    if (!utm.utm_campaign) return false;
    const deja = JSON.parse(store?.getItem(CLE_ETAPES) || "[]");
    const cle = `${utm.utm_campaign}:${etape}`;
    if (deja.includes(cle)) return false;
    store?.setItem(CLE_ETAPES, JSON.stringify([...deja, cle].slice(-30)));
    const corps = JSON.stringify({ etape, utm_campaign: utm.utm_campaign, utm_source: utm.utm_source || "" });
    const envoye = typeof navigator !== "undefined" && navigator.sendBeacon
      && navigator.sendBeacon("/api/analytics/campagne", new Blob([corps], { type: "application/json" }));
    if (!envoye && typeof fetch === "function") {
      fetch("/api/analytics/campagne", { method: "POST", headers: { "Content-Type": "application/json" }, body: corps, keepalive: true }).catch(() => {});
    }
    return true;
  } catch { return false; }
}
