import { useCallback, useEffect, useState } from "react";
import { appeler, bouton, champ } from "./campagnesOutils.js";

// Campagne WhatsApp de recrutement (20/12/2026). Décision de l'exploitant :
// envoi automatique depuis un SECOND numéro réservé à la prospection — le
// numéro principal (notifications de transactions) n'est jamais utilisé.
// Un seul message par prospect (modèle approuvé par Meta), prospects sans
// e-mail avec un mobile ; « STOP » désinscrit ; pause automatique si Meta
// limite le numéro ou à 5 « STOP » en 7 jours.

const API = "/api/partner-crm/admin/campagne/whatsapp";
const dateCourte = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const remplir = (texte, ex) => String(texte || "").replace(/\{\{1\}\}/g, ex?.entreprise || "Agence Atlas").replace(/\{\{2\}\}/g, ex?.ville || "Marrakech");

export default function CampagneWhatsApp({ headers, showToast, onEnvoye }) {
  const [etat, setEtat] = useState(null);
  const [erreur, setErreur] = useState("");
  const [modele, setModele] = useState(null);     // formulaire du modèle Meta
  const [confirmer, setConfirmer] = useState(null); // "activer" | "lot"
  const [taille, setTaille] = useState(10);
  const [occupe, setOccupe] = useState(false);
  const [rapport, setRapport] = useState(null);

  const charger = useCallback(async () => {
    setErreur("");
    try { setEtat(await appeler(API, headers)); }
    catch (e) { setErreur(`Impossible de lire la campagne WhatsApp (${e.message}).`); }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const agir = async (fn) => { setOccupe(true); setErreur(""); try { await fn(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); } };
  const regler = (corps, message) => agir(async () => {
    const r = await appeler(API, headers, { method: "PATCH", corps });
    setEtat((x) => ({ ...x, ...r })); setConfirmer(null); setModele(null); showToast?.(message);
  });
  const envoyer = () => agir(async () => {
    const r = await appeler(`${API}/envoyer`, headers, { method: "POST", corps: { taille: Math.min(taille, etat.prets) } });
    setRapport(r); setConfirmer(null); showToast?.(`${r.envoyes} message(s) WhatsApp envoyé(s).`);
    onEnvoye?.(); charger();
  });

  if (!etat) {
    return (
      <section aria-label="Campagne WhatsApp" style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 16 }}>
        {erreur ? <p role="alert" style={{ margin: 0, color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p> : <p style={{ margin: 0, fontSize: ".85rem", color: "#64748b" }}>Chargement…</p>}
      </section>
    );
  }
  const s = etat.stats || {};
  const pret = etat.configure && etat.modele.nom;

  return (
    <section aria-label="Campagne WhatsApp" style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 6px", fontSize: "1rem", color: "#0f1b3f" }}>Campagne WhatsApp de recrutement</h3>
      <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>
        Prospects sans e-mail avec un mobile, un seul message chacun, depuis le numéro réservé à la prospection (jamais le numéro des notifications).
        Les réponses arrivent dans la fiche du prospect et deviennent une tâche du jour ; « STOP » le désinscrit.
      </p>

      {!etat.configure && (
        <p role="status" style={{ margin: "0 0 10px", padding: "10px 12px", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 8, fontSize: ".85rem" }}>
          <strong>Numéro de prospection non configuré.</strong> Ajoutez le second numéro dans Meta (WhatsApp Manager), puis son identifiant
          dans la variable <code>WHATSAPP_PROSPECTION_PHONE_ID</code> du serveur. Rien ne peut partir avant.
        </p>
      )}

      <ul aria-label="Prospects prêts pour WhatsApp, par métier" style={{ display: "flex", flexWrap: "wrap", gap: 6, listStyle: "none", padding: 0, margin: "0 0 10px" }}>
        {Object.entries(etat.pretsParMetier || {}).map(([m, n]) => (
          <li key={m} style={{ background: n ? "#f0fdf4" : "#f8fafc", color: n ? "#166534" : "#94a3b8", border: "1px solid #e2e8f0", borderRadius: 999, padding: "4px 10px", fontSize: ".78rem" }}>
            {m} : <strong>{n}</strong>
          </li>
        ))}
      </ul>
      <p role="status" style={{ margin: "0 0 10px", fontSize: ".85rem" }}>
        <strong>{etat.prets}</strong> prospect(s) prêt(s) · {s.envoyes || 0} envoyé(s) · {s.remis || 0} remis · {s.lus || 0} lu(s) · {s.echecs || 0} échec(s)
        {" · "}<strong>{s.reponses || 0} réponse(s)</strong> · {s.stops || 0} STOP
      </p>

      <div style={{ background: etat.actif ? "#ecfdf5" : "#f8fafc", border: `1px solid ${etat.actif ? "#a7f3d0" : "#e2e8f0"}`, borderRadius: 8, padding: "10px 12px", marginBottom: 10, fontSize: ".85rem" }}>
        <strong>Envoi automatique : {etat.actif ? "actif" : "désactivé"}</strong>
        {" — "}{etat.parJour} messages par jour, du lundi au samedi de {etat.heure} h à {etat.heureFin ?? 18} h (heure du Maroc).
        {etat.motifPause && <div style={{ color: "#b45309", marginTop: 4 }}>{etat.motifPause}</div>}
        {etat.dernierPassage && (
          <div style={{ color: "#64748b", marginTop: 4 }}>Dernier passage le {dateCourte(etat.dernierPassage.date)} : {etat.dernierPassage.presentations} message(s){etat.dernierPassage.echecs ? `, ${etat.dernierPassage.echecs} non envoyé(s)` : ""}.</div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 8 }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: ".82rem" }}>Par jour
            <select aria-label="Messages WhatsApp par jour" value={etat.parJour} disabled={occupe}
              onChange={(e) => regler({ parJour: Number(e.target.value) }, `WhatsApp : ${e.target.value} messages par jour.`)} style={{ ...champ, width: "auto" }}>
              {etat.parJourChoix.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {etat.actif
            ? <button type="button" disabled={occupe} onClick={() => regler({ actif: false }, "Campagne WhatsApp en pause.")} style={bouton("#fff", "#0f1b3f")}>Mettre en pause</button>
            : <button type="button" disabled={!pret || occupe} onClick={() => setConfirmer("activer")} style={bouton("#0f1b3f")}>Activer</button>}
          {pret && <button type="button" disabled={!etat.prets || occupe} onClick={() => { setConfirmer("lot"); setRapport(null); }} style={bouton("#fff", "#0f1b3f")}>Envoyer un lot</button>}
          {!modele && <button type="button" onClick={() => setModele({ ...etat.modele })} style={bouton("#fff", "#0f1b3f")}>{etat.modele.nom ? "Modifier le modèle Meta" : "Renseigner le modèle Meta"}</button>}
        </div>
      </div>

      {modele && (
        <form aria-label="Modèle WhatsApp" onSubmit={(e) => { e.preventDefault(); regler({ modele }, "Modèle WhatsApp enregistré."); }}
          style={{ border: "1.5px solid #0f1b3f", borderRadius: 12, padding: 12, display: "grid", gap: 10, marginBottom: 10 }}>
          <p style={{ margin: 0, fontSize: ".78rem", color: "#64748b" }}>
            Le message part sous forme de modèle « marketing » approuvé par Meta. Recopiez son nom exact et son texte ({"{{1}}"} = entreprise, {"{{2}}"} = ville) : le texte sert à l'aperçu.
          </p>
          <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Nom du modèle dans Meta
            <input value={modele.nom} onChange={(e) => setModele({ ...modele, nom: e.target.value.trim() })} placeholder="vit_recrutement_partenaire" style={champ} />
          </label>
          <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Langue
            <select value={modele.langue} onChange={(e) => setModele({ ...modele, langue: e.target.value })} style={champ}>
              <option value="fr">Français</option><option value="en">Anglais</option>
            </select>
          </label>
          <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Texte du modèle approuvé
            <textarea value={modele.texte} onChange={(e) => setModele({ ...modele, texte: e.target.value })} rows={7} maxLength={1024} style={{ ...champ, fontFamily: "inherit" }} />
          </label>
          {modele.texte && (
            <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, background: "#f0fdf4", fontSize: ".82rem", whiteSpace: "pre-wrap" }}>
              <strong>Aperçu{etat.exemple ? ` pour ${etat.exemple.entreprise}` : ""} :</strong>{"\n"}{remplir(modele.texte, etat.exemple)}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="submit" disabled={occupe} style={bouton("#0f1b3f")}>Enregistrer le modèle</button>
            <button type="button" onClick={() => setModele(null)} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
          </div>
        </form>
      )}

      {confirmer && (
        <div role="group" aria-label="Confirmation WhatsApp" style={{ border: "1px solid #fed7aa", background: "#fff7ed", borderRadius: 8, padding: 10, marginBottom: 10 }}>
          <p style={{ margin: "0 0 8px", fontSize: ".82rem", whiteSpace: "pre-wrap" }}>
            <strong>Message envoyé{etat.exemple ? ` (exemple : ${etat.exemple.entreprise})` : ""} :</strong>{"\n"}{remplir(etat.modele.texte, etat.exemple)}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {confirmer === "lot" && (
              <select aria-label="Taille du lot WhatsApp" value={taille} onChange={(e) => setTaille(Number(e.target.value))} style={{ ...champ, width: "auto" }}>
                {[5, 10, 20, 30].map((t) => <option key={t} value={t}>{t} par lot</option>)}
              </select>
            )}
            <span style={{ fontSize: ".85rem", fontWeight: 600 }}>
              {confirmer === "activer"
                ? `Activer l'envoi automatique : ${etat.parJour} messages par jour depuis le numéro de prospection ?`
                : `Envoyer maintenant à ${Math.min(taille, etat.prets)} prospect(s) ?`}
            </span>
            <button type="button" disabled={occupe} onClick={() => (confirmer === "activer" ? regler({ actif: true }, "Campagne WhatsApp activée.") : envoyer())} style={bouton("#d97706")}>Confirmer</button>
            <button type="button" onClick={() => setConfirmer(null)} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
          </div>
        </div>
      )}

      {rapport && (
        <p style={{ margin: "0 0 8px", fontSize: ".85rem" }}>
          <strong>{rapport.envoyes} message(s) envoyé(s).</strong>
          {rapport.echecs?.length > 0 && ` ${rapport.echecs.length} non envoyé(s) : ${rapport.echecs.map((e) => `${e.entreprise} (${e.raison})`).join(", ")}.`}
          {rapport.suspendue && " Campagne suspendue : Meta a limité le numéro."}
        </p>
      )}
      {erreur && <p role="alert" style={{ margin: 0, color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
    </section>
  );
}
