import { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, AlertTriangle } from "lucide-react";
import { BoutonActualiser, EnTeteSection, MOIS } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { useCurrency } from "../../../context/CurrencyContext";
import { downloadAuthFile } from "../../../utils/downloadAuthFile";

// ═══════════════════════════════════════════════════════════════════════════
// Tableau de bord financier (lot F4, 02/01/2027) — Finance › Tableau de bord
// ═══════════════════════════════════════════════════════════════════════════
// Une carte PAR DEVISE, jamais de total toutes devises (zéro conversion) :
// à facturer (prochaine facture mensuelle), facturé et encaissé du mois, reste
// dû dont en retard, virements en vérification ; facturé et encaissé sur
// 12 mois ; partenaires qui doivent le plus, avec leur relevé de compte.
//   GET /api/reglements/admin/tableau
//   GET /api/reglements/admin/releve/:partnerId/pdf

const gris = { color: "#64748b", fontSize: ".8rem" };
const libelleMois = (cle) => { const [a, m] = cle.split("-").map(Number); return `${MOIS[m - 1]} ${String(a).slice(2)}`; };

function Chiffre({ titre, valeur, detail, alerte = false }) {
  return (
    <div style={{ background: alerte ? "#fef2f2" : "#f8fafc", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
      <div style={gris}>{titre}</div>
      <div style={{ fontWeight: 800, fontSize: "1.05rem", color: alerte ? "#b91c1c" : "#0f1b3f", overflowWrap: "anywhere" }}>{valeur}</div>
      {detail && <div style={{ ...gris, fontSize: ".75rem" }}>{detail}</div>}
    </div>
  );
}

// Facturé (marine) et encaissé (vert) mois par mois, à l'échelle de la devise.
function Barres({ mois, fmt }) {
  const max = Math.max(1, ...mois.flatMap((m) => [m.facture, m.encaisse]));
  return (
    <div role="img" aria-label="Facturé et encaissé sur douze mois" style={{ display: "grid", gridTemplateColumns: `repeat(${mois.length}, minmax(0, 1fr))`, gap: 4, alignItems: "end", height: 120, marginTop: 8 }}>
      {mois.map((m) => (
        <div key={m.mois} title={`${libelleMois(m.mois)} — facturé ${fmt(m.facture)}, encaissé ${fmt(m.encaisse)}`}
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, height: "100%", justifyContent: "flex-end" }}>
          <div style={{ display: "flex", gap: 2, alignItems: "flex-end", height: 92, width: "100%", justifyContent: "center" }}>
            <span style={{ width: "40%", maxWidth: 12, height: `${(m.facture / max) * 100}%`, minHeight: m.facture ? 2 : 0, background: "#1e3a6e", borderRadius: "3px 3px 0 0" }} />
            <span style={{ width: "40%", maxWidth: 12, height: `${(m.encaisse / max) * 100}%`, minHeight: m.encaisse ? 2 : 0, background: "#059669", borderRadius: "3px 3px 0 0" }} />
          </div>
          <span style={{ fontSize: ".62rem", color: "#64748b", whiteSpace: "nowrap" }}>{libelleMois(m.mois)}</span>
        </div>
      ))}
    </div>
  );
}

function CarteDevise({ d, fmtDevise }) {
  const fmt = (n) => fmtDevise(n || 0, d.devise);
  const af = d.aFacturer;
  return (
    <div className={styles.chartCard} style={{ marginBottom: 16 }} data-devise={d.devise}>
      <h3 className={styles.chartTitle} style={{ marginBottom: 10 }}>Compte en {d.devise}</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <Chiffre titre="À facturer" valeur={fmt(af.total)}
          detail={[af.commissions && `commissions ${fmt(af.commissions)}`, af.abonnements && `formules ${fmt(af.abonnements)}`, af.misesEnAvant && `mises en avant ${fmt(af.misesEnAvant)}`].filter(Boolean).join(" · ") || "rien en attente"} />
        <Chiffre titre="Facturé ce mois" valeur={fmt(d.moisCourant.facture)} />
        <Chiffre titre="Encaissé ce mois" valeur={fmt(d.moisCourant.encaisse)} detail="règlements confirmés" />
        <Chiffre titre="Reste dû" valeur={fmt(d.resteDu.total)} detail={`${d.resteDu.factures} facture${d.resteDu.factures > 1 ? "s" : ""} ouverte${d.resteDu.factures > 1 ? "s" : ""}`} />
        <Chiffre titre="Dont en retard" valeur={fmt(d.resteDu.enRetard)} alerte={d.resteDu.enRetard > 0}
          detail={d.resteDu.facturesEnRetard ? `${d.resteDu.facturesEnRetard} facture${d.resteDu.facturesEnRetard > 1 ? "s" : ""} échue${d.resteDu.facturesEnRetard > 1 ? "s" : ""}` : "aucune facture échue"} />
        <Chiffre titre="En vérification" valeur={fmt(d.enVerification.montant)}
          detail={d.enVerification.nombre ? `${d.enVerification.nombre} virement${d.enVerification.nombre > 1 ? "s" : ""} déclaré${d.enVerification.nombre > 1 ? "s" : ""}, à rapprocher` : "aucun virement déclaré"} />
      </div>
      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "baseline" }}>
          <strong style={{ fontSize: ".86rem" }}>Sur 12 mois</strong>
          <span style={gris}><span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, background: "#1e3a6e", borderRadius: 2, marginRight: 4 }} />facturé {fmt(d.periode.facture)}</span>
          <span style={gris}><span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, background: "#059669", borderRadius: 2, marginRight: 4 }} />encaissé {fmt(d.periode.encaisse)}</span>
        </div>
        <Barres mois={d.mois} fmt={fmt} />
        <p style={{ ...gris, margin: "8px 0 0" }}>
          Encaissé par nature : factures {fmt(d.periode.encaisseParNature.factures)} · formules (ancien circuit) {fmt(d.periode.encaisseParNature.abonnements)} · mises en avant (ancien circuit) {fmt(d.periode.encaisseParNature.misesEnAvant)} · accompagnement import {fmt(d.periode.encaisseParNature.accompagnementImport)}
        </p>
      </div>
    </div>
  );
}

export default function TableauFinanceSection({ headers }) {
  const { formatLiteral } = useCurrency();
  const [t, setT] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [chargement, setChargement] = useState(false);
  const [retour, setRetour] = useState(null);
  const token = String(headers?.Authorization || "").replace(/^Bearer\s+/i, "");

  const charger = useCallback(async () => {
    setChargement(true); setErreur(null);
    try {
      const r = await fetch("/api/reglements/admin/tableau", { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      setT({ ...d, devises: Array.isArray(d.devises) ? d.devises : [], debiteurs: Array.isArray(d.debiteurs) ? d.debiteurs : [] });
    } catch (e) { setErreur(e.message); }
    finally { setChargement(false); }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const releve = async (deb) => {
    setRetour(null);
    const r = await downloadAuthFile(`/api/reglements/admin/releve/${deb.partenaire._id}/pdf`, `releve-${deb.partenaire.nom.replace(/[^\w-]+/g, "-").toLowerCase()}.pdf`, token);
    if (!r.ok) setRetour(r.message);
  };

  return (
    <div className={styles.tabContent} data-tableau-finance>
      <EnTeteSection icone={BarChart3} titre="Tableau de bord financier"
        sousTitre="Ce que VIT AUTO réclame et ce qu'il a reçu, par devise : jamais additionné ni converti d'une devise à l'autre. Comptes de test exclus.">
        <BoutonActualiser onClick={charger} chargement={chargement} />
      </EnTeteSection>
      {erreur && <p role="alert" style={{ color: "#dc2626", fontSize: ".86rem" }}>Tableau indisponible : {erreur}</p>}
      {!t && !erreur && <p style={gris}>Chargement…</p>}
      {t && (
        <>
          {t.formulesSuspendues > 0 && (
            <p role="status" style={{ background: "#fef3c7", color: "#92400e", padding: "10px 12px", borderRadius: 10, fontSize: ".86rem", display: "flex", gap: 8, alignItems: "center" }}>
              <AlertTriangle size={16} aria-hidden="true" /> {t.formulesSuspendues} formule{t.formulesSuspendues > 1 ? "s" : ""} suspendue{t.formulesSuspendues > 1 ? "s" : ""} pour facture impayée (rétablie{t.formulesSuspendues > 1 ? "s" : ""} au règlement).
            </p>
          )}
          {t.devises.length === 0
            ? <div className={styles.chartCard}><p style={{ margin: 0, color: "#64748b" }}>Aucune somme facturée, à facturer ou encaissée pour l'instant.</p></div>
            : t.devises.map((d) => <CarteDevise key={d.devise} d={d} fmtDevise={formatLiteral} />)}

          <div className={styles.chartCard}>
            <h3 className={styles.chartTitle}>Partenaires qui doivent le plus</h3>
            <p style={{ ...gris, margin: "0 0 10px" }}>Retard d'abord, puis reste dû ; une ligne par devise. Le relevé de compte reprend factures et règlements confirmés avec le solde.</p>
            {retour && <p role="alert" style={{ color: "#dc2626", fontSize: ".85rem" }}>{retour}</p>}
            {t.debiteurs.length === 0 ? <p style={{ margin: 0, color: "#059669", fontWeight: 700, fontSize: ".86rem" }}>Aucune facture ouverte.</p> : (
              <div style={{ overflowX: "auto" }}>
                <table className={styles.table} style={{ width: "100%", fontSize: ".84rem" }}>
                  <thead><tr><th>Partenaire</th><th>Devise</th><th>Reste dû</th><th>Dont en retard</th><th>Factures</th><th>Relevé</th></tr></thead>
                  <tbody>
                    {t.debiteurs.map((deb) => (
                      <tr key={`${deb.partenaire._id}-${deb.devise}`}>
                        <td><strong>{deb.partenaire.nom}</strong><div style={{ ...gris, fontSize: ".74rem" }}>{deb.partenaire.email || "—"}</div></td>
                        <td>{deb.devise}</td>
                        <td>{formatLiteral(deb.reste, deb.devise)}</td>
                        <td style={{ color: deb.enRetard > 0 ? "#b91c1c" : undefined, fontWeight: deb.enRetard > 0 ? 700 : 400 }}>
                          {deb.enRetard > 0 ? `${formatLiteral(deb.enRetard, deb.devise)} · ${deb.joursDeRetard} j` : "—"}
                        </td>
                        <td>{deb.factures}</td>
                        <td>
                          <button type="button" className={styles.btnRefresh} onClick={() => releve(deb)} aria-label={`Relevé de compte de ${deb.partenaire.nom} (PDF)`}>
                            <Download size={14} aria-hidden="true" /> PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p style={{ ...gris, marginTop: 10 }}>
            Facturé : factures émises, par mois de la facture (hors annulées). Encaissé : règlements dont la réception est constatée, nets des remboursements, par date de l'opération — un virement déclaré n'y entre qu'une fois rapproché. À facturer : réservations terminées, ventes, import-export, formules et mises en avant pas encore facturées.
          </p>
        </>
      )}
    </div>
  );
}
