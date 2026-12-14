import rateLimit from "express-rate-limit";

// ═══════════════════════════════════════════════════════════════════════════
// LIMITATION DE DÉBIT — adresse du client et trafic relayé par Vercel
// ═══════════════════════════════════════════════════════════════════════════
// Constat en production (08/12/2026) : toutes les clés des compteurs étaient
// des adresses CLOUDFLARE (141.101.x, 172.71.x), chacune à 1. Devant l'API,
// Render passe par Cloudflare puis par son répartiteur : avec `trust proxy 1`,
// `req.ip` valait l'adresse du serveur Cloudflare qui avait relayé la requête,
// différente presque à chaque fois. Aucun plafond n'était donc jamais atteint
// (catalogue, connexion, réservation…), et le verrou de compte ciblé sur
// l'adresse fautive (authController, `lockIp`) ne retrouvait jamais l'adresse.
//
// `server.js` fait désormais confiance à DEUX relais (TRUST_PROXY_HOPS, 2 par
// défaut) : `req.ip` est l'adresse qui s'est connectée à Cloudflare, ajoutée
// par Cloudflare lui-même, donc impossible à falsifier depuis l'en-tête.
//
// Revers : les visiteurs du SITE passent par Vercel (réécriture de /api), et
// l'adresse vue est alors celle d'un relais Vercel, partagée par beaucoup de
// visiteurs. Les plafonds, pensés pour UNE personne, bloqueraient de vrais
// clients. Pour ce trafic, le plafond est multiplié (FACTEUR_RELAIS_VERCEL,
// 20 par défaut). Vercel n'offre pas d'adresse client fiable sur une réécriture
// externe (mesuré le 06/12 : un visiteur marocain vu à Miami puis à Lisbonne),
// d'où ce plafond collectif plutôt qu'une clé par visiteur.
//
// L'en-tête qui signale Vercel peut être imité par un appel direct : l'imitateur
// obtient alors au pire un plafond 20 fois plus haut, toujours compté sur SA
// vraie adresse. C'est borné, et sans commune mesure avec l'absence totale de
// plafond qui prévalait.

const FACTEUR_PAR_DEFAUT = 20;

export const facteurRelais = () => {
  const n = Number(process.env.FACTEUR_RELAIS_VERCEL);
  return Number.isFinite(n) && n >= 1 ? n : FACTEUR_PAR_DEFAUT;
};

/** La requête a-t-elle été relayée par Vercel (réécriture de vit-auto.com/api) ? */
export const viaVercel = (req) => Boolean(req?.headers?.["x-vercel-forwarded-for"] || req?.headers?.["x-vercel-id"]);

/**
 * Pour un limiteur de DÉPÔTS (pièces d'identité, documents) : seules les
 * écritures comptent. Les lectures (statut KYC du client, liste des identités
 * de l'admin, badge public de certification) passaient sous le même plafond
 * de 20/heure et recevaient un 429 — constaté le 14/12/2026 ; elles restent
 * soumises au limiteur général monté avant.
 */
export const estLecture = (req) => req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS";

/**
 * Remplace `rateLimit` d'express-rate-limit, avec les mêmes options.
 * Le plafond (`max` ou `limit`, nombre ou fonction) est multiplié pour le
 * trafic relayé par Vercel ; tout le reste est transmis tel quel.
 */
export default function limiteDebit(options = {}) {
  const { max, limit, ...reste } = options;
  const base = limit ?? max ?? 5;
  return rateLimit({
    ...reste,
    limit: async (req, res) => {
      const plafond = typeof base === "function" ? await base(req, res) : base;
      return viaVercel(req) ? plafond * facteurRelais() : plafond;
    },
  });
}
