// ═══════════════════════════════════════════════════════════════════════════
// PARCOURS D'UNE MISSION CHAUFFEUR — source unique (2026-12-10)
//
// Copie conforme : server/constants/parcoursChauffeur.js (pas de dossier partagé
// entre server/ et src/ ; src/test/parcoursChauffeur.test.js vérifie que les
// deux copies sont identiques).
//
// Test réel de l'exploitant (VIT-CHAUFF-2026-000004) : trois vocabulaires pour
// la même mission. Le chauffeur lisait « preparing » comme « en route vers le
// client », le client recevait « Le partenaire prépare votre véhicule », et la
// carte GPS ne s'ouvrait qu'à « in_progress », quand le client était déjà à
// bord. Ici, chaque statut a UN sens, le même pour le client, le chauffeur et
// la carte. Les statuts eux-mêmes ne changent pas (aucune donnée à migrer,
// aucune règle financière touchée).
// ═══════════════════════════════════════════════════════════════════════════

export const ETAPES_CHAUFFEUR = [
  { cle: "demandee",   statut: "pending",                   client: "Demande envoyée",      chauffeur: "Nouvelle demande",
    descClient: "Le chauffeur a reçu votre demande et va y répondre." },
  { cle: "acceptee",   statut: "confirmed",                 client: "Mission acceptée",     chauffeur: "Mission acceptée",
    descClient: "Votre chauffeur a accepté la mission." },
  { cle: "en_route",   statut: "preparing",                 client: "Chauffeur en route",   chauffeur: "En route vers le client",
    descClient: "Votre chauffeur se rend au point de prise en charge : suivez-le sur la carte." },
  { cle: "a_bord",     statut: "in_progress",               client: "Mission en cours",     chauffeur: "Client à bord",
    descClient: "Vous êtes pris en charge. Bon trajet !" },
  { cle: "arrivee",    statut: "client_arrived",            client: "Destination atteinte", chauffeur: "Destination atteinte",
    descClient: "Le trajet est terminé." },
  { cle: "validation", statut: "waiting_client_validation", client: "Validation",           chauffeur: "Validation du client",
    descClient: "Confirmez la fin de mission et le montant enregistré." },
  { cle: "terminee",   statut: "completed",                 client: "Mission terminée",     chauffeur: "Mission terminée",
    descClient: "Merci ! Laissez un avis sur votre chauffeur." },
];

// Statuts hors liste ramenés sur une étape (anciennes missions, autres chemins).
export const RANG_STATUT_CHAUFFEUR = {
  pending: 0, confirmed: 1, preparing: 2, ready: 2, in_progress: 3, driver_arrived: 3,
  client_arrived: 4, client_absent: 4, transaction_concluded: 4, transaction_not_concluded: 4,
  waiting_client_validation: 5, completed: 6,
};

// Le chauffeur partage sa position pendant le trajet vers le client, et
// seulement là : à bord, le client n'a plus rien à suivre.
export const STATUT_EN_ROUTE_CHAUFFEUR = "preparing";

// Garde-fous horaires : partir chercher le client au plus tôt 3 h avant
// l'heure de prise en charge ; démarrer la mission au plus tôt 1 h avant.
// (La mission de test avait « démarré » la veille, 23 h en avance.)
export const AVANCE_MAX_MS = {
  preparing:   3 * 60 * 60 * 1000,
  in_progress: 1 * 60 * 60 * 1000,
};

/**
 * Le passage au statut `statut` est-il trop tôt pour une mission prévue à
 * `debut` ? Renvoie null si c'est permis, sinon la date à partir de laquelle
 * il le sera.
 */
export function tropTot(statut, debut, maintenant = Date.now()) {
  const avance = AVANCE_MAX_MS[statut];
  const t = debut ? new Date(debut).getTime() : NaN;
  if (!avance || Number.isNaN(t)) return null;
  const des = t - avance;
  return maintenant < des ? new Date(des) : null;
}

// Messages au client à chaque étape (application, e-mail, WhatsApp).
export const NOTIFS_CLIENT_CHAUFFEUR = {
  confirmed:      { titre: "✅ Mission acceptée",              msg: (ref) => `Votre chauffeur a accepté la mission ${ref}. Vous serez prévenu quand il partira vous chercher.` },
  preparing:      { titre: "🚗 Votre chauffeur est en route",  msg: (ref) => `Votre chauffeur se rend au point de prise en charge (${ref}). Suivez-le en direct dans votre espace.` },
  in_progress:    { titre: "🧑‍✈️ Mission en cours",            msg: (ref) => `Votre chauffeur a démarré la mission ${ref}. Bon trajet !` },
  client_arrived: { titre: "📍 Destination atteinte",          msg: (ref) => `Le chauffeur a signalé la fin du trajet (${ref}).` },
};

// Zone « aéroport » (lot D, 2026-12-11) : la destination devient obligatoire
// et le transfert à prix fixe est suggéré au client.
export function estZoneAeroport(nom) {
  return /a[ée]roport|airport|مطار/i.test(String(nom || ""));
}

// Destination exigée pour un transfert ou une zone aéroport.
export function destinationRequise(unite, zone) {
  return unite === "transfert" || estZoneAeroport(zone);
}
