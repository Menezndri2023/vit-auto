import { Badge, StatCard, fmtDate, BoutonActualiser } from "../shared.jsx";
import { Ban, Banknote, Car, CheckCircle2, FolderOpen, Hourglass, IdCard, RotateCcw, UserRound, XCircle } from "lucide-react";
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

export default function ChauffeursSection({
  bookings, driverRejectModal, driverRejectReason, drivers = [], fmtUSD,
  loadAll, setConfirm, setDriverRejectModal, setDriverRejectReason, updateDriverStatusInPlace, onOuvrirDossier,
}) {
  // Tarifs dans la devise du pays de la fiche (prixDevise, 2026-12-03) : affichés tels quels.
  const { formatLiteral } = useCurrency();
  const prixFiche = (fiche, montant) => (fiche?.prixDevise ? formatLiteral(montant, fiche.prixDevise) : fmtUSD(montant));
  const enAttente = drivers.filter((d) => d.status === "pending");
  // Publication directe (2026-12-16) : les fiches publiées automatiquement
  // depuis moins de 7 jours viennent en tête, marquées « Nouveau » — c'est là
  // que l'administrateur contrôle après coup. Puis les fiches réelles, puis
  // les fiches de démonstration (aucun contrôle à faire).
  const SEPT_JOURS = 7 * 86400000;
  const estNouvelle = (d) => !!d.publieAutoLe && Date.now() - new Date(d.publieAutoLe).getTime() < SEPT_JOURS;
  const publies = drivers.filter((d) => d.status === "approved").sort((a, b) =>
    Number(estNouvelle(b)) - Number(estNouvelle(a))
    || (estNouvelle(a) && estNouvelle(b) ? new Date(b.publieAutoLe) - new Date(a.publieAutoLe) : 0)
    || Number(!!a.demo) - Number(!!b.demo));
  const nouvelles = publies.filter(estNouvelle).length;
  const retires = drivers.filter((d) => d.status === "rejected");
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
          { icon: <CheckCircle2 size={16} aria-hidden="true" />, label: "Chauffeurs publiés", value: publies.length, color: "#10b981" },
          { icon: <IdCard size={16} aria-hidden="true" />, label: "En attente", value: enAttente.length, color: "#f59e0b" },
          { icon: <Car size={16} aria-hidden="true" />, label: "Missions terminées", value: bookings.filter((b) => b.type === "chauffeur" && b.status === "completed").length, color: "#3b82f6" },
          { icon: <Banknote size={16} aria-hidden="true" />, label: "Revenue chauffeurs", value: fmtUSD(bookings.filter((b) => b.type === "chauffeur" && b.status === "completed").reduce((s, b) => s + (b.montantTotal || 0), 0)), color: "#1e3a6e" },
        ].map((k) => <StatCard key={k.label} icon={k.icon} label={k.label} value={k.value} color={k.color} />)}
      </div>

      {/* Dossiers en attente */}
      <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
        <h3 className={styles.chartTitle}><Hourglass size={16} aria-hidden="true" /> En attente ({enAttente.length})</h3>
        {enAttente.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucun profil chauffeur en attente. Une fiche n'attend que si le dossier du partenaire est incomplet, si le contrôle automatique relève un manque bloquant, ou si vous l'avez remise en attente.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Chauffeur</th><th>Partenaire</th><th>Contrôle auto</th><th>Tarif</th><th>Zone</th><th>Pièces</th><th>Soumis le</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {enAttente.map((d) => (
                  <tr key={d._id} className={styles.tr}>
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fiches publiées — y compris celles publiées automatiquement */}
      <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
        <h3 className={styles.chartTitle}><CheckCircle2 size={16} aria-hidden="true" /> Chauffeurs publiés ({publies.length}{nouvelles ? ` dont ${nouvelles} nouvelle${nouvelles > 1 ? "s" : ""}` : ""})</h3>
        {publies.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucun chauffeur publié dans le catalogue.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Chauffeur</th><th>Partenaire</th><th>Contrôle auto</th><th>Zone</th><th>Tarif</th><th>Pièces</th><th>Publiée le</th><th>Note</th><th>Actions</th></tr></thead>
              <tbody>
                {publies.map((d) => (
                  <tr key={d._id} className={styles.tr}>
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fiches retirées ou refusées — avec leur motif, republiables */}
      {retires.length > 0 && (
        <div className={styles.chartCard}>
          <h3 className={styles.chartTitle}><XCircle size={16} aria-hidden="true" /> Retirés ou refusés ({retires.length})</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Chauffeur</th><th>Partenaire</th><th>Motif</th><th>Pièces</th><th>Actions</th></tr></thead>
              <tbody>
                {retires.map((d) => (
                  <tr key={d._id} className={styles.tr}>
                    <td><CelluleChauffeur d={d} /></td>
                    <td><CellulePartenaire owner={d.owner} onOuvrirDossier={onOuvrirDossier} /></td>
                    <td style={{ fontSize: "0.85rem", color: "#64748b" }}>{d.rejectionReason || "—"}</td>
                    <td><PiecesChauffeur d={d} /></td>
                    <td>
                      <button className={styles.btnApprove}
                        onClick={() => setConfirm({ message: `Republier ${d.firstName} ${d.lastName} dans le catalogue ?`, action: () => updateDriverStatusInPlace(d._id, "approved") })}>
                        <RotateCcw size={16} aria-hidden="true" /> Republier
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
