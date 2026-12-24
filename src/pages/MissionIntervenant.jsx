import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarDays, Check, ChevronRight, MapPin, Navigation, Radio, Square, Users, Luggage, Plane } from "lucide-react";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { getCurrentPosition, messageErreurPosition } from "../utils/geo";
import { libelleDureeChauffeur } from "../constants/chauffeur";
import styles from "./MissionIntervenant.module.css";

// ════════════════════════════════════════════════════════════════════════════
// LIEN DE MISSION — URL : /mission/:jeton (lot « Intervenants », 24/12/2026)
//
// Le chauffeur salarié d'une société n'a pas de compte : le gérant lui envoie
// ce lien (WhatsApp ou SMS, depuis son téléphone). La page montre la course,
// UN bouton pour l'étape suivante (mêmes gardes horaires que le tableau de
// bord), l'itinéraire, et partage la position pendant le trajet vers le
// client. Ni téléphone ni montant du client : le gérant reste l'interlocuteur.
// ════════════════════════════════════════════════════════════════════════════

const itineraire = (lieu, pos) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pos ? `${pos.lat},${pos.lng}` : lieu)}`;
const fmtQuand = (d) => (d ? new Date(d).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "Date à préciser");
const fmtCourt = (d) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default function MissionIntervenant() {
  const { jeton } = useParams();
  const [mission, setMission] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [partage, setPartage] = useState(false);
  const [infoGps, setInfoGps] = useState(null);
  const minuteur = useRef(null);

  // Jamais indexé : l'adresse porte un jeton secret.
  useDocumentMeta({ title: "Ma mission", description: "Mission chauffeur VIT AUTO.", robots: "noindex, nofollow" });

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Lien de mission invalide ou expiré."); setMission(null); return; }
      setMission(d); setErreur(null);
    } catch { setErreur("Réseau indisponible : la mission se recharge dès le retour de la connexion."); }
  }, [jeton]);

  useEffect(() => { charger(); }, [charger]);
  useEffect(() => {
    const t = setInterval(charger, 60000);
    return () => clearInterval(t);
  }, [charger]);

  const envoyerPosition = useCallback(() => {
    getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords || pos;
        try {
          const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/position`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat, lng, precision: accuracy }),
          });
          if (!r.ok) { const d = await r.json().catch(() => ({})); setInfoGps(d.message || "Position non transmise."); setPartage(false); }
          else setInfoGps(null);
        } catch { setInfoGps("Réseau indisponible : la position sera renvoyée dès le retour de la connexion."); }
      },
      (err) => { setInfoGps(messageErreurPosition(err)); setPartage(false); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }, [jeton]);

  // En route vers le client : le partage démarre de lui-même.
  useEffect(() => {
    if (mission?.enRoute) setPartage(true);
    if (mission && !mission.enRoute) setPartage(false);
  }, [mission]);

  useEffect(() => {
    if (!partage) return undefined;
    envoyerPosition();
    minuteur.current = setInterval(envoyerPosition, 20000);
    return () => clearInterval(minuteur.current);
  }, [partage, envoyerPosition]);

  const arreterPartage = async () => {
    setPartage(false);
    await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/position`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ arret: true }),
    }).catch(() => {});
  };

  const avancer = async () => {
    if (!mission?.action) return;
    setEnvoi(true);
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/etape`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ statut: mission.action.statut }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErreur(d.message || "Étape refusée.");
      await charger();
    } catch { setErreur("Réseau indisponible : réessayez une fois la connexion revenue."); }
    finally { setEnvoi(false); }
  };

  if (!mission) {
    return (
      <main className={styles.page}>
        <section className={styles.carte}>
          <h1 className={styles.titre}>Ma mission</h1>
          <p className={erreur ? styles.erreur : styles.note} role="status">{erreur || "Chargement de la mission…"}</p>
          {erreur && <p className={styles.note}>Demandez un nouveau lien à votre responsable.</p>}
        </section>
      </main>
    );
  }

  const m = mission;
  const versClient = !["in_progress", "client_arrived", "driver_arrived", "waiting_client_validation", "completed"].includes(m.statut);
  const cap = versClient ? m.lieuDepart : m.destination;
  const attente = m.action?.disponibleA ? new Date(m.action.disponibleA) : null;

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>Mission {m.reference || ""}</p>
        <h1 className={styles.titre}>Bonjour {m.chauffeur?.split(" ")[0] || ""}</h1>
        {m.annulee && <p className={styles.erreur} role="status">Cette mission a été annulée. Rien à faire de plus.</p>}
        {m.terminee && <p className={styles.succes} role="status">Mission terminée. Merci !</p>}

        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><strong>{fmtQuand(m.date)}</strong></div>
        <div className={styles.ligne}><span>{libelleDureeChauffeur(m.duree || {})}</span>{m.client && <span>· Client : {m.client}</span>}</div>
        {(m.lieuDepart || m.destination) && (
          <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{m.lieuDepart || "Départ à préciser"}{m.destination ? ` → ${m.destination}` : ""}</span></div>
        )}
        <div className={styles.details}>
          {m.passagers != null && <span><Users size={16} aria-hidden="true" /> {m.passagers} passager(s)</span>}
          {m.bagages != null && <span><Luggage size={16} aria-hidden="true" /> {m.bagages} bagage(s)</span>}
          {m.numeroVol && <span><Plane size={16} aria-hidden="true" /> Vol {m.numeroVol}</span>}
        </div>
        {m.notes && <p className={styles.note}>Précisions du client : {m.notes}</p>}
        {m.vehicule && <p className={styles.note}>Véhicule : {m.vehicule}</p>}

        {m.action && (
          <>
            <button type="button" className={styles.action} disabled={envoi || !!attente} onClick={avancer}>
              {m.action.libelle} <ChevronRight size={20} aria-hidden="true" />
            </button>
            {attente && <p className={styles.note} role="note">Disponible à partir du {fmtCourt(attente)}.</p>}
          </>
        )}
        {!m.action && !m.annulee && !m.terminee && (
          <p className={styles.note}>Le client confirme la fin de la mission depuis son espace.</p>
        )}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}

        {cap && !m.annulee && !m.terminee && (
          <a className={styles.secondaire} href={itineraire(cap, versClient ? m.lieuDepartPosition : null)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> Itinéraire {versClient ? "vers le client" : "vers la destination"}
          </a>
        )}

        {m.enRoute && (
          <div className={styles.gps}>
            {partage ? (
              <>
                <p className={styles.succes}><Radio size={16} aria-hidden="true" /> Position partagée avec le client pendant le trajet.</p>
                <button type="button" className={styles.secondaire} onClick={arreterPartage}><Square size={16} aria-hidden="true" /> Arrêter le partage</button>
              </>
            ) : (
              <button type="button" className={styles.secondaire} onClick={() => setPartage(true)}><Radio size={16} aria-hidden="true" /> Partager ma position</button>
            )}
            {infoGps && <p className={styles.erreur} role="status">{infoGps}</p>}
          </div>
        )}
      </section>

      <section className={styles.carte} aria-labelledby="etapes-titre">
        <h2 id="etapes-titre" className={styles.sousTitre}>Étapes</h2>
        <ol className={styles.etapes}>
          {m.etapes.map((e) => (
            <li key={e.cle} className={e.faite ? styles.faite : e.courante ? styles.courante : undefined}>
              {e.faite ? <Check size={16} aria-hidden="true" /> : <span className={styles.puce} aria-hidden="true" />} {e.libelle}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
