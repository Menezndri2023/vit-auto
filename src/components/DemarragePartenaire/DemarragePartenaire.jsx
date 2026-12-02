import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileSignature, IdCard, Upload } from "lucide-react";
import useValidationPartenaire from "../../hooks/useValidationPartenaire";
import styles from "./DemarragePartenaire.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// « Démarrer comme partenaire » — une seule liste (décision de l'exploitant,
// 2026-12-01). Un nouveau partenaire voyait trois systèmes de « choses à
// faire » sans lien entre eux : les étapes KYC, le portail Partenaire
// Fondateur et le bandeau « Compte à valider ». Cette carte les remet dans
// l'ordre, avec un seul bouton par étape :
//   1. vérifier son identité et ses documents — source unique : la validation
//      calculée par le serveur (/api/users/me/validation) ;
//   2. signer la lettre d'intention et l'accord Partenaire Fondateur ;
//   3. mettre sa flotte en ligne — import de fichier ou première annonce.
// Elle disparaît d'elle-même quand tout est fait.
// ═══════════════════════════════════════════════════════════════════════════
const SIGNE = new Set(["accord_signe", "actif"]);

export default function DemarragePartenaire({ token, user, nbAnnonces }) {
  const validation = useValidationPartenaire(token);
  const [dossiers, setDossiers] = useState(null);

  useEffect(() => {
    if (!token) return undefined;
    let actif = true;
    fetch("/api/partner-onboarding/my/all", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { onboardings: [] }))
      .then((d) => { if (actif) setDossiers(d.onboardings || []); })
      .catch(() => { if (actif) setDossiers([]); });
    return () => { actif = false; };
  }, [token]);

  // Rien n'est affiché tant que les deux sources ne sont pas connues : une
  // case « à faire » qui se coche une seconde plus tard ferait douter.
  if (!validation || dossiers === null) return null;

  const manquants = Array.isArray(validation.manquants) ? validation.manquants.filter((m) => m && typeof m === "object") : [];
  const identiteOk = validation.statut === "valide" || manquants.length === 0;
  const signeOk = !!user?.isFounder || dossiers.some((d) => SIGNE.has(d.status));
  const flotteOk = nbAnnonces > 0;

  const etapes = [
    {
      ok: identiteOk, Icone: IdCard,
      titre: "Vérifier votre identité et vos documents",
      detail: identiteOk ? "Vérification terminée." : `Il reste : ${manquants.map((m) => m.libelle).join(", ")}.`,
      actions: identiteOk ? [] : [{ to: manquants[0]?.lien || "/kyc", label: "Compléter" }],
    },
    {
      ok: signeOk, Icone: FileSignature,
      titre: "Signer votre lettre d'intention et votre accord",
      detail: signeOk ? "Documents signés : vous êtes Partenaire Fondateur." : "Programme Partenaire Fondateur : 12 mois offerts, signature en ligne.",
      actions: signeOk ? [] : [{ to: "/partner-onboarding", label: "Ouvrir mon dossier" }],
    },
    {
      ok: flotteOk, Icone: Upload,
      titre: "Mettre votre flotte en ligne",
      detail: flotteOk ? `${nbAnnonces} annonce${nbAnnonces > 1 ? "s" : ""} publiée${nbAnnonces > 1 ? "s" : ""}.` : "Importez toute votre flotte d'un fichier, ou publiez une première annonce.",
      actions: flotteOk ? [] : [{ to: "/partner-fleet-import", label: "Importer ma flotte", principal: true }, { to: "/vendor", label: "Publier une annonce" }],
    },
  ];
  const faites = etapes.filter((e) => e.ok).length;
  if (faites === etapes.length) return null;
  const courante = etapes.findIndex((e) => !e.ok);

  return (
    <section className={styles.carte} aria-labelledby="demarrage-titre">
      <div className={styles.entete}>
        <div>
          <h2 id="demarrage-titre" className={styles.titre}>Démarrer comme partenaire</h2>
          <p className={styles.sous}>{faites} étape{faites > 1 ? "s" : ""} sur {etapes.length} — dans cet ordre, une seule chose à faire à la fois.</p>
        </div>
        <div className={styles.jauge} aria-hidden="true"><span style={{ width: `${(faites / etapes.length) * 100}%` }} /></div>
      </div>
      <ol className={styles.liste}>
        {etapes.map((e, i) => {
          const { Icone } = e;
          return (
            <li key={e.titre} className={`${styles.etape} ${e.ok ? styles.faite : ""} ${i === courante ? styles.courante : ""}`}>
              <span className={styles.pastille}>{e.ok ? <Check size={16} aria-hidden="true" /> : <Icone size={16} aria-hidden="true" />}</span>
              <div className={styles.texte}>
                <strong>{e.titre}</strong>
                <span>{e.detail}</span>
              </div>
              {e.actions.length > 0 && (
                <div className={styles.actions}>
                  {e.actions.map((a) => (
                    <Link key={a.to} to={a.to} className={a.principal || (i === courante && e.actions.length === 1) ? styles.btnPrincipal : styles.btnSecondaire}>{a.label}</Link>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
