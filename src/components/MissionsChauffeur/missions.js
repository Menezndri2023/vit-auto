// Calculs de l'écran « Mes missions » (MissionsChauffeur.jsx), testés à part.
import { ETAPES_CHAUFFEUR, tropTot } from "../../constants/parcoursChauffeur";

const STATUTS_SUIVIS = ["pending", "confirmed", "preparing", "in_progress", "client_arrived", "waiting_client_validation"];
const EN_COURS = ["preparing", "in_progress", "client_arrived"];

export const libelle = (statut) => ETAPES_CHAUFFEUR.find((e) => e.statut === statut)?.chauffeur || statut;
export const debutDe = (o) => o?.chauffeur?.date || o?.startDate || null;

// « dans 2 h 15 », « dans 3 j », « depuis 20 min »
export function tempsRestant(debut, maintenant = Date.now()) {
  if (!debut) return "";
  const ms = new Date(debut).getTime() - maintenant;
  const abs = Math.abs(ms);
  const min = Math.round(abs / 60000);
  let txt;
  if (min < 60) txt = `${min} min`;
  else if (min < 48 * 60) { const h = Math.floor(min / 60); const m = min % 60; txt = m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; }
  else txt = `${Math.round(min / 1440)} j`;
  return ms >= 0 ? `dans ${txt}` : `depuis ${txt}`;
}

// Missions à afficher : celles en cours d'abord, puis par heure de prise en charge.
export function missionsAffichees(orders = []) {
  return orders
    .filter((o) => o?.type === "chauffeur" && STATUTS_SUIVIS.includes(o.status))
    .sort((a, b) => (EN_COURS.includes(b.status) - EN_COURS.includes(a.status))
      || (new Date(debutDe(a) || 0) - new Date(debutDe(b) || 0)));
}

// Action principale selon l'étape — même parcours que le serveur.
export function actionMission(o, maintenant = Date.now()) {
  const debut = debutDe(o);
  switch (o.status) {
    case "pending":   return { type: "accepter", label: "Accepter la mission" };
    case "confirmed": return { type: "statut", cible: "preparing", label: "Je pars chercher le client", attente: tropTot("preparing", debut, maintenant) };
    case "preparing": return { type: "statut", cible: "in_progress", label: "Client à bord — démarrer la mission", attente: tropTot("in_progress", debut, maintenant) };
    case "in_progress":
    case "client_arrived": return { type: "ouvrir", label: "Terminer la mission" };
    case "waiting_client_validation": return { type: "info", label: "En attente de la confirmation du client" };
    default: return null;
  }
}

