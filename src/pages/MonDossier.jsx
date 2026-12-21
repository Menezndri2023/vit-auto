import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Ban, ArrowLeft, Upload } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import useValidationPartenaire from "../hooks/useValidationPartenaire";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { secteursDuPartenaire, SECTEUR_LABELS, ENTITY_TYPE_LABELS } from "../constants/partnerTaxonomy";
import styles from "./MonDossier.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// MON DOSSIER — les pièces du partenaire, en un seul endroit (lot D, 2026-12-10)
// ═══════════════════════════════════════════════════════════════════════════
// Le serveur exigeait déjà les bonnes pièces selon le métier et l'entité
// (services/validationPartenaire.js : permis + CV pour un chauffeur, pièce
// d'identité pour un particulier, pièce du représentant pour une entreprise ;
// registre de commerce FACULTATIF depuis le 21/12/2026 → badge),
// mais le partenaire devait deviner où les déposer parmi quatre pages
// (/kyc, /partner-certification, formulaire chauffeur, programme fondateur).
// Cette page liste EXACTEMENT ce qui est demandé à SON compte, l'état de
// chaque pièce, et mène au bon formulaire pour chacune.
const DEPOT_SUR_PLACE = new Set(["registre", "identite_representant"]);

export default function MonDossier() {
  useDocumentMeta({ title: "Mon dossier partenaire", robots: "noindex, nofollow" });
  const { user, token } = useAuth();
  const [version, setVersion] = useState(0);
  const v = useValidationPartenaire(token, version);
  const [envoi, setEnvoi] = useState({ code: null, message: "", erreur: false });

  // Pièces d'entreprise déposables ici (2026-12-10) : elles rejoignent le
  // dossier de vérification que l'équipe consulte. Les autres (identité avec
  // selfie, permis, CV) gardent leur parcours dédié.
  const deposer = async (code, fichier) => {
    if (!fichier) return;
    if (fichier.size > 10 * 1024 * 1024) { setEnvoi({ code, message: "Fichier trop lourd (10 Mo au maximum).", erreur: true }); return; }
    setEnvoi({ code, message: "Envoi en cours…", erreur: false });
    try {
      const donnee = await new Promise((ok, ko) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = ko; l.readAsDataURL(fichier); });
      const r = await fetch("/api/partner-verif/me/document", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code, fichier: donnee }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEnvoi({ code, message: d.message || "Dépôt impossible. Réessayez.", erreur: true }); return; }
      setEnvoi({ code: null, message: "Pièce reçue. Votre dossier est mis à jour.", erreur: false });
      setTimeout(() => setVersion((x) => x + 1), 600);
    } catch {
      setEnvoi({ code, message: "Connexion impossible. Réessayez.", erreur: true });
    }
  };

  const metiers = secteursDuPartenaire(user).map((m) => SECTEUR_LABELS[m] || m);
  const entite = ENTITY_TYPE_LABELS[user?.entityType || user?.sellerType] || null;
  const manquants = new Set((v?.manquants || []).map((m) => m.code));

  return (
    <main className={styles.page}>
      <Link to="/vendor/dashboard" className={styles.retour}><ArrowLeft size={16} aria-hidden="true" /> Tableau de bord</Link>
      <h1>Mon dossier</h1>
      <p className={styles.intro}>
        {metiers.length ? <>Activité : <strong>{metiers.join(", ")}</strong>{entite ? <> · {entite}</> : null}. </> : null}
        {/* Identité pour tous les partenaires (13/12/2026) : plus de
            dispense « chauffeur » — la liste vient du serveur. */}
        Voici exactement les pièces demandées pour votre activité. Rien d'autre n'est exigé.{" "}
        {/* Politique de vérification : rattachée à la vérification (2026-12-15),
            plus à l'Offre Partenaire Fondateur qui est facultative et temporaire. */}
        <Link to="/founding-partner-legal?tab=policy" target="_blank" rel="noopener noreferrer">Politique de vérification des partenaires</Link>
      </p>

      {!v && <p className={styles.chargement}>Chargement de votre dossier…</p>}

      {v?.statut === "suspendu" && (
        <p className={styles.alerte} role="alert"><Ban size={16} aria-hidden="true" /> Votre dossier est suspendu. <Link to="/help">Contactez l'assistance</Link>.</p>
      )}
      {v?.statut === "valide" && manquants.size === 0 && (
        <p className={styles.ok} role="status"><CheckCircle2 size={16} aria-hidden="true" /> Votre dossier est complet : votre compte partenaire est validé.</p>
      )}
      {v?.statut === "valide" && manquants.size > 0 && (
        <p className={styles.ok} role="status" data-testid="piece-demandee"><CheckCircle2 size={16} aria-hidden="true" /> Votre compte partenaire est validé et reste actif. VIT AUTO demande désormais à tous ses partenaires la pièce ci-dessous : merci de la fournir.</p>
      )}

      {v && (
        <ul className={styles.liste} aria-label="Pièces demandées">
          {(v.exiges || []).filter((d) => d && typeof d === "object").map((d) => {
            // Validé ou non : une pièce manquante est « à fournir » (pour un
            // partenaire validé, elle est demandée sans bloquer son compte).
            const aFournir = manquants.has(d.code);
            return (
              <li key={d.code} className={aFournir ? styles.aFournir : styles.fournie}>
                {aFournir ? <Circle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
                <span className={styles.libelle}>{d.libelle}</span>
                <span className={styles.etat}>{aFournir ? "À fournir" : "Fournie"}</span>
                {aFournir && DEPOT_SUR_PLACE.has(d.code) && (
                  <label className={styles.action}>
                    <Upload size={16} aria-hidden="true" /> Déposer le fichier
                    <input type="file" accept="image/*,application/pdf" className={styles.fichier}
                      aria-label={`Déposer : ${d.libelle}`} disabled={envoi.code === d.code && !envoi.erreur}
                      onChange={(e) => deposer(d.code, e.target.files?.[0])} />
                  </label>
                )}
                {aFournir && !DEPOT_SUR_PLACE.has(d.code) && d.lien && <Link to={d.lien} className={styles.action}>Déposer →</Link>}
              </li>
            );
          })}
        </ul>
      )}

      {/* Pièce FACULTATIVE (21/12/2026) : le registre de commerce ne bloque
          plus la publication ; contrôlé par l'équipe, il ouvre le badge
          « Entreprise vérifiée » sur les annonces et la page publique. */}
      {(v?.facultatifs || []).filter((f) => f && typeof f === "object").length > 0 && (
        <section className={styles.fondateur} aria-label="Pièces facultatives" data-testid="pieces-facultatives">
          <h2>Facultatif : badge « Entreprise vérifiée »</h2>
          <p>Ces pièces ne sont pas obligatoires pour publier. Une fois contrôlées par notre équipe, elles affichent le badge « Entreprise vérifiée » sur vos annonces : un vrai plus pour rassurer vos clients.</p>
          <ul className={styles.liste}>
            {v.facultatifs.filter((f) => f && typeof f === "object").map((f) => {
              const etat = v.entrepriseVerifiee ? "Badge obtenu" : f.fournie ? "Reçue, en cours de contrôle" : "Facultatif";
              return (
                <li key={f.code} className={f.fournie ? styles.fournie : styles.aFournir}>
                  {f.fournie ? <CheckCircle2 size={18} aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
                  <span className={styles.libelle}>{f.libelle}</span>
                  <span className={styles.etat}>{etat}</span>
                  {!f.fournie && DEPOT_SUR_PLACE.has(f.code) && (
                    <label className={styles.action}>
                      <Upload size={16} aria-hidden="true" /> Déposer le fichier
                      <input type="file" accept="image/*,application/pdf" className={styles.fichier}
                        aria-label={`Déposer : ${f.libelle}`} disabled={envoi.code === f.code && !envoi.erreur}
                        onChange={(e) => deposer(f.code, e.target.files?.[0])} />
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {envoi.message && <p className={envoi.erreur ? styles.alerte : styles.ok} role="status">{envoi.message}</p>}

      {/* Programme fondateur : seulement pour qui y participe. */}
      {user?.isFounder && (
        <section className={styles.fondateur}>
          <h2>Programme partenaire fondateur</h2>
          <p>Votre lettre d'intention et votre accord de partenariat sont consultables dans vos outils Pro.</p>
          <Link to="/partner-pms?section=onboarding" className={styles.action}>Voir mon accord →</Link>
        </section>
      )}
    </main>
  );
}
