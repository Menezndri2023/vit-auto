// Vérification d'un jeton « Se connecter avec Apple » (2026-12-15).
//
// L'app iOS reçoit d'Apple un `identityToken` (JWT signé RS256). On le vérifie
// ici avec les clés publiques d'Apple (https://appleid.apple.com/auth/keys) :
// signature, émetteur, audience (identifiant de l'app) et expiration. Aucun
// secret n'est nécessaire, aucune dépendance ajoutée : Node importe une clé
// JWK nativement (crypto.createPublicKey) et jsonwebtoken vérifie le reste.
import crypto from "crypto";
import jwt from "jsonwebtoken";

const EMETTEUR = "https://appleid.apple.com";
const URL_CLES = "https://appleid.apple.com/auth/keys";
const DUREE_CACHE_MS = 6 * 60 * 60 * 1000; // Apple change rarement ses clés

let cache = { cles: null, lu: 0 };

async function clesApple(forcer = false) {
  if (!forcer && cache.cles && Date.now() - cache.lu < DUREE_CACHE_MS) return cache.cles;
  const r = await fetch(URL_CLES, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Clés Apple indisponibles (${r.status})`);
  const { keys } = await r.json();
  cache = { cles: keys || [], lu: Date.now() };
  return cache.cles;
}

/** Audiences acceptées : l'identifiant de l'app (APPLE_BUNDLE_ID, défaut com.vitauto.app). */
export const audiencesApple = () =>
  String(process.env.APPLE_BUNDLE_ID || "com.vitauto.app").split(",").map((s) => s.trim()).filter(Boolean);

/**
 * @returns {Promise<{ sub: string, email: string|null, emailVerifie: boolean }>}
 * @throws si le jeton est invalide, expiré, ou destiné à une autre app.
 */
export async function verifierJetonApple(identityToken, { lireCles = clesApple } = {}) {
  const entete = jwt.decode(identityToken, { complete: true })?.header;
  if (!entete?.kid || entete.alg !== "RS256") throw new Error("Jeton Apple illisible");
  let jwk = (await lireCles()).find((k) => k.kid === entete.kid);
  // Clé inconnue : Apple vient peut-être d'en publier une nouvelle.
  if (!jwk) jwk = (await lireCles(true)).find((k) => k.kid === entete.kid);
  if (!jwk) throw new Error("Clé de signature Apple inconnue");
  const cle = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const p = jwt.verify(identityToken, cle, { algorithms: ["RS256"], issuer: EMETTEUR, audience: audiencesApple() });
  if (!p?.sub) throw new Error("Jeton Apple sans identifiant");
  const emailVerifie = p.email_verified === true || p.email_verified === "true";
  return { sub: p.sub, email: p.email ? String(p.email).toLowerCase() : null, emailVerifie };
}

export const _viderCacheApple = () => { cache = { cles: null, lu: 0 }; };
