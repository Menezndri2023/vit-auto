import geoip from "geoip-lite";
import Vehicle from "../models/Vehicle.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { resolveDeliveryFee, detectCountryFromCoords } from "../services/deliveryFee.js";
import { getActiveCountries, getActiveRates } from "../services/currencyEngine.js";
import logger from "../utils/logger.js";

/**
 * GET|POST /api/geo/delivery-fee
 * Query (GET) ou Body (POST) :
 *   clientLat, clientLng           — position du client
 *   partnerLat?, partnerLng?       — position du partenaire (ou vehicleId)
 *   vehicleId?                     — si fourni, récupère les coords depuis la DB
 *   countryCode?                   — code pays (auto-détecté si absent)
 */
// Bug réel corrigé (audit résilience) : ce handler n'avait aucun try/catch —
// seuls 2 handlers de tout `controllers/` étaient dans ce cas (vérifié
// systématiquement). Express 4 ne route pas un rejet de promesse non catché
// vers le middleware d'erreur : une panne DB pendant Vehicle.findById ou
// resolveDeliveryFee laissait la requête sans AUCUNE réponse (ni 500, ni
// log), jusqu'au timeout du proxy/navigateur.
export const getDeliveryFee = async (req, res) => {
  try {
    // Supporte GET (query) et POST (body)
    const params = { ...req.query, ...req.body };
    let { clientLat, clientLng, partnerLat, partnerLng, vehicleId, countryCode } = params;

    if (clientLat == null || clientLng == null) {
      return res.status(400).json({ message: "clientLat et clientLng sont requis." });
    }

    const cLat = parseFloat(clientLat);
    const cLng = parseFloat(clientLng);

    if (isNaN(cLat) || isNaN(cLng)) {
      return res.status(400).json({ message: "Coordonnées client invalides." });
    }

    let pLat = parseFloat(partnerLat);
    let pLng = parseFloat(partnerLng);

    // Si vehicleId fourni et coords partenaire absentes → chercher en base.
    // Récupère aussi la politique de livraison de l'entité partenaire (voir
    // PartnerBusiness.rentalPolicy.deliveryFeeSameCity) pour que cet aperçu
    // corresponde exactement au montant recalculé à la réservation (voir
    // bookingController.createBooking) — jamais un chiffre affiché puis
    // démenti au paiement.
    let rentalPolicy = null;
    let annonce = null;
    if (vehicleId) {
      try {
        const vehicle = await Vehicle.findById(vehicleId).select("coordonnees adresse ville business country prixDevise livraisonActive livraisonForfait livraisonRayonVilleKm livraisonPrixKm livraisonRayonMaxKm");
        annonce = vehicle;
        // Le loueur ne livre pas cette annonce (2026-12-12) : réponse claire, pas un faux montant.
        if (vehicle?.livraisonActive === false) {
          return res.status(400).json({ code: "LIVRAISON_NON_PROPOSEE", message: "Ce loueur ne livre pas ce véhicule : retrait en agence uniquement." });
        }
        if ((isNaN(pLat) || isNaN(pLng)) && vehicle?.coordonnees?.lat != null && vehicle?.coordonnees?.lng != null) {
          pLat = vehicle.coordonnees.lat;
          pLng = vehicle.coordonnees.lng;
        }
        // Barème du pays de l'ANNONCE, comme à la réservation (lot 3b-2) :
        // frais dans la devise de la réservation.
        if (vehicle?.country) countryCode = vehicle.country;
        if (vehicle?.business) {
          const business = await PartnerBusiness.findById(vehicle.business).select("rentalPolicy coordonnees").lean();
          rentalPolicy = business?.rentalPolicy || null;
          // Annonce sans coordonnées (2026-12-16 : 349 sur 458) : l'adresse de
          // l'agence du loueur sert de point de départ, comme à la réservation.
          if ((isNaN(pLat) || isNaN(pLng)) && business?.coordonnees?.lat != null && business?.coordonnees?.lng != null) {
            pLat = business.coordonnees.lat;
            pLng = business.coordonnees.lng;
          }
        }
      } catch { /* coords/politique non disponibles */ }
    }

    // Auto-détecter le pays depuis les coordonnées client si absent
    if (!countryCode) {
      countryCode = detectCountryFromCoords(cLat, cLng);
    }

    // Sans coords partenaire → on ne peut pas calculer la distance
    if (isNaN(pLat) || isNaN(pLng)) {
      // code : l'écran de réservation affiche « frais à convenir avec le
      // loueur » au lieu de rester sur « activez le GPS » (2026-12-16).
      return res.status(400).json({
        code: "ADRESSE_DEPART_INCONNUE",
        message: "Coordonnées partenaire manquantes. Fournissez partnerLat/partnerLng ou un vehicleId avec adresse géocodée.",
      });
    }

    const result = await resolveDeliveryFee({
      clientLat: cLat, clientLng: cLng, vehicleLat: pLat, vehicleLng: pLng, countryCode, rentalPolicy, vehicle: annonce,
    });

    return res.json({ countryCode, ...result });
  } catch (err) {
    logger.error("getDeliveryFee:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

/**
 * GET /api/geo/my-country
 * Détecte le pays du visiteur depuis son adresse IP — base de données locale
 * (geoip-lite, hors ligne, aucun appel réseau tiers), contrairement à
 * l'ancienne détection 100% côté client (fetch direct vers ipapi.co) qui
 * échouait silencieusement (bloqueur de pub, CORS, quota du service tiers) et
 * retombait alors systématiquement sur le Maroc par défaut pour n'importe
 * quel visiteur, y compris ceux d'Afrique de l'Ouest (marché principal).
 * Seule source du front depuis le 21/12/2026 (repli ipapi.co retiré).
 */
// Bug réel corrigé (audit) : `req.ip` dépend du nombre exact de sauts
// configuré via `trust proxy` (voir server.js, "trust proxy" à 1) — correct
// pour Railway (mort, voir mémoire projet) mais jamais revérifié pour Render,
// dont le domaine personnalisé vit-auto.com peut ajouter un saut CDN/DNS
// supplémentaire devant l'edge de Render lui-même. Un saut de trop et
// `req.ip` résout systématiquement l'IP du PROXY (toujours le même pays,
// souvent celui de l'infra du CDN) au lieu de celle du visiteur — la
// détection semble alors "ne jamais fonctionner", pour TOUS les visiteurs,
// peu importe leur pays réel. Pour un simple affichage de devise (pas un
// contrôle de sécurité comme le rate-limiting), on peut se permettre de lire
// directement le premier maillon de X-Forwarded-For — toujours l'IP d'origine
// réelle, quel que soit le nombre de proxys de confiance entre elle et nous —
// plutôt que de dépendre d'un réglage "trust proxy" qui doit rester exact.
//
// 2026-12-06, mesuré en production : derrière Vercel (vit-auto.com réécrit
// /api vers Render), le premier maillon de X-Forwarded-For est PARFOIS
// l'adresse du relais Vercel (Miami, États-Unis) et non celle du visiteur.
// Un même visiteur marocain était déclaré tour à tour « MA » et « US », et
// basculait alors sur la sélection internationale (et le dollar). Vercel
// transmet ses propres en-têtes, calculés sur la vraie connexion du visiteur :
// on les lit en premier. Pour l'affichage seulement ; jamais pour un contrôle.
const premier = (v) => (v ? String(v).split(",")[0].trim() : "");

function resolveClientIp(req) {
  const xff = premier(req.headers["x-forwarded-for"]);
  if (xff) return { ip: xff.replace(/^::ffff:/, ""), source: "x-forwarded-for" };
  return { ip: String(req.ip || "").replace(/^::ffff:/, ""), source: "req.ip" };
}

export const getMyCountry = (req, res) => {
  // Pays calculé par Vercel lui-même : la source la plus fiable.
  const paysVercel = String(req.headers["x-vercel-ip-country"] || "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(paysVercel)) {
    let ville = null;
    try { ville = req.headers["x-vercel-ip-city"] ? decodeURIComponent(String(req.headers["x-vercel-ip-city"])) : null; } catch { ville = null; }
    const lat = Number(req.headers["x-vercel-ip-latitude"]);
    const lng = Number(req.headers["x-vercel-ip-longitude"]);
    return res.json({ country: paysVercel, city: ville, ll: Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null, source: "x-vercel-ip-country" });
  }
  // 2026-12-21, mesuré en production : relayée par vit-auto.com, la requête
  // ne porte que l'adresse du relais Vercel (Miami ce jour-là, Lisbonne le
  // 06/12), en x-vercel-forwarded-for comme en X-Forwarded-For, et jamais
  // x-vercel-ip-country. En déduire un pays déclarait un visiteur marocain
  // américain — ou français si le relais passait par Paris, avec les contenus
  // de France à la clé. « Inconnu » vaut mieux qu'un pays faux : le front
  // interroge l'API en direct (origineApi.js), qui voit la vraie adresse.
  if (premier(req.headers["x-vercel-forwarded-for"])) {
    return res.json({ country: null, city: null, source: "relais-vercel" });
  }
  const { ip, source } = resolveClientIp(req);
  const info = geoip.lookup(ip);
  if (!info?.country) {
    // API locale de vérification (scripts/apiLocale.mjs) : une IP de boucle
    // locale n'a pas de pays ; GEO_PAYS_LOCAL donne celui des données semées,
    // pour que le balayage d'avant-push voie le site comme un visiteur de ce
    // pays (les contenus sont filtrés par pays depuis le 2026-10-09). Jamais
    // défini en production.
    if (process.env.GEO_PAYS_LOCAL && process.env.NODE_ENV !== "production") {
      return res.json({ country: process.env.GEO_PAYS_LOCAL, city: null });
    }
    // IP locale/privée (dev) ou introuvable dans la base — pas une erreur,
    // juste "on ne sait pas", le frontend garde son repli existant.
    return res.json({ country: null, city: null });
  }
  res.json({ country: info.country, city: info.city || null, ll: info.ll || null, source });
};

/**
 * GET /api/geo/countries
 * Retourne la liste complète des pays supportés
 */
export const getCountries = async (_req, res) => {
  try {
    const [countries, rates] = await Promise.all([getActiveCountries(), getActiveRates()]);
    const symbolByCode = Object.fromEntries(rates.map((r) => [r.code, r.symbol]));
    const list = countries.map((c) => ({
      code: c.code, name: c.name, flag: c.flag,
      currency: c.defaultCurrency, currencySymbol: symbolByCode[c.defaultCurrency] || c.defaultCurrency,
      languages: c.languages, paymentMethods: c.paymentMethods,
      deliveryRatePerKm: c.deliveryRatePerKm, deliveryBaseRate: c.deliveryBaseRate, deliveryMaxKm: c.deliveryMaxKm,
    }));
    res.json(list);
  } catch (err) {
    logger.error("getCountries:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
