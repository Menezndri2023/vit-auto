// ── Renommage des montants des barèmes d'import (lot 5b, étape 3d) ──────────
// Exploitant, 2026-12-04 (« zéro conversion ») : depuis le lot 4c, ces
// montants sont dans `devise` (celle du pays de destination) ; leur nom en
// …USD était trompeur. Valeurs inchangées, idempotent.
import { CHAMPS_BAREME, CHAMPS_LIAISON } from "./deviseImport.js";

async function renommer(Modele, champs) {
  const $rename = Object.fromEntries(champs.map((c) => [`${c}USD`, c]));
  const r = await Modele.collection.updateMany({ $or: champs.map((c) => ({ [`${c}USD`]: { $exists: true } })) }, { $rename });
  return r.modifiedCount;
}

export async function renommerChampsBaremes(ImportCostConfig, ShippingLaneRate) {
  return {
    baremes: await renommer(ImportCostConfig, CHAMPS_BAREME),
    liaisons: await renommer(ShippingLaneRate, CHAMPS_LIAISON),
  };
}
