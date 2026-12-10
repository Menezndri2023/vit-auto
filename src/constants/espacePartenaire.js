// ═══════════════════════════════════════════════════════════════════════════
// ESPACE PARTENAIRE — onglets selon le métier (2026-12-10, lot B)
// ═══════════════════════════════════════════════════════════════════════════
// Demande de l'exploitant : « les espaces partenaire devraient être différents
// en fonction de l'activité choisie ». Jusqu'ici, un chauffeur, un loueur ou un
// partenaire loisirs voyaient les mêmes dix onglets (« Mes opportunités » pour
// un chauffeur, qui ne concerne que la vente).
//
// Source UNIQUE des onglets de /vendor/dashboard. Règles :
// - un compte à plusieurs métiers voit la RÉUNION de leurs onglets ;
// - un compte historique sans métier déclaré voit tout (même règle que
//   couvreSecteur : on ne cache rien à qui n'a rien déclaré) ;
// - un onglet hors métier qui a quelque chose en attente (compteur d'alerte)
//   reste affiché : masquer n'a jamais le droit de cacher une demande client ;
// - un lien vers un onglet hors métier (?tab=…, notification) l'ouvre quand
//   même : il s'affiche tant qu'il est sélectionné ; un onglet INCONNU ouvre
//   le tableau de bord (VendorDashboard.jsx).
import { secteursDuPartenaire } from "./partnerTaxonomy";

export const TOUS_LES_ONGLETS = [
  "dashboard", "commandes", "opportunites", "annonces", "entreprises",
  "calendrier", "clients", "documents", "finances", "reservations",
];

// Communs à tous : tableau de bord, documents, finances, réservations faites
// en tant que client.
const COMMUNS = ["dashboard", "documents", "finances", "reservations"];

export const ONGLETS_PAR_METIER = {
  loueur:      [...COMMUNS, "commandes", "annonces", "entreprises", "calendrier", "clients"],
  vendeur:     [...COMMUNS, "opportunites", "annonces", "entreprises", "clients"],
  chauffeur:   [...COMMUNS, "commandes", "annonces", "calendrier", "clients"],
  loisirs:     [...COMMUNS, "commandes", "annonces", "entreprises", "calendrier", "clients"],
  pieces:      [...COMMUNS, "commandes", "annonces", "entreprises", "clients"],
  exportateur: [...COMMUNS, "commandes", "annonces", "entreprises"],
};

// Libellés propres à un métier, quand le compte n'en a QU'UN (sinon les
// libellés génériques restent : « Annonces » couvre flotte et activités).
export const LIBELLES_PAR_METIER = {
  loueur:      { commandes: "Réservations clients", annonces: "Ma flotte" },
  vendeur:     { opportunites: "Demandes d'essai", annonces: "Mes véhicules" },
  chauffeur:   { commandes: "Missions", annonces: "Mes profils chauffeur", calendrier: "Disponibilités" },
  loisirs:     { commandes: "Réservations clients", annonces: "Mes activités", calendrier: "Créneaux" },
  pieces:      { annonces: "Mon catalogue" },
  exportateur: { annonces: "Annonces export" },
};

export function ongletsDuPartenaire(user) {
  const metiers = secteursDuPartenaire(user).filter((m) => ONGLETS_PAR_METIER[m]);
  if (metiers.length === 0) return { visibles: new Set(TOUS_LES_ONGLETS), libelles: {}, chauffeurSeul: false };
  const visibles = new Set(metiers.flatMap((m) => ONGLETS_PAR_METIER[m]));
  const seul = metiers.length === 1 ? metiers[0] : null;
  return { visibles, libelles: seul ? LIBELLES_PAR_METIER[seul] : {}, chauffeurSeul: seul === "chauffeur" };
}
