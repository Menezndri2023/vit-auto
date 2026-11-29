// Virements des partenaires à rapprocher (référentiel financier v1.0 du
// 2026-11-28, circuit A) : sommes dues À VIT GLOBAL — factures de
// commissions, abonnements, mises en avant. Une déclaration n'est pas une
// preuve : l'administrateur finance confirme seulement après avoir constaté
// le crédit sur le compte (référence du relevé ou preuve, source), ou rejette
// avec un motif que le partenaire lira.
//   GET  /api/reglements/admin?statut=declare|confirme|rejete|tous
//   GET  /api/reglements/admin/synthese
//   POST /api/reglements/admin/:id/confirmer  { montantConfirme, deviseConfirmee, montantImpute?, tauxConversion?, sourceTaux?, referenceBancaire, sourceRapprochement, noteEcart? }
//   POST /api/reglements/admin/:id/rejeter    { motif }
//   POST /api/reglements/admin/:id/rembourser { montant, montantDesimpute, referenceBancaire, motif, dateOperation? }
//        — enregistre un virement retour DÉJÀ fait depuis la banque ; rien
//          n'est jamais remboursé automatiquement.
import { useCallback, useEffect, useState } from "react";
import { Landmark, ExternalLink } from "lucide-react";
import styles from "../../AdminPanel.module.css";
import { fmtDate } from "../shared.jsx";

const LIBELLES_CIBLE = { facture_commission: "Commissions", abonnement: "Abonnements", boost: "Mises en avant", frais_import: "Accompagnement import" };
const SOURCES = [["releve_bancaire", "Relevé bancaire"], ["avis_banque", "Avis de la banque"], ["autre", "Autre (préciser en note)"]];
const montant = (n, d) => `${Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${d || ""}`.trim();
const champ = { border: "1.5px solid #e2e8f0", borderRadius: 7, padding: "8px 10px", fontSize: ".85rem", minHeight: 40, boxSizing: "border-box" };

// Formulaire de rapprochement, partagé avec la saisie directe d'un règlement
// depuis l'onglet Factures (FacturesSection).
export function FormulaireRapprochement({ montantInitial, deviseInitiale, deviseDue, declare = null, envoi, onValider, libelleBouton = "Confirmer la réception" }) {
  const [v, setV] = useState({
    montantConfirme: montantInitial != null ? String(montantInitial) : "",
    deviseConfirmee: deviseInitiale || deviseDue || "USD",
    montantImpute: "", tauxConversion: "", sourceTaux: "",
    referenceBancaire: "", sourceRapprochement: "releve_bancaire", noteEcart: "",
  });
  const maj = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const conversion = v.deviseConfirmee.trim().toUpperCase() !== String(deviseDue || "USD").toUpperCase();
  const ecart = declare && v.deviseConfirmee === declare.deviseDeclaree && Number(v.montantConfirme) !== Number(declare.montantDeclare);
  const valider = () => onValider({
    montantConfirme: Number(v.montantConfirme), deviseConfirmee: v.deviseConfirmee.trim().toUpperCase(),
    ...(conversion ? { montantImpute: Number(v.montantImpute), tauxConversion: Number(v.tauxConversion), sourceTaux: v.sourceTaux.trim() } : {}),
    referenceBancaire: v.referenceBancaire.trim() || undefined, sourceRapprochement: v.sourceRapprochement,
    noteEcart: v.noteEcart.trim() || undefined,
  });
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Reçu sur le compte
          <input type="number" min="0" step="0.01" value={v.montantConfirme} onChange={maj("montantConfirme")} style={{ ...champ, display: "block", width: 130 }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Devise reçue
          <input type="text" maxLength={3} value={v.deviseConfirmee} onChange={maj("deviseConfirmee")} style={{ ...champ, display: "block", width: 80, textTransform: "uppercase" }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569", flex: "1 1 180px" }}>Référence sur le relevé
          <input type="text" maxLength={120} value={v.referenceBancaire} onChange={maj("referenceBancaire")} style={{ ...champ, display: "block", width: "100%" }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Source
          <select value={v.sourceRapprochement} onChange={maj("sourceRapprochement")} style={{ ...champ, display: "block" }}>
            {SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </div>
      {conversion && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end", padding: 8, background: "#fff7ed", borderRadius: 8 }}>
          <span style={{ fontSize: ".78rem", color: "#9a3412", flex: "1 1 100%" }}>Reçu dans une autre devise que celle due ({deviseDue}) : saisissez la conversion appliquée.</span>
          <label style={{ fontSize: ".78rem", color: "#475569" }}>Imputé ({deviseDue})
            <input type="number" min="0" step="0.01" value={v.montantImpute} onChange={maj("montantImpute")} style={{ ...champ, display: "block", width: 120 }} />
          </label>
          <label style={{ fontSize: ".78rem", color: "#475569" }}>Taux
            <input type="number" min="0" step="any" value={v.tauxConversion} onChange={maj("tauxConversion")} style={{ ...champ, display: "block", width: 110 }} />
          </label>
          <label style={{ fontSize: ".78rem", color: "#475569", flex: "1 1 160px" }}>Source du taux
            <input type="text" maxLength={120} value={v.sourceTaux} onChange={maj("sourceTaux")} style={{ ...champ, display: "block", width: "100%" }} />
          </label>
        </div>
      )}
      {(ecart || v.sourceRapprochement === "autre") && (
        <label style={{ fontSize: ".78rem", color: "#475569" }}>{ecart ? "Écart avec le montant déclaré : explication" : "Note"}
          <input type="text" maxLength={500} value={v.noteEcart} onChange={maj("noteEcart")} style={{ ...champ, display: "block", width: "100%" }} />
        </label>
      )}
      <div><button className={styles.btnApprove} disabled={envoi} onClick={valider} style={{ minHeight: 44 }}>{envoi ? "…" : libelleBouton}</button></div>
    </div>
  );
}

function Declaration({ r, headers, onFait }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const appeler = async (chemin, body) => {
    setEnvoi(true); setRetour(null);
    try {
      const res = await fetch(`/api/reglements/admin/${r._id}/${chemin}`, { method: "POST", headers, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setRetour({ erreur: true, texte: d.message || `Refusé (HTTP ${res.status}).` }); return; }
      setRetour({ texte: d.message || "Enregistré." });
      onFait();
    } catch { setRetour({ erreur: true, texte: "Erreur réseau : rien n'a été enregistré." }); }
    finally { setEnvoi(false); }
  };
  const voirPiece = async () => {
    const res = await fetch(`/api/reglements/admin/${r._id}/piece`, { headers });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.url) window.open(d.url, "_blank", "noopener");
    else setRetour({ erreur: true, texte: d.message || "Pièce indisponible." });
  };
  return (
    <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
      {r.justificatif?.url && <div><button type="button" className={styles.btnGhost} onClick={voirPiece} style={{ minHeight: 40 }}><ExternalLink size={16} aria-hidden="true" /> Justificatif du partenaire</button></div>}
      <FormulaireRapprochement montantInitial={r.montantDeclare} deviseInitiale={r.deviseDeclaree} deviseDue={r.deviseDu} declare={r} envoi={envoi} onValider={(saisie) => appeler("confirmer", saisie)} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: ".78rem", color: "#475569", flex: "1 1 260px" }}>Motif du rejet (lu par le partenaire)
          <input type="text" maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. aucun crédit de ce montant sur le relevé" style={{ ...champ, display: "block", width: "100%" }} />
        </label>
        <button className={styles.btnGhost} disabled={envoi} onClick={() => (motif.trim().length < 5 ? setRetour({ erreur: true, texte: "Motif obligatoire pour rejeter." }) : appeler("rejeter", { motif: motif.trim() }))} style={{ minHeight: 44 }}>Rejeter</button>
      </div>
      {retour && <p role="status" style={{ margin: 0, fontSize: ".8rem", color: retour.erreur ? "#dc2626" : "#059669" }}>{retour.texte}</p>}
    </div>
  );
}

// Remboursement d'un règlement confirmé : le virement retour est fait à la
// main depuis la banque, puis enregistré ici (référence et motif obligatoires).
function Remboursement({ r, headers, onFait }) {
  const [ouvert, setOuvert] = useState(false);
  const [v, setV] = useState({ montant: "", nature: "trop_percu", montantDesimpute: "", referenceBancaire: "", motif: "" });
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const maj = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const disponible = Math.round(((r.montantConfirme || 0) - (r.montantRembourse || 0)) * 100) / 100;
  const memeDevise = r.deviseConfirmee === r.deviseDu;
  if (!(disponible > 0)) return null;
  const valider = async () => {
    if (!(Number(v.montant) > 0) || !v.referenceBancaire.trim() || v.motif.trim().length < 5) {
      setRetour({ erreur: true, texte: "Montant, référence du virement retour et motif (5 caractères au moins) sont obligatoires." }); return;
    }
    const desimpute = v.nature === "trop_percu" ? 0 : memeDevise ? Number(v.montant) : Number(v.montantDesimpute);
    setEnvoi(true); setRetour(null);
    try {
      const res = await fetch(`/api/reglements/admin/${r._id}/rembourser`, { method: "POST", headers, body: JSON.stringify({ montant: Number(v.montant), montantDesimpute: desimpute, referenceBancaire: v.referenceBancaire.trim(), motif: v.motif.trim() }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setRetour({ erreur: true, texte: d.message || `Refusé (HTTP ${res.status}).` }); return; }
      setRetour({ texte: d.message || "Remboursement enregistré." });
      onFait();
    } catch { setRetour({ erreur: true, texte: "Erreur réseau : rien n'a été enregistré." }); }
    finally { setEnvoi(false); }
  };
  if (!ouvert) return <div style={{ marginTop: 8 }}><button type="button" className={styles.btnGhost} onClick={() => setOuvert(true)} style={{ minHeight: 40 }}>Enregistrer un remboursement</button></div>;
  return (
    <div style={{ display: "grid", gap: 8, marginTop: 8, padding: 10, background: "#f8fafc", borderRadius: 8 }}>
      <span style={{ fontSize: ".78rem", color: "#475569" }}>Faites d'abord le virement retour depuis la banque de VIT GLOBAL, puis enregistrez-le ici. Au plus {montant(disponible, r.deviseConfirmee)}.</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Remboursé ({r.deviseConfirmee})
          <input type="number" min="0" step="0.01" value={v.montant} onChange={maj("montant")} style={{ ...champ, display: "block", width: 130 }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Nature
          <select value={v.nature} onChange={maj("nature")} style={{ ...champ, display: "block" }}>
            <option value="trop_percu">Trop-perçu rendu (la somme reste réglée)</option>
            <option value="annulation">Règlement annulé (la somme redevient due)</option>
          </select>
        </label>
        {v.nature === "annulation" && !memeDevise && (
          <label style={{ fontSize: ".78rem", color: "#475569" }}>Retiré de la créance ({r.deviseDu})
            <input type="number" min="0" step="0.01" value={v.montantDesimpute} onChange={maj("montantDesimpute")} style={{ ...champ, display: "block", width: 130 }} />
          </label>
        )}
        <label style={{ fontSize: ".78rem", color: "#475569", flex: "1 1 180px" }}>Référence du virement retour
          <input type="text" maxLength={120} value={v.referenceBancaire} onChange={maj("referenceBancaire")} style={{ ...champ, display: "block", width: "100%" }} />
        </label>
      </div>
      <label style={{ fontSize: ".78rem", color: "#475569" }}>Motif (lu par le partenaire)
        <input type="text" maxLength={500} value={v.motif} onChange={maj("motif")} style={{ ...champ, display: "block", width: "100%" }} />
      </label>
      <div><button className={styles.btnApprove} disabled={envoi} onClick={valider} style={{ minHeight: 44 }}>{envoi ? "…" : "Enregistrer le remboursement"}</button></div>
      {retour && <p role="status" style={{ margin: 0, fontSize: ".8rem", color: retour.erreur ? "#dc2626" : "#059669" }}>{retour.texte}</p>}
    </div>
  );
}

function Synthese({ s }) {
  if (!s) return null;
  const parType = (liste) => Object.entries(LIBELLES_CIBLE).map(([type, l]) => {
    const lignes = liste.filter((x) => x.type === type);
    return { l, texte: lignes.length ? lignes.map((x) => montant(x.montant, x.devise)).join(" + ") : "—" };
  });
  const ouvertes = (s.facturesOuvertes || []).reduce((acc, f) => ({ ...acc, [f.devise]: (acc[f.devise] || 0) + f.reste }), {});
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 14 }}>
      {parType(s.recus || []).map((x) => (
        <div key={x.l} className={styles.chartCard} style={{ margin: 0 }}>
          <div style={{ fontSize: ".75rem", color: "#64748b" }}>Reçu (confirmé) — {x.l}</div>
          <div style={{ fontWeight: 800, color: "#047857" }}>{x.texte}</div>
        </div>
      ))}
      <div className={styles.chartCard} style={{ margin: 0 }}>
        <div style={{ fontSize: ".75rem", color: "#64748b" }}>Déclaré, à vérifier</div>
        <div style={{ fontWeight: 800, color: "#b45309" }}>{(s.enVerification || []).map((x) => montant(x.montant, x.devise)).join(" + ") || "—"}</div>
      </div>
      <div className={styles.chartCard} style={{ margin: 0 }}>
        <div style={{ fontSize: ".75rem", color: "#64748b" }}>Factures restant dues</div>
        <div style={{ fontWeight: 800, color: "#b91c1c" }}>{Object.entries(ouvertes).map(([d, m]) => montant(m, d)).join(" + ") || "—"}</div>
      </div>
      <div className={styles.chartCard} style={{ margin: 0 }}>
        <div style={{ fontSize: ".75rem", color: "#64748b" }}>Commandes en attente de paiement</div>
        <div style={{ fontWeight: 800, color: "#0f1b3f" }}>{s.commandesEnAttente?.abonnements || 0} abonnement(s), {s.commandesEnAttente?.boosts || 0} mise(s) en avant, {s.commandesEnAttente?.fraisImport || 0} accompagnement(s) import</div>
      </div>
    </div>
  );
}

export function RapprochementSection({ headers }) {
  const [statut, setStatut] = useState("declare");
  const [liste, setListe] = useState([]);
  const [synthese, setSynthese] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [chargement, setChargement] = useState(true);

  const charger = useCallback(async () => {
    setChargement(true); setErreur(null);
    try {
      const [r1, r2] = await Promise.all([
        fetch(`/api/reglements/admin?statut=${statut}`, { headers }),
        fetch("/api/reglements/admin/synthese", { headers }),
      ]);
      const d1 = await r1.json().catch(() => ({}));
      if (!r1.ok) throw new Error(d1.message || `HTTP ${r1.status}`);
      setListe(d1.reglements || []);
      if (r2.ok) setSynthese(await r2.json().catch(() => null));
    } catch (e) { setErreur(e.message); } finally { setChargement(false); }
  }, [headers, statut]);
  useEffect(() => { charger(); }, [charger]);

  return (
    <div style={{ marginBottom: "2.5rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 className={styles.uiTitre}><Landmark size={16} aria-hidden="true" /> Revenus propres : virements à rapprocher{statut === "declare" && !chargement ? ` (${liste.length})` : ""}</h2>
          <p style={{ margin: 0, fontSize: ".82rem", color: "#64748b" }}>
            Sommes dues à VIT GLOBAL seulement (commissions, abonnements, mises en avant, frais d'accompagnement import). Confirmez après avoir constaté le crédit sur le compte : l'abonnement ou la mise en avant s'active alors, la facture passe réglée.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <select value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="État des règlements" style={{ ...champ, minHeight: 36 }}>
            <option value="declare">À vérifier</option>
            <option value="confirme">Confirmés</option>
            <option value="rejete">Rejetés</option>
            <option value="tous">Tous</option>
          </select>
          <button className={styles.btnRefresh} onClick={charger}>↻ Actualiser</button>
        </div>
      </div>

      <Synthese s={synthese} />
      {erreur && <p style={{ color: "#dc2626" }}>Liste indisponible : {erreur}</p>}
      {chargement ? <p style={{ color: "#64748b" }}>Chargement…</p> : liste.length === 0 ? (
        <p style={{ color: "#64748b", fontSize: ".88rem" }}>{statut === "declare" ? "Aucun virement déclaré en attente de vérification." : "Aucun règlement."}</p>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {liste.map((r) => {
            const p = r.partenaire ? `${r.partenaire.firstName || ""} ${r.partenaire.lastName || ""}`.trim() : "—";
            return (
              <div key={r._id} className={styles.chartCard} style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 800, color: "#0f172a" }}>{r.libelle || LIBELLES_CIBLE[r.cible?.type]} · <span style={{ fontFamily: "monospace" }}>{r.reference}</span> · {p}</div>
                  <div style={{ fontSize: ".78rem", color: "#64748b" }}>{r.origine === "reprise_historique" ? "Confirmé avant le circuit de règlement, repris" : r.origine === "saisie_admin" ? "Saisi par l'équipe" : "Déclaré"} le {fmtDate(r.origine === "reprise_historique" ? r.verifieLe : r.createdAt)}</div>
                </div>
                <div style={{ fontSize: ".84rem", color: "#334155", marginTop: 6, display: "grid", gap: 2 }}>
                  <div>Dû : <strong>{montant(r.montantDu, r.deviseDu)}</strong>{r.montantDeclare != null ? <> · déclaré : <strong>{montant(r.montantDeclare, r.deviseDeclaree)}</strong> (virement du {fmtDate(r.dateOperation)}{r.referenceVirement ? `, réf. ${r.referenceVirement}` : ""})</> : null}</div>
                  {r.statut === "confirme" && <div style={{ color: "#047857" }}>Reçu : {montant(r.montantConfirme, r.deviseConfirmee)}{r.deviseConfirmee !== r.deviseDu ? ` → imputé ${montant(r.montantImpute, r.deviseDu)} (taux ${r.tauxConversion}, ${r.sourceTaux})` : ""} · {r.referenceBancaire || "sans référence"} · {fmtDate(r.verifieLe)}{r.verifiePar ? ` par ${`${r.verifiePar.firstName || ""} ${r.verifiePar.lastName || ""}`.trim()}` : ""}{r.noteEcart ? ` — ${r.noteEcart}` : ""}</div>}
                  {r.statut === "rejete" && <div style={{ color: "#b91c1c" }}>Rejeté le {fmtDate(r.verifieLe)} : {r.motifRejet}</div>}
                  {(r.remboursements || []).map((x, i) => (
                    <div key={i} style={{ color: "#9a3412" }}>Remboursé {montant(x.montant, x.devise)} le {fmtDate(x.le)} · réf. {x.referenceBancaire}{x.montantDesimpute > 0 ? ` · retiré de la créance : ${montant(x.montantDesimpute, r.deviseDu)}` : " · trop-perçu"} — {x.motif}</div>
                  ))}
                </div>
                {r.statut === "declare" && <Declaration r={r} headers={headers} onFait={charger} />}
                {r.statut === "confirme" && <Remboursement r={r} headers={headers} onFait={charger} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
