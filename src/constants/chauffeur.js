// Unités de facturation d'une mission chauffeur (miroir de
// bookingController, type "chauffeur") et libellé de durée affiché sur les
// commandes : « 2 jours », « 1 demi-journée », « 4 h ».
export const UNITES_CHAUFFEUR = {
  heure:        { label: "À l'heure",        unite: "h",             heures: 1 },
  demi_journee: { label: "Demi-journée",     unite: "demi-journée",  heures: 4 },
  journee:      { label: "Journée complète", unite: "jour",          heures: 24 },
  mois:         { label: "Au mois",          unite: "mois",          heures: 24 * 30 }, // chauffeur à disposition 30 jours (2026-09-16)
  transfert:    { label: "Transfert à prix fixe", unite: "trajet",     heures: 2 },       // 2026-11-30 ; durée réelle = forfaitTransfert.dureeHeures
};

export function libelleDureeChauffeur(chauffeur) {
  if (!chauffeur) return "—";
  const { unite, quantite, heures } = chauffeur;
  const n = Number(quantite) || 0;
  if (unite === "journee" && n)      return `${n} jour${n > 1 ? "s" : ""}`;
  if (unite === "mois" && n)         return `${n} mois`;
  if (unite === "demi_journee" && n) return `${n} demi-journée${n > 1 ? "s" : ""}`;
  if (unite === "transfert" && n)    return n > 1 ? "Transfert aller-retour" : "Transfert aller simple";
  if (heures) return `${heures} h`;
  return "—";
}
