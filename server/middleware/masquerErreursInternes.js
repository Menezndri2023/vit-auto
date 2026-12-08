import logger from "../utils/logger.js";

// ═══════════════════════════════════════════════════════════════════════════
// ERREURS INTERNES : jamais renvoyées au client
// ═══════════════════════════════════════════════════════════════════════════
// Audit du 07/12/2026 (B-12) : 24 réponses 500 renvoyaient `error: err.message`.
// Ce texte vient de Mongoose, du pilote MongoDB ou d'un service tiers. Il peut
// contenir des noms de champs ou de collections, des identifiants ou des
// fragments de requête, utiles à un attaquant et inutiles à l'utilisateur, qui
// lit déjà le champ `message` rédigé pour lui.
//
// Sur une réponse 500, le champ `error` est retiré s'il contient du texte libre,
// et journalisé côté serveur pour que le diagnostic reste possible. Un code
// stable (« erreur_interne », « PAYMENTS_DISABLED »…) est conservé : c'est un
// contrat d'API, pas une fuite. Les 503 sont volontaires et rédigés pour le
// client : ils ne sont pas touchés.

const CODE_STABLE = /^[A-Za-z0-9_.-]{1,64}$/;

export function nettoyerCorpsErreur(statut, corps) {
  if (statut !== 500 || !corps || typeof corps !== "object" || Array.isArray(corps)) return { corps, retire: null };
  if (typeof corps.error !== "string" || CODE_STABLE.test(corps.error)) return { corps, retire: null };
  const { error: retire, ...reste } = corps;
  return { corps: reste, retire };
}

export default function masquerErreursInternes(req, res, next) {
  const json = res.json.bind(res);
  res.json = (corps) => {
    const { corps: propre, retire } = nettoyerCorpsErreur(res.statusCode, corps);
    if (retire) logger.error("[500] détail retiré de la réponse", { route: `${req.method} ${req.originalUrl?.split("?")[0]}`, error: retire });
    return json(propre);
  };
  next();
}
