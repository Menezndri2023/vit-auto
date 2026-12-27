import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileSignature, IdCard, MapPin, PartyPopper, Upload, X } from "lucide-react";
import useValidationPartenaire from "../../hooks/useValidationPartenaire";
import { secteursDuPartenaire } from "../../constants/partnerTaxonomy";
import { useI18n } from "../../context/I18nContext";
import { libellePiece } from "../../utils/libellesPartenaire";
import styles from "./DemarragePartenaire.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// « Démarrer comme partenaire » — une seule liste (décision de l'exploitant,
// 2026-12-01). Un nouveau partenaire voyait trois systèmes de « choses à
// faire » sans lien entre eux : les étapes KYC, le portail Partenaire
// Fondateur et le bandeau « Compte à valider ». Cette carte les remet dans
// l'ordre, avec un seul bouton par étape :
//   1. vérifier son identité et ses documents — source unique : la validation
//      calculée par le serveur (/api/users/me/validation) ;
//   2. (facultatif) adhérer en ligne à l'Offre Partenaire Fondateur ;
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
function etapeIdentite(t, user, validation, manquants) {
  const aFournir = manquants.length > 0;
  const refusee = user?.kycStatus === "REFUSE" || user?.identityStatus === "rejected";
  if (aFournir) {
    const identiteManque = manquants.some((m) => m.code === "identite" || m.code === "identite_representant");
    return {
      ok: false,
      detail: refusee && identiteManque
        ? t("dem.idRefusee")
        : t("dem.ilReste", { l: manquants.map((m) => libellePiece(t, m)).join(", ") }),
      actions: [{ to: manquants[0]?.lien || "/vendor/dossier", label: refusee && identiteManque ? t("dem.nouvPiece") : t("dem.completer") }],
    };
  }
  const verifiee = user?.kycStatus === "VERIFIE" || user?.identityStatus === "verified";
  return {
    ok: true,
    detail: verifiee ? t("dem.idOk")
      : validation?.statut === "valide" ? t("dem.docsValide")
        : t("dem.docsCours"),
    actions: [],
  };
}

// Coordonnées visibles des clients : téléphone et ville.
function etapeCoordonnees(t, user) {
  // Ville : `business.city` (session, /api/auth/me) ou `defaultLocation.city`
  // (réponse de l'enregistrement du profil, PATCH /api/users/me).
  const ville = user?.business?.city || user?.defaultLocation?.city;
  const manque = [!user?.phone && t("dem.tel"), !ville && t("dem.ville")].filter(Boolean);
  return {
    ok: manque.length === 0,
    detail: manque.length ? t("dem.ajoutez", { l: manque.join(t("dem.et")) }) : t("dem.coordOk"),
    actions: manque.length ? [{ to: "/profile", label: t("dem.monProfil") }] : [],
  };
}

// Adhésion en ligne (23/12/2026) : plus de dossier « soumis » ni de signature
// attendue par l'équipe. L'offre est proposée tant que le partenaire n'est pas
// fondateur et qu'elle ne lui a pas été retirée.

// Étape de publication selon le métier du partenaire.
function etapePublication(t, user, nb) {
  const secteurs = secteursDuPartenaire(user);
  const seul = (m) => secteurs.length > 0 && secteurs.every((x) => x === m);
  const fait = nb > 0;
  if (seul("chauffeur")) return {
    titre: t("dem.ch.titre"),
    // Publication directe dès le dossier complet (exploitant, 2026-12-16).
    detail: fait ? t("dem.ch.fait") : t("dem.ch.afaire"),
    actions: [{ to: "/vendor?type=chauffeur", label: t("dem.ch.btn"), principal: true }],
  };
  if (seul("loisirs")) return {
    titre: t("dem.lo.titre"),
    detail: fait ? t(nb > 1 ? "dem.lo.fait" : "dem.lo.fait1", { n: nb }) : t("dem.lo.afaire"),
    actions: [{ to: "/vendor/submit-activity", label: t("dem.lo.btn"), principal: true }],
  };
  if (seul("exportateur")) return {
    titre: t("dem.ex.titre"),
    detail: fait ? t(nb > 1 ? "dem.ex.fait" : "dem.ex.fait1", { n: nb }) : t("dem.ex.afaire"),
    actions: [{ to: "/importer-dashboard", label: t("dem.ex.btn"), principal: true }],
  };
  if (seul("pieces")) return {
    titre: t("dem.pi.titre"),
    detail: fait ? t(nb > 1 ? "dem.pi.fait" : "dem.pi.fait1", { n: nb }) : t("dem.pi.afaire"),
    actions: [{ to: "/vendor/submit-part", label: t("dem.pi.btn"), principal: true }],
  };
  return {
    titre: t("dem.fl.titre"),
    detail: fait ? t(nb > 1 ? "dem.fl.fait" : "dem.fl.fait1", { n: nb }) : t("dem.fl.afaire"),
    actions: [{ to: "/partner-fleet-import", label: t("dem.fl.import"), principal: true }, { to: "/vendor", label: t("dem.fl.btn") }],
  };
}

export default function DemarragePartenaire({ token, user, nbAnnonces }) {
  const { t } = useI18n();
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
  const dejaTraitee = !!user?.isFounder || dossiers.some((d) => d.isFoundingPartner || ["actif", "accord_signe", "retire"].includes(d.status));
  const publication = etapePublication(t, user, nbAnnonces);

  const etapes = [
    { Icone: IdCard, titre: t("dem.e.identite"), ...etapeIdentite(t, user, validation, manquants) },
    { Icone: MapPin, titre: t("dem.e.coord"), ...etapeCoordonnees(t, user) },
    { ok: nbAnnonces > 0, Icone: Upload, ...publication, actions: nbAnnonces > 0 ? [] : publication.actions },
  ];
  const faites = etapes.filter((e) => e.ok).length;
  // Étapes obligatoires faites : la carte disparaît, l'offre facultative aussi
  // (elle reste dans Outils Pro › Outils avancés).
  if (faites === etapes.length) {
    // Tout est fait et c'est la toute première annonce : on le dit, avec la
    // suite (deuxième annonce, vitrine à partager juste en dessous).
    if (nbAnnonces !== 1 || bravoVu) return null;
    return (
      <section className={`${styles.carte} ${styles.bravo}`} aria-labelledby="bravo-titre" data-testid="premiere-annonce">
        <button type="button" className={styles.fermer} aria-label={t("dem.fermer")} onClick={fermerBravo}><X size={18} aria-hidden="true" /></button>
        <div className={styles.bravoTete}>
          <span className={styles.bravoIcone}><PartyPopper size={22} aria-hidden="true" /></span>
          <div>
            <h2 id="bravo-titre" className={styles.titre}>{t("dem.bravo")}</h2>
            <p className={styles.sous}>{t("dem.bravoTxt")}</p>
          </div>
        </div>
        <div className={styles.actions}>
          {publication.actions.map((a, i) => (
            <Link key={a.to} to={a.to} className={i === 0 ? styles.btnPrincipal : styles.btnSecondaire} onClick={fermerBravo}>
              {i === 0 && publication.actions.length === 1 ? t("dem.autreOffre") : a.label}
            </Link>
          ))}
        </div>
      </section>
    );
  }
  const courante = etapes.findIndex((e) => !e.ok);
  // Offre facultative, après les étapes obligatoires.
  const offre = (dejaTraitee || !offreOuverte) ? null : {
    ok: false, Icone: FileSignature,
    titre: t("dem.of.titre"),
    detail: t("dem.of.detail"),
    actions: [{ to: "/partner-onboarding", label: t("dem.of.btn") }],
  };
  const affichees = offre ? [...etapes, offre] : etapes;

  return (
    <section className={styles.carte} aria-labelledby="demarrage-titre">
      <div className={styles.entete}>
        <div>
          <h2 id="demarrage-titre" className={styles.titre}>{t("dem.titre")}</h2>
          <p className={styles.sous}>{t(faites > 1 ? "dem.progres" : "dem.progres1", { f: faites, n: etapes.length })}</p>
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
