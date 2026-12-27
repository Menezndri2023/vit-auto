import Ico from "../components/Icone/Ico";
import { resumeOffreFinancement, ANCIENNETES } from "../utils/ficheLeasing";
import { IdCard, ShieldCheck } from "lucide-react";
import { useParams, useNavigate, useSearchParams, useLocation, Link } from "react-router-dom";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useAuth }     from "../context/AuthContext";
import { maxRedeemablePoints, pointsToUSD, MAX_LOYALTY_DISCOUNT_RATE } from "../constants/loyalty";
import { useCurrency } from "../context/CurrencyContext";
import { useToast }    from "../context/ToastContext";
import { getCurrentPosition, reverseGeocode } from "../utils/geo";
import { getKycBadge, generateBookingRef } from "../utils/kycEngine.js";
import { selectBestPromotionRule } from "../utils/promotion";
import { computeLocationTotal as computeSeasonalLocationTotal, tranchesFacturees } from "../utils/seasonalPricing";
import { getCustomerServiceContact } from "../utils/customerServiceContact";
import { useI18n } from "../context/I18nContext";
import PriceTag from "../components/PriceTag/PriceTag";
import DeliveryMapPicker from "../components/DeliveryMapPicker/DeliveryMapPicker";
import { especesUniquement } from "../constants/paiement";
import styles from "./Booking.module.css";
import { initierPaiement } from "../utils/initierPaiement.js";
import { BandeauDemo } from "../components/BadgeDemo/BadgeDemo";
import { annonceEnUSD, deviseDesPrix } from "../utils/prixAnnonce";
import { grilleDeDevise } from "../utils/grillePays";
import { arrondiDevise } from "../utils/arrondiConverti";
import { lignesBonASavoir } from "../utils/bonASavoir";

/* ── Constantes financières (USD — voir PricingConfig.serviceFee/rentalOptions
   côté serveur ; ceci n'est qu'un aperçu client avant soumission, le serveur
   recalcule et fait toujours foi à la création — voir bookingController.js) ── */
// Frais de service SUSPENDUS (exploitant, 2026-10-30) : aucun frais ajouté au
// total du client tant que nature, payeur et montant ne sont pas validés.
// Le serveur (pricingEngine.computeServiceFee) fait foi ; ici, affichage seul.
const SERVICE_FEE     = 0;
// Plus de barème de repli codé en dur (2026-12-12) : 3 + 0,5/km était un
// barème en dollars, affiché tel quel en DH ou en FCFA. Sans réponse du
// serveur, le montant est annoncé « calculé à la confirmation » (le serveur le
// recalcule toujours à la réservation).

// label = clé de traduction (voir src/i18n/translations.js), résolue via t()
// au moment du rendu — ces constantes vivent hors du composant donc ne
// peuvent pas appeler le hook useI18n() directement.
// `unit` : "day" = prix × durée, "rental" = forfait compté une fois (le
// serveur renvoie l'unité choisie par le partenaire — voir rental-conditions).
// Les trois suppléments d'agence (conducteur additionnel, km illimité, remise
// en gare/aéroport) n'ont pas de tarif plateforme : ils ne s'affichent que
// chez un partenaire qui les propose, jamais depuis ce repli.
const OPTIONS_CATALOG = [
  { id: "babySeat",         label: "booking.optionBabySeat",         price: 11.67, icon: "👶",  unit: "day" },
  { id: "insurance",        label: "booking.optionInsurance",        price: 25,    icon: "🛡️", unit: "day" },
  { id: "driver",           label: "booking.optionDriver",           price: 83.33, icon: "🧑‍✈️", unit: "day" },
  { id: "gps",              label: "booking.optionGps",              price: 16.67, icon: "🗺️", unit: "day" },
  { id: "additionalDriver", label: "booking.optionAdditionalDriver", price: 0,     icon: "🧑‍🤝‍🧑", unit: "day",    partnerOnly: true },
  { id: "unlimitedMileage", label: "booking.optionUnlimitedMileage", price: 0,     icon: "🛣️", unit: "day",    partnerOnly: true },
  { id: "airportDelivery",  label: "booking.optionAirportDelivery",  price: 0,     icon: "✈️",  unit: "rental", partnerOnly: true },
];
const OPTIONS_SANS_REGLE = OPTIONS_CATALOG.filter((o) => !o.partnerOnly);

// Moyens de paiement disponibles au choix du client (voir Checkout.jsx/DriverBooking.jsx).
// Orange Money/Wave/MTN/Moov sont des noms de marque, jamais traduits.
const PAYMENT_METHODS = [
  { value: "orange_money", label: "Orange Money",           icon: "🟠", mobile: true },
  { value: "wave",         label: "Wave",                    icon: "🔵", mobile: true },
  { value: "mtn",          label: "MTN Mobile Money",        icon: "💛", mobile: true },
  { value: "moov",         label: "Moov Money",              icon: "🟢", mobile: true },
  { value: "card",         label: "booking.paymentCard",     icon: "💳", mobile: false, translate: true },
  { value: "cash",         label: "booking.paymentCash",     icon: "💵", mobile: false, translate: true },
];
// Moyens encaissés en ligne par un prestataire (voir server/services/payment/gateway.js).
const METHODES_EN_LIGNE = ["card", "orange_money", "wave"];

// Conditions particulières du partenaire. Composant défini au niveau du module,
// pas dans le rendu : un composant recréé à chaque rendu est démonté puis
// remonté par React, ce qui reconstruit son DOM à chaque frappe du formulaire.
// `t` est passé en argument : ce composant vit au niveau du module (voir plus
// haut) et ne peut donc pas appeler le hook useI18n() lui-même — même contrainte
// que OPTIONS_CATALOG.
function PartnerConditions({ conditions, t, lang }) {
  if (!conditions) return null;

  const lignes = [];
  if (conditions.minimumAge) lignes.push(t("booking.condMinimumAge", { n: conditions.minimumAge }));
  if (conditions.minimumLicenseYears) lignes.push(t("booking.condLicenseYears", { n: conditions.minimumLicenseYears }));
  if (conditions.minimumRentalDays > 1) lignes.push(t("booking.condMinDays", { n: conditions.minimumRentalDays }));
  // `=== true` strict, jamais `truthy` : le tri-état de rentalPolicy distingue
  // « exigé » (true) de « aucune règle partenaire » (null) — voir
  // server/models/PartnerBusiness.js et eligibilityEngine.js.
  if (conditions.identityDocumentRequired === true) lignes.push(t("booking.condIdentityDoc"));
  if (conditions.drivingLicenseRequired === true) lignes.push(t("booking.condLicense"));
  if (conditions.internationalLicenseRequired === true) lignes.push(t("booking.condIntlLicense"));
  if (conditions.depositRequired === true) lignes.push(t("booking.condDeposit"));
  if (conditions.maxDeliveryRadiusKm) lignes.push(t("booking.condDeliveryRadius", { n: conditions.maxDeliveryRadiusKm }));
  // Conditions propres à l'annonce. Les CGV (article 6) affirment qu'elles sont
  // affichées à l'étape de réservation ; elles ne l'étaient que sur la fiche du
  // véhicule, donc invisibles pour qui réserve depuis le panier ou « Réserver à
  // nouveau ».
  if (conditions.fuelPolicy) lignes.push(t("booking.condFuelPolicy", { v: conditions.fuelPolicy }));
  // Fiche location complète (2026-12-12) : kilométrage, assurance, livraison.
  for (const l of lignesBonASavoir(t, lang, conditions.bonASavoir || [], conditions.bonASavoirDetail)) lignes.push(l);
  if (conditions.cancellationPolicy) lignes.push(t("booking.condCancellation", { v: conditions.cancellationPolicy }));
  // Modalités de paiement et politique d'annulation du partenaire (lot 2,
  // 2026-11-28), telles qu'elles seront figées sur la réservation.
  for (const l of lignesBonASavoir(t, lang, conditions.modalitesPaiement || [], conditions.modalitesPaiementDetail)) lignes.push(l);

  const libre = conditions.additionalRequirements;
  if (!lignes.length && !libre) return null;

  return (
    <div style={{
      marginTop: "1.25rem", padding: "1rem 1.15rem", borderRadius: 14,
      background: "#f8faff", border: "1.5px solid #e8edf8",
    }}>
      <strong style={{ display: "block", color: "#0f1b3f", fontSize: ".92rem", marginBottom: 8 }}>
        {t("booking.partnerConditionsTitle")}
      </strong>
      {lignes.length > 0 && (
        <ul style={{ margin: "0 0 .5rem", paddingLeft: "1.1rem", color: "#5a6a8a", fontSize: ".86rem", lineHeight: 1.7 }}>
          {lignes.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
      {libre && (
        <p style={{ margin: 0, color: "#5a6a8a", fontSize: ".86rem", lineHeight: 1.6, whiteSpace: "pre-line" }}>
          {libre}
        </p>
      )}
    </div>
  );
}

// Parcours client en 3 étapes (exploitant, 22/12/2026) : quand et quoi (prix
// total en direct dans le récapitulatif latéral) → vos informations (pièces et
// paiement compris) → récapitulatif (bon à savoir, annulation, délai de
// réponse) → envoyer.
const STEPS = [
  { id: 1, label: "booking.etape1" },
  { id: 2, label: "booking.etape2" },
  { id: 3, label: "booking.etape3" },
];

/* ════════════════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
   ════════════════════════════════════════════════════════════════ */
export default function Booking() {
  const { id }          = useParams();
  const [searchParams]  = useSearchParams();
  const navigate        = useNavigate();
  const location        = useLocation();
  const { fmt: fmtVisiteur, fmtPinned, formatLiteral, methodePermise, catalogCountry, countryCode, rateFromUSD } = useCurrency();
  const { vehicles, addBooking, removeLocalBooking, getItemById } = useVehicles();
  const { token, user } = useAuth();
  const { error: toastError } = useToast();
  const { t, lang } = useI18n();

  const getVehicleById = getItemById
    || ((vid) => vehicles?.find((v) => String(v.id) === String(vid) || v._id === String(vid)));
  const vehiculeBrut = getVehicleById(id);
  // Zéro conversion (lot 3b-2, 2026-12-03) : une annonce enregistrée dans sa
  // devise (DH, €, FCFA) est réservée DANS cette devise — estimation, options,
  // livraison et remise fidélité y sont calculées et affichées telles quelles,
  // comme le serveur les enregistre. Seule une annonce encore en USD (avant
  // conversion) passe par l'ancien calcul en USD affiché converti.
  const deviseNative = deviseDesPrix(vehiculeBrut) !== "USD" ? deviseDesPrix(vehiculeBrut) : null;
  const vehicle = useMemo(() => (deviseNative ? vehiculeBrut : annonceEnUSD(vehiculeBrut, rateFromUSD)), [vehiculeBrut, rateFromUSD, deviseNative]);
  // Devise épinglée de l'annonce (Vehicle.currency, choix du partenaire) : la
  // fiche affichait « 170 € / jour » et cette page « 1 843 DH réel : $185 » —
  // trois devises pour un même prix (audit mobile 2026-09-16). Tous les
  // montants de la page suivent la devise de l'annonce quand elle en a une.
  const deviseAnnonce = vehicle?.currency && vehicle.currency !== "USD" ? vehicle.currency : null;
  const fmt = useCallback((m) => (deviseNative ? formatLiteral(Number(m) || 0, deviseNative)
    : deviseAnnonce ? fmtPinned(m, deviseAnnonce, { arrondi: true }) : fmtVisiteur(m)), [deviseNative, deviseAnnonce, fmtPinned, fmtVisiteur, formatLiteral]);

  // "leasing" (LOA) et "credit" (crédit classique) partagent exactement le
  // même parcours de réservation — seule la source des conditions financières
  // change (Vehicle.leasing vs Vehicle.credit), voir Booking.leasing.financingType
  // côté serveur.
  const financingType    = searchParams.get("type") === "credit" ? "credit" : "leasing";
  const isLeasingRequest = ["leasing", "credit"].includes(searchParams.get("type"));
  const isSaleMode       = vehicle?.mode === "Acheter";
  const isTrial          = isSaleMode && !isLeasingRequest;
  const financingTerms   = financingType === "credit" ? vehicle?.credit : vehicle?.leasing;
  const isLeasing        = isSaleMode && isLeasingRequest && financingTerms?.disponible;

  /* ── KYC Gate ─────────────────────────────────────────────────── */
  const [liveKycScore,   setLiveKycScore]   = useState(null);
  const [liveKycStatus,  setLiveKycStatus]  = useState(null);
  const [liveDriverLic,  setLiveDriverLic]  = useState(null); // permis OCR du user
  const kycScore  = liveKycScore  ?? user?.kycScore  ?? 0;
  const kycStatus = liveKycStatus ?? user?.kycStatus ?? "EN_ATTENTE";
  const kycBadge  = getKycBadge(kycScore);
  const kycOk     = kycStatus === "VERIFIE" || kycBadge.canBook;
  // Ce que le CLIENT voit de sa vérification : un état, jamais un score.
  const etatIdentite = (
    <span className={kycOk ? styles.idOk : styles.idAttente}>
      {kycOk ? <ShieldCheck size={17} aria-hidden="true" /> : <IdCard size={17} aria-hidden="true" />}
      {kycOk ? t("booking.idOk") : t("booking.idPending")}
    </span>
  );

  // Le véhicule exige-t-il un permis ? (vehicle.permisRequis = true par défaut)
  const vehicleRequiresLicense = vehicle?.permisRequis !== false;
  // Le client a-t-il un permis vérifié ? Mêmes critères EXACTS que le serveur
  // (eligibilityEngine : licenseNumber présent ET non expiré) — sinon le
  // formulaire présentait la condition « permis » comme déjà satisfaite,
  // n'invitait jamais à joindre le document, et le client se prenait un refus
  // au tout dernier clic après avoir rempli dates, options et paiement.
  // `rawOcrText` seul ne suffit pas : le serveur exige un numéro de permis.
  const licenseExpired     = liveDriverLic?.isExpired === true
    || (liveDriverLic?.expiryDate ? new Date(liveDriverLic.expiryDate) < new Date() : false);
  const hasVerifiedLicense = !!liveDriverLic?.licenseNumber && !licenseExpired;

  // Rafraîchissement du statut KYC à chaque navigation vers cette page (retour de /kyc inclus)
  const { updateUser } = useAuth();
  useEffect(() => {
    if (!token) return;
    fetch("/api/kyc/status", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        if (!d) return;
        setLiveKycScore(d.kycScore ?? 0);
        setLiveKycStatus(d.kycStatus ?? "EN_ATTENTE");
        if (d.driverLicenseOcr) setLiveDriverLic(d.driverLicenseOcr);
        updateUser({ kycScore: d.kycScore ?? 0, kycBadge: d.kycBadge ?? "INSUFFISANT", kycStatus: d.kycStatus ?? "EN_ATTENTE" });
      })
      .catch(() => {});
  // location.key change à chaque navigation (retour de /kyc → nouveau key)
  }, [token, location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Étapes ────────────────────────────────────────────────────── */
  const [step, setStep] = useState(1);

  /* ── Dates bloquées ────────────────────────────────────────────── */
  const [blockedDays, setBlockedDays] = useState([]);
  const blockedSet = useMemo(() => new Set(blockedDays), [blockedDays]);

  useEffect(() => {
    const vid = vehicle?._id || vehicle?.id;
    if (!vid || vehicle?.mode === "Acheter") return;
    fetch(`/api/bookings/vehicle/${vid}/occupied-dates`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (d?.blockedDays) setBlockedDays(d.blockedDays); })
      .catch(() => {});
  }, [vehicle]);

  /* ── Créneaux d'essai déjà pris (véhicule en vente) ───────────────── */
  const [essaiOccupiedSlots, setEssaiOccupiedSlots] = useState([]);

  useEffect(() => {
    const vid = vehicle?._id || vehicle?.id;
    if (!vid || vehicle?.mode !== "Acheter") return;
    fetch(`/api/bookings/vehicle/${vid}/essai-slots`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (d?.occupied) setEssaiOccupiedSlots(d.occupied); })
      .catch(() => {});
  }, [vehicle]);

  /* ── STEP 1 : Dates + Prise en charge ─────────────────────────── */
  const [form, setForm] = useState({
    firstName:     user?.firstName || "",
    lastName:      user?.lastName  || "",
    email:         user?.email     || "",
    phone:         user?.phone     || "",
    startDate:     "",
    endDate:       "",
    preferredDate: "",
    preferredTime: "",
    notes:         "",
  });
  // Coordonnées pré-remplies (22/12/2026) : le compte arrive souvent après
  // l'ouverture de la page — on complète les champs encore vides seulement.
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      firstName: f.firstName || user.firstName || "",
      lastName: f.lastName || user.lastName || "",
      email: f.email || user.email || "",
      phone: f.phone || user.phone || "",
    }));
  }, [user]);

  const [pickupMethod,   setPickupMethod]   = useState("retrait");
  const [pickupAddress,  setPickupAddress]  = useState("");
  const [pickupPosition, setPickupPosition] = useState(null);
  const [gpsState,       setGpsState]       = useState("idle");
  // Booking Engine — livraison (2026-09) : champs structurés optionnels +
  // sélecteur de carte (voir DeliveryMapPicker), en plus de la détection GPS
  // et de la saisie libre déjà existantes.
  const [deliveryCity,         setDeliveryCity]         = useState("");
  const [deliveryPostalCode,   setDeliveryPostalCode]   = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [showMapPicker,        setShowMapPicker]        = useState(false);
  const [gpsError,       setGpsError]       = useState("");
  const [geoDistance,    setGeoDistance]    = useState(null);
  const [geoFee,         setGeoFee]         = useState(null);
  const [geoFeeLoading,  setGeoFeeLoading]  = useState(false);
  // Livraison refusée par le loueur ou adresse hors de sa zone (2026-12-12).
  const [geoErreur,      setGeoErreur]      = useState(null);
  const [fraisAConvenir, setFraisAConvenir] = useState(false);
  const [leasingAccepted, setLeasingAccepted] = useState(false);
  // Situation DÉCLARÉE du client (2026-12-13) — aucun document : l'organisme
  // financeur demande les pièces. Revenus dans la devise de l'annonce.
  const [situation, setSituation] = useState({ profession: "", revenusMensuels: "", anciennete: "" });
  const situationComplete = situation.profession.trim().length >= 2 && Number(situation.revenusMensuels) > 0 && !!situation.anciennete;

  /* ── Documents liés à LA RÉSERVATION (restructuration 2026-09) ───────────
     Demandés en dernière étape, pour conclure la réservation — jamais avant.
     Pas d'OCR ni de revue manuelle : l'image est jointe telle quelle à cette
     commande, transmise au partenaire et conservée pour l'admin en cas de
     litige (voir bookingController.createBooking). Un client déjà
     kycStatus VERIFIE (ancien parcours /kyc) n'a rien à fournir. ────────── */
  const [idType,             setIdType]             = useState("cni");
  const [idFrontImage,       setIdFrontImage]       = useState(null);
  const [idBackImage,        setIdBackImage]        = useState(null);
  const [licenseFrontImage,  setLicenseFrontImage]  = useState(null);
  const [licenseBackImage,   setLicenseBackImage]   = useState(null);
  const [docError,           setDocError]           = useState("");

  const readImageFile = useCallback((file, setter) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) { setDocError(t("booking.docFormatError")); return; }
    if (file.size > 6 * 1024 * 1024) { setDocError(t("booking.docSizeError")); return; }
    setDocError("");
    const reader = new FileReader();
    reader.onload = (e) => setter(e.target.result);
    reader.readAsDataURL(file);
  }, [t]);

  // Location + essai (hors leasing) : identité toujours requise. Permis requis
  // sauf véhicule avec chauffeur (Vehicle.withDriver) — non applicable à un
  // essai, toujours conduit par le client lui-même. Un essai reste en plus
  // toujours revu manuellement par un admin avant transmission au partenaire,
  // jamais par le score de fraude automatique (voir ai.worker.js).
  const showDocumentStep = !isLeasing;
  const needsLicenseDoc  = showDocumentStep && (isTrial || (!vehicle?.withDriver && vehicleRequiresLicense));
  const identitySatisfied = kycStatus === "VERIFIE" || !!idFrontImage;
  const licenseSatisfied  = !needsLicenseDoc || hasVerifiedLicense || !!licenseFrontImage;
  const documentsReady = !showDocumentStep || (identitySatisfied && licenseSatisfied);

  /* ── STEP 2 : Options ──────────────────────────────────────────── */
  const [selectedOptions, setSelectedOptions] = useState({ babySeat: false, insurance: false, driver: false, gps: false, additionalDriver: false, unlimitedMileage: false, airportDelivery: false });

  /* ── Conditions du partenaire ───────────────────────────────────────────
     Les options supplémentaires étaient une liste FIGÉE, au tarif global,
     identique pour tous les partenaires. Un client pouvait donc cocher
     « chauffeur privé » chez un partenaire qui n'en propose pas : la
     réservation partait, et le désaccord se découvrait à la remise des clés.
     Symétriquement, les conditions particulières du partenaire (âge minimum,
     ancienneté de permis, caution, exigences propres) ne quittaient jamais le
     serveur — elles n'alimentaient que le contrôle d'éligibilité, au moment de
     valider. Le client remplissait tout son parcours pour se voir refuser à la
     dernière étape, sans avoir jamais pu lire ce qu'on lui opposait.

     Le serveur reste seul autoritaire sur les prix (voir
     services/rentalOptions.js) : ce qui suit n'est que l'affichage. */
  const [rentalConditions, setRentalConditions] = useState(null);
  // Grilles par pays (options de location, fidélité — lot 3b-2), chargées
  // avec la configuration publique (voir paiementEnLigne plus bas).
  const [grillesPays, setGrillesPays] = useState(null);
  useEffect(() => {
    const vid = vehicle?._id || vehicle?.id;
    if (!vid || isSaleMode) return;
    let annule = false;
    fetch(`/api/vehicles/${vid}/rental-conditions`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!annule && d) setRentalConditions(d); })
      .catch(() => { /* repli sur le catalogue global ci-dessous */ });
    return () => { annule = true; };
  }, [vehicle?._id, vehicle?.id, isSaleMode]);

  // Livraison au choix du loueur (2026-12-12) : false = retrait en agence seul.
  const livraisonPossible = rentalConditions?.conditions?.livraisonActive !== false && vehicle?.livraisonActive !== false;
  useEffect(() => {
    if (!livraisonPossible && pickupMethod === "livraison") setPickupMethod("retrait");
  }, [livraisonPossible, pickupMethod]);

  // Options réellement proposées. Tant que les conditions ne sont pas chargées
  // — ou si l'appel échoue — on retombe sur le catalogue global : le parcours
  // ne doit jamais se retrouver sans aucune option à cause d'un aléa réseau.
  // Lot 3b-2 : le serveur renvoie chaque option dans sa devise (celle du
  // pays) ; seules celles de la devise de l'annonce sont réservables (le
  // serveur refuse les autres, OPTIONS_DEVISE). Repli : grille du pays.
  const availableOptions = useMemo(() => {
    const parId = Object.fromEntries(OPTIONS_CATALOG.map((o) => [o.id, o]));
    if (!rentalConditions?.options?.length) {
      if (!deviseNative) return OPTIONS_SANS_REGLE;
      const grille = grilleDeDevise(grillesPays, deviseNative, vehicle?.country);
      if (!grille?.options) return [];
      return OPTIONS_SANS_REGLE
        .filter((o) => grille.options[o.id] != null)
        .map((o) => ({ ...o, price: Number(grille.options[o.id]) || 0 }));
    }
    return rentalConditions.options
      .filter((o) => parId[o.id])
      .filter((o) => !deviseNative || String(o.devise || "").toUpperCase() === deviseNative)
      .map((o) => ({ ...parId[o.id], price: o.pricePerDay, unit: o.unit || parId[o.id].unit }));
  }, [rentalConditions, deviseNative, grillesPays, vehicle?.country]);

  // Une option retirée par le partenaire ne doit pas rester cochée d'un choix
  // antérieur : elle serait facturée à l'affichage puis refusée au serveur.
  useEffect(() => {
    const proposees = new Set(availableOptions.map((o) => o.id));
    setSelectedOptions((prev) => {
      const nettoye = { ...prev };
      let change = false;
      for (const id of Object.keys(prev)) {
        if (prev[id] && !proposees.has(id)) { nettoye[id] = false; change = true; }
      }
      return change ? nettoye : prev;
    });
  }, [availableOptions]);
  // Fidélité — voir bookingController.createBooking pour le calcul autoritaire
  // (jamais confiance dans ce montant côté client, uniquement un aperçu).
  // Cochée par défaut : la remise part d'elle-même à la réservation suivante.
  // Le client peut décocher pour garder ses points — utile quand une location
  // plus chère est prévue, puisque le solde est intégralement consommé.
  const [applyPoints, setApplyPoints] = useState(true);

  /* ── STEP 3 : Paiement ─────────────────────────────────────────── */
  const [payMethod,      setPayMethod]      = useState("orange_money");
  const [mobileNumber,   setMobileNumber]   = useState(user?.phone || "");
  const [cardNumber,     setCardNumber]     = useState("");
  const [cardHolder,     setCardHolder]     = useState("");
  const [cardExpiry,     setCardExpiry]     = useState("");
  const [cardCvv,        setCardCvv]        = useState("");

  // Location (hors essai/leasing) : un seul moyen de paiement possible
  // (espèces) — voir `isRentalOnly`/`visiblePaymentMethods` plus bas. Corrige
  // le défaut "orange_money" dès que isTrial/isLeasing sont connus (dépendent
  // de vehicle/financingTerms, potentiellement résolus après le premier rendu).
  useEffect(() => {
    if (!isTrial && !isLeasing) setPayMethod("cash");
  }, [isTrial, isLeasing]);

  // Paiement en ligne (carte, Orange Money, Wave) proposé seulement si le serveur
  // l'accepte : paiements ouverts ET encaissement pour compte de tiers autorisé
  // (server/config/featureFlags.js, lus via GET /api/pricing/config). Fermé tant
  // que la config n'a pas répondu — le serveur refuserait de toute façon.
  const [paiementEnLigne, setPaiementEnLigne] = useState(false);
  useEffect(() => {
    let actif = true;
    fetch("/api/pricing/config").then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (actif && d) { setPaiementEnLigne(!!(d.paymentsEnabled && d.encaissementTiers)); setGrillesPays(d.grillesPays || null); } })
      .catch(() => {});
    return () => { actif = false; };
  }, []);
  // Moyen choisi devenu impossible (paiements fermés, ou prestataire non
  // autorisé dans le pays de l'annonce) : repli sur le premier moyen permis.
  useEffect(() => {
    const pays = vehicle?.country || catalogCountry || countryCode;
    const enLigneOk = paiementEnLigne && methodePermise(payMethod, pays);
    if (!METHODES_EN_LIGNE.includes(payMethod) || enLigneOk) return;
    const repli = PAYMENT_METHODS.find((pm) => !METHODES_EN_LIGNE.includes(pm.value) && methodePermise(pm.value, pays));
    setPayMethod(repli?.value || "cash");
  }, [paiementEnLigne, payMethod, vehicle?.country, catalogCountry, countryCode, methodePermise]);

  /* ── Infos partenaire ──────────────────────────────────────────── */
  const agencyName    = vehicle?.contactNom  || vehicle?.ownerName  || "Partenaire VIT AUTO";
  const agencyCity    = vehicle?.ville       || vehicle?.ownerCity  || "";
  const agencyAddress = vehicle?.adresse     || "";
  const agencyFull    = [agencyAddress, agencyCity].filter(Boolean).join(", ");

  /* ── Calculs financiers ────────────────────────────────────────── */
  const days = useMemo(() => {
    if (!form.startDate || !form.endDate) return 0;
    const s = new Date(form.startDate), e = new Date(form.endDate);
    if (isNaN(s) || isNaN(e)) return 0;
    const d = Math.ceil((e - s) / 86400000);
    return d > 0 ? d : 0;
  }, [form.startDate, form.endDate]);

  // Avant le choix des dates, l'estimation porte sur la durée minimale du
  // loueur et non sur une journée : « Total 320 DH » s'affichait pour une
  // voiture louée 2 jours minimum (26/12/2026). Base, options et promotions
  // sont estimées sur ce même nombre de jours.
  const dureeMin      = Math.max(1, Number(vehicle?.dureeMinLocation) || 1);
  const joursEstimes  = days > 0 ? days : dureeMin;
  const estimationMin = !isTrial && !isLeasing && days === 0 && dureeMin > 1;

  const optionsTotal = useMemo(() => {
    return availableOptions.reduce((acc, opt) => {
      if (!selectedOptions[opt.id]) return acc;
      return acc + (opt.unit === "rental" ? opt.price : opt.price * joursEstimes);
    }, 0);
  }, [selectedOptions, joursEstimes, availableOptions]);

  /* ── Créneau d'essai souhaité + détection de conflit (même durée fixe 1h
     que server/controllers/bookingController.js ESSAI_DURATION_MS — le
     serveur reste seul autoritaire, cette vérification n'est qu'un avertissement
     immédiat côté client) ─────────────────────────────────────────────── */
  const essaiStart = useMemo(() => {
    if (!form.preferredDate || !form.preferredTime) return null;
    const d = new Date(`${form.preferredDate}T${form.preferredTime}:00`);
    return isNaN(d.getTime()) ? null : d;
  }, [form.preferredDate, form.preferredTime]);

  const essaiEnd = useMemo(() => essaiStart ? new Date(essaiStart.getTime() + 60 * 60 * 1000) : null, [essaiStart]);

  const essaiConflict = useMemo(() => {
    if (!essaiStart || !essaiEnd) return null;
    return essaiOccupiedSlots.find((slot) => {
      const s = new Date(slot.date), e = new Date(slot.dateFin);
      return essaiStart < e && essaiEnd > s;
    }) || null;
  }, [essaiStart, essaiEnd, essaiOccupiedSlots]);

  const deliveryFee  = (pickupMethod === "livraison" && !isLeasing) ? (geoFee ?? 0) : 0;
  // Leasing = achat à mensualités : le seul montant exigé à la réservation est
  // l'apport initial fixé par le partenaire (financingTerms), jamais un prix/jour
  // (qui n'existe pas pour un véhicule en mode "Acheter") — voir bookingController.js
  // createBooking, qui calcule montantBase de la même façon côté serveur.
  // Meilleure règle de promotion pour la durée réellement sélectionnée
  // (affichage uniquement — même logique que VehicleCard.jsx/
  // server/utils/promotion.js ; le prix réellement facturé reste toujours
  // recalculé et autoritaire côté serveur dans createBooking).
  const promoBaseTotal = (vehicle?.pricePerDay || 0) * joursEstimes;
  const activePromo = selectBestPromotionRule(vehicle?.promotions, joursEstimes, promoBaseTotal);
  const promoActive = !!activePromo;
  // Tarification saisonnière (Vehicle.seasonalRates, voir src/utils/seasonalPricing.js) —
  // même calcul jour par jour que le serveur (bookingController.createBooking),
  // pour que l'estimation affichée avant envoi corresponde au montant réellement
  // facturé (apiData.booking.montantBase reste toujours autoritaire, voir plus bas).
  const baseTotal    = isLeasing
    ? (financingTerms?.apportInitial || 0)
    : computeSeasonalLocationTotal(vehicle, form.startDate, joursEstimes);
  // Fidélité — aperçu client uniquement (voir bookingController.createBooking
  // pour le plafond/débit réels et autoritaires côté serveur). Le taux et le
  // plafond viennent désormais d'une constante partagée plutôt que d'être
  // réécrits ici : un aperçu calculé avec un taux différent de celui du
  // serveur annoncerait au client une remise qu'il n'obtiendrait pas.
  // `loyaltyDiscountPreview` est en USD ; l'affichage passe par fmt() qui le
  // convertit dans la devise du client.
  // Lot 3b-2 : valeur d'un point dans la devise de l'annonce (grille fidélité
  // du pays : 100 points = uniteParPoint), comme bookingController.
  const unitePoint = deviseNative ? Number(grilleDeDevise(grillesPays, deviseNative, vehicle?.country)?.fidelite?.uniteParPoint) || 0 : null;
  const maxPointsUsable = deviseNative
    ? (unitePoint > 0 ? Math.max(0, Math.min(Number(user?.loyaltyPoints) || 0, Math.floor((baseTotal * MAX_LOYALTY_DISCOUNT_RATE) / (unitePoint / 100)))) : 0)
    : maxRedeemablePoints(user?.loyaltyPoints, baseTotal);
  const pointsToApply   = applyPoints ? maxPointsUsable : 0;
  const valeurPoints = (n) => (deviseNative ? arrondiDevise(n * unitePoint / 100, deviseNative) : pointsToUSD(n));
  const loyaltyDiscountPreview = valeurPoints(pointsToApply);
  // Reliquat conservé pour les réservations suivantes — le client doit voir
  // qu'il ne perd rien, sinon la case cochée par défaut inquiète plus qu'elle
  // ne sert.
  const pointsRestants  = Math.max(0, (user?.loyaltyPoints || 0) - maxPointsUsable);
  const totalToPay   = isTrial ? SERVICE_FEE
    : isLeasing ? baseTotal + SERVICE_FEE
    : Math.max(baseTotal + optionsTotal + deliveryFee + SERVICE_FEE - loyaltyDiscountPreview, 0);

  /* ── GPS ───────────────────────────────────────────────────────── */
  const handleDetectGPS = async () => {
    setGpsState("loading");
    setGpsError("");
    setPickupAddress("");
    setPickupPosition(null);
    setGeoDistance(null);
    setGeoFee(null);

    try {
      const pos = await new Promise((res, rej) =>
        getCurrentPosition(
          (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
          (e) => rej(new Error(e.code === 1 ? t("booking.gpsDeniedError") : t("booking.gpsUnavailableError"))),
          { enableHighAccuracy: true, timeout: 12000 }
        )
      );
      const result = await reverseGeocode(pos.lat, pos.lng);
      setPickupPosition(pos);
      setPickupAddress(result?.address || `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`);
      setDeliveryCity(result?.city || "");
      setDeliveryPostalCode(result?.postalCode || "");
      setGpsState("ok");
    } catch (err) {
      setGpsState("error");
      setGpsError(err.message);
    }
  };

  // Booking Engine — livraison (2026-09) : confirmation depuis le sélecteur
  // de carte (voir DeliveryMapPicker) — même état que la détection GPS/la
  // saisie manuelle, juste une 3e façon de le renseigner.
  const handleMapConfirm = ({ lat, lng, address, city, postalCode }) => {
    setPickupPosition({ lat, lng });
    setPickupAddress(address || "");
    setDeliveryCity(city || "");
    setDeliveryPostalCode(postalCode || "");
    setGpsState("ok");
    setShowMapPicker(false);
  };

  // Calcul frais livraison GPS
  useEffect(() => {
    if (!pickupPosition || pickupMethod !== "livraison") { setGeoDistance(null); setGeoFee(null); setGeoErreur(null); return; }
    const compute = async () => {
      setGeoFeeLoading(true);
      setGeoErreur(null);
      setFraisAConvenir(false);
      try {
        const res = await fetch(`/api/geo/delivery-fee?clientLat=${pickupPosition.lat}&clientLng=${pickupPosition.lng}&vehicleId=${vehicle?._id || vehicle?.id || ""}`);
        const data = await res.json().catch(() => null);
        if (res.ok && data?.horsZone) {
          setGeoDistance(data.distanceKm ?? null); setGeoFee(null);
          setGeoErreur("Votre adresse est au-delà de la zone de livraison de ce loueur : choisissez le retrait en agence.");
        } else if (res.ok && data?.fee != null) {
          setGeoDistance(data.distanceKm); setGeoFee(data.fee);
        } else if (data?.code === "LIVRAISON_NON_PROPOSEE") {
          setGeoFee(null); setGeoErreur(data.message);
        } else if (data?.code === "ADRESSE_DEPART_INCONNUE") {
          // Ni l'annonce ni l'agence n'ont d'adresse localisée : aucun montant
          // ne peut être calculé — le dire, plutôt que « Calculé à la confirmation ».
          setGeoFee(null); setFraisAConvenir(true);
        } else {
          setGeoFee(null);
        }
      } catch { setGeoFee(null); }
      setGeoFeeLoading(false);
    };
    compute();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickupPosition, pickupMethod]);

  /* ── Soumission finale ─────────────────────────────────────────── */
  // Dépendances volontairement vides : la référence est attribuée UNE fois à
  // l'ouverture du formulaire et ne doit jamais changer en cours de saisie —
  // c'est elle qui figure sur le reçu et dans les échanges avec le partenaire.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bookingRef = useMemo(() => generateBookingRef(isTrial ? "essai" : isLeasing ? "leasing" : "location"), []);

  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = useCallback(async () => {
    // Bug réel corrigé (audit) : rien n'empêchait un double-clic/double-tap
    // rapide (fréquent en fin de tunnel de paiement mobile) de déclencher deux
    // POST /api/bookings pour la même réservation — seul l'attribut
    // disabled={submitting} du bouton protégeait, mais React ne le reflète à
    // l'écran qu'au rendu suivant, laissant une fenêtre réelle pour un double
    // appel avant que le bouton ne soit visuellement désactivé.
    if (submitting) return;
    // Booking Engine (2026-09) : POST /api/bookings exige désormais un compte
    // (voir routes/bookings.js) — la réservation invité n'est plus possible.
    if (!token) {
      navigate("/login", { state: { from: { pathname: location.pathname + location.search } } });
      return;
    }
    setSubmitting(true);

    const finalPickup = pickupMethod === "retrait"
      ? `Retrait agence — ${agencyFull || "adresse communiquée"}`
      : pickupAddress;

    const commissionRate   = (isTrial || isLeasing) ? 0.03 : 0.15;
    const commissionAmount = Math.round(baseTotal * commissionRate);
    const partnerPayout    = Math.max(baseTotal - commissionAmount - SERVICE_FEE, 0);

    const bookingData = {
      id:           Date.now(),
      reference:    bookingRef,
      userId:       user?.id || user?._id,
      vehicleId:    vehicle?._id || vehicle?.id,
      vehicleName:  vehicle?.title || vehicle?.name,
      vehicleMode:  vehicle?.mode,
      vehicleType:  vehicle?.type || vehicle?.vehicleType || "Voiture",
      pricePerDay:  vehicle?.pricePerDay,
      // Devise de l'annonce et prix saisi : le contrat affiche les montants
      // tels que le partenaire les a fixés (pas reconvertis au taux du jour).
      devise:             deviseAnnonce,
      pricePerDayEntered: vehicle?.pricePerDayEntered,
      priceEntryCurrency: vehicle?.priceEntryCurrency,
      // Le bailleur est le partenaire ; VIT AUTO n'est que la plateforme.
      partnerName:  vehicle?.contactNom || vehicle?.ownerName || "",
      partnerCity:  vehicle?.ville || vehicle?.ownerCity || "",
      partnerIdentiteVerifiee: vehicle?.identiteVerifiee === true,
      type:        isTrial ? "essai" : isLeasing ? "leasing" : "location",
      status:       "pending",
      createdAt:    new Date().toISOString(),
      // Champs top-level pour BookingSuccess + normalizeBackendBooking
      firstName:    form.firstName,
      lastName:     form.lastName,
      email:        form.email,
      phone:        form.phone,
      clientInfo: {
        firstName: form.firstName,
        lastName:  form.lastName,
        email:     form.email,
        phone:     form.phone,
      },
      kycVerified:    kycOk,
      kycScore:       kycScore,
      kycBadge:       kycBadge.badge,
      // Location specifics
      ...(!isTrial && !isLeasing ? {
        startDate:      form.startDate,
        endDate:        form.endDate,
        days,
        pickupMethod,
        pickupLocation: finalPickup,
        pickupAddress:  finalPickup,
        pickupPosition: pickupMethod === "livraison" ? pickupPosition : null,
        deliveryFee,
        geoDistance,
        selectedOptions,           // clé utilisée par BookingSuccess
        options:        selectedOptions, // clé utilisée par VehicleContext
        optionsTotal,
        baseTotal,
        montantTotal:   totalToPay,
        total:          totalToPay,
        fraisService: SERVICE_FEE,
        commissionRate,
        commissionAmount,
        partnerPayout,
        // Estimation d'affichage uniquement — la valeur autoritaire est celle
        // renseignée par le partenaire (vehicle.caution), jamais un pourcentage
        // du total. Écrasée par la vraie valeur serveur juste après la création
        // (voir plus bas, apiData.booking.cautionAmount).
        cautionAmount:  vehicle?.caution || 0,
        paidWith:       payMethod,
        mobileNumber:   ["orange_money","wave","mtn","moov"].includes(payMethod) ? mobileNumber : undefined,
      } : {}),
      // Essai specifics
      ...(isTrial ? {
        preferredDate:  form.preferredDate,
        preferredTime:  form.preferredTime,
        notes:          form.notes || "",
        fraisService: SERVICE_FEE,
        montantTotal:   SERVICE_FEE,
        total:          SERVICE_FEE,
      } : {}),
      // Leasing/Crédit specifics
      ...(isLeasing ? {
        leasing: {
          financingType,
          apportInitial: financingTerms?.apportInitial || 0,
          mensualite:    financingTerms?.mensualite    || 0,
          duree:         financingTerms?.duree         || 36,
          tauxInteret:   financingTerms?.tauxInteret   || 8,
          totalLeasing:  (financingTerms?.apportInitial || 0) + (financingTerms?.mensualite || 0) * (financingTerms?.duree || 36),
        },
        fraisService: SERVICE_FEE,
        montantTotal:   totalToPay,
        total:          totalToPay,
      } : {}),
    };

    addBooking(bookingData);

    try {
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const payload = {
        type:       bookingData.type,
        reference:  bookingRef,
        vehicleId:  vehicle?._id || vehicle?.id,
        // Fidélité — voir bookingController.createBooking pour le calcul
        // autoritaire (plafond 20% de montantBase, débit atomique conditionnel).
        // pointsToApply reste purement indicatif côté client pour l'aperçu affiché.
        ...(!isTrial && !isLeasing && pointsToApply > 0 ? { pointsToRedeem: pointsToApply } : {}),
        clientInfo: {
          ...bookingData.clientInfo,
          kycStatus: kycStatus,
          kycScore:  kycScore,
          kycBadge:  kycBadge.badge,
          kycVerified: kycOk,
        },
        // Documents liés à LA RÉSERVATION (restructuration 2026-09) — voir
        // bookingController.createBooking. Rien à envoyer si le client est
        // déjà kycStatus VERIFIE (ancien parcours /kyc) ou hors location.
        ...(showDocumentStep && (idFrontImage || licenseFrontImage) ? {
          documents: {
            ...(idFrontImage ? { identity: { type: idType, frontImage: idFrontImage, backImage: idBackImage || undefined } } : {}),
            ...(licenseFrontImage ? { license: { frontImage: licenseFrontImage, backImage: licenseBackImage || undefined } } : {}),
          },
        } : {}),
        ...((!isTrial && !isLeasing) ? {
          location: {
            startDate:      form.startDate,
            endDate:        form.endDate,
            days,
            pickupMethod,
            pickupLocation: finalPickup,
            pickupPosition: pickupMethod === "livraison" && pickupPosition
              ? { ...pickupPosition, address: pickupAddress, city: deliveryCity || null, postalCode: deliveryPostalCode || null, instructions: deliveryInstructions || null }
              : null,
            options:        selectedOptions,
          },
          payment: {
            method:       payMethod,
            mobileNumber: mobileNumber || undefined,
            // Seuls les 4 derniers chiffres quittent le navigateur — le numéro complet
            // n'a besoin d'exister que côté client (aucune passerelle réelle ne le
            // consomme ici) ; le transmettre au serveur mettrait inutilement la
            // plateforme dans le périmètre PCI-DSS.
            cardLast4:    cardNumber ? cardNumber.replace(/\s/g, "").slice(-4) : undefined,
            cardHolder:   cardHolder || undefined,
          },
        } : {}),
        ...(isTrial ? {
          essai: {
            preferredDate: form.preferredDate,
            preferredTime: form.preferredTime,
            notes:         form.notes || "",
          },
        } : {}),
        // Leasing : apport initial (seul montant exigé à la réservation, voir
        // bookingController.createBooking) + moyen de paiement de cet apport —
        // sans ce bloc, ni le montant ni le mode de paiement n'atteignaient
        // jamais le serveur et la réservation était enregistrée à 0 FCFA.
        ...(isLeasing ? {
          leasing: {
            financingType,
            apportInitial: financingTerms?.apportInitial || 0,
            mensualite:    financingTerms?.mensualite    || 0,
            duree:         financingTerms?.duree         || 36,
            tauxInteret:   financingTerms?.tauxInteret   || 8,
            totalLeasing:  (financingTerms?.apportInitial || 0) + (financingTerms?.mensualite || 0) * (financingTerms?.duree || 36),
            // Le serveur relit les conditions sur l'annonce (2026-12-13) ;
            // seule la situation déclarée du client vient d'ici.
            demandeFinancement: 2,
            situation: { profession: situation.profession.trim(), revenusMensuels: Number(situation.revenusMensuels), anciennete: situation.anciennete },
          },
          // Aucun moyen de paiement transmis : l'apport et les mensualités se
          // règlent directement auprès du partenaire ou de l'organisme de
          // financement (référentiel financier v1.0, Q6) — jamais sur VIT AUTO.
        } : {}),
      };

      const apiRes = await fetch("/api/bookings", { method: "POST", headers, body: JSON.stringify(payload) });
      const apiData = await apiRes.json().catch(() => ({}));
      // Si la réponse contient un bookingId serveur, le mémoriser
      if (apiRes.ok && apiData.booking?._id) {
        bookingData.serverBookingId = apiData.booking._id;
        bookingData.reference       = apiData.booking.reference || bookingRef;
        bookingData.status          = apiData.booking.status    || "pending";
        // Le serveur reste seul autoritaire pour tout montant recalculé
        // (promotion, frais de livraison, caution) — on écrase les estimations
        // client par les vraies valeurs renvoyées, pour que la page de
        // confirmation et le suivi n'affichent jamais un chiffre différent de
        // ce qui a réellement été enregistré/facturé.
        if (apiData.booking.montantBase    != null) bookingData.baseTotal       = apiData.booking.montantBase;
        if (apiData.booking.montantOptions != null) bookingData.optionsTotal    = apiData.booking.montantOptions;
        if (apiData.booking.montantTotal   != null) { bookingData.montantTotal = apiData.booking.montantTotal; bookingData.total = apiData.booking.montantTotal; }
        if (apiData.booking.cautionAmount  != null) bookingData.cautionAmount   = apiData.booking.cautionAmount;
        if (apiData.booking.location?.deliveryFee != null) bookingData.deliveryFee = apiData.booking.location.deliveryFee;
        if (apiData.booking.commissionAmount != null) bookingData.commissionAmount = apiData.booking.commissionAmount;
        if (apiData.booking.partnerPayout    != null) bookingData.partnerPayout    = apiData.booking.partnerPayout;
        // Devise des montants serveur ci-dessus (lot 3, 2026-12-03 : la
        // réservation est tenue dans la devise de l'annonce, DH au Maroc).
        bookingData.montantsDevise = apiData.booking.devise || "USD";
        bookingData.isFirstBooking = !!apiData.isFirstBooking;

        // Paiement en ligne (carte/Orange Money/Wave) : redirection vers la
        // page de paiement hébergée par le fournisseur (ou le mode simulé si
        // aucun compte marchand n'est configuré — voir server/services/payment/).
        // Les autres méthodes (cash, mtn/moov manuel...) gardent le parcours
        // existant : confirmation immédiate, règlement géré manuellement par la suite.
        if (!isTrial && !isLeasing && ["card", "orange_money", "wave"].includes(payMethod)) {
          let paymentInitFailed = false;
          try {
            const { ok: initOk, data: initData } = await initierPaiement({ headers, body: { bookingId: apiData.booking._id, method: payMethod } });
            if (initOk) {
              window.location.href = initData.checkoutUrl;
              return;
            }
            paymentInitFailed = true;
          } catch {
            paymentInitFailed = true;
          }
          // La réservation existe bien côté serveur (statut "pending"), mais le
          // paiement en ligne n'a pas pu être initié — le client doit le savoir
          // au lieu de croire sa réservation payée (voir BookingSuccess.jsx qui
          // affiche l'avertissement correspondant via payment.initFailed).
          if (paymentInitFailed) {
            toastError(t("booking.paymentGatewayDownError"));
            setSubmitting(false);
            navigate("/booking/success", { state: { booking: bookingData, trial: isTrial, payment: { paymentMethod: payMethod, mobileNumber, initFailed: true } } });
            return;
          }
        }
      } else {
        // Le serveur a répondu mais a refusé la création (véhicule indisponible,
        // KYC insuffisant, créneau déjà pris, etc.) — ne jamais afficher l'écran
        // "Réservation confirmée" tant qu'aucune réservation n'existe en base.
        removeLocalBooking(bookingRef);
        // Adresse pas encore confirmée (code à la 1re réservation, lot B) : la
        // fenêtre de confirmation s'ouvre sur place (utils/fetchSession.js) et
        // le formulaire reste rempli — pas de message d'erreur ni de changement de page.
        if (apiData.code === "VERIFICATION_LEVEL_1_REQUIRED") { setSubmitting(false); return; }
        toastError(apiData.message || t("booking.submitFailedGenericError"));
        // Booking Engine (2026-09) — dirige directement vers l'écran de
        // vérification concerné plutôt que de laisser le client deviner quoi
        // faire à partir du seul message d'erreur.
        if (apiData.code === "VERIFICATION_LEVEL_2_REQUIRED") navigate("/kyc");
        setSubmitting(false);
        return;
      }
    } catch {
      // Bug réel corrigé (audit) : ce catch était vide et l'exécution retombait
      // sur la navigation de succès juste en dessous — une vraie panne réseau
      // (pas juste un refus serveur) affichait quand même "Réservation
      // confirmée" alors qu'aucune requête n'avait jamais abouti. Même
      // traitement que le refus serveur explicite ci-dessus : jamais de faux
      // succès, retrait de la réservation optimiste fantôme.
      removeLocalBooking(bookingRef);
      toastError(t("booking.networkLostError"));
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    navigate("/booking/success", { state: { booking: bookingData, trial: isTrial, payment: { paymentMethod: payMethod, mobileNumber } } });
  }, [submitting, form, pickupMethod, pickupAddress, pickupPosition, deliveryCity, deliveryPostalCode, deliveryInstructions, selectedOptions, payMethod, mobileNumber, cardNumber, cardHolder, days, deliveryFee, geoDistance, baseTotal, optionsTotal, totalToPay, kycOk, kycScore, kycBadge, bookingRef, isTrial, isLeasing, financingType, financingTerms, vehicle, token, user, addBooking, removeLocalBooking, navigate, location, agencyFull, toastError, showDocumentStep, idType, idFrontImage, idBackImage, licenseFrontImage, licenseBackImage, pointsToApply, kycStatus, deviseAnnonce, situation, t]);

  /* ════════════════════════════════════════════════════════════════
     RENDU
     ════════════════════════════════════════════════════════════════ */

  if (!vehicle) {
    return (
      <div className={styles.page}>
        <div className={styles.emptyState}>
          <span><Ico e="🚗" /></span>
          <h2>{t("booking.vehicleNotFoundTitle")}</h2>
          <p>{t("booking.vehicleNotFoundDesc")}</p>
          <button className={styles.primaryBtn} onClick={() => navigate("/catalogue")}>{t("booking.backToCatalogue")}</button>
        </div>
      </div>
    );
  }

  // Restreint les moyens de paiement à ceux permis par l'admin pour le pays du
  // véhicule : moyens du pays (CountryConfig.paymentMethods) et, en ligne,
  // prestataires autorisés dans ce pays (CurrencyContext.methodePermise).
  const paysAnnonce = vehicle.country || catalogCountry || countryCode;
  // Décision produit (2026-09) : la location (hors essai/leasing, voir `type`
  // ci-dessus) passe exclusivement en espèces en attendant la configuration
  // des vraies clés de paiement — bookingController.createBooking applique le
  // même filet côté serveur, indépendamment de ce que ce composant envoie.
  // Le périmètre vit dans src/constants/paiement.js, miroir du serveur : il
  // couvrait la seule location, et les activités de loisir y échappaient.
  const isRentalOnly = especesUniquement(isTrial ? "essai" : isLeasing ? "leasing" : "location");
  // Essai, leasing, crédit : aucun paiement ne passe par VIT AUTO — l'étape
  // « Paiement » n'affiche qu'une information, aucune grille de moyens.
  const sansPaiement = isTrial || isLeasing;
  const visiblePaymentMethods = (isRentalOnly
    ? PAYMENT_METHODS.filter((pm) => pm.value === "cash")
    : PAYMENT_METHODS.filter((pm) => methodePermise(pm.value, paysAnnonce))
  ).filter((pm) => paiementEnLigne || !METHODES_EN_LIGNE.includes(pm.value));
  // Étape « Paiement » (2026-12-02) : elle ne s'affiche que s'il y a un VRAI
  // choix à faire. Location (espèces chez le partenaire), essai, financement :
  // ce n'était qu'un écran d'information, un clic de plus avant le
  // récapitulatif — l'information passe dans le récapitulatif.
  const etapePaiementUtile = !sansPaiement && !isRentalOnly && visiblePaymentMethods.length > 1;
  // Pas d'étape « Options » pour un essai ni un financement : les options
  // (GPS, siège enfant…, tarifées à la journée) ne concernent que la location,
  // et le serveur ne les compte que pour `type === "location"` — elles
  // s'affichaient puis disparaissaient sans prévenir.
  const sansOptions = isLeasing || isTrial;

  // Annonce de démonstration : jamais réservable (refus serveur ANNONCE_DEMONSTRATION).
  if (vehicle?.demo) {
    return (
      <div className={styles.page}>
        <div className={styles.content}><BandeauDemo /></div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* ── Contenu principal ───────────────────────────── */}
      <div className={styles.content}>
        <h1 className={styles.pageTitle}>
          {isTrial ? t("booking.titleTrial") : isLeasing ? (financingType === "credit" ? t("booking.titleCredit") : t("booking.titleLeasing")) : t("booking.titleRental")}
        </h1>

        {/* KYC Badge */}
        <div className={styles.barreIdentite}>
          {etatIdentite}
          {/* « Réf. future » retirée (26/12/2026) : une référence provisoire, que le
              serveur peut remplacer, n'apprend rien au client avant sa demande ;
              la vraie référence s'affiche sur la confirmation. */}
        </div>

        {/* ── Progress steps ──────────────────────────── */}
        <div className={styles.stepIndicator}>
          {STEPS.map((s) => (
            <div
              key={s.id}
              className={`${styles.stepBtn} ${step === s.id ? styles.stepActive : ""} ${step > s.id ? styles.stepDone : ""}`}
            >
              {step > s.id ? "✓ " : ""}{t(s.id === 1 ? (isTrial ? "booking.etape1Essai" : isLeasing ? "booking.etape1Financement" : "booking.etape1") : s.label)}
            </div>
          ))}
        </div>

        {/* ════ ÉTAPE 1 — DATES & PRISE EN CHARGE ════════ */}
        {step === 1 && (
          <div className={styles.section}>
            {/* Documents annoncés DÈS LE DÉBUT (et non découverts au dernier
                écran) : ils dépendent du véhicule choisi — un véhicule avec
                chauffeur ne demande pas de permis. Le client sait ainsi
                immédiatement s'il peut aller au bout, au lieu de remplir tout
                le parcours pour se heurter à la demande finale. */}
            {showDocumentStep && (
              <div style={{ background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", marginBottom: 18 }}>
                <div style={{ fontWeight: 800, fontSize: ".88rem", color: "#0f1b3f", marginBottom: 6 }}>
                  <Ico e="🪪" /> Documents à préparer pour {isTrial ? "cet essai" : "cette réservation"}
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: ".83rem", color: "#475569", lineHeight: 1.7 }}>
                  <li>
                    Pièce d'identité ou passeport
                    {identitySatisfied && <span style={{ color: "#059669", fontWeight: 700 }}> — déjà fournie ✓</span>}
                  </li>
                  {needsLicenseDoc && (
                    <li>
                      Permis de conduire{vehicle?.withDriver ? "" : " (véhicule conduit par vous-même)"}
                      {licenseSatisfied && !licenseExpired && <span style={{ color: "#059669", fontWeight: 700 }}> — déjà fourni ✓</span>}
                      {licenseExpired && <span style={{ color: "#b45309", fontWeight: 700 }}> — celui de votre profil a expiré</span>}
                    </li>
                  )}
                  {!needsLicenseDoc && vehicle?.withDriver && (
                    <li style={{ color: "#059669" }}>Permis non requis — ce véhicule est fourni avec chauffeur</li>
                  )}
                </ul>
                <div style={{ fontSize: ".78rem", color: "#94a3b8", marginTop: 8 }}>
                  Ils vous seront demandés à l'étape « Vos informations », pour conclure {isTrial ? "la demande" : "la réservation"}. Le partenaire les recevra avec votre {isTrial ? "demande" : "réservation"} et n'aura jamais à vous les redemander.
                </div>
              </div>
            )}

            {isLeasing ? (
              <>
              <h3 className={styles.sectionTitle}>{t("booking.leasingConditionsTitle")}</h3>
              <p className={styles.optionsNote} style={{ marginBottom: 12 }}>
                {t("booking.leasingConditionsNote")}
              </p>
              <div className={styles.confirmRows}>
                <div className={styles.confirmRow}><span>{t("booking.downPaymentLabel")}</span><strong>{fmt(financingTerms?.apportInitial || 0)}</strong></div>
                <div className={styles.confirmRow}><span>{t("booking.monthlyPaymentLabel")}</span><strong>{fmt(financingTerms?.mensualite || 0)} / {t("booking.monthLabel")}</strong></div>
                <div className={styles.confirmRow}><span>{t("booking.durationLabel")}</span><strong>{financingTerms?.duree || 36} {t("booking.durationMonthsSuffix")}</strong></div>
                <div className={styles.confirmRow}><span>{t("booking.interestRateLabel")}</span><strong>{financingTerms?.tauxInteret || 8}% / {t("booking.yearLabel")}</strong></div>
                {financingTerms?.description && (
                  <div className={styles.confirmRow}><span>{t("booking.financingConditionsLabel")}</span><strong>{financingTerms.description}</strong></div>
                )}
              </div>
              {resumeOffreFinancement(financingTerms, financingType, fmt).length > 0 && (
                <ul data-testid="bon-a-savoir-financement" className={styles.optionsNote} style={{ margin: "12px 0 0", paddingLeft: 18 }}>
                  {resumeOffreFinancement(financingTerms, financingType, fmt).map((l) => <li key={l}>{l}</li>)}
                </ul>
              )}
              <label className={styles.optionCard} style={{ marginTop: 16, cursor: "pointer" }}>
                <input type="checkbox" className={styles.optionCheckbox}
                  checked={leasingAccepted}
                  onChange={(e) => setLeasingAccepted(e.target.checked)} />
                <span>{t("booking.leasingAcceptCheckboxLabel")}</span>
              </label>
              </>
            ) : isTrial ? (
              <>
              <h3 className={styles.sectionTitle}>{t("booking.trialDateTitle")}</h3>
              <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
                {t("booking.trialDateNote")}
              </p>
              <div className={styles.row}>
                <label className={styles.label}>
                  {t("booking.preferredDateLabel")}
                  <input className={styles.input} type="date" value={form.preferredDate}
                    min={new Date().toISOString().split("T")[0]}
                    onChange={(e) => setForm({ ...form, preferredDate: e.target.value })} required />
                </label>
                <label className={styles.label}>
                  {t("booking.preferredTimeLabel")}
                  <input className={styles.input} type="time" value={form.preferredTime}
                    onChange={(e) => setForm({ ...form, preferredTime: e.target.value })} required />
                </label>
              </div>
              {essaiConflict && (
                <div className={styles.blockedNotice}>
                  {t("booking.trialSlotConflict", { date: new Date(essaiConflict.date).toLocaleString("fr-FR") })}
                </div>
              )}
              <textarea className={styles.textarea} placeholder={t("booking.notesPlaceholder")}
                value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </>
            ) : (
              <>
              <h3 className={styles.sectionTitle}>{t("booking.rentalDatesTitle")}</h3>
              {blockedDays.length > 0 && (
                <div className={styles.blockedNotice}>
                  {t("booking.blockedDaysNotice", { n: blockedDays.length })}
                </div>
              )}
              <div className={styles.row}>
                <label className={styles.label}>
                  {t("booking.startDateLabel")}
                  <input className={`${styles.input} ${form.startDate && blockedSet.has(form.startDate) ? styles.inputBlocked : ""}`}
                    type="date" value={form.startDate} min={new Date().toISOString().split("T")[0]}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
                  {form.startDate && blockedSet.has(form.startDate) && <span className={styles.blockedMsg}>{t("booking.dateBlockedMsg")}</span>}
                </label>
                <label className={styles.label}>
                  {t("booking.endDateLabel")}
                  <input className={`${styles.input} ${form.endDate && blockedSet.has(form.endDate) ? styles.inputBlocked : ""}`}
                    type="date" value={form.endDate} min={form.startDate || new Date().toISOString().split("T")[0]}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })} required />
                  {form.endDate && blockedSet.has(form.endDate) && <span className={styles.blockedMsg}>{t("booking.dateBlockedMsg")}</span>}
                </label>
              </div>
              {days > 0 && <p className={styles.daysLabel}>{t("booking.daysCountLabel", { n: days })}</p>}
              {days > 0 && days < (vehicle?.dureeMinLocation || 1) && (
                <p className={styles.errorMsg}>{t("booking.minDurationError", { n: vehicle.dureeMinLocation })}</p>
              )}

              {/* Mode prise en charge */}
              <h3 className={styles.sectionTitle}>{t("booking.pickupModeTitle")}</h3>
              <div className={styles.pickupCards} role="radiogroup" aria-label={t("booking.pickupModeTitle")}>
                <div
                  className={`${styles.pickupCard} ${pickupMethod === "retrait" ? styles.pickupCardActive : ""}`}
                  role="radio" aria-checked={pickupMethod === "retrait"} tabIndex={0}
                  onClick={() => setPickupMethod("retrait")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPickupMethod("retrait"); } }}
                >
                  <span><Ico e="🏢" /></span>
                  <div>
                    <strong>{t("booking.pickupAgencyLabel")}</strong>
                    <span>{t("booking.pickupAgencyFreeDesc", { address: agencyFull || t("booking.addressAfterConfirmation") })}</span>
                  </div>
                  <div className={styles.radioIndicator}>{pickupMethod === "retrait" ? "●" : "○"}</div>
                </div>
                {/* Livraison au choix du loueur (2026-12-12) : absente s'il ne livre pas. */}
                {livraisonPossible && (
                <div
                  className={`${styles.pickupCard} ${pickupMethod === "livraison" ? styles.pickupCardActive : ""}`}
                  role="radio" aria-checked={pickupMethod === "livraison"} tabIndex={0}
                  onClick={() => setPickupMethod("livraison")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPickupMethod("livraison"); } }}
                >
                  <span><Ico e="🚚" /></span>
                  <div>
                    <strong>{t("booking.pickupDeliveryLabel")}</strong>
                    <span>{t("booking.pickupDeliveryDesc")}</span>
                  </div>
                  <div className={styles.radioIndicator}>{pickupMethod === "livraison" ? "●" : "○"}</div>
                </div>
                )}
              </div>
              {!livraisonPossible && <p className={styles.distanceLabel}>Ce loueur ne livre pas ce véhicule : retrait en agence uniquement.</p>}

              {pickupMethod === "livraison" && (
                <div className={styles.deliveryBlock}>
                  <div className={styles.deliveryModeRow}>
                    <button
                      type="button"
                      className={`${styles.gpsBtn} ${gpsState === "ok" ? styles.gpsBtnOk : ""}`}
                      onClick={handleDetectGPS}
                      disabled={gpsState === "loading"}
                    >
                      {gpsState === "loading" ? t("booking.gpsDetecting") : gpsState === "ok" ? t("booking.gpsDetected") : t("booking.gpsUseMyPosition")}
                    </button>
                    <button type="button" className={styles.gpsBtn} onClick={() => setShowMapPicker(true)}>
                      {t("booking.chooseOnMap")}
                    </button>
                  </div>
                  {gpsError && <p className={styles.errorMsg}><Ico e="⚠" /> {gpsError}</p>}
                  <input
                    type="text"
                    className={styles.input}
                    placeholder={t("booking.deliveryAddressPlaceholder")}
                    value={pickupAddress}
                    onChange={(e) => { setPickupAddress(e.target.value); if (!e.target.value) { setPickupPosition(null); setGeoDistance(null); setGeoFee(null); } }}
                  />
                  <div className={styles.deliveryFieldsRow}>
                    <input
                      type="text" className={styles.input} placeholder={t("booking.cityPlaceholder")}
                      value={deliveryCity} onChange={(e) => setDeliveryCity(e.target.value)}
                    />
                    <input
                      type="text" className={styles.input} placeholder={t("booking.postalCodePlaceholder")}
                      value={deliveryPostalCode} onChange={(e) => setDeliveryPostalCode(e.target.value)}
                    />
                  </div>
                  <input
                    type="text" className={styles.input} placeholder={t("booking.deliveryInstructionsPlaceholder")}
                    value={deliveryInstructions} onChange={(e) => setDeliveryInstructions(e.target.value)}
                  />
                  {showMapPicker && (
                    <DeliveryMapPicker
                      initialPosition={pickupPosition}
                      fallbackCenter={vehicle?.coordonnees}
                      onConfirm={handleMapConfirm}
                      onClose={() => setShowMapPicker(false)}
                    />
                  )}
                  {pickupMethod === "livraison" && (
                    <div className={styles.deliveryFeeBox}>
                      <div className={styles.deliveryFeeRow}>
                        <span>{t("booking.deliveryFeeLabel")}</span>
                        {geoFeeLoading ? <span>{t("booking.calculating")}</span>
                          : geoFee != null ? <strong className={styles.feeAmount}>{fmt(deliveryFee)}</strong>
                          : fraisAConvenir ? <span className={styles.feePending}>{t("booking.deliveryFeeToAgree")}</span>
                          : pickupPosition && !geoErreur ? <span className={styles.feePending}>Calculé à la confirmation</span>
                          : <span className={styles.feePending}>{t("booking.enableGpsToCalculate")}</span>}
                      </div>
                      {geoErreur && <p className={styles.errorMsg} role="alert"><Ico e="⚠" /> {geoErreur}</p>}
                      {geoDistance && <p className={styles.distanceLabel}>{t("booking.estimatedDistance", { km: geoDistance })}</p>}
                    </div>
                  )}
                </div>
              )}

              {pickupMethod === "retrait" && agencyFull && (
                <div className={styles.agencyCard}>
                  <span><Ico e="📍" /></span>
                  <div>
                    <strong>{agencyName}</strong>
                    <span>{agencyFull}</span>
                    {/* Règle appliquée site large : l'appel ne pointe jamais vers le
                        partenaire ni n'affiche son numéro, uniquement le service
                        client VIT AUTO dédié au pays de l'annonce. */}
                    <a href={`tel:${getCustomerServiceContact(vehicle?.country).tel}`} className={styles.agencyPhone}>
                      {t("booking.callCustomerService")}
                    </a>
                  </div>
                  <div className={styles.freeBadge}>{t("booking.freeLabel")}</div>
                </div>
              )}
              </>
            )}

            {/* Options de location : choisies avec les dates (parcours en 3
                étapes, 22/12/2026). Ni essai ni financement. */}
            {!sansOptions && availableOptions.length > 0 && (
              <>
              <h3 className={styles.sectionTitle}>{t("booking.optionsTitle")}</h3>
              <p className={styles.optionsNote}>
                {t("booking.optionsRateNote", { n: joursEstimes })}
                {availableOptions.some((o) => o.unit === "rental") && ` · ${t("booking.optionsFlatNote")}`}
              </p>

              <div className={styles.optionsGrid}>
                {availableOptions.map((opt) => (
                  <label key={opt.id} className={`${styles.optionCard} ${selectedOptions[opt.id] ? styles.optionCardActive : ""}`}>
                    <input type="checkbox" className={styles.optionCheckbox}
                      checked={selectedOptions[opt.id]}
                      onChange={(e) => setSelectedOptions({ ...selectedOptions, [opt.id]: e.target.checked })} />
                    <span className={styles.optionIcon}><Ico e={opt.icon} /></span>
                    <div className={styles.optionInfo}>
                      <strong>{t(opt.label)}</strong>
                      <span>{t(opt.unit === "rental" ? "booking.optionPricePerRental" : "booking.optionPricePerDay", { price: fmt(opt.price) })}</span>
                    </div>
                    {selectedOptions[opt.id] && <span className={styles.optionCheck}>✓</span>}
                  </label>
                ))}
              </div>

              {optionsTotal > 0 && (
                <div className={styles.optionsTotalBar}>
                  {t("booking.optionsSelectedTotal")}<strong>{fmt(optionsTotal)}</strong>
                </div>
              )}
              </>
            )}

            <div className={styles.actionRow}>
              <div />
              <button
                className={styles.primaryBtn}
                onClick={() => setStep(2)}
                disabled={
                  (isLeasing && !leasingAccepted) ||
                  (!isTrial && !isLeasing && (!form.startDate || !form.endDate || days <= 0 || days < (vehicle?.dureeMinLocation || 1))) ||
                  (isTrial && (!form.preferredDate || !form.preferredTime || !!essaiConflict)) ||
                  (!isLeasing && pickupMethod === "livraison" && !pickupAddress.trim())
                }
              >
                {t("booking.next")}
              </button>
            </div>
          </div>
        )}

        {/* ════ ÉTAPE 2 — VOS INFORMATIONS ═══════════════ */}
        {step === 2 && (
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>{t("booking.step1ContactTitle")}</h3>
            <div className={styles.row}>
              <input className={styles.input} type="text"  placeholder={t("booking.firstNamePlaceholder")} value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })} required />
              <input className={styles.input} type="text"  placeholder={t("booking.lastNamePlaceholder")} value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })} required />
            </div>
            <div className={styles.row}>
              <input className={styles.input} type="email" placeholder={t("booking.emailPlaceholder")} value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              <input className={styles.input} type="tel"   placeholder={t("booking.phonePlaceholder")} value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </div>

            {isLeasing && (
              <>
              <h3 className={styles.sectionTitle} style={{ marginTop: 18 }}>Votre situation</h3>
              <p className={styles.optionsNote} style={{ marginBottom: 12 }}>
                Déclarative, pour que le vendeur étudie votre demande avec son organisme. Aucun document n'est demandé ici : l'organisme vous indiquera les pièces à fournir.
              </p>
              <div className={styles.row}>
                <label className={styles.label}>
                  Profession *
                  <input id="fin-profession" className={styles.input} value={situation.profession} maxLength={80} placeholder="Ex : enseignant, commerçant…"
                    onChange={(e) => setSituation((p) => ({ ...p, profession: e.target.value }))} />
                </label>
                <label className={styles.label}>
                  Revenus mensuels nets ({vehicle?.prixDevise || vehicle?.currency || ""}) *
                  <input id="fin-revenus" className={styles.input} type="number" min="0" inputMode="decimal" value={situation.revenusMensuels}
                    onChange={(e) => setSituation((p) => ({ ...p, revenusMensuels: e.target.value }))} />
                </label>
              </div>
              <label className={styles.label} style={{ marginTop: 10 }}>
                Ancienneté dans cet emploi *
                <select id="fin-anciennete" className={styles.input} value={situation.anciennete} onChange={(e) => setSituation((p) => ({ ...p, anciennete: e.target.value }))}>
                  <option value="">— Choisir —</option>
                  {ANCIENNETES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              </>
            )}

            {/* Moyen de paiement : seulement quand il y a un vrai choix. */}
            {etapePaiementUtile && (
              <>
              <h3 className={styles.sectionTitle}>{t("booking.paymentMethodTitle")}</h3>

              {/* Location (hors essai/leasing) : un seul moyen possible (espèces)
                  — pas de grille de sélection pour un choix unique, on va droit
                  au bloc d'information. */}
              {sansPaiement && (
                <div className={styles.payDetails}>
                  <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "10px 14px", fontSize: "0.85rem", color: "#1e3a8a" }}>
                    {t(isTrial ? "booking.noPaymentTrialNote" : "booking.noPaymentLeasingNote")}
                  </div>
                </div>
              )}

              {!isRentalOnly && !sansPaiement && (
                <div className={styles.payMethodGrid}>
                  {visiblePaymentMethods.map((pm) => (
                    <label key={pm.value} className={`${styles.payCard} ${payMethod === pm.value ? styles.payCardActive : ""}`}>
                      <input type="radio" name="payMethod" value={pm.value}
                        checked={payMethod === pm.value} onChange={() => setPayMethod(pm.value)} />
                      <span className={styles.payIcon}><Ico e={pm.icon} /></span>
                      <span className={styles.payLabel}>{pm.translate ? t(pm.label) : pm.label}</span>
                    </label>
                  ))}
                </div>
              )}

              {!isRentalOnly && !sansPaiement && ["orange_money", "wave", "mtn", "moov"].includes(payMethod) && (
                <div className={styles.payDetails}>
                  <label className={styles.label}>
                    {t("booking.mobileNumberLabel")}
                    <input className={styles.input} type="tel" placeholder="+212 6 00 00 00 00"
                      value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} required />
                  </label>
                </div>
              )}

              {!sansPaiement && payMethod === "cash" && (
                <div className={styles.payDetails}>
                  <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "10px 14px", fontSize: "0.85rem", color: "#1e3a8a" }}>
                    {t("booking.cashPaymentNote")}
                  </div>
                </div>
              )}

              {!sansPaiement && payMethod === "card" && (
                <div className={styles.payDetails}>
                  <div className={styles.row}>
                    <label className={styles.label}>
                      {t("booking.cardNumberLabel")}
                      <input className={styles.input} type="text" placeholder={t("booking.cardNumberPlaceholder")}
                        value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} maxLength={19} />
                    </label>
                    <label className={styles.label}>
                      {t("booking.cardHolderLabel")}
                      <input className={styles.input} type="text" placeholder={t("booking.cardHolderPlaceholder")}
                        value={cardHolder} onChange={(e) => setCardHolder(e.target.value.toUpperCase())} />
                    </label>
                  </div>
                  <div className={styles.row}>
                    <label className={styles.label}>
                      {t("booking.cardExpiryLabel")}
                      <input className={styles.input} type="text" placeholder={t("booking.cardExpiryPlaceholder")}
                        value={cardExpiry} onChange={(e) => setCardExpiry(e.target.value)} maxLength={5} />
                    </label>
                    <label className={styles.label}>
                      {t("booking.cardCvvLabel")}
                      <input className={styles.input} type="text" placeholder="123"
                        value={cardCvv} onChange={(e) => setCardCvv(e.target.value)} maxLength={4} />
                    </label>
                  </div>
                </div>
              )}

              {/* Paiement en ligne : affiché seulement s'il est réellement ouvert
                  (paiementEnLigne vient du serveur) — plus jamais de « mode
                  simulation » montré à un client réel. */}
              {!isRentalOnly && !sansPaiement && paiementEnLigne && ["card", "orange_money", "wave"].includes(payMethod) && (
                <div className={styles.securityNote}>
                  {t("booking.securePaymentNote")}
                </div>
              )}
              </>
            )}

            {/* ── Documents liés à LA RÉSERVATION (restructuration 2026-09) ──
                Demandés ici, en dernière étape, pour conclure la réservation —
                jamais avant. Transmis au partenaire + conservés pour l'admin
                en cas de litige (voir bookingController.createBooking). Pas
                d'OCR ni de revue manuelle : juste l'image. ────────────────── */}
            {showDocumentStep && (
              <div style={{ margin: "18px 0" }}>
                <h3 className={styles.sectionTitle}>{t("booking.documentsTitle")}</h3>
                <p className={styles.optionsNote}>{t("booking.documentsIntro")}</p>

                {kycStatus === "VERIFIE" ? (
                  <div className={styles.barreIdentite}>{etatIdentite}</div>
                ) : (
                  <>
                    <div className={styles.row}>
                      <label className={styles.label} style={{ flex: 1 }}>
                        {t("booking.idTypeLabel")}
                        <select className={styles.input} value={idType} onChange={(e) => setIdType(e.target.value)}>
                          <option value="cni">{t("booking.idTypeCni")}</option>
                          <option value="passport">{t("booking.idTypePassport")}</option>
                          <option value="carte_sejour">{t("booking.idTypeResidence")}</option>
                        </select>
                      </label>
                    </div>
                    <div className={styles.row}>
                      <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                        <input type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                          onChange={(e) => readImageFile(e.target.files?.[0], setIdFrontImage)} />
                        {idFrontImage
                          ? <img src={idFrontImage} alt="" style={{ maxHeight: 90, borderRadius: 8 }} />
                          : <span><Ico e="📄" /> {t("booking.uploadIdFront")}</span>}
                      </label>
                      <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                        <input type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                          onChange={(e) => readImageFile(e.target.files?.[0], setIdBackImage)} />
                        {idBackImage
                          ? <img src={idBackImage} alt="" style={{ maxHeight: 90, borderRadius: 8 }} />
                          : <span><Ico e="📄" /> {t("booking.uploadIdBackOptional")}</span>}
                      </label>
                    </div>
                  </>
                )}

                {needsLicenseDoc && !hasVerifiedLicense && (
                  <>
                    <h3 className={styles.sectionTitle} style={{ marginTop: 16 }}>{t("booking.licenseDocTitle")}</h3>
                    {licenseExpired && (
                      <p style={{ background: "#fef3c7", border: "1px solid #fde68a", color: "#92400e", borderRadius: 8, padding: "8px 10px", fontSize: ".82rem", margin: "0 0 10px" }}>
                        <Ico e="⚠" /> Le permis enregistré sur votre profil a expiré — joignez un permis en cours de validité pour cette réservation.
                      </p>
                    )}
                    <div className={styles.row}>
                      <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                        <input type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                          onChange={(e) => readImageFile(e.target.files?.[0], setLicenseFrontImage)} />
                        {licenseFrontImage
                          ? <img src={licenseFrontImage} alt="" style={{ maxHeight: 90, borderRadius: 8 }} />
                          : <span><Ico e="🪪" /> {t("booking.uploadLicenseFront")}</span>}
                      </label>
                      <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                        <input type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                          onChange={(e) => readImageFile(e.target.files?.[0], setLicenseBackImage)} />
                        {licenseBackImage
                          ? <img src={licenseBackImage} alt="" style={{ maxHeight: 90, borderRadius: 8 }} />
                          : <span><Ico e="🪪" /> {t("booking.uploadLicenseBackOptional")}</span>}
                      </label>
                    </div>
                  </>
                )}

                {docError && <p className={styles.errorMsg}><Ico e="⚠" /> {docError}</p>}
                <p className={styles.optionsNote}>{t("booking.documentsPrivacyNote")}</p>
              </div>
            )}

            {!documentsReady && (
              <p className={styles.errorMsg}>{t("booking.documentsMissingNote")}</p>
            )}

            <div className={styles.actionRow}>
              <button className={styles.secondaryBtn} onClick={() => setStep(1)}>{t("booking.back")}</button>
              <button
                className={styles.primaryBtn}
                onClick={() => setStep(3)}
                disabled={
                  !form.firstName || !form.lastName || !form.email || !form.phone ||
                  (isLeasing && !situationComplete) ||
                  !documentsReady ||
                  (etapePaiementUtile && (
                    (["orange_money","wave","mtn","moov"].includes(payMethod) && !mobileNumber) ||
                    (payMethod === "card" && (!cardNumber || !cardHolder || !cardExpiry || !cardCvv))
                  ))
                }
              >
                {t("booking.viewSummary")}
              </button>
            </div>
          </div>
        )}

        {/* ════ ÉTAPE 3 — RÉCAPITULATIF ══════════════════ */}
        {step === 3 && (
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>{t("booking.summaryTitle")}</h3>

            <div className={styles.refBox}>
              <span>{t("booking.referenceLabel")}</span>
              <strong className={styles.refCode}>{bookingRef}</strong>
            </div>

            <div className={styles.confirmRows}>
              <div className={styles.confirmRow}><span>{t("booking.clientLabel")}</span><strong>{form.firstName} {form.lastName}</strong></div>
              <div className={styles.confirmRow}><span>{t("booking.emailLabel")}</span><strong>{form.email}</strong></div>
              <div className={styles.confirmRow}><span>{t("booking.phoneLabel")}</span><strong>{form.phone}</strong></div>
              <div className={styles.confirmRow}><span>{t("booking.vehicleLabel")}</span><strong>{vehicle.title || vehicle.name}</strong></div>
              {!isTrial && !isLeasing && (
                <>
                  <div className={styles.confirmRow}><span>{t("booking.fromLabel")}</span><strong>{new Date(form.startDate).toLocaleDateString("fr-FR")}</strong></div>
                  <div className={styles.confirmRow}><span>{t("booking.toLabel")}</span><strong>{new Date(form.endDate).toLocaleDateString("fr-FR")}</strong></div>
                  <div className={styles.confirmRow}><span>{t("booking.durationLabel")}</span><strong>{t("booking.daysCountLabel", { n: days })}</strong></div>
                  <div className={styles.confirmRow}><span>{t("booking.pickupLabel")}</span><strong>{pickupMethod === "retrait" ? t("booking.pickupSummaryAgency", { agency: agencyFull || t("booking.agencyFallback") }) : t("booking.pickupSummaryDelivery", { address: pickupAddress.slice(0, 50) })}</strong></div>
                  {baseTotal > 0 && <div className={styles.confirmRow}><span>{t("booking.baseAmountLabel")}</span><strong>{fmt(baseTotal)}</strong></div>}
                  {promoActive && (
                    <div className={styles.confirmRow} style={{ color: "#dc2626" }}>
                      <span>{t("booking.promotionLabel", { label: activePromo.label ? ` (${activePromo.label})` : "" })}</span>
                      <strong>{activePromo.type === "percent" ? `-${activePromo.value}%` : `-${fmt(activePromo.value)}`}</strong>
                    </div>
                  )}
                  {optionsTotal > 0 && <div className={styles.confirmRow}><span>{t("booking.optionsLabel")}</span><strong>{fmt(optionsTotal)}</strong></div>}
                  {pickupMethod === "livraison" && <div className={styles.confirmRow}><span>{t("booking.deliveryLabel")}</span><strong>{fmt(deliveryFee)}</strong></div>}
                </>
              )}
              {isTrial && (
                <>
                  <div className={styles.confirmRow}><span>{t("booking.trialDateSummaryLabel")}</span><strong>{new Date(form.preferredDate).toLocaleDateString("fr-FR")}</strong></div>
                  <div className={styles.confirmRow}><span>{t("booking.timeLabel")}</span><strong>{form.preferredTime}</strong></div>
                </>
              )}
              {isLeasing && (
                <>
                  <div className={styles.confirmRow}><span>{t("booking.downPaymentLabel")}</span><strong>{fmt(baseTotal)}</strong></div>
                  <div className={styles.confirmRow}><span>{t("booking.monthlyPaymentLabel")}</span><strong>{fmt(financingTerms?.mensualite || 0)} / {t("booking.durationMonthsSuffix")}</strong></div>
                  <div className={styles.confirmRow}><span>{t("booking.durationLabel")}</span><strong>{financingTerms?.duree || 36} {t("booking.durationMonthsSuffix")}</strong></div>
                </>
              )}
              {!isTrial && !isLeasing && maxPointsUsable > 0 && (
                <div className={styles.confirmRow}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={applyPoints} onChange={(e) => setApplyPoints(e.target.checked)} />
                    {t("booking.useLoyaltyPoints", { n: user.loyaltyPoints })}
                    {/* Ce que les points valent RÉELLEMENT ici : la remise est
                        plafonnée, et le solde entier part quoi qu'il arrive. */}
                    <span style={{ color: "#64748b", fontSize: ".8rem" }}>
                      (≈ {fmt(valeurPoints(maxPointsUsable))})
                    </span>
                  </label>
                  {applyPoints && <strong style={{ color: "#059669" }}>-{fmt(loyaltyDiscountPreview)}</strong>}
                  {applyPoints && pointsRestants > 0 && (
                    <div style={{ flexBasis: "100%", fontSize: ".76rem", color: "#64748b", marginTop: 4 }}>
                      {pointsRestants} point{pointsRestants > 1 ? "s" : ""} restent sur votre compte pour vos
                      prochaines réservations — une réservation ne peut être réglée en points qu'à hauteur de
                      {" "}{Math.round(MAX_LOYALTY_DISCOUNT_RATE * 100)}%.
                    </div>
                  )}
                </div>
              )}
              {SERVICE_FEE > 0 && <div className={styles.confirmRow}><span>{t("booking.serviceFeeLabel")}</span><strong>{fmt(SERVICE_FEE)}</strong></div>}
              <div className={styles.confirmRow}><span>{t("booking.paymentLabel")}</span><strong>{sansPaiement ? t("booking.noPaymentShort") : (() => { const pm = PAYMENT_METHODS.find((p) => p.value === payMethod); return pm ? (pm.translate ? t(pm.label) : pm.label) : payMethod; })()}</strong></div>
              {!sansPaiement && (
                <div className={`${styles.confirmRow} ${styles.confirmTotal}`}>
                  <span>{t("booking.totalToPayLabel")}</span>
                  <strong><PriceTag amountUSD={totalToPay} devisePrix={deviseNative} pinnedCurrency={deviseAnnonce} /></strong>
                </div>
              )}
            </div>

            {/* Bon à savoir, modalités et annulation du partenaire, tels
                qu'ils seront figés sur la réservation. */}
            {/* Conditions particulières du partenaire — jusqu'ici invisibles
                pour le client : elles n'alimentaient que le contrôle
                d'éligibilité côté serveur, qui pouvait refuser la réservation à
                la toute dernière étape sans que rien ne l'ait annoncé. */}
            <PartnerConditions conditions={rentalConditions?.conditions} t={t} lang={lang} />

            <p className={styles.notePaiement} data-testid="delai-reponse">
              {t("booking.delaiReponse")}
            </p>

            {!etapePaiementUtile && (
              <div className={styles.notePaiement}>
                {t(isTrial ? "booking.noPaymentTrialNote" : isLeasing ? "booking.noPaymentLeasingNote" : "booking.cashPaymentNote")}
              </div>
            )}

            <div className={styles.legalNote}>
              {t("booking.legalAcceptPrefix")}
              <Link to="/cgu" target="_blank">{t("booking.termsLink")}</Link>
              {t("booking.legalAcceptConnector")}
              <Link to="/privacy" target="_blank">{t("booking.privacyLink")}</Link>{t("booking.legalAcceptSuffix")}
            </div>

            {!documentsReady && (
              <p className={styles.errorMsg}>{t("booking.documentsMissingNote")}</p>
            )}

            <div className={styles.actionRow}>
              <button className={styles.secondaryBtn} onClick={() => setStep(2)}>{t("booking.editButton")}</button>
              <button className={styles.confirmBtn} onClick={handleSubmit} disabled={submitting || !documentsReady}>
                {submitting ? t("booking.sending") : sansPaiement ? t("booking.sendRequestButton") : t("booking.confirmButton", { total: fmt(totalToPay) })}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Sidebar récapitulatif ──────────────────────── */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarCard}>
          <div className={styles.vehicleThumb}>
            <img
              src={vehicle.images?.[0] || vehicle.image}
              alt={vehicle.title || vehicle.name}
              onError={(e) => { e.target.style.display = "none"; }}
            />
            <span className={styles.vehicleThumbTitle}>{vehicle.title || vehicle.name}</span>
          </div>

          <div className={styles.sidebarRows}>
            {isLeasing ? (
              <>
                <div className={styles.sidebarRow}><span>{t("booking.downPaymentLabel")}</span><strong>{fmt(baseTotal)}</strong></div>
                <div className={styles.sidebarRow}><span>{t("booking.monthlyPaymentLabel")}</span><strong>{fmt(financingTerms?.mensualite || 0)}/{t("booking.durationMonthsSuffix")}</strong></div>
                <div className={styles.sidebarRow}><span>{t("booking.durationLabel")}</span><strong>{financingTerms?.duree || 36} {t("booking.durationMonthsSuffix")}</strong></div>
              </>
            ) : (
              <>
                {!isTrial && <div className={styles.sidebarRow}><span>{t("booking.pricePerDayLabel")}</span><strong><PriceTag amountUSD={vehicle.pricePerDay || 0} devisePrix={deviseNative} pinnedCurrency={deviseAnnonce} enteredAmount={vehicle.pricePerDayEntered} enteredCurrency={vehicle.priceEntryCurrency} /></strong></div>}
                {days > 0 && !isTrial && <div className={styles.sidebarRow}><span>{t("booking.durationLabel")}</span><strong>{t("booking.daysAbbrev", { n: days })}</strong></div>}
                {!isTrial && tranchesFacturees(vehicle, days).mois > 0 && (
                  <div className={styles.sidebarRow} style={{ color: "#059669" }}>
                    <span>{t("booking.monthlyRateApplied", { n: tranchesFacturees(vehicle, days).mois })}</span>
                    <strong>{fmt(vehicle.pricePerMonth)}{t("booking.perMonthSuffix")}</strong>
                  </div>
                )}
                {!isTrial && tranchesFacturees(vehicle, days).semaines > 0 && (
                  <div className={styles.sidebarRow} style={{ color: "#059669" }}>
                    <span>{t("booking.weeklyRateApplied", { n: tranchesFacturees(vehicle, days).semaines })}</span>
                    <strong>{fmt(vehicle.pricePerWeek)}{t("booking.perWeekSuffix")}</strong>
                  </div>
                )}
                {baseTotal > 0 && !isTrial && <div className={styles.sidebarRow}><span>{t("booking.baseAmountLabel")}</span><strong>{fmt(baseTotal)}</strong></div>}
                {promoActive && !isTrial && (
                  <div className={styles.sidebarRow} style={{ color: "#dc2626" }}>
                    <span>{t("booking.promotionLabel", { label: "" })}</span>
                    <strong>{activePromo.type === "percent" ? `-${activePromo.value}%` : `-${fmt(activePromo.value)}`}</strong>
                  </div>
                )}
                {optionsTotal > 0 && <div className={styles.sidebarRow}><span>{t("booking.optionsLabel")}</span><strong>{fmt(optionsTotal)}</strong></div>}
                {pickupMethod === "livraison" && !isTrial && (
                  <div className={styles.sidebarRow}>
                    <span>{t("booking.deliveryLabel")}{geoDistance ? ` (${geoDistance}km)` : ""}</span>
                    <strong>{geoFeeLoading ? t("booking.loadingEllipsis") : fmt(deliveryFee)}</strong>
                  </div>
                )}
                {pickupMethod === "retrait" && !isTrial && (
                  <div className={styles.sidebarRow}><span>{t("booking.pickupAgencySidebarLabel")}</span><strong className={styles.freeLabel}>{t("booking.freeLabel")}</strong></div>
                )}
              </>
            )}
            {SERVICE_FEE > 0 && <div className={styles.sidebarRow}><span>{t("booking.serviceFeeShortLabel")}</span><strong>{fmt(SERVICE_FEE)}</strong></div>}
            {!sansPaiement && (
              <div className={`${styles.sidebarRow} ${styles.sidebarTotal}`}>
                <span>{estimationMin ? t("booking.totalMinLabel", { n: dureeMin }) : t("booking.totalLabel")}</span>
                <strong><PriceTag amountUSD={totalToPay} devisePrix={deviseNative} pinnedCurrency={deviseAnnonce} /></strong>
              </div>
            )}
          </div>

          <div className={styles.sidebarIdentite}>{etatIdentite}</div>

          <div className={styles.sidebarGuarantee}>
            {t(isTrial ? "booking.sidebarGuaranteeNoteTrial" : "booking.sidebarGuaranteeNote")}
          </div>
        </div>
      </aside>
    </div>
  );
}
