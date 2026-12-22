import { useCallback, useEffect, useState } from "react";

// Campagne e-mail de recrutement (19/12/2026). Rien ne part tout seul : pour
// chaque lot, l'admin affiche d'abord l'aperçu du message réel, choisit la
// taille du lot, puis confirme. Présentation, puis une relance unique à J+5
// pour les agences restées « Contacté ». Désinscription gérée côté serveur.

const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44, boxSizing: "border-box" };
const bouton = (fond, texte = "#fff") => ({ padding: "8px 16px", border: fond === "#fff" ? "1.5px solid #0f1b3f" : "none", borderRadius: 8, background: fond, color: texte, fontWeight: 700, fontSize: ".82rem", cursor: "pointer", minHeight: 44 });
const TAILLES = [5, 10, 20, 30, 50];
const MESSAGES = { 1: "E-mail de présentation", 2: "Relance (J+5)" };
const dateCourte = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

export default function CampagneEmail({ headers, showToast, onEnvoye }) {
  const [etat, setEtat] = useState(null);
  const [etape, setEtape] = useState(1);
  const [taille, setTaille] = useState(20);
  const [apercu, setApercu] = useState(null);
  const [confirmer, setConfirmer] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [rapport, setRapport] = useState(null);
  const [erreur, setErreur] = useState("");

  // Échec de lecture affiché (20/12/2026) : un panneau resté muet, boutons
  // grisés, laissait croire que rien n'était sélectionnable.
  const [erreurEtat, setErreurEtat] = useState("");
  const charger = useCallback(async () => {
    setErreurEtat("");
    try {
      const r = await fetch("/api/partner-crm/admin/campagne", { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `Erreur ${r.status}`);
      setEtat(d);
    } catch (e) {
      setErreurEtat(`Impossible de lire l'état de la campagne (${e.message}).`);
    }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const disponibles = etat ? (etape === 1 ? etat.pretsEnvoi1 : etat.relancesDues) : 0;
  const nb = Math.min(taille, disponibles);

  const choisirEtape = (e) => { setEtape(e); setApercu(null); setConfirmer(false); setRapport(null); setErreur(""); };

  const voirApercu = async () => {
    setErreur(""); setConfirmer(false); setRapport(null);
    try {
      const r = await fetch(`/api/partner-crm/admin/campagne/apercu?etape=${etape}`, { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Aperçu impossible.");
      setApercu(d);
    } catch (e) { setErreur(e.message); }
  };

  // Envoi automatique quotidien (20/12/2026) : pause / reprise, volume par jour.
  const [bascule, setBascule] = useState(false);
  // Pause / reprise, ou volume par jour : même route, un seul champ à la fois.
  const reglerAuto = async (corps, message) => {
    setBascule(true); setErreur("");
    try {
      const r = await fetch("/api/partner-crm/admin/campagne/auto", {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Changement impossible.");
      setEtat((e) => ({ ...e, auto: d }));
      showToast?.(message(d));
    } catch (e) { setErreur(e.message); }
    finally { setBascule(false); }
  };
  const basculerAuto = () => reglerAuto({ actif: !etat?.auto?.actif }, (d) => (d.actif ? "Envoi automatique repris." : "Envoi automatique en pause."));
  const changerParJour = (n) => reglerAuto({ parJour: n }, (d) => `Envoi automatique : ${d.parJour} e-mails par jour.`);

  const envoyer = async () => {
    setEnvoi(true); setErreur("");
    try {
      const r = await fetch("/api/partner-crm/admin/campagne/envoyer", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ etape, taille: nb }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Envoi impossible.");
      setRapport(d); setConfirmer(false); setApercu(null);
      showToast?.(`${d.envoyes} e-mail(s) envoyé(s).`);
      onEnvoye?.();
      charger();
    } catch (e) { setErreur(e.message); }
    finally { setEnvoi(false); }
  };

  return (
    <section aria-label="Campagne e-mail" style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 6px", fontSize: "1rem", color: "#0f1b3f" }}>Campagne e-mail de recrutement</h3>
      <p style={{ margin: "0 0 12px", fontSize: ".8rem", color: "#64748b" }}>
        Prospects avec une adresse e-mail, chaque métier reçoit son propre texte ({(etat?.secteurs || ["Location de voitures"]).join(", ")}).
        Envoi automatique chaque jour, et lots supplémentaires à la main après aperçu et confirmation ; les réponses arrivent sur contact@vit-auto.com.
      </p>
      {etat?.pretsParMetier && (
        <ul aria-label="Prêts à recevoir la présentation, par métier" style={{ display: "flex", flexWrap: "wrap", gap: 6, listStyle: "none", padding: 0, margin: "0 0 12px" }}>
          {Object.entries(etat.pretsParMetier).map(([m, n]) => (
            <li key={m} style={{ background: n ? "#eff6ff" : "#f8fafc", color: n ? "#1e3a8a" : "#94a3b8", border: "1px solid #e2e8f0", borderRadius: 999, padding: "4px 10px", fontSize: ".78rem" }}>
              {m} : <strong>{n}</strong>
            </li>
          ))}
        </ul>
      )}

      {etat?.auto && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between", background: etat.auto.actif ? "#ecfdf5" : "#fff7ed", border: `1px solid ${etat.auto.actif ? "#a7f3d0" : "#fed7aa"}`, borderRadius: 8, padding: "10px 12px", marginBottom: 12, fontSize: ".85rem" }}>
          <div>
            <strong>Envoi automatique : {etat.auto.actif ? "actif" : "en pause"}</strong>
            {" — "}{etat.auto.parJour} e-mails par jour, du lundi au samedi de {etat.auto.heure} h à {etat.auto.heureFin ?? 18} h (heure du Maroc), relances dues en premier.
            {etat.auto.motifPause && <div style={{ color: "#b45309", marginTop: 4 }}>{etat.auto.motifPause}</div>}
            {etat.auto.dernierPassage && (
              <div style={{ color: "#64748b", marginTop: 4 }}>
                Dernier passage le {dateCourte(etat.auto.dernierPassage.date)} : {etat.auto.dernierPassage.presentations} présentation(s), {etat.auto.dernierPassage.relances} relance(s)
                {etat.auto.dernierPassage.echecs ? `, ${etat.auto.dernierPassage.echecs} non envoyé(s)` : ""}.
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: ".82rem" }}>
              Par jour
              <select aria-label="E-mails par jour" value={etat.auto.parJour} disabled={bascule}
                onChange={(e) => changerParJour(Number(e.target.value))}
                style={{ padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44 }}>
                {[10, 20, 30, 40, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button type="button" onClick={basculerAuto} disabled={bascule} style={bouton("#fff", "#0f1b3f")}>
              {etat.auto.actif ? "Mettre en pause" : "Reprendre"}
            </button>
          </div>
        </div>
      )}

      {erreurEtat && (
        <p role="alert" style={{ margin: "0 0 12px", color: "#dc2626", fontSize: ".85rem" }}>
          {erreurEtat}{" "}
          <button type="button" onClick={charger} style={{ ...bouton("#fff", "#0f1b3f"), minHeight: 36, padding: "4px 12px" }}>Réessayer</button>
        </p>
      )}
      {!etat && !erreurEtat && <p style={{ margin: "0 0 12px", fontSize: ".85rem", color: "#64748b" }}>Chargement…</p>}
      {etat && (
        <p role="status" style={{ margin: "0 0 12px", fontSize: ".85rem" }}>
          <strong>{etat.pretsEnvoi1}</strong> prêt(s) pour la présentation · <strong>{etat.relancesDues}</strong> relance(s) due(s)
          {etat.prochaineRelance && <> (prochaine le {dateCourte(etat.prochaineRelance)})</>}
          {" · "}{etat.envoyes1} présentation(s) et {etat.envoyes2} relance(s) déjà envoyées · {etat.desinscrits} désinscrit(s)
        </p>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <select aria-label="Message à envoyer" value={etape} onChange={(e) => choisirEtape(Number(e.target.value))} style={champ}>
          <option value={1}>{MESSAGES[1]}</option>
          <option value={2}>{MESSAGES[2]}</option>
        </select>
        <select aria-label="Taille du lot" value={taille} onChange={(e) => { setTaille(Number(e.target.value)); setConfirmer(false); }} style={champ}>
          {TAILLES.map((t) => <option key={t} value={t}>{t} par lot</option>)}
        </select>
        <button type="button" onClick={voirApercu} disabled={!disponibles} style={bouton("#fff", "#0f1b3f")}>Voir l'aperçu</button>
      </div>
      {etat && !disponibles && (
        <p style={{ margin: "10px 0 0", fontSize: ".8rem", color: "#64748b" }}>
          {etape === 1 ? "Aucun prospect en attente de présentation." : "Aucune relance due pour l'instant."}
        </p>
      )}

      {apercu && (
        <div style={{ marginTop: 12, border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#f8fafc" }}>
          <p style={{ margin: "0 0 4px", fontSize: ".8rem", color: "#64748b" }}>Aperçu pour {apercu.entreprise} ({apercu.destinataire})</p>
          <p style={{ margin: "0 0 8px", fontWeight: 700 }}>Objet : {apercu.sujet}</p>
          <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: ".82rem", margin: 0, maxHeight: 320, overflow: "auto" }}>{apercu.texte}</pre>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {!confirmer ? (
              <button type="button" onClick={() => setConfirmer(true)} style={bouton("#0f1b3f")}>
                Envoyer {nb} e-mail(s)
              </button>
            ) : (
              <>
                <span style={{ alignSelf: "center", fontSize: ".85rem", fontWeight: 600 }}>
                  Confirmer l'envoi à {nb} agence(s) ?
                </span>
                <button type="button" onClick={envoyer} disabled={envoi} style={bouton("#d97706")}>
                  {envoi ? "Envoi en cours…" : "Confirmer l'envoi"}
                </button>
                <button type="button" onClick={() => setConfirmer(false)} disabled={envoi} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
              </>
            )}
          </div>
        </div>
      )}

      {rapport && (
        <div style={{ marginTop: 12, fontSize: ".85rem" }}>
          <strong>{rapport.envoyes} e-mail(s) envoyé(s).</strong>
          {rapport.echecs?.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary>{rapport.echecs.length} non envoyé(s), à reprendre dans un prochain lot</summary>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {rapport.echecs.map((e, i) => <li key={i}>{e.entreprise} : {e.raison}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
      {erreur && <p role="alert" style={{ margin: "10px 0 0", color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
    </section>
  );
}
