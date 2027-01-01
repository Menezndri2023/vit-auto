import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import { LIBELLE_PLAN, PLAN_SECTEURS, PLAN_QUOTA_ANNONCES, PLAN_SEATS, PLAN_SUPPORT_SLA_HOURS } from "../../constants/planFeatures";
import { useOffrePartenaire } from "../../hooks/useOffrePartenaire";
import { useI18n } from "../../context/I18nContext";
import { localeDe, pluriel } from "../../utils/localeLangue";
import styles from "./MaFormule.module.css";

// Carte « Ma formule » de l'espace partenaire (lot C, 2026-12-11).
//
// Trois choses seulement (exploitant) : Espace Gratuit, Espace Pro (Pro ou
// Premium, sous abonnement), Offre Partenaire Fondateur (Espace Pro offert 12 mois +
// commission réduite). La carte dit au partenaire ce qu'il a, jusqu'à quand,
// ce qu'il paie en commission — taux calculés par le serveur, ceux qui seront
// facturés — et, pour un gratuit, la grille qui s'appliquera à la fin de son
// préavis ou, s'il la paie déjà, les taux qu'il aurait avec l'Espace Pro.

const LIBELLE_METIER = {
  location: "Location", chauffeur: "Chauffeur", activite: "Loisirs", essai: "Vente de véhicules",
  piece: "Pièces", leasing: "Leasing / crédit",
  // 3 % : prestations import-export générales — la vente d'un véhicule
  // importé ou exporté relève de la vente de véhicules (2 %), jamais 2 % + 3 %.
  import_export: "Autres prestations import-export",
};

// Métier du partenaire → lignes de commission qui le concernent.
const METIERS_PAR_ACTIVITE = {
  loueur: ["location"], vendeur: ["essai", "leasing"], exportateur: ["import_export"],
  chauffeur: ["chauffeur"], loisirs: ["activite"], pieces: ["piece"],
};

function metiersAffiches(activites, commissions) {
  const toutes = Object.keys(commissions || {});
  const choisis = [...new Set((activites || []).flatMap((a) => METIERS_PAR_ACTIVITE[a] || []))].filter((m) => toutes.includes(m));
  return choisis.length ? choisis : toutes;
}

const pct = (t, loc = "fr-FR") => `${(Math.round(t * 1000) / 10).toLocaleString(loc)} %`;
const dateFr = (d, loc = "fr-FR") => new Date(d).toLocaleDateString(loc, { timeZone: "UTC" });
const SYMBOLE = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };
const montant = (n, devise, loc = "fr-FR") => `${Math.round(n).toLocaleString(loc)} ${SYMBOLE[devise] || devise}`;
const NOM_ACTIVITE = {
  location: "locations", chauffeur: "missions de chauffeur", activite: "réservations de loisirs", essai: "ventes de véhicules",
  piece: "ventes de pièces", leasing: "financements", import_export: "prestations import-export",
};

// « Le Pro se rembourse dès X de <activité> par mois » (exploitant, 2026-12-11) :
// prix du Pro ÷ écart entre la grille gratuit et celle de l'Espace Pro, sur le
// métier du partenaire où l'écart est le plus fort. Grille gratuit : celle
// qu'il paie déjà (`actuelle`, avec `avecPro`) ou celle qui viendra à la fin
// de son préavis (`future`, l'actuelle étant alors celle du Pro).
function seuilRentabilite(prixPro, commissions, metiers) {
  if (!prixPro?.montant || !(commissions?.future || commissions?.avecPro)) return null;
  const gratuit = commissions.future || commissions.actuelle;
  const pro = commissions.future ? commissions.actuelle : commissions.avecPro;
  let meilleur = null;
  for (const m of metiers) {
    // Arrondi au dix-millième : 0,15 − 0,10 vaut 0,04999… en virgule flottante.
    const ecart = Math.round(((gratuit[m] ?? 0) - (pro[m] ?? 0)) * 10000) / 10000;
    if (ecart > 0.0001 && (!meilleur || ecart > meilleur.ecart)) meilleur = { metier: m, ecart };
  }
  if (!meilleur) return null;
  return { metier: meilleur.metier, seuil: Math.ceil(prixPro.montant / meilleur.ecart / 10) * 10, devise: prixPro.devise };
}

function Taux({ grille, metiers }) {
  const { t, lang } = useI18n();
  return (
    <ul className={styles.taux}>
      {metiers.filter((m) => grille[m] != null).map((m) => (
        <li key={m}><span>{LIBELLE_METIER[m] ? t(`mfo.met.${m}`) : m}</span> <strong>{pct(grille[m], localeDe(lang))}</strong></li>
      ))}
    </ul>
  );
}

/**
 * @param {object} p
 * @param {"gratuit"|"abonne"|"offre"} p.statut
 * @param {string} [p.plan]        identifiant du palier (business, exportateur…) — abonné
 * @param {Date|string} [p.finLe]  fin de l'abonnement ou de l'Offre Partenaire Fondateur
 * @param {{total:number,restants:number}} [p.miseEnAvant]
 * @param {{actuelle:object,future?:object,aPartirDu?:string,avecPro?:object}} [p.commissions]
 * @param {string[]} [p.activites] métiers du partenaire (partnerActivity + partnerActivities)
 * @param {{montant:number,devise:string}} [p.prixPro] prix mensuel du Pro dans la devise du partenaire
 * @param {boolean|null} [p.renouvellementAuto] reconduction automatique (formule payée ; null = sans objet)
 * @param {(actif:boolean)=>void} [p.onRenouvellement] arrêter / réactiver la reconduction
 * @param {{texte:string,erreur:boolean}} [p.retourRenouvellement] réponse du serveur
 */
export default function MaFormule({ statut, plan, finLe, miseEnAvant, commissions, activites, prixPro, renouvellementAuto = null, onRenouvellement = null, retourRenouvellement = null }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const palier = statut === "abonne" ? plan : statut === "offre" ? "business" : "free";
  const nom = statut === "offre" ? t("mfo.offre") : statut === "abonne" ? (LIBELLE_PLAN[palier] || palier) : t("mfo.gratuit");
  const espace = statut === "gratuit" ? t("mfo.espaceGratuit") : t("mfo.espacePro");
  const secteurs = PLAN_SECTEURS[palier], annonces = PLAN_QUOTA_ANNONCES[palier];
  const inclus = [
    secteurs == null ? t("mfo.metiersIllimites") : pluriel(t, "mfo.nMetiers", secteurs),
    annonces == null ? t("mfo.annoncesIllimitees") : t("mfo.nAnnonces", { n: annonces }),
    t("mfo.acces", { n: PLAN_SEATS[palier] ?? 1 }),
    t("mfo.support", { h: PLAN_SUPPORT_SLA_HOURS[palier] ?? 72 }),
  ];
  const metiers = commissions?.actuelle ? metiersAffiches(activites, commissions.actuelle) : [];
  const rentable = statut === "gratuit" ? seuilRentabilite(prixPro, commissions, metiers) : null;
  // Un partenaire gratuit déjà vérifié n'a plus d'autre accès à l'offre
  // (DemarragePartenaire disparaît une fois les étapes faites) : le lien vit ici
  // tant que l'offre est ouverte.
  const offre = useOffrePartenaire();
  // Échéance proche (exploitant, 01/01/2027) : une formule s'arrête à sa date
  // de fin sans renouvellement — avertissement et bouton à J-7 pour une
  // formule payée, à J-30 pour l'Offre Partenaire Fondateur (relais du Pro).
  const joursRestants = finLe ? Math.ceil((new Date(finLe).getTime() - Date.now()) / 864e5) : null;
  const echeance = joursRestants != null && joursRestants > 0
    && ((statut === "abonne" && joursRestants <= 7) || (statut === "offre" && joursRestants <= 30));
  // Reconduction automatique (01/01/2027) : une formule qui se reconduit
  // n'a pas d'avertissement de fin ni de bouton « Renouveler ».
  const seReconduit = statut === "abonne" && renouvellementAuto === true;

  return (
    <section className={`${styles.carte} ${statut === "gratuit" ? styles.gratuit : styles.pro}`} aria-labelledby="ma-formule-titre" data-ma-formule={statut}>
      <div className={styles.entete}>
        <h2 id="ma-formule-titre" className={styles.titre}>{t("mfo.titre")}</h2>
        <span className={styles.badge}>{nom}</span>
        <span className={styles.espace}>{espace}</span>
      </div>

      <p className={styles.validite}>
        {statut === "offre" && (finLe ? t("mfo.valOffreJusque", { date: dateFr(finLe, loc) }) : t("mfo.valOffre"))}
        {statut === "abonne" && (finLe ? t("mfo.valAbonneJusque", { nom, date: dateFr(finLe, loc) }) : t("mfo.valAbonne", { nom }))}
        {statut === "gratuit" && t("mfo.valGratuit")}
      </p>

      <ul className={styles.inclus} aria-label={t("mfo.inclus")}>
        {inclus.map((x) => <li key={x}>{x}</li>)}
        {miseEnAvant?.total > 0 && (
          <li><Star size={14} aria-hidden="true" /> {pluriel(t, "mfo.miseEnAvant", miseEnAvant.total, { r: miseEnAvant.restants, t: miseEnAvant.total })}</li>
        )}
      </ul>

      {metiers.length > 0 && (
        <div className={styles.commission}>
          <p className={styles.sousTitre}>{commissions.future ? t("mfo.commissionAuj") : t("mfo.commission")}</p>
          <Taux grille={commissions.actuelle} metiers={metiers} />
          {commissions.future && commissions.aPartirDu && (
            <>
              <p className={styles.sousTitre}>{t("mfo.aPartirDu", { date: dateFr(commissions.aPartirDu, loc) })}</p>
              <Taux grille={commissions.future} metiers={metiers} />
              <p className={styles.note}>{t("mfo.noteTaux")}</p>
            </>
          )}
          {commissions.avecPro && statut === "gratuit" && (
            <>
              <p className={styles.sousTitre}>{t("mfo.avecPro")}</p>
              <Taux grille={commissions.avecPro} metiers={metiers} />
            </>
          )}
          {rentable && (
            <p className={styles.rentable} data-rentabilite>
              {t("mfo.rentable", { prix: montant(prixPro.montant, prixPro.devise, loc), seuil: montant(rentable.seuil, rentable.devise, loc), activite: NOM_ACTIVITE[rentable.metier] ? t(`mfo.act.${rentable.metier}`) : t("mfo.act.defaut") })}
            </p>
          )}
        </div>
      )}

      {statut === "abonne" && renouvellementAuto !== null && finLe && (
        <div className={styles.renouvellement} data-renouvellement={renouvellementAuto ? "auto" : "arrete"}>
          <span>{t(renouvellementAuto ? "mfo.renAuto" : "mfo.renArrete", { date: dateFr(finLe, loc) })}</span>
          {onRenouvellement && (
            <button type="button" className={styles.boutonRen} onClick={() => onRenouvellement(!renouvellementAuto)}>
              {t(renouvellementAuto ? "mfo.renArreter" : "mfo.renReactiver")}
            </button>
          )}
          {retourRenouvellement && <p role={retourRenouvellement.erreur ? "alert" : "status"} className={styles.note}>{retourRenouvellement.texte}</p>}
        </div>
      )}

      {echeance && !seReconduit && (
        <p className={styles.echeance} role="status" data-echeance={statut}>
          {pluriel(t, statut === "offre" ? "mfo.echeanceOffre" : "mfo.echeanceAbonne", joursRestants, { nom, date: dateFr(finLe, loc) })}
        </p>
      )}

      <div className={styles.actions}>
        {echeance && !seReconduit && (
          <Link to="/plans" className={`${styles.lien} ${styles.lienFort}`} data-renouveler>
            {statut === "offre" ? t("mfo.prendreRelais") : t("mfo.renouveler")}
          </Link>
        )}
        {statut === "offre" && <Link to="/vendor/dashboard?tab=statistiques" className={styles.lien}>{t("mfo.outilsPro")}</Link>}
        {statut === "gratuit" && <Link to="/plans" className={styles.lien}>{t("mfo.passerPro")}</Link>}
        {statut === "gratuit" && offre.ouverte && <Link to="/partner-onboarding" className={styles.lien} data-rejoindre-offre>{t("mfo.rejoindre")}</Link>}
        {statut === "abonne" && palier !== "exportateur" && <Link to="/plans" className={styles.lien}>{t("mfo.voirPremium")}</Link>}
      </div>
    </section>
  );
}
