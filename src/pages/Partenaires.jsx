import Ico from "../components/Icone/Ico";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { useI18n } from "../context/I18nContext";
import { useAuth } from "../context/AuthContext";
import { useOffrePartenaire, dateFinOffre } from "../hooks/useOffrePartenaire";
import { GRILLES_COMMISSION_REPLI, pourcent } from "../constants/grillesCommission";
import { lienAvecOrigine, metierDeCampagne, signalerEtapeCampagne } from "../utils/origineInscription";
import css from "./Partenaires.module.css";

// Page « Devenir partenaire », version courte (2026-12-16) : de 14 écrans de
// téléphone à environ 6. Héros à un seul bouton, 3 arguments, 4 étapes avec la
// liste des pièces à fournir, la grille des commissions, l'Offre Partenaire Fondateur
// (seulement si elle est ouverte), puis l'appel final. L'espace pro et
// l'import-export restent accessibles par deux liens simples en bas de page.
//
// Les liens d'inscription portent `from=partenaires` et les `utm_*` d'arrivée
// (utils/origineInscription.js) : le tableau de Direction compte ainsi les
// nouveaux partenaires venus de cette page, sans cookie ni stockage.

const ARGUMENTS = [
  { icon: "🌍", cle: "b1" },
  { icon: "💳", cle: "b4" },
  { icon: "📄", cle: "b2" },
];

const ETAPES = ["s1", "s2", "s3", "s4"];
const FOURNIR = ["p1", "p2", "p3", "p4", "p5", "p6"];
const FONDATEUR = ["f1", "f2", "f3", "f4", "f5"];

// Deux taux par métier (2026-12-11) : la grille des fondateurs et des abonnés
// (`standard`) et celle de l'Espace Gratuit à sa date d'effet (`gratuit`).
// Source : constants/grillesCommission.js, miroir vérifié du serveur.
const G = GRILLES_COMMISSION_REPLI;
// Ligne du tableau mise en avant quand la campagne d'arrivée désigne un métier.
const LIGNE_DU_METIER = { loueur: "rental", vendeur: "sale", pieces: "parts", chauffeur: "driver", loisirs: "leisure" };

const COMMISSIONS = [
  { cle: "rental",    grille: "location" },
  { cle: "sale",      grille: "vente" },
  { cle: "parts",     grille: "piece" },
  { cle: "driver",    grille: "chauffeur" },
  { cle: "export",    grille: "import_export" },
  { cle: "leisure",   grille: "activite" },
  { cle: "leasing",   grille: "leasing" },
  { cle: "logistics", fixe: "0 %" },
  { cle: "insurance", tauxCle: "part.negotiated" },
].map((c) => (c.grille
  ? { ...c, taux: pourcent(G.standard[c.grille]), tauxGratuit: pourcent(G.gratuit[c.grille]) }
  : { ...c, taux: c.fixe, tauxGratuit: c.fixe }));

export default function Partenaires() {
  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  const { t, lang } = useI18n();
  const offre = useOffrePartenaire();
  const { user } = useAuth();
  const { search } = useLocation();
  const estPartenaire = user?.role === "partenaire" || !!user?.isFounder;
  // Publicité d'arrivée → accroche du métier et métier présélectionné (23/12/2026).
  const metier = metierDeCampagne(search);
  const inscription = lienAvecOrigine(metier ? `/register?role=partenaire&activite=${metier}` : "/register?role=partenaire", "partenaires", search);
  const hero = metier
    ? { h1a: t(`part.m.${metier}.h1a`), h1b: t(`part.m.${metier}.h1b`), desc: t(`part.m.${metier}.desc`) }
    : { h1a: t("part.h1a"), h1b: t("part.h1b"), desc: t("part.heroDesc") };
  // Entonnoir des campagnes (23/12/2026) : visite comptée une fois par onglet.
  useEffect(() => { signalerEtapeCampagne("visite", search); }, [search]);
  const clicInscription = estPartenaire ? undefined : () => signalerEtapeCampagne("clic_inscription", search);
  useDocumentMeta({
    title:       t("part.metaTitle"),
    description: t("part.metaDesc"),
    traduite:    true,
  });

  return (
    <div className={css.page}>

      {/* ── Héros : un seul bouton ── */}
      <header className={css.hero}>
        <span className={css.badge}>{t("part.badge")}</span>
        <h1 data-metier={metier || undefined}>{hero.h1a}<br /><span>{hero.h1b}</span></h1>
        <p>{hero.desc}</p>
        {estPartenaire
          ? <Link to="/vendor/dashboard" className={css.cta}>{t("part.hubCta")}</Link>
          : <Link to={inscription} className={css.cta} onClick={clicInscription}>{t("part.becomeCta")}</Link>}
      </header>

      {/* ── 3 arguments ── */}
      <section className={css.section}>
        <h2 className={css.titre}>{t("part.whyTitle")}</h2>
        <div className={css.arguments}>
          {ARGUMENTS.map((a) => (
            <div key={a.cle} className={css.argument}>
              <span className={css.argumentIco}><Ico e={a.icon} /></span>
              <div>
                <h3>{t(`part.${a.cle}.title`)}</h3>
                <p>{t(`part.${a.cle}.desc`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── 4 étapes + pièces à fournir ── */}
      <section className={css.section}>
        <h2 className={css.titre}>{t("part.howTitle")}</h2>
        <ol className={css.etapes}>
          {ETAPES.map((cle) => (
            <li key={cle} className={css.etape}>
              <div>
                <strong>{t(`part.${cle}.title`)}</strong>
                <span>{t(`part.${cle}.desc`)}</span>
              </div>
            </li>
          ))}
        </ol>
        <details className={css.repli}>
          <summary>{t("part.provideTitle")}</summary>
          <ul>{FOURNIR.map((cle) => <li key={cle}>{t(`part.${cle}`)}</li>)}</ul>
        </details>
      </section>

      {/* ── Commissions : taux actuel et Espace Gratuit ── */}
      <section className={`${css.section} ${css.commissions}`}>
        <h2 className={css.titre}>{t("part.commTitle")}</h2>
        <p className={css.sousTitre}>{t("part.commSub")}</p>
        <table className={css.tableau}>
          <thead>
            <tr>
              <th scope="col">{t("part.commCol")}</th>
              <th scope="col">{t("part.rateNow")}</th>
              <th scope="col">{t("part.rateFree")}</th>
            </tr>
          </thead>
          <tbody>
            {COMMISSIONS.map((c) => {
              const taux = c.taux || t(c.tauxCle);
              return (
                <tr key={c.cle} className={LIGNE_DU_METIER[metier] === c.cle ? css.ligneMetier : undefined}>
                  <th scope="row">{t(`part.c.${c.cle}`)}</th>
                  <td className={css.tauxActuel}>{taux}</td>
                  <td className={css.tauxGratuit}>{c.tauxGratuit || taux}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <details className={css.repli}>
          <summary>{t("part.commDetail")}</summary>
          <p>{t("part.commDesc")}</p>
          <ul>{COMMISSIONS.map((c) => <li key={c.cle}><strong>{t(`part.c.${c.cle}`)}</strong> — {t(`part.c.${c.cle}Note`)}</li>)}</ul>
        </details>
      </section>

      {/* ── Offre Partenaire Fondateur — masquée quand elle est fermée ── */}
      {offre.ouverte && (
        <section id="offre-fondateur" className={`${css.section} ${css.offre}`}>
          <span className={css.offreBandeau}>{t("part.mandatory", { date: dateFinOffre(offre.finInscriptions, lang) })}</span>
          <h2><Ico e="👑" /> {t("part.founderTitle")}</h2>
          <p>{t("part.founderDesc")}</p>
          <ul className={css.offreListe}>
            {FONDATEUR.map((cle) => <li key={cle}>{t(`part.${cle}.label`)}</li>)}
          </ul>
          <div className={css.offreBas}>
            {/* Un partenaire déjà inscrit rejoint l'offre depuis son dossier, pas par une nouvelle inscription. */}
            <Link to={estPartenaire ? "/partner-onboarding" : inscription} className={css.cta} onClick={clicInscription}>
              {t(!estPartenaire ? "part.becomeCta" : user?.isFounder ? "part.myOfferCta" : "part.joinOfferCta")}
            </Link>
            <span>{t("part.founderWindow")}</span>
          </div>
        </section>
      )}

      {/* ── Appel final ── */}
      <section className={css.final}>
        <h2>{t("part.ctaTitle")}</h2>
        <p>{t("part.ctaDesc")}</p>
        <Link to={estPartenaire ? "/vendor/dashboard" : inscription} className={css.cta} onClick={clicInscription}>
          {t(estPartenaire ? "part.hubCta" : "part.ctaStart")}
        </Link>
        <nav className={css.liens} aria-label={t("part.moreLinks")}>
          <Link to="/conditions-partenaires">{t("part.ctaTerms")}</Link>
          {!estPartenaire && <Link to="/vendor/dashboard">{t("part.hubCta")}</Link>}
          <Link to="/import-export">{t("part.ieCta")}</Link>
        </nav>
      </section>

    </div>
  );
}
