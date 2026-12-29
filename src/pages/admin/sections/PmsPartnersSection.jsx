import { useMemo, useState } from "react";
import { Badge, StatCard, BoutonActualiser, statutReferentielCfg } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { CheckCircle2, FileText, Shield, Trophy, Globe, Store, Target, Users, AlertTriangle, ExternalLink } from "lucide-react";

const METIERS = { loueur: "Loueur", vendeur: "Vendeur", exportateur: "Exportateur", chauffeur: "Chauffeur", loisirs: "Loisirs", pieces: "Pièces détachées" };
const STATUTS = {
  active:   { label: "Activé",            color: "#16a34a", bg: "#dcfce7" },
  verifie:  { label: "Vérifié · pas encore activé", color: "#2563eb", bg: "#dbeafe" },
  inscrit:  { label: "Inscrit · non vérifié",       color: "#64748b", bg: "#f1f5f9" },
  suspendu: { label: "Suspendu",          color: "#dc2626", bg: "#fee2e2" },
};
const TYPES_OFFRES = [
  ["vehicules", "véhicule"], ["chauffeurs", "chauffeur"], ["activites", "loisir"], ["pieces", "pièce"], ["annoncesExport", "annonce export"],
];
const detailOffres = (o) => TYPES_OFFRES.filter(([k]) => o?.[k] > 0).map(([k, l]) => `${o[k]} ${l}${o[k] > 1 ? "s" : ""}`).join(" · ");
const dateCourte = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");

// Onglet « Partner Hub PMS » — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function PmsPartnersSection({
  adminToggleShowroom, loadPMSAdmin, openTrustOverview, pmsFilter, pmsLoading, pmsShowrooms,
  pmsStats, setPmsFilter, vitrines = [], vitrinesErreur = null, vitrinesResume = null,
}) {
  const [filtre, setFiltre] = useState("toutes");
  const [recherche, setRecherche] = useState("");
  const liste = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return vitrines.filter((v) => {
      if (filtre === "en_ligne" && !(v.offres?.total > 0)) return false;
      if (filtre === "sans_offre" && v.offres?.total > 0) return false;
      if (filtre === "fondateur" && v.formule?.origine !== "fondateur") return false;
      if (filtre === "payant" && v.formule?.origine !== "abonnement") return false;
      if (!q) return true;
      return [v.prenom, v.nom, v.entreprise, v.email, v.telephone, METIERS[v.metier], v.pays].some((x) => String(x || "").toLowerCase().includes(q));
    });
  }, [vitrines, filtre, recherche]);
  // Les showrooms de l'espace pro restent gérables ici, mais seulement s'il y en a.
  const showroomsVisibles = pmsShowrooms.length > 0 || pmsFilter !== "all" || (pmsStats?.totalShowrooms || 0) > 0;

  return (
    <div className={styles.tabContent}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:"1.2rem", flexWrap:"wrap", gap:12 }}>
        <div>
          <h2 className={styles.uiTitreSection}><Store size={16} aria-hidden="true" /> Vitrines partenaires</h2>
          <p className={styles.uiSousTitre}>La page publique de chaque partenaire, sa formule en vigueur et les offres qu'un visiteur y voit (approuvées, disponibles et chiffrées). Comptes de test et de démonstration exclus.</p>
        </div>
        <BoutonActualiser onClick={loadPMSAdmin} />
      </div>

      {vitrinesErreur && (
        <div role="alert" style={{ padding:"10px 14px", borderRadius:10, background:"#fef2f2", color:"#b91c1c", fontWeight:600, marginBottom:12 }}>
          Vitrines indisponibles : {vitrinesErreur}
        </div>
      )}

      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))", gap:12, marginBottom:"1.2rem" }}>
        {[
          { icon:<Users size={16} aria-hidden="true" />, label:"Partenaires", value: vitrinesResume?.partenaires ?? 0, color:"#1e3a6e" },
          { icon:<Globe size={16} aria-hidden="true" />, label:"Avec offres en ligne", value: vitrinesResume?.avecOffresEnLigne ?? 0, color:"#10b981" },
          { icon:<AlertTriangle size={16} aria-hidden="true" />, label:"Vitrine vide", value: vitrinesResume?.sansOffre ?? 0, color:"#d97706" },
          { icon:<Store size={16} aria-hidden="true" />, label:"Offres en ligne", value: vitrinesResume?.offresEnLigne ?? 0, color:"#33508f" },
        ].map((k) => <StatCard key={k.label} icon={k.icon} label={k.label} value={k.value} color={k.color} />)}
      </div>

      {vitrinesResume?.parFormule && (
        <p data-testid="repartition-formules" style={{ fontSize:".8rem", color:"#475569", margin:"-4px 0 12px" }}>
          Formules en vigueur : {[
            ["gratuit", "Gratuit"], ["fondateur", "Offre Fondateur (Pro offert)"],
            ...Object.keys(vitrinesResume.parFormule).filter((k) => !["gratuit", "fondateur"].includes(k)).map((k) => [k, k]),
          ].filter(([k]) => vitrinesResume.parFormule[k]).map(([k, l]) => `${vitrinesResume.parFormule[k]} ${l}`).join(" · ")}
        </p>
      )}

      <div className={styles.filterBar} style={{ flexWrap:"wrap", gap:8 }}>
        {[
          { v:"toutes",     l:`Toutes (${vitrines.length})` },
          { v:"en_ligne",   l:"Avec offres en ligne" },
          { v:"sans_offre", l:"Vitrine vide" },
          { v:"fondateur",  l:"Offre Fondateur" },
          { v:"payant",     l:"Abonnés" },
        ].map((f) => (
          <button key={f.v} type="button" aria-pressed={filtre === f.v} onClick={() => setFiltre(f.v)}
            style={{ padding:"6px 14px", minHeight:36, borderRadius:8, border:`2px solid ${filtre===f.v?"#1e3a6e":"#e2e8f0"}`,
              background: filtre===f.v?"#1e3a6e":"#fff", color: filtre===f.v?"#fff":"#374151", fontWeight:700, fontSize:".8rem", cursor:"pointer" }}>
            {f.l}
          </button>
        ))}
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom, entreprise, e-mail, métier, pays…"
          aria-label="Rechercher un partenaire" style={{ flex:"1 1 220px", minHeight:36, padding:"6px 12px", borderRadius:8, border:"1.5px solid #e2e8f0", fontSize:".85rem" }} />
      </div>

      {pmsLoading && vitrines.length === 0 ? (
        <div className={styles.uiVide}>Chargement…</div>
      ) : liste.length === 0 ? (
        <div className={styles.uiVide}><p style={{ fontWeight:600 }}>{vitrines.length === 0 ? "Aucun partenaire inscrit pour le moment." : "Aucun partenaire ne correspond."}</p></div>
      ) : (
        <div className={styles.tableWrap} style={{ marginBottom:"1.8rem" }}>
          <table className={styles.table} data-testid="table-vitrines">
            <thead>
              <tr>
                <th>Partenaire</th>
                <th>Métier · pays</th>
                <th>Statut</th>
                <th>Formule</th>
                <th>Offres en ligne</th>
                <th>Demandes reçues</th>
                <th>Dernière connexion</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((v) => {
                const st = STATUTS[v.statut] || STATUTS.inscrit;
                const ref = statutReferentielCfg({ validationPartenaire: v.validationPartenaire, isFounder: v.isFounder, kycStatus: v.kycStatus });
                return (
                  <tr key={v._id} className={styles.tr}>
                    <td>
                      <div style={{ fontWeight:700, fontSize:".85rem" }}>{v.entreprise || `${v.prenom} ${v.nom}`.trim() || "Partenaire"}</div>
                      {v.entreprise && <div style={{ fontSize:".75rem", color:"#475569" }}>{`${v.prenom} ${v.nom}`.trim()}</div>}
                      <div style={{ fontSize:".73rem", color:"#64748b" }}>{v.email}{v.telephone ? ` · ${v.telephone}` : ""}</div>
                      {!v.isActive && <div style={{ fontSize:".72rem", color:"#ef4444", fontWeight:700 }}>● Compte bloqué</div>}
                    </td>
                    <td style={{ fontSize:".82rem" }}>
                      {METIERS[v.metier] || "Métier non choisi"}
                      <div style={{ fontSize:".75rem", color:"#64748b" }}>{v.pays || "Pays non renseigné"}</div>
                    </td>
                    <td>
                      <Badge label={st.label} color={st.color} bg={st.bg} />
                      {ref && ref.label !== "Vérifié" && <div style={{ marginTop:4 }}><Badge label={ref.label} color={ref.color} bg={ref.bg} /></div>}
                      {v.manquants?.length > 0 && (
                        <div style={{ fontSize:".7rem", color:"#94a3b8", marginTop:4 }} title={v.manquants.map((m) => m.libelle).join("\n")}>
                          {v.manquants.length} critère{v.manquants.length > 1 ? "s" : ""} manquant{v.manquants.length > 1 ? "s" : ""}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize:".82rem" }}>
                      <div style={{ fontWeight:700 }}>{v.formule?.origine === "fondateur" ? "Offre Fondateur" : (v.formule?.libelle || "Gratuit")}</div>
                      <div style={{ fontSize:".73rem", color:"#64748b" }}>
                        {v.formule?.origine === "fondateur" ? `Pro offert jusqu'au ${dateCourte(v.formule.jusqua)}`
                          : v.formule?.origine === "abonnement" ? `Abonnement jusqu'au ${dateCourte(v.formule.jusqua)}`
                          : v.formule?.origine === "fondateur_termine" ? "Offre Fondateur terminée" : "Sans abonnement"}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight:800, fontSize:".95rem", color: v.offres?.total > 0 ? "#0f1b3f" : "#d97706" }}>{v.offres?.total || 0}</div>
                      <div style={{ fontSize:".73rem", color:"#64748b" }}>{v.offres?.total > 0 ? detailOffres(v.offres) : "Vitrine vide"}</div>
                    </td>
                    <td style={{ fontSize:".85rem" }}>{v.demandesRecues || 0}</td>
                    <td style={{ fontSize:".8rem", color:"#64748b" }}>{dateCourte(v.derniereConnexion)}</td>
                    <td>
                      <div className={styles.actionBtns}>
                        <a href={v.adresse} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir la vitrine de ${v.entreprise || v.prenom}`}
                          style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"4px 10px", minHeight:32, borderRadius:6, border:"1.5px solid #bfdbfe",
                            background:"#eff6ff", color:"#2563eb", fontWeight:700, fontSize:".75rem", textDecoration:"none" }}>
                          Vitrine <ExternalLink size={12} aria-hidden="true" />
                        </a>
                        <button type="button" title="Dossier partenaire : pièces, étapes, annonces, activité" aria-label="Ouvrir le dossier partenaire"
                          onClick={() => openTrustOverview({ _id: v._id, firstName: v.prenom, lastName: v.nom, email: v.email, role: "partenaire" })}
                          style={{ padding:"4px 10px", minHeight:32, borderRadius:6, border:"1.5px solid #e2e8f0", background:"#f8fafc", color:"#0f1b3f", fontWeight:700, fontSize:".75rem", cursor:"pointer" }}>
                          <Shield size={16} aria-hidden="true" />
                        </button>
                      </div>
                      <div style={{ fontSize:".7rem", color:"#94a3b8", marginTop:4 }}>{v.adresse}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3 className={styles.uiTitreSection} style={{ fontSize:".95rem", marginTop:8 }}><Target size={16} aria-hidden="true" /> Outils de l'espace pro</h3>
      <p className={styles.uiSousTitre} style={{ marginBottom:12 }}>Showrooms, prospects et devis que les partenaires gèrent eux-mêmes dans leur espace pro (facultatif).</p>

      {/* KPIs */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))", gap:12, marginBottom:"1.5rem" }}>
        {[
          { icon:<Store size={16} aria-hidden="true" />, label:"Showrooms total",  value: pmsStats?.totalShowrooms  || 0, color:"#1e3a6e" },
          { icon:<Globe size={16} aria-hidden="true" />, label:"Publiés",           value: pmsStats?.publishedShowrooms || 0, color:"#10b981" },
          { icon:<Target size={16} aria-hidden="true" />, label:"Leads total",       value: pmsStats?.totalLeads      || 0, color:"#3b82f6" },
          { icon:<Trophy size={16} aria-hidden="true" />, label:"Leads gagnés",      value: pmsStats?.wonLeads        || 0, color:"#059669" },
          { icon:<FileText size={16} aria-hidden="true" />, label:"Devis total",       value: pmsStats?.totalQuotes     || 0, color:"#33508f" },
          { icon:<CheckCircle2 size={16} aria-hidden="true" />, label:"Devis acceptés",    value: pmsStats?.acceptedQuotes  || 0, color:"#d97706" },
        ].map(k => <StatCard key={k.label} icon={k.icon} label={k.label} value={k.value} color={k.color} />)}
      </div>

      {showroomsVisibles && (<>
      {/* Filtres */}
      <div className={styles.filterBar}>
        {[
          { v:"all",       l:"Tous les showrooms" },
          { v:"published", l:"Publiés" },
          { v:"hidden",    l:"Non publiés" },
        ].map(f => (
          <button key={f.v} onClick={() => { setPmsFilter(f.v); }}
            style={{ padding:"6px 14px", borderRadius:8, border:`2px solid ${pmsFilter===f.v?"#1e3a6e":"#e2e8f0"}`,
              background: pmsFilter===f.v?"#1e3a6e":"#fff", color: pmsFilter===f.v?"#fff":"#374151",
              fontWeight:700, fontSize:".8rem", cursor:"pointer" }}>
            {f.l}
          </button>
        ))}
      </div>

      {/* Table showrooms */}
      {pmsLoading ? (
        <div className={styles.uiVide}>Chargement…</div>
      ) : pmsShowrooms.length === 0 ? (
        <div className={styles.uiVide}>
          <div className={styles.uiVideIcone}><Store size={16} aria-hidden="true" /></div>
          <p style={{ fontWeight:600 }}>Aucun showroom de l'espace pro pour le moment.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Partenaire</th>
                <th>Showroom</th>
                <th>Pays</th>
                <th>Trust Score</th>
                <th>Vues</th>
                <th>KYC</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pmsShowrooms.map((s) => {
                const p = s.partnerId || {};
                const KYC_COLOR = { VERIFIE:"#16a34a", EN_ATTENTE:"#d97706", REFUSE:"#dc2626" };
                const kycColor = KYC_COLOR[p.kycStatus] || "#94a3b8";
                const score = s.trustScore?.overall || 0;
                const scoreColor = score >= 75 ? "#16a34a" : score >= 50 ? "#d97706" : "#dc2626";
                return (
                  <tr key={s._id} className={styles.tr}>
                    <td>
                      <div style={{ fontWeight:700, fontSize:".85rem" }}>
                        {p.firstName} {p.lastName}
                      </div>
                      <div style={{ fontSize:".73rem", color:"#64748b" }}>{p.email}</div>
                      <div style={{ fontSize:".72rem", marginTop:2 }}>
                        <span style={{ color: kycColor, fontWeight:700 }}>
                          {p.kycStatus === "VERIFIE" ? "KYC" : p.kycStatus === "REFUSE" ? "KYC" : "KYC"}
                        </span>
                        {!p.isActive && <span style={{ marginLeft:6, color:"#ef4444", fontWeight:700 }}>● Bloqué</span>}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight:700, fontSize:".85rem" }}>{s.companyName || "—"}</div>
                      {s.tagline && <div style={{ fontSize:".73rem", color:"#64748b" }}>{s.tagline}</div>}
                      {s.slug && <div style={{ fontSize:".72rem", color:"#94a3b8" }}>/{s.slug}</div>}
                    </td>
                    <td style={{ fontSize:".82rem" }}>{s.country || "—"}</td>
                    <td>
                      <span style={{ fontWeight:800, color: scoreColor, fontSize:".9rem" }}>{score}/100</span>
                    </td>
                    <td style={{ fontSize:".82rem", color:"#64748b" }}>{s.viewCount || 0}</td>
                    <td>
                      {(() => {
                        // Référentiel unique (23/12/2026).
                        const st = statutReferentielCfg(p);
                        return st ? <Badge label={st.label} color={st.color} bg={st.bg} /> : <span style={{ color:"#cbd5e1", fontSize:".75rem" }}>—</span>;
                      })()}
                    </td>
                    <td>
                      {s.isPublished
                        ? <Badge label="En ligne"   color="#16a34a" bg="#dcfce7" />
                        : <Badge label="Brouillon"  color="#d97706" bg="#fef3c7" />}
                    </td>
                    <td>
                      <div className={styles.actionBtns}>
                        <button
                          onClick={() => adminToggleShowroom(s._id)}
                          style={{ padding:"4px 10px", borderRadius:6, border:"1.5px solid",
                            borderColor: s.isPublished ? "#fca5a5" : "#86efac",
                            background:  s.isPublished ? "#fef2f2" : "#f0fdf4",
                            color:       s.isPublished ? "#dc2626" : "#16a34a",
                            fontWeight:700, fontSize:".75rem", cursor:"pointer" }}>
                          {s.isPublished ? "Dépublier" : "Publier"}
                        </button>
                        {s.slug && (
                          <a href={`/showroom/${s.slug}`} target="_blank" rel="noopener noreferrer"
                            style={{ padding:"4px 10px", borderRadius:6, border:"1.5px solid #bfdbfe",
                              background:"#eff6ff", color:"#2563eb", fontWeight:700,
                              fontSize:".75rem", textDecoration:"none" }}>
                            Voir →
                          </a>
                        )}
                        {/* Dossier partenaire unique (ex-vue de confiance) — croise ce partenaire avec
                            KYC/Founding Partner/Certification sans changer d'onglet. */}
                        {p._id && (
                          <button
                            title="Dossier partenaire : pièces, étapes, annonces, activité" aria-label="Ouvrir le dossier partenaire"
                            onClick={() => openTrustOverview(p)}
                            style={{ padding:"4px 10px", borderRadius:6, border:"1.5px solid #e2e8f0",
                              background:"#f8fafc", color:"#0f1b3f", fontWeight:700, fontSize:".75rem", cursor:"pointer" }}>
                            <Shield size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </>)}
    </div>
  );
}
