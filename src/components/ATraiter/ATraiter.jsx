import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, Inbox, ArrowRight } from "lucide-react";
import styles from "./ATraiter.module.css";
import { tempsRestant } from "../../utils/tempsRestant";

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

const MOTIFS = {
  import_export: ["Véhicule plus disponible", "Prix ou informations de l'annonce à corriger", "Destination non desservie", "Autre raison"],
  embauche: ["Chauffeur plus disponible", "Conditions proposées non adaptées", "Autre raison"],
};

export default function ATraiter({ token, cleRafraichir, onAccepterReservation, onRefuserReservation, onOuvrirOnglet, onCompte, toastSuccess, toastError }) {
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
      if (!r.ok) { toastError?.(d.message || "Action impossible."); return false; }
      toastSuccess?.(succes);
      return true;
    } catch { toastError?.("Erreur réseau."); return false; }
  };

  const accepter = async (x) => {
    setOccupe(x.id);
    if (x.type === "reservation") await onAccepterReservation?.(x.id);
    else if (x.type === "import_export") await appeler(`/api/import-export/transactions/${x.id}/confirm`, "PATCH", null, "Réservation confirmée — le client est prévenu.");
    else if (x.type === "embauche") await appeler(`/api/driver-employment/${x.id}/respond`, "PATCH", { action: "accept" }, "Embauche acceptée.");
    setOccupe(null);
    charger();
  };

  const confirmerRefus = async () => {
    if (!refus?.motif) return;
    setOccupe(refus.id);
    const motif = [refus.motif, refus.note.trim()].filter(Boolean).join(" — ");
    const ok = refus.type === "import_export"
      ? await appeler(`/api/import-export/transactions/${refus.id}/cancel`, "PATCH", { reason: motif }, "Réservation refusée — le client est prévenu.")
      : await appeler(`/api/driver-employment/${refus.id}/respond`, "PATCH", { action: "decline", reason: motif }, "Proposition déclinée.");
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
      <section className={styles.vide} aria-label="Demandes à traiter" data-testid="a-traiter-vide">
        <CheckCircle2 size={18} aria-hidden="true" /> Aucune demande en attente de votre réponse.
      </section>
    );
  }

  return (
    <section className={styles.bloc} aria-label="Demandes à traiter" data-testid="a-traiter">
      <h2><Inbox size={18} aria-hidden="true" /> À traiter <span className={styles.compte}>{demandes.length}</span></h2>
      <ul className={styles.liste}>
        {demandes.map((x) => {
          const reste = tempsRestant(x.expireLe);
          const ongletInterne = x.lien?.startsWith("/vendor/dashboard?tab=") ? x.lien.split("tab=")[1] : null;
          return (
            <li key={`${x.type}-${x.id}`} className={styles.ligne} data-testid={`a-traiter-${x.type}`}>
              <div className={styles.texte}>
                <span className={styles.libelle}>{x.libelle}{x.reference ? ` · ${x.reference}` : ""}</span>
                <strong>{x.titre}</strong>
                <small>{[x.client, x.detail].filter(Boolean).join(" · ")}</small>
              </div>
              {reste && <span className={reste.urgent ? styles.urgent : styles.delai}><Clock size={14} aria-hidden="true" /> {reste.texte}</span>}
              <div className={styles.actions}>
                {x.accepter === "direct" ? (
                  <>
                    <button type="button" className={styles.accepter} disabled={occupe === x.id} onClick={() => accepter(x)}>
                      <CheckCircle2 size={16} aria-hidden="true" /> Accepter
                    </button>
                    <button type="button" className={styles.refuser} disabled={occupe === x.id} onClick={() => refuser(x)}>Refuser</button>
                  </>
                ) : ongletInterne && onOuvrirOnglet ? (
                  <button type="button" className={styles.repondre} onClick={() => onOuvrirOnglet(ongletInterne)}>Répondre <ArrowRight size={15} aria-hidden="true" /></button>
                ) : (
                  <Link to={x.lien} className={styles.repondre}>Répondre <ArrowRight size={15} aria-hidden="true" /></Link>
                )}
              </div>
              {refus?.id === x.id && (
                <div className={styles.refus} role="group" aria-label="Motif du refus">
                  <label>Motif du refus (le client est prévenu)
                    <select value={refus.motif} onChange={(e) => setRefus((r) => ({ ...r, motif: e.target.value }))}>
                      <option value="">— Choisissez un motif —</option>
                      {(MOTIFS[x.type] || ["Autre raison"]).map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </label>
                  <textarea rows={2} placeholder="Précisions (facultatif)" value={refus.note} onChange={(e) => setRefus((r) => ({ ...r, note: e.target.value }))} />
                  <div className={styles.actions}>
                    <button type="button" className={styles.refuser} disabled={!refus.motif || occupe === x.id} onClick={confirmerRefus}>Confirmer le refus</button>
                    <button type="button" className={styles.annuler} onClick={() => setRefus(null)}>Annuler</button>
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
