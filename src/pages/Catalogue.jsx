import Ico from "../components/Icone/Ico";
import { BadgeSponsorise } from "../components/MiseEnAvant/MiseEnAvantModal";
import { useState, useMemo, useEffect, useCallback, useRef, Fragment } from "react";
import { LayoutGrid, KeyRound, Tag, UserRound, Globe, Sailboat, Wrench } from "lucide-react";
import { BadgeDemo } from "../components/BadgeDemo/BadgeDemo";
import { useSearchParams, Link } from "react-router-dom";
import VehicleCard from "../components/VehicleCard/VehicleCard";
import AdBanner from "../components/AdBanner/AdBanner";
import { WORLD_COUNTRIES } from "../data/worldCountries";
import PriceTag from "../components/PriceTag/PriceTag";
import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import CurrencySelector from "../components/CurrencySelector/CurrencySelector";
import styles from "./Catalogue.module.css";
import { useToast } from "../context/ToastContext";
import { haversineKm, getCurrentPosition, reverseGeocode } from "../utils/geo";
import { getCountryFlag } from "../data/autocomplete";
import { slugifyCity } from "../constants/citySlug";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS, isWeatherDependent } from "../constants/activityTypes";
import { PART_CATEGORIES, PART_CATEGORY_LABELS, PART_CATEGORY_ICONS, PART_CONDITION_LABELS } from "../constants/spareParts";
import { useI18n } from "../context/I18nContext";
import { libelleTraduit } from "../i18n/libelles";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { optimizedImageUrl } from "../utils/imageOptim";
import { repliInternational, annonceVisible } from "../utils/repliInternational";
import { montantEnUSD } from "../utils/prixAnnonce";
import { bornesPrix, passeFiltrePrix } from "../utils/filtrePrix";
import BoutonAlerte from "../components/BoutonAlerte/BoutonAlerte";
import { libelleDelaiReponse } from "../utils/bonASavoir";

// Véhicules rendus par tranche dans la grille du catalogue (bouton « Afficher plus »).
const PAR_TRANCHE = 24;

// Icônes du jeu commun du site (lucide-react), plus d'émojis : leur rendu
// changeait d'un téléphone à l'autre (revue des écrans, 2026-11-29).
const MODES = [
  { key: "Tout",      Icone: LayoutGrid, label: "catalogue.all" },
  { key: "Louer",     Icone: KeyRound,   label: "catalogue.rent" },
  { key: "Acheter",   Icone: Tag,        label: "catalogue.modeBuy" },
  { key: "Chauffeur", Icone: UserRound,  label: "catalogue.modeDriver" },
  { key: "Import",    Icone: Globe,      label: "catalogue.modeImportExport" },
  // Section OTHERS — activités culturelles/loisir (Quad, Surf, Montgolfière,
  // Jetski, Jet privé, Bateau...) — voir Activity.js/activityController.js.
  { key: "Autres",    Icone: Sailboat,   label: "catalogue.modeActivities" },
  // Pièces détachées (secteur « pièces », 2026-09-14) — vente directe ou
  // importation, toujours livrées — voir SparePart.js/partController.js.
  { key: "Pieces",    Icone: Wrench,     label: "catalogue.modeParts" },
];

const ACTIVITY_TYPE_PILLS = ["Tous", ...ACTIVITY_TYPES];
const PART_CATEGORY_PILLS = ["Tous", ...PART_CATEGORIES];


// Valeurs de filtre = valeurs réelles stockées (v.vehicleType, v.etat...) —
// ne jamais traduire la VALEUR (casserait les comparaisons), seulement son
// libellé affiché via ce lookup.
const TYPE_LABEL_KEYS = {
  "Tous": "catalogue.filterAllShort", "SUV": "catalogue.typeSuv", "Berline": "catalogue.typeSedan",
  "Viano": "catalogue.typeVan", "Monospace": "catalogue.typeMinivan", "Citadine": "catalogue.typeCitycar",
  "4x4": "catalogue.type4x4", "Sportif": "catalogue.typeSport", "Pick-up": "catalogue.typePickup",
  "Cabriolet": "catalogue.typeConvertible", "Utilitaire": "catalogue.typeUtility", "Minibus": "catalogue.typeMinibus",
};

const IE_SOURCE_ZONES = [
  { key: "",       label: "catalogue.allCountries" },
  { key: "Chine",  label: "catalogue.zoneChina" },
  { key: "Dubaï",  label: "catalogue.zoneDubai" },
  { key: "France", label: "catalogue.zoneFrance" },
  { key: "Europe", label: "catalogue.zoneEurope" },
];

const IE_SORT = [
  { key: "newest",     label: "catalogue.sortNewestIe" },
  { key: "price_asc",  label: "catalogue.sortPriceAsc" },
  { key: "price_desc", label: "catalogue.sortPriceDesc" },
];

const FUEL_LABELS = {
  essence: "catalogue.fuelGasoline", diesel: "catalogue.fuelDiesel", hybride: "catalogue.fuelHybrid",
  hybride_rechargeable: "catalogue.fuelPluginHybrid", electrique: "catalogue.fuelElectric",
  gpl: "catalogue.fuelLpg", autre: "catalogue.fuelOther",
};

const BADGE_ICONS_MAP = { silver: "🥈", gold: "🥇", platinum: "💎" };

/* ── Carte Import/Export ── */
function IECard({ l }) {
  const { t } = useI18n();
  return (
    <div className={styles.ieCard}>
      <div className={styles.ieCardImg}>
        {l.mainPhoto
          ? <img src={optimizedImageUrl(l.mainPhoto, { width: 640 })} alt={l.title} loading="lazy" decoding="async" width="320" height="200" />
          : <div className={styles.ieCardImgFallback}><Ico e="🚗" /></div>
        }
        <div className={styles.ieCardOrigin}>{getCountryFlag(l.sourceCountry)} {l.sourceCountry}</div>
        <div className={styles.ieCardTypeBadge}><Ico e="🌍" /> {t("catalogue.ieBadge")}</div>
        {l.incoterm && (
          <div className={styles.ieCardIncoterm}><Ico e="📦" /> {l.incoterm}</div>
        )}
        {l.importerProfile?.badgeLevel && l.importerProfile.badgeLevel !== "none" && (
          <div className={styles.ieCardBadge}>
            {BADGE_ICONS_MAP[l.importerProfile.badgeLevel]} {l.importerProfile.badgeLevel.toUpperCase()}
          </div>
        )}
      </div>

      <div className={styles.ieCardBody}>
        <strong className={styles.ieCardTitle}>{l.title}</strong>
        <span className={styles.ieCardMeta}>
          {l.make} {l.model} {l.year} · {FUEL_LABELS[l.fuelType] ? t(FUEL_LABELS[l.fuelType]) : l.fuelType} · {l.condition === "neuf" ? t("catalogue.conditionNew") : l.condition === "occasion" ? t("catalogue.conditionUsed") : t("catalogue.conditionRefurbished")}
        </span>

        {l.availableIn?.length > 0 && (
          <div className={styles.ieCardTags}>
            {l.availableIn.slice(0, 3).map((c) => (
              <span key={c} className={styles.ieCardTag}>{getCountryFlag(c)} {c}</span>
            ))}
            {l.availableIn.length > 3 && <span style={{ fontSize: ".7rem", color: "#94a3b8" }}>+{l.availableIn.length - 3}</span>}
          </div>
        )}

        {l.importerProfile?.companyName && (
          <span className={styles.ieCardCompany}><Ico e="🏢" /> {l.importerProfile.companyName}</span>
        )}

        <div className={styles.ieCardFooter}>
          <div>
            <div className={styles.ieCardPrice}><PriceTag amount={l.price} sourceCurrency={l.currency} compact /></div>
            {l.negotiable && <span className={styles.ieCardNeg}>{t("catalogue.negotiable")}</span>}
          </div>
          <Link to="/import-export/listings" className={styles.ieCardLink}>{t("catalogue.viewMore")}</Link>
        </div>
      </div>
    </div>
  );
}

/* ── Carte Chauffeur ── */
// L'expérience est saisie en texte libre : « 3 », « 10 ans... », « 5 ans ».
// Elle s'affichait « 10 ans... ans d'expérience ». Seul le nombre est gardé ;
// sans nombre lisible, la mention est omise plutôt que « 0 ans ».
const anneesExperience = (valeur) => {
  const n = parseInt(String(valeur ?? "").match(/\d+/)?.[0] || "", 10);
  return Number.isFinite(n) && n > 0 && n < 70 ? n : 0;
};

// Annonces mises en avant d'un métier (lot F3a, 01/01/2027) : regroupées sous
// leur titre (« Chauffeurs recommandés », « Pièces à la une »…) en tête de la
// liste, jamais mélangées à un autre métier. Tri choisi par le visiteur
// (prix, date) : plus de regroupement, son choix prime.
function GrilleAvecRecommandes({ liste, titre, rendu, classe, regrouper }) {
  const recommandes = regrouper ? liste.filter((x) => x.sponsorise) : [];
  if (!recommandes.length) return <div className={classe}>{liste.map(rendu)}</div>;
  const autres = liste.filter((x) => !x.sponsorise);
  return (
    <>
      <section aria-label={titre} data-recommandes>
        <h2 style={{ fontSize: "1.05rem", margin: "0 0 .75rem" }}>{titre}</h2>
        <div className={classe}>{recommandes.map(rendu)}</div>
      </section>
      {autres.length > 0 && <div className={classe} style={{ marginTop: "1.5rem" }}>{autres.map(rendu)}</div>}
    </>
  );
}

export function DriverCard({ d }) {
  const { t } = useI18n();
  // Priorité à l'unité réellement renseignée — afficher un tarif jour avec un
  // suffixe "/h" (bug précédent : tarifHeure||tarif sans jamais changer le
  // libellé) induisait le client en erreur sur le prix réel du service.
  // Devise figée (d.currency) + montant exact saisi (d.tarif*Entered) — voir
  // PriceTag / Driver.js, même principe que les véhicules (bug réel corrigé
  // en audit : aucun des deux n'existait pour les chauffeurs jusqu'ici, tarif
  // toujours imposé en USD sans possibilité de figer une devise d'affichage).
  const priceUnit = d.tarifHeure > 0 ? { amount: d.tarifHeure, entered: d.tarifHeureEntered, suffix: t("drv.perHour") }
    : d.tarif > 0 ? { amount: d.tarif, entered: d.tarifEntered, suffix: t("drv.perDay") }
    : d.tarifDemiJournee > 0 ? { amount: d.tarifDemiJournee, entered: d.tarifDemiJourneeEntered, suffix: t("drv.perHalfDay") }
    : null;
  // Transfert à prix fixe (2026-11-30) : montré en plus du tarif principal —
  // c'est souvent ce que le visiteur cherche (aéroport ↔ ville).
  const forfait = d.forfaitTransfert?.actif && Number(d.forfaitTransfert.prix) > 0 ? d.forfaitTransfert : null;
  return (
    <div className={styles.ieCard}>
      <div className={styles.ieCardImg}>
        {d.profilePhoto || d.images?.[0]
          ? <img src={optimizedImageUrl(d.profilePhoto || d.images[0], { width: 640 })} alt={`${d.firstName} ${d.lastName}`} loading="lazy" decoding="async" width="320" height="200" />
          : <div className={styles.ieCardImgFallback}><Ico e="🧑‍✈️" /></div>
        }
      </div>
      <div className={styles.ieCardBody}>
        {d.demo && <BadgeDemo style={{ alignSelf: "flex-start" }} />}
        {d.sponsorise && <BadgeSponsorise />}
        <strong className={styles.ieCardTitle}>{d.firstName} {d.lastName}</strong>
        <span className={styles.ieCardMeta}>
          {d.title || t("catalogue.driverDefaultTitle")}
          {anneesExperience(d.experience) > 0 && <> · {t("catalogue.driverExperience", { n: anneesExperience(d.experience) })}</>}
        </span>
        {/* Confiance (2026-12-09) : la fiche montrait déjà ces vérifications,
            la carte du catalogue non — c'est pourtant là que le client choisit. */}
        {(d.identityVerified || d.licenseVerified) && (
          <span className={styles.ieCardMeta} style={{ color: "#15803d", fontWeight: 700 }}>
            ✓ {d.identityVerified && d.licenseVerified ? t("catalogue.driverVerifiedBoth")
              : d.identityVerified ? t("catalogue.driverVerifiedId") : t("catalogue.driverVerifiedLicense")}
          </span>
        )}
        <span className={styles.ieCardMeta}>
          <Ico e="📍" /> {d.zone || d.ville || "—"}
          {d.noteMoyenne > 0 && <> · <Ico e="⭐" /> {d.noteMoyenne.toFixed(1)} ({d.nombreAvis || 0})</>}
        </span>
        <span className={styles.ieCardMeta}>
          {d.vehiculePersonnel ? t("catalogue.driverWithVehicle", { type: d.typeVehicule ? ` (${d.typeVehicule})` : "" }) : t("catalogue.driverNoVehicle")}
        </span>
        {d.langues?.length > 0 && (
          <span className={styles.ieCardMeta}><Ico e="💬" /> {d.langues.map((l) => libelleTraduit(t, "langueParlee", l)).join(", ")}</span>
        )}
        {d.delaiReponse?.repondVite && (
          <span className={styles.ieCardMeta} style={{ color: "#15803d", fontWeight: 700 }}><Ico e="⚡" /> {t("delai.court", { delai: libelleDelaiReponse(t, d.delaiReponse) })}</span>
        )}
        {forfait && (
          <span className={styles.ieCardMeta} style={{ fontWeight: 700, color: "#0f1b3f" }}>
            <Ico e="✈️" /> {forfait.libelle || t("drv.transfer")} : <PriceTag amountUSD={forfait.prix} pinnedCurrency={d.currency} devisePrix={d.prixDevise} enteredAmount={forfait.prixEntered} enteredCurrency={d.priceEntryCurrency} suffix={t("drv.perTrip")} compact />
          </span>
        )}
        <div className={styles.ieCardFooter}>
          <div>
            <div className={styles.ieCardPrice}>
              {priceUnit
                ? <PriceTag amountUSD={priceUnit.amount} pinnedCurrency={d.currency} devisePrix={d.prixDevise} enteredAmount={priceUnit.entered} enteredCurrency={d.priceEntryCurrency} suffix={priceUnit.suffix} />
                : forfait ? <PriceTag amountUSD={forfait.prix} pinnedCurrency={d.currency} devisePrix={d.prixDevise} enteredAmount={forfait.prixEntered} enteredCurrency={d.priceEntryCurrency} suffix={t("drv.perTrip")} />
                : d.tarifMois > 0 ? null
                : t("catalogue.priceOnRequest")}
            </div>
            {/* Tarif mensuel facultatif du chauffeur (2026-09-16). */}
            {d.tarifMois > 0 && (
              <div style={{ fontSize: ".78rem", fontWeight: 700, color: "#475569", marginTop: 2 }}>
                {t("card.or")} <PriceTag amountUSD={d.tarifMois} pinnedCurrency={d.currency} devisePrix={d.prixDevise} enteredAmount={d.tarifMoisEntered} enteredCurrency={d.priceEntryCurrency} suffix={t("booking.perMonthSuffix")} compact />
              </div>
            )}
          </div>
          {d.demo ? <span className={styles.ieCardLink} aria-disabled="true" style={{ opacity: .6 }}>{t("demo.nonReservable")}</span>
            : <Link to={`/driver-booking/${d._id}`} className={styles.ieCardLink}>{t("catalogue.hireDriver")}</Link>}
        </div>
      </div>
    </div>
  );
}

/* ── Carte Activité (section OTHERS) ── */
export function ActivityCard({ a }) {
  const { t } = useI18n();
  const suffix = t(a.priceUnit === "per_session" ? "catalogue.perSessionSuffix" : "catalogue.perPersonSuffix");
  return (
    <div className={styles.ieCard}>
      <div className={styles.ieCardImg}>
        {a.thumbnail || a.images?.[0]
          ? <img src={optimizedImageUrl(a.thumbnail || a.images[0], { width: 640 })} alt={a.title} loading="lazy" decoding="async" width="320" height="200" />
          : <div className={styles.ieCardImgFallback}>{ACTIVITY_TYPE_ICONS[a.activityType] || "🎟️"}</div>
        }
        <div className={styles.ieCardTypeBadge}>{ACTIVITY_TYPE_ICONS[a.activityType] || "🎟️"} {libelleTraduit(t, "activity", a.activityType, ACTIVITY_TYPE_LABELS)}</div>
        {a.essaiDisponible && <div className={styles.ieCardIncoterm}>{t("catalogue.trialAvailableBadge")}</div>}
      </div>
      <div className={styles.ieCardBody}>
        {a.demo && <BadgeDemo style={{ alignSelf: "flex-start" }} />}
        {a.sponsorise && <BadgeSponsorise />}
        <strong className={styles.ieCardTitle}>{a.title}</strong>
        <span className={styles.ieCardMeta}>
          <Ico e="📍" /> {a.ville || "—"}
          {a.noteMoyenne > 0 && <> · <Ico e="⭐" /> {a.noteMoyenne.toFixed(1)} ({a.nombreAvis || 0})</>}
        </span>
        <span className={styles.ieCardMeta}>
          {t("catalogue.activityDurationCapacity", { min: a.durationMinutes || 60, n: a.capacity || 1 })}
          {isWeatherDependent(a) && <> {t("catalogue.weatherDependent")}</>}
        </span>
        <div className={styles.ieCardFooter}>
          <div>
            <div className={styles.ieCardPrice}>
              <PriceTag amountUSD={a.price} pinnedCurrency={a.currency} devisePrix={a.prixDevise} enteredAmount={a.priceEntered} enteredCurrency={a.priceEntryCurrency} suffix={suffix} />
            </div>
          </div>
          {a.demo ? <span className={styles.ieCardLink} aria-disabled="true" style={{ opacity: .6 }}>{t("demo.nonReservable")}</span>
            : <Link to={`/activity-booking/${a._id}`} className={styles.ieCardLink}>{t("catalogue.bookActivity")}</Link>}
        </div>
      </div>
    </div>
  );
}

/* ── Carte Pièce détachée ── */
// État de la pièce : mêmes libellés que les annonces import-export.
const CLE_ETAT_PIECE = { neuf: "iel.condNew", occasion: "iel.condUsed", reconditionne: "iel.refurbished" };
export function PartCard({ p }) {
  const { t } = useI18n();
  const isImport = p.saleMode === "import";
  return (
    <div className={styles.ieCard}>
      <div className={styles.ieCardImg}>
        {p.thumbnail || p.images?.[0]
          ? <img src={optimizedImageUrl(p.thumbnail || p.images[0], { width: 640 })} alt={p.title} loading="lazy" decoding="async" width="320" height="200" />
          : <div className={styles.ieCardImgFallback}>{PART_CATEGORY_ICONS[p.category] || "📦"}</div>
        }
        <div className={styles.ieCardTypeBadge}>{PART_CATEGORY_ICONS[p.category] || "📦"} {libelleTraduit(t, "part", p.category, PART_CATEGORY_LABELS)}</div>
        <div className={styles.ieCardIncoterm}>{isImport ? t("catalogue.partImport") : t("catalogue.partDirect")}</div>
      </div>
      <div className={styles.ieCardBody}>
        {p.demo && <BadgeDemo style={{ alignSelf: "flex-start" }} />}
        {p.sponsorise && <BadgeSponsorise />}
        <strong className={styles.ieCardTitle}>{p.title}</strong>
        <span className={styles.ieCardMeta}>
          {CLE_ETAT_PIECE[p.condition] ? t(CLE_ETAT_PIECE[p.condition]) : (PART_CONDITION_LABELS[p.condition] || p.condition)}
          {p.brand && <> · {p.brand}</>}
          {p.reference && <> · {t("catalogue.partRef")} {p.reference}</>}
        </span>
        <span className={styles.ieCardMeta}>
          <Ico e="📍" /> {p.ville || "—"} · <Ico e="🚚" /> {p.shipping?.mode === "gratuit" ? t("catalogue.partFreeShipping") : t("catalogue.partDelivered")}
          {p.stock != null && p.stock > 0 && <> · {p.stock} {t("catalogue.partInStock")}</>}
          {p.noteMoyenne > 0 && <> · <Ico e="⭐" /> {p.noteMoyenne.toFixed(1)} ({p.nombreAvis || 0})</>}
        </span>
        {(p.compatibility?.length > 0) && (
          <span className={styles.ieCardMeta}><Ico e="🚗" /> {p.compatibility.slice(0, 3).map((c) => `${c.marque}${c.modele ? ` ${c.modele}` : ""}`).join(", ")}{p.compatibility.length > 3 ? "…" : ""}</span>
        )}
        <div className={styles.ieCardFooter}>
          <div>
            <div className={styles.ieCardPrice}>
              <PriceTag amountUSD={p.price} pinnedCurrency={p.currency} devisePrix={p.prixDevise} enteredAmount={p.priceEntered} enteredCurrency={p.priceEntryCurrency} />
            </div>
          </div>
          {p.demo ? <span className={styles.ieCardLink} aria-disabled="true" style={{ opacity: .6 }}>{t("demo.nonReservable")}</span>
            : <Link to={`/part/${p._id}`} className={styles.ieCardLink}>{t("catalogue.orderPart")}</Link>}
        </div>
      </div>
    </div>
  );
}

const types         = ["Tous", "SUV", "Berline", "Viano", "Monospace", "Citadine", "4x4", "Sportif", "Pick-up", "Cabriolet", "Utilitaire", "Minibus"];
const etats         = ["Tous", "Neuf", "Occasion"];
const ETAT_LABEL_KEYS = { "Tous": "catalogue.filterAllShort", "Neuf": "catalogue.conditionNew", "Occasion": "catalogue.conditionUsed" };
const fuels         = ["Tous", "Essence", "Diesel", "Hybride", "Électrique", "GPL"];
const FUEL_FILTER_LABEL_KEYS = { "Tous": "catalogue.filterAllShort", "Essence": "catalogue.fuelGasoline", "Diesel": "catalogue.fuelDiesel", "Hybride": "catalogue.fuelHybrid", "Électrique": "catalogue.fuelElectric", "GPL": "catalogue.fuelLpg" };
const transmissions = ["Tous", "Automatique", "Manuelle"];
const TRANSMISSION_LABEL_KEYS = { "Tous": "catalogue.filterAllShort", "Automatique": "catalogue.transmissionAuto", "Manuelle": "catalogue.transmissionManual" };
const DUREE_LABEL_KEYS = { "Tous": "catalogue.filterAllShort", "Courte": "catalogue.durationShort", "Longue": "catalogue.durationLong" };
const SORT_OPTIONS  = [
  { key: "default",    label: "catalogue.sortDefault" },
  { key: "price_asc",  label: "catalogue.sortPriceAsc" },
  { key: "price_desc", label: "catalogue.sortPriceDesc" },
  { key: "newest",     label: "catalogue.sortNewest" },
];

// Comparaison de villes insensible aux accents, à la casse et aux tirets
// (« Salé » = « sale », « Ben-Guerir » = « ben guerir »).
function normaliserVille(v) {
  return String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const Catalogue = () => {
  const { t } = useI18n();
  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  //
  // L'appel est APRÈS useI18n : il lit `t`. Placé avant, il produisait un
  // « Cannot access before initialization » à l'exécution — la règle maison
  // vit/lecture-avant-declaration l'a refusé, comme pour le crash de l'admin.
  useDocumentMeta({
    title:       t("catalogue.metaTitle"),
    description: t("catalogue.metaDesc"),
    traduite:    true,
  });

  const { vehicles, drivers, activities, parts, refreshVehicles, vehiclesLoading } = useVehicles();
  const { fmt, formatLiteral, catalogCountry, setCatalogCountry, COUNTRIES_CONFIG, COUNTRY_INTERNATIONAL, rateFromUSD, repliInternationalDe } = useCurrency();
  const { success: toastSuccess } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [refreshing,  setRefreshing]  = useState(false);
  const [filterOpen,  setFilterOpen]  = useState(false);
  const [sortKey,     setSortKey]     = useState("default");
  const [page,        setPage]        = useState(1); // eslint-disable-line no-unused-vars

  const [activeMode, setActiveMode] = useState(
    () => { const m = searchParams.get("mode") || "Tout"; return MODES.find(x => x.key === m) ? m : "Tout"; }
  );
  const [searchTerm,   setSearchTerm]   = useState(() => searchParams.get("location") || "");
  const [activeType,   setActiveType]   = useState(() => searchParams.get("type")     || "Tous");
  const [activeEtat,   setActiveEtat]   = useState(() => searchParams.get("etat")     || "Tous");
  const [activeDuree,  setActiveDuree]  = useState(() => searchParams.get("duree")    || "Tous");
  const [fuelType,     setFuelType]     = useState("Tous");
  const [transmission, setTransmission] = useState("Tous");
  // Section OTHERS — type d'activité (Quad, Surf, Montgolfière...)
  const [activityTypeFilter, setActivityTypeFilter] = useState(() => {
    const t = searchParams.get("activityType");
    return t && ACTIVITY_TYPES.includes(t) ? t : "Tous";
  });
  // Pièces détachées — catégorie
  const [partCategoryFilter, setPartCategoryFilter] = useState(() => {
    const c = searchParams.get("partCategory");
    return c && PART_CATEGORIES.includes(c) ? c : "Tous";
  });
  // Pièces — mode de vente (?vente=direct|import) : l'entrée « Parts Trade »
  // de la page Import/Export ouvre les pièces importées à la commande.
  const [partSaleMode, setPartSaleMode] = useState(() => {
    const v = searchParams.get("vente");
    return v === "direct" || v === "import" ? v : "Tous";
  });
  // Prix max dans la DEVISE DU PAYS affiché (2026-12-17, zéro conversion) :
  // null = aucun filtre. L'ancien curseur était en USD converti, et son
  // défaut (300 USD/jour) masquait déjà des annonces sans que le visiteur
  // n'ait rien touché. Voir utils/filtrePrix.js.
  const prixMaxUrl = (() => { const n = Number(searchParams.get("prixMax")); return Number.isFinite(n) && n > 0 ? n : null; })();
  const [maxPrice,     setMaxPrice]     = useState(() => (searchParams.get("mode") !== "Acheter" ? prixMaxUrl : null));
  // Prix max vente : échelle distincte du prix par jour, même règle (null = aucun filtre).
  const [maxSalePrice, setMaxSalePrice] = useState(() => (searchParams.get("mode") === "Acheter" ? prixMaxUrl : null));
  const [ieMaxPrice,   setIeMaxPrice]   = useState(200000);

  // ── "Près de moi" (recherche géolocalisée) ────────────────────────────────
  const [nearMeActive, setNearMeActive] = useState(false);
  const [userPos,      setUserPos]      = useState(null); // { lat, lng }
  const [geoLoading,   setGeoLoading]   = useState(false);
  const [geoError,     setGeoError]     = useState(null);

  const handleToggleNearMe = () => {
    if (nearMeActive) { setNearMeActive(false); return; }
    setGeoLoading(true);
    setGeoError(null);
    getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude, lng = pos.coords.longitude;
        setUserPos({ lat, lng });
        setNearMeActive(true);
        setGeoLoading(false);
        // Ville du visiteur (en arrière-plan) : les annonces sans point GPS de
        // cette ville suivent les annonces localisées au lieu de disparaître.
        reverseGeocode(lat, lng).then((r) => {
          if (r?.city) setUserPos((p) => (p && p.lat === lat && p.lng === lng ? { ...p, city: r.city } : p));
        }).catch(() => {});
      },
      (err) => {
        setGeoError(t(err?.code === 1 ? "catalogue.geoPermissionError" : err?.code === 3 ? "catalogue.geoTimeoutError" : "catalogue.geoUnavailableError"));
        setGeoLoading(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  };

  // ── État Import/Export ────────────────────────────────────────────────────
  const [ieListings,  setIeListings]  = useState([]);
  const [ieLoading,   setIeLoading]   = useState(false);
  const [ieTotal,     setIeTotal]     = useState(0);
  const [ieSearch,    setIeSearch]    = useState("");
  const [ieSource,    setIeSource]    = useState("");
  const [ieSortKey,   setIeSortKey]   = useState("newest");

  const isImportMode    = activeMode === "Import";
  const isChauffeurMode = activeMode === "Chauffeur";
  const isOthersMode    = activeMode === "Autres";
  const isPartsMode     = activeMode === "Pieces";

  const loadIEListings = useCallback(async () => {
    setIeLoading(true);
    try {
      const params = new URLSearchParams({ status: "approved", limit: 24 });
      if (ieSource) params.set("sourceCountry", ieSource);
      // Import/Export : offre internationale, jamais filtrée au pays du visiteur
      // (règle de l'exploitant, 2026-09-17).
      const res = await fetch(`/api/import-export/listings?${params}`);
      if (res.ok) {
        const d = await res.json();
        let list = d.listings || [];
        // Filtre texte côté client
        if (ieSearch.trim()) {
          const q = ieSearch.toLowerCase();
          list = list.filter((l) =>
            l.make?.toLowerCase().includes(q) ||
            l.model?.toLowerCase().includes(q) ||
            l.title?.toLowerCase().includes(q) ||
            l.sourceCountry?.toLowerCase().includes(q)
          );
        }
        // Bug réel corrigé (audit) : aucun filtre prix n'existait pour les
        // annonces Import/Export. `price` est dans la devise propre de
        // l'annonce (`currency`, souvent EUR/XOF/MAD, pas toujours USD) —
        // converti en USD avant comparaison au curseur, sinon une annonce en
        // XOF (valeurs numériques ~600x plus grandes) serait comparée telle
        // quelle à un seuil pensé en USD.
        if (ieMaxPrice < 200000) {
          list = list.filter((l) => (l.price || 0) / (rateFromUSD(l.currency) || 1) <= ieMaxPrice);
        }
        // Tri
        if (ieSortKey === "price_asc")  list = [...list].sort((a, b) => a.price - b.price);
        if (ieSortKey === "price_desc") list = [...list].sort((a, b) => b.price - a.price);
        setIeListings(list);
        setIeTotal(d.total || list.length);
      }
    } catch { /* ignoré volontairement */ }
    setIeLoading(false);
  }, [ieSource, ieSearch, ieSortKey, ieMaxPrice, rateFromUSD]);

  useEffect(() => {
    if (isImportMode) loadIEListings();
  }, [isImportMode, loadIEListings]);

  const setParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === "Tous" || value === "Tout") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setActiveType("Tous"); setActiveEtat("Tous"); setFuelType("Tous");
    setTransmission("Tous"); setMaxPrice(null); setMaxSalePrice(null); setIeMaxPrice(200000);
    setSearchTerm(""); setActiveDuree("Tous"); setActivityTypeFilter("Tous");
    setActiveMode("Tout"); setSearchParams(new URLSearchParams()); setPage(1);
    setIeSearch(""); setIeSource(""); setIeSortKey("newest");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    if (isImportMode) await loadIEListings();
    else await refreshVehicles();
    setRefreshing(false);
    toastSuccess(isImportMode ? t("catalogue.ieRefreshedToast") : t("catalogue.refreshedToast"));
  };

  // Nom en clair du pays d'une annonce — pour que taper "France" retrouve les
  // annonces françaises, dont le pays n'est stocké qu'en code ISO-2 ("FR").
  const nomDuPays = useCallback(
    (code) => (code ? (WORLD_COUNTRIES.find((c) => c.code === code)?.name || code) : ""),
    []
  );

  // Une recherche explicite prime sur le pays du catalogue : un visiteur qui
  // tape "Paris" ou "France" demande CES annonces-là, pas celles de son propre
  // pays. Sans cette exception, chercher une ville ou un pays étranger ne
  // renvoyait jamais rien — le filtre pays vidait le résultat en amont.
  // ── Repli mondial ────────────────────────────────────────────────────────
  // Incident du 2026-09-11 : les annonces publiées étaient toutes au Maroc et
  // en France. Un visiteur en Côte d'Ivoire voyait une page ENTIÈREMENT vide —
  // ni véhicule, ni image. De sa fenêtre, le site était cassé.
  //
  // Le filtre pays est un CONFORT : il rapproche l'offre du visiteur quand il y
  // en a près de lui. Quand il n'y en a aucune, montrer l'international vaut
  // infiniment mieux qu'une page blanche.
  //
  // Calculé sur le jeu de données de la section affichée, et pas globalement :
  // il peut y avoir des véhicules dans son pays mais aucune activité de loisir,
  // et chaque section doit répondre pour elle-même.
  // La règle elle-même vit dans src/utils/repliInternational.js — pure, donc
  // testable ; le composant ne garde que ce qui lui appartient : une recherche
  // explicite et le mode international désactivent tout filtrage pays.
  const repliMondial = useMemo(() => {
    const jeuCourant = isChauffeurMode ? drivers : isOthersMode ? activities : isPartsMode ? (parts || []) : vehicles;
    if (searchTerm.trim() || catalogCountry === COUNTRY_INTERNATIONAL) return false;
    return repliInternational(jeuCourant, catalogCountry);
  }, [isChauffeurMode, drivers, isOthersMode, activities, isPartsMode, parts, vehicles, searchTerm, catalogCountry, COUNTRY_INTERNATIONAL]);

  const paysOk = useCallback(
    (paysAnnonce) =>
      !!searchTerm.trim()
      || catalogCountry === COUNTRY_INTERNATIONAL
      || annonceVisible(paysAnnonce, catalogCountry, repliMondial),
    [searchTerm, catalogCountry, COUNTRY_INTERNATIONAL, repliMondial]
  );

  const chauffeursFiltered = useMemo(() => {
    if (!isChauffeurMode) return [];
    const q = searchTerm.toLowerCase();
    // Un chauffeur sans pays renseigné (créé avant cette fonctionnalité) reste
    // toujours visible, quel que soit le pays sélectionné.
    let list = drivers.filter((d) =>
      paysOk(d.country)
      && (!q
        || `${d.firstName} ${d.lastName}`.toLowerCase().includes(q)
        || (d.zone || d.ville || "").toLowerCase().includes(q)
        || (d.title || "").toLowerCase().includes(q)
        || nomDuPays(d.country).toLowerCase().includes(q)));
    if (sortKey === "price_asc")  list = [...list].sort((a,b) => (a.tarifHeure||a.tarif||a.tarifDemiJournee||0) - (b.tarifHeure||b.tarif||b.tarifDemiJournee||0));
    if (sortKey === "price_desc") list = [...list].sort((a,b) => (b.tarifHeure||b.tarif||b.tarifDemiJournee||0) - (a.tarifHeure||a.tarif||a.tarifDemiJournee||0));
    if (sortKey === "newest")     list = [...list].sort((a,b) => new Date(b.createdAt||0) - new Date(a.createdAt||0));
    return list;
  }, [drivers, isChauffeurMode, searchTerm, sortKey, paysOk, nomDuPays]);

  // Voitures de location proposées AVEC chauffeur (Vehicle.withDriver,
  // 2026-12-10) : un loueur-chauffeur qui publie sa voiture avec l'option
  // « avec chauffeur » doit aussi être trouvé par le client qui cherche un
  // chauffeur — jusqu'ici, ce mode ne montrait que les profils Driver.
  const voituresAvecChauffeur = useMemo(() => {
    if (!isChauffeurMode) return [];
    const q = searchTerm.toLowerCase();
    return vehicles.filter((v) =>
      v.withDriver === true
      && v.listingType === "location"
      && paysOk(v.country)
      && (!q
        || (v.name || "").toLowerCase().includes(q)
        || (v.ville || v.ownerCity || "").toLowerCase().includes(q)
        || (v.ownerName || "").toLowerCase().includes(q)));
  }, [vehicles, isChauffeurMode, searchTerm, paysOk]);

  const activitiesFiltered = useMemo(() => {
    if (!isOthersMode) return [];
    const q = searchTerm.toLowerCase();
    // Une activité sans pays renseigné reste toujours visible, quel que soit
    // le pays sélectionné — même principe que véhicules/chauffeurs.
    let list = activities.filter((a) =>
      paysOk(a.country)
      && (activityTypeFilter === "Tous" || a.activityType === activityTypeFilter)
      && (!q
        || (a.title || "").toLowerCase().includes(q)
        || (a.ville || "").toLowerCase().includes(q)
        || (ACTIVITY_TYPE_LABELS[a.activityType] || "").toLowerCase().includes(q)
        || nomDuPays(a.country).toLowerCase().includes(q)));
    if (sortKey === "price_asc")  list = [...list].sort((a, b) => (a.price || 0) - (b.price || 0));
    if (sortKey === "price_desc") list = [...list].sort((a, b) => (b.price || 0) - (a.price || 0));
    if (sortKey === "newest")     list = [...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return list;
  }, [activities, isOthersMode, searchTerm, sortKey, paysOk, nomDuPays, activityTypeFilter]);

  const partsFiltered = useMemo(() => {
    if (!isPartsMode) return [];
    const q = searchTerm.toLowerCase();
    let list = (parts || []).filter((p) =>
      paysOk(p.country)
      && (partCategoryFilter === "Tous" || p.category === partCategoryFilter)
      && (partSaleMode === "Tous" || (p.saleMode || "direct") === partSaleMode)
      && (!q
        || (p.title || "").toLowerCase().includes(q)
        || (p.reference || "").toLowerCase().includes(q)
        || (p.brand || "").toLowerCase().includes(q)
        || (p.compatibilityText || "").toLowerCase().includes(q)
        || (p.compatibility || []).some((c) => `${c.marque} ${c.modele || ""}`.toLowerCase().includes(q))
        || (p.ville || "").toLowerCase().includes(q)
        || nomDuPays(p.country).toLowerCase().includes(q)));
    if (sortKey === "price_asc")  list = [...list].sort((a, b) => (a.price || 0) - (b.price || 0));
    if (sortKey === "price_desc") list = [...list].sort((a, b) => (b.price || 0) - (a.price || 0));
    if (sortKey === "newest")     list = [...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return list;
  }, [parts, isPartsMode, searchTerm, sortKey, paysOk, nomDuPays, partCategoryFilter, partSaleMode]);

  // Villes ayant réellement des annonces de location — alimente le maillage
  // interne vers les pages locales (/location-voiture/:ville). Sans ces liens,
  // ces pages ne seraient atteignables que par le sitemap : les moteurs les
  // exploreraient, mais sans jamais leur transmettre de poids depuis le
  // catalogue, qui est la page la plus visitée du site.
  const villesDesservies = useMemo(() => {
    const compte = new Map();
    for (const v of vehicles || []) {
      if (!v.ville || v.listingType !== "location") continue;
      // Villes du pays affiché seulement (26/12/2026) : le catalogue « Maroc »
      // proposait « Louer à Nice (55) » et « Paris (10) » (contenus par pays).
      if (!paysOk(v.country)) continue;
      const slug = slugifyCity(v.ville);
      if (!slug) continue;
      compte.set(slug, { slug, nom: v.ville, n: (compte.get(slug)?.n || 0) + 1 });
    }
    // Même seuil que le sitemap : une ville à annonce unique n'a pas de quoi
    // remplir une page.
    return [...compte.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 12);
  }, [vehicles, paysOk]);

  // Maillage interne des deux secteurs récents : villes d'activités et
  // marques de pièces (même seuil ≥ 2 que le sitemap) → /activites/:ville,
  // /pieces-detachees/:marque (voir SectorLanding.jsx).
  const villesActivites = useMemo(() => {
    const compte = new Map();
    for (const a of activities || []) {
      const slug = a.ville ? slugifyCity(a.ville) : null;
      if (slug) compte.set(slug, { slug, nom: a.ville, n: (compte.get(slug)?.n || 0) + 1 });
    }
    return [...compte.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 12);
  }, [activities]);
  const marquesPieces = useMemo(() => {
    const compte = new Map();
    for (const p of parts || []) {
      for (const m of new Set((p.compatibility || []).map((c) => c.marque).filter(Boolean))) {
        const slug = slugifyCity(m);
        if (slug) compte.set(slug, { slug, nom: m, n: (compte.get(slug)?.n || 0) + 1 });
      }
    }
    return [...compte.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 12);
  }, [parts]);

  // Filtre « annonces d'un partenaire » (`?owner=<id>`) — destination des
  // vignettes de la vitrine d'accueil pour un partenaire qui n'a pas encore de
  // showroom publié. Sans ce filtre, le lien ouvrait le catalogue COMPLET, ce
  // que le visiteur lirait comme une erreur.
  const ownerFilter = useMemo(() => {
    const o = searchParams.get("owner");
    return o && /^[0-9a-f]{24}$/i.test(o) ? o : null;
  }, [searchParams]);

  // Devise du pays affiché ; aucune en « International » (devises mêlées :
  // pas de curseur de prix plutôt qu'une conversion).
  const devisePays = catalogCountry && catalogCountry !== COUNTRY_INTERNATIONAL
    ? COUNTRIES_CONFIG.find((c) => c.code === catalogCountry)?.currency || null : null;
  const annoncesDuPays = useMemo(() => vehicles.filter((v) => paysOk(v.country)), [vehicles, paysOk]);
  const bornesLoc   = useMemo(() => bornesPrix(annoncesDuPays.filter((v) => v.mode === "Louer"), "Louer", devisePays), [annoncesDuPays, devisePays]);
  const bornesVente = useMemo(() => bornesPrix(annoncesDuPays.filter((v) => v.mode === "Acheter"), "Acheter", devisePays), [annoncesDuPays, devisePays]);
  // Changement de pays (autre devise) ou de mode (prix/jour ≠ prix de vente) :
  // le prix saisi n'a plus de sens, on le retire (état et URL).
  const contextePrix = useRef(`${catalogCountry}|${activeMode}`);
  useEffect(() => {
    const cle = `${catalogCountry}|${activeMode}`;
    if (contextePrix.current === cle) return;
    contextePrix.current = cle;
    setMaxPrice(null); setMaxSalePrice(null);
    setSearchParams((prev) => {
      if (!prev.has("prixMax")) return prev;
      const next = new URLSearchParams(prev); next.delete("prixMax"); return next;
    }, { replace: true });
  }, [catalogCountry, activeMode, setSearchParams]);
  const changerPrixMax = (mode, valeur, bornes) => {
    const v = bornes && valeur >= bornes.max ? null : valeur;
    if (mode === "Acheter") setMaxSalePrice(v); else setMaxPrice(v);
    setParam("prixMax", v == null ? "" : String(v));
  };
  const curseurPrix = (() => {
    const achat = activeMode === "Acheter";
    if (!achat && activeMode !== "Louer") return null;
    const bornes = achat ? bornesVente : bornesLoc;
    if (!bornes || !devisePays) return null;
    const choisi = achat ? maxSalePrice : maxPrice;
    const valeur = choisi == null ? bornes.max : Math.min(choisi, bornes.max);
    return {
      titre: achat ? "catalogue.maxSalePriceTitle" : "catalogue.maxPricePerDayTitle",
      max: bornes.max, pas: bornes.pas, valeur,
      libelle: formatLiteral(valeur, devisePays),
      changer: (n) => changerPrixMax(achat ? "Acheter" : "Louer", n, bornes),
    };
  })();

  const filtered = useMemo(() => {
    if (isImportMode || isChauffeurMode || isOthersMode) return [];
    let list = vehicles.filter((v) => {
      if (ownerFilter && String(v.ownerId || "") !== ownerFilter) return false;
      const modeOk = activeMode === "Tout" || v.mode === activeMode;
      const typeOk = activeType === "Tous" || (v.vehicleType || v.type) === activeType;
      const etatOk = activeEtat === "Tous"
        || (activeEtat === "Neuf"     && v.etat === "Neuf")
        || (activeEtat === "Occasion" && v.etat && v.etat !== "Neuf");
      const fuelOk = fuelType === "Tous" || (v.fuel || v.carburant) === fuelType;
      const transOk = transmission === "Tous" || v.transmission === transmission;
      // Prix dans la devise du pays, sans conversion (utils/filtrePrix.js).
      const priceOk = activeMode === "Acheter"
        ? passeFiltrePrix(v, "Acheter", devisePays, maxSalePrice)
        : activeMode === "Louer" ? passeFiltrePrix(v, "Louer", devisePays, maxPrice) : true;
      // Un véhicule sans durée renseignée (créé avant cette fonctionnalité) ou
      // marqué "les_deux" reste visible sous les deux filtres.
      const dureeOk = activeMode !== "Louer" || activeDuree === "Tous"
        || !v.rentalDurationType || v.rentalDurationType === "les_deux"
        || v.rentalDurationType === (activeDuree === "Courte" ? "courte" : "longue");
      // Un véhicule sans pays renseigné (créé avant cette fonctionnalité) reste
      // toujours visible, quel que soit le pays sélectionné.
      const countryOk = paysOk(v.country);
      const q = searchTerm.toLowerCase();
      const textOk = !q
        || (v.title || v.name || "").toLowerCase().includes(q)
        || (v.description || "").toLowerCase().includes(q)
        || (v.ville || v.city || "").toLowerCase().includes(q)
        || (v.adresse || "").toLowerCase().includes(q)
        || (v.marque || "").toLowerCase().includes(q)
        || nomDuPays(v.country).toLowerCase().includes(q);
      return modeOk && typeOk && etatOk && fuelOk && transOk && priceOk && dureeOk && countryOk && textOk;
    });

    // "Près de moi" : ne garder que les véhicules avec des coordonnées connues,
    // calculer la distance et trier par proximité — prioritaire sur le tri choisi.
    if (nearMeActive && userPos) {
      const localisee = (v) => v.coordonnees?.lat != null && v.coordonnees?.lng != null;
      const proches = list
        .filter(localisee)
        .map((v) => ({ ...v, distance: haversineKm(userPos.lat, userPos.lng, v.coordonnees.lat, v.coordonnees.lng) }))
        .sort((a, b) => a.distance - b.distance);
      // 402 annonces sur 458 n'ont pas de point GPS en production (2026-12-16),
      // mais toutes ont une ville : celles de la ville du visiteur suivent, avec
      // la mention « adresse exacte non indiquée ». Aucun point n'est inventé.
      const villeVisiteur = normaliserVille(userPos.city);
      const memeVille = villeVisiteur
        ? list.filter((v) => !localisee(v) && normaliserVille(v.ville) === villeVisiteur).map((v) => ({ ...v, villeSeule: true }))
        : [];
      return [...proches, ...memeVille];
    }

    // Prix dans la devise de chaque annonce (2026-12-03) : comparés au pivot USD.
    const prixTri = (v) => montantEnUSD(v, v.pricePerDay || v.priceForSale || 0, rateFromUSD) || 0;
    if (sortKey === "price_asc")  list = [...list].sort((a,b) => prixTri(a) - prixTri(b));
    if (sortKey === "price_desc") list = [...list].sort((a,b) => prixTri(b) - prixTri(a));
    if (sortKey === "newest")     list = [...list].sort((a,b) => new Date(b.createdAt||0) - new Date(a.createdAt||0));
    return list;
  }, [vehicles, ownerFilter, activeMode, activeType, activeEtat, activeDuree, fuelType, transmission, maxPrice, maxSalePrice, searchTerm, sortKey, isImportMode, isChauffeurMode, isOthersMode, paysOk, nomDuPays, nearMeActive, userPos, rateFromUSD, devisePays]);

  // Affichage par tranches (26/12/2026) : les 335 véhicules du Maroc étaient
  // tous rendus d'un coup — près de 100 000 px à faire défiler sur téléphone
  // et des centaines de photos. Filtres, recherche et tri portent toujours sur
  // la liste entière ; seul le rendu est découpé. Toute nouvelle liste
  // (filtre, tri, pays) repart de la première tranche.
  const [tranche, setTranche] = useState({ liste: filtered, n: PAR_TRANCHE });
  if (tranche.liste !== filtered) setTranche({ liste: filtered, n: PAR_TRANCHE });
  const nbAffiches = tranche.liste === filtered ? tranche.n : PAR_TRANCHE;
  const visibles = filtered.slice(0, nbAffiches);
  const restants = filtered.length - visibles.length;

  const isStandardMode = !isImportMode && !isChauffeurMode && !isOthersMode && !isPartsMode;

  const activeChips = isStandardMode ? [
    activeMode !== "Tout"   && { label: t(MODES.find((m) => m.key === activeMode)?.label || "catalogue.all"), clear: () => { setActiveMode("Tout"); setParam("mode",""); } },
    activeType !== "Tous"   && { label: t(TYPE_LABEL_KEYS[activeType] || "catalogue.filterAllShort"), clear: () => { setActiveType("Tous"); setParam("type",""); } },
    activeEtat !== "Tous"   && { label: t(ETAT_LABEL_KEYS[activeEtat] || "catalogue.filterAllShort"), clear: () => { setActiveEtat("Tous"); setParam("etat",""); } },
    activeMode === "Louer" && activeDuree !== "Tous" && { label: t(DUREE_LABEL_KEYS[activeDuree] || "catalogue.filterAllShort"), clear: () => { setActiveDuree("Tous"); setParam("duree",""); } },
    fuelType   !== "Tous"   && { label: t(FUEL_FILTER_LABEL_KEYS[fuelType] || "catalogue.filterAllShort"), clear: () => setFuelType("Tous") },
    transmission !== "Tous" && { label: t(TRANSMISSION_LABEL_KEYS[transmission] || "catalogue.filterAllShort"), clear: () => setTransmission("Tous") },
    activeMode === "Louer" && maxPrice != null && devisePays && { label: `≤ ${formatLiteral(maxPrice, devisePays)}`, clear: () => { setMaxPrice(null); setParam("prixMax", ""); } },
    activeMode === "Acheter" && maxSalePrice != null && devisePays && { label: `≤ ${formatLiteral(maxSalePrice, devisePays)}`, clear: () => { setMaxSalePrice(null); setParam("prixMax", ""); } },
    searchTerm              && { label: `"${searchTerm}"`,  clear: () => setSearchTerm("") },
  ].filter(Boolean) : [];

  return (
    <div className={styles.page}>

      {/* ══════════════════════════════
          HEADER
      ══════════════════════════════ */}
      <header className={styles.header}>
        <div className={styles.headerDeco1} />
        <div className={styles.headerDeco2} />

        <div className={styles.headerInner}>

          <div className={styles.headerRow}>
            <div>
              <span className={styles.headerTag}><Ico e={isImportMode ? "🌍" : isChauffeurMode ? "🧑‍✈️" : isOthersMode ? "🎈" : "🚗"} /> VIT AUTO</span>
              <h1 className={styles.headerTitle}>{t(isImportMode ? "catalogue.pageTitleImportExport" : isChauffeurMode ? "catalogue.pageTitleDrivers" : isOthersMode ? "catalogue.pageTitleActivities" : "catalogue.pageTitleDefault")}</h1>
            </div>
            <button
              type="button"
              className={`${styles.refreshBtn} ${refreshing ? styles.refreshSpinning : ""}`}
              onClick={handleRefresh}
              disabled={refreshing}
              title={t("catalogue.refreshTooltip")}
            >
              <span>↻</span>
            </button>
          </div>

          {/* Tabs mode */}
          <nav className={styles.modeTabs}>
            {MODES.map((m) => { const { key, label, Icone } = m; return (
              <button
                key={key}
                type="button"
                className={`${styles.modeTab} ${activeMode === key ? styles.modeTabActive : ""}`}
                onClick={() => {
                  setActiveMode(key);
                  setParam("mode", key === "Tout" ? "" : key);
                  setPage(1);
                }}
              >
                <Icone size={16} aria-hidden="true" />
                <span>{t(label)}</span>
              </button>
            ); })}
          </nav>

          {/* Barre de recherche */}
          <div className={styles.searchBar}>
            <span className={styles.searchIcon}><Ico e="🔍" /></span>
            <input
              type="search"
              value={isImportMode ? ieSearch : searchTerm}
              onChange={(e) => isImportMode ? setIeSearch(e.target.value) : setSearchTerm(e.target.value)}
              placeholder={t(isImportMode ? "catalogue.searchPlaceholderIe" : isChauffeurMode ? "catalogue.searchPlaceholderDriver" : isOthersMode ? "catalogue.searchPlaceholderActivity" : "catalogue.searchPlaceholderDefault")}
              className={styles.searchInput}
            />
            {(isImportMode ? ieSearch : searchTerm) && (
              <button type="button" className={styles.searchClear}
                onClick={() => isImportMode ? setIeSearch("") : setSearchTerm("")}>✕</button>
            )}
          </div>

          {/* Pills type véhicule (mode standard) ou pays source (mode IE) — masquées en mode Chauffeur */}
          {isImportMode ? (
            <>
              <div className={styles.typePillsRow}>
                {IE_SOURCE_ZONES.map((z) => (
                  <button key={z.key} type="button"
                    className={`${styles.typePill} ${ieSource === z.key ? styles.typePillActive : ""}`}
                    onClick={() => setIeSource(z.key)}>
                    <span>{t(z.label)}</span>
                  </button>
                ))}
              </div>
              {/* Bug réel corrigé (audit) : aucun filtre prix n'existait pour
                  Import/Export — échelle vente (milliers/dizaines de milliers
                  USD), converti depuis la devise propre de chaque annonce. */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: ".8rem", fontWeight: 700, color: "#0f1b3f" }}>{t("catalogue.ieMaxPriceLabel", { price: fmt(ieMaxPrice) })}</span>
                <input type="range" min="1000" max="200000" step="1000" value={ieMaxPrice}
                  onChange={(e) => setIeMaxPrice(Number(e.target.value))}
                  style={{ flex: 1, minWidth: 160, maxWidth: 320, accentColor: "#ff4d2d" }} />
              </div>
            </>
          ) : isPartsMode ? (
            <>
            <div className={styles.typePillsRow} role="group" aria-label={t("catalogue.partModeLabel")}>
              {[["Tous", "📦", "catalogue.partModeAll"], ["direct", "🏬", "catalogue.partModeStock"], ["import", "🌍", "catalogue.partModeImport"]].map(([mode, icone, cle]) => (
                <button key={mode} type="button" aria-pressed={partSaleMode === mode}
                  className={`${styles.typePill} ${partSaleMode === mode ? styles.typePillActive : ""}`}
                  onClick={() => { setPartSaleMode(mode); setParam("vente", mode === "Tous" ? "" : mode); }}>
                  <span><Ico e={icone} /></span>
                  <span>{t(cle)}</span>
                </button>
              ))}
            </div>
            <div className={styles.typePillsRow}>
              {PART_CATEGORY_PILLS.map((pc) => (
                <button key={pc} type="button"
                  className={`${styles.typePill} ${partCategoryFilter === pc ? styles.typePillActive : ""}`}
                  onClick={() => { setPartCategoryFilter(pc); setParam("partCategory", pc); }}>
                  <span>{pc === "Tous" ? "🔩" : (PART_CATEGORY_ICONS[pc] || "📦")}</span>
                  <span>{pc === "Tous" ? t("catalogue.filterAll") : libelleTraduit(t, "part", pc, PART_CATEGORY_LABELS)}</span>
                </button>
              ))}
            </div>
            </>
          ) : isOthersMode ? (
            <div className={styles.typePillsRow}>
              {ACTIVITY_TYPE_PILLS.map((at) => (
                <button key={at} type="button"
                  className={`${styles.typePill} ${activityTypeFilter === at ? styles.typePillActive : ""}`}
                  onClick={() => { setActivityTypeFilter(at); setParam("activityType", at); }}>
                  <span>{at === "Tous" ? "🎈" : (ACTIVITY_TYPE_ICONS[at] || "🎟️")}</span>
                  <span>{at === "Tous" ? t("catalogue.filterAll") : libelleTraduit(t, "activity", at, ACTIVITY_TYPE_LABELS)}</span>
                </button>
              ))}
            </div>
          ) : !isChauffeurMode ? (
            <div className={styles.typePillsRow}>
              {types.map((ty) => (
                <button key={ty} type="button"
                  className={`${styles.typePill} ${activeType === ty ? styles.typePillActive : ""}`}
                  onClick={() => { setActiveType(ty); setParam("type", ty); }}>
                  <span>{t(TYPE_LABEL_KEYS[ty] || "catalogue.filterAllShort")}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className={styles.headerWave}>
          <svg viewBox="0 0 1440 40" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0,40 C360,0 1080,0 1440,40 L1440,40 L0,40 Z" fill="#f5f7fb"/>
          </svg>
        </div>
      </header>

      {/* ══════════════════════════════
          CORPS
      ══════════════════════════════ */}
      <div className={styles.body}>

        {/* Barre résultats */}
        {/* Les 4 emplacements publicitaires configurables par l'admin
            (server/models/Ad.js) n'étaient rendus qu'à UN seul endroit —
            "featured_section", sur la page d'accueil. Une campagne créée sur
            "catalogue_top", "catalogue_mid" ou "sidebar" était enregistrée,
            marquée active, et n'apparaissait jamais nulle part : trois quarts
            du système publicitaire ne servaient à rien. AdBanner ne rend rien
            en l'absence de campagne active, donc aucun espace vide. */}
        <AdBanner position="catalogue_top" />

        {/* Un visiteur à qui l'on montre des annonces d'un autre pays sans le
            dire croit à une erreur. La phrase transforme un résultat
            déroutant en information utile. */}
        {repliMondial && (
          <p style={{
            margin: "0 auto 14px", maxWidth: 1180, padding: "10px 14px",
            background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10,
            color: "#1e40af", fontSize: ".88rem", lineHeight: 1.6,
          }}>
            {t("fen.cat.repli", { pays: nomDuPays(catalogCountry) || t("catalogue.yourCountry") })}
          </p>
        )}

        {repliInternationalDe && catalogCountry === COUNTRY_INTERNATIONAL && (
          <p className={styles.resultCount} role="status" style={{ margin: "0 0 10px", whiteSpace: "normal" }}>
            <Ico e="📍" /> {t("pays.repliInternational", { pays: WORLD_COUNTRIES.find((c) => c.code === repliInternationalDe)?.name || repliInternationalDe })}
          </p>
        )}
        <div className={styles.resultsBar}>
          <div className={styles.resultsLeft}>
            <span className={styles.resultCount}>
              {isImportMode
                ? t("catalogue.resultsCountIe", { n: ieListings.length })
                : isChauffeurMode
                ? t("catalogue.resultsCountDrivers", { n: chauffeursFiltered.length + voituresAvecChauffeur.length })
                : isOthersMode
                ? t("catalogue.resultsCountActivities", { n: activitiesFiltered.length })
                : isPartsMode
                ? t("catalogue.resultsCountParts", { n: partsFiltered.length })
                : catalogCountry && catalogCountry !== COUNTRY_INTERNATIONAL
                ? `${t("catalogue.resultsCountVehicles", { n: filtered.length })} · ${WORLD_COUNTRIES.find((c) => c.code === catalogCountry)?.name || catalogCountry}`
                : t("catalogue.resultsCountVehicles", { n: filtered.length })
              }
            </span>

            {geoError && isStandardMode && (
              <span className={styles.activeChip} role="alert" title={geoError}><Ico e="⚠" /> {geoError}</span>
            )}
            {/* « Près de moi » ne garde que les annonces géolocalisées : le dire,
                sinon la liste raccourcie se lit comme un bogue (2026-12-16). */}
            {nearMeActive && isStandardMode && (
              <span className={styles.activeChip} role="status">
                {t("catalogue.nearMeHint", { n: filtered.filter((v) => !v.villeSeule).length })}
                {filtered.some((v) => v.villeSeule) && ` · ${t("catalogue.nearMeCityHint", { n: filtered.filter((v) => v.villeSeule).length, ville: userPos?.city || "" })}`}
              </span>
            )}

            {isStandardMode && activeChips.map((chip, i) => (
              <button key={i} type="button" className={styles.activeChip} onClick={chip.clear}>
                {chip.label} <span>✕</span>
              </button>
            ))}

            {activeChips.length > 1 && (
              <button type="button" className={styles.clearAllBtn} onClick={resetFilters}>{t("catalogue.clearAll")}</button>
            )}

            {/* Alerte de recherche (lot 4, 2026-12-17 ; étape 2 : prix max dans
                la devise du pays, pièces, loisirs, chauffeurs). */}
            {["Louer", "Acheter", "Pieces", "Autres", "Chauffeur"].includes(activeMode) && (
              <BoutonAlerte criteres={{
                mode: activeMode,
                country: catalogCountry && catalogCountry !== COUNTRY_INTERNATIONAL ? catalogCountry : undefined,
                lieu: searchTerm.trim() || undefined,
                vehicleType: isStandardMode && activeType !== "Tous" ? activeType : undefined,
                etat: activeMode === "Acheter" && activeEtat !== "Tous" ? activeEtat : undefined,
                categorie: isPartsMode && partCategoryFilter !== "Tous" ? partCategoryFilter
                  : isOthersMode && activityTypeFilter !== "Tous" ? activityTypeFilter : undefined,
                prixMax: (activeMode === "Acheter" ? maxSalePrice : activeMode === "Louer" ? maxPrice : null) ?? undefined,
              }} />
            )}
          </div>

          <div className={styles.resultsRight}>
            <select
              className={styles.sortSelect}
              value={catalogCountry}
              onChange={(e) => setCatalogCountry(e.target.value)}
              title={t("catalogue.filterByCountryTooltip")}
            >
              <option value={COUNTRY_INTERNATIONAL}>{t("catalogue.allCountriesInternational")}</option>
              {COUNTRIES_CONFIG.map((c) => (
                <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
              ))}
              {/* L'inscription accepte les 249 pays ISO, mais seuls 28 ont une
                  configuration (devise, moyens de paiement, frais de
                  livraison). Un inscrit au Kenya ou au Brésil voyait donc son
                  pays absent de cette liste : le <select> n'affichait AUCUNE
                  valeur sélectionnée, alors même que le catalogue était bien
                  filtré sur ce pays — état illisible, et impossible d'y
                  revenir après en être sorti. On l'ajoute à la volée. */}
              {catalogCountry && catalogCountry !== COUNTRY_INTERNATIONAL
                && !COUNTRIES_CONFIG.some((c) => c.code === catalogCountry) && (
                  <option value={catalogCountry}>
                    {(WORLD_COUNTRIES.find((c) => c.code === catalogCountry)?.flag || "🌍")}{" "}
                    {WORLD_COUNTRIES.find((c) => c.code === catalogCountry)?.name || catalogCountry}
                  </option>
              )}
            </select>

            {/* Devise d'affichage, avec les filtres (exploitant, 2026-12-06) :
                elle n'avait pas sa place dans la barre de navigation. Choix
                volontaire du visiteur ; par défaut, la devise du pays. */}
            <CurrencySelector clair />

            {/* « Détecter » retiré (2026-11-29) : le pays est réglé
                automatiquement (Maroc d'abord, international sans partenaire
                local) ; le sélecteur et « Près de moi » suffisent. */}
            {isStandardMode && (
              <button
                type="button"
                className={`${styles.filterToggleBtn} ${styles.nearMeBtn}`}
                onClick={handleToggleNearMe}
                disabled={geoLoading}
                aria-pressed={nearMeActive}
                title={t(nearMeActive ? "catalogue.disableNearMeTooltip" : "catalogue.enableNearMeTooltip")}
              >
                {geoLoading ? t("catalogue.locating") : nearMeActive ? t("catalogue.nearMeActive") : t("catalogue.nearMeInactive")}
              </button>
            )}

            {isStandardMode && (
              <button type="button" className={styles.filterToggleBtn} onClick={() => setFilterOpen(true)}>
                {t("catalogue.filtersButton")}
                {activeChips.length > 0 && <span className={styles.filterBadge}>{activeChips.length}</span>}
              </button>
            )}

            {!isChauffeurMode && (
              <select
                className={styles.sortSelect}
                value={isImportMode ? ieSortKey : sortKey}
                onChange={(e) => isImportMode ? setIeSortKey(e.target.value) : setSortKey(e.target.value)}
              >
                {(isImportMode ? IE_SORT : SORT_OPTIONS).map(o => (
                  <option key={o.key} value={o.key}>{t(o.label)}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Drawer mobile (mode standard uniquement) */}
        {isStandardMode && filterOpen && (
          <>
            <div className={styles.overlay} onClick={() => setFilterOpen(false)} />
            <div className={styles.drawer}>
              <div className={styles.drawerHandle} />
              <div className={styles.drawerHead}>
                <h3>{t("catalogue.filtersDrawerTitle")}</h3>
                <button className={styles.drawerClose} onClick={() => setFilterOpen(false)}>✕</button>
              </div>
              <DrawerFilters
                curseurPrix={curseurPrix}
                activeEtat={activeEtat} setActiveEtat={(v) => { setActiveEtat(v); setParam("etat", v); }}
                fuelType={fuelType} setFuelType={setFuelType}
                transmission={transmission} setTransmission={setTransmission}
                fuels={fuels} etats={etats} transmissions={transmissions}
              />
              <button className={styles.resetBtn} onClick={() => { resetFilters(); setFilterOpen(false); }}>
                {t("catalogue.resetButton")}
              </button>
            </div>
          </>
        )}

        {/* ── MODE STANDARD ── */}
        {isStandardMode && (
          <div className={styles.layout}>
            <aside className={styles.sidebar}>
              <div className={styles.sidebarInner}>
                {/* Prix max dans la devise du pays (2026-12-17) : seulement en
                    Louer / Acheter (comparer un prix/jour à un prix de vente
                    n'a pas de sens), et seulement s'il existe des annonces
                    comparables. Bornes tirées des annonces : le défaut (tout à
                    droite) ne masque rien. */}
                {curseurPrix && (
                  <div className={styles.sidebarSection}>
                    <h4 className={styles.sidebarTitle}>{t(curseurPrix.titre)}</h4>
                    <div className={styles.priceRange}>
                      <span className={styles.priceLabel}>{curseurPrix.libelle}</span>
                      <input type="range" min={curseurPrix.pas} max={curseurPrix.max} step={curseurPrix.pas}
                        value={curseurPrix.valeur} onChange={(e) => curseurPrix.changer(Number(e.target.value))}
                        aria-label={t(curseurPrix.titre)}
                        className={styles.rangeInput} />
                      <div className={styles.rangeLimits}>
                        <span>{formatLiteral(curseurPrix.pas, devisePays)}</span>
                        <span>{formatLiteral(curseurPrix.max, devisePays)}</span>
                      </div>
                    </div>
                  </div>
                )}
                <div className={styles.sidebarSection}>
                  <h4 className={styles.sidebarTitle}>{t("catalogue.stateFilterTitle")}</h4>
                  <div className={styles.pillGroup}>
                    {etats.map((e) => (
                      <button key={e} type="button"
                        className={`${styles.filterPill} ${activeEtat === e ? styles.filterPillActive : ""}`}
                        onClick={() => { setActiveEtat(e); setParam("etat", e); }}>{t(ETAT_LABEL_KEYS[e] || "catalogue.filterAllShort")}</button>
                    ))}
                  </div>
                </div>
                {activeMode === "Louer" && (
                  <div className={styles.sidebarSection}>
                    <h4 className={styles.sidebarTitle}>{t("catalogue.durationFilterTitle")}</h4>
                    <div className={styles.pillGroup}>
                      {["Tous", "Courte", "Longue"].map((d) => (
                        <button key={d} type="button"
                          className={`${styles.filterPill} ${activeDuree === d ? styles.filterPillActive : ""}`}
                          onClick={() => { setActiveDuree(d); setParam("duree", d); }}>{t(DUREE_LABEL_KEYS[d] || "catalogue.filterAllShort")}</button>
                      ))}
                    </div>
                  </div>
                )}
                <div className={styles.sidebarSection}>
                  <h4 className={styles.sidebarTitle}>{t("catalogue.fuelFilterTitle")}</h4>
                  <div className={styles.pillGroup}>
                    {fuels.map((f) => (
                      <button key={f} type="button"
                        className={`${styles.filterPill} ${fuelType === f ? styles.filterPillActive : ""}`}
                        onClick={() => setFuelType(f)}>{t(FUEL_FILTER_LABEL_KEYS[f] || "catalogue.filterAllShort")}</button>
                    ))}
                  </div>
                </div>
                <div className={styles.sidebarSection}>
                  <h4 className={styles.sidebarTitle}>{t("catalogue.transmissionFilterTitle")}</h4>
                  <div className={styles.pillGroup}>
                    {transmissions.map((tr) => (
                      <button key={tr} type="button"
                        className={`${styles.filterPill} ${transmission === tr ? styles.filterPillActive : ""}`}
                        onClick={() => setTransmission(tr)}>{t(TRANSMISSION_LABEL_KEYS[tr] || "catalogue.filterAllShort")}</button>
                    ))}
                  </div>
                </div>
                {activeChips.length > 0 && (
                  <button className={styles.resetBtn} onClick={resetFilters}>{t("catalogue.resetFiltersButton")}</button>
                )}
                {/* Quatrième et dernier emplacement configurable — voir le
                    commentaire sur "catalogue_top" plus haut. */}
                <AdBanner position="sidebar" />
              </div>
            </aside>

            <main className={styles.grid}>
              {vehiclesLoading && vehicles.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => <div key={i} className={styles.ieSkeleton} />)
              ) : filtered.length === 0 ? (
                <div className={styles.empty}>
                  <div className={styles.emptyIcon}><Ico e="🔍" /></div>
                  {/* Le pays est le filtre le plus souvent responsable d'un
                      catalogue vide, et le SEUL que `resetFilters` ne touche
                      pas — volontairement : ouvrir sur le pays du visiteur est
                      le bon défaut. Mais il faut alors une sortie explicite,
                      sans quoi le visiteur réinitialise les filtres, revoit la
                      même page vide, et s'en va. */}
                  {/* « Aucune annonce dans votre pays » seulement si le pays
                      n'en a VRAIMENT aucune (2026-12-09) : un filtre sans
                      résultat (catégorie, état, recherche) affichait ce
                      message au Maroc, avec ses 330 annonces, et poussait le
                      visiteur vers l'international. */}
                  {catalogCountry && catalogCountry !== COUNTRY_INTERNATIONAL
                    && !vehicles.some((v) => v.country === catalogCountry) ? (
                    <>
                      <h3>{t("catalogue.emptyCountryTitle")}</h3>
                      <p>{t("catalogue.emptyCountryDesc")}</p>
                      <button className={styles.emptyReset} onClick={() => { setCatalogCountry(COUNTRY_INTERNATIONAL); setPage(1); }}>
                        {t("catalogue.emptyCountryCta")}
                      </button>
                    </>
                  ) : (
                    <>
                      <h3>{t("catalogue.noVehiclesFoundTitle")}</h3>
                      <p>{t("catalogue.noVehiclesFoundDesc")}</p>
                      <button className={styles.emptyReset} onClick={resetFilters}>{t("catalogue.viewAllVehicles")}</button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  {visibles.map((car, i) => (
                    <Fragment key={car._id || car.id}>
                      <VehicleCard car={car} enLigneMobile />
                      {/* Insérée une seule fois, à mi-tranche, et seulement si la
                          liste est assez longue pour que ce ne soit pas une
                          coupure arbitraire près du premier résultat. */}
                      {visibles.length >= 8 && i === Math.floor(Math.min(visibles.length, PAR_TRANCHE) / 2) - 1 && (
                        <AdBanner position="catalogue_mid" />
                      )}
                    </Fragment>
                  ))}
                  {restants > 0 && (
                    <div className={styles.voirPlus}>
                      <span>{t("catalogue.shownOf", { n: visibles.length, total: filtered.length })}</span>
                      <button type="button" className={styles.emptyReset} onClick={() => setTranche({ liste: filtered, n: nbAffiches + PAR_TRANCHE })}>
                        {t("catalogue.showMore", { n: Math.min(restants, PAR_TRANCHE) })}
                      </button>
                    </div>
                  )}
                </>
              )}
            </main>
          </div>
        )}

        {/* Liens vers les pages « location par ville » : seulement là où l'on cherche
            une location (modes Location et Tous), pas en Achat ni en Pièces. */}
        {(activeMode === "Louer" || activeMode === "Tout") && villesDesservies.length > 0 && (
          <section style={{ margin: "28px auto 0", maxWidth: 1180, padding: "18px 1.25rem 0", borderTop: "1.5px solid #e2e8f0" }}>
            <h2 style={{ fontSize: ".95rem", color: "#0f1b3f", margin: "0 0 10px" }}>{t("cat.rentByCity")}</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {villesDesservies.map((c) => (
                <Link key={c.slug} to={`/location-voiture/${c.slug}`}
                  style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 .75rem", borderRadius: 999, background: "#fff", border: "1px solid #dbe2ef", color: "#1a3a6e", fontSize: ".8rem", fontWeight: 600, textDecoration: "none" }}>
                  {c.nom} ({c.n})
                </Link>
              ))}
            </div>
          </section>
        )}

        {isOthersMode && villesActivites.length > 0 && (
          <section style={{ margin: "28px auto 0", maxWidth: 1180, padding: "18px 1.25rem 0", borderTop: "1.5px solid #e2e8f0" }}>
            <h2 style={{ fontSize: ".95rem", color: "#0f1b3f", margin: "0 0 10px" }}>{t("catalogue.leisureByCity")}</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {villesActivites.map((c) => (
                <Link key={c.slug} to={`/activites/${c.slug}`}
                  style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 .75rem", borderRadius: 999, background: "#fff", border: "1px solid #dbe2ef", color: "#1a3a6e", fontSize: ".8rem", fontWeight: 600, textDecoration: "none" }}>
                  {c.nom} ({c.n})
                </Link>
              ))}
            </div>
          </section>
        )}
        {isPartsMode && marquesPieces.length > 0 && (
          <section style={{ margin: "28px auto 0", maxWidth: 1180, padding: "18px 1.25rem 0", borderTop: "1.5px solid #e2e8f0" }}>
            <h2 style={{ fontSize: ".95rem", color: "#0f1b3f", margin: "0 0 10px" }}>{t("catalogue.partsByBrand")}</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {marquesPieces.map((c) => (
                <Link key={c.slug} to={`/pieces-detachees/${c.slug}`}
                  style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 .75rem", borderRadius: 999, background: "#fff", border: "1px solid #dbe2ef", color: "#1a3a6e", fontSize: ".8rem", fontWeight: 600, textDecoration: "none" }}>
                  {c.nom} ({c.n})
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* ── MODE CHAUFFEUR ── */}
        {isChauffeurMode && (
          <div className={styles.ieSection}>
            {chauffeursFiltered.length === 0 && voituresAvecChauffeur.length === 0 ? (
              <div className={styles.ieEmpty}>
                <span style={{ fontSize: "3rem" }}><Ico e="🧑‍✈️" /></span>
                <h3>{searchTerm ? t("catalogue.noDriverSearchResults") : t("catalogue.noDriversAvailable")}</h3>
                <p>{searchTerm ? t("catalogue.tryAnotherTerm") : t("catalogue.driversComingSoon")}</p>
                {searchTerm && (
                  <button className={styles.ieEmptyBtn} onClick={() => setSearchTerm("")}>{t("catalogue.clearSearch")}</button>
                )}
              </div>
            ) : (
              <>
                {chauffeursFiltered.length > 0 && (
                  <GrilleAvecRecommandes liste={chauffeursFiltered} titre={t("mea.chauffeursRecommandes")} classe={styles.ieGrid}
                    regrouper={sortKey === "default"} rendu={(d) => <DriverCard key={d._id} d={d} />} />
                )}
                {voituresAvecChauffeur.length > 0 && (
                  <section aria-labelledby="titre-voitures-chauffeur" style={{ marginTop: chauffeursFiltered.length ? "2rem" : 0 }}>
                    <h2 id="titre-voitures-chauffeur" style={{ fontSize: "1.15rem", margin: "0 0 .25rem" }}>{t("catalogue.carsWithDriverTitle")}</h2>
                    <p style={{ margin: "0 0 1rem", color: "var(--text-muted, #64748b)" }}>{t("catalogue.carsWithDriverDesc")}</p>
                    <div className={styles.grid}>
                      {voituresAvecChauffeur.map((car) => <VehicleCard key={car._id || car.id} car={car} enLigneMobile />)}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}

        {/* ── MODE IMPORT/EXPORT ── */}
        {isImportMode && (
          <div className={styles.ieSection}>

            {/* Bannière informative */}
            <div className={styles.ieBanner}>
              <div className={styles.ieBannerText}>
                <strong>{t("catalogue.ieBannerTitle")}</strong>
                <p>{t("catalogue.ieBannerDesc")}</p>
              </div>
              <div className={styles.ieBannerActions}>
                <Link to="/import-export/listings" className={styles.ieBannerBtn}>
                  {t("catalogue.viewAllIeListings")}
                </Link>
                <Link to="/import-export" className={styles.ieBannerBtnGhost}>
                  {t("catalogue.learnMore")}
                </Link>
              </div>
            </div>

            {/* Grille annonces IE */}
            {ieLoading ? (
              <div className={styles.ieGrid}>
                {[...Array(6)].map((_, i) => (
                  <div key={i} className={styles.ieSkeleton} />
                ))}
              </div>
            ) : ieListings.length === 0 ? (
              <div className={styles.ieEmpty}>
                <span style={{ fontSize: "3rem" }}><Ico e="🌍" /></span>
                <h3>{ieSearch || ieSource ? t("catalogue.noFilterResults") : t("catalogue.noIeListingsAvailable")}</h3>
                <p>{ieSearch || ieSource ? t("catalogue.tryAnotherFilter") : t("catalogue.ieListingsComingSoon")}</p>
                {(ieSearch || ieSource) && (
                  <button className={styles.ieEmptyBtn} onClick={() => { setIeSearch(""); setIeSource(""); }}>
                    {t("catalogue.clearFilters")}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className={styles.ieGrid}>
                  {ieListings.map((l) => <IECard key={l._id} l={l} />)}
                </div>
                {ieTotal > 24 && (
                  <div className={styles.ieMore}>
                    <Link to="/import-export/listings" className={styles.ieMoreLink}>
                      {t("catalogue.viewAllNIeListings", { n: ieTotal })}
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── MODE OTHERS (activités culturelles/loisir) ── */}
        {isOthersMode && (
          <div className={styles.ieSection}>
            <div className={styles.ieBanner}>
              <div className={styles.ieBannerText}>
                <strong>{t("catalogue.activitiesBannerTitle")}</strong>
                <p>{t("catalogue.activitiesBannerDesc")}</p>
              </div>
            </div>

            {activitiesFiltered.length === 0 ? (
              <div className={styles.ieEmpty}>
                <span style={{ fontSize: "3rem" }}><Ico e="🎈" /></span>
                <h3>{searchTerm || activityTypeFilter !== "Tous" ? t("catalogue.noFilterResults") : t("catalogue.noActivitiesAvailable")}</h3>
                <p>{searchTerm || activityTypeFilter !== "Tous" ? t("catalogue.tryAnotherFilter") : t("catalogue.activitiesComingSoon")}</p>
                {(searchTerm || activityTypeFilter !== "Tous") && (
                  <button className={styles.ieEmptyBtn} onClick={() => { setSearchTerm(""); setActivityTypeFilter("Tous"); setParam("activityType", ""); }}>
                    {t("catalogue.clearFilters")}
                  </button>
                )}
              </div>
            ) : (
              <GrilleAvecRecommandes liste={activitiesFiltered} titre={t("mea.une")} classe={styles.ieGrid}
                regrouper={sortKey === "default"} rendu={(a) => <ActivityCard key={a._id} a={a} />} />
            )}
          </div>
        )}

        {/* ── MODE PIÈCES DÉTACHÉES ── */}
        {isPartsMode && (
          <div className={styles.ieSection}>
            <div className={styles.ieBanner}>
              <div className={styles.ieBannerText}>
                <strong>{t("catalogue.partsBannerTitle")}</strong>
                <p>{t("catalogue.partsBannerDesc")}</p>
              </div>
            </div>

            {partsFiltered.length === 0 ? (
              <div className={styles.ieEmpty}>
                <span style={{ fontSize: "3rem" }}><Ico e="🔩" /></span>
                <h3>{searchTerm || partCategoryFilter !== "Tous" || partSaleMode !== "Tous" ? t("catalogue.noFilterResults") : t("catalogue.noPartsAvailable")}</h3>
                <p>{searchTerm || partCategoryFilter !== "Tous" || partSaleMode !== "Tous" ? t("catalogue.tryAnotherFilter") : t("catalogue.partsComingSoon")}</p>
                {(searchTerm || partCategoryFilter !== "Tous" || partSaleMode !== "Tous") && (
                  <button className={styles.ieEmptyBtn} onClick={() => { setSearchTerm(""); setPartCategoryFilter("Tous"); setParam("partCategory", ""); setPartSaleMode("Tous"); setParam("vente", ""); }}>
                    {t("catalogue.clearFilters")}
                  </button>
                )}
              </div>
            ) : (
              <GrilleAvecRecommandes liste={partsFiltered} titre={t("mea.piecesALaUne")} classe={styles.ieGrid}
                regrouper={sortKey === "default"} rendu={(p) => <PartCard key={p._id} p={p} />} />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ── Composant filtres drawer mobile ── */
function DrawerFilters({ curseurPrix, activeEtat, setActiveEtat, fuelType, setFuelType,
  transmission, setTransmission, fuels, etats, transmissions }) {
  const { t } = useI18n();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, marginBottom: 16 }}>
      {curseurPrix && (
        <div>
          <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: "0.82rem", color: "#0f1b3f" }}>{t(curseurPrix.titre === "catalogue.maxSalePriceTitle" ? "catalogue.drawerMaxSalePrice" : "catalogue.drawerMaxPricePerDay", { price: curseurPrix.libelle })}</p>
          <input type="range" min={curseurPrix.pas} max={curseurPrix.max} step={curseurPrix.pas} value={curseurPrix.valeur}
            onChange={(e) => curseurPrix.changer(Number(e.target.value))}
            aria-label={t(curseurPrix.titre)}
            style={{ width: "100%", accentColor: "#ff4d2d" }} />
        </div>
      )}
      {[
        { title: t("catalogue.stateFilterTitle"),        opts: etats,         val: activeEtat,   set: setActiveEtat,   labelKeys: ETAT_LABEL_KEYS },
        { title: t("catalogue.fuelFilterTitle"),         opts: fuels,         val: fuelType,     set: setFuelType,     labelKeys: FUEL_FILTER_LABEL_KEYS },
        { title: t("catalogue.transmissionFilterTitle"), opts: transmissions, val: transmission, set: setTransmission, labelKeys: TRANSMISSION_LABEL_KEYS },
      ].map(({ title, opts, val, set, labelKeys }) => (
        <div key={title}>
          <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: "0.82rem", color: "#0f1b3f" }}>{title}</p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {opts.map((o) => (
              <button key={o} type="button" onClick={() => set(o)}
                style={{ padding: "6px 14px", borderRadius: 999, border: `1.5px solid ${val === o ? "#ff4d2d" : "#e2e8f0"}`,
                  background: val === o ? "#ff4d2d" : "#fff", color: val === o ? "#fff" : "#374151",
                  fontWeight: 600, fontSize: "0.82rem", cursor: "pointer", fontFamily: "inherit" }}>
                {t(labelKeys[o] || "catalogue.filterAllShort")}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default Catalogue;
