import { CalendarDays, Clock, MapPin, MessageCircle, Navigation, ChevronRight } from "lucide-react";
import { actionMission, debutDe, libelle, missionsAffichees, tempsRestant } from "./missions";
import { libelleDureeChauffeur } from "../../constants/chauffeur";
import styles from "./MissionsChauffeur.module.css";
import { useI18n } from "../../context/I18nContext";
import { libelleOu, localeDe, pluriel } from "../../utils/localeLangue";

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
const fmtQuand = (d, t, lang) => (d ? new Date(d).toLocaleString(localeDe(lang), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : t("mch.dateAPreciser"));

// Durée de la mission dans la langue de la page ; en français, le libellé
// d'origine (constants/chauffeur).
function dureeTraduite(c, t, lang) {
  if (lang === "fr" || !c) return libelleDureeChauffeur(c);
  const n = Number(c.quantite) || 0;
  if (c.unite === "journee" && n) return pluriel(t, "mch.dur.jours", n);
  if (c.unite === "mois" && n) return t("mch.dur.mois", { n });
  if (c.unite === "demi_journee" && n) return pluriel(t, "mch.dur.demi", n);
  if (c.unite === "transfert" && n) return n > 1 ? t("mch.dur.ar") : t("mch.dur.simple");
  if (c.heures) return t("mch.dur.heures", { n: c.heures });
  return "—";
}

// « dans 2 h » / « depuis 5 min » : la durée chiffrée de tempsRestant, la
// tournure dans la langue.
function restantTraduit(debut, maintenant, t) {
  const fr = tempsRestant(debut, maintenant);
  const m = /^(dans|depuis) (.+)$/.exec(fr);
  if (!m) return fr;
  const jours = /^(\d+) j$/.exec(m[2]);
  const duree = jours ? pluriel(t, "mch.dur.jours", Number(jours[1])) : m[2];
  return t(m[1] === "dans" ? "mch.dans" : "mch.depuis", { d: duree });
}

function Carte({ o, principale, maintenant, onAccepter, onStatut, onOuvrir, onDiscuter }) {
  const { t, lang } = useI18n();
  const action = actionMission(o, maintenant);
  const libelleAction = action ? libelleOu(t, `mch.act.${o.status}`, action.label) : "";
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
        <span className={styles.statut} data-statut={o.status}>{libelleOu(t, `mch.st.${o.status}`, libelle(o.status))}</span>
        <span className={styles.ref}>{o.reference || ""}</span>
      </header>

      <div className={styles.quand}>
        <CalendarDays size={16} aria-hidden="true" />
        <strong>{fmtQuand(debut, t, lang)}</strong>
        {debut && <span className={styles.restant}><Clock size={14} aria-hidden="true" /> {restantTraduit(debut, maintenant, t)}</span>}
      </div>
      <div className={styles.ligne}><span>{dureeTraduite(c, t, lang)}</span>{client && <span>{t("mch.client", { nom: client })}</span>}</div>
      {(c.lieuDepart || c.destination) && (
        <div className={styles.trajet}>
          <MapPin size={16} aria-hidden="true" />
          <span>{c.lieuDepart || t("mch.departAPreciser")}{c.destination ? ` → ${c.destination}` : ""}</span>
        </div>
      )}
      {c.notes && <p className={styles.ligne}>{t("mch.precisions", { notes: c.notes })}</p>}

      {action && action.type !== "info" && (
        <>
          <button type="button" className={styles.action} disabled={!!action.attente} onClick={agir}>
            {libelleAction} <ChevronRight size={18} aria-hidden="true" />
          </button>
          {action.attente && (
            <p className={styles.note} role="note">
              {t("mch.disponible", { date: action.attente.toLocaleString(localeDe(lang), { dateStyle: "short", timeStyle: "short" }) })}
            </p>
          )}
        </>
      )}
      {action?.type === "info" && <p className={styles.note}>{libelleAction}.</p>}

      <div className={styles.secondaires}>
        {cap && o.status !== "pending" && (
          <a className={styles.secondaire} href={itineraire(cap)} target="_blank" rel="noopener noreferrer">
            <Navigation size={16} aria-hidden="true" /> {t("mch.itineraire")}
          </a>
        )}
        {o.status !== "pending" && (
          <button type="button" className={styles.secondaire} onClick={() => onDiscuter?.(o.id)}>
            <MessageCircle size={16} aria-hidden="true" /> {t("mch.ecrire")}
          </button>
        )}
        <button type="button" className={styles.secondaire} onClick={() => onOuvrir?.(o.id)}>
          {o.status === "pending" ? t("mch.voirRefuser") : t("mch.details")}
        </button>
      </div>
    </article>
  );
}

export default function MissionsChauffeur({ orders, maintenant = Date.now(), onAccepter, onStatut, onOuvrir, onDiscuter, max = 4 }) {
  const { t } = useI18n();
  const missions = missionsAffichees(orders);
  if (missions.length === 0) return null;
  const [premiere, ...suite] = missions;
  const props = { maintenant, onAccepter, onStatut, onOuvrir, onDiscuter };
  return (
    <section className={styles.bloc} aria-labelledby="missions-chauffeur-titre">
      <h2 id="missions-chauffeur-titre" className={styles.titre}>{t("mch.titre")}</h2>
      <Carte o={premiere} principale {...props} />
      {suite.length > 0 && (
        <>
          <h3 className={styles.sousTitre}>{t("mch.ensuite")}</h3>
          <div className={styles.liste}>
            {suite.slice(0, max).map((o) => <Carte key={o.id} o={o} {...props} />)}
          </div>
          {suite.length > max && <p className={styles.note}>{t("mch.autres", { n: suite.length - max })}</p>}
        </>
      )}
    </section>
  );
}
