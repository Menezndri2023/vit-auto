import { useEffect } from "react";
import { X, UserRound, ListChecks, FileText, Car, Activity, Lock, ExternalLink, RefreshCw } from "lucide-react";
import { safeHref, safeImgHref, fmtDate } from "../shared.jsx";
import { useCurrency } from "../../../context/CurrencyContext";
import styles from "./DossierPartenaire.module.css";
import { LIBELLE_STATUT_REGISTRE } from "../../../constants/registre";

// Dossier partenaire unique (programme « système complet », 13/12/2026) :
// tout ce que l'admin doit savoir d'un partenaire, en une fenêtre — qui il est,
// ce qui lui manque, TOUTES ses pièces (quelle que soit leur source), ses
// annonces et son activité. Lecture seule : chaque point à traiter mène à
// l'onglet qui prend déjà la décision. Données : GET /api/users/:id/dossier.

// Anciennes pièces PDF encore en base64 : un navigateur refuse d'ouvrir une
// adresse data: dans un onglet ; on passe par un fichier temporaire (blob).
function ouvrirPdfBase64(dataUri) {
  try {
    const octets = Uint8Array.from(atob(dataUri.split(",")[1] || ""), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([octets], { type: "application/pdf" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { /* pièce illisible : rien à ouvrir */ }
}

const LIBELLE_ETAT = { ok: "Fait", a_traiter: "À traiter", manquant: "Manquant", demande: "Demandée", bloque: "Bloqué", en_cours: "En cours", non_requis: "Non exigé" };
const LIBELLE_STATUT_ANNONCE = { approved: "publiée(s)", pending: "en attente", rejected: "refusée(s)", archived: "archivée(s)", draft: "brouillon(s)", sold: "vendue(s)" };

export default function DossierPartenaire({ cible, dossier, chargement, onFermer, onAller, onRenvoyerOffre, renvoiEnCours }) {
  const { formatLiteral } = useCurrency();
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);

  const aller = (onglet) => { onFermer(); onAller(onglet); };
  const p = dossier?.profil;

  return (
    <div className="dossier-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9000, padding: "1rem" }} onClick={onFermer}>
      <div className={styles.fenetre} role="dialog" aria-modal="true" aria-labelledby="dossier-titre" onClick={(e) => e.stopPropagation()} data-testid="dossier-partenaire">
        <div className={styles.entete}>
          <div style={{ minWidth: 0 }}>
            <h3 id="dossier-titre">Dossier partenaire — {p?.nom || [cible?.firstName, cible?.lastName].filter(Boolean).join(" ")}</h3>
            <p className={styles.sousTitre}>Tout le dossier en lecture seule. Les décisions se prennent dans l'onglet indiqué à côté de chaque point.</p>
          </div>
          <button type="button" className={styles.fermer} onClick={onFermer} aria-label="Fermer le dossier"><X size={20} aria-hidden="true" /></button>
        </div>

        <div className={styles.corps}>
          {chargement && <p className={styles.vide}>Chargement du dossier…</p>}
          {!chargement && !dossier && <p className={styles.alerte}>Le dossier n'a pas pu être chargé. Réessayez dans un instant.</p>}

          {!chargement && dossier && (
            <>
              {/* ── Identité ─────────────────────────────────────────── */}
              <section className={styles.bloc} data-testid="dossier-profil">
                <h4><UserRound size={16} aria-hidden="true" /> Le partenaire</h4>
                <div className={styles.grille}>
                  <div><span>Statut / entité</span><strong>{p.entiteLibelle || "Non précisée"}</strong></div>
                  <div><span>Formule</span><strong>{p.formule.libelle}{p.offrePartenaire ? " — Offre Partenaire Fondateur" : ""}</strong></div>
                  <div><span>Pays{p.ville ? " / ville" : ""}</span><strong>{[p.pays, p.ville].filter(Boolean).join(" — ") || "—"}</strong></div>
                  <div><span>Inscrit le</span><strong>{p.inscritLe ? fmtDate(p.inscritLe) : "—"}</strong></div>
                  <div><span>E-mail</span><strong>{p.email || "—"}</strong></div>
                  <div><span>Téléphone</span><strong>{p.telephone || "—"}</strong></div>
                  <div><span>Contact confirmé</span><strong>{p.contactConfirme ? "Oui" : "Non"}</strong></div>
                  <div><span>Compte</span><strong>{p.actif ? "Actif" : "Bloqué"}</strong></div>
                </div>
                <div className={styles.puces}>
                  {p.metiers.length ? p.metiers.map((m) => <span key={m.code} className={styles.puce}>{m.libelle}</span>) : <span className={styles.puce}>Métier non précisé</span>}
                  {p.entreprises.map((e) => <span key={e.id} className={styles.puce}>{e.nom}{e.ville ? ` — ${e.ville}` : ""}</span>)}
                </div>
              </section>

              {/* ── Validation et étapes ─────────────────────────────── */}
              <section className={styles.bloc} data-testid="dossier-etapes">
                <h4><ListChecks size={16} aria-hidden="true" /> Validation — {dossier.validation.statutLibelle}</h4>
                {dossier.validation.manquantes.length > 0 && (
                  <p className={styles.alerte} data-testid="dossier-manquantes">
                    Pièces exigées encore absentes : {dossier.validation.manquantes.map((m) => m.libelle).join(" ; ")}.
                  </p>
                )}
                {dossier.validation.piecesExigees.length > 0 && (
                  <div className={styles.puces} style={{ marginBottom: ".4rem" }}>
                    {dossier.validation.piecesExigees.map((x) => (
                      <span key={x.code} className={`${styles.etat} ${x.fournie ? styles.ok : styles.manquant}`}>{x.fournie ? "✓" : "✗"} {x.libelle}</span>
                    ))}
                  </div>
                )}
                {(dossier.validation.piecesFacultatives || []).length > 0 && (
                  <p className={styles.ligneTexte} data-testid="dossier-facultatives" style={{ marginBottom: ".4rem" }}>
                    <small>
                      Badge « Entreprise vérifiée » — {dossier.validation.piecesFacultatives.map((x) => `${x.libelle} : ${dossier.validation.entrepriseVerifiee
                        ? (dossier.validation.registre?.statut === "auto_valide" ? "vérifié automatiquement (registre officiel), badge affiché" : "contrôlé, badge affiché")
                        : dossier.validation.registre?.statut ? `${LIBELLE_STATUT_REGISTRE[dossier.validation.registre.statut] || dossier.validation.registre.statut}${dossier.validation.registre.motif ? ` (${dossier.validation.registre.motif})` : ""} — détail dans Vérification partenaire, onglet Registre`
                          : x.fournie ? "reçu, à contrôler (Vérification partenaire, onglet Registre)" : "non fourni"}`).join(" ; ")}.
                    </small>
                  </p>
                )}
                {dossier.etapes.map((e) => (
                  <div key={e.code} className={styles.ligne} data-testid={`etape-${e.code}`}>
                    <div className={styles.ligneTexte}><strong>{e.libelle}</strong><small>{e.detail}</small></div>
                    <span className={`${styles.etat} ${styles[e.etat] || ""}`}>{LIBELLE_ETAT[e.etat] || e.etat}</span>
                    {e.renvoyable && onRenvoyerOffre && (
                      <button type="button" className={styles.lien} disabled={renvoiEnCours === e.onboardingId} onClick={() => onRenvoyerOffre(e.onboardingId)}>
                        <RefreshCw size={14} aria-hidden="true" /> Renvoyer le lien de signature
                      </button>
                    )}
                    {e.etat !== "non_requis" && (
                      <button type="button" className={e.etat === "a_traiter" ? styles.lienPrincipal : styles.lien} onClick={() => aller(e.onglet)}>
                        {e.etat === "a_traiter" ? "Traiter" : "Ouvrir"} <ExternalLink size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </section>

              {/* ── Pièces, toutes sources confondues ───────────────── */}
              <section className={styles.bloc} data-testid="dossier-pieces">
                <h4><FileText size={16} aria-hidden="true" /> Pièces déposées ({dossier.pieces.length})</h4>
                {dossier.pieces.length === 0 ? <p className={styles.vide}>Aucune pièce déposée, nulle part.</p> : (
                  <div className={styles.pieces}>
                    {dossier.pieces.map((x, i) => (
                      <div key={`${x.source}-${i}`} className={styles.piece}>
                        {!x.visible ? (
                          <div className={styles.apercuMasque} title={x.raison}><Lock size={18} aria-hidden="true" />{x.raison}</div>
                        ) : x.format === "pdf" && x.url.startsWith("data:application/pdf") ? (
                          <button type="button" className={styles.apercuPdf} style={{ border: "none", cursor: "pointer", width: "100%" }} onClick={() => ouvrirPdfBase64(x.url)}><FileText size={22} aria-hidden="true" />Ouvrir le PDF</button>
                        ) : x.format === "pdf" ? (
                          <a className={styles.apercuPdf} href={safeHref(x.url)} target="_blank" rel="noopener noreferrer"><FileText size={22} aria-hidden="true" />Ouvrir le PDF</a>
                        ) : (
                          <a className={styles.apercu} href={safeImgHref(x.url)} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir : ${x.libelle}`}>
                            <img src={safeImgHref(x.url)} alt={x.libelle} loading="lazy" />
                          </a>
                        )}
                        <div className={styles.pieceTexte}><strong>{x.libelle}</strong><small>{x.sourceLibelle}</small></div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* ── Annonces ─────────────────────────────────────────── */}
              <section className={styles.bloc} data-testid="dossier-annonces">
                <h4><Car size={16} aria-hidden="true" /> Annonces</h4>
                {dossier.annonces.length === 0 ? <p className={styles.vide}>Aucune annonce publiée ou en attente.</p> : dossier.annonces.map((a) => (
                  <div key={a.type} className={styles.ligne}>
                    <div className={styles.ligneTexte}>
                      <strong>{a.libelle} : {a.total}</strong>
                      <small>{Object.entries(a.parStatut).map(([s, n]) => `${n} ${LIBELLE_STATUT_ANNONCE[s] || s}`).join(" · ")}</small>
                    </div>
                    <button type="button" className={styles.lien} onClick={() => aller(a.onglet)}>Ouvrir <ExternalLink size={13} aria-hidden="true" /></button>
                  </div>
                ))}
              </section>

              {/* ── Activité ─────────────────────────────────────────── */}
              <section className={styles.bloc} data-testid="dossier-activite">
                <h4><Activity size={16} aria-hidden="true" /> Activité</h4>
                <div className={styles.grille}>
                  <div><span>Réservations</span><strong>{dossier.activite.reservations.total}</strong></div>
                  <div><span>À confirmer</span><strong>{dossier.activite.reservations.aTraiter}</strong></div>
                  <div><span>En cours</span><strong>{dossier.activite.reservations.enCours}</strong></div>
                  <div><span>Terminées</span><strong>{dossier.activite.reservations.terminees}</strong></div>
                  <div><span>Annulées</span><strong>{dossier.activite.reservations.annulees}</strong></div>
                  <div><span>Transactions import-export</span><strong>{dossier.activite.transactionsImportExport}</strong></div>
                </div>
                {dossier.activite.litigesOuverts > 0 && (
                  <div className={styles.ligne}>
                    <div className={styles.ligneTexte}><strong>Réclamations ouvertes : {dossier.activite.litigesOuverts}</strong></div>
                    <button type="button" className={styles.lienPrincipal} onClick={() => aller("litiges")}>Traiter <ExternalLink size={13} aria-hidden="true" /></button>
                  </div>
                )}
                {dossier.activite.facturesImpayees.length > 0 && (
                  <div className={styles.ligne} data-testid="dossier-impayes">
                    <div className={styles.ligneTexte}>
                      <strong>Factures non réglées : {dossier.activite.facturesImpayees.map((f) => formatLiteral(f.reste, f.devise)).join(" · ")}</strong>
                      <small>{dossier.activite.facturesImpayees.map((f) => `${f.nombre} facture(s) en ${f.devise}`).join(" · ")}</small>
                    </div>
                    <button type="button" className={styles.lien} onClick={() => aller("factures")}>Ouvrir <ExternalLink size={13} aria-hidden="true" /></button>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
