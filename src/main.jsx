import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/react'
import { demarrerMesureAudience } from './utils/mesureAudience'
import { retenirOrigineSession } from './utils/origineInscription'
import { GoogleOAuthProvider } from '@react-oauth/google'
import './index.css'
import App from './App.jsx'
import { installerRafraichissementSession } from './utils/fetchSession.js'
import { installerAppuiFiable } from './utils/appuiFiable.js'
import { Capacitor } from '@capacitor/core'
import { redirigerPrefixeFrancais } from './i18n/langueUrl.js'
import { chargerDictionnaire } from './i18n/dictionnaire.js'
import { langueInitiale } from './context/I18nContext.jsx'

// `/fr/...` doublonnerait la forme nue, qui EST la version française. Redirigé
// avant tout rendu : la page ne s'affiche jamais à la mauvaise adresse, et le
// canonical n'a pas à arbitrer entre deux URL pour un même contenu.
redirigerPrefixeFrancais()

// Avant tout rendu : toute requête /api authentifiée part avec le jeton
// courant et est rejouée après rafraîchissement sur 401 (voir fetchSession.js).
installerRafraichissementSession()

// Un appui sur un bouton alors qu'un champ a le focus ne doit pas être perdu
// à refermer le clavier (voir utils/appuiFiable.js).
installerAppuiFiable()

// No-op silencieux si VITE_SENTRY_DSN n'est pas configurée (même logique
// défensive que server/config/sentry.js côté backend).
if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    tracesSampleRate: import.meta.env.PROD ? 0.2 : 1.0,
  })
}

// ── Écran blanc après un déploiement ────────────────────────────────────────
// L'application charge ses pages à la demande (61 imports différés). Après un
// déploiement, les fichiers de l'ancienne version disparaissent : un onglet
// resté ouvert qui navigue vers une page pas encore visitée demande un fichier
// qui n'existe plus, reçoit la page HTML à la place, et le navigateur refuse de
// l'exécuter — panneau blanc jusqu'à ce que la vérification de version passe
// (jusqu'à 15 min). On recharge une seule fois, silencieusement : la page
// demandée s'ouvre alors avec la nouvelle version.
const RELOAD_FLAG = "vitauto_chunk_reload";
const isStaleChunkError = (msg = "") =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(msg);

const reloadOnceForStaleChunk = (msg) => {
  if (!isStaleChunkError(msg)) return;
  try {
    if (sessionStorage.getItem(RELOAD_FLAG)) return; // déjà tenté : ne pas boucler
    sessionStorage.setItem(RELOAD_FLAG, "1");
  } catch { /* stockage indisponible — on recharge quand même une fois */ }
  window.location.reload();
};

window.addEventListener("error", (e) => reloadOnceForStaleChunk(e?.message));
window.addEventListener("unhandledrejection", (e) => reloadOnceForStaleChunk(e?.reason?.message || String(e?.reason || "")));
// Chargement réussi : on réarme le mécanisme pour le prochain déploiement.
window.addEventListener("load", () => {
  try { sessionStorage.removeItem(RELOAD_FLAG); } catch { /* ignore */ }
  // Le cache-buster posé par utils/lazyAvecReprise.js n'a plus de raison de
  // rester dans l'adresse (partage, favoris).
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("v") && /^\d{13}$/.test(url.searchParams.get("v"))) {
      url.searchParams.delete("v");
      window.history.replaceState(window.history.state, "", url.toString());
    }
  } catch { /* ignore */ }
});

// Service worker (PWA). Était un script inline dans index.html, que la
// Content-Security-Policy bloquait depuis son ajout — voir le commentaire
// laissé à sa place. Ici, c'est du code de module servi depuis l'origine.
// JAMAIS dans l'app native : le service worker sert à mettre en cache un site
// servi par le réseau. Sur le paquet embarqué, tout est déjà local — il n'aurait
// rien à accélérer, mais il garderait en cache les fichiers d'une version de
// l'app et les servirait après une mise à jour de l'App Store, ce qui est
// exactement la panne « fichier de page introuvable » du 18/09, en pire :
// impossible à corriger sans une nouvelle vérification Apple.
if ("serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// GoogleAuthButton.jsx se masque lui-même si VITE_GOOGLE_CLIENT_ID est absent
// — un clientId vide ici ne casse rien tant qu'aucun <GoogleLogin> n'est monté.
// Seul le dictionnaire de la langue du visiteur est téléchargé (≈ 1/4 des
// traductions, voir vite.i18n.js), avant le premier rendu : t() le lit de façon
// synchrone. Un échec réseau n'empêche jamais l'affichage (une seconde
// tentative, puis rendu quand même).
// Origine d'arrivée (utm) gardée pour la session — voir utils/origineInscription.js.
try { retenirOrigineSession(window.location.search) } catch { /* jamais bloquant */ }
const rendre = () => createRoot(document.getElementById('root')).render(
  <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || ""}>
    <App />
  </GoogleOAuthProvider>
)
const langue = langueInitiale()
chargerDictionnaire(langue)
  .catch(() => chargerDictionnaire(langue))
  .catch(() => {})
  .finally(() => {
    rendre()
    // Mesure d'audience sans cookie, production seulement (utils/mesureAudience.js).
    try { demarrerMesureAudience() } catch { /* jamais bloquant */ }
  })
