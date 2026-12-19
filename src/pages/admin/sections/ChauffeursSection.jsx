import { useMemo, useState } from "react";
import { Badge, StatCard, fmtDate, BoutonActualiser, Pastilles } from "../shared.jsx";
import { Archive, Ban, Banknote, Car, CheckCircle2, FolderOpen, Hourglass, IdCard, RotateCcw, Shuffle, Trash2, UserRound, XCircle } from "lucide-react";
import ModaleTransfert from "./ModaleTransfert.jsx";
import PropositionsEmbauche from "./PropositionsEmbauche.jsx";
import styles from "../../AdminPanel.module.css";
import { useCurrency } from "../../../context/CurrencyContext";

// Onglet « Chauffeurs » — extrait d'AdminPanel.jsx le 2026-11-02 ; l'état et
// les actions restent dans le panneau, passés ici en propriétés.
//
// 10/12 : toutes les fiches (en attente, publiées, retirées) viennent de la
// même liste admin `drivers` (GET /api/drivers/pending?status=all), qui porte
// les pièces (URL signées). Avant, les fiches publiées venaient du catalogue
// PUBLIC, sans aucune pièce : une fiche publiée automatiquement (dossier
// complet, services/validationPartenaire.js) ne pouvait pas être contrôlée,
// seulement retirée.

const vignette = { width: 32, height: 32, objectFit: "cover", borderRadius: 6, border: "1px solid #e2e8f0" };

// Pièces du dossier chauffeur : identité, permis recto/verso, CV.
export function PiecesChauffeur({ d }) {
  const pieces = [
    { url: d.identityDocument?.frontImage, nom: "Identité" },
    { url: d.identityDocument?.backImage, nom: "Identité (verso)", facultative: true },
    { url: d.licenseDocument?.frontImage, nom: "Permis" },
    { url: d.licenseDocument?.backImage, nom: "Permis (verso)", facultative: true },
    // Fiche complète (2026-12-12) : papiers du véhicule exigés « avec véhicule ».
    ...(d.vehiculePersonnel ? [
      { url: d.vehiculeDocuments?.carteGrise, nom: "Carte grise" },
      { url: d.vehiculeDocuments?.assurance, nom: "Assurance" },
      { url: d.vehiculeDocuments?.visiteTechnique, nom: "Visite technique", facultative: true },
    ] : []),
    { url: d.autorisationTransport, nom: "Autorisation de transport", facultative: true },
  ];
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
      {pieces.map((p) => (p.url
        ? <a key={p.nom} href={p.url} target="_blank" rel="noopener noreferrer" title={p.nom}><img src={p.url} alt={p.nom} style={vignette} /></a>
        : p.facultative ? null : <span key={p.nom} style={{ fontSize: "0.75rem", color: "#dc2626" }}>{p.nom} ✕</span>))}
      {d.cv
        ? <a href={d.cv} target="_blank" rel="noopener noreferrer" style={{ fontSize: "0.75rem", fontWeight: 600 }}>CV</a>
        : <span style={{ fontSize: "0.75rem", color: "#dc2626" }}>CV ✕</span>}
      {/* Incohérences de prix : signalées, jamais bloquantes (prix libres). */}
      {Array.isArray(d.incoherencesTarifs) && d.incoherencesTarifs.length > 0 && (
        <ul style={{ margin: "4px 0 0", paddingLeft: 16, fontSize: "0.75rem", color: "#b45309", flexBasis: "100%" }}>
          {d.incoherencesTarifs.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
    </div>
  );
}

// Verdict du contrôle automatique (server/services/verificationChauffeur.js) :
// aide à la décision, jamais une décision.
const NIVEAUX = {
  pret:       { l: "Prêt à valider", c: "#15803d", bg: "#dcfce7" },
  a_verifier: { l: "À vérifier",     c: "#b45309", bg: "#fef3c7" },
  incomplet:  { l: "Incomplet",      c: "#b91c1c", bg: "#fee2e2" },
};
export function VerdictAuto({ v }) {
  if (!v) return <span style={{ color: "#94a3b8" }}>—</span>;
  const n = NIVEAUX[v.niveau] || NIVEAUX.a_verifier;
  return (
    <details style={{ fontSize: "0.8rem", minWidth: 150 }}>
      <summary style={{ cursor: "pointer", listStyle: "none" }}>
        <Badge label={`${n.l} · ${v.score}/100`} color={n.c} bg={n.bg} />
      </summary>
      <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 3 }}>
        {v.controles.map((c) => (
          <li key={c.code} style={{ color: c.ok === false ? "#b91c1c" : c.ok === null ? "#64748b" : "#15803d" }}>
            {c.ok === true ? "✓" : c.ok === false ? "✕" : "?"} {c.libelle}
            {c.detail && <div style={{ color: "#64748b", marginLeft: 14 }}>{c.detail}</div>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function CelluleChauffeur({ d }) {
  return (
    <div className={styles.vehicleCell}>
      {d.profilePhoto || d.images?.[0]
        ? <img src={d.profilePhoto || d.images[0]} alt="" className={styles.vehThumb} loading="lazy" decoding="async" style={{ borderRadius: "50%" }} />
        : <div className={styles.vehThumbPlaceholder}><UserRound size={16} aria-hidden="true" /></div>}
      <div>
        <strong>{d.firstName} {d.lastName}</strong>
        {d.demo && <> <Badge label="Démo" color="#64748b" bg="#f1f5f9" /></>}
        <span className={styles.vehMeta}>{d.title}</span>
        {/* Publiée depuis l'ancienne application (2026-12-16) : à demander au partenaire avant de valider. */}
        {d.ficheACompleter?.length > 0 && (
          <span className={styles.vehMeta} style={{ color: "#b45309", fontWeight: 700 }}>
            À compléter (ancienne application) : {d.ficheACompleter.map((c) => ({ horaires: "jours de disponibilité", inclus: "ce que comprend le prix" }[c] || c)).join(", ")}
          </span>
        )}
      </div>
    </div>
  );
}

// Le partenaire qui publie la fiche (compte propriétaire) — nom complet et
// e-mail : seul le prénom était affiché, lu comme un doublon du chauffeur.
// Dossier partenaire unique (13/12/2026) : ouvert d'ici, l'admin voit toutes
// les pièces du partenaire — y compris celles déposées ailleurs que sur la fiche.
function CellulePartenaire({ owner, onOuvrirDossier }) {
  if (!owner) return <span style={{ color: "#94a3b8" }}>—</span>;
  return (
    <div style={{ fontSize: "0.85rem", lineHeight: 1.3 }}>
      <div>{`${owner.firstName || ""} ${owner.lastName || ""}`.trim() || "—"}</div>
      {owner.email && <div style={{ color: "#64748b", fontSize: "0.78rem" }}>{owner.email}</div>}
      {onOuvrirDossier && owner._id && (
        <button type="button" onClick={() => onOuvrirDossier(owner)} aria-label="Ouvrir le dossier partenaire"
          style={{ marginTop: 4, minHeight: 32, padding: "2px 10px", borderRadius: 6, border: "1.5px solid #cbd5e1", background: "#fff", color: "#1e3a6e", fontWeight: 700, fontSize: ".74rem", cursor: "pointer" }}>
          <FolderOpen size={14} aria-hidden="true" /> Dossier
        </button>
      )}
    </div>
  );
}

// 19/12/2026 : écran UNIQUE des chauffeurs. La sous-rubrique « Chauffeurs »
// de Véhicules (même liste, autres boutons, autres compteurs) y est fusionnée :
// filtres statut/recherche/pays/ville, fiches archivées (compte propriétaire
// supprimé), transfert, suppression groupée, propositions d'embauche.
const passeFiltres = (d, { recherche, pays, ville }) => {
  if (pays && d.country !== pays) return false;
  if (ville && d.ville !== ville) return false;
  if (!recherche) return true;
  const q = recherche.toLowerCase();
  return [d.firstName, d.lastName, d.title, d.zone, d.ville, d.owner?.firstName, d.owner?.lastName, d.owner?.email]
    .some((f) => f && String(f).toLowerCase().includes(q));
};

export default function ChauffeursSection({
  bookings, driverRejectModal, driverRejectReason, drivers = [], fmtUSD,
  loadAll, setConfirm, setDriverRejectModal, setDriverRejectReason, updateDriverStatusInPlace, onOuvrirDossier,
  headers, token, showToast, voitEmbauches = true,
}) {
  // Tarifs dans la devise du pays de la fiche (prixDevise, 2026-12-03) : affichés tels quels.
  const { formatLiteral, fmtParDevise, COUNTRIES_CONFIG = [] } = useCurrency();
  const prixFiche = (fiche, montant) => (fiche?.prixDevise ? formatLiteral(montant, fiche.prixDevise) : fmtUSD(montant));
  const [statut, setStatut] = useState("tous");
  const [recherche, setRecherche] = useState("");
  const [pays, setPays] = useState("");
  const [ville, setVille] = useState("");
  const [selection, setSelection] = useState(() => new Set());
  const [suppression, setSuppression] = useState(false);
  const [transfert, setTransfert] = useState(null);
  const villes = useMemo(() => [...new Set(drivers.filter((d) => !pays || d.country === pays).map((d) => d.ville).filter(Boolean))].sort(), [drivers, pays]);
  const paysPresents = useMemo(() => new Set(drivers.map((d) => d.country).filter(Boolean)), [drivers]);
  const filtres = { recherche: recherche.trim(), pays, ville };
  const visibles = drivers.filter((d) => passeFiltres(d, filtres));
  const filtreActif = !!(filtres.recherche || pays || ville);
  const montrer = (k) => statut === "tous" || statut === k;
  const compte = (k) => drivers.filter((d) => d.status === k).length;

  const basculer = (id) => setSelection((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const caseSelection = (d) => (
    <input type="checkbox" aria-label={`Sélectionner ${d.firstName} ${d.lastName}`} checked={selection.has(d._id)} onChange={() => basculer(d._id)} />
  );
  // Ne supprime que des fiches VISIBLES : une sélection masquée par un filtre
  // ne part jamais (même garde que la suppression groupée des véhicules).
  const idsVisibles = new Set(visibles.map((d) => d._id));
  const selectionVisible = [...selection].filter((id) => idsVisibles.has(id));
  const supprimerSelection = () => setConfirm({
    message: `Supprimer définitivement ${selectionVisible.length} fiche(s) chauffeur ? Cette action est irréversible.`,
    action: async () => {
      setSuppression(true);
      try {
        const r = await fetch("/api/drivers/bulk-delete", { method: "POST", headers, body: JSON.stringify({ ids: selectionVisible }) });
        const d = await r.json().catch(() => ({}));
        if (r.ok) { showToast(d.message || "Fiches supprimées."); setSelection(new Set()); loadAll(); }
        else showToast(d.message || "Erreur lors de la suppression.", "error");
      } catch { showToast("Erreur réseau.", "error"); }
      setSuppression(false);
    },
  });
  const boutonTransfert = (d) => (
    <button className={styles.btnGhost} title="Transférer vers un autre compte, pays ou ville" aria-label={`Transférer ${d.firstName} ${d.lastName}`}
      onClick={() => setTransfert({ type: "driver", id: d._id, label: `${d.firstName} ${d.lastName}`, country: d.country, ville: d.ville })}>
      <Shuffle size={16} aria-hidden="true" />
    </button>
  );

  const enAttente = visibles.filter((d) => d.status === "pending");
  // Publication directe (2026-12-16) : les fiches publiées automatiquement
  // depuis moins de 7 jours viennent en tête, marquées « Nouveau » — c'est là
  // que l'administrateur contrôle après coup. Puis les fiches réelles, puis
  // les fiches de démonstration (aucun contrôle à faire).
  const SEPT_JOURS = 7 * 86400000;
  const estNouvelle = (d) => !!d.publieAutoLe && Date.now() - new Date(d.publieAutoLe).getTime() < SEPT_JOURS;
  const publies = visibles.filter((d) => d.status === "approved").sort((a, b) =>
    Number(estNouvelle(b)) - Number(estNouvelle(a))
    || (estNouvelle(a) && estNouvelle(b) ? new Date(b.publieAutoLe) - new Date(a.publieAutoLe) : 0)
    || Number(!!a.demo) - Number(!!b.demo));
  const nouvelles = publies.filter(estNouvelle).length;
  const retires = visibles.filter((d) => d.status === "rejected");
  const archives = visibles.filter((d) => d.status === "archived");
  const refuser = (d) => { setDriverRejectModal({ id: d._id, name: `${d.firstName} ${d.lastName}` }); setDriverRejectReason(""); };

  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><IdCard size={16} aria-hidden="true" /> Gestion des chauffeurs</h2>
          <p className={styles.uiSousTitre}>Une fiche est publiée dès que le dossier du partenaire est complet et que le contrôle automatique (pièces, validité du permis, cohérence du nom, doublons) ne relève aucun manque bloquant. Vous contrôlez après coup : remettre en attente ou retirer.</p>
        </div>
        <BoutonActualiser onClick={loadAll} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: "1.5rem" }}>
        {[
          { icon: <CheckCircle2 size={16} aria-hidden="true" />, label: "Nouvelles publications (7 j)", value: nouvelles, color: "#ff4d2d" },
          { icon: <CheckCircle2 size={16} aria-hidden="true" />, label: "Chauffeurs publiés", value: compte("approved"), color: "#10b981" },
          { icon: <IdCard size={16} aria-hidden="true" />, label: "En attente", value: compte("pending"), color: "#f59e0b" },
          { icon: <Car size={16} aria-hidden="true" />, label: "Missions terminées", value: bookings.filter((b) => b.type === "chauffeur" && b.status === "completed").length, color: "#3b82f6" },
          { icon: <Banknote size={16} aria-hidden="true" />, label: "Revenue chauffeurs", value: fmtParDevise(bookings.filter((b) => b.type === "chauffeur" && b.status === "completed"), (b) => b.montantTotal || 0), color: "#1e3a6e" },
        ].map((k) => <StatCard key={k.label} icon={k.icon} label={k.label} value={k.value} color={k.color} />)}
      </div>

      {/* Filtres — appliqués à toutes les listes ci-dessous */}
      <Pastilles valeur={statut} onChange={setStatut} label="Filtrer les fiches chauffeur" options={[
        { valeur: "tous", libelle: `Toutes (${drivers.length})` },
        { valeur: "pending", libelle: `En attente (${compte("pending")})` },
        { valeur: "approved", libelle: `Publiées (${compte("approved")})` },
        { valeur: "rejected", libelle: `Retirées ou refusées (${compte("rejected")})` },
        { valeur: "archived", libelle: `Archivées (${compte("archived")})` },
      ]} />
      <div style={{ display: "flex", gap: 10, margin: "12px 0 16px", flexWrap: "wrap", alignItems: "center" }}>
        <input className={styles.searchInput} placeholder="Rechercher un chauffeur, une zone, un partenaire…" aria-label="Rechercher un chauffeur"
          value={recherche} onChange={(e) => setRecherche(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
        <select className={styles.filterSelect} aria-label="Pays" value={pays} onChange={(e) => { setPays(e.target.value); setVille(""); }}>
          <option value="">Tous les pays</option>
          {COUNTRIES_CONFIG.filter((c) => paysPresents.has(c.code)).map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
        </select>
        <select className={styles.filterSelect} aria-label="Ville" value={ville} onChange={(e) => setVille(e.target.value)}>
          <option value="">Toutes les villes</option>
          {villes.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        {filtreActif && (
          <button className={styles.btnSmall} onClick={() => { setRecherche(""); setPays(""); setVille(""); }}>✕ Réinitialiser</button>
        )}
        {selectionVisible.length > 0 && (
          <button className={styles.btnDanger} disabled={suppression} onClick={supprimerSelection}>
            <Trash2 size={16} aria-hidden="true" /> Supprimer la sélection ({selectionVisible.length})
          </button>
        )}
      </div>
      {filtreActif && <p style={{ margin: "-6px 0 14px", fontSize: ".8rem", color: "#64748b" }}>{visibles.length} fiche(s) correspondent aux filtres.</p>}

      {/* Dossiers en attente */}
      {montrer("pending") && (
      <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
        <h3 className={styles.chartTitle}><Hourglass size={16} aria-hidden="true" /> En attente ({enAttente.length})</h3>
        {enAttente.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucun profil chauffeur en attente. Une fiche n'attend que si le dossier du partenaire est incomplet, si le contrôle automatique relève un manque bloquant, ou si vous l'avez remise en attente.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th style={{ width: 32 }} aria-label="Sélection" /><th>Chauffeur</th><th>Partenaire</th><th>Contrôle auto</th><th>Tarif</th><th>Zone</th><th>Pièces</th><th>Soumis le</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {enAttente.map((d) => (
                  <tr key={d._id} className={styles.tr}>
                    <td>{caseSelection(d)}</td>
                    <td>
                      <CelluleChauffeur d={d} />
                      <span className={styles.vehMeta} style={{ color: "#64748b" }}>
                        {d.retenuParAdmin ? "Remise en attente par un administrateur"
                          : d.verificationAuto?.niveau === "incomplet" ? "Manque bloquant relevé par le contrôle automatique"
                          : "Dossier du partenaire incomplet : publiée dès qu'il le sera"}
                      </span>
                    </td>
                    <td><CellulePartenaire owner={d.owner} onOuvrirDossier={onOuvrirDossier} /></td>
                    <td><VerdictAuto v={d.verificationAuto} /></td>
                    <td className={styles.tdPrice}>{d.tarif ? `${prixFiche(d, d.tarif)}/j` : "—"}</td>
                    <td style={{ fontSize: "0.85rem", color: "#64748b" }}>{d.zone || d.ville || "—"}</td>
                    <td><PiecesChauffeur d={d} /></td>
                    <td className={styles.tdDate}>{fmtDate(d.createdAt)}</td>
                    <td>
                      <div className={styles.actionBtns}>
                        <button className={styles.btnApprove} onClick={() => setConfirm({ message: d.verificationAuto?.niveau === "incomplet"
                          ? `Le contrôle automatique signale un dossier INCOMPLET (${d.verificationAuto.controles.filter((c) => c.bloquant && c.ok === false).map((c) => c.libelle).join(", ")}). Publier ${d.firstName} ${d.lastName} quand même ?`
                          : `Publier ${d.firstName} ${d.lastName} maintenant ?`, action: () => updateDriverStatusInPlace(d._id, "approved") })}><CheckCircle2 size={16} aria-hidden="true" /> Publier</button>
                        <button className={styles.btnReject} onClick={() => refuser(d)}>✕ Rejeter</button>
                        {boutonTransfert(d)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      )}

      {/* Fiches publiées — y compris celles publiées automatiquement */}
      {montrer("approved") && (
      <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
        <h3 className={styles.chartTitle}><CheckCircle2 size={16} aria-hidden="true" /> Chauffeurs publiés ({publies.length}{nouvelles ? ` dont ${nouvelles} nouvelle${nouvelles > 1 ? "s" : ""}` : ""})</h3>
        {publies.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucun chauffeur publié dans le catalogue.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th style={{ width: 32 }} aria-label="Sélection" /><th>Chauffeur</th><th>Partenaire</th><th>Contrôle auto</th><th>Zone</th><th>Tarif</th><th>Pièces</th><th>Publiée le</th><th>Note</th><th>Actions</th></tr></thead>
              <tbody>
                {publies.map((d) => (
                  <tr key={d._id} className={styles.tr}>
                    <td>{caseSelection(d)}</td>
                    <td>
                      <CelluleChauffeur d={d} />
                      {estNouvelle(d) && <Badge label="Nouveau" color="#c2410c" bg="#ffedd5" />}
                    </td>
                    <td><CellulePartenaire owner={d.owner} onOuvrirDossier={onOuvrirDossier} /></td>
                    <td>{d.demo ? <span style={{ color: "#94a3b8" }}>—</span> : <VerdictAuto v={d.verificationAuto} />}</td>
                    <td style={{ fontSize: "0.85rem", color: "#64748b" }}>{d.zone || d.ville || "—"}</td>
                    <td className={styles.tdPrice}>{d.tarif ? `${prixFiche(d, d.tarif)}/j` : "—"}</td>
                    <td><PiecesChauffeur d={d} /></td>
                    <td className={styles.tdDate}>{fmtDate(d.publieAutoLe || d.createdAt)}</td>
                    <td>{d.noteMoyenne > 0 ? d.noteMoyenne.toFixed(1) : "—"}</td>
                    <td>
                      <div className={styles.actionBtns}>
                        <button className={styles.btnGhost} title="Retire la fiche du catalogue le temps d'un nouvel examen"
                          onClick={() => setConfirm({ message: `Remettre ${d.firstName} ${d.lastName} en attente ? La fiche quitte le catalogue et ne sera plus republiée automatiquement : elle attend votre décision.`, action: () => updateDriverStatusInPlace(d._id, "pending") })}>
                          <Hourglass size={16} aria-hidden="true" /> À revoir
                        </button>
                        <button className={styles.btnReject} onClick={() => refuser(d)}>
                          <Ban size={16} aria-hidden="true" /> Retirer
                        </button>
                        {boutonTransfert(d)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      )}

      {/* Fiches retirées ou refusées — avec leur motif, republiables */}
      {montrer("rejected") && (retires.length > 0 || statut === "rejected") && (
        <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
          <h3 className={styles.chartTitle}><XCircle size={16} aria-hidden="true" /> Retirés ou refusés ({retires.length})</h3>
          {retires.length === 0 ? <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucune fiche retirée ou refusée.</p> : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th style={{ width: 32 }} aria-label="Sélection" /><th>Chauffeur</th><th>Partenaire</th><th>Motif</th><th>Pièces</th><th>Actions</th></tr></thead>
              <tbody>
                {retires.map((d) => (
                  <tr key={d._id} className={styles.tr}>
                    <td>{caseSelection(d)}</td>
                    <td><CelluleChauffeur d={d} /></td>
                    <td><CellulePartenaire owner={d.owner} onOuvrirDossier={onOuvrirDossier} /></td>
                    <td style={{ fontSize: "0.85rem", color: "#64748b" }}>{d.rejectionReason || "—"}</td>
                    <td><PiecesChauffeur d={d} /></td>
                    <td>
                      <div className={styles.actionBtns}>
                        <button className={styles.btnApprove}
                          onClick={() => setConfirm({ message: `Republier ${d.firstName} ${d.lastName} dans le catalogue ?`, action: () => updateDriverStatusInPlace(d._id, "approved") })}>
                          <RotateCcw size={16} aria-hidden="true" /> Republier
                        </button>
                        {boutonTransfert(d)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {/* Fiches archivées : compte propriétaire supprimé (usersController.
          deleteUser). Retirées du catalogue, à transférer à un autre compte
          ou à supprimer — jamais republiées telles quelles. */}
      {montrer("archived") && (archives.length > 0 || statut === "archived") && (
        <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
          <h3 className={styles.chartTitle}><Archive size={16} aria-hidden="true" /> Archivées — compte propriétaire supprimé ({archives.length})</h3>
          {archives.length === 0 ? <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucune fiche archivée.</p> : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th style={{ width: 32 }} aria-label="Sélection" /><th>Chauffeur</th><th>Zone</th><th>Pièces</th><th>Créée le</th><th>Actions</th></tr></thead>
                <tbody>
                  {archives.map((d) => (
                    <tr key={d._id} className={styles.tr}>
                      <td>{caseSelection(d)}</td>
                      <td><CelluleChauffeur d={d} /></td>
                      <td style={{ fontSize: "0.85rem", color: "#64748b" }}>{d.zone || d.ville || "—"}</td>
                      <td><PiecesChauffeur d={d} /></td>
                      <td className={styles.tdDate}>{fmtDate(d.createdAt)}</td>
                      <td>{boutonTransfert(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Route réservée au domaine « partners » (requireAdminScope) : un poste
          qui ne l'a pas (Lecture seule…) recevait un 403 à l'ouverture. */}
      {voitEmbauches && <PropositionsEmbauche headers={headers} token={token} showToast={showToast} />}

      <ModaleTransfert key={transfert?.id || "aucun"} cible={transfert} onClose={() => setTransfert(null)} onDone={loadAll} headers={headers} showToast={showToast} />

      {/* La modale de refus vit dans cet onglet (le bouton « Rejeter » aussi). */}
      {driverRejectModal && (
        <div className={styles.overlay} onClick={() => { setDriverRejectModal(null); setDriverRejectReason(""); }}>
          <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
            <p className={styles.confirmMsg}>Motif du retrait pour « {driverRejectModal.name} »</p>
            <textarea className={styles.textarea} rows={3} value={driverRejectReason}
              onChange={(e) => setDriverRejectReason(e.target.value)}
              placeholder="Motif communiqué au partenaire (documents illisibles, permis expiré…)" />
            <div className={styles.confirmActions}>
              <button className={styles.btnDanger}
                onClick={async () => {
                  await updateDriverStatusInPlace(driverRejectModal.id, "rejected", driverRejectReason || "Retiré par l'administration");
                  setDriverRejectModal(null); setDriverRejectReason("");
                }}>Confirmer</button>
              <button className={styles.btnGhost} onClick={() => { setDriverRejectModal(null); setDriverRejectReason(""); }}>Annuler</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
