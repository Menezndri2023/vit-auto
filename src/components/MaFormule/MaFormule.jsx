import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import { LIBELLE_PLAN, PLAN_SECTEURS, PLAN_QUOTA_ANNONCES, PLAN_SEATS, PLAN_SUPPORT_SLA_HOURS } from "../../constants/planFeatures";
import styles from "./MaFormule.module.css";

// Carte « Ma formule » de l'espace partenaire (lot C, 2026-12-11).
//
// Trois choses seulement (exploitant) : Espace Gratuit, Espace Pro (Pro ou
// Premium, sous abonnement), Offre Partenaire (Espace Pro offert 12 mois +
// commission réduite). La carte dit au partenaire ce qu'il a, jusqu'à quand,
// ce qu'il paie en commission — taux calculés par le serveur, ceux qui seront
// facturés — et, pour un gratuit, la grille qui s'appliquera à sa date d'effet.

const LIBELLE_METIER = {
  location: "Location", chauffeur: "Chauffeur", activite: "Loisirs", essai: "Vente de véhicules",
  piece: "Pièces", leasing: "Leasing / crédit", import_export: "Import-export",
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

const pct = (t) => `${(Math.round(t * 1000) / 10).toLocaleString("fr-FR")} %`;
const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });

function Taux({ grille, metiers }) {
  return (
    <ul className={styles.taux}>
      {metiers.filter((m) => grille[m] != null).map((m) => (
        <li key={m}><span>{LIBELLE_METIER[m] || m}</span> <strong>{pct(grille[m])}</strong></li>
      ))}
    </ul>
  );
}

/**
 * @param {object} p
 * @param {"gratuit"|"abonne"|"offre"} p.statut
 * @param {string} [p.plan]        identifiant du palier (business, exportateur…) — abonné
 * @param {Date|string} [p.finLe]  fin de l'abonnement ou de l'Offre Partenaire
 * @param {{total:number,restants:number}} [p.miseEnAvant]
 * @param {{actuelle:object,future?:object,aPartirDu?:string}} [p.commissions]
 * @param {string[]} [p.activites] métiers du partenaire (partnerActivity + partnerActivities)
 */
export default function MaFormule({ statut, plan, finLe, miseEnAvant, commissions, activites }) {
  const palier = statut === "abonne" ? plan : statut === "offre" ? "business" : "free";
  const nom = statut === "offre" ? "Offre Partenaire" : statut === "abonne" ? (LIBELLE_PLAN[palier] || palier) : "Gratuit";
  const espace = statut === "gratuit" ? "Espace Gratuit" : "Espace Pro";
  const secteurs = PLAN_SECTEURS[palier], annonces = PLAN_QUOTA_ANNONCES[palier];
  const inclus = [
    secteurs == null ? "Métiers illimités" : `${secteurs} métier${secteurs > 1 ? "s" : ""}`,
    annonces == null ? "Annonces illimitées" : `${annonces} annonces`,
    `${PLAN_SEATS[palier] ?? 1} accès`,
    `Support sous ${PLAN_SUPPORT_SLA_HOURS[palier] ?? 72} h`,
  ];
  const metiers = commissions?.actuelle ? metiersAffiches(activites, commissions.actuelle) : [];

  return (
    <section className={`${styles.carte} ${statut === "gratuit" ? styles.gratuit : styles.pro}`} aria-labelledby="ma-formule-titre" data-ma-formule={statut}>
      <div className={styles.entete}>
        <h2 id="ma-formule-titre" className={styles.titre}>Ma formule</h2>
        <span className={styles.badge}>{nom}</span>
        <span className={styles.espace}>{espace}</span>
      </div>

      <p className={styles.validite}>
        {statut === "offre" && <>Espace Pro offert{finLe ? ` jusqu'au ${dateFr(finLe)}` : ""}, avec commission réduite, au titre de votre Offre Partenaire.</>}
        {statut === "abonne" && <>Abonnement {nom} actif{finLe ? ` jusqu'au ${dateFr(finLe)}` : ""}.</>}
        {statut === "gratuit" && <>Sans frais d'inscription ni de publication.</>}
      </p>

      <ul className={styles.inclus} aria-label="Inclus dans votre formule">
        {inclus.map((x) => <li key={x}>{x}</li>)}
        {miseEnAvant?.total > 0 && (
          <li><Star size={14} aria-hidden="true" /> {miseEnAvant.restants}/{miseEnAvant.total} mise{miseEnAvant.total > 1 ? "s" : ""} en avant incluse{miseEnAvant.total > 1 ? "s" : ""} ce mois-ci</li>
        )}
      </ul>

      {metiers.length > 0 && (
        <div className={styles.commission}>
          <p className={styles.sousTitre}>Votre commission{commissions.future ? " aujourd'hui" : ""}</p>
          <Taux grille={commissions.actuelle} metiers={metiers} />
          {commissions.future && commissions.aPartirDu && (
            <>
              <p className={styles.sousTitre}>À partir du {dateFr(commissions.aPartirDu)} (Espace Gratuit)</p>
              <Taux grille={commissions.future} metiers={metiers} />
              <p className={styles.note}>Avec l'Espace Pro, vous gardez les taux d'aujourd'hui. Les réservations déjà conclues gardent leur taux.</p>
            </>
          )}
        </div>
      )}

      <div className={styles.actions}>
        {statut === "offre" && <Link to="/vendor/pro" className={styles.lien}>Mes outils Pro →</Link>}
        {statut === "gratuit" && <Link to="/plans" className={styles.lien}>Passer à l'Espace Pro →</Link>}
        {statut === "abonne" && palier !== "exportateur" && <Link to="/plans" className={styles.lien}>Voir la formule Premium →</Link>}
      </div>
    </section>
  );
}
