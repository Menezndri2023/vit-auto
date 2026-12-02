import { useCurrency } from "../../context/CurrencyContext";
import styles from "./PriceTag.module.css";
import { arrondiConverti } from "../../utils/arrondiConverti";

// Affiche un prix converti dans la devise active du visiteur (détectée par
// géolocalisation IP/GPS, voir CurrencyContext) avec, en discret à côté, le
// prix réel d'origine quand il diffère — soit le montant USD stocké
// (Vehicle/Booking), soit la devise choisie par le partenaire (annonces
// Import/Export via `sourceCurrency`).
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
export default function PriceTag({ amountUSD, amount, sourceCurrency, pinnedCurrency: devisFigee, enteredAmount, enteredCurrency, suffix = "", compact = false, className = "" }) {
  const { fmtDual, fmtPinned, fmtFromCurrencyDual, formatLiteral, currentCurrency, rateFromUSD, choixManuel } = useCurrency();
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
    ({ primary, secondary } = fmtDual(amountUSD));
    if (secondary && amountUSD != null && !isNaN(amountUSD)) {
      primary = formatLiteral(arrondiConverti(amountUSD * rateFromUSD(displayCode), displayCode), displayCode);
    }
  }

  return (
    <span className={`${styles.wrap} ${compact ? styles.compact : ""} ${className}`}>
      <span className={styles.primary}>{primary}{suffix}</span>
      {secondary && <span className={styles.secondary}>réel : {secondary}{suffix}</span>}
    </span>
  );
}
