import Ico from "../Icone/Ico";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { estPartenaireAbonne, LIBELLE_BADGE_ABONNE, INFOBULLE_BADGE_ABONNE } from "../../constants/subscriptionPlans";
import { useNavigate, useLocation } from "react-router-dom";
import { useCurrency } from "../../context/CurrencyContext";
import { useFavorites } from "../../context/FavoritesContext";
import PriceTag from "../PriceTag/PriceTag";
import { getDisplayRule } from "../../utils/promotion";
import { montantEnUSD } from "../../utils/prixAnnonce";
import { optimizedImageUrl } from "../../utils/imageOptim";
import { Users, Cog, Fuel, Star, MapPin, Tag, Car, BadgeCheck, Building2, Heart } from "lucide-react";
import styles from "./VehicleCard.module.css";
import { useI18n } from "../../context/I18nContext";
import { BadgeDemo } from "../BadgeDemo/BadgeDemo";

// Valeurs enregistrées en français dans les annonces → clés de traduction.
const CLE_BOITE = { Automatique: "catalogue.transmissionAuto", Manuelle: "catalogue.transmissionManual" };
const CLE_CARBURANT = {
  Essence: "catalogue.fuelGasoline", Diesel: "catalogue.fuelDiesel", Hybride: "catalogue.fuelHybrid",
  "Hybride rechargeable": "catalogue.fuelPluginHybrid", "Électrique": "catalogue.fuelElectric", Electrique: "catalogue.fuelElectric", GPL: "catalogue.fuelLpg",
};

const VehicleCard = React.memo(({ car, compact, enLigneMobile = false }) => {
  const { t } = useI18n();
  // Libellé technique traduit si la clé existe, valeur saisie sinon (t() rend
  // la clé elle-même quand elle manque).
  const traduit = (cle, brut) => { if (!cle) return brut; const v = t(cle); return v && v !== cle ? v : brut; };
  const navigate  = useNavigate();
  const location  = useLocation();
  const { fmt, rateFromUSD } = useCurrency();
  // Remise fixe : dans la devise de l'annonce (2026-12-03), convertie pour fmt().
  const fmtRemise = (m) => fmt(montantEnUSD(car, m, rateFromUSD));
  const { isFavorite, toggleFavorite } = useFavorites();
  const carId = car._id || car.id;
  const favActive = isFavorite("vehicle", carId);

  const handleFavClick = useCallback((e) => {
    e.stopPropagation();
    toggleFavorite("vehicle", carId).then((r) => {
      if (r.needsAuth) navigate("/login", { state: { from: { pathname: location.pathname, search: location.search } } });
    });
  }, [toggleFavorite, carId, navigate, location]);
  const imgs = useMemo(() => {
    const arr = [];
    if (car.thumbnail) arr.push(car.thumbnail);
    else if (Array.isArray(car.images) && car.images.length > 0) arr.push(...car.images);
    else if (car.image) arr.push(car.image);
    return arr.length > 0 ? arr : null;
  }, [car.thumbnail, car.image, car.images]);

  const [imgIdx, setImgIdx] = useState(0);
  const [fading, setFading] = useState(false);

  // Meilleure règle affichable "maintenant" (fenêtre de dates valide), sans
  // connaître la durée réelle d'une future location — badge informatif
  // uniquement. Le prix affiché sur la carte reste TOUJOURS le prix exact
  // fixé par le partenaire, sans aucune déduction : la remise n'est calculée
  // et appliquée qu'au moment de la réservation (voir Booking.jsx et
  // server/utils/promotion.js, seul autoritaire pour le montant facturé).
  const promo = getDisplayRule(car.promotions);
  const promoActive = !!promo;

  // Rotation automatique des images toutes les 3s (si plusieurs)
  useEffect(() => {
    if (!imgs || imgs.length <= 1) return;
    const t = setInterval(() => {
      setFading(true);
      setTimeout(() => {
        setImgIdx((i) => (i + 1) % imgs.length);
        setFading(false);
      }, 250);
    }, 3000);
    return () => clearInterval(t);
  }, [imgs]);

  const goImg = useCallback((e, dir) => {
    e.stopPropagation();
    if (!imgs || imgs.length <= 1) return;
    setFading(true);
    setTimeout(() => {
      setImgIdx((i) => (i + dir + imgs.length) % imgs.length);
      setFading(false);
    }, 200);
  }, [imgs]);

  return (
    <div className={`${styles.card} ${compact ? styles.compact : ""} ${enLigneMobile ? styles.enLigneMobile : ""}`}>
      <div className={styles.cover}>
        <button
          type="button"
          className={`${styles.favBtn} ${favActive ? styles.favBtnActive : ""}`}
          onClick={handleFavClick}
          aria-label={t(favActive ? "card.removeFav" : "card.addFav")}
          title={t(favActive ? "card.removeFav" : "card.addFav")}
        >
          <Heart size={20} aria-hidden="true" color={favActive ? "#dc2626" : "#0f1b3f"} fill={favActive ? "#dc2626" : "none"} strokeWidth={2.2} />
        </button>
        {imgs ? (
          <>
            <img
              src={optimizedImageUrl(imgs[imgIdx], { width: 480 })}
              alt={car.title || car.name}
              loading="lazy"
              className={fading ? styles.imgFading : ""}
            />
            {/* Navigation images si plusieurs */}
            {imgs.length > 1 && (
              <>
                <button type="button" aria-label={t("card.prevPhoto")} className={`${styles.imgArrow} ${styles.imgPrev}`} onClick={(e) => goImg(e, -1)}>‹</button>
                <button type="button" aria-label="Photo suivante" className={`${styles.imgArrow} ${styles.imgNext}`} onClick={(e) => goImg(e, 1)}>›</button>
                <div className={styles.imgDots}>
                  {imgs.map((_, i) => (
                    <span
                      key={i}
                      className={`${styles.imgDot} ${i === imgIdx ? styles.imgDotActive : ""}`}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <div className={styles.coverPlaceholder}><Car size={44} strokeWidth={1.5} aria-hidden="true" /></div>
        )}

        <div className={styles.badges}>
          <span className={`${styles.badge} ${(car.mode === "Acheter" || car.listingType === "vente") ? styles.sale : styles.location}`}>
            {t((car.mode === "Acheter" || car.listingType === "vente") ? "card.badgeSale" : "card.badgeRent")}
          </span>
          {car.demo ? <BadgeDemo /> : (
            <span className={`${styles.badge} ${car.available ? styles.available : styles.reserve}`}>
              {t(car.available ? "card.available" : "card.booked")}
            </span>
          )}
          {/* Badge COURT : le libellé du partenaire (« Tarif semaine : 900 €
              les 7 jours »), en capitales espacées, recouvrait la photo
              entière (2026-09-16). Il descend sous le prix, dans le bloc info. */}
        </div>
        {promoActive && (
          <span className={`${styles.badge} ${styles.promo}`}>
            <Tag size={12} aria-hidden="true" /> {promo.type === "percent" ? `-${promo.value} %` : `-${fmtRemise(promo.value)}`}
            {promo.minDays > 1 ? ` dès ${promo.minDays} j` : ""}
          </span>
        )}
      </div>

      <div className={styles.info}>
        <div className={styles.topRow}>
          <h3>{car.title || car.name}</h3>
          {car.distance != null && (
            <span className={styles.km}>{Number(car.distance).toFixed(1)} km</span>
          )}
        </div>
        <p className={styles.type}>{traduit(`bodyType.${car.vehicleType || car.type}`, car.vehicleType || car.type)}</p>
        {car.villeSeule && (
          <p className={styles.type}>{car.ville} · {t("catalogue.addressNotGiven")}</p>
        )}

        {/* Annonceur — badge cliquable premium */}
        {(car.ownerName || car.contactNom || car.partnerName) && (
          <div className={styles.publisherRow}>
            <button
              type="button"
              className={`${styles.publisherChip} ${car.ownerId ? styles.publisherChipLink : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                if (car.ownerId) navigate(`/partner/${car.ownerId}`);
              }}
              title={t(car.ownerId ? "card.seePartner" : "card.advertiser")}
            >
              <span className={styles.publisherAvt}>
                {(car.ownerName || car.contactNom || "P").charAt(0).toUpperCase()}
              </span>
              <span className={styles.publisherName}>
                {car.ownerName || car.contactNom || car.partnerName}
              </span>
              {car.ownerId && <span className={styles.publisherArrow}>›</span>}
            </button>
            {/* Badge « partenaire abonné » — distinct du badge de certification,
                qu'il ne remplace pas : l'un atteste d'une vérification, l'autre
                d'un engagement commercial. Un partenaire peut porter les deux. */}
            {estPartenaireAbonne(car) && (
              <span
                className={styles.certBadge}
                style={{ background: "linear-gradient(135deg,#0f1b3f,#1e3a6e)" }}
                title={INFOBULLE_BADGE_ABONNE}
              >
                <Ico e="⭐" /> {LIBELLE_BADGE_ABONNE}
              </span>
            )}
            {/* Badge « Vérifié » : SEULEMENT si l'identité du partenaire est
                vérifiée (décision du 14/12/2026) ; l'Offre Partenaire Fondateur
                ne fait que changer sa couleur, elle ne l'ouvre pas. */}
            {car.identiteVerifiee && (
              <span
                className={styles.certBadge}
                style={{
                  background: car.fondateur
                    ? "linear-gradient(135deg,#d97706,#f59e0b)"
                    : "linear-gradient(135deg,#059669,#10b981)",
                }}
                title={t("card.identityVerified")}
              >
                <BadgeCheck size={12} aria-hidden="true" /> {t("card.verifiedShort")}
              </span>
            )}
            {/* Badge « Entreprise vérifiée » (21/12/2026) : registre de
                commerce contrôlé par l'équipe — jamais au simple dépôt. */}
            {car.entrepriseVerifiee && (
              <span className={styles.certBadge} style={{ background: "linear-gradient(135deg,#1e3a6e,#33508f)" }} title={t("card.companyVerified")}>
                <Building2 size={12} aria-hidden="true" /> {t("card.companyVerifiedShort")}
              </span>
            )}
          </div>
        )}

        <div className={styles.meta}>
          {car.instantBook && <span title={t("card.instantTitle")}>{t("card.instant")}</span>}
          {/* Une ligne d'icônes plutôt que trois pastilles encadrées (2026-11-02). */}
          {car.rating    != null && <span><Star size={13} aria-hidden="true" /> {car.rating} ({car.reviews || 0})</span>}
          {(car.nombrePlaces || car.seats) != null && <span title="Places"><Users size={13} aria-hidden="true" /> {car.nombrePlaces || car.seats}</span>}
          {(car.transmission) && <span><Cog size={13} aria-hidden="true" /> {traduit(CLE_BOITE[car.transmission], car.transmission)}</span>}
          {(car.fuel || car.carburant) && <span><Fuel size={13} aria-hidden="true" /> {traduit(CLE_CARBURANT[car.fuel || car.carburant], car.fuel || car.carburant)}</span>}
        </div>

        <div className={styles.priceBlock}>
          {/* Prix exact fixé par le partenaire, toujours affiché tel quel —
              aucune déduction ici, même si une promotion existe (voir badge
              ci-dessus). La remise n'est calculée qu'à la réservation. */}
          <p className={styles.price}>
            {(car.mode === "Acheter" || car.listingType === "vente")
              ? <PriceTag amountUSD={car.buyPrice || car.priceForSale || 0} pinnedCurrency={car.currency} devisePrix={car.prixDevise}
                  enteredAmount={car.priceForSaleEntered} enteredCurrency={car.priceEntryCurrency} compact />
              : <PriceTag amountUSD={car.pricePerDay || 0} pinnedCurrency={car.currency} devisePrix={car.prixDevise}
                  enteredAmount={car.pricePerDayEntered} enteredCurrency={car.priceEntryCurrency} suffix=" / jour" compact />}
          </p>
          {promoActive && (
            <p className={styles.promoLine}>
              <Tag size={12} aria-hidden="true" /> {promo.label
                ? promo.label
                : `${promo.type === "percent" ? `-${promo.value} %` : `-${fmtRemise(promo.value)}`}${promo.minDays > 1 ? ` dès ${promo.minDays} jours` : ""}`}
            </p>
          )}
          {/* Tarifs semaine / mois facultatifs du loueur, affichés dès qu'ils existent. */}
          {!(car.mode === "Acheter" || car.listingType === "vente") && car.pricePerWeek > 0 && (
            <p className={styles.priceMonth}>
              {t("card.or")} <PriceTag amountUSD={car.pricePerWeek} pinnedCurrency={car.currency} devisePrix={car.prixDevise}
                enteredAmount={car.pricePerWeekEntered} enteredCurrency={car.priceEntryCurrency} suffix={` ${t("booking.perWeekSuffix")}`} compact />
            </p>
          )}
          {!(car.mode === "Acheter" || car.listingType === "vente") && car.pricePerMonth > 0 && (
            <p className={styles.priceMonth}>
              {t("card.or")} <PriceTag amountUSD={car.pricePerMonth} pinnedCurrency={car.currency} devisePrix={car.prixDevise}
                enteredAmount={car.pricePerMonthEntered} enteredCurrency={car.priceEntryCurrency} suffix={` ${t("booking.perMonthSuffix")}`} compact />
            </p>
          )}
          {(car.ville || car.city) && (
            <p className={styles.ville}><MapPin size={13} aria-hidden="true" /> {car.ville || car.city}</p>
          )}
        </div>
      </div>

      <div className={styles.actions}>
        <button
          onClick={() => navigate(`/vehicle/${car._id || car.id}`)}
          className={styles.secondary}
        >
          {t("card.details")}
        </button>
        <button onClick={() => navigate(`/booking/${car._id || car.id}`)} disabled={!!car.demo} title={car.demo ? t("demo.infobulle") : undefined}>
          {car.demo ? t("demo.nonReservable") : t((car.mode === "Acheter" || car.listingType === "vente") ? "card.freeTestDrive" : "card.book")}
        </button>
      </div>
    </div>
  );
});

export default VehicleCard;
