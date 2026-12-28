import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarDays, Camera, Car, ClipboardCheck, Check, ChevronRight, Clock, FileText, KeyRound, MapPin, Navigation, Package, QrCode, Radio, RefreshCw, Ship, Square, Users, Luggage, Plane } from "lucide-react";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { getCurrentPosition, messageErreurPosition, motifErreurPosition } from "../utils/geo";
import { libelleDureeChauffeur } from "../constants/chauffeur";
import { lireDocument } from "../utils/compresserDocument";
import { memoriserSeance } from "../utils/seanceGuide";
import styles from "./MissionIntervenant.module.css";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu } from "../utils/localeLangue";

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
//
// Lot import-export (25/12/2026) : pour une vente à l'export, le lien sert au
// responsable du dossier chez l'exportateur — documents à joindre, expédition
// à déclarer, transport à mettre à jour. Ni contact ni montant de l'acheteur.
// ════════════════════════════════════════════════════════════════════════════

const itineraire = (lieu, pos) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pos ? `${pos.lat},${pos.lng}` : lieu)}`;
// Dates au format de la langue de l'interface (français par défaut).
const fmtQuand = (d, t, lang) => (d ? new Date(d).toLocaleString(localeDe(lang), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : t("mi.dateAPreciser"));
// Jour seul : l'heure d'un essai est celle saisie par le vendeur, affichée telle quelle.
const fmtJour = (d, t, lang) => (d ? new Date(d).toLocaleDateString(localeDe(lang), { weekday: "long", day: "numeric", month: "long" }) : t("mi.dateAPreciser"));
const fmtCourt = (d, lang) => new Date(d).toLocaleString(localeDe(lang), { dateStyle: "short", timeStyle: "short" });

const MAX_PHOTO_OCTETS = 1.5 * 1024 * 1024;

// État des lieux photo (départ ou retour) : photos, kilométrage, carburant.
function FormulaireEdl({ valeur, onChange, idBase }) {
  const { t } = useI18n();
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
      <label className={styles.secondaire} htmlFor={`${idBase}-photos`}><Camera size={18} aria-hidden="true" /> {t("mi.edl.photos", { n: valeur.photos.length })}</label>
      <input id={`${idBase}-photos`} type="file" accept="image/*" capture="environment" multiple onChange={ajouter} className={styles.masque} />
      {valeur.photos.length > 0 && (
        <div className={styles.vignettes}>
          {valeur.photos.map((u, i) => (
            <button key={i} type="button" className={styles.vignette} onClick={() => onChange({ ...valeur, photos: valeur.photos.filter((_, j) => j !== i) })} aria-label={t("mi.edl.retirer", { n: i + 1 })}>
              <img src={u} alt="" />
            </button>
          ))}
        </div>
      )}
      <div className={styles.champs}>
        <label htmlFor={`${idBase}-km`}>{t("mi.edl.km")}<input id={`${idBase}-km`} type="number" inputMode="numeric" min="0" value={valeur.kilometrage} onChange={(e) => onChange({ ...valeur, kilometrage: e.target.value })} placeholder={t("mi.edl.exKm")} /></label>
        <label htmlFor={`${idBase}-carb`}>{t("mi.edl.carb")}<input id={`${idBase}-carb`} type="number" inputMode="numeric" min="0" max="100" value={valeur.carburant} onChange={(e) => onChange({ ...valeur, carburant: e.target.value })} placeholder={t("mi.edl.exCarb")} /></label>
      </div>
      {info && <p className={styles.erreur} role="status">{info}</p>}
    </div>
  );
}

const EDL_VIDE = { photos: [], kilometrage: "", carburant: "" };

function VueLocation({ m, jeton, charger, avancer, envoi, erreur, setErreur, blocGps }) {
  const { t, lang } = useI18n();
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
      if (!r.ok) setErreur(d.message || t("mi.actionRefusee"));
      else { setSucces(ok); setCode(""); setEdl(EDL_VIDE); }
      await charger();
    } catch { setErreur(t("mi.reseau")); }
    finally { setOccupe(false); }
  };

  const remettre = () => envoyer("remise", { code: code.trim(), ...(m.remise?.etatDesLieux ? { etatDesLieux: edl } : {}) }, t("mi.loc.okRemise"));
  const retour = () => envoyer("retour", { etatDesLieux: edl }, t("mi.loc.okRetour"));
  const livraison = m.mode === "livraison";

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>{t("mi.loc.ref", { ref: m.reference || "" })}</p>
        <h1 className={styles.titre}>{m.intervenant ? t("mi.bonjour", { nom: m.intervenant }) : t("mi.loc.titre")}</h1>
        {m.annulee && <p className={styles.erreur} role="status">{t("mi.loc.annulee")}</p>}
        {m.terminee && <p className={styles.succes} role="status">{t("mi.loc.terminee")}</p>}

        {m.vehicule && <div className={styles.ligne}><Car size={18} aria-hidden="true" /><strong>{m.vehicule}</strong></div>}
        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><span>{fmtQuand(m.date, t, lang)}{m.dateFin ? ` → ${fmtCourt(m.dateFin, lang)}` : ""}</span></div>
        <div className={styles.ligne}><span>{livraison ? t("mi.loc.livraison") : t("mi.loc.agence")}</span>{m.client && <span>· {t("mi.client", { nom: m.client })}</span>}</div>
        {m.lieu && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{m.lieu}</span></div>}
        {m.lieuRetour && m.lieuRetour !== m.lieu && <p className={styles.note}>{t("mi.loc.retourPrevu", { lieu: m.lieuRetour })}</p>}

        {m.action && (
          <button type="button" className={styles.action} disabled={envoi} onClick={avancer}>
            {m.action.libelle} <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}

        {m.remise && (
          <div className={styles.bloc}>
            <h2 className={styles.sousTitre}><KeyRound size={18} aria-hidden="true" /> {t("mi.loc.titre")}</h2>
            <p className={styles.note}>{t("mi.loc.codeNote")}</p>
            <label className={styles.labelCode} htmlFor="code-remise">{t("mi.codeRemise")}</label>
            <input id="code-remise" className={styles.code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={t("mi.sixChiffres")} />
            {m.remise.etatDesLieux && (
              <>
                <p className={styles.note}>{t("mi.loc.edlDepart")}</p>
                <FormulaireEdl valeur={edl} onChange={setEdl} idBase="edl-depart" />
              </>
            )}
            <button type="button" className={styles.action} disabled={occupe || code.length !== 6 || (m.remise.etatDesLieux && edl.photos.length === 0)} onClick={remettre}>
              {occupe ? t("mi.enregistrement") : t("mi.loc.remettre")} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}

        {m.retour && (
          <div className={styles.bloc}>
            <h2 className={styles.sousTitre}><Camera size={18} aria-hidden="true" /> {t("mi.loc.retourTitre")}</h2>
            <p className={styles.note}>{t("mi.loc.retourNote")}</p>
            <FormulaireEdl valeur={edl} onChange={setEdl} idBase="edl-retour" />
            <button type="button" className={styles.action} disabled={occupe || edl.photos.length === 0} onClick={retour}>
              {occupe ? t("mi.enregistrement") : t("mi.loc.enregRetour")} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}

        {succes && <p className={styles.succes} role="status">{succes}</p>}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}

        {livraison && m.lieu && !m.annulee && !m.terminee && !["client_arrived", "transaction_concluded", "waiting_client_validation"].includes(m.statut) && (
          <a className={styles.secondaire} href={itineraire(m.lieu, m.lieuPosition)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> {t("mi.itiClient")}
          </a>
        )}
        {blocGps}
      </section>

      <section className={styles.carte} aria-labelledby="etapes-titre">
        <h2 id="etapes-titre" className={styles.sousTitre}>{t("mi.etapes")}</h2>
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
  const { t } = useI18n();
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
      if (!r.ok) setErreur(d.message || t("mi.pc.refusee"));
      else { setSucces(t("mi.pc.okRemise")); setCode(""); }
      await charger();
    } catch { setErreur(t("mi.reseau")); }
    finally { setOccupe(false); }
  };

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>{t("mi.pc.ref", { ref: m.reference || "" })}</p>
        <h1 className={styles.titre}>{m.intervenant ? t("mi.bonjour", { nom: m.intervenant }) : t("mi.pc.titre")}</h1>
        {m.annulee && <p className={styles.erreur} role="status">{t("mi.pc.annulee")}</p>}
        {m.remise && !succes && <p className={styles.succes} role="status">{t("mi.pc.remise")}</p>}

        <div className={styles.ligne}><Package size={18} aria-hidden="true" /><strong>{m.quantite > 1 ? `${m.quantite} × ` : ""}{m.piece || t("mi.pc.piece")}</strong></div>
        {(m.marque || m.referencePiece) && <p className={styles.note}>{[m.marque, m.referencePiece && t("mi.pc.refPiece", { ref: m.referencePiece })].filter(Boolean).join(" · ")}</p>}
        {m.client && <div className={styles.ligne}><Users size={18} aria-hidden="true" /><span>{t("mi.client", { nom: m.client })}</span></div>}
        {m.adresse && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{m.adresse}</span></div>}
        {m.instructions && <p className={styles.note}>{t("mi.pc.instructions", { txt: m.instructions })}</p>}
        <p className={styles.note}>{t("mi.pc.coords")}</p>

        {m.action && (
          <button type="button" className={styles.action} disabled={envoi} onClick={avancer}>
            {m.action.libelle} <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}

        {m.remiseAttendue && (
          <div className={styles.bloc}>
            <h2 className={styles.sousTitre}><KeyRound size={18} aria-hidden="true" /> {t("mi.pc.remiseTitre")}</h2>
            <p className={styles.note}>{t("mi.pc.codeNote")}</p>
            <label className={styles.labelCode} htmlFor="code-remise">{t("mi.codeRemise")}</label>
            <input id="code-remise" className={styles.code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={t("mi.sixChiffres")} />
            <button type="button" className={styles.action} disabled={occupe || code.length !== 6} onClick={remettre}>
              {occupe ? t("mi.enregistrement") : t("mi.pc.bouton")} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}

        {succes && <p className={styles.succes} role="status">{succes}</p>}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}

        {m.adresse && !m.annulee && !m.remise && !m.terminee && (
          <a className={styles.secondaire} href={itineraire(m.adresse, m.adressePosition)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> {t("mi.itiClient")}
          </a>
        )}
        {blocGps}
      </section>

      <section className={styles.carte} aria-labelledby="etapes-titre">
        <h2 id="etapes-titre" className={styles.sousTitre}>{t("mi.etapes")}</h2>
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
  const { t, lang } = useI18n();
  useEffect(() => { memoriserSeance(jeton, m.dateFin); }, [jeton, m.dateFin]);
  const restants = m.participants.filter((p) => !p.present).length;
  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>{t("mi.se.ref")}</p>
        <h1 className={styles.titre}>{m.intervenant ? t("mi.bonjour", { nom: m.intervenant }) : t("mi.se.titre")}</h1>
        <div className={styles.ligne}><strong>{m.activite || t("mi.se.activite")}</strong></div>
        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><strong>{fmtQuand(m.date, t, lang)}</strong></div>
        {m.dureeMinutes ? <div className={styles.ligne}><Clock size={18} aria-hidden="true" /><span>{t("mi.se.duree", { d: m.dureeMinutes >= 60 ? (m.dureeMinutes % 60 ? t("mi.se.hm", { h: Math.floor(m.dureeMinutes / 60), m: m.dureeMinutes % 60 }) : t("mi.se.h", { h: Math.floor(m.dureeMinutes / 60) })) : t("mi.se.min", { m: m.dureeMinutes }) })}</span></div> : null}
        {m.rendezVous && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{t("mi.se.rdv", { lieu: m.rendezVous })}</span></div>}
        {m.rendezVous && (
          <a className={styles.secondaire} href={itineraire(m.rendezVous)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> {t("mi.itiRdv")}
          </a>
        )}
        <div className={styles.bloc}>
          <p className={styles.sousTitre}><QrCode size={16} aria-hidden="true" /> {t("mi.se.valider")}</p>
          <p className={styles.note}>{t("mi.se.validerNote")}</p>
        </div>
      </section>

      <section className={styles.carte} aria-labelledby="participants-titre">
        <h2 id="participants-titre" className={styles.sousTitre}>{t("mi.se.participants")}</h2>
        <p className={styles.ligne}><Users size={18} aria-hidden="true" /><strong>{t("mi.se.arrivees", { a: m.personnesPresentes, b: m.totalPersonnes })}</strong></p>
        {m.participants.length === 0
          ? <p className={styles.note}>{t("mi.se.aucune")}</p>
          : (
            <ul className={styles.participants}>
              {m.participants.map((p, i) => (
                <li key={p.reference || i} className={p.present ? styles.present : undefined}>
                  <span>{p.present ? <Check size={16} aria-hidden="true" /> : <span className={styles.puce} aria-hidden="true" />} {p.client || t("mi.se.client")} · {t("mi.se.pers", { n: p.personnes })}</span>
                  <span className={styles.note}>{p.present ? t("mi.se.arrive", { h: new Date(p.presenteLe).toLocaleTimeString(localeDe(lang), { hour: "2-digit", minute: "2-digit" }) }) : p.billet ? t("mi.se.aScanner") : t("mi.se.pasOuvert")}</span>
                </li>
              ))}
            </ul>
          )}
        {restants > 0 && <p className={styles.note}>{t("mi.se.restants", { n: restants })}</p>}
        <button type="button" className={styles.secondaire} onClick={charger}><RefreshCw size={16} aria-hidden="true" /> {t("mi.se.actualiser")}</button>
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
  const { t, lang } = useI18n();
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
      if (!r.ok) { setErreur(d.message || t("mi.es.refuse")); return; }
      setFait(d.libelle || t("mi.es.envoye"));
      setResultat(""); setNote("");
      await charger();
    } catch { setErreur(t("mi.reseau")); }
    finally { setEnvoi(false); }
  };

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>{t("mi.es.ref", { ref: m.reference || "" })}</p>
        <h1 className={styles.titre}>{m.intervenant ? t("mi.bonjour", { nom: m.intervenant }) : t("mi.es.titre")}</h1>
        <div className={styles.ligne}><Car size={18} aria-hidden="true" /><strong>{m.vehicule || t("mi.es.vehicule")}{m.annee ? ` (${m.annee})` : ""}</strong></div>
        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><strong>{rdv.heure ? t("mi.es.jourA", { jour: fmtJour(rdv.date, t, lang), heure: rdv.heure }) : fmtQuand(rdv.date, t, lang)}</strong></div>
        {!rdv.confirme && <p className={styles.note}>{t("mi.es.attenteConf")}</p>}
        {rdv.lieu && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{rdv.lieu}</span></div>}
        {m.client && <div className={styles.ligne}><Users size={18} aria-hidden="true" /><span>{t("mi.client", { nom: m.client })}{m.financement ? t("mi.es.financement") : ""}</span></div>}
        {rdv.instructions && <p className={styles.note}>{t("mi.es.instructions", { txt: rdv.instructions })}</p>}
        <p className={styles.note}>{t("mi.es.coords")}</p>
        {rdv.lieu && (
          <a className={styles.secondaire} href={itineraire(rdv.lieu)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> {t("mi.itiRdv")}
          </a>
        )}
      </section>

      <section className={styles.carte} aria-labelledby="rapport-titre">
        <h2 id="rapport-titre" className={styles.sousTitre}><ClipboardCheck size={16} aria-hidden="true" /> {t("mi.es.rapportTitre")}</h2>
        {fait && <p className={styles.succes} role="status"><Check size={16} aria-hidden="true" /> {t("mi.es.fait", { txt: fait })}</p>}
        {m.dernierRapport && !fait && (
          <p className={styles.succes}><Check size={16} aria-hidden="true" /> {m.dernierRapport.avis ? t("mi.es.enregistreAvis", { avis: LIBELLE_RAPPORT[m.dernierRapport.avis] ? libelleOu(t, `mi.es.rap.${m.dernierRapport.avis}`, LIBELLE_RAPPORT[m.dernierRapport.avis]) : t("mi.es.rap.envoye") }) : t("mi.es.enregistre")}</p>
        )}
        {m.rapport?.possible ? (
          <div className={styles.bloc}>
            <fieldset className={styles.choix}>
              <legend className={styles.labelCode}>{t("mi.es.resultat")}</legend>
              {RESULTATS_ESSAI.map(([cle, libelle]) => (
                <label key={cle}><input type="radio" name="resultat-essai" value={cle} checked={resultat === cle} onChange={() => setResultat(cle)} /> {libelleOu(t, `mi.es.res.${cle}`, libelle)}</label>
              ))}
            </fieldset>
            {resultat === "reporte" && (
              <div className={styles.champs}>
                <label>{t("mi.es.nouvelleDate")}<input type="date" value={nouvelleDate} onChange={(e) => setNouvelleDate(e.target.value)} /></label>
                <label>{t("mi.es.heure")}<input type="time" value={nouvelleHeure} onChange={(e) => setNouvelleHeure(e.target.value)} /></label>
              </div>
            )}
            <label className={styles.labelCode} htmlFor="note-essai">{t("mi.es.remarque")}</label>
            <textarea id="note-essai" className={styles.zone} rows={3} maxLength={900} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("mi.es.exRemarque")} />
            {attente && resultat !== "reporte" && <p className={styles.note} role="note">{t("mi.es.aPartir", { date: fmtCourt(attente, lang) })}</p>}
            <button type="button" className={styles.action} disabled={envoi || bloque} onClick={envoyer}>
              {t("mi.es.envoyer")} <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        ) : (!m.dernierRapport && !fait && <p className={styles.note}>{t("mi.es.apresConf")}</p>)}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}
      </section>
    </main>
  );
}

const ETAT_DOCUMENT = { en_attente: "À joindre", fourni: "Joint", valide: "Validé par VIT AUTO", non_requis: "Non requis" };
const TYPES_TRANSPORT = [["maritime", "Maritime"], ["terrestre", "Terrestre"], ["aerien", "Aérien"]];

function VueDossier({ m, jeton, charger }) {
  const { t, lang } = useI18n();
  const [document, setDocument] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [succes, setSucces] = useState(null);
  const [exp, setExp] = useState({ transporteur: "", suivi: "", type: "maritime", arriveePrevue: "" });
  const [etat, setEtat] = useState("");
  const [arrivee, setArrivee] = useState("");
  const fichierRef = useRef(null);
  const destination = [m.destination?.ville, m.destination?.pays].filter(Boolean).join(", ");

  const poster = async (chemin, corps, ok) => {
    setEnvoi(true); setErreur(null); setSucces(null);
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}/${chemin}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || t("mi.actionRefusee")); return false; }
      setSucces(ok);
      await charger();
      return true;
    } catch { setErreur(t("mi.reseau")); return false; }
    finally { setEnvoi(false); }
  };

  const joindre = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !document) return;
    let lu;
    try { lu = await lireDocument(file); } catch (err) { setErreur(err.message); return; }
    const libelle = m.documents.find((d) => d.cle === document)?.libelle || t("mi.do.document");
    if (await poster("document", { document, fichier: lu.data }, t("mi.do.joint", { doc: libelle }))) setDocument("");
  };

  return (
    <main className={styles.page}>
      <section className={styles.carte}>
        <p className={styles.ref}>{t("mi.do.ref", { ref: m.reference || "" })}</p>
        <h1 className={styles.titre}>{m.intervenant ? t("mi.bonjour", { nom: m.intervenant }) : t("mi.do.titre")}</h1>
        <div className={styles.ligne}><Car size={18} aria-hidden="true" /><strong>{m.vehicule}{m.annee && !String(m.vehicule).includes(String(m.annee)) ? ` (${m.annee})` : ""}</strong></div>
        {m.vin && <p className={styles.note}>{t("mi.do.vin", { vin: m.vin })}</p>}
        {destination && <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{t("mi.do.destination", { d: destination })}</span></div>}
        {m.acheteur && <div className={styles.ligne}><Users size={18} aria-hidden="true" /><span>{t("mi.do.acheteur", { nom: m.acheteur })}</span></div>}
        {m.incoterm && (
          <p className={styles.note}>{t("mi.do.incoterm", { regle: `${m.incoterm.regle}${m.incoterm.lieu ? ` ${m.incoterm.lieu}` : ""}` })}{t(m.incoterm.convenu ? "mi.do.convenu" : "mi.do.aConfirmer")}</p>
        )}
        <p className={styles.note}>{t("mi.do.coords")}</p>
        {succes && <p className={styles.succes} role="status"><Check size={16} aria-hidden="true" /> {succes}</p>}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}
      </section>

      <section className={styles.carte} aria-labelledby="docs-titre">
        <h2 id="docs-titre" className={styles.sousTitre}><FileText size={16} aria-hidden="true" /> {t("mi.do.docsTitre")}</h2>
        <ul className={styles.etapes}>
          {m.documents.map((d) => (
            <li key={d.cle} className={["fourni", "valide"].includes(d.statut) ? styles.faite : undefined}>
              {["fourni", "valide"].includes(d.statut) ? <Check size={16} aria-hidden="true" /> : <span className={styles.puce} aria-hidden="true" />} {d.libelle} — {ETAT_DOCUMENT[d.statut] ? libelleOu(t, `mi.do.etat.${d.statut}`, ETAT_DOCUMENT[d.statut]) : d.statut}
            </li>
          ))}
        </ul>
        <div className={styles.bloc}>
          <label className={styles.labelCode} htmlFor="doc-choix">{t("mi.do.aJoindre")}</label>
          <select id="doc-choix" className={styles.zone} value={document} onChange={(e) => setDocument(e.target.value)}>
            <option value="">{t("mi.do.choisir")}</option>
            {m.documents.filter((d) => d.statut !== "valide" && d.statut !== "non_requis").map((d) => <option key={d.cle} value={d.cle}>{d.libelle}</option>)}
          </select>
          <input ref={fichierRef} type="file" accept="image/*,application/pdf" hidden onChange={joindre} aria-label={t("mi.do.fichier")} />
          <button type="button" className={styles.action} disabled={envoi || !document} onClick={() => fichierRef.current?.click()}>
            <Camera size={18} aria-hidden="true" /> {t("mi.do.photoPdf")}
          </button>
          <p className={styles.note}>{t("mi.do.seuleEquipe")}</p>
        </div>
      </section>

      {m.actions?.expedier && (
        <section className={styles.carte} aria-labelledby="exp-titre">
          <h2 id="exp-titre" className={styles.sousTitre}><Ship size={16} aria-hidden="true" /> {t("mi.do.expTitre")}</h2>
          {m.actions.inspectionRequise && <p className={styles.note} role="note">{t("mi.do.inspection")}</p>}
          <div className={styles.champs}>
            <label>{t("mi.do.transporteur")}<input value={exp.transporteur} maxLength={120} onChange={(e) => setExp({ ...exp, transporteur: e.target.value })} placeholder={t("mi.do.exTransporteur")} /></label>
            <label>{t("mi.do.suivi")}<input value={exp.suivi} maxLength={120} onChange={(e) => setExp({ ...exp, suivi: e.target.value })} /></label>
            <label>{t("mi.do.transport")}<select value={exp.type} onChange={(e) => setExp({ ...exp, type: e.target.value })}>{TYPES_TRANSPORT.map(([v, l]) => <option key={v} value={v}>{libelleOu(t, `si.dem.mode.${v}`, l)}</option>)}</select></label>
            <label>{t("mi.do.arrivee")}<input type="date" value={exp.arriveePrevue} onChange={(e) => setExp({ ...exp, arriveePrevue: e.target.value })} /></label>
          </div>
          <button type="button" className={styles.action} disabled={envoi || m.actions.inspectionRequise || !exp.transporteur.trim()}
            onClick={() => poster("expedition", exp, t("mi.do.okExp"))}>
            {t("mi.do.expedie")} <ChevronRight size={20} aria-hidden="true" />
          </button>
        </section>
      )}

      {m.actions?.suivi && (
        <section className={styles.carte} aria-labelledby="transport-titre">
          <h2 id="transport-titre" className={styles.sousTitre}><Ship size={16} aria-hidden="true" /> {t("mi.do.transport")}</h2>
          {m.transport?.transporteur && <p className={styles.note}>{m.transport.transporteur}{m.transport.suivi ? ` · ${m.transport.suivi}` : ""}</p>}
          {m.transport?.etat && <p className={styles.note}>{t("mi.do.dernierPoint", { etat: m.transport.etat })}</p>}
          {m.transport?.arriveePrevue && <p className={styles.note}>{t("mi.do.arriveeLe", { date: fmtJour(m.transport.arriveePrevue, t, lang) })}</p>}
          <div className={styles.champs}>
            <label>{t("mi.do.ouEn")}<input value={etat} maxLength={200} onChange={(e) => setEtat(e.target.value)} placeholder={t("mi.do.exEtat")} /></label>
            <label>{t("mi.do.nouvelleArrivee")}<input type="date" value={arrivee} onChange={(e) => setArrivee(e.target.value)} /></label>
          </div>
          <button type="button" className={styles.action} disabled={envoi || (!etat.trim() && !arrivee)}
            onClick={async () => { if (await poster("transport", { etat, arriveePrevue: arrivee }, t("mi.do.okTransport"))) { setEtat(""); setArrivee(""); } }}>
            {t("mi.do.maj")} <ChevronRight size={20} aria-hidden="true" />
          </button>
        </section>
      )}

      <section className={styles.carte} aria-labelledby="etapes-dossier">
        <h2 id="etapes-dossier" className={styles.sousTitre}>{t("mi.etapes")}</h2>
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

// Durée d'une mission chauffeur, dans la langue de l'interface
// (mêmes règles que libelleDureeChauffeur, qui reste le repli).
function dureeLangue(duree, t) {
  const { unite, quantite, heures } = duree || {};
  const n = Number(quantite) || 0;
  if (unite === "journee" && n) return t(n > 1 ? "mi.du.jours" : "mi.du.jour", { n });
  if (unite === "mois" && n) return t(n > 1 ? "mi.du.mois" : "mi.du.mois1", { n });
  if (unite === "demi_journee" && n) return t(n > 1 ? "mi.du.demis" : "mi.du.demi", { n });
  if (unite === "transfert" && n) return t(n > 1 ? "mi.du.ar" : "mi.du.as");
  if (heures) return t("mi.du.h", { n: heures });
  return libelleDureeChauffeur(duree || {});
}

export default function MissionIntervenant() {
  const { t, lang } = useI18n();
  const { jeton } = useParams();
  const [mission, setMission] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [partage, setPartage] = useState(false);
  const [infoGps, setInfoGps] = useState(null);
  const minuteur = useRef(null);

  // Jamais indexé : l'adresse porte un jeton secret.
  useDocumentMeta({ title: t("mi.ch.titre"), description: t("mi.ch.metaDesc"), robots: "noindex, nofollow" });

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/bookings/mission/${encodeURIComponent(jeton)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || t("mi.ch.lienInvalide")); setMission(null); return; }
      setMission(d); setErreur(null);
    } catch { setErreur(t("mi.ch.reseauRecharge")); }
  }, [jeton, t]);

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
          if (!r.ok) { const d = await r.json().catch(() => ({})); setInfoGps(d.message || t("mi.ch.posNon")); setPartage(false); }
          else setInfoGps(null);
        } catch { setInfoGps(t("mi.ch.posReseau")); }
      },
      (err) => { setInfoGps(libelleOu(t, `mi.gps.${motifErreurPosition(err)}`, messageErreurPosition(err))); setPartage(false); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }, [jeton, t]);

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
      if (!r.ok) setErreur(d.message || t("mi.ch.etapeRefusee"));
      await charger();
    } catch { setErreur(t("mi.reseau")); }
    finally { setEnvoi(false); }
  };

  if (!mission) {
    return (
      <main className={styles.page}>
        <section className={styles.carte}>
          <h1 className={styles.titre}>{t("mi.ch.titre")}</h1>
          <p className={erreur ? styles.erreur : styles.note} role="status">{erreur || t("mi.ch.chargement")}</p>
          {erreur && <p className={styles.note}>{t("mi.ch.nouveauLien")}</p>}
        </section>
      </main>
    );
  }

  const m = mission;
  const blocGps = m.enRoute ? (
    <div className={styles.gps}>
      {partage ? (
        <>
          <p className={styles.succes}><Radio size={16} aria-hidden="true" /> {t("mi.ch.posPartagee")}</p>
          <button type="button" className={styles.secondaire} onClick={arreterPartage}><Square size={16} aria-hidden="true" /> {t("mi.ch.arreter")}</button>
        </>
      ) : (
        <button type="button" className={styles.secondaire} onClick={() => setPartage(true)}><Radio size={16} aria-hidden="true" /> {t("mi.ch.partager")}</button>
      )}
      {infoGps && <p className={styles.erreur} role="status">{infoGps}</p>}
    </div>
  ) : null;

  if (m.type === "seance") return <VueSeance m={m} jeton={jeton} charger={charger} />;
  if (m.type === "essai") return <VueEssai m={m} jeton={jeton} charger={charger} />;
  if (m.type === "dossier") return <VueDossier m={m} jeton={jeton} charger={charger} />;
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
        <p className={styles.ref}>{t("mi.ch.ref", { ref: m.reference || "" })}</p>
        <h1 className={styles.titre}>{t("mi.bonjour", { nom: m.chauffeur?.split(" ")[0] || "" })}</h1>
        {m.annulee && <p className={styles.erreur} role="status">{t("mi.ch.annulee")}</p>}
        {m.terminee && <p className={styles.succes} role="status">{t("mi.ch.terminee")}</p>}

        <div className={styles.ligne}><CalendarDays size={18} aria-hidden="true" /><strong>{fmtQuand(m.date, t, lang)}</strong></div>
        <div className={styles.ligne}><span>{dureeLangue(m.duree, t)}</span>{m.client && <span>· {t("mi.client", { nom: m.client })}</span>}</div>
        {(m.lieuDepart || m.destination) && (
          <div className={styles.ligne}><MapPin size={18} aria-hidden="true" /><span>{m.lieuDepart || t("mi.ch.departAPreciser")}{m.destination ? ` → ${m.destination}` : ""}</span></div>
        )}
        <div className={styles.details}>
          {m.passagers != null && <span><Users size={16} aria-hidden="true" /> {t("mi.ch.passagers", { n: m.passagers })}</span>}
          {m.bagages != null && <span><Luggage size={16} aria-hidden="true" /> {t("mi.ch.bagages", { n: m.bagages })}</span>}
          {m.numeroVol && <span><Plane size={16} aria-hidden="true" /> {t("mi.ch.vol", { n: m.numeroVol })}</span>}
        </div>
        {m.notes && <p className={styles.note}>{t("mi.ch.precisions", { txt: m.notes })}</p>}
        {m.vehicule && <p className={styles.note}>{t("mi.ch.vehicule", { v: m.vehicule })}</p>}

        {m.action && (
          <>
            <button type="button" className={styles.action} disabled={envoi || !!attente} onClick={avancer}>
              {m.action.libelle} <ChevronRight size={20} aria-hidden="true" />
            </button>
            {attente && <p className={styles.note} role="note">{t("mi.ch.disponible", { date: fmtCourt(attente, lang) })}</p>}
          </>
        )}
        {!m.action && !m.annulee && !m.terminee && (
          <p className={styles.note}>{t("mi.ch.clientConfirme")}</p>
        )}
        {erreur && <p className={styles.erreur} role="status">{erreur}</p>}

        {cap && !m.annulee && !m.terminee && (
          <a className={styles.secondaire} href={itineraire(cap, versClient ? m.lieuDepartPosition : null)} target="_blank" rel="noopener noreferrer">
            <Navigation size={18} aria-hidden="true" /> {t(versClient ? "mi.itiClient" : "mi.ch.itiDest")}
          </a>
        )}

        {blocGps}
      </section>

      <section className={styles.carte} aria-labelledby="etapes-titre">
        <h2 id="etapes-titre" className={styles.sousTitre}>{t("mi.etapes")}</h2>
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
