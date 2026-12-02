import logger from "../../utils/logger.js";
import * as stripeProvider from "./providers/stripeProvider.js";
import * as orangeMoneyProvider from "./providers/orangeMoneyProvider.js";
import * as waveProvider from "./providers/waveProvider.js";
import * as simulatedProvider from "./providers/simulatedProvider.js";
import * as paydunyaProvider from "./providers/paydunyaProvider.js";

// Méthodes couvertes par un vrai fournisseur — les autres (mtn, moov, paypal,
// applepay, virement, test) n'ont pas d'intégration dédiée pour l'instant et
// passent systématiquement par le mode simulé, exactement comme une méthode
// réelle sans identifiants configurés (voir simulatedProvider.js).
const PROVIDERS = {
  card:         stripeProvider,
  orange_money: orangeMoneyProvider,
  wave:         waveProvider,
};

// ── Mode simulé : jamais en production (audit du 2026-10-09) ───────────────
// La page de simulation permet de marquer un paiement « réussi » sans argent.
// Utile en développement et pour la vérification locale ; en production, un
// client pouvait s'en servir pour faire passer SA réservation pour payée tant
// qu'aucun compte marchand n'était branché. PAYMENTS_SIMULATION=true la rouvre
// explicitement (démonstration), rien d'autre.
export const simulationAutorisee = () =>
  process.env.NODE_ENV !== "production" || process.env.PAYMENTS_SIMULATION === "true";

// Ce moyen de paiement peut-il être proposé maintenant ?
// PayDunya (agrégateur, 2026-10-09) : dès qu'il est configuré, il encaisse
// TOUS les moyens en ligne — carte comme mobile money — sur sa propre page.
const METHODES_AGREGATEUR = ["card", "orange_money", "wave", "mtn", "moov"];
export const fournisseurPour = (method) =>
  (paydunyaProvider.isConfigured() && METHODES_AGREGATEUR.includes(method)) ? paydunyaProvider : PROVIDERS[method];

export const methodeDisponible = (method) =>
  !!(fournisseurPour(method)?.isConfigured()) || simulationAutorisee();

/**
 * Fournisseur qui traitera réellement ce moyen de paiement (le vrai s'il est
 * configuré, sinon le mode simulé là où il est permis) et ses capacités
 * déclarées — lot 3, 2026-11-28. Sert à calculer le montant de règlement
 * AVANT de créer le paiement, pour l'afficher au client.
 */
export function fournisseurEffectif(method) {
  const reel = fournisseurPour(method);
  if (reel?.isConfigured()) return { impl: reel, nom: reel.capacites?.nom || method, capacites: reel.capacites || null, simule: false };
  if (simulationAutorisee()) return { impl: simulatedProvider, nom: "simule", capacites: simulatedProvider.capacites, simule: true };
  return null;
}

/**
 * Table d'activation par pays (PricingConfig.activationPaiement.parPays) :
 * pour un pays listé, seuls les prestataires nommés peuvent encaisser. Un pays
 * absent de la table n'ajoute aucune restriction (les interrupteurs généraux
 * PAYMENTS_ENABLED / ENCAISSEMENT_TIERS_AUTORISE restent la première barrière).
 * Le mode simulé n'est jamais restreint (bac à sable).
 */
export function fournisseurActivePourPays(nom, pays, config) {
  if (nom === "simule" || !pays) return true;
  const table = config?.activationPaiement?.parPays;
  const liste = table instanceof Map ? table.get(pays) : table?.[pays];
  return !Array.isArray(liste) || liste.includes(nom);
}

// Moyens de paiement EN LIGNE connus du site (src/constants/paiement.js).
export const METHODES_EN_LIGNE = ["card", "orange_money", "wave", "mtn", "moov"];

/**
 * Pour chaque pays de la table d'activation : les moyens en ligne que le
 * client peut réellement choisir (prestataire effectif autorisé dans ce pays).
 * Exposé à l'interface (GET /api/pricing/config) — jusqu'ici la table n'était
 * lue qu'au moment de payer : le client voyait tous les moyens, choisissait
 * la carte au Maroc où seul ChariPay était coché, et le serveur refusait
 * (« prestataire par pays ne fonctionne pas », exploitant, 2026-12-02).
 * Un pays absent de la table n'apparaît pas : aucune restriction.
 */
export function methodesEnLigneParPays(config) {
  const table = config?.activationPaiement?.parPays;
  const entrees = table instanceof Map ? [...table.entries()] : Object.entries(table || {});
  const resultat = {};
  for (const [pays] of entrees) {
    resultat[pays] = METHODES_EN_LIGNE.filter((m) => {
      const f = fournisseurEffectif(m);
      return !!f && fournisseurActivePourPays(f.nom, pays, config);
    });
  }
  return resultat;
}

/**
 * État réel de chaque prestataire, pour l'administration : true = clés
 * présentes sur le serveur, false = intégré mais non branché, null = pas
 * encore intégré (ChariPay, lot 4 — en attente du contrat).
 */
export function etatPrestataires() {
  return {
    stripe: stripeProvider.isConfigured(),
    wave: waveProvider.isConfigured(),
    orange_money: orangeMoneyProvider.isConfigured(),
    paydunya: paydunyaProvider.isConfigured(),
    charipay: null,
  };
}

/**
 * Point d'entrée unique pour initier un paiement : choisit le vrai fournisseur
 * si ses identifiants sont configurés (variables d'environnement), sinon
 * bascule sur le mode simulé — jamais d'erreur pour absence de configuration,
 * pour ne jamais bloquer une réservation faute de compte marchand.
 */
export async function initiateCheckout({ payment, booking }) {
  const base = (process.env.APP_URL || "http://localhost:5173").replace(/\/$/, "");
  const successUrl = `${base}/payment/success?paymentId=${payment._id}`;
  const cancelUrl   = `${base}/payment/cancel?paymentId=${payment._id}`;

  const provider = fournisseurPour(payment.method);
  const useReal = provider && provider.isConfigured();
  if (!useReal && !simulationAutorisee()) {
    throw Object.assign(new Error("Paiement en ligne indisponible pour ce moyen."), { code: "PAIEMENT_INDISPONIBLE" });
  }
  const impl = useReal ? provider : simulatedProvider;

  try {
    const result = await impl.createCheckout({ payment, booking, successUrl, cancelUrl });
    return { ...result, simulated: !useReal, fournisseur: useReal && impl === paydunyaProvider ? "paydunya" : null };
  } catch (err) {
    // Un fournisseur réel mal configuré/indisponible ne doit pas empêcher la
    // réservation d'aboutir — on retombe sur le mode simulé et on logue l'échec
    // pour investigation, plutôt que de renvoyer une erreur au client.
    if (useReal && simulationAutorisee()) {
      logger.error("[PaymentGateway] Échec fournisseur réel — repli simulé", { method: payment.method, error: err.message });
      const fallback = await simulatedProvider.createCheckout({ payment, booking, successUrl, cancelUrl });
      return { ...fallback, simulated: true };
    }
    throw err;
  }
}

/**
 * Ferme, quand le prestataire le permet, la page de paiement d'une tentative
 * abandonnée (voir paymentController.initiatePayment). Jamais bloquant : si la
 * fermeture échoue, un règlement tardif de l'ancienne page est détecté et
 * signalé à l'équipe (completePayment, `encaissementTardif`).
 */
export async function abandonnerCheckout(payment) {
  if (payment.simulated || !payment.transactionId || payment.fournisseur === "paydunya") return;
  const provider = PROVIDERS[payment.method];
  if (!provider?.expirerCheckout || !provider.isConfigured()) return;
  try {
    await provider.expirerCheckout({ payment });
  } catch (err) {
    logger.warn("[PaymentGateway] Fermeture de l'ancienne page de paiement impossible", { paymentId: payment._id?.toString?.(), error: err.message });
  }
}

export { stripeProvider, orangeMoneyProvider, waveProvider, paydunyaProvider };
