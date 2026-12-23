// Navigateur intégré de Facebook / Instagram (23/12/2026).
//
// Les clics sur nos publicités Meta s'ouvrent dans le navigateur interne de
// l'application Facebook ou Instagram. Google y refuse la connexion
// (« disallowed_useragent ») : le bouton « Continuer avec Google » menait à une
// erreur. On le remplace alors par une explication et un moyen d'ouvrir la
// page dans le vrai navigateur.

const MOTIF = /FBAN|FBAV|FB_IAB|FBIOS|Instagram/i;

/** Vrai dans le navigateur interne de Facebook, Messenger ou Instagram. */
export function navigateurIntegre(ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  return MOTIF.test(String(ua || ""));
}

/** Android : lien qui rouvre la page dans Chrome ; null ailleurs (iOS n'en offre pas). */
export function lienOuvrirChrome(url = typeof window !== "undefined" ? window.location.href : "", ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  if (!/Android/i.test(String(ua || ""))) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`;
  } catch {
    return null;
  }
}
