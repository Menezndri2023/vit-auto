import Ico from "../components/Icone/Ico";
import { useState, useMemo, useEffect, useRef } from "react";
import { useOngletVisible } from "../hooks/useOngletVisible";
import { Link, useNavigate, Navigate, useLocation } from "react-router-dom";
import { useVehicles } from "../context/VehicleContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import { estUniquementLoisirs, estUniquementPieces, estUniquementChauffeur, couvreSecteur } from "../constants/partnerTaxonomy";
import TwoFactorSetup from "../components/TwoFactorSetup/TwoFactorSetup";
import ConfirmDialog from "../components/ConfirmDialog/ConfirmDialog";
import styles from "./Profile.module.css";
import { lireDocument } from "../utils/compresserDocument";
import { montantEnUSD } from "../utils/prixAnnonce";
import MaFormuleCompte from "../components/MaFormule/MaFormuleCompte.jsx";

// ── Statuts des réservations / commandes ───────────────────
const STATUS_CFG = {
  "À confirmer": { label: "En attente",  color: "#f59e0b", bg: "#fffbeb" },
  pending:       { label: "En attente",  color: "#f59e0b", bg: "#fffbeb" },
  confirmed:     { label: "Confirmé",    color: "#3b82f6", bg: "#eff6ff" },
  in_progress:   { label: "En cours",    color: "#33508f", bg: "#f4f6fb" },
  completed:     { label: "Terminé",     color: "#10b981", bg: "#ecfdf5" },
  cancelled:     { label: "Annulé",      color: "#ef4444", bg: "#fef2f2" },
};

const VEHICLE_STATUS = {
  approved: { label: "Publié",      color: "#10b981", bg: "#ecfdf5" },
  pending:  { label: "En attente",  color: "#f59e0b", bg: "#fffbeb" },
  rejected: { label: "Rejeté",      color: "#ef4444", bg: "#fef2f2" },
};

// ── Carte de réservation (clients) ─────────────────────────
const BookingCard = ({ booking, onCancel }) => {
  const { fmtResa } = useCurrency(); // montant dans la devise de la réservation (lot 3)
  const cfg  = STATUS_CFG[booking.status] || STATUS_CFG["À confirmer"];
  const date = booking.createdAt
    ? new Date(booking.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : "—";
  // Pièce : annulable tant qu'elle n'est pas expédiée (miroir de cancelBookingByClient).
  const canCancel = ["pending", "À confirmer", "confirmed"].includes(booking.status) || (booking.type === "piece" && booking.status === "preparing");
  const typeLabel = booking.type === "essai" ? "🔑 Essai" : booking.type === "chauffeur" ? "🧑‍✈️ Chauffeur" : booking.type === "leasing" ? "📊 Leasing" : "🚗 Location";
  return (
    <div className={styles.bookingCard}>
      <div className={styles.bcLeft}>
        <span className={styles.bcType}>{typeLabel}</span>
        <p className={styles.bcName}>{booking.vehicleName || "Véhicule"}</p>
        <p className={styles.bcDate}>{booking.reference ? `Réf. ${booking.reference} · ` : ""}{date}</p>
      </div>
      <div className={styles.bcRight}>
        {(booking.total || booking.montantTotal) > 0 && (
          <p className={styles.bcTotal}>{fmtResa(booking, booking.total || booking.montantTotal)}</p>
        )}
        <span className={styles.bcBadge} style={{ color: cfg.color, background: cfg.bg }}>{cfg.label}</span>
        {canCancel && onCancel && (
          <button className={styles.cancelBtnSmall} onClick={() => onCancel(booking.id, "Annulé par le client")} title="Annuler">
            ✕ Annuler
          </button>
        )}
      </div>
    </div>
  );
};

// ── Carte de commande reçue (partenaires) ──────────────────
const OrderCard = ({ order }) => {
  const { fmtResa } = useCurrency(); // montant dans la devise de la réservation (lot 3)
  const cfg  = STATUS_CFG[order.status] || STATUS_CFG["À confirmer"];
  const date = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : "—";
  const typeLabel = order.type === "essai" ? "🔑 Essai" : order.type === "chauffeur" ? "🧑‍✈️ Chauffeur" : order.type === "leasing" ? "📊 Leasing" : "🚗 Location";
  return (
    <div className={styles.bookingCard}>
      <div className={styles.bcLeft}>
        <span className={styles.bcType}>{typeLabel}</span>
        <p className={styles.bcName}>{order.vehicleName || "Véhicule"}</p>
        <p className={styles.bcDate}>
          Client : {order.firstName} {order.lastName} — {date}
        </p>
        {order.reference && <p className={styles.bcDate} style={{ fontFamily:"monospace" }}>Réf. {order.reference}</p>}
      </div>
      <div className={styles.bcRight}>
        {order.partnerPayout > 0 && <p className={styles.bcTotal} style={{ color: "#10b981" }}>{fmtResa(order, order.partnerPayout)}</p>}
        <span className={styles.bcBadge} style={{ color: cfg.color, background: cfg.bg }}>{cfg.label}</span>
      </div>
    </div>
  );
};

// ── Carte de publication (partenaires) ─────────────────────
const PublicationCard = ({ vehicle }) => {
  const { fmt, rateFromUSD } = useCurrency();
  const st    = VEHICLE_STATUS[vehicle.status] || VEHICLE_STATUS.pending;
  const score = vehicle.validationScore;
  const scoreColor =
    score >= 65 ? "#10b981" : score >= 40 ? "#f59e0b" : "#ef4444";

  return (
    <div className={styles.pubCard}>
      <div className={styles.pubCardLeft}>
        {vehicle.image
          ? <img src={vehicle.image} alt={vehicle.name} className={styles.pubThumb} loading="lazy" decoding="async" />
          : <div className={styles.pubThumbFallback}><Ico e="🚗" /></div>
        }
      </div>
      <div className={styles.pubCardBody}>
        <div className={styles.pubCardTitle}>
          <span className={styles.pubName}>{vehicle.name || vehicle.title}</span>
          <span className={styles.bcBadge} style={{ color: st.color, background: st.bg }}>{st.label}</span>
        </div>
        <p className={styles.pubMeta}>
          {vehicle.type === "location" ? `${fmt(montantEnUSD(vehicle, vehicle.pricePerDay, rateFromUSD))} / jour` : fmt(montantEnUSD(vehicle, vehicle.priceForSale || vehicle.buyPrice, rateFromUSD))}
          {vehicle.ville ? ` · ${vehicle.ville}` : ""}
        </p>

        {/* Score de validation */}
        {score != null && vehicle.status !== "approved" && (
          <div className={styles.pubScoreWrap}>
            <div className={styles.pubScoreBar}>
              <div style={{ width: `${score}%`, background: scoreColor, height: "100%", borderRadius: "99px" }} />
            </div>
            <span className={styles.pubScoreLabel} style={{ color: scoreColor }}>{score}/100</span>
          </div>
        )}

        {/* Erreurs de validation */}
        {vehicle.validationErrors?.length > 0 && vehicle.status !== "approved" && (
          <ul className={styles.pubErrors}>
            {vehicle.validationErrors.slice(0, 2).map((e, i) => (
              <li key={i}><Ico e="❌" /> {e}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

// ── Page principale ────────────────────────────────────────
const IDENTITY_TYPE_LABELS = {
  cni:          "Carte Nationale d'Identité",
  passport:     "Passeport",
  permis:       "Permis de conduire",
  carte_sejour: "Carte de séjour",
};

const IDENTITY_STATUS_CFG = {
  not_submitted: { label: "Non soumise",     color: "#94a3b8", bg: "#f8fafc"  },
  pending:       { label: "En vérification", color: "#f59e0b", bg: "#fffbeb"  },
  verified:      { label: "Vérifiée ✓",      color: "#10b981", bg: "#ecfdf5"  },
  rejected:      { label: "Refusée",         color: "#ef4444", bg: "#fef2f2"  },
};

// Statuts KYC avancé (nouveau système OCR + face match)
const KYC_STATUS_CFG = {
  EN_ATTENTE:            { label: "KYC en attente",     color: "#f59e0b", bg: "#fffbeb", icon: "⏳" },
  A_REVOIR_MANUELLEMENT: { label: "KYC en révision",    color: "#2563eb", bg: "#dbeafe", icon: "🔍" },
  VERIFIE:               { label: "KYC vérifié ✓",      color: "#059669", bg: "#d1fae5", icon: "✅" },
  REFUSE:                { label: "KYC refusé",          color: "#dc2626", bg: "#fee2e2", icon: "❌" },
};

const Profile = () => {
  const navigate  = useNavigate();
  const location  = useLocation();
  const { user, isAuthenticated, token, updateUser, setSession, logout } = useAuth();
  const { bookings, partnerVehicles, partnerBookings, removeBooking } = useVehicles();
  const { success: toastSuccess, error: toastError } = useToast();
  const { fmt, COUNTRIES_CONFIG } = useCurrency();
  const { t } = useI18n();

  const isPartner = user?.role === "partenaire" || user?.role === "admin";

  // Mes publications = TOUTES les annonces, quel que soit le métier
  // (26/12/2026) : fiches chauffeur, activités et pièces s'ajoutent aux
  // véhicules, chacune avec « Modifier » qui ouvre sa fenêtre dans l'espace
  // partenaire. Avant, seuls les véhicules apparaissaient — un chauffeur ne
  // retrouvait pas son prix.
  const [autresPublications, setAutresPublications] = useState([]);
  useEffect(() => {
    if (!token || user?.role !== "partenaire") return;
    let annule = false;
    const sources = [
      couvreSecteur(user, "chauffeur") && ["chauffeur", "Fiche chauffeur", "/api/drivers/mine", "drivers", (d) => `${d.firstName || ""} ${d.lastName || ""}`.trim() + (d.title ? ` — ${d.title}` : "")],
      couvreSecteur(user, "loisirs")   && ["activite",  "Activité",        "/api/activities/mine", "activities", (a) => a.title],
      couvreSecteur(user, "pieces")    && ["piece",     "Pièce détachée",  "/api/parts/mine", "parts", (p) => p.title],
    ].filter(Boolean);
    Promise.all(sources.map(([genre, type, url, cle, titre]) =>
      fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : {}))
        .then((d) => (d[cle] || []).map((x) => ({ genre, type, id: String(x._id), titre: titre(x) || type, status: x.status })))
        .catch(() => []),
    )).then((listes) => { if (!annule) setAutresPublications(listes.flat()); });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.role, user?.partnerActivity, (user?.partnerActivities || []).join(",")]);
  const nbPublications = partnerVehicles.length + autresPublications.length;

  // ── Tous les hooks avant le return conditionnel ────────────
  // ?onglet=securite ouvre directement la sécurité (rappel 2FA de l'administration).
  const [activeTab, setActiveTab] = useState(() => {
    // ?onglet=formule ouvre « Ma formule » (lien de l'espace partenaire, lot 3).
    try {
      const o = new URLSearchParams(window.location.search).get("onglet");
      return o === "securite" ? "security" : o === "formule" ? "formule" : "personal";
    } catch { return "personal"; }
  });
  const barreOnglets = useRef(null);
  useOngletVisible(barreOnglets, activeTab, `.${styles.activeTab}`);
  const [saving, setSaving]       = useState(false);
  const [saved, setSaved]         = useState(false);

  // ── Identité ───────────────────────────────────────────────
  const [identityForm, setIdentityForm] = useState({
    type: "cni", number: "", expiryDate: "",
    frontImage: "", backImage: "", selfie: "",
  });
  const [identitySubmitting, setIdentitySubmitting] = useState(false);
  const [identitySubmitted,  setIdentitySubmitted]  = useState(false);

  // ── Changement de mot de passe ─────────────────────────────
  const [pwdForm,     setPwdForm]     = useState({ current: "", next: "", confirm: "" });
  const [pwdChanging, setPwdChanging] = useState(false);
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [showOldPwd,     setShowOldPwd]     = useState(false);
  const [showNewPwd,     setShowNewPwd]     = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);

  // ── Changement d'e-mail ─────────────────────────────────────
  const [showEmailChangeForm, setShowEmailChangeForm] = useState(false);
  const [emailChangeForm, setEmailChangeForm] = useState({ newEmail: "", currentPassword: "" });
  const [emailChanging, setEmailChanging] = useState(false);

  // ── Auto-désactivation du compte ───────────────────────────
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);
  const [deactivating, setDeactivating] = useState(false);

  // ── Déconnexion des autres appareils ────────────────────────
  const [loggingOutOthers, setLoggingOutOthers] = useState(false);

  const [profileData, setProfileData] = useState({
    firstName:     user?.firstName     || "",
    lastName:      user?.lastName      || "",
    email:         user?.email         || "",
    phone:         user?.phone         || "",
    address:       user?.address       || "",
    country:       user?.country       || "",
    licenseNumber: user?.licenseNumber || "",
    // Le serveur renvoie un ISO datetime (ex: "2027-01-01T00:00:00.000Z") —
    // <input type="date"> exige strictement "YYYY-MM-DD", sinon reste vide.
    licenseExpiry: user?.licenseExpiry ? String(user.licenseExpiry).slice(0, 10) : "",
    profilePhoto:  user?.profilePhoto  || "",
    // Présentation publique du partenaire (page /partner/:id) — jusqu'ici
    // aucun écran ne permettait de la renseigner (2026-09-14, NEMO Diving).
    business: {
      companyName: user?.business?.companyName || "",
      description: user?.business?.description || "",
      website:     user?.business?.website     || "",
      logo:        user?.business?.logo        || "",
    },
    defaultLocation: { city: user?.defaultLocation?.city || "" },
  });

  const [notifications, setNotifications] = useState({
    emailReminders:       user?.notif_emailReminders       ?? true,
    smsReminders:         user?.notif_smsReminders         ?? false,
    promotionalEmails:    user?.notif_promotionalEmails    ?? true,
    bookingConfirmations: user?.notif_bookingConfirmations ?? true,
  });

  // ── Données partenaire ─────────────────────────────────────
  const partnerVehicleIds = useMemo(() =>
    new Set(partnerVehicles.map((v) => String(v.id || v._id))),
    [partnerVehicles]
  );

  const partnerOrders = useMemo(() =>
    partnerBookings.length > 0
      ? partnerBookings
      : bookings.filter((b) => partnerVehicleIds.has(String(b.vehicleId))),
    [partnerBookings, bookings, partnerVehicleIds]
  );

  const activePartnerOrders = partnerOrders.filter(
    (b) => !["completed", "cancelled"].includes(b.status)
  );

  const netRevenue = partnerOrders
    .filter((b) => b.status === "completed")
    .reduce((s, b) => s + (Number(b.partnerPayout) || 0), 0);

  // ── Données client ─────────────────────────────────────────
  const userBookings = useMemo(() =>
    bookings.filter((b) =>
      String(b.userId) === String(user?.id) ||
      (b.email && b.email.toLowerCase() === user?.email?.toLowerCase())
    ),
    [bookings, user]
  );

  const totalSpent  = userBookings.reduce((s, b) => s + (Number(b.total) || 0), 0);
  const activeCount = userBookings.filter(
    (b) => !["completed", "cancelled"].includes(b.status)
  ).length;

  // ── Avatar ─────────────────────────────────────────────────
  const initials = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .map((n) => n[0].toUpperCase())
    .join("") || user?.email?.[0]?.toUpperCase() || "?";

  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
    : null;

  const roleLabel = {
    client:     "Client",
    partenaire: "Partenaire",
    admin:      "Administrateur",
  }[user?.role] || "Client";

  const roleStyle = {
    client:     styles.roleClient,
    partenaire: styles.rolePartner,
    admin:      styles.roleAdmin,
  }[user?.role] || styles.roleClient;

  // ── Onglets selon le rôle ──────────────────────────────────
  const tabs = isPartner
    ? [
        { key: "personal",      label: t("profile.info") },
        // « Ma formule » vit dans Mon compte (lot 3, exploitant 23/12/2026).
        { key: "formule",       label: "Ma formule" },
        {
          key: "publications",
          label: `${t("profile.publications")}${nbPublications ? ` (${nbPublications})` : ""}`,
        },
        {
          key: "commandes",
          label: `${t("dash.myOrders")}${partnerOrders.length ? ` (${partnerOrders.length})` : ""}`,
        },
        { key: "notifications", label: "Notifications" },
        { key: "security",      label: t("profile.security") },
      ]
    : [
        { key: "personal",      label: t("profile.info") },
        {
          key: "bookings",
          label: `${t("profile.bookings")}${userBookings.length ? ` (${userBookings.length})` : ""}`,
        },
        { key: "notifications", label: "Notifications" },
        { key: "security",      label: t("profile.security") },
      ];

  // ── Stats selon le rôle ────────────────────────────────────
  const stats = isPartner
    ? [
        {
          value: partnerVehicles.filter((v) => v.status === "approved").length,
          label: t("vehicle.available") || "Publiées",
        },
        {
          value: partnerVehicles.filter((v) => v.status === "pending").length,
          label: t("dash.status.pending") || "En attente",
          warn: true,
        },
        {
          value: activePartnerOrders.length,
          label: t("dash.myOrders") || "Commandes en cours",
        },
        {
          value: fmt(netRevenue),
          label: t("profile.revenue") || "Revenus nets",
          accent: true,
        },
      ]
    : [
        { value: userBookings.length, label: t("profile.bookings") || "Réservations" },
        { value: fmt(totalSpent),     label: t("dash.spend")       || "Total dépensé" },
        { value: activeCount,         label: t("dash.tab.active") || "En cours" },
      ];

  // ── Rafraîchit le profil au chargement ─────────────────────
  // AuthContext.user peut provenir de safeUser() (login/register), qui
  // n'expose ni pendingEmail ni twoFactor — sans ce rechargement, un
  // changement d'email en attente ou un 2FA déjà activé n'apparaîtrait pas
  // tant que l'utilisateur n'aurait pas déclenché une autre sauvegarde.
  useEffect(() => {
    if (!token) return;
    fetch("/api/users/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data) => { if (data?.user) updateUser(data.user); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ── Handlers ───────────────────────────────────────────────
  const handleProfileChange = (field, value) =>
    setProfileData((p) => ({ ...p, [field]: value }));

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      toastError("Format d'image invalide (SVG non accepté).");
      return;
    }
    // Compressée au lieu d'être refusée au-delà de 3 Mo : une photo de
    // téléphone dépasse presque toujours ce seuil (utils/compresserDocument.js).
    lireDocument(file).then(({ data: photo }) => {
      setProfileData((p) => ({ ...p, profilePhoto: photo }));
      // Passé explicitement : setProfileData ne met à jour l'état que de façon asynchrone,
      // donc handleSave() lirait encore l'ancienne valeur (sans la photo) s'il fallait
      // compter sur la fermeture de `profileData` au lieu de cette valeur fraîche.
      handleSave(null, { profilePhoto: photo });
    }).catch((err) => toastError(err.message));
  };

  const handleBusinessChange = (field, value) =>
    setProfileData((p) => ({ ...p, business: { ...p.business, [field]: value } }));

  const handleLogoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      toastError("Format d'image invalide (SVG non accepté).");
      return;
    }
    lireDocument(file).then(({ data }) => handleBusinessChange("logo", data)).catch((err) => toastError(err.message));
  };

  const handleNotifChange = (field, value) =>
    setNotifications((p) => ({ ...p, [field]: value }));

  const handleSave = async (e, overrides = {}) => {
    e?.preventDefault();
    setSaving(true);
    const payload = {
      ...profileData,
      ...overrides,
      notif_emailReminders:       notifications.emailReminders,
      notif_smsReminders:         notifications.smsReminders,
      notif_promotionalEmails:    notifications.promotionalEmails,
      notif_bookingConfirmations: notifications.bookingConfirmations,
    };
    try {
      const res = await fetch("/api/users/me", {
        method:  "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.user) {
        updateUser(data.user);
        toastSuccess("Profil mis à jour avec succès.");
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      } else {
        // Ne jamais prétendre que c'est sauvegardé si le serveur a répondu une erreur —
        // sinon la photo/les préférences donnent l'illusion d'être enregistrées alors
        // qu'elles ne le sont pas (bug observé précédemment).
        toastError(data?.message || "Erreur lors de la sauvegarde. Réessayez.");
      }
    } catch {
      toastError("Erreur réseau — impossible de contacter le serveur. Réessayez.");
    } finally {
      setSaving(false);
    }
  };

  // ── Handler identité ───────────────────────────────────────
  const handleIdentityImage = (field) => (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    // Compressée : trois photos brutes de téléphone dépassaient les limites du
    // serveur et l'envoi échouait (2026-10-05, utils/compresserDocument.js).
    lireDocument(file)
      .then(({ data, type }) => {
        if (type !== "image") { toastError("Envoyez une photo de la pièce (pas un PDF)."); return; }
        setIdentityForm((p) => ({ ...p, [field]: data }));
      })
      .catch((err) => toastError(err.message));
  };

  const handleIdentitySubmit = async (e) => {
    e.preventDefault();
    if (!identityForm.number.trim()) { toastError("Numéro de pièce requis."); return; }
    setIdentitySubmitting(true);
    try {
      const res  = await fetch("/api/users/me/identity", {
        method:  "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify(identityForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur.");
      toastSuccess("Pièce d'identité soumise. En attente de vérification.");
      setIdentitySubmitted(true);
      updateUser({ ...user, identity: { ...user.identity, status: "pending" } });
    } catch (err) {
      toastError(err.message || "Erreur lors de la soumission.");
    } finally {
      setIdentitySubmitting(false);
    }
  };

  // ── Handler changement mot de passe ────────────────────────
  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.next.length < 6) { toastError("Minimum 6 caractères."); return; }
    if (pwdForm.next !== pwdForm.confirm) { toastError("Les mots de passe ne correspondent pas."); return; }
    setPwdChanging(true);
    try {
      const res  = await fetch("/api/auth/change-password", {
        method:  "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ currentPassword: pwdForm.current, newPassword: pwdForm.next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur.");
      // Le changement de mot de passe invalide l'ancien token (voir tokenVersion,
      // server/middleware/auth.js) — sans appliquer le nouveau immédiatement, la
      // session en cours serait rejetée (401) à la toute prochaine requête.
      if (data.token) setSession(user, data.token);
      toastSuccess("Mot de passe modifié avec succès !");
      setPwdForm({ current: "", next: "", confirm: "" });
      setShowPwdForm(false);
    } catch (err) {
      toastError(err.message || "Erreur.");
    } finally {
      setPwdChanging(false);
    }
  };

  // ── Handler changement d'e-mail ────────────────────────────
  const handleRequestEmailChange = async (e) => {
    e.preventDefault();
    setEmailChanging(true);
    try {
      const res  = await fetch("/api/users/me/email-change", {
        method:  "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify({
          newEmail:        emailChangeForm.newEmail,
          currentPassword: emailChangeForm.currentPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur.");
      toastSuccess(data.message || "Vérifiez votre nouvelle adresse e-mail.");
      // Optimiste — la valeur autoritaire sera de toute façon reconfirmée par
      // /api/users/me au prochain chargement (voir useEffect ci-dessus).
      updateUser({ ...user, pendingEmail: emailChangeForm.newEmail });
      setEmailChangeForm({ newEmail: "", currentPassword: "" });
      setShowEmailChangeForm(false);
    } catch (err) {
      toastError(err.message || "Erreur.");
    } finally {
      setEmailChanging(false);
    }
  };

  // ── Handler auto-désactivation du compte ───────────────────
  const handleDeactivateAccount = async (password) => {
    setDeactivating(true);
    try {
      const res  = await fetch("/api/users/me/deactivate", {
        method:  "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur.");
      toastSuccess(data.message || "Votre compte a été supprimé.");
      // Le token courant est immédiatement invalide côté serveur (isActive:false
      // + tokenVersion incrémenté) — déconnexion locale obligatoire. `logout()`
      // tente aussi de révoquer le refresh token (non bloquant si déjà invalide).
      await logout(); // redirige vers l'accueil

    } catch (err) {
      toastError(err.message || "Erreur.");
      setDeactivating(false);
    }
  };

  // ── Handler déconnexion des autres appareils ───────────────
  const handleLogoutOtherSessions = async () => {
    setLoggingOutOthers(true);
    try {
      const res  = await fetch("/api/auth/logout-others", {
        method:  "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur.");
      // Nouveau token pour la session courante — sinon cette session se
      // déconnecterait elle-même à sa prochaine requête (même logique que
      // handleChangePassword ci-dessus).
      if (data.token) setSession(user, data.token);
      toastSuccess(data.message || "Déconnecté de tous les autres appareils.");
    } catch (err) {
      toastError(err.message || "Erreur.");
    } finally {
      setLoggingOutOthers(false);
    }
  };

  // ── Guard : redirection propre avec retour possible ────────
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <div className={styles.page}>

      {/* ── En-tête ─────────────────────────────────────── */}
      <div className={styles.profileHeader}>
        <div className={styles.avatarWrap} style={{ position: "relative" }}>
          <label
            htmlFor="profilePhotoInput"
            title="Changer la photo de profil"
            style={{ cursor: "pointer", display: "block" }}
          >
            <div
              className={`${styles.avatar} ${isPartner ? styles.avatarPartner : ""}`}
              style={profileData.profilePhoto ? {
                backgroundImage: `url(${profileData.profilePhoto})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              } : undefined}
            >
              {!profileData.profilePhoto && initials}
            </div>
            <span style={{
              position: "absolute", bottom: 0, right: 0,
              background: "#0f1b3f", color: "#fff", borderRadius: "50%",
              width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "0.85rem", border: "2px solid #fff",
            }}>
              <Ico e="📷" />
            </span>
          </label>
          <input
            id="profilePhotoInput"
            type="file"
            accept="image/*"
            onChange={handlePhotoChange}
            style={{ display: "none" }}
          />
        </div>
        <div className={styles.profileMeta}>
          <div className={styles.profileNameRow}>
            <h1 className={styles.profileName}>
              {user?.firstName || user?.email?.split("@")[0] || "Utilisateur"}
              {user?.lastName ? ` ${user.lastName}` : ""}
            </h1>
            <span className={`${styles.roleBadge} ${roleStyle}`}>{roleLabel}</span>
          </div>
          <p className={styles.profileEmail}>{user?.email}</p>
          {memberSince && (
            <p className={styles.profileSince}>
              {isPartner ? "Partenaire" : t("profile.memberSince")} {memberSince}
            </p>
          )}
          {/* Shortcut vers l'espace partenaire */}
          {isPartner && (
            <button
              className={styles.partnerSpaceBtn}
              onClick={() => navigate("/vendor/dashboard")}
            >
              {t("profile.partnerSpace")}
            </button>
          )}
        </div>
      </div>

      {/* ── Stats ───────────────────────────────────────── */}
      <div className={`${styles.statsRow} ${isPartner ? styles.statsRowPartner : ""}`}>
        {stats.map(({ value, label, warn, accent }) => (
          <div key={label} className={styles.statCard}>
            <span
              className={styles.statValue}
              style={accent ? { color: "#10b981" } : warn && value > 0 ? { color: "#f59e0b" } : {}}
            >
              {value}
            </span>
            <span className={styles.statLabel}>{label}</span>
          </div>
        ))}
      </div>

      {/* ── Onglets ─────────────────────────────────────── */}
      <div className={styles.content}>
        <nav className={styles.tabs} ref={barreOnglets}>
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              className={activeTab === key ? styles.activeTab : ""}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className={styles.tabContent}>

          {/* ── Informations personnelles ──────────────── */}
          {activeTab === "personal" && (
            <section className={styles.section}>
              <h2>{t("profile.info")}</h2>
              <form className={styles.form} onSubmit={handleSave}>
                <div className={styles.row}>
                  <div className={styles.field}>
                    <label>{t("profile.firstName")}</label>
                    <input type="text" placeholder={t("profile.firstName")}
                      value={profileData.firstName}
                      onChange={(e) => handleProfileChange("firstName", e.target.value)} />
                  </div>
                  <div className={styles.field}>
                    <label>{t("profile.lastName")}</label>
                    <input type="text" placeholder={t("profile.lastName")}
                      value={profileData.lastName}
                      onChange={(e) => handleProfileChange("lastName", e.target.value)} />
                  </div>
                </div>

                <div className={styles.field}>
                  <label>{t("profile.email")}</label>
                  <input type="email" value={profileData.email} disabled
                    style={{ background: "var(--c-bg-subtle)", color: "var(--c-text-muted)", cursor: "not-allowed" }} />
                  <small style={{ color: "var(--c-text-muted)", fontSize: "0.78rem" }}>
                    Pour changer votre adresse e-mail, rendez-vous dans l'onglet « {t("profile.security")} ».
                  </small>
                </div>

                <div className={styles.field}>
                  <label>{t("profile.phone")}</label>
                  <input type="tel" placeholder="+261 34 00 000 00"
                    value={profileData.phone}
                    onChange={(e) => handleProfileChange("phone", e.target.value)} />
                </div>

                <div className={styles.field}>
                  <label>{t("auth.address") || "Adresse"}</label>
                  <input type="text" placeholder={t("auth.address") || "Votre adresse complète"}
                    value={profileData.address}
                    onChange={(e) => handleProfileChange("address", e.target.value)} />
                </div>

                <div className={styles.field}>
                  <label>Pays</label>
                  <select value={profileData.country} onChange={(e) => handleProfileChange("country", e.target.value)}>
                    <option value="">— Sélectionner —</option>
                    {COUNTRIES_CONFIG.map((c) => (
                      <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
                    ))}
                  </select>
                  <small style={{ color: "#8493b0", fontSize: "0.78rem" }}>
                    <Ico e="📍" /> Détermine les annonces de votre pays affichées dans le catalogue.
                  </small>
                </div>

                {/* Fiabilité (avis laissés par les partenaires — Booking Engine Phase 5) */}
                {!isPartner && user?.clientReliability?.nombreAvis > 0 && (
                  <div className={styles.field} style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "12px 16px" }}>
                    <label style={{ marginBottom: 4 }}><Ico e="🤝" /> Votre fiabilité</label>
                    <p style={{ margin: 0, fontSize: "0.95rem", fontWeight: 700, color: "#059669" }}>
                      ★ {user.clientReliability.noteMoyenne.toFixed(1)} / 5
                      <span style={{ marginLeft: 6, fontWeight: 500, color: "#64748b" }}>
                        ({user.clientReliability.nombreAvis} avis partenaire{user.clientReliability.nombreAvis > 1 ? "s" : ""})
                      </span>
                    </p>
                    <small style={{ color: "#64748b", fontSize: "0.78rem" }}>
                      Une bonne fiabilité peut vous faire bénéficier d'une confirmation automatique chez certains partenaires.
                    </small>
                  </div>
                )}

                {/* Présentation publique (partenaires) — ce que voient les
                    visiteurs sur /partner/:id */}
                {isPartner && (
                  <>
                    <div className={styles.sectionDivider}><span><Ico e="🏢" /> Mon entreprise — page publique</span></div>
                    <div className={styles.row}>
                      <div className={styles.field}>
                        <label>Nom commercial</label>
                        <input type="text" placeholder="Ex : NEMO Diving" maxLength={120}
                          value={profileData.business.companyName}
                          onChange={(e) => handleBusinessChange("companyName", e.target.value)} />
                      </div>
                      <div className={styles.field}>
                        <label>Ville</label>
                        <input type="text" placeholder="Ex : Fnideq" maxLength={80}
                          value={profileData.defaultLocation.city}
                          onChange={(e) => setProfileData((p) => ({ ...p, defaultLocation: { ...p.defaultLocation, city: e.target.value } }))} />
                      </div>
                    </div>
                    <div className={styles.field}>
                      <label>Présentation</label>
                      <textarea rows={4} maxLength={1500}
                        placeholder="Décrivez votre activité, votre équipe, vos agréments… (affiché aux visiteurs)"
                        value={profileData.business.description}
                        onChange={(e) => handleBusinessChange("description", e.target.value)} />
                      <small style={{ color: "var(--c-text-muted)", fontSize: "0.78rem" }}>
                        {profileData.business.description.length}/1500 — aucun numéro ni e-mail : les clients vous joignent via VIT AUTO.
                      </small>
                    </div>
                    <div className={styles.row}>
                      <div className={styles.field}>
                        <label>Site web <span style={{ fontWeight: 400, color: "var(--c-text-muted)" }}>(réservé à VIT AUTO, jamais affiché au public)</span></label>
                        <input type="url" placeholder="https://www.votre-site.com" maxLength={300}
                          value={profileData.business.website}
                          onChange={(e) => handleBusinessChange("website", e.target.value)} />
                      </div>
                      <div className={styles.field}>
                        <label>Logo</label>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          {profileData.business.logo ? (
                            <img src={profileData.business.logo} alt="Logo" style={{ width: 56, height: 56, objectFit: "contain", borderRadius: 10, border: "1px solid var(--c-border, #e2e8f0)", background: "#fff" }} />
                          ) : (
                            <span style={{ width: 56, height: 56, borderRadius: 10, border: "1px dashed var(--c-border, #cbd5e1)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--c-text-muted)" }}><Ico e="🏢" /></span>
                          )}
                          <label className={styles.secondaryBtn} style={{ cursor: "pointer", margin: 0 }}>
                            {profileData.business.logo ? "Changer" : "Ajouter un logo"}
                            <input type="file" accept="image/*" onChange={handleLogoChange} style={{ display: "none" }} />
                          </label>
                          {profileData.business.logo && (
                            <button type="button" className={styles.secondaryBtn} style={{ margin: 0 }} onClick={() => handleBusinessChange("logo", "")}>Retirer</button>
                          )}
                        </div>
                      </div>
                    </div>
                    <small style={{ color: "var(--c-text-muted)", fontSize: "0.78rem" }}>
                      Votre page publique : <Link to={`/partner/${user?._id || user?.id}`}>voir comme un visiteur →</Link>
                    </small>
                  </>
                )}

                {/* Permis (seulement clients) */}
                {!isPartner && (
                  <>
                    <div className={styles.sectionDivider}><span>{t("vd.licenseRequired")}</span></div>
                    <div className={styles.row}>
                      <div className={styles.field}>
                        <label>{t("auth.license") || "Numéro de permis"}</label>
                        <input type="text" placeholder="Ex : MG-123456"
                          value={profileData.licenseNumber}
                          onChange={(e) => handleProfileChange("licenseNumber", e.target.value)} />
                      </div>
                      <div className={styles.field}>
                        <label>{t("auth.licenseExpiry") || "Date d'expiration"}</label>
                        <input type="date"
                          value={profileData.licenseExpiry}
                          onChange={(e) => handleProfileChange("licenseExpiry", e.target.value)} />
                      </div>
                    </div>
                  </>
                )}

                <div className={styles.formFooter}>
                  <button type="submit" className={styles.primaryBtn} disabled={saving}>
                    {saving ? `${t("dash.loading")}` : saved ? `${t("profile.saved")}` : t("profile.save")}
                  </button>
                  {saved && <span className={styles.savedMsg}>{t("profile.saved")}</span>}
                </div>
              </form>

              {/* ── Vérification d'identité ──────────────── */}
              <div className={styles.sectionDivider} style={{ marginTop: "2rem" }}><span>Vérification d'identité</span></div>
              {(() => {
                const idStatus  = user?.identityStatus || user?.identity?.status || "not_submitted";
                const kycStatus = user?.kycStatus;
                // Un seul statut affiché, même règle que le serveur
                // (publishingGate.identiteVerifieeDe) : vérifiée si la
                // vérification KYC OU la pièce l'est. Avant, un client vérifié
                // par KYC lisait à la fois « En vérification », « KYC vérifié »
                // et « dossier en cours d'examen » (26/12/2026).
                const verifiee  = kycStatus === "VERIFIE" || idStatus === "verified";
                const cfg       = IDENTITY_STATUS_CFG[verifiee ? "verified" : idStatus] || IDENTITY_STATUS_CFG.not_submitted;
                const kycCfg    = kycStatus && !verifiee ? KYC_STATUS_CFG[kycStatus] : null;
                const kycScore  = user?.kycScore ?? 0;
                return (
                  <div>
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
                      <div>
                        <p style={{ margin: 0, fontWeight: 600, color: "#374151" }}>Statut de votre pièce d'identité</p>
                        <span style={{ display: "inline-block", marginTop: 4, padding: "3px 10px", borderRadius: 20, fontSize: "0.82rem", fontWeight: 700, color: cfg.color, background: cfg.bg }}>
                          {cfg.label}
                        </span>
                      </div>
                      {/* Badge KYC avancé (OCR + face match) */}
                      {kycCfg && (
                        <div style={{ background: kycCfg.bg, border: `1.5px solid ${kycCfg.color}40`, borderRadius: 12, padding: "10px 16px", textAlign: "right" }}>
                          <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 700 }}>Vérification KYC</p>
                          <p style={{ margin: "4px 0 0", fontWeight: 800, color: kycCfg.color, fontSize: "0.88rem" }}>
                            <Ico e={kycCfg.icon} /> {kycCfg.label}
                          </p>
                          {kycScore > 0 && (
                            <p style={{ margin: "2px 0 0", fontSize: "0.75rem", color: "#64748b" }}>Score : {kycScore}/100</p>
                          )}
                          {(kycStatus === "REFUSE" || kycStatus === "EN_ATTENTE") && (
                            <Link to="/kyc" style={{ display: "inline-block", marginTop: 6, fontSize: "0.75rem", color: kycCfg.color, fontWeight: 700, textDecoration: "underline" }}>
                              {kycStatus === "REFUSE" ? "Resoumettre mon dossier →" : "Suivre mon dossier →"}
                            </Link>
                          )}
                        </div>
                      )}
                    </div>

                    {!verifiee && (idStatus === "not_submitted" || idStatus === "rejected") && !identitySubmitted && (
                      <form onSubmit={handleIdentitySubmit} className={styles.form}>
                        {idStatus === "rejected" && (
                          <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "10px 14px", color: "#991b1b", fontSize: "0.88rem", marginBottom: 8 }}>
                            Votre pièce a été refusée. Vous pouvez en soumettre une nouvelle.
                          </div>
                        )}
                        <div className={styles.row}>
                          <div className={styles.field}>
                            <label>Type de pièce</label>
                            <select value={identityForm.type} onChange={(e) => setIdentityForm((p) => ({ ...p, type: e.target.value }))}>
                              {Object.entries(IDENTITY_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                          </div>
                          <div className={styles.field}>
                            <label>Numéro de la pièce</label>
                            <input type="text" placeholder="Ex : CI1234567" value={identityForm.number}
                              onChange={(e) => setIdentityForm((p) => ({ ...p, number: e.target.value }))} required />
                          </div>
                        </div>
                        <div className={styles.field}>
                          <label>Date d'expiration</label>
                          <input type="date" value={identityForm.expiryDate}
                            onChange={(e) => setIdentityForm((p) => ({ ...p, expiryDate: e.target.value }))} />
                        </div>
                        <div className={styles.row}>
                          <div className={styles.field}>
                            <label>Recto de la pièce</label>
                            <input type="file" accept="image/*" onChange={handleIdentityImage("frontImage")} />
                          </div>
                          <div className={styles.field}>
                            <label>Verso de la pièce</label>
                            <input type="file" accept="image/*" onChange={handleIdentityImage("backImage")} />
                          </div>
                        </div>
                        <div className={styles.field}>
                          <label>Selfie avec la pièce</label>
                          <input type="file" accept="image/*" onChange={handleIdentityImage("selfie")} />
                        </div>
                        <div className={styles.formFooter}>
                          <button type="submit" className={styles.primaryBtn} disabled={identitySubmitting}>
                            {identitySubmitting ? "Envoi en cours…" : "Soumettre pour vérification"}
                          </button>
                        </div>
                      </form>
                    )}

                    {!verifiee && (idStatus === "pending" || identitySubmitted) && (
                      <p style={{ color: "#f59e0b", margin: 0 }}>
                        <Ico e="📋" /> Votre dossier est en cours d'examen par notre équipe. Vous recevrez une notification une fois la vérification effectuée.
                      </p>
                    )}

                    {verifiee && (
                      <p style={{ color: "#10b981", margin: 0 }}>
                        <Ico e="✅" /> Votre identité est vérifiée : vous pouvez réserver en toute confiance.
                      </p>
                    )}
                  </div>
                );
              })()}
            </section>
          )}

          {/* ── Ma formule (partenaires, lot 3) ────────── */}
          {activeTab === "formule" && isPartner && (
            <section className={styles.section}>
              <MaFormuleCompte />
            </section>
          )}

          {/* ── Publications (partenaires) ─────────────── */}
          {activeTab === "publications" && (
            <section className={styles.section}>
              <div className={styles.sectionHeaderRow}>
                <h2>Mes publications</h2>
                <button className={styles.secondarySmBtn} onClick={() => navigate("/vendor")}>
                  + Nouvelle annonce
                </button>
              </div>

              {autresPublications.length > 0 && (
                <ul aria-label="Fiches chauffeur, activités et pièces" style={{ listStyle: "none", padding: 0, margin: "0 0 16px", display: "grid", gap: 8 }}>
                  {autresPublications.map((pub) => {
                    const st = VEHICLE_STATUS[pub.status] || { label: pub.status === "archived" ? "Archivé" : "—", color: "#64748b", bg: "#f1f5f9" };
                    return (
                      <li key={`${pub.genre}-${pub.id}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "12px 14px", border: "1px solid #e6ecf8", borderRadius: 12, background: "#fff" }}>
                        <div style={{ minWidth: 0, flex: "1 1 200px" }}>
                          <div style={{ fontSize: ".75rem", color: "#64748b" }}>{pub.type}</div>
                          <strong style={{ overflowWrap: "anywhere" }}>{pub.titre}</strong>{" "}
                          <span style={{ fontSize: ".72rem", fontWeight: 700, color: st.color, background: st.bg, padding: "2px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>{st.label}</span>
                        </div>
                        <button className={styles.secondarySmBtn} style={{ minHeight: 40 }}
                          onClick={() => navigate(`/vendor/dashboard?tab=annonces&modifier=${pub.genre}:${pub.id}`)}>
                          Modifier{pub.genre === "chauffeur" ? " (prix, zones…)" : ""}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {partnerVehicles.length === 0 && autresPublications.length > 0 ? null
              : partnerVehicles.length === 0 && estUniquementLoisirs(user) ? (
                // Secteur activités & loisirs : ses annonces sont des activités,
                // gérées depuis l'espace partenaire.
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}><Ico e="🎈" /></div>
                  <h3>Vos activités & loisirs</h3>
                  <p>Vos annonces d'activités se modifient depuis votre espace partenaire (onglet Annonces → Mes activités).</p>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                    <button className={styles.primaryBtn} onClick={() => navigate("/vendor/dashboard")}>Gérer mes activités</button>
                    <button className={styles.secondaryBtn} onClick={() => navigate("/vendor/submit-activity")}>+ Nouvelle activité</button>
                  </div>
                </div>
              ) : partnerVehicles.length === 0 && estUniquementPieces(user) ? (
                // Secteur pièces détachées — distinct des loisirs : ses annonces
                // sont des pièces (vente directe ou importation, livrées).
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}><Ico e="🔩" /></div>
                  <h3>Vos pièces détachées</h3>
                  <p>Vos annonces de pièces se modifient depuis votre espace partenaire (onglet Annonces → Mes pièces détachées).</p>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                    <button className={styles.primaryBtn} onClick={() => navigate("/vendor/dashboard")}>Gérer mes pièces</button>
                    <button className={styles.secondaryBtn} onClick={() => navigate("/vendor/submit-part")}>+ Nouvelle pièce</button>
                  </div>
                </div>
              ) : partnerVehicles.length === 0 && estUniquementChauffeur(user) ? (
                // Chauffeur (2026-12-25) : il voyait « Aucune publication » et
                // aucun chemin vers sa fiche — impossible de retrouver son prix.
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}><Ico e="🧑‍✈️" /></div>
                  <h3>Aucune fiche chauffeur pour l'instant</h3>
                  <p>Créez votre fiche (présentation, prix, zones, horaires) pour recevoir vos premières demandes. Elle apparaîtra ensuite ici avec « Modifier ».</p>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                    <button className={styles.primaryBtn} onClick={() => navigate("/vendor")}>Créer ma fiche chauffeur</button>
                    <button className={styles.secondaryBtn} onClick={() => navigate("/vendor/dashboard?tab=annonces#mes-chauffeurs")}>Mon espace chauffeur</button>
                  </div>
                </div>
              ) : partnerVehicles.length === 0 ? (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}><Ico e="🚗" /></div>
                  <h3>Aucune publication</h3>
                  <p>Publiez votre première annonce pour commencer à recevoir des réservations.</p>
                  <button className={styles.primaryBtn} onClick={() => navigate("/vendor")}>
                    Publier une annonce
                  </button>
                </div>
              ) : (
                <>
                  {/* Résumé rapide */}
                  <div className={styles.pubSummary}>
                    {["approved", "pending", "rejected"].map((st) => {
                      const count = partnerVehicles.filter((v) => v.status === st).length;
                      if (!count) return null;
                      const cfg = VEHICLE_STATUS[st];
                      return (
                        <span key={st} className={styles.pubSumBadge} style={{ color: cfg.color, background: cfg.bg }}>
                          {cfg.label} : {count}
                        </span>
                      );
                    })}
                  </div>

                  <div className={styles.pubList}>
                    {[...partnerVehicles]
                      .sort((a, b) => (b.createdAt || 0) > (a.createdAt || 0) ? 1 : -1)
                      .map((v) => (
                        <PublicationCard key={v.id || v._id} vehicle={v} />
                      ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* ── Commandes reçues (partenaires) ────────── */}
          {activeTab === "commandes" && (
            <section className={styles.section}>
              <div className={styles.sectionHeaderRow}>
                <h2>Commandes reçues</h2>
                <button className={styles.secondarySmBtn} onClick={() => navigate("/vendor/dashboard")}>
                  Gérer les commandes →
                </button>
              </div>

              {partnerOrders.length === 0 ? (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}><Ico e="📭" /></div>
                  <h3>Aucune commande</h3>
                  <p>Les réservations de vos clients apparaîtront ici une fois vos annonces publiées.</p>
                </div>
              ) : (
                <div className={styles.bookingList}>
                  {[...partnerOrders]
                    .sort((a, b) => (b.createdAt || b.id || 0) > (a.createdAt || a.id || 0) ? 1 : -1)
                    .map((o) => (
                      <OrderCard key={o.id} order={o} fmt={fmt} />
                    ))}
                </div>
              )}
            </section>
          )}

          {/* ── Réservations (clients) ─────────────────── */}
          {activeTab === "bookings" && (
            <section className={styles.section}>
              <h2>{t("dash.myBookings")}</h2>
              {userBookings.length === 0 ? (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}><Ico e="🚗" /></div>
                  <h3>{t("dash.noBookings")}</h3>
                  <p>{t("dash.noBookings")}</p>
                  <button className={styles.primaryBtn} onClick={() => navigate("/catalogue")}>
                    {t("vehicle.details")}
                  </button>
                </div>
              ) : (
                <div className={styles.bookingList}>
                  {[...userBookings]
                    .sort((a, b) => (b.createdAt || 0) > (a.createdAt || 0) ? 1 : -1)
                    .map((b) => (
                      <BookingCard key={b.id} booking={b} fmt={fmt} onCancel={removeBooking} />
                    ))}
                </div>
              )}
            </section>
          )}

          {/* ── Notifications ─────────────────────────── */}
          {activeTab === "notifications" && (
            <section className={styles.section}>
              <h2>Préférences de notifications</h2>
              <div className={styles.notifList}>
                {[
                  { key: "emailReminders",      title: "Rappels par e-mail",          desc: "Recevoir un rappel avant chaque réservation" },
                  // L'envoi de SMS est désactivé en dur côté serveur depuis
                  // l'incident Twilio de 2026-07 (voir utils/smsConfigured.js,
                  // SMS_ENABLED = false). Laisser l'interrupteur actionnable
                  // faisait promettre au client des rappels qui ne partiraient
                  // jamais — il l'activait, puis reprochait à la plateforme de
                  // ne pas l'avoir prévenu de sa réservation.
                  { key: "smsReminders", title: "Rappels par SMS", indisponible: true,
                    desc: "Momentanément indisponible — les rappels vous parviennent par e-mail et dans votre espace." },
                  { key: "promotionalEmails",    title: "Offres et promotions",        desc: "Recevoir nos offres spéciales et réductions" },
                  { key: "bookingConfirmations", title: "Confirmations de réservation",desc: "Recevoir une confirmation après chaque réservation" },
                ].map(({ key, title, desc, indisponible }) => (
                  <div key={key} className={styles.notifItem} style={indisponible ? { opacity: 0.6 } : undefined}>
                    <div>
                      <p className={styles.notifTitle}>{title}</p>
                      <p className={styles.notifDesc}>{desc}</p>
                    </div>
                    <label className={styles.toggle}>
                      <input
                        type="checkbox"
                        checked={indisponible ? false : notifications[key]}
                        disabled={indisponible}
                        onChange={(e) => handleNotifChange(key, e.target.checked)}
                      />
                      <span className={styles.toggleSlider} />
                    </label>
                  </div>
                ))}
              </div>
              <div className={styles.formFooter} style={{ marginTop: "1.5rem" }}>
                <button className={styles.primaryBtn} onClick={handleSave} disabled={saving}>
                  {saving ? t("dash.loading") : saved ? `${t("profile.saved")}` : t("profile.save")}
                </button>
              </div>
            </section>
          )}

          {/* ── Sécurité ──────────────────────────────── */}
          {activeTab === "security" && (
            <section className={styles.section}>
              <h2>{t("profile.security")}</h2>
              <div className={styles.securityList}>
                {/* Changement de mot de passe */}
                <div className={styles.securityItem}>
                  <div>
                    <p className={styles.secTitle}>{t("profile.changePwd")}</p>
                    <p className={styles.secDesc}>{t("auth.password")}</p>
                  </div>
                  <button className={styles.secondaryBtn} onClick={() => setShowPwdForm((v) => !v)}>
                    {showPwdForm ? t("profile.cancel") : t("profile.edit")}
                  </button>
                </div>

                {showPwdForm && (
                  <form onSubmit={handleChangePassword} className={styles.form} style={{ marginTop: 0, paddingTop: 0 }}>
                    <div className={styles.field}>
                      <label>{t("profile.oldPwd")}</label>
                      <div style={{ position: "relative" }}>
                        <input type={showOldPwd ? "text" : "password"} placeholder={t("profile.oldPwd")}
                          value={pwdForm.current} onChange={(e) => setPwdForm((p) => ({ ...p, current: e.target.value }))} required
                          style={{ width: "100%", boxSizing: "border-box", paddingRight: 40 }} />
                        <button type="button" onClick={() => setShowOldPwd((v) => !v)}
                          aria-label={showOldPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                          style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", fontSize: "1rem" }}>
                          {showOldPwd ? "🙈" : "👁️"}
                        </button>
                      </div>
                    </div>
                    <div className={styles.row}>
                      <div className={styles.field}>
                        <label>{t("profile.newPwd")}</label>
                        <div style={{ position: "relative" }}>
                          <input type={showNewPwd ? "text" : "password"} placeholder={t("profile.newPwd")}
                            value={pwdForm.next} onChange={(e) => setPwdForm((p) => ({ ...p, next: e.target.value }))} required
                            style={{ width: "100%", boxSizing: "border-box", paddingRight: 40 }} />
                          <button type="button" onClick={() => setShowNewPwd((v) => !v)}
                            aria-label={showNewPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                            style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", fontSize: "1rem" }}>
                            {showNewPwd ? "🙈" : "👁️"}
                          </button>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>{t("profile.confirmPwd")}</label>
                        <div style={{ position: "relative" }}>
                          <input type={showConfirmPwd ? "text" : "password"} placeholder={t("profile.confirmPwd")}
                            value={pwdForm.confirm} onChange={(e) => setPwdForm((p) => ({ ...p, confirm: e.target.value }))} required
                            style={{ width: "100%", boxSizing: "border-box", paddingRight: 40 }} />
                          <button type="button" onClick={() => setShowConfirmPwd((v) => !v)}
                            aria-label={showConfirmPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                            style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", fontSize: "1rem" }}>
                            {showConfirmPwd ? "🙈" : "👁️"}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className={styles.formFooter}>
                      <button type="submit" className={styles.primaryBtn} disabled={pwdChanging}>
                        {pwdChanging ? t("dash.loading") : t("profile.changePwd")}
                      </button>
                    </div>
                  </form>
                )}

                {/* E-mail de connexion */}
                <div className={styles.securityItem}>
                  <div>
                    <p className={styles.secTitle}>Adresse e-mail de connexion</p>
                    <p className={styles.secDesc}>{user?.email}</p>
                    {user?.pendingEmail && (
                      <p className={styles.secDesc} style={{ color: "var(--c-warning)" }}>
                        <Ico e="📩" /> Changement en attente vers <strong>{user.pendingEmail}</strong> — vérifiez votre boîte de réception.
                      </p>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ padding: "6px 14px", borderRadius: 20, fontSize: "0.78rem", fontWeight: 700,
                      color: user?.emailVerified ? "#10b981" : "#f59e0b",
                      background: user?.emailVerified ? "#ecfdf5" : "#fffbeb" }}>
                      {user?.emailVerified ? "Vérifié" : "Non vérifié"}
                    </span>
                    <button className={styles.secondaryBtn} onClick={() => setShowEmailChangeForm((v) => !v)}>
                      {showEmailChangeForm ? t("profile.cancel") : "Changer"}
                    </button>
                  </div>
                </div>

                {showEmailChangeForm && (
                  <form onSubmit={handleRequestEmailChange} className={styles.form} style={{ marginTop: 0, paddingTop: 0 }}>
                    <div className={styles.field}>
                      <label>Nouvelle adresse e-mail</label>
                      <input type="email" placeholder="nouvelle@adresse.com" required
                        value={emailChangeForm.newEmail}
                        onChange={(e) => setEmailChangeForm((p) => ({ ...p, newEmail: e.target.value }))} />
                    </div>
                    <div className={styles.field}>
                      <label>Mot de passe actuel</label>
                      <input type="password" placeholder="Confirmez avec votre mot de passe" required
                        value={emailChangeForm.currentPassword}
                        onChange={(e) => setEmailChangeForm((p) => ({ ...p, currentPassword: e.target.value }))} />
                    </div>
                    <div className={styles.formFooter}>
                      <button type="submit" className={styles.primaryBtn} disabled={emailChanging}>
                        {emailChanging ? "Envoi…" : "Envoyer le lien de confirmation"}
                      </button>
                    </div>
                  </form>
                )}

                {/* 2FA */}
                <TwoFactorSetup
                  token={token}
                  enabled={!!user?.twoFactor?.enabled}
                  onEnabled={() => updateUser({ ...user, twoFactor: { ...user?.twoFactor, enabled: true } })}
                  onDisabled={() => updateUser({ ...user, twoFactor: { ...user?.twoFactor, enabled: false } })}
                />

                {/* Déconnexion des autres appareils */}
                <div className={styles.securityItem}>
                  <div>
                    <p className={styles.secTitle}>Déconnecter les autres appareils</p>
                    <p className={styles.secDesc}>Met fin à toutes vos sessions actives, sauf celle-ci.</p>
                  </div>
                  <button className={styles.secondaryBtn} onClick={handleLogoutOtherSessions} disabled={loggingOutOthers}>
                    {loggingOutOthers ? "…" : "Déconnecter"}
                  </button>
                </div>

                {/* Supprimer le compte */}
                <div className={`${styles.securityItem} ${styles.dangerZone}`}>
                  <div>
                    <p className={styles.secTitle}>Supprimer le compte</p>
                    <p className={styles.secDesc}>Suppression définitive : vos données personnelles sont effacées et vous êtes déconnecté immédiatement. Irréversible.</p>
                  </div>
                  <button className={styles.dangerBtn} onClick={() => setShowDeactivateConfirm(true)}>
                    Supprimer
                  </button>
                </div>
              </div>

              <ConfirmDialog
                open={showDeactivateConfirm}
                title="Supprimer votre compte ?"
                description="Suppression définitive et irréversible : vos données personnelles sont effacées et vous êtes immédiatement déconnecté. Vous pourrez créer un nouveau compte plus tard avec la même adresse."
                confirmLabel="Supprimer mon compte"
                danger
                requirePassword
                loading={deactivating}
                onConfirm={handleDeactivateAccount}
                onCancel={() => setShowDeactivateConfirm(false)}
              />
            </section>
          )}

        </div>
      </div>
    </div>
  );
};

export default Profile;
