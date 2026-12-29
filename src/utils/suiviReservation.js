// Page de suivi unique d'une réservation (exploitant, 22/12/2026 — lot 3b) :
// une même frise pour tous les services, lue depuis la réservation en base.
// Fonctions pures, testées à part (suiviReservation.test.js).

// Délai laissé au partenaire pour répondre : règle serveur
// (server/utils/partnerResponseReminders.js, DELAI_REPONSE_MS = 2 h).
export const DELAI_REPONSE_HEURES = 2;

// Langue (29/12/2026) : chaque fonction accepte `t` (et `lang` pour les dates) ;
// sans eux, le texte français d'origine, à l'identique.
const remplir = (s, p) => String(s).replace(/\{(\w+)\}/g, (m, c) => (p && p[c] !== undefined ? p[c] : m));
const L = (t, cle, fr, p) => {
  if (!t) return remplir(fr, p);
  const x = t(cle, p);
  return x === cle ? remplir(fr, p) : x;
};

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

/** Libellé du service, dans la langue. */
export const libelleService = (type, t) => (LIBELLE_SERVICE[type] ? L(t, `svr.service.${type}`, LIBELLE_SERVICE[type]) : null);
const troisieme = (type, t) => (TROISIEME_ETAPE[type] ? L(t, `svr.e3.${type}`, TROISIEME_ETAPE[type]) : L(t, "svr.enCours", "En cours"));

/** Les 4 étapes de la frise, selon le service. */
export function etapesSuivi(type, t) {
  return [
    { id: 1, label: L(t, "svr.envoyee", "Envoyée") },
    { id: 2, label: L(t, "svr.acceptee", "Acceptée") },
    { id: 3, label: troisieme(type, t) },
    { id: 4, label: QUATRIEME_ETAPE[type] ? L(t, `svr.e4.${type}`, QUATRIEME_ETAPE[type]) : L(t, "svr.terminee", "Terminée") },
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
export function etatSuivi(b, t) {
  const statut = b?.status || "pending";
  const type = b?.type;
  const qui = type === "piece" ? "vendeur" : type === "chauffeur" ? "chauffeur" : "partenaire";
  const partenaire = L(t, `svr.qui.${qui}`, { vendeur: "le vendeur", chauffeur: "le chauffeur", partenaire: "le partenaire" }[qui]);
  const Partenaire = L(t, `svr.Qui.${qui}`, { vendeur: "Le vendeur", chauffeur: "Le chauffeur", partenaire: "Le partenaire" }[qui]);

  if (statut === "cancelled" || statut === "rejected") {
    let message;
    if (b.cancelReasonCode === "partner_no_response") {
      message = L(t, "svr.m.sansReponse", "Votre demande a été annulée : {qui} n'a pas répondu dans les {h} heures. Rien ne vous est dû.", { qui: partenaire, h: DELAI_REPONSE_HEURES });
    } else if (b.cancelledBy === "client") {
      message = L(t, "svr.m.annuleClient", "Vous avez annulé cette demande.");
    } else if (b.cancelledBy === "partenaire" || statut === "rejected") {
      message = L(t, "svr.m.refus", "{Qui} n'a pas pu donner suite à votre demande.", { Qui: Partenaire });
    } else {
      message = L(t, "svr.m.annulee", "Cette demande a été annulée.");
    }
    return { issue: "annulee", etape: 1, titre: L(t, "svr.t.annulee", "Demande annulée"), message };
  }
  if (statut === "disputed") {
    return { issue: "litige", etape: 3, titre: L(t, "svr.t.litige", "Litige en cours"), message: L(t, "svr.m.litige", "Un litige est ouvert sur cette réservation : le support VIT AUTO suit le dossier et revient vers vous.") };
  }
  if (statut === "completed") {
    return { etape: 4, titre: type === "piece" ? L(t, "svr.t.livree", "Commande livrée") : L(t, "svr.terminee", "Terminée"), message: L(t, "svr.m.termine", "C'est terminé. Vous pouvez laisser un avis depuis votre tableau de bord.") };
  }
  if (statut === "waiting_client_validation") {
    return { etape: 3, titre: L(t, "svr.t.aConfirmer", "À confirmer de votre côté"), message: L(t, "svr.m.aConfirmer", "{Qui} a clôturé. Confirmez que tout s'est bien passé depuis votre tableau de bord.", { Qui: Partenaire }) };
  }
  if (EN_COURS.has(statut)) {
    return { etape: 3, titre: troisieme(type, t), message: L(t, "svr.m.enCours", "C'est en cours. Les actions utiles (arrivée, clôture, prolongation) sont dans votre tableau de bord.") };
  }
  if (ACCEPTEE.has(statut)) {
    return { etape: 2, titre: L(t, "svr.t.acceptee", "Demande acceptée"), message: L(t, "svr.m.acceptee", "{Qui} a accepté votre demande. Ses coordonnées sont affichées ci-dessous.", { Qui: Partenaire }) };
  }
  return {
    etape: 1,
    titre: L(t, "svr.t.attente", "En attente de réponse"),
    message: L(t, "svr.m.attente", "Votre demande a été transmise à {qui}, qui répond sous {h} heures. Sans réponse dans ce délai, elle est annulée automatiquement et vous êtes prévenu.", { qui: partenaire, h: DELAI_REPONSE_HEURES }),
  };
}

/** Titre lisible de ce qui est réservé. */
export function titreSuivi(b, t) {
  const v = b?.vehicle;
  if (v && typeof v === "object") return v.title || [v.marque, v.modele].filter(Boolean).join(" ") || L(t, "svr.vehicule", "Véhicule");
  const d = b?.driver;
  if (d && typeof d === "object") return `${d.firstName || ""} ${d.lastName || ""}`.trim() || L(t, "svr.chauffeur", "Chauffeur");
  if (b?.activity && typeof b.activity === "object") return b.activity.title || L(t, "svr.service.activite", "Activité");
  if (b?.part && typeof b.part === "object") return b.part.title || L(t, "svr.piece", "Pièce");
  return libelleService(b?.type, t) || L(t, "svr.reservation", "Réservation");
}

/** Date(s) concernées, au format court. */
export function quandSuivi(b, t, lang) {
  const loc = !lang || lang === "fr" ? "fr-FR" : lang === "zh" ? "zh-Hans" : lang;
  const f = (d) => (d ? new Date(d).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null);
  if (b?.location?.startDate) return [f(b.location.startDate), f(b.location.endDate)].filter(Boolean).join(" → ");
  if (b?.essai?.preferredDate) return [f(b.essai.preferredDate), b.essai.preferredTime].filter(Boolean).join(L(t, "svr.a", " à "));
  // Chauffeur et activité : date ET heure dans le même champ (heure locale de l'appareil).
  const fh = (d) => new Date(d).toLocaleString(loc, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  if (b?.chauffeur?.date) return fh(b.chauffeur.date);
  if (b?.activite?.date) return fh(b.activite.date);
  return null;
}
