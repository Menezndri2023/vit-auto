import { CalendarDays, Clock, MapPin, MessageCircle, Navigation, ChevronRight } from "lucide-react";
import { actionMission, debutDe, libelle, missionsAffichees, tempsRestant } from "./missions";
import { libelleDureeChauffeur } from "../../constants/chauffeur";
import styles from "./MissionsChauffeur.module.css";

// ══════════════════════════════════════════════════════════════════════════════
// « MES MISSIONS » — l'outil du chauffeur au quotidien (2026-12-10)
//
// Test réel de l'exploitant : le chauffeur devait ouvrir la commande, chercher
// le bon bouton au milieu des blocs communs à tous les métiers, et ne savait
// pas quand partir. Ici : la prochaine mission en grand, l'heure et le temps
// restant, le lieu, UN bouton pour l'étape suivante (mêmes gardes horaires que
// le serveur), l'itinéraire, et la discussion avec le client — sans jamais
// exposer son téléphone (contact par la messagerie de la plateforme).
// ══════════════════════════════════════════════════════════════════════════════

const itineraire = (lieu) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lieu)}`;
const fmtQuand = (d) => (d ? new Date(d).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Date à préciser");

function Carte({ o, principale, maintenant, onAccepter, onStatut, onOuvrir, onDiscuter }) {
  const action = actionMission(o, maintenant);
  const debut = debutDe(o);
  const c = o.chauffeur || {};
  // Avant la prise en charge, on va vers le client ; à bord, vers la destination.
  const cap = ["in_progress", "client_arrived"].includes(o.status) ? c.destination : c.lieuDepart;
  const client = [o.clientInfo?.firstName || o.firstName, (o.clientInfo?.lastName || o.lastName || "").slice(0, 1)].filter(Boolean).join(" ");

  const agir = () => {
    if (!action) return;
    if (action.type === "accepter") onAccepter?.(o.id);
    else if (action.type === "statut") onStatut?.(o, action.cible);
    else onOuvrir?.(o.id);
  };

  return (
    <article className={principale ? styles.principale : styles.carte} data-mission={o.id}>
      <header className={styles.entete}>
        <span className={styles.statut} data-statut={o.status}>{libelle(o.status)}</span>
        <span className={styles.ref}>{o.reference || ""}</span>
      </header>

      <div className={styles.quand}>
        <CalendarDays size={16} aria-hidden="true" />
        <strong>{fmtQuand(debut)}</strong>
        {debut && <span className={styles.restant}><Clock size={14} aria-hidden="true" /> {tempsRestant(debut, maintenant)}</span>}
      </div>
      <div className={styles.ligne}><span>{libelleDureeChauffeur(c)}</span>{client && <span>· Client : {client}</span>}</div>
      {(c.lieuDepart || c.destination) && (
        <div className={styles.trajet}>
          <MapPin size={16} aria-hidden="true" />
          <span>{c.lieuDepart || "Départ à préciser"}{c.destination ? ` → ${c.destination}` : ""}</span>
        </div>
      )}
      {c.notes && <p className={styles.ligne}>Précisions du client : {c.notes}</p>}

      {action && action.type !== "info" && (
        <>
          <button type="button" className={styles.action} disabled={!!action.attente} onClick={agir}>
            {action.label} <ChevronRight size={18} aria-hidden="true" />
          </button>
          {action.attente && (
            <p className={styles.note} role="note">
              Disponible à partir du {action.attente.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}.
            </p>
          )}
        </>
      )}
      {action?.type === "info" && <p className={styles.note}>{action.label}.</p>}

      <div className={styles.secondaires}>
        {cap && o.status !== "pending" && (
          <a className={styles.secondaire} href={itineraire(cap)} target="_blank" rel="noopener noreferrer">
            <Navigation size={16} aria-hidden="true" /> Itinéraire
          </a>
        )}
        {o.status !== "pending" && (
          <button type="button" className={styles.secondaire} onClick={() => onDiscuter?.(o.id)}>
            <MessageCircle size={16} aria-hidden="true" /> Écrire au client
          </button>
        )}
        <button type="button" className={styles.secondaire} onClick={() => onOuvrir?.(o.id)}>
          {o.status === "pending" ? "Voir ou refuser" : "Détails"}
        </button>
      </div>
    </article>
  );
}

export default function MissionsChauffeur({ orders, maintenant = Date.now(), onAccepter, onStatut, onOuvrir, onDiscuter, max = 4 }) {
  const missions = missionsAffichees(orders);
  if (missions.length === 0) return null;
  const [premiere, ...suite] = missions;
  const props = { maintenant, onAccepter, onStatut, onOuvrir, onDiscuter };
  return (
    <section className={styles.bloc} aria-labelledby="missions-chauffeur-titre">
      <h2 id="missions-chauffeur-titre" className={styles.titre}>Mes missions</h2>
      <Carte o={premiere} principale {...props} />
      {suite.length > 0 && (
        <>
          <h3 className={styles.sousTitre}>Ensuite</h3>
          <div className={styles.liste}>
            {suite.slice(0, max).map((o) => <Carte key={o.id} o={o} {...props} />)}
          </div>
          {suite.length > max && <p className={styles.note}>+ {suite.length - max} autre(s) mission(s) dans l'onglet Commandes.</p>}
        </>
      )}
    </section>
  );
}
