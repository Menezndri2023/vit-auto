// Connexion Google et Apple NATIVES dans l'app iOS (2026-12-15).
//
// Dans l'app, la page est servie depuis vitauto://localhost : le bouton Google
// du site (Google Identity Services) y est refusé par Google, qui n'accepte que
// des origines https déclarées. L'app passe donc par les SDK natifs (plugin
// @capgo/capacitor-social-login) et envoie le jeton obtenu aux mêmes routes du
// serveur, qui le vérifient (Google : clients web + iOS ; Apple : clés Apple).
//
// « Se connecter avec Apple » est exigé par Apple (règle 4.8) dès qu'une
// connexion Google est proposée dans une app iOS.
//
// Android garde le bouton du site pour l'instant (le client OAuth Android de
// Google, lié à l'empreinte de signature, n'est pas encore créé).
import { Capacitor } from "@capacitor/core";

// Identifiants PUBLICS (ils figurent dans l'app livrée) — pas des secrets.
const GOOGLE_IOS_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID || "31768918035-hjssj587ktm8b09ou9ksvjofeae6mpmp.apps.googleusercontent.com";
const APPLE_CLIENT_ID = "com.vitauto.app";

/** Vrai dans l'app iOS : boutons natifs Google + Apple à la place du bouton du site. */
export const connexionNativeIos = () => Capacitor.getPlatform() === "ios";

let initialisation = null;

async function plugin() {
  const { SocialLogin } = await import("@capgo/capacitor-social-login");
  if (!initialisation) {
    const webClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    initialisation = SocialLogin.initialize({
      google: {
        webClientId,
        iOSClientId: GOOGLE_IOS_CLIENT_ID,
        // Jeton destiné au client web : le serveur le vérifie comme celui du site.
        iOSServerClientId: webClientId,
        mode: "online",
      },
      // redirectUrl vide : sur iOS, Apple rend le jeton à l'app, sans aller-retour serveur.
      apple: { clientId: APPLE_CLIENT_ID, redirectUrl: "" },
    }).catch((e) => { initialisation = null; throw e; });
  }
  await initialisation;
  return SocialLogin;
}

/** @returns {Promise<string|null>} le jeton d'identité Google, ou null si annulé/impossible. */
export async function connexionGoogleNative() {
  try {
    const S = await plugin();
    const r = await S.login({ provider: "google", options: { scopes: ["email", "profile"] } });
    return r?.result?.idToken || null;
  } catch {
    return null;
  }
}

/**
 * Apple ne transmet le nom qu'à la toute première autorisation (le plugin le
 * garde ensuite dans le trousseau) : il est renvoyé au serveur, qui ne s'en
 * sert qu'à la création du compte.
 * @returns {Promise<{identityToken: string, firstName?: string, lastName?: string}|null>}
 */
export async function connexionAppleNative() {
  try {
    const S = await plugin();
    const r = await S.login({ provider: "apple", options: { scopes: ["email", "name"] } });
    const res = r?.result;
    if (!res?.idToken) return null;
    return {
      identityToken: res.idToken,
      firstName: res.profile?.givenName || undefined,
      lastName: res.profile?.familyName || undefined,
    };
  } catch {
    return null;
  }
}
