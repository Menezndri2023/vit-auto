import { useEffect } from "react";
import { X, UserRound, ListChecks, FileText, Car, Activity, Lock, ExternalLink, KeyRound, Crown, Wallet, ShoppingBag } from "lucide-react";
import { ApercuPiece, safeHref, fmtDate } from "../shared.jsx";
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
const LIBELLE_CIBLE = { vehicule: "véhicule", chauffeur: "chauffeur", activite: "loisir", piece: "pièce", annonce_ie: "annonce export" };
const oui = (v) => (v ? "Oui" : "Non");
const quand = (d) => (d ? fmtDate(d) : "—");
const LIBELLE_STATUT_ANNONCE = { approved: "publiée(s)", pending: "en attente", rejected: "refusée(s)", archived: "archivée(s)", draft: "brouillon(s)", sold: "vendue(s)" };

export default function DossierPartenaire({ cible, dossier, chargement, onFermer, onAller }) {
  const { formatLiteral } = useCurrency();
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);

  const aller = (onglet) => { onFermer(); onAller(onglet); };
  const p = dossier?.profil;
  const f = dossier?.fiche;
  // Sans rôle connu (ancienne réponse), c'est un dossier de partenaire.
  const estPartenaire = (f?.type?.code || p?.role || "partenaire") === "partenaire";

  return (
    <div className="dossier-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9000, padding: "1rem" }} onClick={onFermer}>
      <div className={styles.fenetre} role="dialog" aria-modal="true" aria-labelledby="dossier-titre" onClick={(e) => e.stopPropagation()} data-testid="dossier-partenaire">
        <div className={styles.entete}>
          <div style={{ minWidth: 0 }}>
            <h3 id="dossier-titre">Fiche du compte — {p?.nom || [cible?.firstName, cible?.lastName].filter(Boolean).join(" ")}</h3>
            <p className={styles.sousTitre}>Tout ce qu'il faut savoir sur ce compte, en lecture seule. Les décisions se prennent dans l'onglet indiqué à côté de chaque point.</p>
            {f && (
              <div className={styles.puces} data-testid="fiche-type">
                <span className={`${styles.puce} ${styles.puceForte}`}>{f.type.libelle}{f.type.detail ? ` · ${f.type.detail}` : ""}</span>
                {f.formule && <span className={styles.puce}>{f.formule.libelle}</span>}
                {f.formule?.fondateur?.actif && <span className={`${styles.puce} ${styles.puceOr}`}>Offre Fondateur</span>}
                {f.formule?.suspendueImpaye && <span className={`${styles.puce} ${styles.puceRouge}`}>Formule suspendue (impayé)</span>}
                {f.compteTest && <span className={`${styles.puce} ${styles.puceViolet}`}>Compte de test</span>}
                {f.compteDemo && <span className={`${styles.puce} ${styles.puceViolet}`}>Compte de démonstration</span>}
                {p && !p.actif && <span className={`${styles.puce} ${styles.puceRouge}`}>Bloqué</span>}
              </div>
            )}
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
                <h4><UserRound size={16} aria-hidden="true" /> {estPartenaire ? "Le partenaire" : "Le compte"}</h4>
                <div className={styles.grille}>
                  {estPartenaire && <div><span>Statut / entité</span><strong>{p.entiteLibelle || "Non précisée"}</strong></div>}
                  {estPartenaire && <div><span>Formule</span><strong>{p.formule.libelle}{p.offrePartenaire ? " — Offre Partenaire Fondateur" : ""}</strong></div>}
                  <div><span>Pays{p.ville ? " / ville" : ""}</span><strong>{[p.pays, p.ville].filter(Boolean).join(" — ") || "—"}</strong></div>
                  <div><span>Inscrit le</span><strong>{p.inscritLe ? fmtDate(p.inscritLe) : "—"}</strong></div>
                  <div><span>E-mail</span><strong>{p.email || "—"}</strong></div>
                  <div><span>Téléphone</span><strong>{p.telephone || "—"}</strong></div>
                  <div><span>Contact confirmé</span><strong>{p.contactConfirme ? "Oui" : "Non"}</strong></div>
                  <div><span>Compte</span><strong>{p.actif ? "Actif" : "Bloqué"}</strong></div>
                </div>
                {estPartenaire && <div className={styles.puces}>
                  {p.metiers.length ? p.metiers.map((m) => <span key={m.code} className={styles.puce}>{m.libelle}</span>) : <span className={styles.puce}>Métier non précisé</span>}
                  {p.entreprises.map((e) => <span key={e.id} className={styles.puce}>{e.nom}{e.ville ? ` — ${e.ville}` : ""}{e.parDefaut ? " (principale)" : ""}</span>)}
                </div>}
              </section>

              {/* ── Compte et sécurité (fiche du compte, 02/01/2027) ──── */}
              {f && (
                <section className={styles.bloc} data-testid="fiche-securite">
                  <h4><KeyRound size={16} aria-hidden="true" /> Compte et sécurité</h4>
                  <div className={styles.grille}>
                    <div><span>Dernière connexion</span><strong>{quand(f.securite.derniereConnexion)}</strong></div>
                    <div><span>Se connecte avec</span><strong>{f.securite.connexionPar}</strong></div>
                    <div><span>E-mail vérifié</span><strong>{oui(f.securite.emailVerifie)}</strong></div>
                    <div><span>Téléphone vérifié</span><strong>{oui(f.securite.telephoneVerifie)}</strong></div>
                    <div><span>Double authentification</span><strong>{oui(f.securite.doubleAuthentification)}</strong></div>
                    <div><span>Parrainé par</span><strong>{f.securite.parrain?.nom || "—"}</strong></div>
                  </div>
                </section>
              )}

              {/* ── Formule et mises en avant ─────────────────────────── */}
              {f?.formule && (
                <section className={styles.bloc} data-testid="fiche-formule">
                  <h4><Crown size={16} aria-hidden="true" /> Formule et mises en avant</h4>
                  <div className={styles.grille}>
                    <div><span>Formule en vigueur</span><strong>{f.formule.libelle}</strong></div>
                    <div><span>Abonnement payé</span><strong>{f.formule.abonnement
                      ? `${f.formule.abonnement.libelle}${f.formule.abonnement.essai ? " (essai)" : ""}${f.formule.abonnement.dureeMois ? ` · ${f.formule.abonnement.dureeMois} mois` : ""}`
                      : "Aucun"}</strong></div>
                    {f.formule.abonnement && <div><span>Période</span><strong>{quand(f.formule.abonnement.debut)} → {quand(f.formule.abonnement.fin)}</strong></div>}
                    {f.formule.abonnement && <div><span>Renouvellement automatique</span><strong>{f.formule.abonnement.essai ? "Non (essai)" : oui(f.formule.abonnement.renouvellementAuto)}</strong></div>}
                    <div><span>Offre Partenaire Fondateur</span><strong>{f.formule.fondateur.actif ? `En cours${f.formule.fondateur.fin ? ` jusqu'au ${fmtDate(f.formule.fondateur.fin)}` : ""}` : f.formule.fondateur.inscrit ? "Terminée ou retirée" : "Non"}</strong></div>
                    <div><span>Crédits « À la une » (pack)</span><strong>{f.formule.misesEnAvant.creditsPack}</strong></div>
                  </div>
                  {f.formule.suspendueImpaye && (
                    <p className={styles.alerte}>Formule suspendue pour la facture impayée {f.formule.suspendueImpaye.reference || ""}{f.formule.suspendueImpaye.le ? ` depuis le ${fmtDate(f.formule.suspendueImpaye.le)}` : ""} : rétablie dès son règlement.</p>
                  )}
                  {f.formule.misesEnAvant.enCours.length > 0 ? f.formule.misesEnAvant.enCours.map((b, i) => (
                    <div key={i} className={styles.ligne}>
                      <div className={styles.ligneTexte}><strong>Mise en avant {b.libelle}</strong><small>Annonce {LIBELLE_CIBLE[b.cible] || b.cible} · jusqu'au {fmtDate(b.fin)}</small></div>
                      <span className={`${styles.etat} ${styles.ok}`}>En cours</span>
                    </div>
                  )) : <p className={styles.vide}>Aucune mise en avant en cours ({f.formule.misesEnAvant.total} au total).</p>}
                </section>
              )}

              {/* ── Finances (poste Finance et Direction) ─────────────── */}
              {f?.finances && (f.finances.soldes.length > 0 || f.finances.aFacturer.length > 0 || f.finances.enVerification.length > 0) && (
                <section className={styles.bloc} data-testid="fiche-finances">
                  <h4><Wallet size={16} aria-hidden="true" /> Finances avec VIT AUTO</h4>
                  {f.finances.soldes.map((c) => (
                    <div key={c.devise} className={styles.ligne}>
                      <div className={styles.ligneTexte}>
                        <strong>{c.solde > 0 ? `Doit ${formatLiteral(c.solde, c.devise)}` : c.solde < 0 ? `En sa faveur : ${formatLiteral(-c.solde, c.devise)}` : `Compte soldé en ${c.devise}`}</strong>
                        <small>Facturé {formatLiteral(c.facture, c.devise)} · réglé {formatLiteral(c.regle, c.devise)} (depuis l'inscription)</small>
                      </div>
                      <span className={`${styles.etat} ${c.solde > 0 ? styles.a_traiter : styles.ok}`}>{c.devise}</span>
                    </div>
                  ))}
                  {f.finances.aFacturer.length > 0 && <p className={styles.ligneTexte}><small>Sur la prochaine facture : {f.finances.aFacturer.map((x) => formatLiteral(x.montant, x.devise)).join(" · ")}</small></p>}
                  {f.finances.enVerification.length > 0 && <p className={styles.ligneTexte}><small>Virements déclarés à vérifier : {f.finances.enVerification.map((x) => `${formatLiteral(x.montant, x.devise)} (${x.nombre})`).join(" · ")}</small></p>}
                  <div className={styles.ligne}>
                    <div className={styles.ligneTexte}><small>Détail : Finance › Tableau de bord, relevé de compte en PDF.</small></div>
                    <button type="button" className={styles.lien} onClick={() => aller("tableau_finance")}>Ouvrir <ExternalLink size={13} aria-hidden="true" /></button>
                  </div>
                </section>
              )}

              {/* ── En tant que client ────────────────────────────────── */}
              {f && (!estPartenaire || f.client.reservations > 0 || f.client.dossiersImport > 0) && (
                <section className={styles.bloc} data-testid="fiche-client">
                  <h4><ShoppingBag size={16} aria-hidden="true" /> {estPartenaire ? "Ses commandes en tant que client" : "Ses commandes"}</h4>
                  <div className={styles.grille}>
                    <div><span>Réservations faites</span><strong>{f.client.reservations}</strong></div>
                    <div><span>En cours</span><strong>{f.client.enCours}</strong></div>
                    <div><span>Terminées</span><strong>{f.client.terminees}</strong></div>
                    <div><span>Annulées</span><strong>{f.client.annulees}</strong></div>
                    <div><span>Dernière réservation</span><strong>{quand(f.client.derniereReservation)}</strong></div>
                    <div><span>Dépenses (terminées)</span><strong>{f.client.depenses.length ? f.client.depenses.map((d) => formatLiteral(d.montant, d.devise)).join(" · ") : "—"}</strong></div>
                    <div><span>Points de fidélité</span><strong>{f.client.pointsFidelite}</strong></div>
                    <div><span>Dossiers d'import</span><strong>{f.client.dossiersImport}</strong></div>
                  </div>
                </section>
              )}

              {/* ── Validation et étapes (partenaires) ───────────────── */}
              {(estPartenaire || dossier.etapes.length > 0) && <section className={styles.bloc} data-testid="dossier-etapes">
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
                    {e.etat !== "non_requis" && (
                      <button type="button" className={e.etat === "a_traiter" ? styles.lienPrincipal : styles.lien} onClick={() => aller(e.onglet)}>
                        {e.etat === "a_traiter" ? "Traiter" : "Ouvrir"} <ExternalLink size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </section>}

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
                          <ApercuPiece key={x.url} url={x.url} libelle={x.libelle} lienImage classeLienImage={styles.apercu} classeTuile={styles.apercuPdf} />
                        )}
                        <div className={styles.pieceTexte}><strong>{x.libelle}</strong><small>{x.sourceLibelle}</small></div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* ── Annonces ─────────────────────────────────────────── */}
              {(estPartenaire || dossier.annonces.length > 0) && <section className={styles.bloc} data-testid="dossier-annonces">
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
              </section>}

              {/* ── Activité de partenaire ───────────────────────────── */}
              {estPartenaire && <section className={styles.bloc} data-testid="dossier-activite">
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
              </section>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
