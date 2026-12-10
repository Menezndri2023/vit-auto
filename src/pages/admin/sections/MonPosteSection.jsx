import { useCallback, useEffect, useState } from "react";
import styles from "../../AdminPanel.module.css";
import { AlertTriangle, Briefcase, CheckCircle2, Clock, Users } from "lucide-react";
import { BoutonActualiser } from "../shared.jsx";

// « Mon poste » (lot 2, 2026-12-10) — accueil de l'administrateur selon son
// poste. Les chiffres viennent du serveur (server/services/monPoste.js) :
// chaque compte ne reçoit que les files de ses domaines. L'admin général voit
// en plus la charge de chaque poste et qui l'occupe.

const anciennete = (d, maintenant = Date.now()) => {
  if (!d) return "";
  const min = Math.max(0, Math.round((maintenant - new Date(d).getTime()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} j`;
};

const delai = (h) => (h <= 48 ? `${h} h` : `${Math.round(h / 24)} j`);

export default function MonPosteSection({ headers, setActiveTab, user }) {
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [loading, setLoading] = useState(true);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/admin/mon-poste", { headers });
      if (r.ok) { setData(await r.json()); setErreur(false); } else setErreur(true);
    } catch { setErreur(true); }
    setLoading(false);
  }, [headers]);

  useEffect(() => { charger(); }, [charger]);

  const files = data?.files || [];
  const actives = files.filter((f) => f.n > 0);
  const total = actives.reduce((s, f) => s + f.n, 0);
  const retards = actives.reduce((s, f) => s + f.enRetard, 0);
  const prenom = user?.firstName ? `, ${user.firstName}` : "";

  return (
    <div className={styles.tabContent}>
      <div className={styles.chartCard} style={{ marginBottom: "1rem" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h3 className={styles.chartTitle} style={{ marginBottom: 4 }}>
              <Briefcase size={16} aria-hidden="true" /> Bonjour{prenom} — {data?.poste?.label || "Mon poste"}
            </h3>
            {data?.poste?.desc && <p style={{ margin: 0, fontSize: ".84rem", color: "#475569" }}>{data.poste.desc}</p>}
          </div>
          <BoutonActualiser onClick={charger} chargement={loading} />
        </div>
        {data && (
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <span className={styles.badge} style={{ background: total ? "#fef3c7" : "#dcfce7", color: total ? "#92400e" : "#166534" }}>
              {total} dossier{total > 1 ? "s" : ""} à traiter
            </span>
            {retards > 0 && (
              <span className={styles.badge} style={{ background: "#fee2e2", color: "#991b1b" }}>
                {retards} en retard
              </span>
            )}
          </div>
        )}
      </div>

      {erreur && !data && <p style={{ color: "#b91c1c" }}>Impossible de charger votre poste. Réessayez avec « Actualiser ».</p>}

      {data && (
        <div className={styles.chartCard} style={{ marginBottom: "1rem" }}>
          <h3 className={styles.chartTitle}><Clock size={16} aria-hidden="true" /> Ma file de travail</h3>
          {files.length === 0 ? (
            <p style={{ margin: 0, fontSize: ".86rem", color: "#475569" }}>
              Votre poste consulte les données sans traiter de dossiers. Utilisez le menu pour parcourir les rubriques qui vous sont ouvertes.
            </p>
          ) : actives.length === 0 ? (
            <p style={{ margin: 0, fontSize: ".86rem", color: "#059669", fontWeight: 700 }}>
              <CheckCircle2 size={16} aria-hidden="true" /> Rien en attente dans vos domaines — tout est traité.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {actives.map((f) => {
                const enRetard = f.enRetard > 0;
                return (
                  <button key={f.cle} type="button" onClick={() => setActiveTab(f.tab)} data-file={f.cle}
                    style={{
                      display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", minHeight: 48,
                      padding: "10px 14px", borderRadius: 10, cursor: "pointer", fontFamily: "inherit", border: "1.5px solid",
                      borderColor: enRetard ? "#fecaca" : f.urgent ? "#fed7aa" : "#e2e8f0",
                      background: enRetard ? "#fef2f2" : f.urgent ? "#fff7ed" : "#f8fafc",
                    }}>
                    <strong style={{ fontSize: "1.05rem", minWidth: 32, color: enRetard ? "#b91c1c" : "#0f1b3f" }}>{f.n}</strong>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: ".88rem", fontWeight: 700, color: "#0f1b3f" }}>{f.libelle}</span>
                      <span style={{ display: "block", fontSize: ".76rem", color: "#64748b" }}>
                        Plus ancien : {anciennete(f.plusAncien)} · délai cible {delai(f.delaiH)}
                        {enRetard && <b style={{ color: "#b91c1c" }}> · {f.enRetard} en retard</b>}
                      </span>
                    </span>
                    {enRetard && <AlertTriangle size={16} color="#b91c1c" aria-label="En retard" />}
                    <span style={{ fontSize: ".8rem", color: "#1e3a6e", fontWeight: 700 }}>Traiter →</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {data?.charge && (
        <div className={styles.chartCard}>
          <h3 className={styles.chartTitle}><Users size={16} aria-hidden="true" /> Charge par poste</h3>
          <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>
            Visible par la Direction seulement. Un poste sans titulaire est couvert par la Direction.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Poste</th><th>Titulaire(s)</th><th>À traiter</th><th>En retard</th></tr>
              </thead>
              <tbody>
                {data.charge.map((c) => (
                  <tr key={c.cle}>
                    <td><strong>{c.label}</strong></td>
                    <td>{c.titulaires.length ? c.titulaires.join(", ") : <span style={{ color: "#92400e" }}>Aucun — couvert par la Direction</span>}</td>
                    <td>{c.n}</td>
                    <td style={{ color: c.enRetard ? "#b91c1c" : undefined, fontWeight: c.enRetard ? 700 : undefined }}>{c.enRetard}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
