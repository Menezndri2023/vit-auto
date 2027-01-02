import Ico from "../Icone/Ico";
import { useMemo, useState, useEffect, useCallback } from "react"; // useCallback pour vehicleToSlide
import { useNavigate, Link } from "react-router-dom";
import { useSpotlight } from "../../hooks/useSpotlight";
import { useCurrency } from "../../context/CurrencyContext";
import { useI18n } from "../../context/I18nContext";
import { libelleVehicule, CLE_TYPE, CLE_CARBURANT } from "../../utils/libellesVehicule";
import { libelleTraduit } from "../../i18n/libelles";
import { ORIGINES_EN_AVANT } from "../../constants/importOrigins";
import { BadgeCheck, ShieldCheck, Ship, Car, Globe, Star, MapPin, Tag, KeyRound } from "lucide-react";
import Drapeau from "../Drapeau/Drapeau";
// Les pastilles pointaient vers une vue filtrée du catalogue — une URL que les
// moteurs ne peuvent pas distinguer de la page principale. Elles mènent
// désormais à la page indexable du corridor.
import { slugifyCity } from "../../constants/citySlug";
import SearchBar from "../SearchBar/SearchBar";
import styles from "./HeroSection.module.css";
import { BadgeSponsorise } from "../MiseEnAvant/MiseEnAvantModal";
import { optimizedImageUrl } from "../../utils/imageOptim";

// Chiffres affichés sous la barre de recherche. Ils étaient écrits en dur —
// « 3 500+ véhicules », « 20+ pays », « 4.9/5 de note moyenne » — alors que la
// plateforme comptait 138 véhicules publiés, 3 pays et aucun avis. Un écart de
// cet ordre ne se rattrape pas : un partenaire qui recoupe une seule valeur
// cesse de croire toutes les autres, y compris les vraies.
//
// Ils viennent désormais de GET /api/vehicles/public-stats et grandissent
// d'eux-mêmes. La note moyenne n'apparaît que lorsqu'il existe réellement des
// avis ; sinon la case cède la place à une information vraie et stable.
// La tuile n'énumère plus « Japon · Europe · Dubaï » : trois origines sur les
// quinze réellement ouvertes, dont la Chine — première origine du stock. La
// bande de pays affichée juste en dessous les porte toutes
// (constants/importOrigins.js).
// Le Maroc d'abord (2026-11-02) : les origines des exportateurs partenaires.
const statImport = (t) => ({ Icone: Ship, value: t("fin.importValeur"), label: t("hero.statImportOrigins") });

function buildStats(stats, t) {
  if (!stats) return [statImport(t)];
  const items = [];
  if (stats.vehicles > 0) {
    items.push({ Icone: Car, value: stats.vehicles.toLocaleString("fr-FR"), label: t("home.statVehicles") });
  }
  if (stats.countries > 0) {
    items.push({ Icone: Globe, value: String(stats.countries), label: t(stats.countries > 1 ? "home.statCountries" : "home.statCountry") });
  }
  // Seuil volontaire : une moyenne calculée sur deux avis n'est pas une note,
  // c'est un hasard — et l'afficher comme telle serait le même travers que les
  // chiffres inventés qu'on retire ici.
  if (stats.rating && stats.reviewCount >= 5) {
    items.push({ Icone: Star, value: `${stats.rating.toLocaleString("fr-FR")}/5`, label: t("home.statRating", { n: stats.reviewCount }) });
  }
  items.push(statImport(t));
  return items;
}

// Slides par défaut — données Afrique de l'Ouest, montants en USD (source de
// vérité de la plateforme, voir server/scripts/migrate-vehicle-booking-to-usd.mjs)
// convertis dans la devise du visiteur au rendu, comme les vrais véhicules
// (voir vehicleToSlide ci-dessous) — jamais un libellé figé en FCFA/EUR.
// Diapositive de repli (vitrine vide ou en chargement). Jusqu'au 2026-11-29,
// trois FAUSSES annonces étaient écrites ici (« Toyota Land Cruiser V8 2024 —
// VIT AUTO Côte d'Ivoire », photos Unsplash, prix inventés) et s'affichaient
// à tout visiteur dont le pays n'avait pas de sélection. Désormais : une
// diapositive neutre, sans prix ni partenaire, qui renvoie au catalogue.
// Villes de la location au Maroc (audit commercial du 2026-12-06) : les quatre
// villes où l'offre est réelle, dans l'ordre du nombre d'annonces. Chacune
// mène à sa page locale indexable (/location-voiture/<ville>).
const VILLES_LOCATION = ["Marrakech", "Tanger", "Casablanca", "Rabat"];

const DEFAULT_SLIDES = [
  { img: "/demo/location.svg", name: "", type: "", city: "", fuel: "", partner: "", priceUSD: null, isSale: false, generique: true },
];

export default function HeroSection() {
  // Carrousel composé par le MOTEUR de mise en avant (emplacement « hero »,
  // 2026-09-17) : sélection admin du pays en tête, puis boosts, abonnements,
  // mérite — filtré strictement au pays du visiteur, 2 par partenaire dès 5
  // partenaires, international sans partenaire dans le pays. Un seul chemin,
  // le même que les autres vitrines (voir server/services/spotlightEngine.js).
  const { items: heroItems, repliMondial: heroInternational } = useSpotlight("hero");
  const { fmt, fmtPinned, formatLiteral, rateFromUSD } = useCurrency();
  const { t } = useI18n();
  const navigate     = useNavigate();

  const [current, setCurrent] = useState(0);
  const [fading, setFading]   = useState(false);

  // Chiffres réels de la plateforme — voir buildStats() plus haut.
  const [publicStats, setPublicStats] = useState(null);
  useEffect(() => {
    let annule = false;
    fetch("/api/vehicles/public-stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!annule && d) setPublicStats(d); })
      .catch(() => { /* la rangée se limite alors à l'offre Import */ });
    return () => { annule = true; };
  }, []);

  // Contenu piloté par l'admin (titre/sous-titre/carrousel) — bug réel
  // corrigé (audit) : auparavant stocké en localStorage du navigateur admin
  // uniquement (aucun visiteur réel ne le voyait jamais), et le titre/sous-
  // titre n'étaient de toute façon lus nulle part dans ce composant (JSX
  // figé). Voir server/models/SiteContent.js + MarketingSection (AdminPanel.jsx).
  const [heroContent, setHeroContent] = useState({ heroTitle: "", heroSubtitle: "", heroSpotlights: [], heroSpotlightsByCountry: [] });
  useEffect(() => {
    fetch("/api/site-content/hero")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setHeroContent(d); })
      .catch(() => {});
  }, []);

  const defaultSlides = useMemo(() => DEFAULT_SLIDES.map((s) => ({
    ...s, name: t("hero.slideGenerique"), price: "",
  })), [t]);

  // Un élément de vitrine → une diapositive. Le prix suit la devise épinglée
  // de l'annonce (montant saisi si la devise correspond), sinon celle du visiteur.
  const itemToSlide = useCallback((it) => {
    const isSale = it.type === "vente";
    let price = t("hero.onRequest");
    if (it.prix != null) {
      // `prix` est dans la devise de l'annonce (`devise`, 2026-12-03) ; ramené
      // au pivot USD pour les conversions d'affichage.
      const prixUSD = it.devise && it.devise !== "USD" ? it.prix / (rateFromUSD(it.devise) || 1) : it.prix;
      if (it.deviseAffichage && it.devise === it.deviseAffichage) price = formatLiteral(it.prix, it.devise);
      else if (it.deviseAffichage && it.deviseSaisie === it.deviseAffichage && it.prixSaisi != null) price = formatLiteral(it.prixSaisi, it.deviseAffichage);
      else if (it.deviseAffichage) price = fmtPinned(prixUSD, it.deviseAffichage);
      else price = fmt(prixUSD);
      if (!isSale) price += ` ${t("vehicle.perDay")}`;
    }
    return {
      img:     it.image || DEFAULT_SLIDES[0].img,
      name:    it.titre || t("hero.vehicleAlt"),
      type:    it.categorie || it.type || t("hero.vehicle"),
      city:    it.ville || "",
      fuel:    it.carburant || "",
      partner: it.partenaire || t("hero.partnerFallback"),
      price,
      vid:     it.id,
      ownerId: null,
      // Présente au titre d'une mise en avant payée (lot F3b) : signalée au visiteur.
      sponsorise: it.origine === "boost",
    };
  }, [fmt, fmtPinned, formatLiteral, rateFromUSD, t]);

  // Construire les slides : sélection admin (ordre choisi) > featured > défauts
  // — JAMAIS de repli sur des annonces non validées par un admin (bug réel
  // corrigé, audit).
  const slides = useMemo(() => {
    if (heroItems.length > 0) return heroItems.map(itemToSlide);
    // Vitrine vide (rien de publiable, ou chargement) : diapositives
    // génériques, jamais des annonces non validées.
    return defaultSlides;
  }, [heroItems, itemToSlide, defaultSlides]);

  const total = slides.length;

  const goTo = useCallback((idx) => {
    setFading(true);
    setTimeout(() => {
      setCurrent(idx);
      setFading(false);
    }, 350);
  }, []);

  const goNext = useCallback(() => {
    goTo((current + 1) % total);
  }, [current, total, goTo]);

  // Auto-défilement 25 secondes
  useEffect(() => {
    if (total <= 1) return;
    const t = setInterval(goNext, 25000);
    return () => clearInterval(t);
  }, [goNext, total]);

  const slide = slides[current];

  return (
    <section className={styles.hero}>
      {/* ─── COLONNE GAUCHE ─── */}
      <div className={styles.left}>
        <span className={styles.intlBadge}><MapPin size={14} aria-hidden="true" /> {t("hero.intlBadge")}</span>

        <h1 className={styles.title}>
          {heroContent.heroTitle
            ? heroContent.heroTitle
            : <>{t("hero.h1a")}<br /><span className={styles.titleAccent}>{t("hero.fromAnywhere")}</span></>}
        </h1>

        <p className={styles.subtitle}>
          {heroContent.heroSubtitle || t("hero.desc")}
        </p>

        <div className={styles.ctas}>
          <Link to="/catalogue?mode=Louer" className={styles.ctaPrimary}>
            {t("hero.ctaRent")}
          </Link>
          <Link to="/partenaires" className={styles.ctaSecondary}>
            {t("hero.ctaPartner")}
          </Link>
        </div>

        {/* Mini-stats sous les CTA */}
        <div className={styles.trustPills}>
          <span><BadgeCheck size={14} aria-hidden="true" /> {t("hero.badgeIdentity")}</span>
          <span><ShieldCheck size={14} aria-hidden="true" /> {t("hero.badgePayment")}</span>
          <span><Tag size={14} aria-hidden="true" /> {t("hero.badgePrice")}</span>
        </div>
      </div>

      {/* ─── COLONNE DROITE (Carousel) ─── */}
      <div className={styles.right}>
        <div className={`${styles.spotCard} ${fading ? styles.spotFading : ""}`}>

          {/* Image — LCP : priorité haute sur la première slide */}
          <img
            src={optimizedImageUrl(slide.img, { width: 1200 })}
            alt={slide.name}
            className={styles.spotImg}
            width="600"
            height="400"
            loading={current === 0 ? "eager" : "lazy"}
            fetchPriority={current === 0 ? "high" : "auto"}
            decoding={current === 0 ? "sync" : "async"}
            onError={(e) => { e.target.src = DEFAULT_SLIDES[0].img; }}
          />

          {/* Gradient overlay permanent */}
          <div className={styles.spotGradient} />

          {/* Badge */}
          <span className={styles.spotBadge}>{t(heroInternational ? "hero.intlSelection" : "hero.nowSelection")}</span>
          {slide.sponsorise && <BadgeSponsorise className={styles.spotSponsorise} />}

          {/* Infos toujours visibles */}
          <div className={`${styles.spotOverlay} ${styles.spotCarte}`}>
            {!slide.generique && (
              <p className={styles.spotPublisher}>
                <span><Ico e="🏢" /></span> {t("hero.publishedBy")} <strong>{slide.partner}</strong>
              </p>
            )}
            <h3 className={styles.spotName}>{slide.name}</h3>
            <div className={styles.spotTags}>
              {slide.type && <span>{libelleVehicule(t, CLE_TYPE, slide.type)}</span>}
              {slide.city && <span><Ico e="📍" /> {slide.city}</span>}
              {slide.fuel && <span>{libelleVehicule(t, CLE_CARBURANT, slide.fuel)}</span>}
            </div>
            <div className={styles.spotFooter}>
              <span className={styles.spotPrice}>{slide.price}</span>
              {slide.generique && (
                <button type="button" className={styles.spotCta} onClick={() => navigate("/catalogue")}>
                  {t("hero.voirCatalogue")}
                </button>
              )}
              {slide.vid && (
                <button
                  type="button"
                  className={styles.spotCta}
                  onClick={() => navigate(`/vehicle/${slide.vid}`)}
                >
                  {t("hero.seeListing")}
                </button>
              )}
            </div>
          </div>

          {/* Dots */}
          {total > 1 && (
            <div className={styles.spotDots}>
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`${styles.spotDot} ${i === current ? styles.spotDotActive : ""}`}
                  onClick={() => goTo(i)}
                  aria-label={t("hero.slideOf", { i: i + 1, n: total })}
                  aria-current={i === current ? "true" : undefined}
                />
              ))}
            </div>
          )}

          {/* Boutons prev/next */}
          {total > 1 && (
            <>
              <button
                type="button"
                className={`${styles.carouselArrow} ${styles.carouselPrev}`}
                onClick={() => goTo((current - 1 + total) % total)}
                aria-label={t("hero.previous")}
              >‹</button>
              <button
                type="button"
                className={`${styles.carouselArrow} ${styles.carouselNext}`}
                onClick={goNext}
                aria-label={t("hero.next")}
              >›</button>
            </>
          )}
        </div>
      </div>

      {/* ─── SEARCHBAR ─── */}
      <div className={styles.searchRow}>
        <SearchBar />
      </div>

      {/* ─── PAYS D'ORIGINE À L'IMPORT ───────────────────────────────────────
          Placée juste sous la recherche, là où un visiteur se demande « d'où
          pouvez-vous m'importer un véhicule ? ». La réponse tenait auparavant
          dans un libellé de trois mots, qui omettait la Chine — d'où provient
          l'essentiel du catalogue Import/Export. Chaque pays mène au catalogue
          filtré sur cette origine. */}
      <div className={styles.originsRow}>
        {/* Location d'abord : les villes, puis les pays d'origine à l'import. */}
        <span className={styles.originsLabel}><KeyRound size={15} aria-hidden="true" /> {t("hero.rentIn")}</span>
        <div className={styles.villesLocation}>
          {VILLES_LOCATION.map((v) => (
            <Link key={v} to={`/location-voiture/${slugifyCity(v)}`} className={`${styles.originChip} ${styles.villeChip}`}>
              <MapPin size={13} aria-hidden="true" /> <span>{v}</span>
            </Link>
          ))}
        </div>
        <span className={styles.originsLabel}><Ship size={15} aria-hidden="true" /> {t("hero.importFrom")}</span>
        <div className={styles.originsScroll}>
          {ORIGINES_EN_AVANT.map((o) => (
            <Link
              key={o.code}
              to={`/import-voiture/${slugifyCity(o.name)}`}
              className={styles.originChip}
              title={t("hero.importFromCountry", { pays: libelleTraduit(t, "origine", o.code, { [o.code]: o.name }) })}
            >
              <Drapeau code={o.code} emoji={o.flag} taille={14} />
              <span>{libelleTraduit(t, "origine", o.code, { [o.code]: o.name })}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* ─── STATS ─── */}
      <div className={styles.statsRow}>
        {buildStats(publicStats, t).map((s) => (
          <div key={s.label} className={styles.statItem}>
            <span className={styles.statIcon}><s.Icone size={20} aria-hidden="true" /></span>
            <div>
              <strong>{s.value}</strong>
              <span>{s.label}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
