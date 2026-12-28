import { libelleOu } from "./localeLangue";
import { INCOTERM_GROUP_LABELS } from "../constants/incoterms";

// Affichage des Incoterms dans la langue choisie (28/12/2026). Les constantes
// (constants/incoterms.js) restent la référence française et le repli.
export const libelleIncoterm = (t, inc) => (inc ? libelleOu(t, `inco.${inc.code}.label`, inc.label) : "");
export const resumeIncoterm = (t, inc) => (inc ? libelleOu(t, `inco.${inc.code}.summary`, inc.summary) : "");
export const etapeIncoterm = (t, cle, fr) => libelleOu(t, `inco.etape.${cle}`, fr);
export const groupeIncoterm = (t, groupe) => libelleOu(t, `inco.groupe.${groupe}`, INCOTERM_GROUP_LABELS[groupe]);
export const partieIncoterm = (t, partie) => (partie === "vendeur" ? libelleOu(t, "inco.vendeur", "Vendeur") : libelleOu(t, "inco.acheteur", "Acheteur"));
