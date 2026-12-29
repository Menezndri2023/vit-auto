import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { tempsRestant } from "../utils/tempsRestant";
import { useI18n } from "../context/I18nContext";
import { libelleOu } from "../utils/localeLangue";
import styles from "./AvisInvitation.module.css";
import local from "./ReponseReservation.module.css";

// Réponse depuis l'e-mail (lot D3, 22/12/2026) : réservation, demande d'essai,
// réservation import-export, sollicitation logistique. Le lien porte un jeton
// signé (server/services/reponseParEmail.js). RIEN ne se passe à l'ouverture —
// les antivirus de messagerie ouvrent les liens d'eux-mêmes : on confirme sur
// cette page, motif obligatoire pour un refus. Pas de connexion demandée : le
// jeton ne vaut que pour CETTE demande.
const TEXTE_TRAITEE = {
  confirmed: "Elle a été acceptée.", cancelled: "Elle a été refusée ou annulée.", expired: "Le délai de réponse est passé.",
  PARTNER_ACCEPTED: "Elle a été acceptée.", TEST_DRIVE_SCHEDULED: "Elle a été acceptée : l'essai est programmé.", LOST: "Elle a été refusée ou annulée.",
  reponse_decline: "Vous l'avez déclinée.", reponse_interesse: "Vous y avez déjà répondu.", reponse_precisions_demandees: "Vous avez demandé des précisions.",
};
// Clé de traduction du texte « déjà traitée » (même texte pour plusieurs statuts).
const CLE_TRAITEE = { confirmed: "confirmed", PARTNER_ACCEPTED: "confirmed", cancelled: "cancelled", LOST: "cancelled", expired: "expired", TEST_DRIVE_SCHEDULED: "TEST_DRIVE_SCHEDULED", reponse_decline: "reponse_decline", reponse_interesse: "reponse_interesse", reponse_precisions_demandees: "reponse_precisions_demandees" };
const NOM = { reservation: "Réservation", essai: "Demande", import_export: "Réservation" };
const ESPACE = { logistique: "/transit/logistique", import_export: "/importer-dashboard" };

export default function ReponseReservation() {
  const [params] = useSearchParams();
  const { t } = useI18n();
  const j = params.get("j") || "";
  const [choix, setChoix] = useState(params.get("choix") === "refuser" ? "refuser" : "accepter");
  const [demande, setDemande] = useState(null);
  const [motif, setMotif] = useState("");
  const [note, setNote] = useState("");
  const [heure, setHeure] = useState("");
  const [adresse, setAdresse] = useState("");
  const [envoi, setEnvoi] = useState({ enCours: false, fait: null, erreur: null });

  useDocumentMeta({ title: "Répondre à une demande — VIT AUTO", robots: "noindex, nofollow" });

  useEffect(() => {
    if (!j) { setDemande({ etat: "invalide" }); return; }
    fetch(`/api/bookings/reponse-email?j=${encodeURIComponent(j)}`)
      .then((r) => r.json().catch(() => ({ etat: "invalide" })))
      .then((d) => {
        const vue = d?.etat ? d : { etat: "invalide" };
        setDemande(vue);
        if (vue.champs?.heure) setHeure(vue.champs.heure);
        if (vue.accepterParEmail === false) setChoix("refuser");
      })
      .catch(() => setDemande({ etat: "reseau" }));
  }, [j]);

  const confirmer = async () => {
    setEnvoi({ enCours: true, fait: null, erreur: null });
    try {
      const corps = choix === "refuser" ? { j, choix, motif, ...(note.trim() ? { note } : {}) }
        : { j, choix, ...(demande.champs?.heure ? { heure, ...(adresse.trim() ? { adresse } : {}) } : {}) };
      const r = await fetch("/api/bookings/reponse-email", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEnvoi({ enCours: false, fait: choix, erreur: null });
      else {
        if (d.etat) setDemande(d.etat);
        setEnvoi({ enCours: false, fait: null, erreur: d.message || t("rrp.actionImpossible") });
      }
    } catch {
      setEnvoi({ enCours: false, fait: null, erreur: t("rrp.connexionReessayez") });
    }
  };

  const type = demande?.type || "reservation";
  const espace = <Link className={styles.lien} to={ESPACE[type] || "/vendor/dashboard"}>{t("rrp.ouvrirEspace")}</Link>;
  const logistique = type === "logistique";
  let contenu;
  if (!demande) contenu = <p className={styles.texte}>{t("svr.p.chargement")}</p>;
  else if (demande.etat === "invalide" || demande.etat === "reseau") {
    contenu = (<>
      <h1 className={styles.titre}>{demande.etat === "reseau" ? t("rrp.connexion") : t("rrp.lienInvalide")}</h1>
      <p className={styles.texte}>{demande.etat === "reseau" ? t("rrp.verifiezConnexion") : t("rrp.lienInconnu")}</p>
      {espace}
    </>);
  } else if (envoi.fait) {
    const accepte = envoi.fait === "accepter";
    contenu = (<>
      <h1 className={styles.titre}>{logistique ? t("rrp.declinee") : t(`rrp.fait.${NOM[type] === "Réservation" ? "resa" : "demande"}.${accepte ? "acceptee" : "refusee"}`)}</h1>
      <p className={styles.texte}>{accepte
        ? t("rrp.prevenu", { ref: demande.reference })
        : logistique ? t("rrp.enregistree", { ref: demande.reference }) : t("rrp.prevenuRefus", { ref: demande.reference })}</p>
      {espace}
    </>);
  } else {
    const resume = (
      <div className={local.resume} data-testid="resume-demande">
        <span className={local.reference}>{[demande.libelle, demande.reference].filter(Boolean).join(" · ")}</span>
        <strong>{demande.titre}</strong>
        <small>{[demande.client, demande.detail].filter(Boolean).join(" · ")}</small>
      </div>
    );
    if (demande.etat === "deja_traitee" || demande.etat === "expire") {
      contenu = (<>
        <h1 className={styles.titre}>{demande.etat === "expire" ? t("rrp.delaiDepasse") : t("rrp.dejaTraitee")}</h1>
        {resume}
        <p className={styles.texte}>{demande.etat === "expire" ? t("rrp.expireAide") : (CLE_TRAITEE[demande.statut] ? libelleOu(t, `rrp.traitee.${CLE_TRAITEE[demande.statut]}`, TEXTE_TRAITEE[demande.statut]) : t("rrp.plusDeReponse"))}</p>
        {espace}
      </>);
    } else {
      const reste = tempsRestant(demande.expireLe, Date.now(), t);
      const accepter = choix === "accepter";
      const manque = accepter ? (demande.champs?.heure && !/^\d{2}:\d{2}$/.test(heure)) : !motif;
      contenu = (<>
        <h1 className={styles.titre}>{t("rrp.titre")}</h1>
        {resume}
        {reste && <p className={reste.urgent ? local.urgent : local.delai}>{reste.texte}</p>}
        {logistique ? (
          <p className={styles.texte}>{t("rrp.prixAvant")} <Link className={local.lienInline} to={demande.lienAccepter || "/transit/logistique"}>{t("rrp.prixLien")}</Link>. {t("rrp.prixApres")}</p>
        ) : (
          <div className={local.choix} role="radiogroup" aria-label={t("rrp.votreReponse")}>
            {[["accepter", t("rrp.accepter")], ["refuser", t("rrp.refuser")]].map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={choix === v}
                className={choix === v ? local.choixActif : local.choixBouton} onClick={() => setChoix(v)}>{l}</button>
            ))}
          </div>
        )}
        {accepter && demande.champs?.heure && (<>
          <label className={local.champ}>{t("rrp.heure")}
            <input type="time" className={local.select} value={heure} onChange={(e) => setHeure(e.target.value)} />
          </label>
          {demande.champs.adresse && (
            <label className={local.champ}>{t("rrp.adresse")}
              <input className={local.select} value={adresse} maxLength={300} onChange={(e) => setAdresse(e.target.value)} />
            </label>
          )}
        </>)}
        {!accepter && (<>
          <label className={local.champ}>{logistique ? t("rrp.motif") : t("rrp.motifRefus")}
            <select className={local.select} value={motif} onChange={(e) => setMotif(e.target.value)}>
              <option value="">{t("rrp.choisir")}</option>
              {(demande.motifs || []).map((m) => <option key={m.code} value={m.code}>{m.libelle}</option>)}
            </select>
          </label>
          <label className={local.champ}>{t("rrp.precision")}
            <input className={local.select} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </label>
        </>)}
        {envoi.erreur && <p className={styles.erreur} role="alert">{envoi.erreur}</p>}
        <div className={styles.actions}>
          <button type="button" className={accepter ? styles.bouton : local.refuser}
            onClick={confirmer} disabled={envoi.enCours || manque}>
            {envoi.enCours ? t("rrp.envoi") : accepter ? t("rrp.confAccept") : logistique ? t("rrp.confDecline") : t("rrp.confRefus")}
          </button>
          {espace}
        </div>
      </>);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.carte}>{contenu}</div>
    </main>
  );
}
