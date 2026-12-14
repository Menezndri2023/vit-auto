import logger from "../../utils/logger.js";
import EvenementPrestataire from "../../models/EvenementPrestataire.js";

// Résultats qui laissent l'événement « à retraiter » : le prochain renvoi du
// prestataire sera traité au lieu d'être écarté comme doublon.
const NON_TERMINAUX = new Set(["erreur", "en_attente"]);

/**
 * Traite une notification de prestataire une seule fois.
 *
 * `traitement` renvoie le résultat (« complete », « echec »…). Si l'événement
 * a déjà été traité, il n'est pas rejoué et la fonction renvoie « doublon ».
 * Le journal ne bloque jamais un webhook : s'il est indisponible, le
 * traitement a lieu quand même (les confirmations restent atomiques côté
 * Payment, voir paymentController.completePayment).
 */
// L'unicité repose sur l'index (prestataire, evenementId) : on attend qu'il
// existe avant la première écriture (base neuve, premier webhook).
let indexPret = null;

export async function traiterUneFois({ prestataire, evenementId, type = null, payment = null }, traitement) {
  let ligne = null;
  try {
    await (indexPret ||= EvenementPrestataire.init().catch((e) => { indexPret = null; throw e; }));
    ligne = await EvenementPrestataire.create({ prestataire, evenementId: String(evenementId).slice(0, 200), type, payment });
  } catch (err) {
    if (err?.code === 11000) {
      ligne = await EvenementPrestataire.findOneAndUpdate(
        { prestataire, evenementId: String(evenementId).slice(0, 200) },
        { $inc: { tentatives: 1 } },
        { returnDocument: "after" },
      ).catch(() => null);
      if (ligne?.traite) return "doublon";
    } else {
      logger.error("[journalEvenements] écriture impossible", { prestataire, error: err?.message });
    }
  }

  try {
    const resultat = (await traitement()) || "ignore";
    await clore(ligne, resultat);
    return resultat;
  } catch (err) {
    await clore(ligne, "erreur", err?.message);
    throw err;
  }
}

async function clore(ligne, resultat, detail = null) {
  if (!ligne?._id) return;
  const [code, ...reste] = String(resultat).split(":");
  await EvenementPrestataire.updateOne(
    { _id: ligne._id },
    { $set: { traite: !NON_TERMINAUX.has(code), traiteLe: new Date(), resultat: code, detail: (detail || reste.join(":").trim() || null)?.slice?.(0, 500) ?? null } },
  ).catch((e) => logger.error("[journalEvenements] clôture impossible", { error: e.message }));
}
