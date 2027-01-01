import Ico from "../Icone/Ico";
import { BadgeSponsorise } from "../MiseEnAvant/MiseEnAvantModal";
import { Link } from "react-router-dom";
import { useCurrency } from "../../context/CurrencyContext";
import { useSpotlight } from "../../hooks/useSpotlight";
import { useI18n } from "../../context/I18nContext";
import styles from "./SpotlightRow.module.css";
import { optimizedImageUrl } from "../../utils/imageOptim";

/**
 * Bande de mise en avant générique — activités et loisirs, partenaires.
 *
 * Le contenu est composé par le serveur (moteur de mise en avant) : épinglage
 * administrateur, boosts achetés, places d'abonnement, puis mérite. Aucune
 * sélection n'est faite ici.
 *
 * La section ne s'affiche PAS en dessous de `minimum` éléments : une bande à
 * une seule vignette donne l'impression d'un site vide, ce qui coûte plus
 * qu'elle ne rapporte.
 *
 * Le défaut de 3 ne convient pas à toutes les bandes. Le moteur limite chaque
 * partenaire à deux entrées (MAX_PAR_PARTENAIRE) : une rubrique servie par un
 * seul partenaire plafonne donc à deux éléments et resterait invisible pour
 * toujours, quel que soit le nombre d'annonces publiées. C'est arrivé aux
 * loisirs — dix activités en ligne, section jamais affichée. Une rubrique
 * jeune passe donc `minimum={2}` explicitement.
 */
export default function SpotlightRow({ emplacement, titre, sousTitre, minimum = 3, lienTout = null, libelleTout = null }) {
  const { chargement, items, repliMondial } = useSpotlight(emplacement);
  const { fmt, rateFromUSD } = useCurrency();
  const { t } = useI18n();
  // Unités composées par le serveur (spotlightEngine : « jour », « personne »,
  // « session ») — affichées dans la langue du visiteur ; une unité inconnue
  // reste telle quelle plutôt que de disparaître.
  const suffixeUnite = (u) => u === "jour" ? ` ${t("vehicle.perDay")}`
    : u === "personne" ? t("catalogue.perPersonSuffix")
    : u === "session" ? t("catalogue.perSessionSuffix")
    : ` / ${u}`;
  // `prix` dans la devise de l'annonce (`devise`, 2026-12-03) → pivot USD pour fmt().
  const prixUSD = (item) => (item.devise && item.devise !== "USD" ? item.prix / (rateFromUSD(item.devise) || 1) : item.prix);

  // En chargement, la vitrine mémorisée de la visite précédente (même pays,
  // voir useSpotlight) s'affiche déjà ; sans elle, rien tant que le moteur
  // n'a pas répondu.
  if ((chargement && !items.length) || items.length < minimum) return null;

  return (
    <section className={styles.section} aria-labelledby={`spotlight-${emplacement}`}>
      <header className={styles.entete}>
        <div>
          <h2 id={`spotlight-${emplacement}`} className={styles.titre}>
            {titre}
            {repliMondial && <span style={{ marginLeft: 10, fontSize: ".72rem", fontWeight: 700, color: "#0f1b3f", background: "#dfe5f2", padding: "3px 10px", borderRadius: 999, verticalAlign: "middle" }}><Ico e="🌍" /> {t("fen.spot.inter")}</span>}
          </h2>
          {sousTitre && <p className={styles.sousTitre}>{sousTitre}</p>}
        </div>
        {lienTout && <Link to={lienTout} className={styles.lienTout}>{libelleTout || t("fen.toutVoir")} →</Link>}
      </header>

      <div className={styles.piste}>
        {items.map((item) => (
          <Link key={item.id} to={item.lien} className={styles.carte}>
            <div className={styles.visuel}>
              {item.image
                ? <img src={optimizedImageUrl(item.image, { width: 640 })} alt="" loading="lazy" decoding="async" />
                : <span className={styles.sansVisuel} aria-hidden="true"><Ico e="🎟️" /></span>}
            </div>
            <div className={styles.corps}>
              {item.origine === "boost" && <BadgeSponsorise />}
              <h3 className={styles.nom}>{item.titre}</h3>
              {item.ville && <p className={styles.lieu}>{item.ville}</p>}
              {item.dureeMinutes && (
                <p className={styles.meta}>
                  {t(item.capacite ? "spot.durationCapacity" : "spot.duration", { min: item.dureeMinutes, n: item.capacite })}
                </p>
              )}
              {item.prix != null && (
                <p className={styles.prix}>
                  {fmt ? fmt(prixUSD(item)) : `${item.prix} ${item.devise}`}
                  {item.unite ? <span className={styles.unite}>{suffixeUnite(item.unite)}</span> : null}
                </p>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
