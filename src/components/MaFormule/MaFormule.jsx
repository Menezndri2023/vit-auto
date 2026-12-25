import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import { LIBELLE_PLAN, PLAN_SECTEURS, PLAN_QUOTA_ANNONCES, PLAN_SEATS, PLAN_SUPPORT_SLA_HOURS } from "../../constants/planFeatures";
import { useOffrePartenaire } from "../../hooks/useOffrePartenaire";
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

const pct = (t) => `${(Math.round(t * 1000) / 10).toLocaleString("fr-FR")} %`;
const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });
const SYMBOLE = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };
const montant = (n, devise) => `${Math.round(n).toLocaleString("fr-FR")} ${SYMBOLE[devise] || devise}`;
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
 * @param {Date|string} [p.finLe]  fin de l'abonnement ou de l'Offre Partenaire Fondateur
 * @param {{total:number,restants:number}} [p.miseEnAvant]
 * @param {{actuelle:object,future?:object,aPartirDu?:string,avecPro?:object}} [p.commissions]
 * @param {string[]} [p.activites] métiers du partenaire (partnerActivity + partnerActivities)
 * @param {{montant:number,devise:string}} [p.prixPro] prix mensuel du Pro dans la devise du partenaire
 */
export default function MaFormule({ statut, plan, finLe, miseEnAvant, commissions, activites, prixPro }) {
  const palier = statut === "abonne" ? plan : statut === "offre" ? "business" : "free";
  const nom = statut === "offre" ? "Offre Partenaire Fondateur" : statut === "abonne" ? (LIBELLE_PLAN[palier] || palier) : "Gratuit";
  const espace = statut === "gratuit" ? "Espace Gratuit" : "Espace Pro";
  const secteurs = PLAN_SECTEURS[palier], annonces = PLAN_QUOTA_ANNONCES[palier];
  const inclus = [
    secteurs == null ? "Métiers illimités" : `${secteurs} métier${secteurs > 1 ? "s" : ""}`,
    annonces == null ? "Annonces illimitées" : `${annonces} annonces`,
    `${PLAN_SEATS[palier] ?? 1} accès`,
    `Support sous ${PLAN_SUPPORT_SLA_HOURS[palier] ?? 72} h`,
  ];
  const metiers = commissions?.actuelle ? metiersAffiches(activites, commissions.actuelle) : [];
  const rentable = statut === "gratuit" ? seuilRentabilite(prixPro, commissions, metiers) : null;
  // Un partenaire gratuit déjà vérifié n'a plus d'autre accès à l'offre
  // (DemarragePartenaire disparaît une fois les étapes faites) : le lien vit ici
  // tant que l'offre est ouverte.
  const offre = useOffrePartenaire();

  return (
    <section className={`${styles.carte} ${statut === "gratuit" ? styles.gratuit : styles.pro}`} aria-labelledby="ma-formule-titre" data-ma-formule={statut}>
      <div className={styles.entete}>
        <h2 id="ma-formule-titre" className={styles.titre}>Ma formule</h2>
        <span className={styles.badge}>{nom}</span>
        <span className={styles.espace}>{espace}</span>
      </div>

      <p className={styles.validite}>
        {statut === "offre" && <>Espace Pro offert{finLe ? ` jusqu'au ${dateFr(finLe)}` : ""}, avec commission réduite, au titre de votre Offre Partenaire Fondateur.</>}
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
          {commissions.avecPro && statut === "gratuit" && (
            <>
              <p className={styles.sousTitre}>Avec l'Espace Pro</p>
              <Taux grille={commissions.avecPro} metiers={metiers} />
            </>
          )}
          {rentable && (
            <p className={styles.rentable} data-rentabilite>
              Le Pro ({montant(prixPro.montant, prixPro.devise)} par mois) se rembourse dès {montant(rentable.seuil, rentable.devise)} de {NOM_ACTIVITE[rentable.metier] || "transactions"} par mois.
            </p>
          )}
        </div>
      )}

      <div className={styles.actions}>
        {statut === "offre" && <Link to="/vendor/pro" className={styles.lien}>Mes outils Pro →</Link>}
        {statut === "gratuit" && <Link to="/plans" className={styles.lien}>Passer à l'Espace Pro →</Link>}
        {statut === "gratuit" && offre.ouverte && <Link to="/partner-onboarding" className={styles.lien} data-rejoindre-offre>Rejoindre l'Offre Partenaire Fondateur →</Link>}
        {statut === "abonne" && palier !== "exportateur" && <Link to="/plans" className={styles.lien}>Voir la formule Premium →</Link>}
      </div>
    </section>
  );
}
