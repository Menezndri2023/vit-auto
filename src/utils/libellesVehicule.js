// Valeurs techniques enregistrées EN FRANÇAIS dans les annonces (boîte,
// carburant, état) → clés de traduction. Partagé par la carte du catalogue et
// la fiche véhicule : en arabe, la fiche affichait encore « Essence »,
// « Automatique » ou « Bon état » alors que la carte était traduite.
export const CLE_BOITE = { Automatique: "catalogue.transmissionAuto", Manuelle: "catalogue.transmissionManual" };
export const CLE_CARBURANT = {
  Essence: "catalogue.fuelGasoline", Diesel: "catalogue.fuelDiesel", Hybride: "catalogue.fuelHybrid",
  "Hybride rechargeable": "catalogue.fuelPluginHybrid", "Électrique": "catalogue.fuelElectric", Electrique: "catalogue.fuelElectric", GPL: "catalogue.fuelLpg",
};
export const CLE_ETAT = { Neuf: "etatVehicule.neuf", "Comme neuf": "etatVehicule.commeNeuf", "Bon état": "etatVehicule.bonEtat", "À réparer": "etatVehicule.aReparer" };

// Libellé traduit si la clé existe, valeur saisie sinon (t() rend la clé
// elle-même quand elle manque) — une valeur inconnue n'est jamais effacée.
export function libelleVehicule(t, table, brut) {
  const cle = brut != null ? table[brut] : null;
  if (!cle) return brut;
  const v = t(cle);
  return v && v !== cle ? v : brut;
}
