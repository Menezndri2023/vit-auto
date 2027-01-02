// Relevé de compte du partenaire (lot F4, 02/01/2027) : factures VIT AUTO
// (débit) et règlements dont la réception est vérifiée (crédit), dans l'ordre,
// avec le solde courant — un compte par devise, jamais de conversion.
//   GET /api/reglements/releve?depuis=AAAA-MM-JJ&jusqua=AAAA-MM-JJ
//   GET /api/reglements/releve/pdf?depuis=…&jusqua=…
import { useCallback, useEffect, useState } from "react";
import { Download, ScrollText } from "lucide-react";
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";
import { downloadAuthFile } from "../../utils/downloadAuthFile";

const UNITES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA" };
const jour = (d) => new Date(d).toISOString().slice(0, 10);
const champ = { border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "8px 10px", fontSize: ".88rem", minHeight: 44, boxSizing: "border-box" };
const bouton = (fond, texte = "#fff") => ({ minHeight: 44, padding: "0 14px", borderRadius: 8, border: fond === "#fff" ? "1.5px solid #cbd5e1" : "none", background: fond, color: texte, fontWeight: 700, fontSize: ".85rem", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });

export default function ReleveCompte({ token }) {
  const { t, lang } = useI18n();
  const locale = localeDe(lang);
  const maintenant = new Date();
  const [periode, setPeriode] = useState({
    depuis: jour(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - 11, 1)),
    jusqua: jour(maintenant),
  });
  const [releve, setReleve] = useState(null);
  const [erreur, setErreur] = useState(null);

  const requete = `depuis=${periode.depuis}&jusqua=${periode.jusqua}`;
  const charger = useCallback(async () => {
    if (!token) return;
    setErreur(null);
    try {
      const r = await fetch(`/api/reglements/releve?${requete}`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      // Réponse incomplète (ancien serveur, relais) : jamais de plantage de l'onglet Finances.
      setReleve({ ...d, devises: Array.isArray(d.devises) ? d.devises : [] });
    } catch (e) { setErreur(e.message); }
  }, [token, requete]);
  // Chargement initial seulement : un changement de dates attend « Afficher ».
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); }, [token]);

  const montant = (n, devise) => `${Number(n || 0).toLocaleString(locale, { maximumFractionDigits: 2 })} ${UNITES[devise] || devise}`;
  const date = (d) => new Date(d).toLocaleDateString(locale, { timeZone: "UTC" });
  const nomMois = (m, a) => new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const libelle = (l) => {
    switch (l.nature) {
      case "facture": return `${t("rdc.facture", { mois: nomMois(l.mois, l.annee) })}${l.entite ? ` — ${l.entite}` : ""}`;
      case "annulation": return `${t("rdc.annulation")}${l.motif ? ` — ${l.motif}` : ""}`;
      case "reglement": return `${t("rdc.reglement")}${l.referenceBancaire ? ` — ${t("rdc.refBanque", { ref: l.referenceBancaire })}` : ""}`;
      case "remboursement": return `${t("rdc.remboursement")}${l.motif ? ` — ${l.motif}` : ""}`;
      default: return t("rdc.commande");
    }
  };
  const pdf = async () => {
    const r = await downloadAuthFile(`/api/reglements/releve/pdf?${requete}`, `releve-vit-auto-${periode.jusqua}.pdf`, token);
    if (!r.ok) setErreur(r.message);
  };

  return (
    <section aria-labelledby="releve-compte-titre" style={{ display: "grid", gap: 12 }} data-releve-compte>
      <div>
        <h3 id="releve-compte-titre" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}><ScrollText size={18} aria-hidden="true" /> {t("rdc.titre")}</h3>
        <p style={{ margin: "4px 0 0", fontSize: ".82rem", color: "#64748b" }}>{t("rdc.intro")}</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); charger(); }} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ fontSize: ".78rem", color: "#475569", display: "grid", gap: 4 }}>{t("rdc.du")}
          <input type="date" value={periode.depuis} max={periode.jusqua} onChange={(e) => setPeriode((p) => ({ ...p, depuis: e.target.value }))} style={champ} required />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569", display: "grid", gap: 4 }}>{t("rdc.au")}
          <input type="date" value={periode.jusqua} min={periode.depuis} onChange={(e) => setPeriode((p) => ({ ...p, jusqua: e.target.value }))} style={champ} required />
        </label>
        <button type="submit" style={bouton("#0f1b3f")}>{t("rdc.afficher")}</button>
        <button type="button" onClick={pdf} style={bouton("#fff", "#0f1b3f")}><Download size={16} aria-hidden="true" /> {t("rdc.pdf")}</button>
      </form>

      {erreur && <p role="alert" style={{ margin: 0, color: "#b91c1c", fontSize: ".86rem" }}>{t("rdc.indispo", { erreur })}</p>}
      {!releve && !erreur && <p style={{ margin: 0, color: "#64748b", fontSize: ".86rem" }}>{t("rdc.chargement")}</p>}
      {releve && releve.devises.length === 0 && <p style={{ margin: 0, color: "#64748b", fontSize: ".86rem" }}>{t("rdc.vide")}</p>}
      {releve?.devises.map((c) => (
        <div key={c.devise} data-compte={c.devise} style={{ border: "1px solid #e2e8f0", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ padding: "10px 12px", background: "#f8fafc", fontWeight: 800, fontSize: ".9rem" }}>{t("rdc.compteEn", { devise: UNITES[c.devise] || c.devise })}</div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".84rem", minWidth: 520 }}>
              <thead>
                <tr style={{ textAlign: "start", color: "#475569" }}>
                  <th scope="col" style={{ padding: "8px 12px", textAlign: "start" }}>{t("rdc.date")}</th>
                  <th scope="col" style={{ padding: "8px 12px", textAlign: "start" }}>{t("rdc.operation")}</th>
                  <th scope="col" style={{ padding: "8px 12px", textAlign: "end" }}>{t("rdc.debit")}</th>
                  <th scope="col" style={{ padding: "8px 12px", textAlign: "end" }}>{t("rdc.credit")}</th>
                  <th scope="col" style={{ padding: "8px 12px", textAlign: "end" }}>{t("rdc.solde")}</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ background: "#fbfcfe", color: "#475569" }}>
                  <td style={{ padding: "8px 12px" }}>{date(releve.depuis)}</td>
                  <td style={{ padding: "8px 12px" }}>{t("rdc.ouverture")}</td>
                  <td /><td />
                  <td style={{ padding: "8px 12px", textAlign: "end", whiteSpace: "nowrap" }}>{montant(c.soldeOuverture, c.devise)}</td>
                </tr>
                {c.lignes.map((l, i) => (
                  <tr key={`${l.reference}-${l.nature}-${i}`} style={{ borderTop: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "8px 12px", whiteSpace: "nowrap" }}>{date(l.date)}</td>
                    <td style={{ padding: "8px 12px" }}>{libelle(l)}<div style={{ fontSize: ".74rem", color: "#94a3b8" }}>{l.reference}</div></td>
                    <td style={{ padding: "8px 12px", textAlign: "end", whiteSpace: "nowrap" }}>{l.debit ? montant(l.debit, c.devise) : ""}</td>
                    <td style={{ padding: "8px 12px", textAlign: "end", whiteSpace: "nowrap", color: l.credit ? "#047857" : undefined }}>{l.credit ? montant(l.credit, c.devise) : ""}</td>
                    <td style={{ padding: "8px 12px", textAlign: "end", whiteSpace: "nowrap", fontWeight: 700 }}>{montant(l.solde, c.devise)}</td>
                  </tr>
                ))}
                <tr style={{ borderTop: "1px solid #e2e8f0", fontWeight: 700, background: "#f8fafc" }}>
                  <td />
                  <td style={{ padding: "8px 12px" }}>{t("rdc.totaux")}</td>
                  <td style={{ padding: "8px 12px", textAlign: "end", whiteSpace: "nowrap" }}>{montant(c.totalDebit, c.devise)}</td>
                  <td style={{ padding: "8px 12px", textAlign: "end", whiteSpace: "nowrap" }}>{montant(c.totalCredit, c.devise)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "10px 12px", fontWeight: 800,
            background: c.soldeCloture > 0 ? "#fff1ec" : "#ecfdf5", color: c.soldeCloture > 0 ? "#c2410c" : "#047857" }}>
            <span>{c.soldeCloture > 0 ? t("rdc.soldeDu") : c.soldeCloture < 0 ? t("rdc.soldeFaveur") : t("rdc.solde0")}</span>
            <span>{montant(Math.abs(c.soldeCloture), c.devise)}</span>
          </div>
        </div>
      ))}
      {releve?.devises.length > 1 && <p style={{ margin: 0, fontSize: ".76rem", color: "#64748b" }}>{t("rdc.noteDevises")}</p>}
    </section>
  );
}
