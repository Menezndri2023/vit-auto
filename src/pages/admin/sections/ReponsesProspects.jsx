import { useCallback, useEffect, useState } from "react";
import { appeler, bouton, champ } from "./campagnesOutils.js";

// Réponses des prospects aux campagnes de recrutement (23/12/2026). Décision
// de l'exploitant, « les deux modes » : validation en un clic (défaut) ou envoi
// automatique des questions courantes. Les brouillons ne reprennent que les
// informations officielles ; refus, questions inhabituelles et demandes d'appel
// restent pour l'équipe ; « STOP » désinscrit sans réponse.

const API = "/api/partner-crm/admin/reponses";
const ONGLETS = [
  { id: "a_faire", libelle: "À traiter" },
  { id: "envoyees", libelle: "Envoyées" },
  { id: "autres", libelle: "Écartées" },
];
const STATUT = {
  a_valider: { texte: "Brouillon prêt", fond: "#dcfce7", couleur: "#166534" },
  a_traiter: { texte: "À compléter", fond: "#fef3c7", couleur: "#92400e" },
  envoyee: { texte: "Envoyée", fond: "#e0e7ff", couleur: "#3730a3" },
  envoyee_auto: { texte: "Envoyée automatiquement", fond: "#e0e7ff", couleur: "#3730a3" },
  ignoree: { texte: "Écartée", fond: "#f1f5f9", couleur: "#475569" },
  desinscrit: { texte: "Désinscrit (STOP)", fond: "#fee2e2", couleur: "#991b1b" },
  hors_prospect: { texte: "Expéditeur hors prospection", fond: "#f1f5f9", couleur: "#475569" },
};
const SUJETS = { commission: "commission", paiement: "paiement", delai: "délai de réponse", annulation: "annulations et litiges", fondateur: "offre Fondateur", apres12mois: "après 12 mois", inscription: "inscription" };
const dateHeure = (d) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const boite = { background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 16 };

export default function ReponsesProspects({ headers, showToast, onEnvoye }) {
  const [onglet, setOnglet] = useState("a_faire");
  const [etat, setEtat] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ouvert, setOuvert] = useState(null);   // identifiant du message déplié
  const [edition, setEdition] = useState({});   // { [id]: { sujet, corps } }
  const [occupe, setOccupe] = useState(false);
  const [confirmerAuto, setConfirmerAuto] = useState(false);

  const charger = useCallback(async () => {
    setErreur("");
    try { setEtat(await appeler(`${API}?filtre=${onglet}`, headers)); }
    catch (e) { setErreur(`Impossible de lire les réponses des prospects (${e.message}).`); }
  }, [headers, onglet]);
  useEffect(() => { charger(); }, [charger]);

  const agir = async (fn) => { setOccupe(true); setErreur(""); try { await fn(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); } };
  const changerMode = (mode) => agir(async () => {
    const r = await appeler(`${API}/mode`, headers, { method: "PATCH", corps: { mode } });
    setEtat((x) => ({ ...x, mode: r.mode })); setConfirmerAuto(false);
    showToast?.(r.mode === "automatique" ? "Réponses automatiques activées pour les questions courantes." : "Chaque réponse attend désormais votre validation.");
  });
  const envoyer = (r) => agir(async () => {
    const e = edition[r._id] || r.brouillon;
    await appeler(`${API}/${r._id}/envoyer`, headers, { method: "POST", corps: { sujet: e.sujet, corps: e.corps } });
    showToast?.(`Réponse envoyée à ${r.de}.`); setOuvert(null); onEnvoye?.(); charger();
  });
  const repondue = (r) => agir(async () => {
    await appeler(`${API}/${r._id}/repondue`, headers, { method: "PATCH" });
    showToast?.("Noté : réponse faite par e-mail. La fiche passe à la relance."); setOuvert(null); onEnvoye?.(); charger();
  });
  const ignorer = (r) => agir(async () => {
    await appeler(`${API}/${r._id}/ignorer`, headers, { method: "PATCH" });
    showToast?.("Message écarté."); setOuvert(null); charger();
  });

  const auto = etat?.mode === "automatique";
  return (
    <section style={boite} aria-label="Réponses des prospects">
      <h3 style={{ margin: "0 0 4px", fontSize: "1rem", color: "#0f1b3f" }}>Réponses des prospects</h3>
      <p style={{ margin: "0 0 12px", fontSize: ".82rem", color: "#475569" }}>
        E-mails reçus en réponse aux campagnes. Les brouillons ne reprennent que les informations officielles (commissions, offre Fondateur, Espace Pro, délais).
      </p>

      {etat && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }} data-testid="mode-reponses">
          <strong style={{ fontSize: ".85rem" }}>Mode :</strong>
          <span style={{ fontSize: ".85rem" }}>{auto ? "automatique pour les questions courantes" : "validation en un clic"}</span>
          {auto
            ? <button type="button" style={bouton("#fff", "#0f1b3f")} disabled={occupe} onClick={() => changerMode("validation")}>Repasser en validation</button>
            : <button type="button" style={bouton("#fff", "#0f1b3f")} disabled={occupe} onClick={() => setConfirmerAuto(true)}>Activer l'envoi automatique…</button>}
        </div>
      )}
      {confirmerAuto && (
        <div role="dialog" aria-label="Confirmer l'envoi automatique" style={{ ...boite, background: "#fffbeb", borderColor: "#fcd34d" }}>
          <p style={{ margin: "0 0 10px", fontSize: ".85rem" }}>
            Les messages dont <strong>toutes</strong> les questions sont courantes partiront seuls, une fois par prospect et par 24 h, 30 par jour au plus.
            Refus, questions inhabituelles et demandes d'appel resteront ici. « STOP » désinscrit toujours sans réponse.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={bouton("#0f1b3f")} disabled={occupe} onClick={() => changerMode("automatique")}>Activer</button>
            <button type="button" style={bouton("#fff", "#0f1b3f")} onClick={() => setConfirmerAuto(false)}>Annuler</button>
          </div>
        </div>
      )}

      <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
        {ONGLETS.map((o) => (
          <button key={o.id} type="button" role="tab" aria-selected={onglet === o.id} onClick={() => { setOnglet(o.id); setOuvert(null); }}
            style={{ ...bouton(onglet === o.id ? "#0f1b3f" : "#fff", onglet === o.id ? "#fff" : "#0f1b3f") }}>
            {o.libelle}{etat?.compteurs ? ` (${etat.compteurs[o.id] ?? 0})` : ""}
          </button>
        ))}
      </div>

      {erreur && <p role="alert" style={{ color: "#b91c1c", fontSize: ".85rem" }}>{erreur}</p>}
      {etat && !etat.reponses.length && <p style={{ fontSize: ".85rem", color: "#64748b" }}>Aucun message ici.</p>}

      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
        {etat?.reponses.map((r) => {
          const s = STATUT[r.statut] || STATUT.ignoree;
          const e = edition[r._id] || r.brouillon;
          const deplie = ouvert === r._id;
          const modifiable = ["a_valider", "a_traiter", "hors_prospect"].includes(r.statut);
          return (
            <li key={r._id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }} data-testid="reponse-prospect">
              <button type="button" onClick={() => setOuvert(deplie ? null : r._id)} aria-expanded={deplie}
                style={{ all: "unset", cursor: "pointer", display: "block", width: "100%", minHeight: 44 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: ".88rem", color: "#0f1b3f" }}>{r.prospect?.entreprise || r.deNom || r.de}</strong>
                  <span style={{ fontSize: ".72rem", fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: s.fond, color: s.couleur }}>{s.texte}</span>
                </div>
                <div style={{ fontSize: ".76rem", color: "#64748b" }}>
                  {r.de}{r.prospect?.ville ? ` · ${r.prospect.ville}` : ""}{r.secteur ? ` · ${r.secteur}` : ""} · reçu le {dateHeure(r.recuAt)}
                </div>
                {r.analyse?.sujets?.length > 0 && (
                  <div style={{ fontSize: ".76rem", color: "#334155", marginTop: 4 }}>Questions : {r.analyse.sujets.map((k) => SUJETS[k] || k).join(", ")}</div>
                )}
                {r.analyse?.motif && <div style={{ fontSize: ".76rem", color: "#92400e", marginTop: 2 }}>{r.analyse.motif}</div>}
              </button>

              {deplie && (
                <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
                  <div>
                    <p style={{ margin: "0 0 4px", fontSize: ".78rem", fontWeight: 700 }}>Message reçu — {r.sujet || "(sans objet)"}</p>
                    <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: ".82rem", background: "#f8fafc", borderRadius: 8, padding: 10 }}>{r.texte || "(vide)"}</pre>
                    {r.analyse?.nonCouvertes?.length > 0 && (
                      <p style={{ margin: "6px 0 0", fontSize: ".78rem", color: "#92400e" }}>Sans réponse officielle : {r.analyse.nonCouvertes.join(" · ")}</p>
                    )}
                  </div>
                  {modifiable ? (
                    <>
                      <label style={{ fontSize: ".78rem", fontWeight: 700 }}>Objet
                        <input style={champ} value={e.sujet} onChange={(ev) => setEdition((x) => ({ ...x, [r._id]: { ...e, sujet: ev.target.value } }))} />
                      </label>
                      <label style={{ fontSize: ".78rem", fontWeight: 700 }}>Réponse
                        <textarea style={{ ...champ, minHeight: 220, fontFamily: "inherit" }} value={e.corps} onChange={(ev) => setEdition((x) => ({ ...x, [r._id]: { ...e, corps: ev.target.value } }))} />
                      </label>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button type="button" style={bouton("#16a34a")} disabled={occupe || !e.sujet?.trim() || !e.corps?.trim()} onClick={() => envoyer(r)}>Envoyer la réponse</button>
                        <button type="button" style={bouton("#fff", "#0f1b3f")} disabled={occupe} onClick={() => repondue(r)}>Déjà répondu par e-mail</button>
                        <button type="button" style={bouton("#fff", "#0f1b3f")} disabled={occupe} onClick={() => ignorer(r)}>Écarter</button>
                      </div>
                    </>
                  ) : r.envoi?.corps ? (
                    <div>
                      <p style={{ margin: "0 0 4px", fontSize: ".78rem", fontWeight: 700 }}>Réponse envoyée le {dateHeure(r.envoi.at)} — {r.envoi.sujet}</p>
                      <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: ".82rem", background: "#eef2ff", borderRadius: 8, padding: 10 }}>{r.envoi.corps}</pre>
                    </div>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
