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
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";

const STATUTS = {
  pending: { l: "sdv.st.pending", c: "#b45309", bg: "#fef3c7" },
  partially_paid: { l: "sdv.st.partially_paid", c: "#b45309", bg: "#fef3c7" },
  overdue: { l: "sdv.st.overdue", c: "#b91c1c", bg: "#fee2e2" },
  paid: { l: "sdv.st.paid", c: "#047857", bg: "#dcfce7" },
  disputed: { l: "sdv.st.disputed", c: "#1e3a6e", bg: "#eef1f8" },
};
const STATUTS_REGLEMENT = {
  declare: { l: "sdv.rg.declare", c: "#b45309", Icone: Clock },
  confirme: { l: "sdv.rg.confirme", c: "#047857", Icone: CheckCircle2 },
  rejete: { l: "sdv.rg.rejete", c: "#b91c1c", Icone: XCircle },
};
const MAX_OCTETS = 8 * 1024 * 1024;
// Montants et dates dans la langue de la page (langue lue sur <html lang>, posée par I18nProvider).
const locale = () => localeDe(typeof document !== "undefined" ? document.documentElement.lang : "fr");
const montant = (n, d) => `${Number(n || 0).toLocaleString(locale(), { maximumFractionDigits: 2 })} ${d || "USD"}`;
const date = (d) => (d ? new Date(d).toLocaleDateString(locale()) : "—");
const champ = { border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "9px 10px", fontSize: ".88rem", minHeight: 44, boxSizing: "border-box", width: "100%" };
const bouton = (fond, texte = "#fff") => ({ minHeight: 44, padding: "0 16px", borderRadius: 8, border: "none", background: fond, color: texte, fontWeight: 700, fontSize: ".85rem", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });

function lireFichier(fichier, messageErreur) {
  return new Promise((ok, ko) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result);
    lecteur.onerror = () => ko(new Error(messageErreur));
    lecteur.readAsDataURL(fichier);
  });
}

function Declaration({ due, devises, token, onFait }) {
  const { t } = useI18n();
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
    if (!(Number(valeurs.montant) > 0)) { setRetour({ erreur: true, texte: t("sdv.indiquerMontant") }); return; }
    if (fichier && fichier.size > MAX_OCTETS) { setRetour({ erreur: true, texte: t("sdv.tropLourd") }); return; }
    setEnvoi(true);
    try {
      const justificatif = fichier ? { fichier: await lireFichier(fichier, t("sdv.lecture")), nom: fichier.name } : undefined;
      const r = await fetch("/api/reglements/declarer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ cible: { type: due.type, id: due.id, entree: due.entree }, ...valeurs, montant: Number(valeurs.montant), justificatif }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setRetour({ erreur: true, texte: d.message || t("sdv.refuse", { code: r.status }) }); return; }
      setRetour({ texte: d.message || t("sdv.declare") });
      onFait();
    } catch (err) { setRetour({ erreur: true, texte: err.message || t("sdv.reseau") }); }
    finally { setEnvoi(false); }
  };

  return (
    <form onSubmit={envoyer} style={{ display: "grid", gap: 10, marginTop: 10, padding: 12, background: "#f8fafc", borderRadius: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>{t("sdv.montantVire")}
          <input type="number" min="0" step="0.01" value={valeurs.montant} onChange={maj("montant")} style={champ} required />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>{t("sdv.devise")}
          <select value={valeurs.devise} onChange={maj("devise")} style={champ}>
            {devises.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>{t("sdv.dateVirement")}
          <input type="date" value={valeurs.dateOperation} max={new Date().toISOString().slice(0, 10)} onChange={maj("dateOperation")} style={champ} required />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>{t("sdv.refBanque")}
          <input type="text" maxLength={120} value={valeurs.referenceVirement} onChange={maj("referenceVirement")} style={champ} />
        </label>
      </div>
      <label style={{ fontSize: ".78rem", color: "#475569" }}>{t("sdv.justificatif")}
        <input type="file" accept="image/*,application/pdf" onChange={(e) => setFichier(e.target.files?.[0] || null)} style={{ ...champ, padding: 8 }} />
      </label>
      <p style={{ margin: 0, fontSize: ".76rem", color: "#64748b" }}>
        {t("sdv.pasReglement")}
      </p>
      <div><button type="submit" disabled={envoi} style={bouton("#0f1b3f")}><Send size={16} aria-hidden="true" /> {envoi ? t("sdv.envoi") : t("sdv.declarer")}</button></div>
      {retour && <p role="status" style={{ margin: 0, fontSize: ".82rem", color: retour.erreur ? "#b91c1c" : "#047857" }}>{retour.texte}</p>}
    </form>
  );
}

export default function SommesDuesVitAuto({ token }) {
  const { t } = useI18n();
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

  if (erreur) return <p style={{ color: "#b91c1c", fontSize: ".88rem" }}>{t("sdv.indispo", { erreur })}</p>;
  if (!donnees) return <p style={{ color: "#64748b", fontSize: ".88rem" }}>{t("sdv.chargement")}</p>;

  const { coordonnees, dues = [], reglements = [], aFacturer = [] } = donnees;
  const ouvertes = dues.filter((d) => d.reste > 0 && d.statut !== "paid");
  const recu = async (r) => {
    const res = await downloadAuthFile(`/api/reglements/${r._id}/recu`, `recu-${r.reference}.pdf`, token);
    if (!res.ok) setErreur(res.message);
  };

  return (
    <section aria-labelledby="sommes-dues-titre" style={{ display: "grid", gap: 14 }}>
      <div>
        <h3 id="sommes-dues-titre" style={{ margin: 0 }}>{t("sdv.titre")}</h3>
        <p style={{ margin: "4px 0 0", fontSize: ".82rem", color: "#64748b" }}>
          {t("sdv.intro")}
        </p>
      </div>

      <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, color: "#0f1b3f" }}><Landmark size={18} aria-hidden="true" /> {t("sdv.virement")}</div>
        {coordonnees?.renseignees ? (
          <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "4px 12px", margin: "10px 0 0", fontSize: ".86rem", wordBreak: "break-word" }}>
            <dt style={{ color: "#64748b" }}>{t("sdv.beneficiaire")}</dt><dd style={{ margin: 0, fontWeight: 700 }}>{coordonnees.beneficiaire}</dd>
            <dt style={{ color: "#64748b" }}>{t("sdv.banque")}</dt><dd style={{ margin: 0 }}>{coordonnees.banque}</dd>
            {coordonnees.rib && <><dt style={{ color: "#64748b" }}>RIB</dt><dd style={{ margin: 0, fontFamily: "monospace" }}>{coordonnees.rib}</dd></>}
            {coordonnees.iban && <><dt style={{ color: "#64748b" }}>IBAN</dt><dd style={{ margin: 0, fontFamily: "monospace" }}>{coordonnees.iban}</dd></>}
            {coordonnees.bic && <><dt style={{ color: "#64748b" }}>BIC / SWIFT</dt><dd style={{ margin: 0, fontFamily: "monospace" }}>{coordonnees.bic}</dd></>}
            <dt style={{ color: "#64748b" }}>{t("sdv.devises")}</dt><dd style={{ margin: 0 }}>{coordonnees.devises.join(", ")}</dd>
            {coordonnees.instructions && <><dt style={{ color: "#64748b" }}>{t("sdv.instructions")}</dt><dd style={{ margin: 0 }}>{coordonnees.instructions}</dd></>}
            {coordonnees.contact && <><dt style={{ color: "#64748b" }}>{t("sdv.difficulte")}</dt><dd style={{ margin: 0 }}>{coordonnees.contact}</dd></>}
          </dl>
        ) : (
          <p style={{ margin: "8px 0 0", fontSize: ".86rem", color: "#475569" }}>
            {t("sdv.nonPubliees")}
          </p>
        )}
        <p style={{ margin: "10px 0 0", fontSize: ".8rem", color: "#475569" }}>{t("sdv.reference")}</p>
      </div>

      {/* Formules et mises en avant commandées, reprises sur la prochaine
          facture (01/01/2027) : rien à virer avant la facture. */}
      {aFacturer.length > 0 && (
        <div data-a-facturer style={{ border: "1px dashed #94a3b8", borderRadius: 12, padding: 14, background: "#f8fafc" }}>
          <div style={{ fontWeight: 800, color: "#0f1b3f" }}>{t("sdv.aFacturer")}</div>
          <p style={{ margin: "4px 0 8px", fontSize: ".8rem", color: "#475569" }}>{t("sdv.aFacturerTxt")}</p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
            {aFacturer.map((c) => (
              <li key={c.reference} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: ".86rem" }}>
                <span>
                  {c.libelle} <span style={{ color: "#64748b", fontFamily: "monospace", fontSize: ".78rem" }}>{c.reference}</span>
                  {/* Mois de facturation : celui où la commande démarre (un relais
                      d'Offre Fondateur commandé en janvier pour février → février). */}
                  {c.le && <span style={{ color: "#64748b", fontSize: ".78rem" }} data-mois-facture> · {t("sdv.factureDe", { mois: new Date(c.le).toLocaleDateString(locale(), { month: "long", year: "numeric" }) })}</span>}
                </span>
                <strong>{montant(c.montant, c.devise)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ouvertes.length === 0 ? (
        <p style={{ margin: 0, fontSize: ".88rem", color: "#047857" }}>{t("sdv.rien")}</p>
      ) : ouvertes.map((d) => {
        const st = STATUTS[d.statut] || STATUTS.pending;
        const cle = `${d.type}:${d.id}:${d.entree || ""}`;
        return (
          <div key={cle} style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 800, color: "#0f172a" }}>{d.libelle}</div>
                <div style={{ fontSize: ".8rem", color: "#475569" }}>{t("sdv.refDue")} <strong style={{ fontFamily: "monospace" }}>{d.reference}</strong>{d.echeance ? t("sdv.echeance", { date: date(d.echeance) }) : ""}</div>
              </div>
              <span style={{ alignSelf: "flex-start", padding: "3px 10px", borderRadius: 999, background: st.bg, color: st.c, fontSize: ".75rem", fontWeight: 700 }}>{t(st.l)}</span>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8, fontSize: ".86rem" }}>
              <span>{t("sdv.du")} <strong>{montant(d.du, d.devise)}</strong></span>
              {d.regle > 0 && <span>{t("sdv.confirme")} <strong>{montant(d.regle, d.devise)}</strong></span>}
              <span>{t("sdv.reste")} <strong style={{ color: "#b91c1c" }}>{montant(d.reste, d.devise)}</strong></span>
            </div>
            {d.enVerification?.length > 0 && (
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: ".8rem", color: "#b45309" }}>
                {d.enVerification.map((v) => <li key={v._id}>{t("sdv.enVerif", { montant: montant(v.montantDeclare, v.deviseDeclaree), date: date(v.dateOperation) })}</li>)}
              </ul>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              {d.statut !== "disputed" && coordonnees?.renseignees && (
                <button type="button" onClick={() => setOuverte(ouverte === cle ? null : cle)} style={bouton("#ff4d2d")} aria-expanded={ouverte === cle}>
                  <Send size={16} aria-hidden="true" /> {t("sdv.jaiVire")}
                </button>
              )}
              {d.pdf && (
                <button type="button" onClick={async () => { const r = await downloadAuthFile(d.pdf, `facture-${d.reference}.pdf`, token); if (!r.ok) setErreur(r.message); }} style={bouton("#e2e8f0", "#0f172a")}>
                  <Download size={16} aria-hidden="true" /> {t("sdv.facturePdf")}
                </button>
              )}
            </div>
            {d.statut === "disputed" && <p style={{ margin: "8px 0 0", fontSize: ".8rem", color: "#1e3a6e" }}>{t("sdv.contestee")}</p>}
            {ouverte === cle && <Declaration due={d} devises={coordonnees.devises} token={token} onFait={() => { setOuverte(null); charger(); }} />}
          </div>
        );
      })}

      {reglements.length > 0 && (
        <div>
          <h4 style={{ margin: "6px 0 8px" }}>{t("sdv.historique")}</h4>
          <div style={{ display: "grid", gap: 8 }}>
            {reglements.map((r) => {
              const s = STATUTS_REGLEMENT[r.statut] || STATUTS_REGLEMENT.declare;
              return (
                <div key={r._id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", border: "1px solid #f1f5f9", borderRadius: 10, padding: "8px 12px", fontSize: ".83rem" }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{r.libelle || r.reference} <span style={{ fontFamily: "monospace", color: "#64748b", fontWeight: 400 }}>{r.reference}</span></div>
                    <div style={{ color: "#475569" }}>
                      {r.statut === "confirme" ? t("sdv.recuLe", { montant: montant(r.montantConfirme, r.deviseConfirmee), date: date(r.verifieLe) }) : t("sdv.declareLe", { montant: montant(r.montantDeclare, r.deviseDeclaree), date: date(r.dateOperation) })}
                      {r.motifRejet ? ` — ${r.motifRejet}` : ""}
                    </div>
                    {(r.remboursements || []).map((x, i) => (
                      <div key={i} style={{ color: "#9a3412" }}>{t("sdv.rembourse", { montant: montant(x.montant, x.devise), date: date(x.le), ref: x.referenceBancaire, motif: x.motif })}</div>
                    ))}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: s.c, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}><s.Icone size={16} aria-hidden="true" /> {t(s.l)}</span>
                    {r.statut === "confirme" && <button type="button" onClick={() => recu(r)} style={bouton("#e2e8f0", "#0f172a")}><Download size={16} aria-hidden="true" /> {t("sdv.recu")}</button>}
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
