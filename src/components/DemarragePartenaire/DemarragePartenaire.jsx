import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileSignature, IdCard, MapPin, PartyPopper, Upload, X } from "lucide-react";
import useValidationPartenaire from "../../hooks/useValidationPartenaire";
import { secteursDuPartenaire } from "../../constants/partnerTaxonomy";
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
//
// 2026-12-10 (exploitant : « les vérifications et l'Offre Partenaire Fondateur doivent
// disparaître après soumission ») :
//  · une étape est faite dès que le dossier est SOUMIS — la suite (examen par
//    l'équipe) ne demande plus rien au partenaire ;
//  · l'Offre Partenaire Fondateur est FACULTATIVE : proposée tant qu'aucun
//    dossier n'est soumis, elle ne compte pas dans la progression et ne
//    retient jamais la carte (elle reste dans Outils Pro › Outils avancés) ;
//  · la publication dépend du métier : un chauffeur publie son profil, pas
//    une flotte ; loisirs → activité ; pièces → pièce.
// ═══════════════════════════════════════════════════════════════════════════
// Lot C (21/12/2026) : trois étapes — identité (avec son état exact),
// coordonnées (téléphone + ville : le téléphone n'est plus demandé à
// l'inscription, or un client doit pouvoir joindre le partenaire), première
// annonce. Le partenaire arrive ici dès son inscription (partnerRequirements).

// État de l'identité, dit au partenaire tel qu'il est.
function etapeIdentite(user, validation, manquants) {
  const aFournir = manquants.length > 0;
  const refusee = user?.kycStatus === "REFUSE" || user?.identityStatus === "rejected";
  if (aFournir) {
    const identiteManque = manquants.some((m) => m.code === "identite" || m.code === "identite_representant");
    return {
      ok: false,
      detail: refusee && identiteManque
        ? "Votre pièce a été refusée : déposez-en une nouvelle, nette et en cours de validité."
        : `Il reste : ${manquants.map((m) => m.libelle).join(", ")}.`,
      actions: [{ to: manquants[0]?.lien || "/vendor/dossier", label: refusee && identiteManque ? "Déposer une nouvelle pièce" : "Compléter" }],
    };
  }
  const verifiee = user?.kycStatus === "VERIFIE" || user?.identityStatus === "verified";
  return {
    ok: true,
    detail: verifiee ? "Identité vérifiée."
      : validation?.statut === "valide" ? "Documents reçus, contrôlés par notre équipe. Vous pouvez déjà publier."
        : "Documents reçus, en cours de contrôle.",
    actions: [],
  };
}

// Coordonnées visibles des clients : téléphone et ville.
function etapeCoordonnees(user) {
  // Ville : `business.city` (session, /api/auth/me) ou `defaultLocation.city`
  // (réponse de l'enregistrement du profil, PATCH /api/users/me).
  const ville = user?.business?.city || user?.defaultLocation?.city;
  const manque = [!user?.phone && "votre téléphone (ou WhatsApp)", !ville && "votre ville"].filter(Boolean);
  return {
    ok: manque.length === 0,
    detail: manque.length ? `Ajoutez ${manque.join(" et ")} : les clients doivent pouvoir vous joindre et vous trouver.` : "Téléphone et ville renseignés.",
    actions: manque.length ? [{ to: "/profile", label: "Compléter mon profil" }] : [],
  };
}

// Dossier soumis : plus rien à faire tant que l'équipe ne renvoie rien.
const SOUMIS = new Set(["soumis", "en_review", "loi_signee", "accord_signe", "actif", "rejete"]);
// L'équipe attend le partenaire : signature ou complément.
const A_SIGNER = { loi_envoyee: "Votre lettre d'intention vous attend : signez-la en ligne.", accord_envoye: "Votre accord Partenaire Fondateur vous attend : signez-le en ligne.", info_demandee: "L'équipe VIT AUTO vous demande un complément d'information." };

// Étape de publication selon le métier du partenaire.
function etapePublication(user, nb) {
  const secteurs = secteursDuPartenaire(user);
  const seul = (m) => secteurs.length > 0 && secteurs.every((x) => x === m);
  const fait = nb > 0;
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  if (seul("chauffeur")) return {
    titre: "Publier votre profil chauffeur",
    // Publication directe dès le dossier complet (exploitant, 2026-12-16).
    detail: fait ? "Profil enregistré : il est en ligne dès que votre dossier est complet." : "Permis, CV et tarifs : votre profil est publié dès que votre dossier est complet.",
    actions: [{ to: "/vendor?type=chauffeur", label: "Publier mon profil", principal: true }],
  };
  if (seul("loisirs")) return {
    titre: "Publier votre première activité",
    detail: fait ? `${pluriel(nb, "activité")} publiée${nb > 1 ? "s" : ""}.` : "Décrivez votre activité, vos créneaux et vos tarifs.",
    actions: [{ to: "/vendor/submit-activity", label: "Publier une activité", principal: true }],
  };
  if (seul("exportateur")) return {
    titre: "Publier votre première annonce export",
    detail: fait ? `${pluriel(nb, "annonce")} export publiée${nb > 1 ? "s" : ""}.` : "Proposez un véhicule à l'export : pays de départ, pays desservis, Incoterm et prix.",
    actions: [{ to: "/importer-dashboard", label: "Publier une annonce export", principal: true }],
  };
  if (seul("pieces")) return {
    titre: "Mettre vos pièces en ligne",
    detail: fait ? `${pluriel(nb, "pièce")} publiée${nb > 1 ? "s" : ""}.` : "Publiez une première pièce, ou importez votre catalogue.",
    actions: [{ to: "/vendor/submit-part", label: "Publier une pièce", principal: true }],
  };
  return {
    titre: "Mettre votre flotte en ligne",
    detail: fait ? `${pluriel(nb, "annonce")} publiée${nb > 1 ? "s" : ""}.` : "Importez toute votre flotte d'un fichier, ou publiez une première annonce.",
    actions: [{ to: "/partner-fleet-import", label: "Importer ma flotte", principal: true }, { to: "/vendor", label: "Publier une annonce" }],
  };
}

export default function DemarragePartenaire({ token, user, nbAnnonces }) {
  const validation = useValidationPartenaire(token);
  // Première annonce en ligne : félicitations UNE fois par compte (lot C).
  const cleBravo = `vit-premiere-annonce-vue-${user?._id || user?.id || ""}`;
  const [bravoVu, setBravoVu] = useState(() => { try { return !!localStorage.getItem(cleBravo); } catch { return true; } });
  const fermerBravo = () => { try { localStorage.setItem(cleBravo, "1"); } catch { /* stockage indisponible */ } setBravoVu(true); };
  const [dossiers, setDossiers] = useState(null);
  // Offre Partenaire Fondateur ouverte ? (date de fin automatique, interrupteur admin).
  // Fermée, elle n'est plus proposée — sauf un dossier déjà commencé.
  const [offreOuverte, setOffreOuverte] = useState(true);
  useEffect(() => {
    let actif = true;
    fetch("/api/partner-onboarding/availability")
      .then((r) => (r.ok ? r.json() : { available: true }))
      .then((d) => { if (actif) setOffreOuverte(d?.available !== false); })
      .catch(() => {});
    return () => { actif = false; };
  }, []);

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
  // Une pièce demandée à un partenaire déjà validé (identité pour tous,
  // 13/12/2026) reste une étape à faire, même si son compte est actif.
  const attente = dossiers.map((d) => A_SIGNER[d.status]).find(Boolean) || null;
  const offreSoumise = !!user?.isFounder || (!attente && dossiers.some((d) => SOUMIS.has(d.status)));
  const brouillon = dossiers.some((d) => d.status === "brouillon");
  const publication = etapePublication(user, nbAnnonces);

  const etapes = [
    { Icone: IdCard, titre: "Vérifier votre identité et vos documents", ...etapeIdentite(user, validation, manquants) },
    { Icone: MapPin, titre: "Renseigner vos coordonnées", ...etapeCoordonnees(user) },
    { ok: nbAnnonces > 0, Icone: Upload, ...publication, actions: nbAnnonces > 0 ? [] : publication.actions },
  ];
  const faites = etapes.filter((e) => e.ok).length;
  // Étapes obligatoires faites : la carte disparaît, l'offre facultative aussi
  // — sauf si l'équipe attend une signature ou un complément.
  if (faites === etapes.length && !attente) {
    // Tout est fait et c'est la toute première annonce : on le dit, avec la
    // suite (deuxième annonce, vitrine à partager juste en dessous).
    if (nbAnnonces !== 1 || bravoVu) return null;
    return (
      <section className={`${styles.carte} ${styles.bravo}`} aria-labelledby="bravo-titre" data-testid="premiere-annonce">
        <button type="button" className={styles.fermer} aria-label="Fermer" onClick={fermerBravo}><X size={18} aria-hidden="true" /></button>
        <div className={styles.bravoTete}>
          <span className={styles.bravoIcone}><PartyPopper size={22} aria-hidden="true" /></span>
          <div>
            <h2 id="bravo-titre" className={styles.titre}>Votre première annonce est en ligne</h2>
            <p className={styles.sous}>Les clients de votre ville peuvent la voir et vous envoyer leurs demandes : vous serez prévenu par notification et par e-mail. Partagez le lien de votre vitrine, juste en dessous, sur WhatsApp et vos réseaux.</p>
          </div>
        </div>
        <div className={styles.actions}>
          {publication.actions.map((a, i) => (
            <Link key={a.to} to={a.to} className={i === 0 ? styles.btnPrincipal : styles.btnSecondaire} onClick={fermerBravo}>
              {i === 0 && publication.actions.length === 1 ? "Ajouter une autre offre" : a.label}
            </Link>
          ))}
        </div>
      </section>
    );
  }
  const courante = etapes.findIndex((e) => !e.ok);
  // Offre facultative, après les étapes, tant qu'aucun dossier n'est soumis.
  const offre = offreSoumise ? null : (!offreOuverte && !attente && !brouillon) ? null : attente ? {
    ok: false, Icone: FileSignature, titre: "Offre Partenaire Fondateur : action requise", detail: attente,
    actions: [{ to: "/partner-onboarding", label: "Ouvrir mon dossier" }],
  } : {
    ok: false, Icone: FileSignature,
    titre: "Offre Partenaire Fondateur (facultatif)",
    detail: brouillon ? "Votre dossier est commencé : reprenez-le quand vous voulez." : "L'Espace Pro offert 12 mois et une commission réduite. Signature en ligne, sans engagement.",
    actions: [{ to: "/partner-onboarding", label: brouillon ? "Reprendre mon dossier" : "Découvrir l'offre" }],
  };
  const affichees = offre ? [...etapes, offre] : etapes;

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
        {affichees.map((e, i) => {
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
