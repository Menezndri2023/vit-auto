import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, Inbox, ArrowRight } from "lucide-react";
import styles from "./ATraiter.module.css";
import { tempsRestant } from "../../utils/tempsRestant";
import { useI18n } from "../../context/I18nContext";

// ═══════════════════════════════════════════════════════════════════════════
// « À TRAITER » — toutes les demandes qui attendent la réponse du partenaire
// (lot D2, 22/12/2026) : réservations, essais, import-export, embauches,
// logistique, en un seul endroit, les plus pressées d'abord.
// ═══════════════════════════════════════════════════════════════════════════
// Données : GET /api/users/me/a-traiter (services/demandesATraiter.js).
// Chaque réponse passe par la route EXISTANTE de son type :
//  • réservation : les actions du tableau de bord (onAccepterReservation /
//    onRefuserReservation — même fenêtre de refus avec motif) ;
//  • import-export : confirmer / annuler la réservation (motif) ;
//  • embauche : accepter / décliner (motif) ;
//  • essai, leasing, logistique : la réponse demande une saisie → « Répondre »
//    ouvre le bon écran.

// Motif envoyé EN FRANÇAIS (valeur), affiché dans la langue du partenaire.
const MOTIFS = {
  import_export: [["Véhicule plus disponible", "vehiculeIndispo"], ["Prix ou informations de l'annonce à corriger", "annonceACorriger"], ["Destination non desservie", "destination"], ["Autre raison", "autre"]],
  embauche: [["Chauffeur plus disponible", "chauffeurIndispo"], ["Conditions proposées non adaptées", "conditions"], ["Autre raison", "autre"]],
};

// Libellé, titre et détail composés dans la langue de la page à partir des
// clés envoyées par le serveur (`cles`) ; texte du serveur en repli.
function textes(x, t) {
  const c = x.cles || {};
  const libelle = c.libelle ? t(`fin.at.l.${c.libelle}`) : x.libelle;
  const titre = c.titre ? t(`fin.at.t.${c.titre}`) : x.titre;
  const detail = c.du && c.au ? t("fin.at.du", { debut: c.du, fin: c.au })
    : c.le ? t("fin.at.le", { date: c.le })
    : c.souhaite ? t("fin.at.souhaite", { date: c.souhaite })
    : x.detail;
  const client = x.client === "Client" ? t("fin.at.client") : x.client;
  return { libelle, titre, detail, client };
}

export default function ATraiter({ token, cleRafraichir, onAccepterReservation, onRefuserReservation, onOuvrirOnglet, onCompte, toastSuccess, toastError }) {
  const { t } = useI18n();
  const [demandes, setDemandes] = useState(null);
  const [occupe, setOccupe] = useState(null);
  const [refus, setRefus] = useState(null); // { id, type, motif, note }
  const [, setTic] = useState(0);

  const charger = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch("/api/users/me/a-traiter", { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return;
      const d = await r.json();
      setDemandes(d.demandes || []);
      onCompte?.((d.demandes || []).length);
    } catch { /* hors ligne : la liste reste telle quelle */ }
  }, [token, onCompte]);

  useEffect(() => { charger(); }, [charger, cleRafraichir]);
  // Le compte à rebours avance ; la liste se relit toutes les 2 minutes.
  useEffect(() => {
    const t = setInterval(() => setTic((n) => n + 1), 30000);
    const r = setInterval(charger, 120000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [charger]);

  const appeler = async (url, method, corps, succes) => {
    try {
      const r = await fetch(url, {
        method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: corps ? JSON.stringify(corps) : undefined,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toastError?.(d.message || t("fin.at.actionImpossible")); return false; }
      toastSuccess?.(succes);
      return true;
    } catch { toastError?.(t("fin.at.erreurReseau")); return false; }
  };

  const accepter = async (x) => {
    setOccupe(x.id);
    if (x.type === "reservation") await onAccepterReservation?.(x.id);
    else if (x.type === "import_export") await appeler(`/api/import-export/transactions/${x.id}/confirm`, "PATCH", null, t("fin.at.ieConfirmee"));
    else if (x.type === "embauche") await appeler(`/api/driver-employment/${x.id}/respond`, "PATCH", { action: "accept" }, t("fin.at.embaucheAcceptee"));
    setOccupe(null);
    charger();
  };

  const confirmerRefus = async () => {
    if (!refus?.motif) return;
    setOccupe(refus.id);
    const motif = [refus.motif, refus.note.trim()].filter(Boolean).join(" — ");
    const ok = refus.type === "import_export"
      ? await appeler(`/api/import-export/transactions/${refus.id}/cancel`, "PATCH", { reason: motif }, t("fin.at.ieRefusee"))
      : await appeler(`/api/driver-employment/${refus.id}/respond`, "PATCH", { action: "decline", reason: motif }, t("fin.at.embaucheDeclinee"));
    setOccupe(null);
    if (ok) { setRefus(null); charger(); }
  };

  const refuser = (x) => {
    if (x.type === "reservation") onRefuserReservation?.(x.id);
    else setRefus({ id: x.id, type: x.type, motif: "", note: "" });
  };

  if (demandes === null) return null;
  if (demandes.length === 0) {
    return (
      <section className={styles.vide} aria-label={t("fin.at.region")} data-testid="a-traiter-vide">
        <CheckCircle2 size={18} aria-hidden="true" /> {t("fin.at.vide")}
      </section>
    );
  }

  return (
    <section className={styles.bloc} aria-label={t("fin.at.region")} data-testid="a-traiter">
      <h2><Inbox size={18} aria-hidden="true" /> {t("fin.at.titre")} <span className={styles.compte}>{demandes.length}</span></h2>
      <ul className={styles.liste}>
        {demandes.map((x) => {
          const reste = tempsRestant(x.expireLe, Date.now(), t);
          const tx = textes(x, t);
          const ongletInterne = x.lien?.startsWith("/vendor/dashboard?tab=") ? x.lien.split("tab=")[1] : null;
          return (
            <li key={`${x.type}-${x.id}`} className={styles.ligne} data-testid={`a-traiter-${x.type}`}>
              <div className={styles.texte}>
                <span className={styles.libelle}>{tx.libelle}{x.reference ? ` · ${x.reference}` : ""}</span>
                <strong>{tx.titre}</strong>
                <small>{[tx.client, tx.detail].filter(Boolean).join(" · ")}</small>
              </div>
              {reste && <span className={reste.urgent ? styles.urgent : styles.delai}><Clock size={14} aria-hidden="true" /> {reste.texte}</span>}
              <div className={styles.actions}>
                {x.accepter === "direct" ? (
                  <>
                    <button type="button" className={styles.accepter} disabled={occupe === x.id} onClick={() => accepter(x)}>
                      <CheckCircle2 size={16} aria-hidden="true" /> {t("fin.at.accepter")}
                    </button>
                    <button type="button" className={styles.refuser} disabled={occupe === x.id} onClick={() => refuser(x)}>{t("fin.at.refuser")}</button>
                  </>
                ) : ongletInterne && onOuvrirOnglet ? (
                  <button type="button" className={styles.repondre} onClick={() => onOuvrirOnglet(ongletInterne)}>{t("fin.at.repondre")} <ArrowRight size={15} aria-hidden="true" /></button>
                ) : (
                  <Link to={x.lien} className={styles.repondre}>{t("fin.at.repondre")} <ArrowRight size={15} aria-hidden="true" /></Link>
                )}
              </div>
              {refus?.id === x.id && (
                <div className={styles.refus} role="group" aria-label={t("fin.at.motifRefus")}>
                  <label>{t("fin.at.motifPrevenu")}
                    <select value={refus.motif} onChange={(e) => setRefus((r) => ({ ...r, motif: e.target.value }))}>
                      <option value="">{t("fin.at.choisirMotif")}</option>
                      {(MOTIFS[x.type] || [["Autre raison", "autre"]]).map(([m, cle]) => <option key={m} value={m}>{t(`fin.at.m.${cle}`)}</option>)}
                    </select>
                  </label>
                  <textarea rows={2} placeholder={t("fin.at.precisions")} value={refus.note} onChange={(e) => setRefus((r) => ({ ...r, note: e.target.value }))} />
                  <div className={styles.actions}>
                    <button type="button" className={styles.refuser} disabled={!refus.motif || occupe === x.id} onClick={confirmerRefus}>{t("fin.at.confirmerRefus")}</button>
                    <button type="button" className={styles.annuler} onClick={() => setRefus(null)}>{t("fin.at.annuler")}</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
