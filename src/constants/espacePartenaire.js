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
// Le groupe « Outils Pro » (plus bas) a sa propre liste : ONGLETS_OUTILS_PRO.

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
  if (metiers.length === 0) return { visibles: new Set(TOUS_LES_ONGLETS), libelles: {}, chauffeurSeul: false, metier: null };
  const visibles = new Set(metiers.flatMap((m) => ONGLETS_PAR_METIER[m]));
  const seul = metiers.length === 1 ? metiers[0] : null;
  // `metier` : clé de traduction des libellés propres au métier (tb.om.<metier>.<onglet>).
  return { visibles, libelles: seul ? LIBELLES_PAR_METIER[seul] : {}, chauffeurSeul: seul === "chauffeur", metier: seul };
}

// ── Groupe « Outils Pro » de Mon espace (exploitant, 01/01/2027) ─────────────
// UN SEUL espace partenaire : les anciennes pages « Ma flotte » (/partner-pms)
// et « Outils Pro » (/vendor/pro) deviennent des onglets de Mon espace, après
// une séparation dans la barre. Chaque outil garde son verrou de formule et
// montre ce qu'il contient. `metiers` absent = tous les métiers (un chauffeur
// n'a ni prospects/devis ni API de stock).
const METIERS_COMMERCE = ["loueur", "vendeur", "exportateur", "loisirs", "pieces"];
export const OUTILS_PRO = [
  { id: "prospects",    metiers: METIERS_COMMERCE },
  { id: "vitrine" },
  { id: "statistiques" },
  { id: "equipe" },
  { id: "api",          metiers: METIERS_COMMERCE },
  { id: "assistance" },
];
export const ONGLETS_OUTILS_PRO = OUTILS_PRO.map((o) => o.id);

export function outilsProDuPartenaire(user) {
  const metiers = secteursDuPartenaire(user);
  const liste = metiers.length === 0 ? OUTILS_PRO : OUTILS_PRO.filter((o) => !o.metiers || o.metiers.some((m) => metiers.includes(m)));
  return liste.map((o) => o.id);
}

// Anciennes adresses → onglet de Mon espace (liens déjà envoyés par e-mail,
// notification ou favori : aucun ne doit casser).
// /vendor/pro?onglet=…
const ONGLET_PRO_VERS = { stats: "statistiques", equipe: "equipe", api: "api", support: "assistance", outils: "prospects" };
// /partner-pms?section=…
const SECTION_PMS_VERS = {
  leads: "prospects", quotes: "prospects&vue=devis", analytics: "prospects&vue=resume",
  showroom: "vitrine", performance: "statistiques", home: "statistiques",
  company: "entreprises", fleet: "annonces",
};

export function lienDepuisEspacePro(search = "") {
  const p = new URLSearchParams(search);
  const tab = ONGLET_PRO_VERS[p.get("onglet")] || "statistiques";
  const ticket = p.get("ticket");
  return `/vendor/dashboard?tab=${tab}${ticket ? `&ticket=${encodeURIComponent(ticket)}` : ""}`;
}

export function lienDepuisMaFlotte(search = "") {
  const p = new URLSearchParams(search);
  // L'accord Fondateur vit dans Mon compte, à côté de la formule.
  if (p.get("section") === "onboarding") return "/profile?onglet=formule";
  const lead = p.get("lead");
  if (lead) return `/vendor/dashboard?tab=prospects&lead=${encodeURIComponent(lead)}`;
  return `/vendor/dashboard?tab=${SECTION_PMS_VERS[p.get("section")] || "statistiques"}`;
}

// ── Adresses lisibles et anciens liens (lot E, 2026-12-10) ─────────────────
// Voir src/components/RedirectionEspace.jsx.
export const REDIRECTIONS_ESPACE = {
  "/espace": "/vendor/dashboard",
  "/espace/dossier": "/vendor/dossier",
  "/vendor-dashboard": "/vendor/dashboard",
};

// Page de publication selon le métier (2026-12-10) : un chauffeur publie son
// profil, un prestataire de loisirs une activité, un vendeur de pièces une
// pièce ; les autres (location, vente, plusieurs métiers) l'assistant d'annonce.
export function lienPublication(user) {
  const s = [...new Set([user?.partnerActivity || user?.activity, ...(user?.partnerActivities || [])].filter(Boolean))];
  const seul = (m) => s.length > 0 && s.every((x) => x === m);
  if (seul("chauffeur")) return "/vendor?type=chauffeur";
  if (seul("loisirs")) return "/vendor/submit-activity";
  if (seul("pieces")) return "/vendor/submit-part";
  // Exportateur : ses annonces export se publient dans son espace export.
  if (seul("exportateur")) return "/importer-dashboard";
  return "/vendor";
}
