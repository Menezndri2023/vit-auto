// Villes proposées dans les formulaires partenaires (lot D, 2026-12-11).
//
// Test réel de l'exploitant : un chauffeur avait saisi sa ville et ses zones
// en texte libre — orthographes multiples, zone « Aéroport » sans ville,
// rapprochement impossible avec la recherche du client. On propose une liste
// par pays (Maroc d'abord) ; « Autre » reste possible pour une localité absente.
import { CITIES_CI } from "../data/autocomplete";

export const VILLES_PAR_PAYS = {
  MA: [
    "Casablanca", "Rabat", "Marrakech", "Tanger", "Fès", "Agadir", "Meknès", "Oujda",
    "Kénitra", "Tétouan", "Salé", "Mohammédia", "El Jadida", "Essaouira", "Ouarzazate",
    "Nador", "Béni Mellal", "Safi", "Laâyoune", "Dakhla", "Ifrane", "Chefchaouen",
    "Al Hoceïma", "Errachidia", "Taroudant", "Settat", "Khouribga", "Larache", "Tiznit", "Guelmim",
  ],
  FR: [
    "Paris", "Marseille", "Lyon", "Toulouse", "Nice", "Nantes", "Montpellier", "Strasbourg",
    "Bordeaux", "Lille", "Rennes", "Reims", "Toulon", "Grenoble", "Dijon", "Angers",
    "Cannes", "Antibes", "Aix-en-Provence", "Perpignan",
  ],
  CI: CITIES_CI,
  SN: ["Dakar", "Thiès", "Saint-Louis", "Touba", "Kaolack", "Ziguinchor", "Mbour", "Saly", "Rufisque", "Diourbel"],
};

/** Villes du pays (code ISO), Maroc par défaut. */
export function villesDuPays(pays) {
  return VILLES_PAR_PAYS[String(pays || "").toUpperCase()] || VILLES_PAR_PAYS.MA;
}

/**
 * Zones proposées à un chauffeur basé à `ville` : l'aéroport de sa ville en
 * tête (le cas qui coûtait cher), puis les autres villes du pays.
 */
export function zonesProposees(ville, pays) {
  const villes = villesDuPays(pays);
  const base = ville ? [`Aéroport de ${ville}`] : [];
  return [...base, ...villes.filter((v) => v !== ville)];
}
