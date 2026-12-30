// ── Rafraîchissement de session pour TOUTES les requêtes /api ──────────────
//
// Le jeton d'accès vit une heure. Un partenaire qui remplit une publication
// (7 étapes, photos) plus d'une heure après sa connexion recevait « Token
// invalide ou expiré » au clic final (2026-09-17) : VehicleContext.addVehicle,
// comme 150 autres appels du front, envoie `fetch` directement avec le jeton
// lu dans l'état React — jeton qui n'est jamais mis à jour par le
// rafraîchissement préventif (seul localStorage l'est), et sans reprise sur
// 401. Seuls apiClient.js et AuthContext.authFetch savaient reprendre.
//
// Plutôt que de réécrire chaque appel, ce module enveloppe `window.fetch` une
// fois au démarrage : toute requête vers /api portant un « Bearer » part avec
// le jeton COURANT (localStorage), et sur 401 elle est rejouée une fois avec
// un jeton rafraîchi (refreshAccessTokenOnce — un seul appel en vol, verrou
// entre onglets). Si le rafraîchissement échoue, la réponse 401 d'origine est
// rendue telle quelle : l'appelant garde son traitement, AuthContext sa
// déconnexion. Les routes d'authentification elles-mêmes ne sont jamais
// rejouées (un 401 y est une réponse, pas une session périmée).
import { refreshAccessTokenOnce } from "./tokenRefreshLock.js";
import { absolutiserApi } from "./origineApi.js";
import { langueDuChemin } from "../i18n/langueUrl.js";

const KEY_TOKEN = "vit-auto-token";
const SANS_REPRISE = /\/api\/auth\/(login|register|refresh-token|revoke-token|logout|verify-2fa|oauth)/;

const jetonCourant = () => { try { return localStorage.getItem(KEY_TOKEN) || ""; } catch { return ""; } };

// Langue de l'utilisateur, même règle que I18nContext.langueInitiale : celle
// de l'adresse (/en/…), sinon celle choisie au sélecteur. "" = français.
const EST_API = /^(?:https?:\/\/[^/]+)?\/api\//;
const LANGUES_TRADUITES = ["en", "ar", "es", "zh"];
export const langueChoisie = () => {
  let l = "";
  try { l = langueDuChemin(window.location.pathname) || localStorage.getItem("vit_lang") || ""; } catch { /* stockage indisponible */ }
  return LANGUES_TRADUITES.includes(l) ? l : "";
};

export function estRequeteApiAuthentifiee(url, headers) {
  const chemin = String(url || "");
  if (!/^(?:https?:\/\/[^/]+)?\/api\//.test(chemin)) return false;
  if (SANS_REPRISE.test(chemin)) return false;
  return (headers.get("Authorization") || "").startsWith("Bearer ");
}

export function installerRafraichissementSession(fetchOriginal = window.fetch) {
  if (typeof window === "undefined" || window.__vitFetchSession) return;
  window.__vitFetchSession = true;
  const original = fetchOriginal.bind(window);

  window.fetch = async (input, init = {}) => {
    // Interface embarquée dans l'app : « /api/… » désigne le paquet local et
    // non l'API. La réécriture se fait ICI, avant toute autre décision, pour
    // que les appels PUBLICS (catalogue, vitrines — sans jeton, donc écartés
    // par le test ci-dessous) soient réécrits eux aussi. Sans effet sur le web.
    input = typeof input === "string"
      ? absolutiserApi(input)
      : (typeof Request !== "undefined" && input instanceof Request && absolutiserApi(input.url) !== input.url
          ? new Request(absolutiserApi(input.url), input)
          : input);

    const url = typeof input === "string" ? input : (input && input.url) || "";
    const headers = new Headers(init.headers || (typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined));
    // Messages du serveur dans la langue de l'utilisateur (30/12/2026,
    // server/middleware/langueReponse.js) — en-tête posé hors français seulement.
    const langue = langueChoisie();
    if (langue && EST_API.test(url) && !headers.has("X-Langue")) {
      headers.set("X-Langue", langue);
      init = { ...init, headers };
    }
    if (!estRequeteApiAuthentifiee(url, headers)) return original(input, init);

    // Jeton périmé lu dans un état React : remplacé par le jeton courant.
    const courant = jetonCourant();
    if (courant && headers.get("Authorization") !== `Bearer ${courant}`) headers.set("Authorization", `Bearer ${courant}`);
    let res = await original(input, { ...init, headers });
    if (res.status !== 401) return signalerContactNonVerifie(res);

    const nouveau = await refreshAccessTokenOnce();
    if (!nouveau) return res;
    headers.set("Authorization", `Bearer ${nouveau}`);
    return signalerContactNonVerifie(await original(input, { ...init, headers }));
  };
}

// ── Code demandé à la première transaction (lot B, 21/12/2026) ──────────────
// Le serveur refuse toute transaction d'un compte dont l'adresse (ou le
// numéro) n'est pas confirmée, avec un code commun. Plutôt que de traiter ce
// refus dans chaque page, on prévient l'application : la fenêtre de
// confirmation (components/ConfirmerContact) s'ouvre sur place, la page reste
// telle quelle avec la saisie du client. La réponse est rendue intacte.
export const EVENEMENT_CONTACT_A_CONFIRMER = "vit:contact-a-confirmer";
export const CODE_CONTACT_NON_VERIFIE = "VERIFICATION_LEVEL_1_REQUIRED";

export async function signalerContactNonVerifie(res) {
  if (res?.status !== 403 || typeof window === "undefined") return res;
  try {
    const corps = await res.clone().json();
    if (corps?.code === CODE_CONTACT_NON_VERIFIE) {
      window.dispatchEvent(new CustomEvent(EVENEMENT_CONTACT_A_CONFIRMER));
    }
  } catch { /* corps non JSON : rien à signaler */ }
  return res;
}
