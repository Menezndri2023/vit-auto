// Page de suivi unique d'une réservation (exploitant, 22/12/2026 — lot 3b) :
// une même frise pour tous les services, lue depuis la réservation en base.
// Fonctions pures, testées à part (suiviReservation.test.js).

// Délai laissé au partenaire pour répondre : règle serveur
// (server/utils/partnerResponseReminders.js, DELAI_REPONSE_MS = 2 h).
export const DELAI_REPONSE_HEURES = 2;

const TROISIEME_ETAPE = {
  location: "Véhicule remis",
  essai: "Essai",
  leasing: "Dossier en cours",
  chauffeur: "Mission en cours",
  activite: "Le jour J",
  piece: "En livraison",
};

const QUATRIEME_ETAPE = { piece: "Livrée", essai: "Terminé" };

export const LIBELLE_SERVICE = {
  location: "Location",
  essai: "Demande d'essai",
  leasing: "Demande de financement",
  chauffeur: "Mission chauffeur",
  activite: "Activité",
  piece: "Commande de pièce",
};

/** Les 4 étapes de la frise, selon le service. */
export function etapesSuivi(type) {
  return [
    { id: 1, label: "Envoyée" },
    { id: 2, label: "Acceptée" },
    { id: 3, label: TROISIEME_ETAPE[type] || "En cours" },
    { id: 4, label: QUATRIEME_ETAPE[type] || "Terminée" },
  ];
}

const EN_COURS = new Set([
  "in_progress", "client_arrived", "client_absent", "driver_arrived",
  "transaction_concluded", "transaction_not_concluded", "waiting_client_validation",
]);
const ACCEPTEE = new Set(["confirmed", "preparing", "ready"]);

/**
 * Où en est la réservation : étape atteinte (1 à 4), ou issue particulière
 * (annulée, litige), et le message « ce qui se passe maintenant ».
 */
export function etatSuivi(b) {
  const statut = b?.status || "pending";
  const type = b?.type;
  const partenaire = type === "piece" ? "le vendeur" : type === "chauffeur" ? "le chauffeur" : "le partenaire";

  if (statut === "cancelled" || statut === "rejected") {
    let message;
    if (b.cancelReasonCode === "partner_no_response") {
      message = `Votre demande a été annulée : ${partenaire} n'a pas répondu dans les ${DELAI_REPONSE_HEURES} heures. Rien ne vous est dû.`;
    } else if (b.cancelledBy === "client") {
      message = "Vous avez annulé cette demande.";
    } else if (b.cancelledBy === "partenaire" || statut === "rejected") {
      message = `${majuscule(partenaire)} n'a pas pu donner suite à votre demande.`;
    } else {
      message = "Cette demande a été annulée.";
    }
    return { issue: "annulee", etape: 1, titre: "Demande annulée", message };
  }
  if (statut === "disputed") {
    return { issue: "litige", etape: 3, titre: "Litige en cours", message: "Un litige est ouvert sur cette réservation : le support VIT AUTO suit le dossier et revient vers vous." };
  }
  if (statut === "completed") {
    return { etape: 4, titre: type === "piece" ? "Commande livrée" : "Terminée", message: "C'est terminé. Vous pouvez laisser un avis depuis votre tableau de bord." };
  }
  if (statut === "waiting_client_validation") {
    return { etape: 3, titre: "À confirmer de votre côté", message: `${majuscule(partenaire)} a clôturé. Confirmez que tout s'est bien passé depuis votre tableau de bord.` };
  }
  if (EN_COURS.has(statut)) {
    return { etape: 3, titre: TROISIEME_ETAPE[type] || "En cours", message: "C'est en cours. Les actions utiles (arrivée, clôture, prolongation) sont dans votre tableau de bord." };
  }
  if (ACCEPTEE.has(statut)) {
    return { etape: 2, titre: "Demande acceptée", message: `${majuscule(partenaire)} a accepté votre demande. Ses coordonnées sont affichées ci-dessous.` };
  }
  return {
    etape: 1,
    titre: "En attente de réponse",
    message: `Votre demande a été transmise à ${partenaire}, qui répond sous ${DELAI_REPONSE_HEURES} heures. Sans réponse dans ce délai, elle est annulée automatiquement et vous êtes prévenu.`,
  };
}

function majuscule(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Titre lisible de ce qui est réservé. */
export function titreSuivi(b) {
  const v = b?.vehicle;
  if (v && typeof v === "object") return v.title || [v.marque, v.modele].filter(Boolean).join(" ") || "Véhicule";
  const d = b?.driver;
  if (d && typeof d === "object") return `${d.firstName || ""} ${d.lastName || ""}`.trim() || "Chauffeur";
  if (b?.activity && typeof b.activity === "object") return b.activity.title || "Activité";
  if (b?.part && typeof b.part === "object") return b.part.title || "Pièce";
  return LIBELLE_SERVICE[b?.type] || "Réservation";
}

/** Date(s) concernées, au format court. */
export function quandSuivi(b) {
  const f = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null);
  if (b?.location?.startDate) return [f(b.location.startDate), f(b.location.endDate)].filter(Boolean).join(" → ");
  if (b?.essai?.preferredDate) return [f(b.essai.preferredDate), b.essai.preferredTime].filter(Boolean).join(" à ");
  // Chauffeur et activité : date ET heure dans le même champ (heure locale de l'appareil).
  const fh = (d) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  if (b?.chauffeur?.date) return fh(b.chauffeur.date);
  if (b?.activite?.date) return fh(b.activite.date);
  return null;
}
