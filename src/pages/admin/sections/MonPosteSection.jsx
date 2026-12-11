import { useCallback, useEffect, useState } from "react";
import styles from "../../AdminPanel.module.css";
import { AlertTriangle, Briefcase, CheckCircle2, ChevronDown, ChevronUp, Clock, Pin, Users } from "lucide-react";
import { BoutonActualiser } from "../shared.jsx";

// « Mon poste » (lots 2 et 3, 2026-12-10) — accueil de l'administrateur selon
// son poste, et délégation des dossiers. Les chiffres viennent du serveur
// (server/services/monPoste.js, delegationAdmin.js) : chaque compte ne reçoit
// que les files de ses domaines. « Je prends en charge » évite que deux
// personnes traitent le même dossier ; seule la Direction confie un dossier,
// reprend ou libère celui d'un autre, et voit la charge de chaque poste.

const anciennete = (d, maintenant = Date.now()) => {
  if (!d) return "";
  const min = Math.max(0, Math.round((maintenant - new Date(d).getTime()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} j`;
};

const delai = (h) => (h <= 48 ? `${h} h` : `${Math.round(h / 24)} j`);

const petitBouton = {
  minHeight: 36, padding: "4px 10px", borderRadius: 8, border: "1.5px solid #cbd5e1", background: "#fff",
  color: "#1e3a6e", fontWeight: 700, fontSize: ".78rem", cursor: "pointer", fontFamily: "inherit",
};

// Dossiers d'une file, dépliés sous sa ligne.
function DossiersFile({ cle, headers, general, onChange, notifier }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [cible, setCible] = useState({});

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/mon-poste/file/${cle}`, { headers });
      setData(r.ok ? await r.json() : { dossiers: [], erreur: true });
    } catch { setData({ dossiers: [], erreur: true }); }
  }, [cle, headers]);
  useEffect(() => { charger(); }, [charger]);

  const agir = async (id, url, options, succes) => {
    setBusy(id);
    try {
      const r = await fetch(url, { ...options, headers: { ...headers, "Content-Type": "application/json" } });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { notifier?.(succes, "success"); await charger(); onChange?.(); }
      else notifier?.(d.message || "Action impossible.", "error");
    } catch { notifier?.("Réseau indisponible.", "error"); }
    setBusy(null);
  };

  if (!data) return <p style={{ margin: "6px 0 0 44px", fontSize: ".8rem", color: "#64748b" }}>Chargement…</p>;
  if (data.erreur) return <p style={{ margin: "6px 0 0 44px", fontSize: ".8rem", color: "#b91c1c" }}>Impossible de charger les dossiers.</p>;
  if (data.dossiers.length === 0) return <p style={{ margin: "6px 0 0 44px", fontSize: ".8rem", color: "#059669" }}>Plus aucun dossier dans cette file.</p>;

  return (
    <ul style={{ listStyle: "none", margin: "6px 0 4px", padding: "0 0 0 44px", display: "flex", flexDirection: "column", gap: 6 }} data-dossiers={cle}>
      {data.dossiers.map((d) => {
        const p = d.priseEnCharge;
        return (
          <li key={d._id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 10px", borderRadius: 8, background: "#fff", border: "1px solid #e2e8f0" }}>
            <span style={{ flex: "1 1 180px", minWidth: 0 }}>
              <strong style={{ fontSize: ".84rem", color: "#0f1b3f" }}>{d.libelle}</strong>
              <span style={{ display: "block", fontSize: ".74rem", color: d.enRetard ? "#b91c1c" : "#64748b" }}>
                Attend depuis {anciennete(d.depuis)}{d.enRetard ? " · en retard" : ""}
                {p && <> · <b style={{ color: "#1e3a6e" }}>{p.moi ? "pris par vous" : `pris par ${p.admin.nom}`}{p.confiePar ? ` (confié par ${p.confiePar})` : ""}</b></>}
              </span>
            </span>
            {(!p || (!p.moi && general)) && (
              <button type="button" style={petitBouton} disabled={busy === d._id}
                onClick={() => agir(d._id, "/api/admin/mon-poste/prendre", { method: "POST", body: JSON.stringify({ file: cle, ref: d._id }) }, "Dossier pris en charge.")}>
                {p ? "Reprendre" : "Je prends en charge"}
              </button>
            )}
            {p && (p.moi || general) && (
              <button type="button" style={petitBouton} disabled={busy === d._id}
                onClick={() => agir(d._id, `/api/admin/mon-poste/prise-en-charge/${p._id}`, { method: "DELETE" }, "Dossier libéré.")}>
                Libérer
              </button>
            )}
            {general && (data.admins || []).length > 0 && (
              <span style={{ display: "inline-flex", gap: 4 }}>
                <select aria-label={`Confier ${d.libelle} à`} value={cible[d._id] || ""} onChange={(e) => setCible((c) => ({ ...c, [d._id]: e.target.value }))}
                  style={{ minHeight: 36, borderRadius: 8, border: "1.5px solid #cbd5e1", fontSize: ".78rem", fontFamily: "inherit", maxWidth: 170 }}>
                  <option value="">Confier à…</option>
                  {data.admins.map((a) => <option key={a._id} value={a._id}>{a.nom}{a.general ? " (Direction)" : ""}</option>)}
                </select>
                <button type="button" style={petitBouton} disabled={!cible[d._id] || busy === d._id}
                  onClick={() => agir(d._id, "/api/admin/mon-poste/confier", { method: "POST", body: JSON.stringify({ file: cle, ref: d._id, adminId: cible[d._id] }) }, "Dossier confié : l'administrateur est prévenu.")}>
                  Confier
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function MonPosteSection({ headers, setActiveTab, user, showToast }) {
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ouverte, setOuverte] = useState(null);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/admin/mon-poste", { headers });
      if (r.ok) { setData(await r.json()); setErreur(false); } else setErreur(true);
    } catch { setErreur(true); }
    setLoading(false);
  }, [headers]);

  useEffect(() => { charger(); }, [charger]);

  const liberer = async (id) => {
    try {
      const r = await fetch(`/api/admin/mon-poste/prise-en-charge/${id}`, { method: "DELETE", headers });
      if (r.ok) { showToast?.("Dossier libéré.", "success"); charger(); }
      else showToast?.("Impossible de libérer ce dossier.", "error");
    } catch { showToast?.("Réseau indisponible.", "error"); }
  };

  const general = !!data?.charge;
  const files = data?.files || [];
  const actives = files.filter((f) => f.n > 0);
  const total = actives.reduce((s, f) => s + f.n, 0);
  const retards = actives.reduce((s, f) => s + f.enRetard, 0);
  const miens = data?.miens || [];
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
            {miens.length > 0 && (
              <span className={styles.badge} style={{ background: "#e0e7ff", color: "#1e3a8a" }}>
                {miens.length} pris en charge par vous
              </span>
            )}
          </div>
        )}
      </div>

      {erreur && !data && <p style={{ color: "#b91c1c" }}>Impossible de charger votre poste. Réessayez avec « Actualiser ».</p>}

      {miens.length > 0 && (
        <div className={styles.chartCard} style={{ marginBottom: "1rem" }}>
          <h3 className={styles.chartTitle}><Pin size={16} aria-hidden="true" /> Mes dossiers</h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            {miens.map((m) => (
              <li key={m._id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 12px", borderRadius: 10, border: "1.5px solid", borderColor: m.enRetard ? "#fecaca" : "#e2e8f0", background: m.enRetard ? "#fef2f2" : "#f8fafc" }}>
                <span style={{ flex: "1 1 200px", minWidth: 0 }}>
                  <strong style={{ fontSize: ".88rem", color: "#0f1b3f" }}>{m.libelle}</strong>
                  <span style={{ display: "block", fontSize: ".76rem", color: "#64748b" }}>
                    {m.fileLibelle} · attend depuis {anciennete(m.depuis)}{m.confiePar ? ` · confié par ${m.confiePar}` : ""}
                    {m.enRetard && <b style={{ color: "#b91c1c" }}> · en retard</b>}
                  </span>
                </span>
                <button type="button" style={petitBouton} onClick={() => setActiveTab(m.tab)}>Traiter →</button>
                <button type="button" style={petitBouton} onClick={() => liberer(m._id)}>Libérer</button>
              </li>
            ))}
          </ul>
        </div>
      )}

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
                const deplie = ouverte === f.cle;
                return (
                  <div key={f.cle} data-file={f.cle}
                    style={{ borderRadius: 10, border: "1.5px solid", borderColor: enRetard ? "#fecaca" : f.urgent ? "#fed7aa" : "#e2e8f0", background: enRetard ? "#fef2f2" : f.urgent ? "#fff7ed" : "#f8fafc" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "1.05rem", minWidth: 32, color: enRetard ? "#b91c1c" : "#0f1b3f" }}>{f.n}</strong>
                      <span style={{ flex: "1 1 200px", minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: ".88rem", fontWeight: 700, color: "#0f1b3f" }}>{f.libelle}</span>
                        <span style={{ display: "block", fontSize: ".76rem", color: "#64748b" }}>
                          Plus ancien : {anciennete(f.plusAncien)} · délai cible {delai(f.delaiH)}
                          {enRetard && <b style={{ color: "#b91c1c" }}> · {f.enRetard} en retard</b>}
                        </span>
                      </span>
                      {enRetard && <AlertTriangle size={16} color="#b91c1c" aria-label="En retard" />}
                      <button type="button" style={{ ...petitBouton, minHeight: 44 }} aria-expanded={deplie} onClick={() => setOuverte(deplie ? null : f.cle)}>
                        {deplie ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />} Dossiers
                      </button>
                      <button type="button" style={{ ...petitBouton, minHeight: 44 }} onClick={() => setActiveTab(f.tab)}>Traiter →</button>
                    </div>
                    {deplie && (
                      <div style={{ padding: "0 14px 10px" }}>
                        <DossiersFile cle={f.cle} headers={headers} general={general} onChange={charger} notifier={showToast} />
                      </div>
                    )}
                  </div>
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
          {(data.repartition || []).length > 0 && (
            <>
              <h4 style={{ margin: "14px 0 6px", fontSize: ".86rem", color: "#0f1b3f" }}>Dossiers en main, par administrateur</h4>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: ".84rem", color: "#334155" }}>
                {data.repartition.map((r) => (
                  <li key={r.admin._id}>{r.admin.nom} : {r.n} dossier{r.n > 1 ? "s" : ""}{r.enRetard ? <b style={{ color: "#b91c1c" }}> dont {r.enRetard} en retard</b> : null}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
