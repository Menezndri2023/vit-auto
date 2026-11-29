// Sommes dues À VIT AUTO par le partenaire (référentiel financier v1.0 du
// 2026-11-28, circuit A) : factures de commissions, commandes d'abonnement et
// de mise en avant. Le partenaire y lit les coordonnées de virement et la
// référence à indiquer, déclare son virement, suit sa vérification et
// télécharge le reçu une fois la réception constatée.
// Les paiements de ses propres clients ne passent jamais par ici.
//   GET  /api/reglements/mine
//   POST /api/reglements/declarer   { cible, montant, devise, dateOperation, referenceVirement, justificatif }
//   GET  /api/reglements/:id/recu
import { useCallback, useEffect, useState } from "react";
import { Landmark, Send, Download, Clock, CheckCircle2, XCircle } from "lucide-react";
import { downloadAuthFile } from "../../utils/downloadAuthFile";

const STATUTS = {
  pending: { l: "À régler", c: "#b45309", bg: "#fef3c7" },
  partially_paid: { l: "Partiellement réglée", c: "#b45309", bg: "#fef3c7" },
  overdue: { l: "En retard", c: "#b91c1c", bg: "#fee2e2" },
  paid: { l: "Réglée", c: "#047857", bg: "#dcfce7" },
  disputed: { l: "Contestée", c: "#7c3aed", bg: "#ede9fe" },
};
const STATUTS_REGLEMENT = {
  declare: { l: "En vérification", c: "#b45309", Icone: Clock },
  confirme: { l: "Reçu, confirmé", c: "#047857", Icone: CheckCircle2 },
  rejete: { l: "Non retrouvé", c: "#b91c1c", Icone: XCircle },
};
const MAX_OCTETS = 8 * 1024 * 1024;
const montant = (n, d) => `${Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${d || "USD"}`;
const date = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");
const champ = { border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "9px 10px", fontSize: ".88rem", minHeight: 44, boxSizing: "border-box", width: "100%" };
const bouton = (fond, texte = "#fff") => ({ minHeight: 44, padding: "0 16px", borderRadius: 8, border: "none", background: fond, color: texte, fontWeight: 700, fontSize: ".85rem", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });

function lireFichier(fichier) {
  return new Promise((ok, ko) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result);
    lecteur.onerror = () => ko(new Error("Lecture du fichier impossible."));
    lecteur.readAsDataURL(fichier);
  });
}

function Declaration({ due, devises, token, onFait }) {
  const [valeurs, setValeurs] = useState({
    montant: String(due.reste || ""), devise: devises.includes(due.devise) ? due.devise : devises[0] || "",
    dateOperation: new Date().toISOString().slice(0, 10), referenceVirement: "",
  });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const maj = (k) => (e) => setValeurs((v) => ({ ...v, [k]: e.target.value }));

  const envoyer = async (e) => {
    e.preventDefault();
    setRetour(null);
    if (!(Number(valeurs.montant) > 0)) { setRetour({ erreur: true, texte: "Indiquez le montant viré." }); return; }
    if (fichier && fichier.size > MAX_OCTETS) { setRetour({ erreur: true, texte: "Justificatif trop lourd (8 Mo au plus)." }); return; }
    setEnvoi(true);
    try {
      const justificatif = fichier ? { fichier: await lireFichier(fichier), nom: fichier.name } : undefined;
      const r = await fetch("/api/reglements/declarer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ cible: { type: due.type, id: due.id, entree: due.entree }, ...valeurs, montant: Number(valeurs.montant), justificatif }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setRetour({ erreur: true, texte: d.message || `Refusé (HTTP ${r.status}).` }); return; }
      setRetour({ texte: d.message || "Virement déclaré." });
      onFait();
    } catch (err) { setRetour({ erreur: true, texte: err.message || "Erreur réseau : rien n'a été envoyé." }); }
    finally { setEnvoi(false); }
  };

  return (
    <form onSubmit={envoyer} style={{ display: "grid", gap: 10, marginTop: 10, padding: 12, background: "#f8fafc", borderRadius: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Montant viré
          <input type="number" min="0" step="0.01" value={valeurs.montant} onChange={maj("montant")} style={champ} required />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Devise
          <select value={valeurs.devise} onChange={maj("devise")} style={champ}>
            {devises.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Date du virement
          <input type="date" value={valeurs.dateOperation} max={new Date().toISOString().slice(0, 10)} onChange={maj("dateOperation")} style={champ} required />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>Référence de votre banque (facultatif)
          <input type="text" maxLength={120} value={valeurs.referenceVirement} onChange={maj("referenceVirement")} style={champ} />
        </label>
      </div>
      <label style={{ fontSize: ".78rem", color: "#475569" }}>Justificatif (facultatif, image ou PDF)
        <input type="file" accept="image/*,application/pdf" onChange={(e) => setFichier(e.target.files?.[0] || null)} style={{ ...champ, padding: 8 }} />
      </label>
      <p style={{ margin: 0, fontSize: ".76rem", color: "#64748b" }}>
        Votre déclaration ne vaut pas règlement : la somme reste due jusqu'à ce que l'équipe ait constaté la réception sur le compte de VIT AUTO.
      </p>
      <div><button type="submit" disabled={envoi} style={bouton("#0f1b3f")}><Send size={16} aria-hidden="true" /> {envoi ? "Envoi…" : "Déclarer ce virement"}</button></div>
      {retour && <p role="status" style={{ margin: 0, fontSize: ".82rem", color: retour.erreur ? "#b91c1c" : "#047857" }}>{retour.texte}</p>}
    </form>
  );
}

export default function SommesDuesVitAuto({ token }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [ouverte, setOuverte] = useState(null);

  const charger = useCallback(async () => {
    if (!token) return;
    setErreur(null);
    try {
      const r = await fetch("/api/reglements/mine", { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      setDonnees(d);
    } catch (e) { setErreur(e.message); }
  }, [token]);
  useEffect(() => { charger(); }, [charger]);

  if (erreur) return <p style={{ color: "#b91c1c", fontSize: ".88rem" }}>Sommes dues indisponibles : {erreur}</p>;
  if (!donnees) return <p style={{ color: "#64748b", fontSize: ".88rem" }}>Chargement des sommes dues…</p>;

  const { coordonnees, dues = [], reglements = [] } = donnees;
  const ouvertes = dues.filter((d) => d.reste > 0 && d.statut !== "paid");
  const recu = async (r) => {
    const res = await downloadAuthFile(`/api/reglements/${r._id}/recu`, `recu-${r.reference}.pdf`, token);
    if (!res.ok) setErreur(res.message);
  };

  return (
    <section aria-labelledby="sommes-dues-titre" style={{ display: "grid", gap: 14 }}>
      <div>
        <h3 id="sommes-dues-titre" style={{ margin: 0 }}>Sommes dues à VIT AUTO</h3>
        <p style={{ margin: "4px 0 0", fontSize: ".82rem", color: "#64748b" }}>
          Abonnements, mises en avant et commissions. Les paiements de vos clients ne passent pas par ici.
        </p>
      </div>

      <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, color: "#0f1b3f" }}><Landmark size={18} aria-hidden="true" /> Régler par virement</div>
        {coordonnees?.renseignees ? (
          <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "4px 12px", margin: "10px 0 0", fontSize: ".86rem", wordBreak: "break-word" }}>
            <dt style={{ color: "#64748b" }}>Bénéficiaire</dt><dd style={{ margin: 0, fontWeight: 700 }}>{coordonnees.beneficiaire}</dd>
            <dt style={{ color: "#64748b" }}>Banque</dt><dd style={{ margin: 0 }}>{coordonnees.banque}</dd>
            {coordonnees.rib && <><dt style={{ color: "#64748b" }}>RIB</dt><dd style={{ margin: 0, fontFamily: "monospace" }}>{coordonnees.rib}</dd></>}
            {coordonnees.iban && <><dt style={{ color: "#64748b" }}>IBAN</dt><dd style={{ margin: 0, fontFamily: "monospace" }}>{coordonnees.iban}</dd></>}
            {coordonnees.bic && <><dt style={{ color: "#64748b" }}>BIC / SWIFT</dt><dd style={{ margin: 0, fontFamily: "monospace" }}>{coordonnees.bic}</dd></>}
            <dt style={{ color: "#64748b" }}>Devises</dt><dd style={{ margin: 0 }}>{coordonnees.devises.join(", ")}</dd>
            {coordonnees.instructions && <><dt style={{ color: "#64748b" }}>Instructions</dt><dd style={{ margin: 0 }}>{coordonnees.instructions}</dd></>}
            {coordonnees.contact && <><dt style={{ color: "#64748b" }}>En cas de difficulté</dt><dd style={{ margin: 0 }}>{coordonnees.contact}</dd></>}
          </dl>
        ) : (
          <p style={{ margin: "8px 0 0", fontSize: ".86rem", color: "#475569" }}>
            Les coordonnées de virement ne sont pas encore publiées : contactez le support avant tout virement.
          </p>
        )}
        <p style={{ margin: "10px 0 0", fontSize: ".8rem", color: "#475569" }}>Indiquez toujours la <strong>référence</strong> de la facture ou de la commande dans le libellé de votre virement.</p>
      </div>

      {ouvertes.length === 0 ? (
        <p style={{ margin: 0, fontSize: ".88rem", color: "#047857" }}>Rien à régler pour le moment.</p>
      ) : ouvertes.map((d) => {
        const st = STATUTS[d.statut] || STATUTS.pending;
        const cle = `${d.type}:${d.id}:${d.entree || ""}`;
        return (
          <div key={cle} style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 800, color: "#0f172a" }}>{d.libelle}</div>
                <div style={{ fontSize: ".8rem", color: "#475569" }}>Référence : <strong style={{ fontFamily: "monospace" }}>{d.reference}</strong>{d.echeance ? ` · échéance ${date(d.echeance)}` : ""}</div>
              </div>
              <span style={{ alignSelf: "flex-start", padding: "3px 10px", borderRadius: 999, background: st.bg, color: st.c, fontSize: ".75rem", fontWeight: 700 }}>{st.l}</span>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8, fontSize: ".86rem" }}>
              <span>Dû : <strong>{montant(d.du, d.devise)}</strong></span>
              {d.regle > 0 && <span>Confirmé : <strong>{montant(d.regle, d.devise)}</strong></span>}
              <span>Reste : <strong style={{ color: "#b91c1c" }}>{montant(d.reste, d.devise)}</strong></span>
            </div>
            {d.enVerification?.length > 0 && (
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: ".8rem", color: "#b45309" }}>
                {d.enVerification.map((v) => <li key={v._id}>Virement de {montant(v.montantDeclare, v.deviseDeclaree)} du {date(v.dateOperation)} : en vérification</li>)}
              </ul>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              {d.statut !== "disputed" && coordonnees?.renseignees && (
                <button type="button" onClick={() => setOuverte(ouverte === cle ? null : cle)} style={bouton("#ff4d2d")} aria-expanded={ouverte === cle}>
                  <Send size={16} aria-hidden="true" /> J'ai fait un virement
                </button>
              )}
              {d.pdf && (
                <button type="button" onClick={async () => { const r = await downloadAuthFile(d.pdf, `facture-${d.reference}.pdf`, token); if (!r.ok) setErreur(r.message); }} style={bouton("#e2e8f0", "#0f172a")}>
                  <Download size={16} aria-hidden="true" /> Facture PDF
                </button>
              )}
            </div>
            {d.statut === "disputed" && <p style={{ margin: "8px 0 0", fontSize: ".8rem", color: "#7c3aed" }}>Facture contestée : l'équipe finance revient vers vous avant tout règlement.</p>}
            {ouverte === cle && <Declaration due={d} devises={coordonnees.devises} token={token} onFait={() => { setOuverte(null); charger(); }} />}
          </div>
        );
      })}

      {reglements.length > 0 && (
        <div>
          <h4 style={{ margin: "6px 0 8px" }}>Historique de vos règlements</h4>
          <div style={{ display: "grid", gap: 8 }}>
            {reglements.map((r) => {
              const s = STATUTS_REGLEMENT[r.statut] || STATUTS_REGLEMENT.declare;
              return (
                <div key={r._id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", border: "1px solid #f1f5f9", borderRadius: 10, padding: "8px 12px", fontSize: ".83rem" }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{r.libelle || r.reference} <span style={{ fontFamily: "monospace", color: "#64748b", fontWeight: 400 }}>{r.reference}</span></div>
                    <div style={{ color: "#475569" }}>
                      {r.statut === "confirme" ? `Reçu : ${montant(r.montantConfirme, r.deviseConfirmee)} le ${date(r.verifieLe)}` : `Déclaré : ${montant(r.montantDeclare, r.deviseDeclaree)} (virement du ${date(r.dateOperation)})`}
                      {r.motifRejet ? ` — ${r.motifRejet}` : ""}
                    </div>
                    {(r.remboursements || []).map((x, i) => (
                      <div key={i} style={{ color: "#9a3412" }}>Remboursé par VIT GLOBAL : {montant(x.montant, x.devise)} le {date(x.le)} (réf. {x.referenceBancaire}) — {x.motif}</div>
                    ))}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: s.c, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}><s.Icone size={16} aria-hidden="true" /> {s.l}</span>
                    {r.statut === "confirme" && <button type="button" onClick={() => recu(r)} style={bouton("#e2e8f0", "#0f172a")}><Download size={16} aria-hidden="true" /> Reçu</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
