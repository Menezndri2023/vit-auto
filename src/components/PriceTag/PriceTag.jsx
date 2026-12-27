import { useCurrency } from "../../context/CurrencyContext";
import { useI18n } from "../../context/I18nContext";
import styles from "./PriceTag.module.css";
import { arrondiConverti } from "../../utils/arrondiConverti";

// Affiche un prix converti dans la devise du pays (voir CurrencyContext,
// règle du 2026-12-03) avec, en discret à côté, le prix réel d'origine quand
// le partenaire l'a saisi dans une autre devise (`enteredCurrency`, ou
// `sourceCurrency` pour les annonces Import/Export) — jamais l'USD de stockage.
//
// `pinnedCurrency` (Vehicle.currency) prend le pas sur tout le reste : le
// partenaire/admin a explicitement choisi d'afficher CETTE annonce dans une
// devise fixe pour tous les visiteurs, quel que soit leur pays détecté — pas
// de double affichage dans ce cas, la devise est un choix assumé, pas une
// conversion informative.
//
// `enteredAmount`/`enteredCurrency` (Vehicle.pricePerDayEntered|priceForSaleEntered
// + priceEntryCurrency) : bug réel corrigé (audit) — sans ça, un prix ressaisi
// pile rond (ex. 350 MAD) était toujours reconverti depuis l'USD arrondi en
// stockage (350 → 35.29 USD → 349,99 MAD ré-affiché), une perte de précision
// à l'aller-retour. Quand la devise affichée correspond exactement à celle de
// la saisie, on affiche ce montant tel quel plutôt que de le recalculer.
//
// Exception (2026-12-02) : un visiteur qui a CHOISI sa devise au sélecteur
// voit le prix dans cette devise, avec en discret le prix réel dans la devise
// figée de l'annonce — sinon le sélecteur paraissait sans effet.
//
// `devisePrix` (Vehicle.prixDevise, 2026-12-03) : devise dans laquelle
// `amountUSD` est réellement enregistré — les annonces de véhicule sont
// désormais en DH, €, FCFA… Le montant est alors le prix réel (traité comme
// une saisie exacte) et son équivalent USD n'est qu'un pivot de calcul.
export default function PriceTag({ amountUSD: montantRecu, amount, sourceCurrency, pinnedCurrency: devisFigee, enteredAmount: saisie, enteredCurrency: deviseSaisieRecue, devisePrix, suffix = "", compact = false, className = "" }) {
  const { fmtDual, fmtPinned, fmtFromCurrencyDual, formatLiteral, currentCurrency, rateFromUSD, choixManuel } = useCurrency();
  const { t } = useI18n();
  const enDevise = !!devisePrix && String(devisePrix).toUpperCase() !== "USD" && montantRecu != null && !isNaN(montantRecu);
  const codePrix = enDevise ? String(devisePrix).toUpperCase() : null;
  const amountUSD = enDevise ? montantRecu / (rateFromUSD(codePrix) || 1) : montantRecu;
  const enteredAmount = enDevise ? montantRecu : saisie;
  const enteredCurrency = enDevise ? codePrix : deviseSaisieRecue;
  const pinnedCurrency = choixManuel ? null : devisFigee;

  const displayCode = pinnedCurrency || currentCurrency.code;
  const aUneSaisie = enteredAmount != null && !!enteredCurrency;
  const hasExactEntry = aUneSaisie && enteredCurrency === displayCode;

  let primary, secondary;
  if (hasExactEntry) {
    primary = formatLiteral(enteredAmount, enteredCurrency);
    secondary = null;
  } else if (aUneSaisie && !pinnedCurrency) {
    // Visiteur dans une autre devise que celle du partenaire (audit
    // 2026-11-30) : on convertit depuis le prix SAISI, et le « réel » affiché
    // est ce prix-là — jamais l'USD de stockage. Avant, un loueur à 300 DH
    // s'affichait « 27,67 € — réel : 30,25 $ » pour un visiteur en euros.
    const converti = (enteredAmount / (rateFromUSD(enteredCurrency) || 1)) * rateFromUSD(displayCode);
    primary = formatLiteral(arrondiConverti(converti, displayCode), displayCode);
    secondary = formatLiteral(enteredAmount, enteredCurrency);
  } else if (pinnedCurrency) {
    // Prix stocké en USD affiché dans la devise figée : c'est une conversion,
    // donc arrondie comme les autres (« 496 DH », pas « 495,87 DH »).
    primary = fmtPinned(amountUSD, pinnedCurrency, { arrondi: true });
    secondary = null;
  } else if (sourceCurrency) {
    ({ primary, secondary } = fmtFromCurrencyDual(amount, sourceCurrency));
    if (secondary && amount != null && !isNaN(amount)) {
      const converti = (amount / (rateFromUSD(sourceCurrency) || 1)) * rateFromUSD(displayCode);
      primary = formatLiteral(arrondiConverti(converti, displayCode), displayCode);
    }
  } else if (devisFigee && devisFigee !== displayCode && amountUSD != null && !isNaN(amountUSD)) {
    // Devise choisie par le visiteur, annonce figée dans une autre devise.
    primary = formatLiteral(arrondiConverti(amountUSD * rateFromUSD(displayCode), displayCode), displayCode);
    secondary = formatLiteral(arrondiConverti(amountUSD * rateFromUSD(devisFigee), devisFigee), devisFigee);
  } else {
    // Prix stocké en USD sans saisie connue : affiché dans la devise du pays,
    // sans « réel : … $ » — l'USD n'est que l'unité de stockage, ce n'est la
    // devise de personne (règle du 2026-12-03 : uniquement la devise du pays).
    ({ primary } = fmtDual(amountUSD));
    secondary = null;
    if (displayCode !== "USD" && amountUSD != null && !isNaN(amountUSD)) {
      primary = formatLiteral(arrondiConverti(amountUSD * rateFromUSD(displayCode), displayCode), displayCode);
    }
  }

  return (
    <span className={`${styles.wrap} ${compact ? styles.compact : ""} ${className}`}>
      <span className={styles.primary}>{primary}{suffix}</span>
      {secondary && <span className={styles.secondary}>{t("price.real")} {secondary}{suffix}</span>}
    </span>
  );
}
