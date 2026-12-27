import Ico from "../components/Icone/Ico";
import { resumeOffreFinancement } from "../utils/ficheLeasing";
import { CLE_BOITE, CLE_CARBURANT, CLE_ETAT, libelleVehicule } from "../utils/libellesVehicule";
import { CalendarDays, CircleDot, Cog, Fuel, Gauge, Palette, Snowflake, Sparkles, Tag, Users } from "lucide-react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import ReportButton from "../components/ReportButton/ReportButton";
import PriceTag from "../components/PriceTag/PriceTag";
import { optimizedImageUrl } from "../utils/imageOptim";
import { getCustomerServiceContact } from "../utils/customerServiceContact";
import { resolveImportOrigin } from "../constants/importOrigins";
import TestDriveRequestModal from "../components/TestDriveRequest/TestDriveRequestModal";
import styles from "./VehicleDetails.module.css";
import { getDisplayRule } from "../utils/promotion";
import { annonceEnUSD, deviseDesPrix, montantEnUSD } from "../utils/prixAnnonce";
import { lienPublicCourant } from "../utils/origineApi.js";
import { BandeauDemo } from "../components/BadgeDemo/BadgeDemo";
import BadgeDelaiReponse from "../components/BadgeDelaiReponse/BadgeDelaiReponse";
import { libellePolitiqueCarburant } from "../constants/ficheLocation";
import { lieuAffiche } from "../utils/lieuAffiche";
import { lignesBonASavoir, libelleAnnulation } from "../utils/bonASavoir";

const fmtInspDate = (d) => d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }) : null;
// Les notes d'inspection passent par t() : clé insp.<note> (excellent, bon,
// moyen, mauvais, na). Seules les COULEURS restent dans une table ici.
const RATING_COLOR = { excellent: "#10b981", bon: "#3b82f6", moyen: "#f59e0b", mauvais: "#ef4444", na: "#94a3b8" };

// ── Rapport d'inspection ─────────────────────────────────────────────────
// Même composant que IEListingDetail.jsx's InspectionSection, sur le nouvel
// endpoint /api/vehicles/:id/inspection-report (généralisation d'
// InspectionReport au-delà des annonces Import/Export).
function InspectionSection({ vehicleId }) {
  const { t } = useI18n();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch(`/api/vehicles/${vehicleId}/inspection-report`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { setReport(d?.report || null); setLoading(false); })
      .catch(() => setLoading(false));
  }, [vehicleId]);

  if (loading || !report) return null; // pas de rapport = section masquée (pas de bruit sur la fiche véhicule)

  const components = [
    { key: "engine",       cle: "insp.engine",     icon: "⚙️" },
    { key: "transmission", cle: "fiche.gearbox", icon: "🔧" },
    { key: "suspension",   cle: "insp.suspension", icon: "🛞" },
    { key: "brakes",       cle: "insp.brakes",     icon: "🛑" },
    { key: "tires",        cle: "insp.tires",      icon: "⬛" },
    { key: "bodywork",     cle: "insp.bodywork",   icon: "🚗" },
    { key: "interior",     cle: "fiche.interior", icon: "🪑" },
    { key: "electronics",  cle: "fiche.electronics", icon: "💡" },
    { key: "battery",      cle: "insp.battery",    icon: "🔋" },
  ];

  return (
    <div className={styles.card}>
      <div className={styles.inspSectionHeader}>
        <span><Ico e="🔍" /></span><h3 className={styles.cardTitle}>{t("insp.title")}</h3>
        <div className={styles.overallBadge} style={{ background: RATING_COLOR[report.overallRating] + "22", color: RATING_COLOR[report.overallRating] }}>
          {t(`insp.${report.overallRating}`)}
        </div>
      </div>

      <div className={styles.inspMeta}>
        {report.inspectorName && <span><Ico e="👤" /> {report.inspectorName}</span>}
        {report.inspectionDate && <span><Ico e="📅" /> {fmtInspDate(report.inspectionDate)}</span>}
        {report.inspectionLocation && <span><Ico e="📍" /> {report.inspectionLocation}</span>}
      </div>

      <div className={styles.inspGrid}>
        {components.map(({ key, cle, icon }) => {
          const comp = report[key];
          if (!comp || comp.rating === "na") return null;
          return (
            <div key={key} className={styles.inspItem}>
              <span className={styles.inspIcon}><Ico e={icon} /></span>
              <div>
                <p className={styles.inspLabel}>{t(cle)}</p>
                <span className={styles.inspRating} style={{ color: RATING_COLOR[comp.rating] }}>
                  {t(`insp.${comp.rating}`)}
                </span>
                {comp.notes && <p className={styles.inspNotes}>{comp.notes}</p>}
              </div>
            </div>
          );
        })}
      </div>

      {report.overallNotes && (
        <div className={styles.overallNotes}>
          <strong>{t("fiche.generalNotes")}</strong>
          <p>{report.overallNotes}</p>
        </div>
      )}

      {report.defects?.length > 0 && (
        <div className={styles.defects}>
          <button className={styles.defectsToggle} onClick={() => setOpen((o) => !o)}>
            <Ico e="⚠" /> {t(report.defects.length === 1 ? "fiche.defectsOne" : "fiche.defectsMany", { n: report.defects.length })} {open ? "▲" : "▼"}
          </button>
          {open && (
            <div className={styles.defectsList}>
              {report.defects.map((d, i) => (
                <div key={i} className={styles.defectItem}>
                  <span className={styles.defectSeverity} data-severity={d.severity}>
                    {d.severity === "majeur" ? "🔴" : d.severity === "modere" ? "🟡" : "🟢"} {d.severity}
                  </span>
                  <p>{d.description}</p>
                  {d.photo && <img src={d.photo} alt={t("fiche.default")} className={styles.defectPhoto} loading="lazy" decoding="async" />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {report.photos?.length > 0 && (
        <div className={styles.inspPhotos}>
          {report.photos.map((src, i) => (
            <img key={i} src={src} alt={`Inspection ${i + 1}`} loading="lazy" decoding="async" />
          ))}
        </div>
      )}
    </div>
  );
}

function LeasingCard({ leasing, fmt, t }) {
  const totalEstime = (leasing.apportInitial || 0) + (leasing.mensualite || 0) * (leasing.duree || 36);
  return (
    <div className={styles.leasingCard}>
      <div className={styles.leasingHeader}>
        <span className={styles.leasingBadge}>{t("vd.leasing.badge")}</span>
        <span className={styles.leasingTitle}>{t("vd.leasing.subtitle")}</span>
      </div>
      <div className={styles.leasingGrid}>
        <div className={styles.leasingItem}>
          <span>{t("vd.leasing.deposit")}</span>
          <strong>{fmt(leasing.apportInitial || 0)}</strong>
        </div>
        <div className={styles.leasingItem}>
          <span>{t("vd.leasing.monthly")}</span>
          <strong className={styles.leasingHighlight}>{fmt(leasing.mensualite)} / {t("vd.leasing.months")}</strong>
        </div>
        <div className={styles.leasingItem}>
          <span>{t("vd.leasing.duration")}</span>
          <strong>{leasing.duree} {t("vd.leasing.months")}</strong>
        </div>
        <div className={styles.leasingItem}>
          <span>{t("vd.leasing.rate")}</span>
          <strong>{leasing.tauxInteret || 0} {t("fiche.percentPerYear")}</strong>
        </div>
      </div>
      {leasing.description && (
        <p className={styles.leasingDesc}>{leasing.description}</p>
      )}
      <BonASavoirFinancement lignes={resumeOffreFinancement(leasing, "leasing", fmt)} testId="bon-a-savoir-leasing" />
      <div className={styles.leasingTotal}>
        <span>{t("vd.leasing.total")} {leasing.duree} {t("vd.leasing.months")}</span>
        <strong>{fmt(totalEstime)}</strong>
      </div>
    </div>
  );
}

// « Bon à savoir » de l'offre (2026-12-13) : organisme, frais de dossier,
// option d'achat, kilométrage, et la mention « sous réserve d'acceptation ».
function BonASavoirFinancement({ lignes, testId }) {
  if (!lignes.length) return null;
  return (
    <ul data-testid={testId} className={styles.leasingDesc} style={{ margin: "8px 0", paddingLeft: 18 }}>
      {lignes.map((l) => <li key={l}>{l}</li>)}
    </ul>
  );
}

function ReviewsSection({ vehicleId, t }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!vehicleId) return;
    setLoading(true);
    fetch(`/api/reviews?targetType=vehicle&targetId=${vehicleId}`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => setReviews(data?.reviews || []))
      .catch(() => setReviews([]))
      .finally(() => setLoading(false));
  }, [vehicleId]);

  if (loading) return null;

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>{t("vd.reviews") || "Avis"} {reviews.length > 0 && `(${reviews.length})`}</h3>
      {reviews.length === 0 ? (
        <p className={styles.reviewsEmpty}>{t("vd.noReviews")}</p>
      ) : (
        <div className={styles.reviewsList}>
          {reviews.map((rv) => (
            <div key={rv._id} className={styles.reviewItem}>
              <div className={styles.reviewItemHead}>
                <span className={styles.reviewAuthor}>
                  {rv.reviewer?.firstName ? `${rv.reviewer.firstName} ${(rv.reviewer.lastName || "").charAt(0)}.` : t("fiche.anonymousClient")}
                </span>
                <span className={styles.reviewStars}>{"★".repeat(rv.note)}{"☆".repeat(5 - rv.note)}</span>
                <span className={styles.reviewDate}>{new Date(rv.createdAt).toLocaleDateString("fr-FR")}</span>
              </div>
              {rv.commentaire && <p className={styles.reviewComment}>{rv.commentaire}</p>}
              <ReportButton targetType="review" targetId={rv._id} compact />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Miroir de LeasingCard pour le Crédit classique — mêmes champs financiers
// (Vehicle.credit). Les textes sont passés par t() : ils étaient en dur, ce
// qui affichait « Financement bancaire — propriété immédiate » en français au
// milieu d'une fiche servie en arabe ou en chinois.
function CreditCard({ credit, fmt }) {
  const { t } = useI18n();
  const totalEstime = (credit.apportInitial || 0) + (credit.mensualite || 0) * (credit.duree || 36);
  return (
    <div className={styles.leasingCard}>
      <div className={styles.leasingHeader}>
        <span className={styles.leasingBadge}>{t("fiche.classicCredit")}</span>
        <span className={styles.leasingTitle}>{t("fiche.classicCreditDesc")}</span>
      </div>
      <div className={styles.leasingGrid}>
        <div className={styles.leasingItem}>
          <span>{t("vd.leasing.deposit")}</span>
          <strong>{fmt(credit.apportInitial || 0)}</strong>
        </div>
        <div className={styles.leasingItem}>
          <span>{t("fiche.monthly")}</span>
          <strong className={styles.leasingHighlight}>{fmt(credit.mensualite)} / {t("vd.leasing.months")}</strong>
        </div>
        <div className={styles.leasingItem}>
          <span>{t("fiche.duration")}</span>
          <strong>{credit.duree} {t("vd.leasing.months")}</strong>
        </div>
        <div className={styles.leasingItem}>
          <span>{t("vd.leasing.rate")}</span>
          <strong>{credit.tauxInteret || 0} {t("fiche.percentPerYear")}</strong>
        </div>
      </div>
      {credit.description && (
        <p className={styles.leasingDesc}>{credit.description}</p>
      )}
      <BonASavoirFinancement lignes={resumeOffreFinancement(credit, "credit", fmt)} testId="bon-a-savoir-credit" />
      <div className={styles.leasingTotal}>
        <span>{t("vd.leasing.total")} {credit.duree} {t("vd.leasing.months")}</span>
        <strong>{fmt(totalEstime)}</strong>
      </div>
    </div>
  );
}

// Icônes vectorielles (refonte 2026-12-01, à la place des émojis).
const SPEC_ICONS = {
  carburant:    Fuel,
  transmission: Cog,
  seats:        Users,
  annee:        CalendarDays,
  kilometrage:  Gauge,
  couleur:      Palette,
  etat:         Sparkles,
};

export default function VehicleDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const vehiclesCtx = useVehicles();
  const { fmt, countryCode, rateFromUSD } = useCurrency();
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const { addItem, isInCart } = useCart();
  const { success, error: toastError } = useToast();

  // Recherche dans le contexte d'abord, puis fallback API
  const getFromCtx = vehiclesCtx.getItemById || ((vid) =>
    vehiclesCtx.vehicles?.find((v) => String(v.id) === String(vid) || v._id === String(vid))
  );
  const [vehicleFromApi, setVehicleFromApi] = useState(null);
  const [apiLoading, setApiLoading]         = useState(false);
  // Fiche location complète (2026-12-12) : « Bon à savoir » et règle
  // d'annulation applicable, calculés par le serveur (mêmes libellés partout).
  const [extrasLocation, setExtrasLocation] = useState(null);
  const [notFound, setNotFound]             = useState(false);

  const vehicleInCtx = getFromCtx(id);
  const vehicle = vehicleInCtx || vehicleFromApi;

  // Véhicule déjà dans le catalogue chargé : la fiche détaillée n'a pas été
  // lue, on va chercher seulement ce que le catalogue ne porte pas.
  const enCatalogue = !!vehicleInCtx;
  useEffect(() => {
    if (!id || !enCatalogue) return;
    let annule = false;
    fetch(`/api/vehicles/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (!annule && data) setExtrasLocation({ bonASavoir: data.bonASavoir || [], bonASavoirDetail: data.bonASavoirDetail || null, annulation: data.annulation || null, essaiCreneaux: data.essaiCreneaux || null, delaiReponse: data.delaiReponse || null }); })
      .catch(() => {});
    return () => { annule = true; };
  }, [id, enCatalogue]);

  // Fallback API : si le véhicule n'est pas dans le contexte, on le charge directement
  useEffect(() => {
    if (vehicleInCtx || apiLoading || vehicleFromApi) return;
    if (!id) return;
    setApiLoading(true);
    fetch(`/api/vehicles/${id}`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data) setExtrasLocation({ bonASavoir: data.bonASavoir || [], bonASavoirDetail: data.bonASavoirDetail || null, annulation: data.annulation || null, essaiCreneaux: data.essaiCreneaux || null, delaiReponse: data.delaiReponse || null });
        if (data?.vehicle) {
          // Normaliser le véhicule reçu (même format que le contexte)
          const v = data.vehicle;
          setVehicleFromApi({
            ...v,
            id:       v._id?.toString() || v.id,
            name:     v.title || `${v.marque || ""} ${v.modele || ""}`.trim() || "Véhicule",
            image:    (Array.isArray(v.images) && v.images[0]) || v.image || null,
            mode:     v.type === "vente" ? "Acheter" : "Louer",
            buyPrice: v.priceForSale,
            leasing:  v.leasing || null,
            // getVehicleById peuple `business` en objet ({companyName, isConcessionnaire})
            // — jamais aplati ici jusqu'ici, donc le badge "Concessionnaire" ne
            // s'affichait jamais réellement. Bug réel trouvé en audit (2026-07).
            isConcessionnaire: !!v.business?.isConcessionnaire,
          });
        } else {
          setNotFound(true);
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setApiLoading(false));
  }, [id, vehicleInCtx]); // eslint-disable-line react-hooks/exhaustive-deps

  const [imgIdx, setImgIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  // Vente classique : « Demander un essai » / « Être rappelé » ouvrent le
  // formulaire de prospect (docs/vente-demande-essai.md) — null = fermé.
  const [leadMode, setLeadMode] = useState(null);

  useEffect(() => { setImgIdx(0); }, [id]);

  // ── Crédits des photos de référence ───────────────────────────────────────
  // Les annonces sans photo réelle sont illustrées par des clichés issus de
  // Wikimedia Commons, hébergés chez nous. La plupart sont sous CC BY ou
  // CC BY-SA, qui exigent le nom de l'auteur à côté de l'image.
  //
  // Requête séparée, et non un champ du véhicule : la fiche affiche souvent un
  // véhicule venu du contexte catalogue, sans appel à /api/vehicles/:id.
  // Silencieuse en cas d'échec — un crédit absent ne doit rien casser.
  // L'identifiant est stocké AVEC les crédits plutôt que remis à zéro à chaque
  // changement d'annonce : vider l'état en début d'effet déclencherait un rendu
  // en cascade, et laisserait de toute façon le temps d'un affichage aux
  // crédits de l'annonce précédente. Ici, un crédit ne s'affiche que s'il porte
  // l'identifiant de l'annonce en cours.
  const [credits, setCredits] = useState({ id: null, liste: [] });
  useEffect(() => {
    if (!id) return undefined;
    let annule = false;
    fetch(`/api/vehicles/${id}/image-credits`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!annule && Array.isArray(d?.credits)) setCredits({ id, liste: d.credits }); })
      .catch(() => {});
    return () => { annule = true; };
  }, [id]);
  const imageCredits = credits.id === id ? credits.liste : [];

  // Titre/description/image de la fiche partagée sur réseaux sociaux/WhatsApp —
  // avant ce hook, un lien vers CETTE voiture affichait toujours l'aperçu
  // générique de la page d'accueil (voir hooks/useDocumentMeta.js).
  const vehicleImg = (Array.isArray(vehicle?.images) && vehicle.images[0]) || vehicle?.image || null;
  // Données structurées schema.org (SEO, 2026-09) — Product + Offer, seul
  // couple assez largement supporté par Google pour une annonce qui peut être
  // en location OU en vente (pas de type schema.org dédié convenable aux deux).
  const vehiclePrice = vehicle?.mode === "Acheter" ? (vehicle?.buyPrice ?? vehicle?.priceForSale) : vehicle?.pricePerDay;
  const structuredData = vehicle ? {
    "@context": "https://schema.org",
    "@type": "Product",
    name: vehicle.title || vehicle.name || `${vehicle.marque || ""} ${vehicle.modele || ""}`.trim(),
    description: vehicle.description || `${vehicle.marque || ""} ${vehicle.modele || ""} ${vehicle.annee || ""} — disponible sur VIT AUTO.`.trim(),
    image: (Array.isArray(vehicle.images) && vehicle.images.length ? vehicle.images : [vehicleImg]).filter(Boolean),
    brand: vehicle.marque ? { "@type": "Brand", name: vehicle.marque } : undefined,
    offers: {
      "@type": "Offer",
      price: vehiclePrice || undefined,
      priceCurrency: deviseDesPrix(vehicle), // devise réelle du prix (2026-12-03)
      availability: vehicle.available !== false ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `https://vit-auto.com/vehicle/${id}`,
      ...(vehicle.ownerName ? { seller: { "@type": "Organization", name: vehicle.ownerName } } : {}),
    },
  } : null;
  useDocumentMeta(vehicle ? {
    title:       vehicle.title || vehicle.name || `${vehicle.marque || ""} ${vehicle.modele || ""}`.trim(),
    description: vehicle.description || `${vehicle.marque || ""} ${vehicle.modele || ""} ${vehicle.annee || ""} — disponible sur VIT AUTO.`.trim(),
    image:       vehicleImg,
    url:         `https://vit-auto.com/vehicle/${id}`,
    structuredData,
  } : {});

  // États de chargement
  if (apiLoading || (vehiclesCtx.vehiclesLoading && !vehicle)) {
    return (
      <div className={styles.notFound}>
        <div className={styles.notFoundIcon} style={{ animation: "none", fontSize: "2rem" }}><Ico e="⏳" /></div>
        <h2>{t("vd.loading")}</h2>
      </div>
    );
  }

  if (notFound || (!vehicle && !vehiclesCtx.vehiclesLoading)) {
    return (
      <div className={styles.notFound}>
        <div className={styles.notFoundIcon}><Ico e="🚗" /></div>
        <h2>{t("vd.notFound")}</h2>
        <p>{t("vd.notFoundSub")}</p>
        <Link to="/catalogue" className={styles.backBtn}>{t("vd.back")}</Link>
      </div>
    );
  }

  if (!vehicle) return null;

  const images = Array.isArray(vehicle.images) && vehicle.images.length > 0
    ? vehicle.images
    : vehicle.image
      ? [vehicle.image]
      : [];

  const isSale = vehicle.mode === "Acheter" || vehicle.listingType === "vente";

  // VÉHICULE À L'IMPORT : il s'achète, il ne se visite pas.
  //
  // Neuf véhicules situés en Chine proposaient « Réserver un essai » — un
  // rendez-vous d'essai pour une voiture à Shanghai. Le client prenait
  // rendez-vous, le partenaire recevait une demande impossible à honorer.
  //
  // Règle de l'exploitant (2026-12-03) : « seule la vente NATIONALE est en
  // demande d'essai ». Un véhicule à vendre situé hors du pays du client
  // (pays du compte, sinon pays détecté) s'achète par importation, quel que
  // soit ce pays. Le serveur applique la même règle (salesLeadService,
  // bookingController), seule autorité.
  const origineImport = resolveImportOrigin(vehicle.country);
  const paysClient = String(user?.country || countryCode || "").toUpperCase();
  const paysVehicule = String(vehicle.country || "").toUpperCase();
  const estAImporter = isSale && !!paysVehicule && !!paysClient && paysVehicule !== paysClient;
  const priceAmountUSD = isSale ? (vehicle.buyPrice || vehicle.priceForSale) : vehicle.pricePerDay;
  const priceSuffix = isSale ? "" : ` ${t("vd.perDay")}`;

  // Cette adresse part dans un SMS, un WhatsApp, un presse-papier : elle doit
  // viser le site public, pas le paquet embarqué de l'app (voir origineApi.js).
  const shareUrl = lienPublicCourant();
  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: vehicle.name, url: shareUrl });
      } catch { /* user cancelled */ }
    } else {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const specs = [
    vehicle.carburant    && { key: "carburant",    label: t("vehicle.fuel")         || "Carburant",   value: libelleVehicule(t, CLE_CARBURANT, vehicle.carburant) },
    vehicle.transmission && { key: "transmission", label: t("vehicle.transmission") || "Transmission", value: libelleVehicule(t, CLE_BOITE, vehicle.transmission) },
    (vehicle.seats || vehicle.nombrePlaces) && { key: "seats", label: t("vehicle.seats") || "Places", value: vehicle.seats || vehicle.nombrePlaces },
    vehicle.annee        && { key: "annee",        label: t("vehicle.year"),        value: vehicle.annee },
    vehicle.kilometrage  && { key: "kilometrage",  label: t("vehicle.mileage"),  value: `${Number(vehicle.kilometrage).toLocaleString("fr-FR")} km` },
    vehicle.couleur      && { key: "couleur",      label: t("vehicle.color")        || "Couleur",      value: vehicle.couleur },
    vehicle.etat         && { key: "etat",         label: t("vehicle.condition"),         value: libelleVehicule(t, CLE_ETAT, vehicle.etat) },
  ].filter(Boolean);

  return (
    <div className={styles.page}>
      {/* ── Navigation ── */}
      <div className={styles.nav}>
        <button className={styles.backBtn} onClick={() => navigate(-1) || navigate("/catalogue")}>
          {t("vd.back")}
        </button>
        <div className={styles.navRight}>
          <button className={styles.shareBtn} onClick={handleShare}>
            {copied ? t("vd.linkCopied") : t("vd.share")}
          </button>
          <ReportButton targetType="vehicle" targetId={vehicle._id || vehicle.id} />
        </div>
      </div>

      {/* ── En-tête ── */}
      <div className={styles.pageHeader}>
        <div>
          <div className={styles.badges}>
            <span className={isSale ? styles.badgeSale : styles.badgeRent}>
              {isSale ? t("vd.sale") : t("vd.rent")}
            </span>
            {vehicle.type && <span className={styles.badgeType}>{vehicle.type}</span>}
            {vehicle.available !== false
              ? <span className={styles.badgeAvail}>{t("vd.available")}</span>
              : <span className={styles.badgeUnavail}>{t("vd.unavailable")}</span>}
          </div>
          <h1 className={styles.heading}>{vehicle.title || vehicle.name}</h1>
          {vehicle.instantBook && !isSale && (
            <span className={styles.condItem} title={t("card.instantTitle")}>{t("fiche.instantBook")}</span>
          )}
          {(vehicle.ville || vehicle.adresse) && (
            <p className={styles.location}><Ico e="📍" /> {lieuAffiche(vehicle.ville, vehicle.adresse)}</p>
          )}
        </div>
        <div className={styles.priceBlock}>
          <span className={styles.price}><PriceTag amountUSD={priceAmountUSD} pinnedCurrency={vehicle.currency} devisePrix={vehicle.prixDevise}
            enteredAmount={isSale ? vehicle.priceForSaleEntered : vehicle.pricePerDayEntered} enteredCurrency={vehicle.priceEntryCurrency} /></span>
          {priceSuffix && <span className={styles.priceSuffix}>{priceSuffix}</span>}
          {!isSale && vehicle.pricePerWeek > 0 && (
            <span className={styles.caution}><Ico e="📅" /> ou <PriceTag amountUSD={vehicle.pricePerWeek} pinnedCurrency={vehicle.currency} devisePrix={vehicle.prixDevise}
              enteredAmount={vehicle.pricePerWeekEntered} enteredCurrency={vehicle.priceEntryCurrency} suffix={` ${t("booking.perWeekSuffix")}`} compact /> {t("fiche.fromDays7")}</span>
          )}
          {!isSale && vehicle.pricePerMonth > 0 && (
            <span className={styles.caution}><Ico e="📅" /> ou <PriceTag amountUSD={vehicle.pricePerMonth} pinnedCurrency={vehicle.currency} devisePrix={vehicle.prixDevise}
              enteredAmount={vehicle.pricePerMonthEntered} enteredCurrency={vehicle.priceEntryCurrency} suffix={` ${t("booking.perMonthSuffix")}`} compact /> {t("fiche.fromDays30")}</span>
          )}
          {vehicle.caution > 0 && !isSale && (
            <span className={styles.caution}>{t("vd.caution")} <PriceTag amountUSD={vehicle.caution} pinnedCurrency={vehicle.currency} devisePrix={vehicle.prixDevise}
              enteredAmount={vehicle.cautionEntered} enteredCurrency={vehicle.priceEntryCurrency} compact /></span>
          )}
          {/* Promotion du partenaire : visible sur la carte, elle n'apparaissait
              nulle part sur la fiche (2026-09-16). Toutes les règles actives,
              pas seulement la première. */}
          {!isSale && (vehicle.promotions || []).filter((r) => getDisplayRule([r])).map((r, i) => (
            <span key={i} className={styles.caution} style={{ background: "#fee2e2", color: "#dc2626" }}>
              <Tag size="1.1em" aria-hidden="true" style={{ verticalAlign: "-0.15em" }} /> {r.label ? r.label : `${r.type === "percent" ? `-${r.value} %` : `-${fmt(montantEnUSD(vehicle, r.value, rateFromUSD))}`}${r.minDays > 1 ? ` ${t("fiche.fromNDays", { n: r.minDays })}` : ""}`}
            </span>
          ))}
          {!isSale && (vehicle.seasonalRates || []).some((r) => r.active) && (
            <span className={styles.caution}>{t("fiche.seasonal")}</span>
          )}
          {vehicle.noteMoyenne > 0 && (
            <span className={styles.rating}>
              {"★".repeat(Math.round(vehicle.noteMoyenne))}{"☆".repeat(5 - Math.round(vehicle.noteMoyenne))}
              <span> {Number(vehicle.noteMoyenne).toFixed(1)} ({vehicle.nombreAvis} {t("vd.reviews")})</span>
            </span>
          )}
        </div>
      </div>

      <div className={styles.content}>
        {/* ── Galerie ── */}
        <div className={styles.gallery}>
          <div className={styles.mainImg}>
            {images.length > 0
              ? <img src={optimizedImageUrl(images[imgIdx], { width: 1024 })} alt={vehicle.name} />
              : <div className={styles.noImg}><Ico e="🚗" /></div>}
          </div>
          {images.length > 1 && (
            <div className={styles.thumbRow}>
              {images.map((src, i) => (
                <button
                  key={i}
                  className={`${styles.thumb} ${i === imgIdx ? styles.thumbActive : ""}`}
                  onClick={() => setImgIdx(i)}
                >
                  <img src={optimizedImageUrl(src, { width: 150 })} alt={`vue ${i + 1}`} loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}
          {/* Crédit de la photo AFFICHÉE, pas de toutes : la licence demande
              l'attribution à côté de l'œuvre. Rien ne s'affiche pour une photo
              du partenaire, ni pour une image en CC0. */}
          {(() => {
            const credit = imageCredits.find((c) => c.hostedUrl === images[imgIdx]);
            if (!credit) return null;
            return (
              <p className={styles.imageCredit}>
                Photo d'illustration — {credit.author}
                {credit.licence && (
                  <>
                    {", "}
                    {credit.licenceUrl
                      ? <a href={credit.licenceUrl} target="_blank" rel="noopener noreferrer nofollow">{credit.licence}</a>
                      : credit.licence}
                  </>
                )}
                {credit.filePage && (
                  <> · <a href={credit.filePage} target="_blank" rel="noopener noreferrer nofollow">{credit.sourceName}</a></>
                )}
              </p>
            );
          })()}
        </div>

        {/* ── Détails ── */}
        <div className={styles.details}>
          {/* Actions EN TÊTE de colonne (refonte 2026-12-01) : elles étaient tout en
              bas, sous les avis — sur mobile, après toute la fiche. */}
          <div className={styles.ctaBlock}>
            {/* Démonstration : explication à la place de toute action. */}
            {vehicle.demo ? <BandeauDemo /> : vehicle.available !== false ? (
              <>
                {/* Vente classique : pas d'achat en ligne — VIT AUTO apporte le
                    prospect (demande d'essai), la vente se conclut chez le
                    vendeur. L'import garde son parcours d'achat (IE) et la
                    location sa réservation. Voir docs/vente-demande-essai.md. */}
                {isSale && !estAImporter ? (
                  <>
                    <button className={styles.actionBtn} onClick={() => setLeadMode("test_drive")}>
                      {t("vd.testDriveBtn")}
                    </button>
                    <div className={styles.secondaryRow}>
                      <button type="button" className={styles.secondaryBtn} onClick={() => setLeadMode("callback")}>
                        {t("vd.callbackBtn")}
                      </button>
                      <a href={`tel:${getCustomerServiceContact(vehicle.country).tel}`} className={styles.secondaryBtn}>
                        {t("vd.contactSellerBtn")}
                      </a>
                    </div>
                  </>
                ) : (
                  <button
                    className={styles.actionBtn}
                    onClick={() => navigate(estAImporter
                      // Véhicule à l'étranger : demande d'accompagnement à
                      // l'importation préremplie (l'essai sur place est refusé
                      // par le serveur, le formulaire de réservation était une impasse).
                      ? `/import-export?${new URLSearchParams({
                          demande: "import", origine: origineImport?.code || "", annonce: String(vehicle._id || vehicle.id),
                          titre: vehicle.title || vehicle.name || "", marque: vehicle.marque || "", modele: vehicle.modele || "",
                        })}`
                      : `/booking/${vehicle._id || vehicle.id}`)}
                  >
                    {estAImporter ? t("fiche.buyImport") : t("vd.bookBtn")}
                  </button>
                )}
                {/* Panier multi-véhicules — uniquement location (le panier ne
                    gère que des réservations "retrait" simples avec
                    pricePerDay, voir CartContext.jsx). Volontairement absent
                    des cartes catalogue (retiré le 2026-07-28, gênait
                    l'affichage) — la page détail reste le seul point d'entrée. */}
                {!isSale && (
                  <button
                    className={styles.leasingBtn}
                    disabled={isInCart(vehicle._id || vehicle.id)}
                    onClick={() => {
                      const result = addItem(vehicle);
                      if (result.ok) success(t("fiche.addedToCart"));
                      else toastError(result.message);
                    }}
                  >
                    {isInCart(vehicle._id || vehicle.id) ? t("fiche.alreadyInCart") : t("cart.add")}
                  </button>
                )}
                {isSale && vehicle.leasing?.disponible && (
                  <button
                    className={styles.leasingBtn}
                    onClick={() => navigate(`/booking/${vehicle._id || vehicle.id}?type=leasing`)}
                  >
                    {t("vd.leasing.request")}
                  </button>
                )}
                {isSale && vehicle.credit?.disponible && (
                  <button
                    className={styles.leasingBtn}
                    onClick={() => navigate(`/booking/${vehicle._id || vehicle.id}?type=credit`)}
                  >
                    {t("fiche.askCredit")}
                  </button>
                )}
              </>
            ) : (
              <div className={styles.unavailMsg}>
                {t("vd.unavailMsg")}
                <Link to="/catalogue" className={styles.altLink}>{t("vd.seeOther")}</Link>
              </div>
            )}
          </div>
          {/* Spécifications */}
          {specs.length > 0 && (
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t("vd.specs")}</h3>
              <div className={styles.specsGrid}>
                {specs.map(({ key, label, value }) => {
                  const IconeSpec = SPEC_ICONS[key] || CircleDot;
                  return (
                  <div key={key} className={styles.specItem}>
                    <span className={styles.specIcon}><IconeSpec size={18} aria-hidden="true" /></span>
                    <div>
                      <span className={styles.specLabel}>{label}</span>
                      <span className={styles.specValue}>{value}</span>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Description */}
          {vehicle.description && (
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t("vd.description")}</h3>
              <p className={styles.description}>{vehicle.description}</p>
            </div>
          )}

          {/* Options location */}
          {!isSale && (vehicle.climatisation || vehicle.withDriver || vehicle.ageMin || vehicle.dureeMinLocation > 1) && (
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t("vd.conditions")}</h3>
              <div className={styles.condList}>
                {vehicle.ageMin && (
                  <span className={styles.condItem}><Ico e="👤" /> {t("vd.ageMin")} {vehicle.ageMin} {t("vd.ageUnit")}</span>
                )}
                {vehicle.permisRequis !== false && (
                  <span className={styles.condItem}><Ico e="🪪" /> {t("vd.licenseRequired")}</span>
                )}
                {vehicle.climatisation && (
                  <span className={styles.condItem}><Snowflake size="1.1em" aria-hidden="true" style={{ verticalAlign: "-0.15em" }} /> {t("vd.ac")}</span>
                )}
                {vehicle.withDriver && (
                  <span className={styles.condItem}><Ico e="👤" /> {t("vd.withDriver")}</span>
                )}
                {vehicle.dureeMinLocation > 1 && (
                  <span className={styles.condItem}><Ico e="📅" /> {t("vd.minDuration")} {vehicle.dureeMinLocation} {t("vd.daysUnit")}</span>
                )}
              </div>
            </div>
          )}

          <BadgeDelaiReponse delai={extrasLocation?.delaiReponse} />

          {/* Bon à savoir (fiche location complète, 2026-12-12) : kilométrage,
              carburant, assurance, conducteur, livraison, annulation. */}
          {!isSale && (extrasLocation?.bonASavoir?.length > 0 || extrasLocation?.annulation) && (
            <div className={styles.card} data-testid="bon-a-savoir-location">
              <h3 className={styles.cardTitle}>{t("fiche.goodToKnowBook")}</h3>
              <ul className={styles.condList} style={{ display: "grid", gap: 6, paddingLeft: 18, margin: 0 }}>
                {lignesBonASavoir(t, lang, extrasLocation.bonASavoir, extrasLocation.bonASavoirDetail).map((l) => <li key={l}>{l}</li>)}
                {extrasLocation.annulation && <li>{t("fiche.cancellation")} {libelleAnnulation(t, extrasLocation.annulation)}.</li>}
              </ul>
            </div>
          )}

          {/* Bon à savoir de la fiche vente (2026-12-12) : statut administratif,
              historique, technique, commercial, créneaux d'essai du vendeur. */}
          {isSale && extrasLocation?.bonASavoir?.length > 0 && (
            <div className={styles.card} data-testid="bon-a-savoir-vente">
              <h3 className={styles.cardTitle}>{t("fiche.goodToKnowBuy")}</h3>
              <ul className={styles.condList} style={{ display: "grid", gap: 6, paddingLeft: 18, margin: 0 }}>
                {lignesBonASavoir(t, lang, extrasLocation.bonASavoir, extrasLocation.bonASavoirDetail).map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          )}

          {/* Politiques carburant/annulation/assurance — anciennes annonces
              (texte libre), distinctes du texte libre conditionsLocation ci-dessous. */}
          {!isSale && !(extrasLocation?.bonASavoir?.length > 0) && (vehicle.fuelPolicy || vehicle.cancellationPolicy || vehicle.insuranceIncluded) && (
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t("vd.rentalPolicies")}</h3>
              <div className={styles.condList}>
                {vehicle.fuelPolicy && (
                  <span className={styles.condItem}><Fuel size="1.1em" aria-hidden="true" style={{ verticalAlign: "-0.15em" }} /> {t("vd.fuelPolicy")} : {libellePolitiqueCarburant(vehicle.fuelPolicy)}</span>
                )}
                {vehicle.cancellationPolicy && (
                  <span className={styles.condItem}><Ico e="🔄" /> {t("vd.cancellationPolicy")} : {vehicle.cancellationPolicy}</span>
                )}
                {vehicle.insuranceIncluded && (
                  <span className={styles.condItem}><Ico e="🛡" /> {t("vd.insuranceIncluded")}</span>
                )}
              </div>
            </div>
          )}

          {/* Conditions particulières (texte libre partenaire) */}
          {!isSale && vehicle.conditionsLocation && (
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t("vd.rentalTerms")}</h3>
              <p className={styles.description}>{vehicle.conditionsLocation}</p>
            </div>
          )}
          {isSale && vehicle.conditionsVente && (
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t("vd.saleTerms")}</h3>
              <p className={styles.description}>{vehicle.conditionsVente}</p>
            </div>
          )}

          {/* ── Leasing Calculator (vente avec leasing) ── */}
          {isSale && vehicle.leasing?.disponible && (
            <LeasingCard leasing={annonceEnUSD(vehicle, rateFromUSD).leasing} priceForSale={annonceEnUSD(vehicle, rateFromUSD).priceForSale} vehicleId={vehicle._id || vehicle.id} navigate={navigate} fmt={fmt} t={t} />
          )}

          {/* ── Crédit classique (vente avec crédit) ── */}
          {isSale && vehicle.credit?.disponible && (
            <CreditCard credit={annonceEnUSD(vehicle, rateFromUSD).credit} fmt={fmt} />
          )}

          {/* ── Carte annonceur ── */}
          {/* Aucun contact direct partenaire n'est plus jamais exposé (ni
              affiché en clair, ni transmis par l'API — voir vehicleController
              getVehicles/getVehicleById) : les appels passent uniquement par
              le numéro de service client VIT AUTO dédié au pays de l'annonce
              (Maroc ou Côte d'Ivoire selon vehicle.country), pour que l'admin
              puisse gérer la demande à la place du partenaire si besoin. */}
          {(vehicle.ownerName || vehicle.contactNom || vehicle.partnerName) && (() => {
            const { tel: serviceTel, display: serviceDisplay } = getCustomerServiceContact(vehicle.country);
            return (
              <div className={styles.card}>
                <h3 className={styles.cardTitle}>{t("vd.publisher")}</h3>
                <div className={styles.publisherCard}>
                  <div className={styles.publisherAvatar}>
                    {(vehicle.ownerName || vehicle.contactNom || "P").charAt(0).toUpperCase()}
                  </div>
                  <div className={styles.publisherInfo}>
                    <strong className={styles.publisherName}>
                      {vehicle.ownerName || vehicle.contactNom || vehicle.partnerName || "Partenaire VIT AUTO"}
                    </strong>
                    {vehicle.ownerCity && (
                      <span className={styles.publisherMeta}><Ico e="📍" /> {vehicle.ownerCity}</span>
                    )}
                    {vehicle.isConcessionnaire && (
                      <span className={styles.publisherMeta}><Ico e="🏬" /> {t("vd.dealer")}</span>
                    )}
                    {vehicle.ownerReviewCount > 0 && (
                      <span className={styles.publisherMeta}>★ {vehicle.ownerRating.toFixed(1)} ({vehicle.ownerReviewCount} avis agence)</span>
                    )}
                  </div>
                  <div className={styles.publisherActions}>
                    <a href={`tel:${serviceTel}`} className={styles.publisherCall}>
                      {t("vd.call")}
                    </a>
                    {vehicle.ownerId && (
                      <Link
                        to={`/partner/${vehicle.ownerId}`}
                        className={styles.publisherProfile}
                      >
                        {t("vd.publisherProfile")}
                      </Link>
                    )}
                  </div>
                </div>
                <div className={styles.publisherMeta} style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 3 }}>
                  <strong style={{ fontSize: ".78rem" }}>{t("vd.customerService")}</strong>
                  <a href={`tel:${serviceTel}`} style={{ color: "#ff4d2d", fontWeight: 700, textDecoration: "none", fontSize: ".85rem", display: "inline-flex", alignItems: "center", minHeight: 44 }}>
                    {serviceDisplay}
                  </a>
                </div>
              </div>
            );
          })()}

          {/* ── Rapport d'inspection ── */}
          <InspectionSection vehicleId={vehicle._id || vehicle.id} />

          {/* ── Avis clients ── */}
          <ReviewsSection vehicleId={vehicle._id || vehicle.id} t={t} />

        </div>
      </div>
      <TestDriveRequestModal
        open={!!leadMode}
        mode={leadMode || "test_drive"}
        vehicle={vehicle}
        essaiCreneaux={extrasLocation?.essaiCreneaux || vehicle.essaiCreneaux || null}
        onClose={() => setLeadMode(null)}
      />
    </div>
  );
}
