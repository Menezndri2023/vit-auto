import { Check, Minus } from "lucide-react";
import { useI18n } from "../../context/I18nContext";
import { PLAN_INCLUDED_BOOSTS } from "../../constants/subscriptionPlans";
import { PLAN_SEATS, PLAN_SUPPORT_SLA_HOURS, PLACES_VITRINE_PAR_PLAN, PLAN_SECTEURS, PLAN_QUOTA_ANNONCES, LIBELLE_PLAN, FEATURE_MIN_PLAN, GRATUIT_PAR_SECTEUR } from "../../constants/planFeatures";
import styles from "./ComparatifFormules.module.css";

// Tableau comparatif des formules (découpage des formules, exploitant
// 31/12/2026) : Gratuit → Pro → Premium → Offre Fondateur. Chaque case est
// calculée depuis les MÊMES constantes que les verrous (FEATURE_MIN_PLAN via
// planOuvre, quotas, sièges, délais) : la page ne peut pas promettre autre
// chose que ce que l'espace partenaire ouvre réellement.
// L'Offre Fondateur ouvre l'Espace Pro : sa colonne vaut celle du Pro.

const PALIERS = ["free", "business", "exportateur"];
const RANG = { free: 0, business: 1, exportateur: 2 };
// Même règle que server/constants/planFeatures.js (planOuvre) : un outil
// absent de la matrice n'est jamais annoncé comme inclus.
const ouvert = (palier, feature) => {
  const min = FEATURE_MIN_PLAN[feature];
  return !!min && (RANG[palier] ?? 0) >= RANG[min];
};

// L'import par fichier n'existe que pour certains métiers (flotte, stock de
// pièces, annonces export, activités) : la ligne suit le métier affiché.
const IMPORTS = ["outil.fleetImport", "outil.partsImport", "outil.exportImport", "outil.activitiesImport", "outil.driversImport"];
const aUnImport = (secteur) => !secteur || (GRATUIT_PAR_SECTEUR[secteur] || []).some((x) => IMPORTS.includes(x.key));

export default function ComparatifFormules({ fondateur = null, secteur = null }) {
  const { t } = useI18n();
  const nombre = (v, illimite) => (v == null ? illimite : String(v));
  // Une ligne = un libellé + une valeur par palier (true/false ou texte).
  const outil = (feature) => PALIERS.map((p) => ouvert(p, feature));
  const groupes = [
    {
      titre: t("cmp.g.gerer"), sous: t("cmp.g.gererSub"),
      lignes: [
        [t("cmp.metiers"), PALIERS.map((p) => nombre(PLAN_SECTEURS[p], t("cmp.illimites")))],
        [t("cmp.annonces"), PALIERS.map((p) => nombre(PLAN_QUOTA_ANNONCES[p], t("cmp.illimitees")))],
        [t("cmp.reservations"), [true, true, true]],
        [t("cmp.recu"), [true, true, true]],
        [t("cmp.pagePublique"), [true, true, true]],
        ...(aUnImport(secteur) ? [[t("cmp.import"), outil("importFlotte")]] : []),
        [t("cmp.acces"), PALIERS.map((p) => String(PLAN_SEATS[p] ?? 1))],
        [t("cmp.assistance"), PALIERS.map((p) => t("cmp.heures", { n: PLAN_SUPPORT_SLA_HOURS[p] ?? 72 }))],
      ],
    },
    {
      titre: t("cmp.g.developper"), sous: t("cmp.g.developperSub"),
      lignes: [
        [t("cmp.vitrine"), outil("lienCourtVitrine")],
        [t("cmp.flotte"), outil("maFlotte")],
        [t("cmp.clients"), outil("fichierClients")],
        [t("cmp.entreprises"), outil("multiEntreprises")],
        [t("cmp.documents"), outil("documentsClient")],
        [t("cmp.tarifs"), outil("promotions")],
        [t("cmp.stats"), outil("statistiques")],
        [t("cmp.boosts"), PALIERS.map((p) => (PLAN_INCLUDED_BOOSTS[p] ? t("cmp.parMois", { n: PLAN_INCLUDED_BOOSTS[p] }) : false))],
        // Lot F3a : Premium seul (2 par mois) — server/constants/miseEnAvant.js PLAN_INCLUDED_ACCUEIL.
        [t("cmp.boostsAccueil"), PALIERS.map((p) => (p === "exportateur" ? t("cmp.parMois", { n: 2 }) : false))],
        [t("cmp.vitrineAccueil"), PALIERS.map((p) => (PLACES_VITRINE_PAR_PLAN[p] ? String(PLACES_VITRINE_PAR_PLAN[p]) : false))],
      ],
    },
    {
      titre: t("cmp.g.piloter"), sous: t("cmp.g.piloterSub"),
      lignes: [
        [t("cmp.export"), outil("exportStatistiques")],
        [t("cmp.rapport"), outil("rapportMensuel")],
        [t("cmp.api"), outil("accesApi")],
      ],
    },
  ];

  const cellule = (v) => (v === true
    ? <Check size={18} className={styles.oui} aria-label={t("cmp.inclus")} />
    : v === false
      ? <Minus size={18} className={styles.non} aria-label={t("cmp.nonInclus")} />
      : <span className={styles.valeur}>{v}</span>);

  return (
    <section className={styles.section} aria-labelledby="comparatif-titre" data-comparatif-formules>
      <div className={styles.entete}>
        <h2 id="comparatif-titre">{t("cmp.titre")}</h2>
        <p>{t("cmp.sous")}</p>
      </div>
      <div className={styles.defilement}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.coin}><span className={styles.sr}>{t("cmp.fonction")}</span></th>
              {PALIERS.map((p) => (
                <th key={p} scope="col" className={p === "business" ? styles.colPro : undefined}>
                  {LIBELLE_PLAN[p]}
                  {p === "business" && <span className={styles.recommande}>{t("cmp.recommande")}</span>}
                </th>
              ))}
              {fondateur && (
                <th scope="col" className={styles.colFondateur}>
                  {t("cmp.fondateur")}
                  <span className={styles.offert}>{t("cmp.fondateurSub", { n: fondateur.mois })}</span>
                </th>
              )}
            </tr>
          </thead>
          {groupes.map((g) => (
            <tbody key={g.titre}>
              <tr className={styles.groupe}>
                <th scope="colgroup" colSpan={fondateur ? 5 : 4}>
                  {g.titre}<span>{g.sous}</span>
                </th>
              </tr>
              {g.lignes.map(([libelle, valeurs]) => (
                <tr key={libelle}>
                  <th scope="row">{libelle}</th>
                  {valeurs.map((v, i) => <td key={PALIERS[i]} className={PALIERS[i] === "business" ? styles.colPro : undefined}>{cellule(v)}</td>)}
                  {fondateur && <td className={styles.colFondateur}>{cellule(valeurs[1])}</td>}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
