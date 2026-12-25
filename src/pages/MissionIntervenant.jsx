import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarDays, Camera, Car, ClipboardCheck, Check, ChevronRight, Clock, KeyRound, MapPin, Navigation, Package, QrCode, Radio, RefreshCw, Square, Users, Luggage, Plane } from "lucide-react";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { getCurrentPosition, messageErreurPosition } from "../utils/geo";
import { libelleDureeChauffeur } from "../constants/chauffeur";
import { lireDocument } from "../utils/compresserDocument";
import { memoriserSeance } from "../utils/seanceGuide";
import styles from "./MissionIntervenant.module.css";

// ════════════════════════════════════════════════════════════════════════════
// LIEN DE MISSION — URL : /mission/:jeton (lot « Intervenants », 24/12/2026)
//
// Le chauffeur salarié d'une société n'a pas de compte : le gérant lui envoie
// ce lien (WhatsApp ou SMS, depuis son téléphone). La page montre la course,
// UN bouton pour l'étape suivante (mêmes gardes horaires que le tableau de
// bord), l'itinéraire, et partage la position pendant le trajet vers le
// client. Ni téléphone ni montant du client : le gérant reste l'interlocuteur.
//
// Lot Loueur (24/12/2026) : le même lien sert à l'agent qui remet un véhicule
// de location — étape préalable (prêt à l'agence / je pars livrer), remise
// contre le code du client, état des lieux photo si la formule l'inclut.
//
// Lot Loisirs (24/12/2026) : pour une activité, le lien couvre la SÉANCE.
// Le guide voit le point de rendez-vous et la liste des participants ; il
// scanne les billets avec l'appareil photo (la page /billet/:jeton valide au
// nom de la séance gardée sur ce téléphone).
//
// Lot Vendeur (24/12/2026) : pour un essai de véhicule en vente, le lien sert
// au commercial qui reçoit le client. Il voit le rendez-vous (client en
// « Prénom I. », sans téléphone ni e-mail) et envoie son compte rendu.
//
// Lot Pièces (25/12/2026) : pour une commande de pièces livrée localement, le
// lien sert au préparateur ou au livreur — étapes, GPS pendant la livraison,
// remise contre le code du client.
// ════════════════════════════════════════════════════════════════════════════

const itineraire = (lieu, pos) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pos ? `${pos.lat},${pos.lng}` : lieu)}`;
const fmtQuand = (d) => (d ? new Date(d).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "Date à préciser");
// Jour seul : l'heure d'un essai est celle saisie par le vendeur, affichée telle quelle.
const fmtJour = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "Date à préciser");
const fmtCourt = (d) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

const MAX_PHOTO_OCTETS = 1.5 * 1024 * 1024;

// État des lieux photo (départ ou retour) : photos, kilométrage, carburant.
function FormulaireEdl({ valeur, onChange, idBase }) {
  const [info, setInfo] = useState(null);
  const ajouter = async (e) => {
    const fichiers = [...(e.target.files || [])].slice(0, 12 - valeur.photos.length);
    e.target.value = "";
    const lues = [];
    for (const f of fichiers) {
      try {
        const d = await lireDocument(f, { maxOctets: MAX_PHOTO_OCTETS });
        if (d.type !== "pdf") lues.push(d.data);
      } catch (err) { setInfo(err.message); }
    }
    if (lues.length) { setInfo(null); onChange({ ...valeur, photos: [...valeur.photos, ...lues] }); }
  };
  return (
    <div className={styles.edl}>
      <label className={styles.secondaire} htmlFor={`${idBase}-photos`}><Camera size={18} aria-hidden="true" /> Prendre des photos du véhicule ({valeur.photos.length}/12)</label>
      <input id={`${idBase}-photos`} type="file" accept="image/*" capture="environment" multiple onChange={ajouter} className={styles.masque} />
      {valeur.photos.length > 0 && (
        <div className={styles.vignettes}>
          {valeur.photos.map((u, i) => (
            <button key={i} type="button" className={styles.vignette} onClick={() => onChange({ ...valeur, photos: valeur.photos.filter((_, j) => j !== i) })} aria-label={`Retirer la photo ${i + 1}`}>
              <img src={u} alt="" />
            </button>
          ))}
        </div>
      )}
      <div className={styles.champs}>
        <label htmlFor={`${idBase}-km`}>Kilométrage<input id={`${idBase}-km`} type="number" inputMode="numeric" min="0" value={valeur.kilometrage} onChange={(e) => onChange({ ...valeur, kilometrage: e.target.value })} placeholder="Ex : 84 500" /></label>
        <label htmlFor={`${idBase}-carb`}>Carburant (%)<input id={`${idBase}-carb`} type="number" inputMode="numeric" min="0" max="100" value={valeur.carburant} onChange={(e) => onChange({ ...valeur, carburant: e.target.value })} placeholder="Ex : 75" /></label>
      </div>
      {info && <p className={styles.erreur} role="status">{info}</p>}
    </div>
  );
}

const EDL_VIDE = { photos: [], kilometrage: "", carburant: "" };

function VueLocation({ m, jeton, charger, avancer, envoi, erreur, setErreur, blocGps }) {
  const [code, setCode] = useState("");
  const [edl, setEdl] = useState(EDL_VIDE);
  const [occupe, setOccupe] = useState(false);
  const [succes, setSucces] = useState(null);

  const envoyer = async (chemin, corps, ok) => {
    setOccupe(true); setErreur(null); setSucces(null);
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/${chemin}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErreur(d.message || "Action refusée.");
      else { setSucces(ok); setCode(""); setEdl(EDL_VIDE); }
      await charger();
    } catch { setErreur("Réseau indisponible : réessayez une fois la connexion revenue."); }
    finally { setOccupe(false); }
  };

  const remettre = () => envoyer("remise", { code: code.trim(), ...(m.remise?.etatDesLieux ? { etatDesLieux: edl } : {}) }, "Véhicule remis : c'est enregistré. Merci !");
  const retour = () => envoyer("retour", { etatDesLieux: edl }, "État des lieux de retour enregistré. Merci !");
  const livraison = m.mode === "livraison";

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>Location {m.reference || ""}</p>
        <h1 className={styles.titre}>{m.intervenant ? `Bonjour ${m.intervenant}` : "Remise du véhicule"}</h1>
        {m.annulee && <p className={styles.erreur} role="status">Cette location a été annulée. Rien à faire de plus.</p>}
        {m.terminee && <p className={styles.succes} role="status">Location terminée. Merci !</p>}

        {m.vehicule && <div className={styles.ligne}><Car size={18} aria-hidden="true" /><strong>{m.vehicule}</strong></div>}
        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><span>{fmtQuand(m.date)}{m.dateFin ? ` → ${fmtCourt(m.dateFin)}` : ""}</span></div>
        <div className={styles.ligne}><span>{livraison ? "Livraison au client" : "Remise à l'agence"}</span>{m.client && <span>· Client : {m.client}</span>}</div>
        {m.lieu && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{m.lieu}</span></div>}
        {m.lieuRetour && m.lieuRetour !== m.lieu && <p className={styles.note}>Retour prévu : {m.lieuRetour}</p>}

        {m.action && (
          <button type="button" className={styles.action} disabled={envoi} onClick={avancer}>
            {m.action.libelle} <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}

        {m.remise && (
          <div className={styles.bloc}>
            <h2 className={styles.sousTitre}><KeyRound size={18} aria-hidden="true" /> Remise du véhicule</h2>
            <p className={styles.note}>Demandez au client son code de remise : il le trouve dans sa réservation, sur VIT AUTO. Il prouve que le véhicule lui a bien été remis.</p>
            <label className={styles.labelCode} htmlFor="code-remise">Code de remise du client</label>
            <input id="code-remise" className={styles.code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 chiffres" />
            {m.remise.etatDesLieux && (
              <>
                <p className={styles.note}>État des lieux de départ : photographiez le véhicule (carrosserie, intérieur, compteur) avant de le remettre.</p>
                <FormulaireEdl valeur={edl} onChange={setEdl} idBase="edl-depart" />
              </>
            )}
            <button type="button" className={styles.action} disabled={occupe || code.length !== 6 || (m.remise.etatDesLieux && edl.photos.length === 0)} onClick={remettre}>
              {occupe ? "Enregistrement…" : "Remettre le véhicule"} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}

        {m.retour && (
          <div className={styles.bloc}>
            <h2 className={styles.sousTitre}><Camera size={18} aria-hidden="true" /> Retour du véhicule</h2>
            <p className={styles.note}>Au retour, photographiez le véhicule et relevez le kilométrage et le carburant.</p>
            <FormulaireEdl valeur={edl} onChange={setEdl} idBase="edl-retour" />
            <button type="button" className={styles.action} disabled={occupe || edl.photos.length === 0} onClick={retour}>
              {occupe ? "Enregistrement…" : "Enregistrer l'état des lieux de retour"} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}

        {succes && <p className={styles.succes} role="status">{succes}</p>}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}

        {livraison && m.lieu && !m.annulee && !m.terminee && !["client_arrived", "transaction_concluded", "waiting_client_validation"].includes(m.statut) && (
          <a className={styles.secondaire} href={itineraire(m.lieu, m.lieuPosition)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> Itinéraire vers le client
          </a>
        )}
        {blocGps}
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

// Commande de pièces livrée localement : préparation, livraison, remise.
function VuePiece({ m, jeton, charger, avancer, envoi, erreur, setErreur, blocGps }) {
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [succes, setSucces] = useState(null);

  const remettre = async () => {
    setOccupe(true); setErreur(null); setSucces(null);
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/remise`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErreur(d.message || "Remise refusée.");
      else { setSucces("Commande remise : c'est enregistré. Merci !"); setCode(""); }
      await charger();
    } catch { setErreur("Réseau indisponible : réessayez une fois la connexion revenue."); }
    finally { setOccupe(false); }
  };

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>Commande {m.reference || ""}</p>
        <h1 className={styles.titre}>{m.intervenant ? `Bonjour ${m.intervenant}` : "Livraison de la commande"}</h1>
        {m.annulee && <p className={styles.erreur} role="status">Cette commande a été annulée. Rien à faire de plus.</p>}
        {m.remise && !succes && <p className={styles.succes} role="status">Commande remise au client. Merci !</p>}

        <div className={styles.ligne}><Package size={18} aria-hidden="true" /><strong>{m.quantite > 1 ? `${m.quantite} × ` : ""}{m.piece || "Pièce"}</strong></div>
        {(m.marque || m.referencePiece) && <p className={styles.note}>{[m.marque, m.referencePiece && `Réf. ${m.referencePiece}`].filter(Boolean).join(" · ")}</p>}
        {m.client && <div className={styles.ligne}><Users size={18} aria-hidden="true" /><span>Client : {m.client}</span></div>}
        {m.adresse && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{m.adresse}</span></div>}
        {m.instructions && <p className={styles.note}>Instructions du client : {m.instructions}</p>}
        <p className={styles.note}>Les coordonnées du client restent chez votre responsable : adressez-vous à lui en cas d'imprévu.</p>

        {m.action && (
          <button type="button" className={styles.action} disabled={envoi} onClick={avancer}>
            {m.action.libelle} <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}

        {m.remiseAttendue && (
          <div className={styles.bloc}>
            <h2 className={styles.sousTitre}><KeyRound size={18} aria-hidden="true" /> Remise de la commande</h2>
            <p className={styles.note}>Demandez au client son code de remise : il le trouve dans sa commande, sur VIT AUTO. Il prouve que la commande lui a bien été remise.</p>
            <label className={styles.labelCode} htmlFor="code-remise">Code de remise du client</label>
            <input id="code-remise" className={styles.code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 chiffres" />
            <button type="button" className={styles.action} disabled={occupe || code.length !== 6} onClick={remettre}>
              {occupe ? "Enregistrement…" : "Commande remise"} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}

        {succes && <p className={styles.succes} role="status">{succes}</p>}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}

        {m.adresse && !m.annulee && !m.remise && !m.terminee && (
          <a className={styles.secondaire} href={itineraire(m.adresse, m.adressePosition)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> Itinéraire vers le client
          </a>
        )}
        {blocGps}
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

// Séance de loisirs : participants et billets présentés.
function VueSeance({ m, jeton, charger }) {
  useEffect(() => { memoriserSeance(jeton, m.dateFin); }, [jeton, m.dateFin]);
  const restants = m.participants.filter((p) => !p.present).length;
  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>Séance</p>
        <h1 className={styles.titre}>{m.intervenant ? `Bonjour ${m.intervenant}` : "Votre séance"}</h1>
        <div className={styles.ligne}><strong>{m.activite || "Activité"}</strong></div>
        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><strong>{fmtQuand(m.date)}</strong></div>
        {m.dureeMinutes ? <div className={styles.ligne}><Clock size={18} aria-hidden="true" /><span>Durée : {m.dureeMinutes >= 60 ? `${Math.floor(m.dureeMinutes / 60)} h${m.dureeMinutes % 60 ? ` ${m.dureeMinutes % 60} min` : ""}` : `${m.dureeMinutes} min`}</span></div> : null}
        {m.rendezVous && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>Rendez-vous : {m.rendezVous}</span></div>}
        {m.rendezVous && (
          <a className={styles.secondaire} href={itineraire(m.rendezVous)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> Itinéraire vers le rendez-vous
          </a>
        )}
        <div className={styles.bloc}>
          <p className={styles.sousTitre}><QrCode size={16} aria-hidden="true" /> Valider les billets</p>
          <p className={styles.note}>Gardez ce lien ouvert une fois sur ce téléphone, puis scannez le QR code de chaque participant avec l'appareil photo : le billet est validé tout de suite. Un billet ne passe qu'une fois.</p>
        </div>
      </section>

      <section className={styles.carte} aria-labelledby="participants-titre">
        <h2 id="participants-titre" className={styles.sousTitre}>Participants</h2>
        <p className={styles.ligne}><Users size={18} aria-hidden="true" /><strong>{m.personnesPresentes} / {m.totalPersonnes} personne(s) arrivée(s)</strong></p>
        {m.participants.length === 0
          ? <p className={styles.note}>Aucune réservation acceptée pour cette séance pour l'instant.</p>
          : (
            <ul className={styles.participants}>
              {m.participants.map((p, i) => (
                <li key={p.reference || i} className={p.present ? styles.present : undefined}>
                  <span>{p.present ? <Check size={16} aria-hidden="true" /> : <span className={styles.puce} aria-hidden="true" />} {p.client || "Client"} · {p.personnes} pers.</span>
                  <span className={styles.note}>{p.present ? `Arrivé à ${new Date(p.presenteLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : p.billet ? "Billet à scanner" : "Billet pas encore ouvert par le client"}</span>
                </li>
              ))}
            </ul>
          )}
        {restants > 0 && <p className={styles.note}>{restants} réservation(s) en attente d'arrivée.</p>}
        <button type="button" className={styles.secondaire} onClick={charger}><RefreshCw size={16} aria-hidden="true" /> Actualiser la liste</button>
      </section>
    </main>
  );
}

// Essai d'un véhicule en vente : rendez-vous et compte rendu du commercial.
const RESULTATS_ESSAI = [
  ["interesse", "Essai réalisé — client intéressé"],
  ["negociation", "Essai réalisé — négociation en cours"],
  ["pas_interesse", "Essai réalisé — client pas intéressé"],
  ["realise", "Essai réalisé, sans avis du client"],
  ["absent", "Client absent"],
  ["reporte", "Essai reporté"],
];
const LIBELLE_RAPPORT = { interested: "client intéressé", negotiation: "négociation en cours", not_interested: "client pas intéressé" };

function VueEssai({ m, jeton, charger }) {
  const [resultat, setResultat] = useState("");
  const [note, setNote] = useState("");
  const [nouvelleDate, setNouvelleDate] = useState("");
  const [nouvelleHeure, setNouvelleHeure] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [fait, setFait] = useState(null);
  const rdv = m.rendezVous || {};
  const attente = m.rapport?.disponibleA ? new Date(m.rapport.disponibleA) : null;
  const bloque = !resultat || (resultat === "reporte" && !nouvelleDate) || (attente && resultat !== "reporte");

  const envoyer = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/rapport`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resultat, note, nouvelleDate, nouvelleHeure }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Compte rendu refusé."); return; }
      setFait(d.libelle || "Compte rendu envoyé.");
      setResultat(""); setNote("");
      await charger();
    } catch { setErreur("Réseau indisponible : réessayez une fois la connexion revenue."); }
    finally { setEnvoi(false); }
  };

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>Essai {m.reference || ""}</p>
        <h1 className={styles.titre}>{m.intervenant ? `Bonjour ${m.intervenant}` : "Essai d'un véhicule"}</h1>
        <div className={styles.ligne}><Car size={18} aria-hidden="true" /><strong>{m.vehicule || "Véhicule"}{m.annee ? ` (${m.annee})` : ""}</strong></div>
        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><strong>{rdv.heure ? `${fmtJour(rdv.date)} à ${rdv.heure}` : fmtQuand(rdv.date)}</strong></div>
        {!rdv.confirme && <p className={styles.note}>Rendez-vous en attente de la confirmation du client.</p>}
        {rdv.lieu && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{rdv.lieu}</span></div>}
        {m.client && <div className={styles.ligne}><Users size={18} aria-hidden="true" /><span>Client : {m.client}{m.financement ? " · souhaite un financement" : ""}</span></div>}
        {rdv.instructions && <p className={styles.note}>Instructions données au client : {rdv.instructions}</p>}
        <p className={styles.note}>Les coordonnées du client restent chez votre responsable : adressez-vous à lui en cas de retard ou d'imprévu.</p>
        {rdv.lieu && (
          <a className={styles.secondaire} href={itineraire(rdv.lieu)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> Itinéraire vers le rendez-vous
          </a>
        )}
      </section>

      <section className={styles.carte} aria-labelledby="rapport-titre">
        <h2 id="rapport-titre" className={styles.sousTitre}><ClipboardCheck size={16} aria-hidden="true" /> Compte rendu de l'essai</h2>
        {fait && <p className={styles.succes} role="status"><Check size={16} aria-hidden="true" /> Compte rendu envoyé : {fait}. Merci !</p>}
        {m.dernierRapport && !fait && (
          <p className={styles.succes}><Check size={16} aria-hidden="true" /> Compte rendu enregistré{m.dernierRapport.avis ? ` : ${LIBELLE_RAPPORT[m.dernierRapport.avis] || "envoyé"}` : ""}.</p>
        )}
        {m.rapport?.possible ? (
          <div className={styles.bloc}>
            <fieldset className={styles.choix}>
              <legend className={styles.labelCode}>Résultat</legend>
              {RESULTATS_ESSAI.map(([cle, libelle]) => (
                <label key={cle}><input type="radio" name="resultat-essai" value={cle} checked={resultat === cle} onChange={() => setResultat(cle)} /> {libelle}</label>
              ))}
            </fieldset>
            {resultat === "reporte" && (
              <div className={styles.champs}>
                <label>Nouvelle date<input type="date" value={nouvelleDate} onChange={(e) => setNouvelleDate(e.target.value)} /></label>
                <label>Heure<input type="time" value={nouvelleHeure} onChange={(e) => setNouvelleHeure(e.target.value)} /></label>
              </div>
            )}
            <label className={styles.labelCode} htmlFor="note-essai">Remarque pour votre responsable (facultatif)</label>
            <textarea id="note-essai" className={styles.zone} rows={3} maxLength={900} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex : souhaite une reprise de son véhicule" />
            {attente && resultat !== "reporte" && <p className={styles.note} role="note">Le compte rendu s'envoie à partir du {fmtCourt(attente)}.</p>}
            <button type="button" className={styles.action} disabled={envoi || bloque} onClick={envoyer}>
              Envoyer le compte rendu <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        ) : (!m.dernierRapport && !fait && <p className={styles.note}>Le compte rendu s'envoie une fois le rendez-vous confirmé par le client.</p>)}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}
      </section>
    </main>
  );
}

export default function MissionIntervenant() {
  const { jeton } = useParams();
  const [mission, setMission] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [partage, setPartage] = useState(false);
  const [infoGps, setInfoGps] = useState(null);
  const minuteur = useRef(null);

  // Jamais indexé : l'adresse porte un jeton secret.
  useDocumentMeta({ title: "Ma mission", description: "Mission VIT AUTO.", robots: "noindex, nofollow" });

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
  const blocGps = m.enRoute ? (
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
  ) : null;

  if (m.type === "seance") return <VueSeance m={m} jeton={jeton} charger={charger} />;
  if (m.type === "essai") return <VueEssai m={m} jeton={jeton} charger={charger} />;
  if (m.type === "piece") {
    return <VuePiece m={m} jeton={jeton} charger={charger} avancer={avancer} envoi={envoi} erreur={erreur} setErreur={setErreur} blocGps={blocGps} />;
  }

  if (m.type === "location") {
    return <VueLocation m={m} jeton={jeton} charger={charger} avancer={avancer} envoi={envoi} erreur={erreur} setErreur={setErreur} blocGps={blocGps} />;
  }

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

        {blocGps}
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
