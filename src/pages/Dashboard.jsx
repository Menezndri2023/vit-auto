import { libelleTotal, joursEntre } from "../utils/libelleTotal";
import Ico from "../components/Icone/Ico";
import { grilleDuPays } from "../utils/grillePays";
import { useMemo, useState, useEffect, useCallback } from "react";
import { Wallet } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useVehicles } from "../context/VehicleContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { useSocket } from "../context/SocketContext";
import { useI18n } from "../context/I18nContext";
import { libelleOu, localeDe } from "../utils/localeLangue";
import { useChat } from "../context/ChatContext";
import { CLIENT_CANCEL_REASONS } from "../constants/bookingCancelReasons";
import VehicleCard from "../components/VehicleCard/VehicleCard";
import PriceTag from "../components/PriceTag/PriceTag";
import LoyaltyTierBadge from "../components/LoyaltyTierBadge/LoyaltyTierBadge";
import MyTestDriveLeads from "../components/MyTestDriveLeads/MyTestDriveLeads";
import { libelleDureeChauffeur } from "../constants/chauffeur";
import { statutEcheance, LIBELLE_ECHEANCE, COULEUR_ECHEANCE } from "../constants/echeancier";
import { downloadAuthFile } from "../utils/downloadAuthFile";
import { avecStatutAffiche } from "../utils/contestation";
import styles from "./Dashboard.module.css";
import ConditionsIncoterm from "../components/ConditionsIncoterm/ConditionsIncoterm";
import LitigesTransaction from "../components/LitigesConditions/LitigesTransaction";
import { initierPaiement } from "../utils/initierPaiement.js";
import { ETAPES_CHAUFFEUR, RANG_STATUT_CHAUFFEUR } from "../constants/parcoursChauffeur";
import SuiviLivraison from "../components/SuiviLivraison/SuiviLivraison";
import { CodeRemiseClient, QuestionServiceRendu } from "../components/ControleService/ControleService";
import DocumentsReservation from "../components/DocumentsPro/DocumentsReservation";
import { montantEnUSD } from "../utils/prixAnnonce";
import { titreVehicule } from "../utils/titreVehicule";

const TIER_LABEL = { bronze: "Bronze", argent: "Argent", or: "Or" };
// Réservations sorties du circuit : annulées (client ou partenaire) ou refusées.
const ANNULEE = new Set(["cancelled", "rejected"]);

// Cohérent avec FINANCING_DECISION_CFG (AdminPanel.jsx) — la décision admin sur
// une demande leasing/crédit n'était jusqu'ici visible que via une notification
// ponctuelle, jamais affichée durablement sur la carte de réservation elle-même.
const FINANCING_DECISION_CFG = {
  en_etude: { label: "En étude", color: "#d97706" },
  accepte:  { label: "Accepté",  color: "#10b981" },
  refuse:   { label: "Refusé",   color: "#dc2626" },
};

// Nom affiché d'une réservation : « Véhicule » est le repli français posé par
// normalizeBooking quand l'annonce n'a pas de titre — traduit à l'affichage.
const nomAffiche = (b, t) => (b?.vehicleName && b.vehicleName !== "Véhicule" ? b.vehicleName : libelleOu(t, "dc.vehicule", "Véhicule"));

// Transforme une réservation brute du backend en objet plat utilisable par les composants
const normalizeBooking = (b) => {
  const veh = b.vehicle;
  const drv = b.driver;
  // Activité et pièce détachée : titre de l'annonce — sans ces deux lignes la
  // carte affichait « Véhicule » pour une sortie en quad ou un alternateur.
  const act = b.activity && typeof b.activity === "object" ? b.activity : null;
  const prt = b.part && typeof b.part === "object" ? b.part : null;
  return {
    id:            b._id?.toString() || b.id,
    _id:           b._id?.toString() || b.id,
    createdAt:     b.createdAt,
    updatedAt:     b.updatedAt,
    status:        b.status || "pending",
    type:          b.type,
    reference:     b.reference,
    vehicleName:   veh
      ? titreVehicule(veh)
      : (drv ? `${drv.firstName || ""} ${drv.lastName || ""}`.trim() : (act?.title || prt?.title || "Véhicule")),
    vehicleId:     veh?._id?.toString() || (typeof veh === "string" ? veh : null),
    // Réservation chauffeur — cible d'avis distincte du véhicule (voir Review.targetType).
    driverId:      drv?._id?.toString() || (typeof drv === "string" ? drv : null),
    // Activité réservée — cible d'avis du pôle Experiences (Review.targetType "activity").
    activityId:    act?._id?.toString() || (typeof b.activity === "string" ? b.activity : null),
    vehicleType:   veh?.vehicleType || veh?.type || null,
    vehicleMode:   veh?.type === "vente" ? "Acheter" : (veh?.type || null),
    // Infos client
    firstName:     b.clientInfo?.firstName,
    lastName:      b.clientInfo?.lastName,
    email:         b.clientInfo?.email,
    phone:         b.clientInfo?.phone,
    // Coordonnées retenues par le serveur tant que la demande n'est pas acceptée.
    contactsMasques: b.contactsMasques === true,
    clientInfo:    b.clientInfo,
    clientVerification: b.clientVerification,
    // Dates location
    startDate:     b.location?.startDate,
    endDate:       b.location?.endDate,
    // Repli sur les dates (audit 2026-12-16) : une réservation sans `days`
    // enregistré affichait « 01/12 → 04/12 (0 jour) » et « 0j × prix ».
    days:          b.location?.days || joursEntre(b.location?.startDate, b.location?.endDate),
    pickupMethod:  b.location?.pickupMethod || "retrait",
    deliveryStatus: b.delivery?.status || "none",
    // Horodatages réels (restructuration suivi livraison, 2026-09) — jusqu'ici
    // seul le statut passait la normalisation, jamais "depuis quand" le
    // véhicule est en route ou a été livré (voir enRouteAlert plus bas).
    deliveryOnTheWayAt:  b.delivery?.onTheWaySentAt || null,
    deliveryDeliveredAt: b.delivery?.deliveredAt     || null,
    deliveryConfirmedAt: b.delivery?.confirmedAt     || null,
    pickupLocation: b.location?.pickupLocation,
    pickupAddress: b.location?.pickupLocation,
    pickupLat:     b.location?.pickupPosition?.lat ?? null,
    pickupLng:     b.location?.pickupPosition?.lng ?? null,
    selectedOptions: b.location?.options || {},
    location:      b.location,
    // Essai
    preferredDate: b.essai?.preferredDate,
    preferredTime: b.essai?.preferredTime,
    notes:         b.essai?.notes || b.chauffeur?.notes,
    // Chauffeur
    chauffeurDate:        b.chauffeur?.date,
    chauffeurHeures:      b.chauffeur?.heures,
    chauffeurDuree:       libelleDureeChauffeur(b.chauffeur),
    chauffeurLieuDepart:  b.chauffeur?.lieuDepart,
    chauffeurDestination: b.chauffeur?.destination,
    // Activité — le sous-document ENTIER, et non des champs aplatis un par un :
    // il porte le billet à QR code et le report de séance (2026-09-27), et ce
    // mappeur est une liste blanche — un champ oublié ici disparaît sans un
    // mot, comme les paliers de groupe côté serveur.
    activite:      b.activite || null,
    // Contrat de mise à disposition longue durée (échéancier).
    chauffeurContrat: b.chauffeur?.contrat?.dureeMois ? b.chauffeur.contrat : null,
    // Pièce détachée (livrée)
    piece:         b.piece || null,
    partId:        prt?._id?.toString() || (typeof b.part === "string" ? b.part : null),
    // Leasing / Crédit classique
    leasingApportInitial: b.leasing?.apportInitial,
    leasingMensualite:    b.leasing?.mensualite,
    leasingDuree:         b.leasing?.duree,
    financingType:        b.leasing?.financingType,
    financingDecision:    b.leasing?.decision,
    financingDecisionNote: b.leasing?.decisionNote,
    financingDecisionAt:  b.leasing?.decisionAt,
    financingTauxInteret: b.leasing?.tauxInteret,
    // Finances
    total:         b.montantTotal,
    montantTotal:  b.montantTotal,
    baseTotal:     b.montantBase,
    optionsTotal:  b.montantOptions,
    fraisService: b.fraisService ?? 0,
    pricePerDay:   veh?.pricePerDay,
    pricePerDayDevise: veh?.prixDevise || null, // devise du tarif (2026-12-03)
    // Paiement
    paidWith:      b.payment?.method,
    isPaid:        b.isPaid,
    paidAt:        b.paidAt,
    // Lot 7 (2026-11-28) : acompte réglé, modalités acceptées, remboursement après annulation.
    acompteRegleLe: b.acompteRegleLe || null,
    modeReglement:  b.modalitesPaiement?.mode || null,
    remboursement:  b.remboursementPropose?.regle > 0 ? b.remboursementPropose : null,
    transaction:   b.transaction,
    clientValidation: b.clientValidation,
    controle:      b.controle || null,
    devise:        b.devise || "USD",
    // Partenaire
    partnerPhone:  veh?.contactTel || drv?.phone || null,
    partnerName:   veh?.contactNom || (drv ? `${drv.firstName} ${drv.lastName}` : null),
    ownerId:       (veh?.owner?._id || veh?.owner)?.toString?.() || (drv?.owner?._id || drv?.owner)?.toString?.() || (act?.owner?._id || act?.owner)?.toString?.() || (prt?.owner?._id || prt?.owner)?.toString?.() || null,
    country:       veh?.country || drv?.country || null,
    // Contrat
    contract:      b.contract?._id || b.contract,
    // Annulation
    cancelReason:  b.cancelReason,
    cancelledAt:   b.cancelledAt,
    hasReview:     !!b.review,
    _fromBackend:  true,
  };
};

const STATUS_CONFIG = {
  "À confirmer":             { label: "En attente",          color: "#f59e0b", bg: "#fffbeb" },
  pending:                   { label: "En attente",          color: "#f59e0b", bg: "#fffbeb" },
  confirmed:                 { label: "Acceptée",            color: "#10b981", bg: "#ecfdf5" },
  preparing:                 { label: "En cours",            color: "#06b6d4", bg: "#ecfeff" },
  ready:                     { label: "Prêt !",              color: "#33508f", bg: "#f4f6fb" },
  in_progress:               { label: "En route",            color: "#3b82f6", bg: "#eff6ff" },
  client_arrived:            { label: "Rendez-vous confirmé",color: "#0ea5e9", bg: "#e0f2fe" },
  client_absent:             { label: "Absence signalée",    color: "#dc2626", bg: "#fef2f2" },
  driver_arrived:            { label: "Chauffeur arrivé",    color: "#0ea5e9", bg: "#e0f2fe" },
  transaction_concluded:     { label: "Transaction conclue", color: "#16a34a", bg: "#dcfce7" },
  transaction_not_concluded: { label: "Non conclue",         color: "#9ca3af", bg: "#f3f4f6" },
  waiting_client_validation: { label: "Validation requise",  color: "#d97706", bg: "#fef3c7" },
  completed:                 { label: "Terminée",            color: "#64748b", bg: "#f8fafc" },
  cancelled:                 { label: "Annulée",             color: "#ef4444", bg: "#fef2f2" },
  disputed:                  { label: "Litige ouvert",       color: "#dc2626", bg: "#fef2f2" },
};

const PICKUP_LABELS = {
  livraison: "Livraison à domicile",
  retrait:   "Retrait chez le vendeur",
};

const PAYMENT_LABELS = {
  orange:       "Orange Money",
  wave:         "Wave",
  mtn:          "MTN Mobile Money",
  moov:         "Moov Money",
  card:         "Carte bancaire",
  cash:         "Espèces",
  paypal:       "PayPal",
  virement:     "Virement bancaire",
  orange_money: "Orange Money",
  test:         "Paiement de test",
};

const OPTIONS_LABELS = {
  gps:       "GPS intégré",
  babySeat:  "Siège bébé",
  insurance: "Assurance",
  driver:    "Chauffeur privé",
  additionalDriver: "Conducteur additionnel",
  unlimitedMileage: "Kilométrage illimité",
  airportDelivery:  "Remise / restitution gare ou aéroport",
};

// ── Étapes de suivi client — adaptées au mode de récupération (2026-09) ──────
// Une seule liste de 8 étapes servait auparavant à TOUS les cas : un client
// venant chercher son véhicule à l'agence voyait "Prêt pour la livraison" puis
// "En route vers vous", deux étapes qui n'arrivent jamais dans son cas (le
// statut in_progress n'existe pas dans le parcours agence). Chaque mode
// n'affiche désormais que les étapes qu'il traverse réellement, et ces étapes
// correspondent une à une à celles du partenaire (ORDER_WORKFLOWS, voir
// VendorDashboard.jsx).
const STEP_RECUE      = { cle: "recue", key: "pending",                   label: "Reçue",      icon: "📋", desc: "Votre demande a été envoyée au partenaire" };
const STEP_ACCEPTEE   = { cle: "acceptee", key: "confirmed",                 label: "Acceptée",   icon: "✅", desc: "Le partenaire a accepté votre réservation" };
const STEP_VALIDATION = { cle: "validation", key: "waiting_client_validation", label: "Validation", icon: "✋", desc: "Confirmez la transaction enregistrée par le partenaire" };
const STEP_TERMINEE   = { cle: "terminee", key: "completed",                 label: "Terminée",   icon: "🏁", desc: "Location terminée — merci !" };

const TRACKING_STEPS_AGENCE = [
  STEP_RECUE, STEP_ACCEPTEE,
  { cle: "agPret", key: "ready",          label: "Prêt",   icon: "🏢", desc: "Votre véhicule vous attend à l'agence" },
  { cle: "agRemise", key: "client_arrived", label: "Remise", icon: "🤝", desc: "Remise du véhicule en cours" },
  STEP_VALIDATION, STEP_TERMINEE,
];

const TRACKING_STEPS_LIVRAISON = [
  STEP_RECUE, STEP_ACCEPTEE,
  { cle: "livEnRoute", key: "in_progress",    label: "En route", icon: "🚀", desc: "Le partenaire est en route vers vous" },
  { cle: "livLivre", key: "client_arrived", label: "Livré",    icon: "📍", desc: "Véhicule livré — remise en cours" },
  STEP_VALIDATION, STEP_TERMINEE,
];

// Autres services (essai/vente, chauffeur, leasing, activité) : parcours
// générique inchangé, ils ont leurs propres étapes intermédiaires.
const TRACKING_STEPS_GENERIC = [
  STEP_RECUE, STEP_ACCEPTEE,
  { cle: "genPrep", key: "preparing",      label: "Préparation", icon: "⚙️", desc: "Le partenaire prépare votre véhicule" },
  { cle: "genPret", key: "ready",          label: "Prêt",        icon: "🚗", desc: "Votre véhicule est prêt" },
  { cle: "genEnCours", key: "in_progress",    label: "En cours",    icon: "🚀", desc: "Prestation en cours" },
  { cle: "genArrivee", key: "client_arrived", label: "Arrivée",     icon: "📍", desc: "Votre présence a été confirmée au point de remise" },
  STEP_VALIDATION, STEP_TERMINEE,
];

// Pièce détachée (livrée) : les étapes réelles de la commande — le générique
// parlait de « véhicule prêt » et « point de remise ».
const TRACKING_STEPS_PIECE = [
  STEP_RECUE,
  { cle: "pcAcceptee", key: "confirmed",   label: "Acceptée",    icon: "✅", desc: "Le vendeur a confirmé et prépare la pièce" },
  { cle: "pcExpediee", key: "in_progress", label: "Expédiée",    icon: "🚚", desc: "La pièce est en cours de livraison" },
  { cle: "pcLivree", key: "waiting_client_validation", label: "Livrée", icon: "✋", desc: "Confirmez la réception de la pièce (ou signalez un problème)" },
  { cle: "pcTerminee", key: "completed", label: "Terminée", icon: "🏁", desc: "Réception confirmée — merci !" },
];

// Mission chauffeur : étapes de constants/parcoursChauffeur.js — les mêmes
// que la carte de suivi et que l'écran du chauffeur (2026-12-10). Le parcours
// générique annonçait « Le partenaire prépare votre véhicule » au départ du
// chauffeur.
const ICONES_CHAUFFEUR = { demandee: "📋", acceptee: "✅", en_route: "🚗", a_bord: "🧑‍✈️", arrivee: "📍", validation: "✋", terminee: "🏁" };
const TRACKING_STEPS_CHAUFFEUR = ETAPES_CHAUFFEUR.map((e) => ({ cle: `ch.${e.cle}`, key: e.statut, label: e.client, icon: ICONES_CHAUFFEUR[e.cle], desc: e.descClient }));

// Libellé du statut d'une réservation, dans le vocabulaire de son service.
// `t` : libellé dans la langue choisie (STATUS_CONFIG garde le français de repli).
function libelleStatut(booking, t) {
  if (booking?.type === "chauffeur") {
    const e = ETAPES_CHAUFFEUR[RANG_STATUT_CHAUFFEUR[booking.status]];
    if (e && booking.status !== "cancelled") return { ...(STATUS_CONFIG[booking.status] || STATUS_CONFIG.pending), label: libelleOu(t, `dc.et.ch.${e.cle}`, e.client) };
  }
  const connu = STATUS_CONFIG[booking?.status] && booking.status !== "À confirmer";
  const cfg = STATUS_CONFIG[booking?.status] || STATUS_CONFIG.pending;
  return { ...cfg, label: libelleOu(t, `dc.statut.${connu ? booking.status : "pending"}`, cfg.label) };
}

function getTrackingSteps(booking) {
  if (booking.type === "chauffeur") return TRACKING_STEPS_CHAUFFEUR;
  if (booking.type === "piece") return TRACKING_STEPS_PIECE;
  if (booking.type !== "location") return TRACKING_STEPS_GENERIC;
  return booking.pickupMethod === "livraison" ? TRACKING_STEPS_LIVRAISON : TRACKING_STEPS_AGENCE;
}

// Statuts qui ne figurent pas dans la liste affichée (réservations créées
// avant la simplification, ou issues d'un autre chemin) — ramenés sur l'étape
// équivalente pour ne jamais perdre la progression visuelle.
const LEGACY_CLIENT_STATUS = {
  preparing: "confirmed",   // la préparation n'est plus une étape en soi
  ready:     "confirmed",   // en livraison uniquement : "prêt" précède le départ
};

function getStepIndex(status, steps) {
  const order = steps.map((s) => s.key);
  const idx = order.indexOf(status);
  if (idx !== -1) return idx;

  const mapped = LEGACY_CLIENT_STATUS[status];
  if (mapped) {
    const mappedIdx = order.indexOf(mapped);
    if (mappedIdx !== -1) return mappedIdx;
  }

  const lastIdx     = order.length - 1;
  const arrivedIdx  = order.indexOf("client_arrived");
  const enCoursIdx  = order.indexOf("in_progress");
  if (status === "À confirmer")               return 0;                              // = pending
  if (status === "transaction_concluded")     return lastIdx;                        // après validation → terminée
  if (status === "compensated")               return lastIdx;                        // résolu avec compensation
  if (status === "client_absent")             return Math.max(enCoursIdx, 0);        // resté au point de rencontre
  if (status === "transaction_not_concluded") return Math.max(arrivedIdx, 0);        // arrivé, transaction échouée
  return 0;
}

// ── Timeline suivi ────────────────────────────────────────────────────────────
function DeliveryTimeline({ booking, onValidate, onDispute, validating }) {
  const { fmtResa } = useCurrency();
  const { t } = useI18n();
  const steps       = getTrackingSteps(booking).map((s) => ({ ...s, label: libelleOu(t, `dc.et.${s.cle}`, s.label) }));
  const currentIdx  = booking.type === "chauffeur" ? (RANG_STATUT_CHAUFFEUR[booking.status] ?? 0) : getStepIndex(booking.status, steps);
  const isCancelled = booking.status === "cancelled";

  if (isCancelled) {
    return (
      <div className={styles.timelineCancelled}>
        <span><Ico e="❌" /></span>
        <span>{t("dc.cmdAnnulee")}{booking.vendorNote ? ` — ${booking.vendorNote}` : ""}</span>
      </div>
    );
  }

  return (
    <div className={styles.timelineWrapper}>
      {/* Barre de progression */}
      <div className={styles.timeline}>
        {steps.map((step, idx) => {
          const isDone    = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.key} className={styles.timelineStep}>
              <div className={[
                styles.timelineDot,
                isDone    ? styles.timelineDotDone   : "",
                isCurrent ? styles.timelineDotActive : "",
              ].join(" ")}>
                <span>{isDone ? "✓" : <Ico e={step.icon} />}</span>
              </div>
              {idx < steps.length - 1 && (
                <div className={`${styles.timelineLine}${isDone ? ` ${styles.timelineLineDone}` : ""}`} />
              )}
              <span className={`${styles.timelineLabel}${isCurrent ? ` ${styles.timelineLabelActive}` : ""}`}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
      {steps[currentIdx] && (
        <p className={styles.timelineCourante}>
          {t("dc.etapeSur", { n: currentIdx + 1, total: steps.length })} <strong>{steps[currentIdx].label}</strong>
        </p>
      )}
      {/* Description étape courante — une seule alerte contextuelle selon le statut */}
      {booking.status === "pending" || booking.status === "À confirmer" ? (
        <div className={styles.timelineStatusMsg}>
          <span className={styles.timelineStatusIcon}><Ico e="📋" /></span>
          <span>{t("dc.msgPending")}</span>
        </div>
      ) : booking.status === "confirmed" ? (
        <div className={styles.timelineStatusMsg}>
          <span className={styles.timelineStatusIcon}><Ico e="✅" /></span>
          <span>{t("dc.msgConfirmed")}</span>
        </div>
      ) : booking.status === "preparing" ? (
        <div className={styles.timelineStatusMsg}>
          <span className={styles.timelineStatusIcon}><Ico e="⚙️" /></span>
          <span>{t("dc.msgPreparing")}</span>
        </div>
      ) : booking.status === "ready" ? (
        <div className={styles.readyAlert}>
          <span><Ico e="🎉" /></span>
          <span>
            {booking.pickupMethod === "livraison"
              ? t("dc.msgReadyLivraison")
              : t("dc.msgReadyAgence")}
          </span>
        </div>
      ) : booking.status === "in_progress" ? (
        <div className={styles.enRouteAlertClient}>
          <span><Ico e="🚀" /></span>
          <span>{t("dc.msgEnRoute")}</span>
        </div>
      ) : booking.status === "client_arrived" ? (
        <div className={styles.timelineStatusMsg} style={{ background: "#e0f2fe", borderLeft: "3px solid #0ea5e9" }}>
          <span className={styles.timelineStatusIcon}><Ico e="📍" /></span>
          <span>
            {booking.pickupMethod === "livraison"
              ? t("dc.msgLivre")
              : t("dc.msgPresence")}
          </span>
        </div>
      ) : booking.status === "transaction_concluded" ? (
        <div className={styles.timelineStatusMsg} style={{ background: "#fef3c7", borderLeft: "3px solid #f59e0b" }}>
          <span className={styles.timelineStatusIcon}><Ico e="💰" /></span>
          <span>{t("dc.msgTxEnregistree")}</span>
        </div>
      ) : booking.status === "client_absent" ? (
        <div className={styles.timelineStatusMsg} style={{ background: "#fef2f2", borderLeft: "3px solid #f87171" }}>
          <span className={styles.timelineStatusIcon}><Ico e="🚫" /></span>
          <span>{t("dc.msgAbsent")}</span>
        </div>
      ) : null}
      {booking.status === "waiting_client_validation" && !booking.clientValidation?.disputedAt && onValidate && (
        <div className={styles.validationAlert}>
          <div className={styles.validationAlertHeader}>
            <span><Ico e="✋" /></span>
            <strong>{t("dc.statut.waiting_client_validation")}</strong>
          </div>
          <div className={styles.validationDetails}>
            <p>{t("dc.txSuivante")}</p>
            <p style={{ fontSize: ".8rem", color: "#92400e", margin: "4px 0" }}>{t("dc.auto72h")}</p>
            {booking.transaction?.finalAmount && (
              <div className={styles.txSummary}>
                <div className={styles.txSummaryRow}>
                  <span>{t("dc.montant")}</span>
                  <strong>{fmtResa(booking, booking.transaction.finalAmount)}</strong>
                </div>
                <div className={styles.txSummaryRow}>
                  <span>{t("dc.modePaiement")}</span>
                  <strong>{booking.transaction?.paymentMethod === "cash" ? libelleOu(t, "gc.pay.cash", "Espèces") : booking.transaction?.paymentMethod || "—"}</strong>
                </div>
                {booking.transaction?.comment && (
                  <div className={styles.txSummaryRow}>
                    <span>{t("dc.notePartenaire")}</span>
                    <strong>{booking.transaction.comment}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className={styles.validationActions}>
            <button className={styles.btnValidate} onClick={() => onValidate("validate")} disabled={validating}>
              {validating ? <><Ico e="⏳" /> {t("dc.enCours")}</> : t("dc.valider")}
            </button>
            <button className={styles.btnDispute} onClick={onDispute} disabled={validating}>
              <Ico e="⚠" /> {t("dc.signaler")}
            </button>
          </div>
        </div>
      )}
      {/* Contestée : l'étape reste « à valider » côté serveur (2026-11-01) ; le
          client voit sa réclamation, pas un second bouton de validation. */}
      {(booking.status === "disputed" || (booking.status === "waiting_client_validation" && booking.clientValidation?.disputedAt)) && (
        <>
          <div className={styles.disputedAlert}>
            <span><Ico e="⚠" /></span>
            <span>{t("dc.msgLitige")}</span>
          </div>
          <LitigesTransaction txId={booking._id} type="reservation" role="client" ouvrable={false} />
        </>
      )}
    </div>
  );
}

// ── Suivi de livraison (client) — négociation de créneau ────────────────────
// Booking.delivery.status (Phase 2, Booking Engine) n'était affiché nulle
// part côté client. Le déroulé "confirmé → en route → livré" est déjà bien
// couvert par DeliveryTimeline ci-dessus (statuts confirmed/in_progress/
// client_arrived du booking) — dupliquer un second stepper parallèle serait
// juste redondant. Le vrai trou : la phase de NÉGOCIATION du créneau de
// livraison (requested/rejected/rescheduled), qui se joue pendant que le
// booking est encore "pending" et dont DeliveryTimeline ne dit rien de plus
// que "en attente de confirmation du partenaire" — sans jamais préciser que
// c'est spécifiquement la livraison qui bloque.
const DELIVERY_NEGOTIATION_MSG = {
  requested:   { icon: "🚚", color: "#1e3a8a", bg: "#eff6ff", border: "#bfdbfe", text: "Livraison demandée — en attente de confirmation du partenaire pour cette adresse." },
  rejected:    { icon: "❌", color: "#991b1b", bg: "#fef2f2", border: "#fca5a5", text: "Le partenaire n'a pas pu confirmer la livraison à cette adresse — contactez-le pour une alternative (retrait en agence ou autre créneau)." },
  rescheduled: { icon: "📅", color: "#92400e", bg: "#fffbeb", border: "#fde68a", text: "Le partenaire propose un nouveau créneau de livraison — consultez les détails dans vos messages." },
};

function DeliveryNegotiationStatus({ status }) {
  const { t } = useI18n();
  const cfg = DELIVERY_NEGOTIATION_MSG[status];
  if (!cfg) return null;
  return (
    <div style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 8, padding: "10px 14px", fontSize: "0.85rem", color: cfg.color, marginTop: 8, display: "flex", gap: 8, alignItems: "flex-start" }}>
      <span><Ico e={cfg.icon} /></span>
      <span>{libelleOu(t, `dc.neg.${status}`, cfg.text)}</span>
    </div>
  );
}

// ── Modal avis ────────────────────────────────────────────────────────────────
// Flux à 3 étapes : véhicule/chauffeur (historique) → agence (targetType
// "partner") → expérience VIT AUTO (targetType "platform", avec un Oui/Non
// explicite sur le déroulement de la transaction). Chaque étape est un
// POST /api/reviews indépendant — voir reviewController.createReview, qui
// dispatch déjà par targetType — soumis dans l'ordre au clic final, en ne
// renvoyant jamais une étape déjà acceptée (retry-safe si une étape échoue).
// Ressource notée en premier : véhicule, chauffeur, activité (Experiences) ou
// pièce (Parts) — une seule par réservation, comme côté serveur.
// `t` facultatif : sans lui (simple test d'existence d'une cible), textes français.
function cibleAvis(booking, t) {
  const tr = (cle, fr) => (t ? libelleOu(t, `dc.avis.${cle}`, fr) : fr);
  if (booking.vehicleId)  return { type: "vehicle",  id: booking.vehicleId,  placeholder: tr("phVehicule", "Partagez votre expérience avec ce véhicule..."), prestataire: tr("noteAgence", "Notez l'agence"), detail: tr("detVehicule", "Accueil, ponctualité, état du véhicule remis, service rendu.") };
  if (booking.driverId)   return { type: "driver",   id: booking.driverId,   placeholder: tr("phChauffeur", "Partagez votre expérience avec ce chauffeur..."), prestataire: tr("noteAgence", "Notez l'agence"), detail: tr("detChauffeur", "Accueil, ponctualité, service rendu.") };
  if (booking.activityId) return { type: "activity", id: booking.activityId, placeholder: tr("phActivite", "Comment s'est passée l'activité ? Encadrement, sécurité, matériel..."), prestataire: tr("notePrestataire", "Notez le prestataire"), detail: tr("detActivite", "Accueil, ponctualité, organisation, sécurité.") };
  if (booking.partId)     return { type: "part",     id: booking.partId,     placeholder: tr("phPiece", "La pièce est-elle conforme ? Qualité, emballage, délai..."), prestataire: tr("noteVendeur", "Notez le vendeur"), detail: tr("detPiece", "Conformité, délai de livraison, communication.") };
  return null;
}

function ReviewModal({ booking, token, onClose, onSuccess }) {
  const { t } = useI18n();
  const cible = cibleAvis(booking, t);
  const primaryTargetType = cible?.type;
  const primaryTargetId   = cible?.id;

  const STEPS = [
    {
      key: "primary",
      targetType: primaryTargetType,
      targetId: primaryTargetId,
      title: t("dc.avis.laisser"),
      subtitle: nomAffiche(booking, t),
      placeholder: cible?.placeholder,
      requireComment: true,
    },
    {
      key: "partner",
      targetType: "partner",
      targetId: booking.ownerId || null,
      title: cible?.prestataire || libelleOu(t, "dc.avis.noteAgence", "Notez l'agence"),
      subtitle: cible?.detail,
      placeholder: t("dc.avis.phPartenaire"),
      requireComment: false,
    },
    {
      key: "platform",
      targetType: "platform",
      targetId: booking.id,
      title: t("dc.avis.titrePlateforme"),
      subtitle: t("dc.avis.detPlateforme"),
      placeholder: t("dc.avis.phPlateforme"),
      requireComment: false,
      askWentWell: true,
    },
  ];

  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState({
    primary:  { note: 5, commentaire: "" },
    partner:  { note: 5, commentaire: "" },
    platform: { note: 5, commentaire: "", wentWell: null },
  });
  const [submitted, setSubmitted] = useState({ primary: false, partner: false, platform: false });
  const [loading, setLoading] = useState(false);
  const { error: toastErr } = useToast();

  const step = STEPS[stepIndex];
  const current = answers[step.key];
  const setCurrent = (patch) => setAnswers((a) => ({ ...a, [step.key]: { ...a[step.key], ...patch } }));

  const canGoNext = !step.requireComment || current.commentaire.trim();

  const submitStep = async (s) => {
    if (submitted[s.key] || !s.targetId) return true; // rien à faire (déjà envoyé, ou pas de cible — ex. pas de partenaire résolu)
    const a = answers[s.key];
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          bookingId: booking.id,
          targetType: s.targetType,
          targetId: s.targetId,
          note: a.note,
          commentaire: a.commentaire,
          ...(s.askWentWell ? { wentWell: a.wentWell } : {}),
        }),
      });
      if (res.ok) { setSubmitted((sub) => ({ ...sub, [s.key]: true })); return true; }
      const data = await res.json().catch(() => ({}));
      toastErr(data.message || t("dc.avis.errEnvoi"));
      return false;
    } catch { toastErr(t("dc.errReseauReessayez")); return false; }
  };

  const publish = async () => {
    if (!token) return;
    setLoading(true);
    try {
      for (const s of STEPS) {
        const ok = await submitStep(s);
        if (!ok) { setLoading(false); return; }
      }
      onSuccess(); onClose();
    } finally { setLoading(false); }
  };

  const isLastStep = stepIndex === STEPS.length - 1;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.reviewModal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.reviewHeader}>
          <h3>{step.title}</h3>
          <button className={styles.closeBtn} onClick={onClose}>✕</button>
        </div>
        <p className={styles.reviewVehicle}>{step.subtitle}</p>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          {STEPS.map((s, i) => (
            <div key={s.key} style={{ height: 4, flex: 1, borderRadius: 2, background: i <= stepIndex ? "#f59e0b" : "#e5e7eb" }} />
          ))}
        </div>
        <div className={styles.starRow}>
          {[1,2,3,4,5].map((s) => (
            <button key={s} className={`${styles.star} ${s <= current.note ? styles.starOn : ""}`} onClick={() => setCurrent({ note: s })}>★</button>
          ))}
          <span className={styles.noteLabel}>{current.note}/5</span>
        </div>
        {step.askWentWell && (
          <div style={{ margin: "10px 0" }}>
            <p style={{ fontSize: "0.9rem", fontWeight: 600, margin: "0 0 6px" }}>{t("dc.avis.bienDeroulee")}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => setCurrent({ wentWell: true })}
                className={styles.btnGhost}
                style={current.wentWell === true ? { background: "#10b981", color: "#fff", borderColor: "#10b981" } : undefined}
              ><Ico e="👍" /> {t("dc.oui")}</button>
              <button
                type="button"
                onClick={() => setCurrent({ wentWell: false })}
                className={styles.btnGhost}
                style={current.wentWell === false ? { background: "#dc2626", color: "#fff", borderColor: "#dc2626" } : undefined}
              ><Ico e="👎" /> {t("dc.non")}</button>
            </div>
          </div>
        )}
        <textarea
          className={styles.reviewTextarea}
          rows={4}
          placeholder={step.placeholder}
          value={current.commentaire}
          onChange={(e) => setCurrent({ commentaire: e.target.value })}
        />
        <div className={styles.reviewActions}>
          {!isLastStep && (
            <button className={styles.btnSubmitReview} onClick={() => setStepIndex((i) => i + 1)} disabled={!canGoNext}>
              {t("dc.suivant")}
            </button>
          )}
          {isLastStep && (
            <button className={styles.btnSubmitReview} onClick={publish} disabled={loading || !canGoNext}>
              {loading ? t("dc.envoi") : t("dc.publier")}
            </button>
          )}
          {stepIndex > 0 && (
            <button className={styles.btnGhost} onClick={() => setStepIndex((i) => i - 1)} disabled={loading}>{t("dc.precedent")}</button>
          )}
          <button className={styles.btnGhost} onClick={onClose} disabled={loading}>{t("dc.annuler")}</button>
        </div>
      </div>
    </div>
  );
}

// ── Composant principal ───────────────────────────────────────────────────────
const Dashboard = () => {
  const { user, isAuthenticated, token } = useAuth();
  const { removeBooking } = useVehicles();
  const { success: toastSuccess, error: toastError } = useToast();
  const { fmt, fmtResa, fmtParDevise, formatLiteral } = useCurrency();
  const { on } = useSocket();
  const { t, lang } = useI18n();

  // ── État local — Dashboard est autonome, ne dépend pas de VehicleContext.bookings ──
  const [myOrders,    setMyOrders]    = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [activeTab,   setActiveTab]   = useState("active");
  const [reviewTarget,  setReviewTarget]  = useState(null);
  const [refreshing,    setRefreshing]    = useState(false);
  const [disputeTarget, setDisputeTarget] = useState(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [validating,    setValidating]    = useState(null);
  const [employmentRequests, setEmploymentRequests] = useState([]);
  const [employmentCanceling, setEmploymentCanceling] = useState(null);
  // Favoris — déplacés ici depuis la navbar (qui pointe désormais vers la
  // section OTHERS/activités à la place) : voir Navbar.jsx et Favorites.jsx
  // (page complète toujours accessible via le lien "Voir tout" ci-dessous).
  const [favorites, setFavorites] = useState([]);
  const [favoritesLoading, setFavoritesLoading] = useState(true);

  // ── Fetch direct /api/bookings/mine — source de vérité ───────────────────
  const fetchMyOrders = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/bookings/mine", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const { bookings: raw } = await res.json();
      if (Array.isArray(raw)) {
        setMyOrders(raw.map((b) => normalizeBooking(avecStatutAffiche(b))));
      }
    } catch { /* backend indisponible — conserver l'affichage existant */ }
    finally { setLoadingOrders(false); }
  }, [token]);

  const handleReviewSuccess = useCallback(() => {
    toastSuccess(t("dc.merciAvis"));
    fetchMyOrders();
  }, [toastSuccess, fetchMyOrders, t]);

  // ── Mes propositions d'embauche CDD/CDI (voir DriverEmployment.jsx) ────────
  const fetchEmploymentRequests = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/driver-employment/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const { requests } = await res.json();
      if (Array.isArray(requests)) setEmploymentRequests(requests);
    } catch { /* ignore */ }
  }, [token]);

  const fetchFavorites = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/favorites", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const { favorites: raw } = await res.json();
      if (Array.isArray(raw)) setFavorites(raw);
    } catch { /* liste vide affichée par défaut */ }
    finally { setFavoritesLoading(false); }
  }, [token]);

  const cancelEmploymentRequest = useCallback(async (id) => {
    if (!token) return;
    setEmploymentCanceling(id);
    try {
      const res = await fetch(`/api/driver-employment/${id}/cancel`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) { toastSuccess(t("dc.propAnnulee")); fetchEmploymentRequests(); }
      else { const d = await res.json().catch(() => ({})); toastError(d.message || t("dc.errAnnulation")); }
    } catch { toastError(t("dc.errReseau")); }
    finally { setEmploymentCanceling(null); }
  }, [token, toastSuccess, toastError, fetchEmploymentRequests, t]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchMyOrders();
    setRefreshing(false);
    toastSuccess(t("dc.actualisees"));
  }, [fetchMyOrders, toastSuccess, t]);

  // removeBooking (VehicleContext) met à jour un état séparé (bookings) que
  // cette page n'affiche pas (myOrders, ci-dessus) — sans ce ré-appel, la
  // réservation annulée restait affichée comme active jusqu'au prochain
  // rafraîchissement manuel (bug réel trouvé en corrigeant cette fonctionnalité).
  const handleCancelBooking = useCallback(async (id, reasonCode, reason) => {
    const res = await removeBooking(id, reasonCode, reason);
    if (res.ok) { toastSuccess(t("dc.resaAnnulee")); fetchMyOrders(); }
    else toastError(res.message || t("dc.errAnnulerResa"));
    return res;
  }, [removeBooking, fetchMyOrders, toastSuccess, toastError, t]);

  const handleExtendBooking = useCallback(async (id, newEndDate) => {
    try {
      const r = await fetch(`/api/bookings/${id}/extend`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ newEndDate }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        toastSuccess(t("dc.prolongee", { n: d.addedDays, prix: d.priceDelta > 0 ? ` (+${fmtResa(d.booking, d.priceDelta)})` : "" }));
        fetchMyOrders();
        return { ok: true };
      }
      toastError(d.message || t("dc.errProlonger"));
      return { ok: false, message: d.message };
    } catch {
      toastError(t("dc.errReseau"));
      return { ok: false };
    }
  }, [token, fetchMyOrders, toastSuccess, toastError, fmtResa, t]);

  const handleValidate = useCallback(async (bookingId, action, reason) => {
    if (!token || !bookingId) return;
    setValidating(bookingId);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/validate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, disputeReason: reason }),
      });
      const d = await r.json();
      if (r.ok) {
        if (action === "validate") {
          toastSuccess(t("dc.txValidee"));
        } else {
          toastSuccess(t("dc.reclamation"));
          setDisputeTarget(null);
          setDisputeReason("");
        }
        await fetchMyOrders(); // Re-fetch pour avoir le statut à jour
      } else {
        toastError(d.message || t("dc.errValidation"));
      }
    } catch { toastError(t("dc.errReseau")); }
    finally { setValidating(null); }
  }, [token, fetchMyOrders, toastSuccess, toastError, t]);

  // ── Mission chauffeur : le client confirme l'arrivée puis clôt la mission ──
  // (voir bookingController.markDriverArrived/completeMission — ces deux étapes
  // sont pilotées par le client, contrairement au reste du pipeline).
  const handleMissionAction = useCallback(async (bookingId, action) => {
    if (!token || !bookingId) return;
    setValidating(bookingId);
    try {
      const endpoint = action === "arrived" ? "driver-arrived" : "complete-mission";
      const r = await fetch(`/api/bookings/${bookingId}/${endpoint}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        toastSuccess(action === "arrived" ? t("dc.arriveeConfirmee") : t("dc.missionTerminee"));
        await fetchMyOrders();
      } else {
        toastError(d.message || t("dc.errMaj"));
      }
    } catch { toastError(t("dc.errReseau")); }
    finally { setValidating(null); }
  }, [token, fetchMyOrders, toastSuccess, toastError, t]);

  // ── Temps réel : Socket.io + polling de secours (60s) ─────────────────────
  useEffect(() => {
    if (!token) return;
    fetchMyOrders();
    fetchEmploymentRequests();
    fetchFavorites();

    // Mise à jour instantanée sur événement Socket.io
    const handleBookingUpdate = (payload) => {
      fetchMyOrders(); // re-fetch complet pour avoir les données à jour
      const label = payload.contestee                ? t("dc.rt.contestee")
                  : payload.status === "confirmed"   ? t("dc.rt.confirmed")
                  : payload.status === "cancelled"   ? t("dc.rt.cancelled")
                  : payload.status === "preparing"   ? t("dc.rt.preparing")
                  : payload.status === "ready"       ? t("dc.rt.ready")
                  : payload.status === "in_progress" ? t("dc.rt.in_progress")
                  : payload.status === "waiting_client_validation" ? t("dc.rt.validation")
                  : payload.status === "completed"   ? t("dc.rt.completed")
                  : null;
      if (label) toastSuccess(label);
    };

    const cleanup = on("booking_updated", handleBookingUpdate);

    // Polling de secours toutes les 60s (en cas de coupure socket)
    const iv = setInterval(() => fetchMyOrders(), 60000);

    return () => {
      cleanup();
      clearInterval(iv);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);  // fetchMyOrders intentionnellement exclu pour éviter la boucle

  const now = new Date();

  // Ces useMemo doivent être AVANT les early returns (règles des hooks React)
  // Statuts nécessitant une action client urgente → toujours dans "En cours"
  const ACTION_REQUIRED = new Set([
    "waiting_client_validation",
    "transaction_concluded",
    "disputed",
    "client_absent",
  ]);

  // myOrders = source directe du backend, déjà filtrée par /api/bookings/mine
  // pas besoin de re-filtrer par email ou _fromBackend

  const activeBookings = useMemo(
    () => myOrders.filter((b) => {
      if (ANNULEE.has(b.status) || b.status === "completed") return false;
      // Statuts nécessitant une action client → TOUJOURS dans l'onglet actif
      if (ACTION_REQUIRED.has(b.status)) return true;
      if (b.type === "essai") return true;
      const end = new Date(b.endDate || b.location?.endDate);
      return isNaN(end.getTime()) || end >= now;
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myOrders]
  );

  // Refonte 17/12 : « Annulées » séparées de « Terminées » (une annulation
  // n'est pas un service rendu).
  const doneBookings = useMemo(
    () => myOrders.filter((b) => {
      if (ACTION_REQUIRED.has(b.status) || ANNULEE.has(b.status)) return false;
      return b.status === "completed" ||
        (b.type !== "essai" && !isNaN(new Date(b.endDate || b.location?.endDate).getTime()) && new Date(b.endDate || b.location?.endDate) < now);
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myOrders]
  );

  const cancelledBookings = useMemo(
    () => myOrders.filter((b) => ANNULEE.has(b.status)),
    [myOrders]
  );

  // Valeur des points dans la devise du pays du client (grille fidélité,
  // lot 3b-2 : 100 points = uniteParPoint) ; repli sur l'ancien calcul.
  const valeurPointsClient = (pts) => {
    const g = grilleDuPays(null, user?.country);
    const unite = Number(g?.fidelite?.uniteParPoint);
    return unite > 0 && g?.devise ? formatLiteral((Number(pts) || 0) * unite / 100, g.devise) : fmt((Number(pts) || 0) / 100);
  };

  const totalSpent = useMemo(
    // Réservations dans leur devise (lot 3b-2) : total DEVISE PAR DEVISE,
    // jamais additionné entre devises (« 1 200 DH · 50 € »).
    // Les réservations annulées n'entrent pas dans le montant.
    () => fmtParDevise(myOrders.filter((b) => !ANNULEE.has(b.status)), (b) => b.total || b.montantTotal || 0),
    [myOrders, fmtParDevise]
  );

  const location = useLocation();

  // ── Guard : non connecté → redirection /login avec state.from ──
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const isPartner = user?.role === "partenaire" || user?.role === "admin";

  // Partenaires → redirection vers leur espace dédié
  if (isPartner) {
    return (
      <div className={styles.page}>
        <div className={styles.guardCard}>
          <div className={styles.guardIcon}><Ico e="🤝" /></div>
          <h2>{t("dc.espacePartenaire")}</h2>
          <p>{t("dc.espacePartenaireTxt")}</p>
          <Link to="/vendor/dashboard" className={styles.primaryBtn}>{t("dc.monEspacePartenaire")}</Link>
        </div>
      </div>
    );
  }

  const displayed = activeTab === "done" ? doneBookings
    : activeTab === "cancelled" ? cancelledBookings
    : activeBookings;

  // Bookings nécessitant une validation client urgente
  const pendingValidation = myOrders.filter((b) => b.status === "waiting_client_validation");

  return (
    <div className={styles.page}>

      {/* ── Alerte validation urgente ── */}
      {pendingValidation.length > 0 && (
        <div style={{
          background: "#fffbeb", border: "2px solid #f59e0b",
          borderRadius: 14, padding: "16px 24px", margin: "16px 0 0",
          display: "flex", alignItems: "flex-start", gap: 14,
        }}>
          <span style={{ fontSize: "1.8rem", flexShrink: 0 }}><Ico e="✋" /></span>
          <div style={{ flex: 1 }}>
            <p style={{ margin: "0 0 6px", fontWeight: 800, color: "#92400e", fontSize: "1rem" }}>
              {t("dc.actionRequise")}
            </p>
            <p style={{ margin: "0 0 10px", fontSize: "0.88rem", color: "#78350f" }}>
              {pendingValidation.length === 1
                ? t("dc.uneTxAValider")
                : t("dc.nTxAValider", { n: pendingValidation.length })}
            </p>
            <button
              onClick={() => setActiveTab("active")}
              style={{ background:"#f59e0b", color:"#fff", border:"none", borderRadius:8, padding:"8px 18px", fontWeight:700, fontSize:"0.85rem", cursor:"pointer" }}>
              {t("dc.voirValider")}
            </button>
          </div>
        </div>
      )}

      {/* ── En-tête ── */}
      <header className={styles.header}>
        <div>
          <span className={styles.espaceEtiquette}>{t("dc.espaceClient")}</span>
          <h1>{t("dash.title")}</h1>
          <p className={styles.welcome}>
            {t("dash.welcome")} <strong>{user?.firstName || user?.name || user?.email}</strong>
          </p>
          {/* Refonte 17/12 : les quatre cartes de chiffres répétaient les
              compteurs des onglets ; seul le montant reste, sur une ligne. */}
          {myOrders.length > 0 && (
            <p className={styles.montantLigne}>
              <Wallet size={15} aria-hidden="true" /> {t("dash.spend")} : <strong>{totalSpent}</strong>
            </p>
          )}
          {/* Alertes de recherche (lot 4, 2026-12-17). */}
          <p className={styles.montantLigne}>
            <Link to="/alertes" style={{ color: "#1d4ed8", fontWeight: 700 }}>{t("dc.mesAlertes")}</Link>
          </p>
          {/* Fidélité à paliers (Bronze/Argent/Or) — voir /loyalty pour le détail
              (historique, progression, avantages par palier). */}
          {user?.loyaltyPoints > 0 && (
            <Link to="/loyalty" style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 6, textDecoration: "none" }}>
              <LoyaltyTierBadge tierKey={user.loyaltyTier || "bronze"} label={libelleOu(t, `fid.tier.${TIER_LABEL[user.loyaltyTier] ? user.loyaltyTier : "bronze"}`, TIER_LABEL[user.loyaltyTier] || "Bronze")} />
              <span style={{ fontSize: ".85rem", fontWeight: 700, color: "#d97706" }}>
                <Ico e="🎁" /> {t("dc.points", { n: user.loyaltyPoints, v: valeurPointsClient(user.loyaltyPoints) })}
              </span>
            </Link>
          )}
        </div>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className={styles.btnGhost}
            style={{
              background: "transparent",
              border: "2px solid #d8dfef",
              color: "#0f1b3f",
              borderRadius: "8px",
              padding: "0.5rem 1rem",
              cursor: refreshing ? "not-allowed" : "pointer",
              fontWeight: 600,
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <span style={{ display: "inline-block", animation: refreshing ? "spin 0.8s linear infinite" : "none" }}>↻</span>
            {refreshing ? "…" : null}
          </button>
          <Link to="/catalogue" className={styles.ctaBtn}>
            + {t("dash.book")}
          </Link>
        </div>
      </header>

      {/* ── Onglets ── */}
      <div className={styles.tabs}>
        {[
          { key: "active",    label: t("dash.tab.active"),    count: activeBookings.length },
          { key: "done",      label: t("dash.tab.done"),      count: doneBookings.length },
          { key: "cancelled", label: t("dash.tab.cancelled"), count: cancelledBookings.length },
        ].map(({ key, label, count }) => (
          <button
            key={key}
            className={`${styles.tab} ${activeTab === key ? styles.tabActive : ""}`}
            onClick={() => setActiveTab(key)}
          >
            {label}
            {count > 0 && <span className={styles.tabCount}>{count}</span>}
          </button>
        ))}
      </div>

      {/* ── Liste des réservations ── */}
      {loadingOrders ? (
        <div className={styles.loadingBox || ""} style={{ textAlign:"center", padding:"4rem 1rem", color:"#64748b" }}>
          <div className={styles.spinner || ""} style={{ margin:"0 auto 1rem" }} />
          <p>{t("dash.loading")}</p>
        </div>
      ) : displayed.length === 0 ? (
        <div className={styles.emptyCard}>
          <div className={styles.emptyIcon}><Ico e="📭" /></div>
          <h3>{t("dash.noBookings")}</h3>
          <Link to="/catalogue" className={styles.primaryBtn}>{t("dash.book")}</Link>
        </div>
      ) : (
        <div className={styles.bookingList}>
          {displayed.map((booking) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              onCancel={handleCancelBooking}
              onExtend={handleExtendBooking}
              onReview={setReviewTarget}
              onValidate={(action) => handleValidate(booking.id, action)}
              onDispute={() => setDisputeTarget(booking.id)}
              onMissionAction={(action) => handleMissionAction(booking.id, action)}
              validating={validating === booking.id}
            />
          ))}
        </div>
      )}

      {/* ── Mes demandes d'essai (vente — docs/vente-demande-essai.md) ── */}
      <MyTestDriveLeads />

      {/* ── Mes favoris (déplacé depuis la navbar, voir Navbar.jsx) ── */}
      {!favoritesLoading && favorites.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "#0f1b3f", margin: 0 }}>
              <Ico e="❤️" /> {t("dc.mesFavoris")}
            </h2>
            <Link to="/favorites" style={{ fontSize: "0.85rem", fontWeight: 700, color: "#ff4d2d", textDecoration: "none" }}>
              {t("dc.voirTout", { n: favorites.length })}
            </Link>
          </div>
          <div className={styles.bookingList} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16 }}>
            {favorites.slice(0, 4).filter((f) => f.itemType === "vehicle").map((f) => (
              <VehicleCard key={f.favoriteId} car={f.item} compact />
            ))}
            {favorites.slice(0, 4).filter((f) => f.itemType === "ie_listing").map((f) => (
              <Link key={f.favoriteId} to={`/import-export/listings/${f.item._id}`}
                style={{ display: "block", border: "1.5px solid #e2e8f0", borderRadius: 12, overflow: "hidden", textDecoration: "none", color: "inherit" }}>
                {f.item.mainPhoto && <img src={f.item.mainPhoto} alt={f.item.title} loading="lazy" decoding="async" style={{ width: "100%", height: 120, objectFit: "cover" }} />}
                <div style={{ padding: "10px 12px" }}>
                  <strong style={{ display: "block", fontSize: ".88rem", color: "#0f1b3f" }}>{f.item.title}</strong>
                  <span style={{ fontSize: ".78rem", color: "#64748b" }}>{f.item.make} {f.item.model} — {f.item.year}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ── Mes propositions d'embauche CDD/CDI (voir DriverEmployment.jsx) ── */}
      {employmentRequests.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "#0f1b3f", marginBottom: 12 }}>
            <Ico e="💼" /> {t("dc.mesPropositions")}
          </h2>
          <div className={styles.bookingList}>
            {employmentRequests.map((reqm) => {
              // Transmise directement au partenaire depuis le 2026-09-14
              // (adminReview naît « forwarded ») ; les demandes antérieures
              // encore « pending » côté admin gardent leur libellé.
              const sc = reqm.status === "pending" && reqm.adminReview?.status === "pending"
                ? { l: t("dc.emb.attenteValidation"), c: "#d97706", bg: "#fef3c7" }
                : { pending: { l: t("dc.emb.attenteChauffeur"), c: "#d97706", bg: "#fef3c7" }, accepted: { l: t("dc.statut.confirmed"), c: "#059669", bg: "#d1fae5" }, declined: { l: t("dc.emb.refusee"), c: "#dc2626", bg: "#fee2e2" }, cancelled: { l: t("dc.statut.cancelled"), c: "#64748b", bg: "#f1f5f9" } }[reqm.status];
              return (
                <div key={reqm._id} className={styles.bookingCard}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <strong style={{ color: "#0f1b3f" }}>{reqm.contractType?.toUpperCase()} — {reqm.driver?.firstName} {reqm.driver?.lastName}</strong>
                      <p style={{ margin: "4px 0", color: "#64748b", fontSize: "0.85rem" }}>{formatLiteral(reqm.proposedSalary, reqm.currency || "USD")} {t("dc.parMois")}</p>
                      <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.8rem" }}>
                        {t("dc.emb.debut")} {reqm.startDate ? new Date(reqm.startDate).toLocaleDateString(localeDe(lang)) : "—"}
                        {reqm.endDate && ` · ${t("dc.emb.fin")} ${new Date(reqm.endDate).toLocaleDateString(localeDe(lang))}`}
                      </p>
                    </div>
                    <span style={{ padding: "4px 10px", borderRadius: 8, fontSize: "0.78rem", fontWeight: 700, color: sc.c, background: sc.bg }}>{sc.l}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    {reqm.status === "accepted" && (
                      <button
                        type="button"
                        className={styles.btnContract}
                        style={{ cursor: "pointer", font: "inherit", border: "none" }}
                        onClick={async () => {
                          const r = await downloadAuthFile(`/api/driver-employment/${reqm._id}/contract-pdf`, `contrat-emploi-${reqm._id}.pdf`, token);
                          if (!r.ok) toastError(r.message);
                        }}
                      >
                        <Ico e="⬇️" /> {t("dc.recapPdf")}
                      </button>
                    )}
                    {reqm.status === "pending" && (
                      <button className={styles.btnDangerSm} disabled={employmentCanceling === reqm._id}
                        onClick={() => cancelEmploymentRequest(reqm._id)}>
                        {employmentCanceling === reqm._id ? "…" : t("dc.annuler")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {reviewTarget && (
        <ReviewModal
          booking={reviewTarget}
          token={token}
          onClose={() => setReviewTarget(null)}
          onSuccess={handleReviewSuccess}
        />
      )}

      {/* ── Modal litige ── */}
      {disputeTarget && (
        <div className={styles.modalOverlay} onClick={() => setDisputeTarget(null)}>
          <div className={styles.reviewModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.reviewHeader}>
              <h3><Ico e="⚠" /> {t("dc.signaler")}</h3>
              <button className={styles.closeBtn} onClick={() => setDisputeTarget(null)}>✕</button>
            </div>
            <p style={{ fontSize: "0.9rem", color: "#64748b", marginBottom: "1rem" }}>
              {t("dc.litigeAide")}
            </p>
            <textarea
              className={styles.reviewTextarea}
              rows={4}
              placeholder={t("dc.litigeEx")}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
            />
            <div className={styles.reviewActions}>
              <button
                style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 10, padding: "0.75rem 1.5rem", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
                onClick={() => handleValidate(disputeTarget, "dispute", disputeReason)}
                disabled={!disputeReason.trim() || validating}
              >
                {validating ? t("dc.envoiCourt") : t("dc.confirmerLitige")}
              </button>
              <button className={styles.btnGhost} onClick={() => { setDisputeTarget(null); setDisputeReason(""); }}>
                {t("dc.annuler")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ── Carte de réservation ──────────────────────────────────────────────────────
const ONLINE_PAY_METHODS = ["card", "orange_money", "wave"];
// Libellés de utils/libelleTotal.js → clés de traduction (affichage seulement).
const CLE_TOTAL = {
  "Montant (non dû — annulée)": "annulee",
  "Montant (non dû — demande refusée)": "refusee",
  "Total payé au livreur": "payeLivreur",
  "Total à régler au livreur": "aRegleLivreur",
  "Total de la prestation": "prestation",
  "Total à régler au partenaire": "aReglePartenaire",
};

const STATUTS_RECU = ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "client_absent",
  "transaction_concluded", "transaction_not_concluded", "waiting_client_validation",
  "driver_arrived", "disputed", "completed"];

const BookingCard = ({ booking, onCancel, onExtend, onReview, onValidate, onDispute, onMissionAction, validating }) => {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReasonCode, setCancelReasonCode] = useState("");
  const [cancelReasonText, setCancelReasonText] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const { fmt, fmtResa, rateFromUSD } = useCurrency();
  const { openOrCreateChat } = useChat();
  const { error: toastErr, success: toastSuccessModify } = useToast();
  const { token } = useAuth();
  const { t, lang } = useI18n();
  const [contacting, setContacting] = useState(false);
  const [payingNow, setPayingNow] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  // ── Outils de palier côté client (2026-09-27) ──────────────────────────
  // Le billet n'est PAS chargé d'office : le générer demande au serveur une
  // image PNG par réservation, et la plupart des cartes ne seront jamais
  // dépliées. Il est demandé au clic.
  const [billet, setBillet] = useState(null);
  const [billetEtat, setBilletEtat] = useState("repos"); // repos | charge | erreur
  const [billetErreur, setBilletErreur] = useState("");
  const [reportBusy, setReportBusy] = useState(false);

  const demanderBillet = async () => {
    if (!token || billetEtat === "charge") return;
    setBilletEtat("charge"); setBilletErreur("");
    try {
      const r = await fetch(`/api/bookings/${booking.id}/billet`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json();
      if (r.ok) { setBillet(d); setBilletEtat("repos"); }
      else { setBilletErreur(d.message || t("dc.billetIndispo")); setBilletEtat("erreur"); }
    } catch { setBilletErreur(t("dc.reseauIndispo")); setBilletEtat("erreur"); }
  };

  const repondreAuReport = async (accepte) => {
    if (!token) return;
    setReportBusy(true);
    try {
      const r = await fetch(`/api/bookings/${booking.id}/report-seance/reponse`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accepte }),
      });
      const d = await r.json();
      if (r.ok) { toastSuccessModify(accepte ? t("dc.dateAcceptee") : t("dc.reportRefuse")); setTimeout(() => window.location.reload(), 900); }
      else toastErr(d.message || t("dc.erreur"));
    } catch { toastErr(t("dc.reseauIndispo")); }
    setReportBusy(false);
  };

  // ── Modification des dates (location uniquement) ──────────────────────────
  // Jusqu'ici seule l'annulation était possible — un client devait tout annuler
  // puis recommencer une nouvelle réservation pour changer ses dates.
  const [showModify, setShowModify] = useState(false);
  const [modifyForm, setModifyForm] = useState({ startDate: "", endDate: "" });
  const [modifying, setModifying] = useState(false);
  const [modifyError, setModifyError] = useState(null);

  const handleModifyDates = async () => {
    if (!modifyForm.startDate || !modifyForm.endDate) return;
    setModifying(true);
    setModifyError(null);
    try {
      const r = await fetch(`/api/bookings/${booking.id}/modify`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(modifyForm),
      });
      const d = await r.json();
      if (r.ok) {
        toastSuccessModify(t("dc.datesModifiees"));
        setShowModify(false);
        window.location.reload();
      } else setModifyError(d.message || t("dc.errModification"));
    } catch { setModifyError(t("dc.errReseau")); }
    setModifying(false);
  };

  // ── Prolongation (location en cours ou à venir, jamais commencée par
  // modifyBookingDates ci-dessus une fois la remise du véhicule effectuée) ──
  const [showExtend, setShowExtend] = useState(false);
  const [extendDate, setExtendDate] = useState("");
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState(null);

  const handleExtend = async () => {
    if (!extendDate || !onExtend) return;
    setExtending(true);
    setExtendError(null);
    const res = await onExtend(booking.id, extendDate);
    setExtending(false);
    if (res.ok) { setShowExtend(false); setExtendDate(""); }
    else setExtendError(res.message || t("dc.errProlonger"));
  };

  const handleContactPartner = async () => {
    if (contacting) return;
    setContacting(true);
    const res = await openOrCreateChat("client_partner", null, booking.id);
    if (!res.ok) toastErr(res.message || t("dc.errConversation"));
    setContacting(false);
  };

  // Relance le paiement en ligne d'une réservation déjà enregistrée mais
  // jamais payée (ex: passerelle indisponible à la création — voir
  // BookingSuccess.jsx payment.initFailed) — même route que Booking.jsx.
  const handlePayNow = async () => {
    if (payingNow || !booking.id) return;
    setPayingNow(true);
    try {
      // Acompte puis solde : le serveur choisit la nature et le montant
      // d'après le reste à payer (lot 1, 2026-11-28).
      const { ok, data: d, annule } = await initierPaiement({
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: { bookingId: booking.id, method: booking.paidWith },
      });
      if (ok) { window.location.href = d.checkoutUrl; return; }
      if (!annule) toastErr(d.message || t("dc.paiementIndispo"));
    } catch {
      toastErr(t("dc.errReseauPlusTard"));
    } finally {
      setPayingNow(false);
    }
  };

  const status         = libelleStatut(booking, t);
  // Chauffeur changé par la société (24/12/2026) : annulable sans frais, même
  // chauffeur en route (miroir de cancelBookingByClient).
  const chauffeurRemplace = booking.type === "chauffeur" && booking.chauffeur?.intervenant?.annulationGratuite === true;
  // Pièce : annulable tant qu'elle n'est pas expédiée (miroir de cancelBookingByClient).
  const canCancel      = ["À confirmer", "pending", "confirmed"].includes(booking.status) || !booking.status
    || (booking.type === "piece" && booking.status === "preparing")
    || (chauffeurRemplace && booking.status === "preparing");
  // Miroir de EXTENDABLE_STATUSES côté serveur (bookingController.extendBooking) —
  // utilisable même une fois le véhicule pris en charge (contrairement à
  // "Modifier les dates", réservé à avant le début de la location).
  const canExtend      = booking.type === "location" &&
    ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived"].includes(booking.status);
  const isCompleted    = booking.status === "completed";
  const isActive       = ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived"].includes(booking.status);
  // Messagerie VIT AUTO client↔partenaire : disponible sur tout le cycle de vie
  // une fois la réservation validée, pas seulement pendant la location — un
  // client devait sinon appeler le service client pour la moindre question
  // après la remise, pendant la validation de transaction ou en litige. Exclut
  // "pending" (le partenaire n'est pas encore au courant, gate admin) et
  // "cancelled" — le serveur applique la même règle (voir chatController).
  const canMessagePartner = !!booking.id && [
    "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived",
    "client_absent", "transaction_concluded", "transaction_not_concluded",
    "waiting_client_validation", "disputed", "completed",
  ].includes(booking.status);
  // Mission chauffeur pilotée par le client : "confirmer l'arrivée" tant que le
  // partenaire n'a pas encore atteint la destination, puis "terminer la mission"
  // une fois l'arrivée confirmée (voir bookingController.markDriverArrived/completeMission).
  // « Mon chauffeur est là » = prise en charge = mission en cours (même étape
  // que « Client à bord » côté chauffeur) ; puis le client peut clore.
  const canMarkDriverArrived = booking.type === "chauffeur" && ["confirmed", "preparing"].includes(booking.status);
  const canCompleteMission   = booking.type === "chauffeur" && ["in_progress", "driver_arrived"].includes(booking.status);
  const isTrial        = booking.type === "essai";
  const isChauffeur    = booking.type === "chauffeur";
  const isLeasing      = booking.type === "leasing";
  const TYPE_TAG = { essai: `🔑 ${t("dc.type.essai")}`, chauffeur: `🧑‍✈️ ${t("dc.type.chauffeur")}`, leasing: `📊 ${t("dc.type.leasing")}`, location: `🚗 ${t("dc.type.location")}`, activite: `🎈 ${t("dc.type.activite")}`, piece: `🔩 ${t("dc.type.piece")}` };
  const isPiece        = booking.type === "piece";
  // Reçu de réservation VIT AUTO consultable (page /contract) : pas pour une
  // pièce détachée (seul le reçu après réception a un sens), et seulement une
  // fois la demande acceptée. Partagé par le bouton du pied de carte et le
  // bloc « Documents de cette réservation » (31/12/2026).
  const recuDisponible = !isPiece && STATUTS_RECU.includes(booking.status);
  const needsValidation = booking.status === "waiting_client_validation" || booking.status === "transaction_concluded";
  const isEnRoute      = booking.status === "in_progress";

  // Refonte 17/12 : carte repliée par défaut — une seule action principale,
  // le reste (détails, documents, actions secondaires) dans « Détails ».
  const peutPayer = !booking.isPaid && booking.status !== "cancelled" && ONLINE_PAY_METHODS.includes(booking.paidWith);
  const peutRereserver = (isCompleted || booking.status === "cancelled") && booking.type === "location" && !!booking.vehicleId;
  const actionPrincipale = peutPayer ? "payer"
    : canMarkDriverArrived ? "arrivee"
    : canCompleteMission ? "terminer"
    : isCompleted && cibleAvis(booking) && !booking.hasReview ? "avis"
    : canMessagePartner && !isCompleted ? "message"
    : peutRereserver ? "rereserver"
    : null;

  const startDate = booking.startDate ? new Date(booking.startDate).toLocaleDateString(localeDe(lang)) : null;
  const endDate   = booking.endDate   ? new Date(booking.endDate).toLocaleDateString(localeDe(lang))   : null;

  const optionsSelected = Object.entries(booking.selectedOptions || {})
    .filter(([, v]) => v)
    .map(([k]) => libelleOu(t, `gc.m.opt.${k}`, libelleOu(t, `dc.opt.${k}`, OPTIONS_LABELS[k] || k)));

  const hasGps      = booking.pickupLat != null && booking.pickupLng != null;
  const isLivraison = booking.pickupMethod === "livraison";
  const mapsUrl     = hasGps
    ? `https://www.google.com/maps?q=${booking.pickupLat},${booking.pickupLng}`
    : booking.pickupAddress
      ? `https://www.google.com/maps/search/${encodeURIComponent(booking.pickupAddress)}`
      : null;

  return (
    <div className={styles.bookingCard}>
      <div className={styles.cardStripe} style={{ background: status.color }} />

      {/* ── En-tête ── */}
      <div className={styles.cardHeader}>
        <div className={styles.cardTitle}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className={styles.bookingTypeTag}>
              {TYPE_TAG[booking.type] || TYPE_TAG.location}
            </span>
            {needsValidation && (
              <span className={styles.actionRequiredBadge}><Ico e="✋" /> {t("dc.statut.waiting_client_validation")}</span>
            )}
            {isEnRoute && (
              <span className={styles.enRouteBadge}><Ico e="🚀" /> {t("dc.statut.in_progress")}</span>
            )}
          </div>
          <h3 className={styles.vehicleName}>{nomAffiche(booking, t)}</h3>
          {booking.vehicleType && <p className={styles.vehicleMeta}>{booking.vehicleType}</p>}
          {!ouvert && (startDate || booking.preferredDate) && (
            <p className={styles.vehicleMeta}>
              {isTrial ? `${booking.preferredDate}${booking.preferredTime ? ` ${t("dc.a")} ${booking.preferredTime}` : ""}` : endDate && endDate !== startDate ? `${startDate} → ${endDate}` : startDate}
            </p>
          )}
        </div>
        <span className={styles.statusBadge} style={{ color: status.color, background: status.bg }}>
          {status.label}
        </span>
      </div>

      {/* ── Pièce détachée : quantité, livraison, suivi d'expédition ── */}
      {ouvert && isPiece && booking.piece && (
        <div className={styles.deliveryBlock}>
          <div className={styles.deliveryHeader}>
            <strong><Ico e="🚚" /> {t("dc.pc.livraison")}</strong>
          </div>
          <p style={{ margin: "4px 0", fontSize: ".88rem", color: "#334155" }}>
            {booking.piece.quantity} × <PriceTag devisePrix={booking.devise} amountUSD={booking.piece.unitPrice || 0} pinnedCurrency={booking.piece.currency} enteredAmount={booking.piece.unitPriceEntered} enteredCurrency={booking.piece.currency} compact />
            {booking.piece.saleMode === "import" && <> · {t("dc.pc.importation")}{booking.piece.importFees > 0 && <> ({t("dc.pc.frais")} <PriceTag devisePrix={booking.devise} amountUSD={booking.piece.importFees} compact />)</>}</>}
            {booking.piece.delivery?.fee > 0 && <> · {t("dc.pc.livraisonMin")} <PriceTag devisePrix={booking.devise} amountUSD={booking.piece.delivery.fee} compact /></>}
          </p>
          <p style={{ margin: "4px 0", fontSize: ".88rem", color: "#334155" }}>
            <Ico e="📍" /> {booking.piece.delivery?.address}, {booking.piece.delivery?.ville} ({booking.piece.delivery?.country})
          </p>
          {booking.piece.deposit > 0 && (
            <p style={{ margin: "4px 0", fontSize: ".85rem", color: booking.piece.depositReceivedAt ? "#059669" : "#b45309" }}>
              {t("dc.acompte")} <PriceTag devisePrix={booking.devise} amountUSD={booking.piece.deposit} compact /> — {booking.piece.depositReceivedAt ? t("dc.pc.acompteRecu") : t("dc.pc.acompteARegler")}
            </p>
          )}
          {booking.piece.tracking?.shippedAt && (
            <p style={{ margin: "4px 0", fontSize: ".85rem", color: "#334155" }}>
              <Ico e="📦" /> {t("dc.pc.expedieeLe")} {new Date(booking.piece.tracking.shippedAt).toLocaleDateString(localeDe(lang))}
              {booking.piece.tracking.carrier && <> {t("dc.pc.via")} {booking.piece.tracking.carrier}</>}
              {booking.piece.tracking.trackingNumber && <> — {t("dc.pc.numero")} {booking.piece.tracking.trackingNumber}</>}
            </p>
          )}
          {/* Commande Parts transfrontalière : conditions Incoterms® convenues avec le vendeur. */}
          {booking.piece.international && <ConditionsIncoterm type="booking" id={booking.id} />}
          {booking.status === "waiting_client_validation" && (
            <p style={{ margin: "6px 0 0", fontSize: ".85rem", fontWeight: 700, color: "#1e3a8a" }}>
              {t("dc.pc.livree")}
            </p>
          )}
        </div>
      )}

      {/* ── Timeline suivi (tous types — indispensable pour valider/contester la transaction) ── */}
      <DeliveryTimeline booking={booking} onValidate={onValidate} onDispute={onDispute} validating={validating} />

      {/* Suivi de livraison en direct (étapes, carte, arrivée estimée) — location
          livrée et pièce détachée, même écran que le partenaire. */}
      {/* Contrôle VIT AUTO : code de remise, et confirmation que le service a eu lieu. */}
      <CodeRemiseClient booking={booking} token={token} />
      <QuestionServiceRendu booking={booking} token={token} />
      {/* Reçu VIT AUTO, puis contrat et documents envoyés par le partenaire : lire, signer, télécharger. */}
      <DocumentsReservation bookingId={booking.id} token={token} role="client" typeReservation={booking.type} statutReservation={booking.status} recu={recuDisponible} />

      {(isPiece || isLivraison || isChauffeur) && !["cancelled", "completed"].includes(booking.status) && (
        <SuiviLivraison bookingId={booking.id} token={token} sansEtapes={isChauffeur} />
      )}

      {/* ── Bloc livraison GPS ── */}
      {!isTrial && isLivraison && (
        <div className={styles.deliveryBlock}>
          <div className={styles.deliveryHeader}>
            <span className={styles.deliveryIcon}><Ico e="🚚" /></span>
            <span className={styles.deliveryLabel}>{t("dc.pickup.livraison")}</span>
          </div>
          <DeliveryNegotiationStatus status={booking.deliveryStatus} />
          <div className={styles.deliveryAddress}>
            <p className={styles.deliveryAddressText}>
              {booking.pickupAddress || booking.pickupLocation || t("dc.adresseAConfirmer")}
            </p>
            {hasGps && (
              <p className={styles.deliveryCoords}>
                <Ico e="📍" /> GPS : {Number(booking.pickupLat).toFixed(5)}, {Number(booking.pickupLng).toFixed(5)}
              </p>
            )}
          </div>
          {mapsUrl && (
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={styles.mapsLink}>
              <Ico e="🗺️" /> {t("dc.voirMaps")}
            </a>
          )}
          {booking.status === "in_progress" && (
            <div className={styles.enRouteAlert}>
              <span><Ico e="🚗" /></span>
              <span>
                {t("dc.partenaireEnRoute")}
                {booking.deliveryOnTheWayAt && ` ${t("dc.departA")} ${new Date(booking.deliveryOnTheWayAt).toLocaleTimeString(localeDe(lang), { hour: "2-digit", minute: "2-digit" })}.`}
              </span>
            </div>
          )}
          {booking.deliveryDeliveredAt && ["client_arrived", "transaction_concluded", "waiting_client_validation", "completed"].includes(booking.status) && (
            <div className={styles.deliveryAddress} style={{ marginTop: 6 }}>
              <p className={styles.deliveryAddressText}>
                <Ico e="📍" /> {t("dc.livreA")} {new Date(booking.deliveryDeliveredAt).toLocaleTimeString(localeDe(lang), { hour: "2-digit", minute: "2-digit" })}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── Détails ── */}
      {ouvert && <div className={styles.cardBody}>
        {isTrial ? (
          <>
            <DetailRow icon="📅" label={t("dc.d.dateRdv")} value={`${booking.preferredDate} ${t("dc.a")} ${booking.preferredTime}`} />
            {booking.notes && <DetailRow icon="💬" label={t("dc.d.message")} value={booking.notes} />}
          </>
        ) : isChauffeur ? (
          <>
            {booking.chauffeurDate && (
              <DetailRow icon="📅" label={t("dc.d.date")} value={new Date(booking.chauffeurDate).toLocaleDateString(localeDe(lang))} />
            )}
            {booking.chauffeurHeures && <DetailRow icon="⏱️" label={t("dc.d.duree")} value={booking.chauffeurDuree} />}
            {booking.chauffeurLieuDepart && <DetailRow icon="📍" label={t("dc.d.depart")} value={booking.chauffeurLieuDepart} />}
            {booking.chauffeurDestination && <DetailRow icon="🏁" label={t("dc.d.destination")} value={booking.chauffeurDestination} />}
            {booking.notes && <DetailRow icon="💬" label={t("dc.d.message")} value={booking.notes} />}
          </>
        ) : isLeasing ? (
          <>
            <DetailRow icon="🏦" label={t("dc.d.typeFinancement")} value={booking.financingType === "credit" ? t("dc.d.credit") : libelleOu(t, "gc.tx.leasing", "Leasing (LOA)")} />
            {booking.leasingApportInitial != null && <DetailRow icon="💰" label={t("dc.d.apport")} value={fmtResa(booking, booking.leasingApportInitial)} />}
            {booking.leasingMensualite != null && <DetailRow icon="📆" label={t("dc.d.mensualite")} value={fmtResa(booking, booking.leasingMensualite)} />}
            {booking.leasingDuree && <DetailRow icon="🗓️" label={t("dc.d.duree")} value={t("dc.nMois", { n: booking.leasingDuree })} />}
            <DetailRow icon="📋" label={t("dc.d.statutDemande")}
              value={<span style={{ color: FINANCING_DECISION_CFG[booking.financingDecision || "en_etude"].color, fontWeight: 700 }}>
                {libelleOu(t, `dc.fin.${booking.financingDecision || "en_etude"}`, FINANCING_DECISION_CFG[booking.financingDecision || "en_etude"].label)}
              </span>} />
            {booking.financingDecisionNote && <DetailRow icon="💬" label={t("dc.d.note")} value={booking.financingDecisionNote} />}
            {/* Échéancier indicatif — aucun paiement d'échéance n'est réellement suivi
                par la plateforme (réglé directement au partenaire) : ce n'était jusqu'ici
                affiché nulle part, le client ne pouvait pas savoir où il en était. Calculé
                à partir de la date d'acceptation + mensualité, PAS d'un suivi réel des
                versements — présenté comme indicatif pour cette raison. */}
            {booking.financingDecision === "accepte" && booking.financingDecisionAt && booking.leasingDuree && (() => {
              const monthsElapsed = Math.max(0, Math.min(
                booking.leasingDuree,
                Math.floor((Date.now() - new Date(booking.financingDecisionAt)) / (30.44 * 86400000))
              ));
              const remaining = booking.leasingDuree - monthsElapsed;
              const nextDue = new Date(booking.financingDecisionAt);
              nextDue.setMonth(nextDue.getMonth() + monthsElapsed + 1);
              return (
                <>
                  <DetailRow icon="📊" label={t("dc.d.echeancierIndicatif")} value={t("dc.d.mensualiteN", { n: Math.min(monthsElapsed + 1, booking.leasingDuree), total: booking.leasingDuree })} />
                  {remaining > 0 && <DetailRow icon="💵" label={t("dc.d.solde")} value={fmtResa(booking, (booking.leasingMensualite || 0) * remaining)} />}
                  {remaining > 0 && <DetailRow icon="📅" label={t("dc.d.prochaine")} value={nextDue.toLocaleDateString(localeDe(lang))} />}
                  {remaining <= 0 && <DetailRow icon="✅" label={t("dc.d.echeancier")} value={t("dc.d.dureeEcoulee")} />}
                </>
              );
            })()}
          </>
        ) : (
          <>
            {startDate && endDate && (
              <DetailRow
                icon="📅"
                label={t("dc.d.periode")}
                value={`${startDate} → ${endDate}  (${booking.days > 1 ? t("dc.nJours", { n: booking.days }) : t("dc.nJour", { n: booking.days })})`}
              />
            )}
            {booking.pickupMethod && !isLivraison && !isPiece && (
              <DetailRow
                icon="📍"
                label={t("dc.d.priseEnCharge")}
                value={`${libelleOu(t, `dc.pickup.${booking.pickupMethod}`, PICKUP_LABELS[booking.pickupMethod] || booking.pickupMethod)}${booking.pickupAddress ? ` — ${booking.pickupAddress}` : ""}`}
              />
            )}
            {optionsSelected.length > 0 && (
              <DetailRow icon="✅" label={t("dc.d.options")} value={optionsSelected.join(", ")} />
            )}
            {booking.paidWith && (
              <DetailRow icon="💳" label={t("dc.d.paiement")} value={booking.paidWith === "test" ? t("dc.payTest") : libelleOu(t, `gc.pay.${booking.paidWith}`, PAYMENT_LABELS[booking.paidWith] || booking.paidWith)} />
            )}
          </>
        )}
      </div>}

      {/* ── Récapitulatif financier ── (replié : le total seul) */}
      <div className={`${styles.cardFinance}${ouvert ? "" : ` ${styles.financeRepliee}`}`}>
        {booking.type === "location" && booking.baseTotal > 0 && (
          <div className={styles.finRow}>
            <span>{t("dc.f.location", { n: booking.days })} {booking.devise && booking.devise !== "USD" && booking.pricePerDayDevise === booking.devise ? fmtResa(booking, booking.pricePerDay) : fmt(montantEnUSD({ prixDevise: booking.pricePerDayDevise }, booking.pricePerDay, rateFromUSD))})</span>
            <span>{fmtResa(booking, booking.baseTotal)}</span>
          </div>
        )}
        {isChauffeur && booking.baseTotal > 0 && (
          <div className={styles.finRow}>
            <span>{t("dc.f.chauffeur", { d: booking.chauffeurDuree })}</span>
            <span>{fmtResa(booking, booking.baseTotal)}</span>
          </div>
        )}
        {booking.type === "location" && booking.optionsTotal > 0 && (
          <div className={styles.finRow}>
            <span>{t("dc.d.options")}</span>
            <span>{fmtResa(booking, booking.optionsTotal)}</span>
          </div>
        )}
        {booking.type === "location" && booking.deliveryFee > 0 && (
          <div className={styles.finRow}>
            <span>{t("dc.f.livraison")}</span>
            <span>{fmtResa(booking, booking.deliveryFee)}</span>
          </div>
        )}
        {/* Pièce détachée : le client règle exactement le total annoncé (pièces +
            livraison + frais d'import) — les frais de service sont retenus sur
            le reversement au vendeur, pas ajoutés au client. */}
        {isPiece ? (
          <>
            <div className={styles.finRow}><span>{booking.piece?.quantity > 1 ? t("dc.f.pieces") : t("dc.f.piece")} × {booking.piece?.quantity || 1}</span><span>{fmtResa(booking, (booking.piece?.unitPrice || 0) * (booking.piece?.quantity || 1))}</span></div>
            {booking.piece?.importFees > 0 && <div className={styles.finRow}><span>{t("dc.f.import")}</span><span>{fmtResa(booking, booking.piece.importFees)}</span></div>}
            <div className={styles.finRow}><span>{t("dc.f.livraison")}</span><span>{booking.piece?.delivery?.fee > 0 ? fmtResa(booking, booking.piece.delivery.fee) : t("dc.f.offerte")}</span></div>
          </>
        ) : booking.fraisService > 0 ? (
        <div className={styles.finRow}>
          <span>{t("dc.f.service")}</span>
          <span>{fmtResa(booking, booking.fraisService)}</span>
        </div>
        ) : null}
        <div className={`${styles.finRow} ${styles.finTotal}`}>
          <span>{libelleOu(t, `dc.total.${CLE_TOTAL[libelleTotal(booking, isPiece)]}`, libelleTotal(booking, isPiece))}</span>
          <strong>{fmtResa(booking, booking.total || 0)}</strong>
        </div>
        {booking.type === "location" && booking.cautionAmount > 0 && !booking.cautionClaim?.claimedAt && (
          <div className={styles.finRow} style={{ color: "#d97706" }}>
            <span>{t("dc.f.caution")}</span>
            <span>{fmtResa(booking, booking.cautionAmount)}</span>
          </div>
        )}
        {booking.type === "location" && booking.cautionClaim?.claimedAt && (
          <div className={styles.finRow} style={{ color: booking.cautionClaim.amountClaimed > 0 ? "#dc2626" : "#059669" }}>
            <span>
              {booking.cautionClaim.amountClaimed > 0
                ? t("dc.f.cautionRetenue", { motif: booking.cautionClaim.reason || t("dc.f.voirPartenaire") })
                : t("dc.f.cautionRestituee")}
            </span>
            <span>{fmtResa(booking, booking.cautionClaim.amountClaimed)}</span>
          </div>
        )}
      </div>

      {/* ── Actions ── */}
      <div className={styles.cardActions}>
        {peutPayer && (
          <button className={styles.btnContract} onClick={handlePayNow} disabled={payingNow}>
            <Ico e="💳" /> {payingNow ? t("dc.redirection") : booking.acompteRegleLe ? t("dc.reglerSolde") : booking.modeReglement === "acompte" ? t("dc.payerAcompte") : t("dc.payerMaintenant")}
          </button>
        )}
        {booking.acompteRegleLe && !booking.isPaid && booking.status !== "cancelled" && (
          <p style={{ flexBasis: "100%", margin: 0, fontSize: ".8rem", color: "#64748b" }}>
            {t("dc.acompteRegle", { date: new Date(booking.acompteRegleLe).toLocaleDateString(localeDe(lang)) })}
          </p>
        )}
        {booking.status === "cancelled" && booking.remboursement && (
          <p role="status" style={{ flexBasis: "100%", margin: 0, fontSize: ".8rem", color: "#64748b" }}>
            {booking.remboursement.decision === "rembourse"
              ? t("dc.rembEffectue", { date: new Date(booking.remboursement.executeLe).toLocaleDateString(localeDe(lang)) })
              : booking.remboursement.decision === "aucun"
                ? t("dc.rembAucun")
                : t("dc.rembExamen")}
          </p>
        )}
        {ouvert && booking.vehicleId && (
          <Link to={`/vehicle/${booking.vehicleId}`} className={styles.btnSecondary}>
            {t("dc.voirVehicule")}
          </Link>
        )}
        {/* Reçu tripartite — à PRÉSENTER AU PARTENAIRE lors de la récupération
            du véhicule (voir pdfGenerator/ContractPage). Il disparaissait
            justement aux statuts de la remise (client_arrived,
            transaction_concluded, waiting_client_validation) et en cas de
            litige : le client arrivait à l'agence, le partenaire le marquait
            « arrivé », et le document à présenter s'évanouissait de son écran. */}
        {/* ── Report de séance proposé par le partenaire ────────────────
            Le partenaire propose, le CLIENT tranche : déplacer une séance
            payée sans son accord reviendrait à confisquer son paiement. */}
        {booking.activite?.report?.proposeLe && !booking.activite.report.accepteLe && !booking.activite.report.refuseLe && (
          <div style={{ margin: "10px 0", padding: 12, borderRadius: 10, background: "#eff6ff", border: "1.5px solid #bfdbfe" }}>
            <strong style={{ display: "block", fontSize: ".9rem", color: "#1e40af" }}><Ico e="📅" /> {t("dc.rep.titre")}</strong>
            <p style={{ margin: "6px 0", fontSize: ".86rem", color: "#334155" }}>
              {t("dc.rep.propose")}{" "}
              <strong>{new Date(booking.activite.report.nouvelleDate).toLocaleString(localeDe(lang))}</strong>
              {booking.activite.report.motif && ` (${({ meteo: 1, materiel: 1, effectif: 1, autre: 1 }[booking.activite.report.motif] ? t(`dc.rep.motif.${booking.activite.report.motif}`) : booking.activite.report.motif)})`}.
            </p>
            {booking.activite.report.note && (
              <p style={{ margin: "0 0 8px", fontSize: ".84rem", color: "#475569", fontStyle: "italic" }}>« {booking.activite.report.note} »</p>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className={styles.btnContract} disabled={reportBusy} onClick={() => repondreAuReport(true)}>
                {reportBusy ? "…" : t("dc.rep.accepter")}
              </button>
              <button type="button" className={styles.btnContract}
                style={{ background: "transparent", border: "1.5px solid currentColor", cursor: "pointer", font: "inherit" }}
                disabled={reportBusy} onClick={() => repondreAuReport(false)}>
                {t("dc.rep.refuser")}
              </button>
            </div>
            <p style={{ margin: "8px 0 0", fontSize: ".78rem", color: "#6d7a95" }}>
              {t("dc.rep.aide")}
            </p>
          </div>
        )}

        {/* ── Billet à QR code (séances de loisirs) ─────────────────────── */}
        {booking.type === "activite" && ["confirmed", "preparing", "ready", "in_progress"].includes(booking.status) && booking.id && (
          <div style={{ margin: "10px 0", padding: 12, borderRadius: 10, background: "#fafafa", border: "1.5px solid #e2e8f0" }}>
            <strong style={{ display: "block", fontSize: ".9rem", color: "#0f1b3f" }}><Ico e="🎟️" /> {t("dc.bil.titre")}</strong>
            {booking.activite?.billet?.scanneLe ? (
              <p style={{ margin: "6px 0 0", fontSize: ".86rem", color: "#059669" }}>
                ✓ {t("dc.bil.presente")} {new Date(booking.activite.billet.scanneLe).toLocaleString(localeDe(lang))}.
              </p>
            ) : billet ? (
              <div style={{ textAlign: "center", marginTop: 8 }}>
                <img src={billet.qr} alt={t("dc.bil.alt")} style={{ width: 200, height: 200, maxWidth: "100%" }} />
                <p style={{ margin: "6px 0 0", fontSize: ".82rem", color: "#475569" }}>
                  {billet.participants > 1 ? t("dc.bil.participants", { n: billet.participants }) : t("dc.bil.participant", { n: billet.participants })} · {billet.reference}
                </p>
                <p style={{ margin: "4px 0 0", fontSize: ".78rem", color: "#6d7a95" }}>
                  {t("dc.bil.aide")}
                </p>
              </div>
            ) : (
              <>
                <p style={{ margin: "6px 0", fontSize: ".84rem", color: "#475569" }}>
                  {t("dc.bil.aide2")}
                </p>
                <button type="button" className={styles.btnContract} disabled={billetEtat === "charge"} onClick={demanderBillet}>
                  {billetEtat === "charge" ? "…" : t("dc.bil.afficher")}
                </button>
                {billetEtat === "erreur" && (
                  <p style={{ margin: "6px 0 0", fontSize: ".82rem", color: "#b45309" }}>{billetErreur}</p>
                )}
              </>
            )}
          </div>
        )}

        {/* ── Échéancier d'une mise à disposition longue durée ───────────
            En lecture seule : c'est le partenaire qui encaisse et constate. */}
        {ouvert && booking.chauffeurContrat && (
          <div style={{ margin: "10px 0", padding: 12, borderRadius: 10, background: "#fafafa", border: "1.5px solid #e2e8f0" }}>
            <strong style={{ display: "block", fontSize: ".9rem", color: "#0f1b3f" }}>
              <Ico e="🧾" /> {t("dc.ctr.titre", { n: booking.chauffeurContrat.dureeMois })}
            </strong>
            <p style={{ margin: "6px 0", fontSize: ".84rem", color: "#475569" }}>
              {fmtResa(booking, booking.chauffeurContrat.mensualite)} {t("dc.ctr.parMois")}
              {booking.chauffeurContrat.remisePourcent > 0 && ` — ${t("dc.ctr.remise", { n: booking.chauffeurContrat.remisePourcent })}`}.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {(booking.chauffeurContrat.echeances || []).map((e) => {
                // Même règle que le serveur et que le tableau de bord
                // partenaire (src/constants/echeancier.js) : recomparer les
                // dates ici ferait une troisième implémentation.
                const statut = statutEcheance(e, booking.status);
                return (
                  <div key={e.numero} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".82rem", padding: "4px 0", borderTop: "1px solid #e9eef5" }}>
                    <span style={{ minWidth: 26, fontWeight: 700, color: "#334155" }}>#{e.numero}</span>
                    <span style={{ flex: 1, color: "#6d7a95" }}>{new Date(e.dateEcheance).toLocaleDateString(localeDe(lang))}</span>
                    <strong style={{ textDecoration: statut === "annulee" ? "line-through" : "none" }}>{fmtResa(booking, e.montant)}</strong>
                    <span style={{ minWidth: 68, textAlign: "right", fontWeight: 600, color: COULEUR_ECHEANCE[statut] }}>
                      {libelleOu(t, `gc.ech.${statut}`, LIBELLE_ECHEANCE[statut])}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Pièce détachée : pas de contrat de location — seul le reçu (après
            réception) a un sens. */}
        {ouvert && recuDisponible && booking.id && (
          <>
            <Link to={`/contract/${booking.id}`} className={styles.btnContract}>
              <Ico e="📄" /> {t("dc.monContrat")}
            </Link>
            <button
              type="button"
              className={styles.btnContract}
              style={{ background: "transparent", border: "1.5px solid currentColor", cursor: "pointer", font: "inherit" }}
              onClick={async () => {
                const r = await downloadAuthFile(`/api/contracts/${booking.id}/pdf`, `contrat-${booking.reference || booking.id}.pdf`, token);
                if (!r.ok) toastErr(r.message);
              }}
            >
              <Ico e="⬇️" /> PDF
            </button>
          </>
        )}
        {ouvert && ["client_arrived", "transaction_concluded", "waiting_client_validation", "completed"].includes(booking.status) && booking.id && (
          <button
            type="button"
            className={styles.btnContact}
            style={{ cursor: "pointer", font: "inherit", border: "none" }}
            onClick={async () => {
              const r = await downloadAuthFile(`/api/bookings/${booking.id}/receipt`, `recu-${booking.reference || booking.id}.pdf`, token);
              if (!r.ok) toastErr(r.message);
            }}
          >
            <Ico e="🧾" /> {t("dc.recu")}
          </button>
        )}
        {/* Refonte (demande explicite) : l'appel ne passe plus jamais
            directement chez le partenaire — uniquement sur le service client
            VIT AUTO dédié au pays de l'annonce/du chauffeur, pour que l'admin
            puisse gérer la demande à la place du partenaire si besoin. */}
        {ouvert && isActive && booking.partnerPhone && (
          <a href={`tel:${booking.country === "CI" ? "+2250748124635" : "+212607742672"}`} className={styles.btnContact}>
            <Ico e="📞" /> {t("dc.appelerSupport")}
          </a>
        )}
        {/* Page de suivi unique (lot 3b, 22/12/2026) — seulement carte dépliée, pour ne pas surcharger la liste. */}
        {ouvert && booking.id && (
          <Link to={`/suivi/${booking.id}`} className={styles.btnContact} data-testid="lien-suivi-carte">
            {t("dc.voirSuivi")}
          </Link>
        )}
        {canMessagePartner && (ouvert || actionPrincipale === "message") && (
          <button className={styles.btnContact} onClick={handleContactPartner} disabled={contacting}>
            <Ico e="💬" /> {contacting ? t("dc.ouverture") : t("dc.messagePartenaire")}
          </button>
        )}
        {canMarkDriverArrived && (ouvert || actionPrincipale === "arrivee") && (
          <button className={styles.btnContract} onClick={() => onMissionAction("arrived")} disabled={validating}>
            <Ico e="📍" /> {validating ? "…" : t("dc.chauffeurArrive")}
          </button>
        )}
        {canCompleteMission && (ouvert || actionPrincipale === "terminer") && (
          <button className={styles.btnSubmitReview} onClick={() => onMissionAction("complete")} disabled={validating}>
            <Ico e="🏁" /> {validating ? "…" : t("dc.terminerMission")}
          </button>
        )}
        {isCompleted && cibleAvis(booking) && !booking.hasReview && (ouvert || actionPrincipale === "avis") && (
          <button className={styles.btnReview} onClick={() => onReview(booking)}>
            <Ico e="⭐" /> {t("dc.avis.laisser")}
          </button>
        )}
        {ouvert && isCompleted && cibleAvis(booking) && booking.hasReview && (
          <span className={styles.btnReview} style={{ opacity: 0.6, cursor: "default" }}>
            <Ico e="✅" /> {t("dc.avisPublie")}
          </span>
        )}
        {/* VIT AUTO Logistique : demande de transport rattachée à la commande,
            mise en relation gratuite (aucun paiement ni frais déclenché). */}
        {ouvert && booking.type === "piece" && !["cancelled", "rejected"].includes(booking.status) && (
          <Link to={`/logistique?commande=booking:${booking.id}`} className={styles.btnContract}><Ico e="📦" /> {t("dc.organiserTransport")}</Link>
        )}
        {peutRereserver && (ouvert || actionPrincipale === "rereserver") && (
          <Link to={`/booking/${booking.vehicleId}`} className={styles.btnContract}>
            <Ico e="🔁" /> {t("dc.reserverANouveau")}
          </Link>
        )}
        {ouvert && canCancel && booking.type === "location" && !showModify && (
          <button className={styles.btnContract} onClick={() => { setShowModify(true); setModifyForm({ startDate: "", endDate: "" }); setModifyError(null); }}>
            <Ico e="📅" /> {t("dc.modifierDates")}
          </button>
        )}
        {ouvert && canExtend && !showExtend && (
          <button className={styles.btnContract} onClick={() => { setShowExtend(true); setExtendDate(""); setExtendError(null); }}>
            <Ico e="➕" /> {t("dc.prolonger")}
          </button>
        )}
        {chauffeurRemplace && !["cancelled", "completed"].includes(booking.status) && (
          <p role="note" style={{ flexBasis: "100%", margin: 0, background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "8px 12px", fontSize: ".84rem", color: "#1e3a8a" }}>
            {canCancel ? t("dc.remplace") : t("dc.remplaceSupport")}
          </p>
        )}
        {ouvert && canCancel && !confirmCancel && (
          <button className={styles.btnDanger} onClick={() => { setConfirmCancel(true); setCancelReasonCode(chauffeurRemplace ? "chauffeur_remplace" : ""); setCancelReasonText(""); }}>
            {t("dc.annuler")}
          </button>
        )}
        <button
          type="button"
          className={styles.btnDetails}
          aria-expanded={ouvert}
          onClick={() => setOuvert((v) => !v)}
        >
          {ouvert ? t("dc.masquerDetails") : t("dc.details")}
        </button>
        {showModify && (
          <div className={styles.confirmBar} style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <input type="date" value={modifyForm.startDate} onChange={(e) => setModifyForm((p) => ({ ...p, startDate: e.target.value }))} style={{ flex: 1 }} />
              <input type="date" value={modifyForm.endDate} onChange={(e) => setModifyForm((p) => ({ ...p, endDate: e.target.value }))} style={{ flex: 1 }} />
            </div>
            {modifyError && <span style={{ color: "#dc2626", fontSize: ".82rem" }}>{modifyError}</span>}
            <div style={{ display: "flex", gap: 8 }}>
              <button className={styles.btnDangerSm} disabled={modifying} onClick={handleModifyDates}>
                {modifying ? "…" : t("dc.confirmerDates")}
              </button>
              <button className={styles.btnGhost} onClick={() => setShowModify(false)}>{t("dc.annuler")}</button>
            </div>
          </div>
        )}
        {showExtend && (
          <div className={styles.confirmBar} style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <label style={{ fontSize: ".82rem" }}>
              {t("dc.nouvelleFin", { date: booking.endDate ? new Date(booking.endDate).toLocaleDateString(localeDe(lang)) : "—" })}
            </label>
            <input type="date" value={extendDate} onChange={(e) => setExtendDate(e.target.value)} />
            {extendError && <span style={{ color: "#dc2626", fontSize: ".82rem" }}>{extendError}</span>}
            <div style={{ display: "flex", gap: 8 }}>
              <button className={styles.btnDangerSm} disabled={extending || !extendDate} onClick={handleExtend}>
                {extending ? "…" : t("dc.confirmerProlongation")}
              </button>
              <button className={styles.btnGhost} onClick={() => setShowExtend(false)}>{t("dc.annuler")}</button>
            </div>
          </div>
        )}
        {confirmCancel && (
          <div className={styles.confirmBar} style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <span>
              {t("dc.confirmerAnnulation")}
              {booking.isPaid && ONLINE_PAY_METHODS.includes(booking.paidWith)
                ? " " + t("dc.annulPaye")
                : " " + t("dc.annulNonPaye")}
            </span>
            <label style={{ fontSize: ".82rem" }}>
              {t("dc.motifAnnulation")} <span style={{ color: "#dc2626" }}>*</span>
            </label>
            <select value={cancelReasonCode} onChange={(e) => setCancelReasonCode(e.target.value)}>
              <option value="">{t("dc.selectMotif")}</option>
              {CLIENT_CANCEL_REASONS.filter(([code]) => code !== "chauffeur_remplace" || chauffeurRemplace).map(([code, label]) => (
                <option key={code} value={code}>{libelleOu(t, `dc.motif.${code}`, label)}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder={t("dc.precisions")}
              value={cancelReasonText}
              onChange={(e) => setCancelReasonText(e.target.value)}
              maxLength={500}
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className={styles.btnDangerSm}
                disabled={cancelling || !cancelReasonCode}
                onClick={async () => {
                  setCancelling(true);
                  const res = await onCancel(booking.id, cancelReasonCode, cancelReasonText);
                  setCancelling(false);
                  if (res?.ok !== false) setConfirmCancel(false);
                }}
              >
                {cancelling ? "…" : t("dc.ouiAnnuler")}
              </button>
              <button className={styles.btnGhost} onClick={() => setConfirmCancel(false)}>
                {t("dc.non")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const DetailRow = ({ icon, label, value }) => (
  <div className={styles.detailRow}>
    <span className={styles.detailLabel}>
      <span className={styles.detailIcon}><Ico e={icon} /></span>
      {label}
    </span>
    <span className={styles.detailValue}>{value}</span>
  </div>
);

export default Dashboard;
