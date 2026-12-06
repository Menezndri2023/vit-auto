// Mesure d'audience (audit commercial du 2026-12-06, décision de l'exploitant) :
// Vercel Web Analytics, SANS cookie ni stockage sur l'appareil. Les visites
// sont comptées par page, pays, appareil et source (utm_*), jamais rattachées
// à un compte.
//
// Pas de dépendance npm : on reproduit ce que fait @vercel/analytics — une
// file `window.va` puis le script servi par Vercel sur le site lui-même
// (/_vercel/insights/script.js, autorisé par `script-src 'self'` de la CSP).
// Il suit seul les changements de page de l'application (history API).
//
// Chargé UNIQUEMENT sur le domaine de production : ailleurs (local, aperçus
// Vercel, tests) le script n'existe pas et sa requête en échec fausserait la
// vérification locale.

export const DOMAINES_MESURES = ["vit-auto.com", "www.vit-auto.com"];

// Pages qui portent un jeton ou une donnée privée dans l'adresse : jamais
// envoyées, même nettoyées.
const PAGES_PRIVEES = ["/reset-password", "/verify-email", "/payment/", "/essai/", "/booking/", "/driver-booking/", "/activity-booking/", "/driver-employment/", "/import-export/transaction/", "/mes-importations/", "/logistique/demandes/", "/logistique/vendeur/", "/transit/logistique/",
  // Adresses porteuses d'un jeton personnel (lien d'avis, signature, devis) :
  // le jeton ne doit jamais partir dans les statistiques (2026-12-06).
  "/avis/", "/sign/", "/quote/"];

// Seuls paramètres d'adresse conservés : la source de la visite.
const PARAMETRES_GARDES = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

/**
 * Adresse envoyée à la mesure : chemin + paramètres utm seulement, ou `null`
 * pour ne rien envoyer (page privée, adresse illisible).
 */
export function adresseMesuree(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (PAGES_PRIVEES.some((p) => u.pathname.startsWith(p))) return null;
  const gardes = new URLSearchParams();
  for (const k of PARAMETRES_GARDES) {
    const v = u.searchParams.get(k);
    if (v) gardes.set(k, v.slice(0, 100));
  }
  const q = gardes.toString();
  return `${u.origin}${u.pathname}${q ? `?${q}` : ""}`;
}

/** Démarre la mesure si l'on est sur le site de production. */
export function demarrerMesureAudience(win = typeof window !== "undefined" ? window : null) {
  if (!win || !DOMAINES_MESURES.includes(win.location?.hostname)) return false;
  if (win.va) return true; // déjà démarrée
  win.va = function va(...args) { (win.vaq = win.vaq || []).push(args); };
  win.va("beforeSend", (evenement) => {
    const url = adresseMesuree(evenement?.url);
    return url ? { ...evenement, url } : null;
  });
  const s = win.document.createElement("script");
  s.src = "/_vercel/insights/script.js";
  s.defer = true;
  win.document.head.appendChild(s);
  return true;
}
