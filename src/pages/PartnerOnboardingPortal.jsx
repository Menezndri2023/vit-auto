import Ico from "../components/Icone/Ico";
import { Check } from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import useValidationPartenaire, { estValide } from "../hooks/useValidationPartenaire";
import CompteVerifie from "../components/CompteVerifie/CompteVerifie";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { ACTIVITIES, ACTIVITY_LABELS } from "../constants/partnerTaxonomy";
import { valeursEntreprise } from "../utils/valeursEntreprise";
import styles from "./PartnerOnboardingPortal.module.css";
import { lireDocument } from "../utils/compresserDocument";

const API_BASE = "/api/partner-onboarding";

const apiFetch = (path, token, opts = {}) =>
  fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(opts.headers || {}),
    },
  });

// ── Constantes ────────────────────────────────────────────────────────────────
// Métiers sans activité équivalente (assurance, financement…) : les seuls
// pour lesquels le type de partenaire se choisit encore à la main.
const METIERS_SPECIALISES = ["expert_auto", "transitaire_logistique", "financement", "assurance", "inspecteur_vehicles"];

const PARTNER_TYPES = [
  { value: "concessionnaire",         label: "Concessionnaire",     icon: "🏢" },
  { value: "agence_location",         label: "Agence de location",                icon: "🔑" },
  { value: "importateur_exportateur", label: "Importateur / exportateur",          icon: "🚢" },
  { value: "chauffeur_professionnel", label: "Chauffeur professionnel",           icon: "🧑‍✈️" },
  { value: "expert_auto",             label: "Expert automobile",             icon: "🔧" },
  { value: "transitaire_logistique",  label: "Transport & logistique",          icon: "📦" },
  { value: "financement",             label: "Partenaire financement",             icon: "🏦" },
  { value: "assurance",               label: "Partenaire assurance",             icon: "🛡️" },
  { value: "inspecteur_vehicles",     label: "Inspecteur de véhicules",             icon: "🔍" },
];

// step correspond à l'index dans STEPS (0=Type&Info … 4=LOI/Sign) — sert à
// positionner automatiquement le partenaire au bon endroit de l'assistant
// quand il revient sur le portail. Bug réel corrigé ici : loi_envoyee/
// loi_signee/accord_envoye pointaient vers les étapes Business(2)/Submit(3)
// au lieu de LOI/Sign(4), renvoyant le partenaire vers un formulaire déjà
// complété au lieu de l'écran de signature — la bannière de signature
// (DocumentSigningBanner) restait visible mais l'étape active affichée en
// dessous n'avait plus rien à voir avec la signature, ce qui donnait
// l'impression qu'"il n'y a pas de suite" après approbation du dossier.
const STATUS_CONFIG = {
  brouillon:     { label: "Brouillon",              color: "#64748b", bg: "#f8fafc", step: 0 },
  soumis:        { label: "Envoyé",          color: "#3b82f6", bg: "#eff6ff", step: 1 },
  en_review:     { label: "En examen",       color: "#f59e0b", bg: "#fffbeb", step: 1 },
  info_demandee: { label: "Informations demandées",      color: "#f97316", bg: "#fff7ed", step: 1 },
  loi_envoyee:   { label: "Lettre d'intention à signer",  color: "#33508f", bg: "#f4f6fb", step: 4 },
  loi_signee:    { label: "Lettre d'intention signée",         color: "#0891b2", bg: "#ecfeff", step: 4 },
  accord_envoye: { label: "Accord à signer",    color: "#33508f", bg: "#f4f6fb", step: 4 },
  accord_signe:  { label: "Accord signé",   color: "#059669", bg: "#ecfdf5", step: 4 },
  actif:         { label: "Partenaire actif",     color: "#059669", bg: "#ecfdf5", step: 4 },
  rejete:        { label: "Refusé",           color: "#dc2626", bg: "#fef2f2", step: -1 },
};

const STEPS = [
  { id: 0, label: "Profil",  icon: "1" },
  { id: 1, label: "Documents",    icon: "2" },
  { id: 2, label: "Activité",     icon: "3" },
  { id: 3, label: "Envoi",       icon: "4" },
  { id: 4, label: "Signature",   icon: "5" },
];

// ── Constantes StepBusiness (module-level pour éviter les réallocations) ─────
const VEHICLE_TYPES = [
  { key: "newVehicles",        label: "Véhicules neufs" },
  { key: "usedVehicles",       label: "Véhicules d'occasion" },
  { key: "electricVehicles",   label: "Véhicules électriques" },
  { key: "hybridVehicles",     label: "Hybrides" },
  { key: "luxuryVehicles",     label: "Luxe & Premium" },
  { key: "commercialVehicles", label: "Utilitaires / Commerciaux" },
];

const ENTITY_TYPES = [
  { key: "factory",  label: "Usine / Fabricant" },
  { key: "dealer",   label: "Concessionnaire" },
  { key: "exporter", label: "Exportateur" },
  { key: "importer", label: "Importateur" },
  { key: "agent",    label: "Agent / Courtier" },
];

const PAYMENT_MODES = [
  { key: "wire_transfer", label: "Virement bancaire" },
  { key: "lc",            label: "L/C (Lettre de crédit)" },
  { key: "tt",            label: "TT (Télégraphic Transfer)" },
  { key: "cash",          label: "Espèces" },
];

// ── Visibilité des sections de StepBusiness selon l'activité choisie (voir
// StepTypeInfo/onboarding.activity) — chaque étape doit rester pertinente pour
// l'activité du partenaire : un chauffeur n'a ni inventaire véhicules, ni
// capacités d'export/incoterms, ni conditions commerciales export (dépôt,
// délai de livraison, inspection…), contrairement à un exportateur pour qui
// tout le formulaire VA-FP-001 d'origine reste pertinent. Repli sur "tout
// afficher" tant que l'activité n'est pas encore renseignée (dossiers créés
// avant l'introduction de ce champ, ou StepTypeInfo pas encore rempli).
const BUSINESS_STEP_VISIBILITY = {
  loueur:      { brands: true,  exportInfo: false, entityTypes: false, vehicleInventory: true,  exportCapabilities: false, commercialTerms: false },
  vendeur:     { brands: true,  exportInfo: false, entityTypes: true,  vehicleInventory: true,  exportCapabilities: false, commercialTerms: true  },
  exportateur: { brands: true,  exportInfo: true,  entityTypes: true,  vehicleInventory: true,  exportCapabilities: true,  commercialTerms: true  },
  chauffeur:   { brands: false, exportInfo: false, entityTypes: false, vehicleInventory: false, exportCapabilities: false, commercialTerms: false },
};
const DEFAULT_BUSINESS_VISIBILITY = { brands: true, exportInfo: true, entityTypes: true, vehicleInventory: true, exportCapabilities: true, commercialTerms: true };
const businessVisibilityFor = (activity) => BUSINESS_STEP_VISIBILITY[activity] || DEFAULT_BUSINESS_VISIBILITY;

const radioSt = { display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: ".85rem", color: "#374151" };
const inlineRow = { display: "flex", flexWrap: "wrap", gap: 10, marginTop: 6 };

const toggleArr = (arr, setArr, val) =>
  setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);

// ── Helper: field change ──────────────────────────────────────────────────────
function useFormState(initial = {}) {
  const [form, setForm] = useState(initial);
  // Références stables (useCallback) — nécessaire pour pouvoir déclarer `reset`
  // en dépendance d'un useEffect sans provoquer une boucle de rendu (une
  // fonction recréée à chaque render redéclencherait l'effet à l'infini).
  const set = useCallback((key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value })), []);
  const setVal = useCallback((key, val) => setForm((f) => ({ ...f, [key]: val })), []);
  const toggle = useCallback((key) => setForm((f) => ({ ...f, [key]: !f[key] })), []);
  const reset = useCallback((data) => setForm(data), []);
  return { form, set, setVal, toggle, reset };
}

// ── Composant principal ────────────────────────────────────────────────────────
export default function PartnerOnboardingPortal() {
  const { token } = useAuth();
  const validation = useValidationPartenaire(token);
  const { addToast } = useToast();
  const { countryCode } = useCurrency();
  const navigate = useNavigate();

  const [onboarding, setOnboarding] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [signModal, setSignModal] = useState(null); // "loi" | "agreement" | null
  // Repli défensif seulement — le backend n'a plus de plafond (programme
  // devenu obligatoire pour tout partenaire), ce message ne devrait normalement
  // plus jamais s'afficher (voir checkFoundingCapacity, neutralisée en no-op).
  const [onboardingError, setOnboardingError] = useState(null);
  // true si le compte connecté n'a pas encore de dossier — GET /my est en lecture seule
  // (aucune création automatique) ; il faut un clic explicite sur "Commencer ma candidature".
  const [notStarted, setNotStarted] = useState(false);
  const [applying, setApplying] = useState(false);
  // Disponibilité vérifiée AVANT de proposer l'inscription aux visiteurs non connectés
  // (évite de laisser quelqu'un remplir tout le wizard pour se le voir refuser à la fin).
  const [availability, setAvailability] = useState(null);

  // ── Founding Partner Program PAR ENTITÉ ───────────────────────────────────
  // Un partenaire possédant plusieurs PartnerBusiness a un dossier séparé par
  // entité (voir server/models/PartnerOnboarding.js businessId). `businessId`
  // reste `null` tant que le partenaire n'en possède pas plusieurs — le
  // backend résout alors automatiquement l'entité unique/par défaut, sans
  // imposer de sélecteur inutile à l'immense majorité des partenaires.
  const [businessId, setBusinessId] = useState(null);
  const [myOnboardings, setMyOnboardings] = useState(null); // null = pas encore chargé
  const [entityChosen, setEntityChosen] = useState(false);

  useEffect(() => {
    if (!token) { setMyOnboardings([]); return; } // visiteur non connecté — pas de sélecteur à afficher
    apiFetch("/my/all", token)
      .then((r) => (r.ok ? r.json() : { onboardings: [] }))
      .then((d) => setMyOnboardings(d.onboardings || []))
      .catch(() => setMyOnboardings([]));
  }, [token]);

  // Ajoute businessId en query string si un choix explicite a été fait parmi
  // plusieurs entités (voir EntitySelectorScreen) — sinon le path reste
  // inchangé et le backend résout l'entité par défaut lui-même.
  const withBiz = useCallback((path) => {
    if (!businessId) return path;
    return `${path}${path.includes("?") ? "&" : "?"}businessId=${encodeURIComponent(businessId)}`;
  }, [businessId]);

  const load = useCallback(async () => {
    // Aucun dossier à charger pour un visiteur non connecté — sans ce retour anticipé,
    // `loading` (initialisé à true) ne repassait jamais à false et bloquait la page sur
    // l'écran de chargement indéfiniment (voir la vérification `!token` plus bas, jamais
    // atteinte). L'écran anonyme dépend ensuite uniquement de `availability`.
    if (!token) { setLoading(false); return; }
    setLoading(true);
    setOnboardingError(null);
    setNotStarted(false);
    try {
      const r = await apiFetch(withBiz("/my"), token);
      if (r.ok) {
        const data = await r.json();
        setOnboarding(data.onboarding);
        // Position step selon statut
        const s = STATUS_CONFIG[data.onboarding.status];
        if (s) setActiveStep(Math.max(0, s.step));
      } else {
        const data = await r.json().catch(() => ({}));
        if (data.notStarted) setNotStarted(true);
        else setOnboardingError(data.message || "Impossible de charger votre dossier. Réessayez ou contactez contact@vit-auto.com.");
      }
    } catch (err) {
      console.error(err);
      setOnboardingError("Erreur réseau. Réessayez ou contactez contact@vit-auto.com.");
    } finally {
      setLoading(false);
    }
  }, [token, withBiz]);

  // N'attend le chargement du dossier que quand on sait déjà s'il faut
  // afficher le sélecteur d'entité — sinon `load()` partirait sur l'entité par
  // défaut avant même que l'utilisateur n'ait pu choisir la bonne (voir
  // EntitySelectorScreen : cas ≥2 entités, aucune choisie pour l'instant).
  const needsEntitySelector = (myOnboardings?.length || 0) >= 2 && !entityChosen;
  useEffect(() => {
    if (myOnboardings === null) return; // /my/all pas encore chargé
    if (needsEntitySelector) { setLoading(false); return; }
    load();
  }, [load, myOnboardings, needsEntitySelector]);

  // Plus de création AUTOMATIQUE du dossier (2026-12-11) : l'Offre Partenaire
  // est un choix. Un partenaire connecté sans dossier voit les deux voies —
  // « Rejoindre l'Offre Partenaire » ou « Continuer gratuitement » — et le
  // dossier n'est créé que s'il choisit l'offre.

  // Crée le dossier (et promeut le rôle si besoin) — seulement quand le
  // partenaire choisit « Rejoindre l'Offre Partenaire ».
  const applyToProgram = async () => {
    setApplying(true);
    try {
      const r = await apiFetch(withBiz("/apply"), token, { method: "POST" });
      const data = await r.json().catch(() => ({}));
      if (r.ok) {
        setOnboarding(data.onboarding);
        setNotStarted(false);
        addToast("Candidature démarrée — complétez votre dossier ci-dessous.", "success");
      } else if (data.programFull) {
        setOnboardingError(data.message);
      } else {
        addToast(data.message || "Erreur lors du démarrage de la candidature.", "error");
      }
    } catch {
      addToast("Erreur réseau.", "error");
    } finally {
      setApplying(false);
    }
  };

  // Visiteur non connecté : vérifie la disponibilité avant de proposer l'inscription —
  // ne renvoie plus jamais indisponible depuis la suppression du plafond
  // (checkFoundingCapacity), conservé pour compatibilité de l'endpoint /availability.
  // Offre ouverte ou terminée (date de fin automatique, interrupteur admin) :
  // lu pour tous, connectés compris, pour ne jamais proposer une offre fermée.
  useEffect(() => {
    const qs = countryCode ? `?country=${encodeURIComponent(countryCode)}` : "";
    fetch(`/api/partner-onboarding/availability${qs}`)
      .then((r) => r.json())
      .then((d) => setAvailability(d))
      .catch(() => setAvailability({ available: true, message: null })); // en cas d'erreur réseau, ne pas bloquer l'inscription — le backend revalidera de toute façon à la création du dossier
  }, [token, countryCode]);

  const saveSection = async (sectionName, data) => {
    setSaving(true);
    try {
      const r = await apiFetch(withBiz(`/section/${sectionName}`), token, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      const json = await r.json();
      if (r.ok) {
        setOnboarding(json.onboarding);
        addToast("Enregistré avec succès", "success");
        return true;
      } else {
        addToast(json.message || "Erreur lors de la sauvegarde", "error");
        return false;
      }
    } catch {
      addToast("Erreur réseau", "error");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const setPartnerType = async (type) => {
    setSaving(true);
    try {
      const r = await apiFetch(withBiz("/partner-type"), token, {
        method: "PATCH",
        body: JSON.stringify({ partnerType: type }),
      });
      const json = await r.json();
      if (r.ok) setOnboarding(json.onboarding);
      else addToast(json.message || "Erreur", "error");
    } finally {
      setSaving(false);
    }
  };

  const setActivity = async (activity) => {
    setSaving(true);
    try {
      const r = await apiFetch(withBiz("/activity"), token, {
        method: "PATCH",
        body: JSON.stringify({ activity }),
      });
      const json = await r.json();
      if (r.ok) setOnboarding(json.onboarding);
      else addToast(json.message || "Erreur", "error");
    } finally {
      setSaving(false);
    }
  };

  const setLegalEntityType = async (legalEntityType) => {
    setSaving(true);
    try {
      const r = await apiFetch(withBiz("/legal-entity-type"), token, {
        method: "PATCH",
        body: JSON.stringify({ legalEntityType }),
      });
      const json = await r.json();
      if (r.ok) setOnboarding(json.onboarding);
      else addToast(json.message || "Erreur", "error");
    } finally {
      setSaving(false);
    }
  };

  const acceptLegal = async () => {
    try {
      const r = await apiFetch(withBiz("/accept-legal"), token, {
        method: "PATCH",
        body: JSON.stringify({ accepted: true }),
      });
      const json = await r.json();
      if (r.ok) setOnboarding(json.onboarding);
      else addToast(json.message || "Erreur", "error");
    } catch {
      addToast("Erreur réseau", "error");
    }
  };

  const submitApplication = async () => {
    setSaving(true);
    try {
      const r = await apiFetch(withBiz("/submit"), token, { method: "POST" });
      const json = await r.json();
      if (r.ok) {
        addToast(`Candidature soumise ! Réf: ${json.referenceNumber}`, "success");
        await load();
      } else {
        addToast(json.message || "Erreur lors de la soumission", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  const signDocument = async (type, signerName, signerPosition) => {
    setSaving(true);
    try {
      const r = await apiFetch(withBiz(`/sign-${type}`), token, {
        method: "POST",
        body: JSON.stringify({ signerName, signerPosition }),
      });
      const json = await r.json();
      if (r.ok) {
        addToast(type === "loi" ? "LOI signée avec succès !" : "🎉 Accord signé — Vous êtes Founding Partner !", "success");
        setSignModal(null);
        await load();
      } else {
        addToast(json.message || "Erreur de signature", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingScreen />;

  // Plusieurs entités (PartnerBusiness) et aucune choisie pour l'instant — un
  // dossier Founding Partner distinct existe par entité (voir businessId sur
  // PartnerOnboarding), on ne charge/crée rien tant que le partenaire n'a pas
  // précisé laquelle il souhaite continuer ou compléter.
  if (needsEntitySelector) {
    return (
      <EntitySelectorScreen
        onboardings={myOnboardings}
        onChoose={(id) => { setBusinessId(id); setEntityChosen(true); }}
      />
    );
  }

  // Écran spécial si non connecté — attend d'abord de savoir s'il reste des places
  if (!token) {
    if (availability === null) return <LoadingScreen />;
    if (!availability.available) return <OnboardingErrorScreen message={availability.message} />; // visiteur
    return <PublicHero />;
  }

  // Connecté mais sans dossier existant, et programme déjà complet
  if (onboardingError) return <OnboardingErrorScreen message={onboardingError} connecte />;

  // Connecté sans dossier existant : le démarrage automatique ci-dessus (useEffect)
  // est déjà en cours — écran de chargement le temps de la création. Le bouton
  // manuel ne réapparaît que si cette tentative automatique a échoué (retry).
  if (notStarted) {
    if (applying || availability === null) return <LoadingScreen />;
    if (!availability.available) return <OnboardingErrorScreen message={availability.message} connecte />;
    return <StartApplicationScreen onStart={applyToProgram} starting={applying} finInscriptions={availability.finInscriptions} />;
  }

  const status = onboarding?.status || "brouillon";
  const statusCfg = STATUS_CONFIG[status] || STATUS_CONFIG.brouillon;
  const completion = onboarding?.completionPercent || 0;

  // Écran succès si accord signé
  if (["accord_signe", "actif"].includes(status)) {
    return <SuccessScreen onboarding={onboarding} onNavigate={() => navigate("/vendor/dashboard")} />;
  }

  // Écran d'accueil juste après soumission du dossier — rien à faire pour le
  // partenaire tant que l'admin n'a pas statué, un simple accusé de réception
  // est plus clair qu'un retour brut dans l'assistant (ex-comportement :
  // setActiveStep(1) renvoyait vers l'étape Documents après avoir soumis).
  if (["soumis", "en_review"].includes(status)) {
    return <SubmittedScreen onboarding={onboarding} onNavigate={() => navigate("/dashboard")} />;
  }

  return (
    <div className={styles.portal}>
      {estValide(validation) && (
        <CompteVerifie suite="Le programme Founding Partner ci-dessous est facultatif : il donne droit à des avantages commerciaux, pas à la vérification." />
      )}
      {/* ── Hero ── */}
      <div className={styles.hero}>
        <div className={styles.heroContent}>
          <div className={styles.heroLabel}>VIT AUTO · PROGRAMME PARTENAIRE FONDATEUR</div>
          <h1 className={styles.heroTitle}>
            Devenir Partenaire<br />
            <span className={styles.heroAccent}>Fondateur</span>
          </h1>
          <p className={styles.heroSub}>
            Offre facultative : l'Espace Pro offert 12 mois, la commission réduite, le badge Fondateur et un accompagnement au lancement. Vous pouvez aussi continuer gratuitement.
          </p>
          <div className={styles.heroStats}>
            <div className={styles.heroStat}><span>12 mois</span><small>Abonnement offert</small></div>
            <div className={styles.heroStatDivider} />
            <div className={styles.heroStat}><span>0</span><small>Frais d'inscription</small></div>
            <div className={styles.heroStatDivider} />
            <div className={styles.heroStat}><span>7j/7</span><small>Accompagnement</small></div>
          </div>
        </div>
        {/* Status badge */}
        <div className={styles.statusCard}>
          <div className={styles.statusBadge} style={{ background: statusCfg.bg, color: statusCfg.color }}>
            {statusCfg.label}
          </div>
          {onboarding?.referenceNumber && (
            <div className={styles.refNumber}>Réf. {onboarding.referenceNumber}</div>
          )}
          {/* Progress bar */}
          <div className={styles.progressWrap}>
            <div className={styles.progressLabel}>
              <span>Complétion du dossier</span>
              <span>{completion}%</span>
            </div>
            <div className={styles.progressBar}>
              <div className={styles.progressFill} style={{ width: `${completion}%` }} />
            </div>
          </div>
          {/* Step indicators */}
          <div className={styles.stepTrack}>
            {STEPS.map((s) => (
              <div
                key={s.id}
                className={`${styles.stepDot} ${activeStep === s.id ? styles.stepActive : ""} ${activeStep > s.id ? styles.stepDone : ""}`}
                onClick={() => setActiveStep(s.id)}
                title={s.label}
              >
                {/* Pastille PUIS libellé (2026-12-01) : le chiffre était un texte nu,
                    le libellé prenait donc le style de la pastille (28 px) et
                    débordait sur ses voisins. */}
                <span>{activeStep > s.id ? <Check size={14} aria-hidden="true" /> : <Ico e={s.icon} />}</span>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Alertes status ── */}
      {status === "info_demandee" && onboarding?.adminReview?.infoRequested && (
        <div className={styles.alertWarn}>
          <strong><Ico e="📝" /> Informations complémentaires requises :</strong>{" "}
          {onboarding.adminReview.infoRequested}
        </div>
      )}
      {status === "rejete" && (
        <div className={styles.alertError}>
          <strong>Candidature non retenue.</strong>{" "}
          {onboarding?.adminReview?.note && `Motif : ${onboarding.adminReview.note}`}
          {" "}Contactez-nous à contact@vit-auto.com pour plus d'informations.
        </div>
      )}
      {["loi_envoyee", "loi_signee", "accord_envoye"].includes(status) && (
        <DocumentSigningBanner
          status={status}
          onboarding={onboarding}
          onSign={(type) => setSignModal(type)}
        />
      )}

      {/* ── Corps principal ── */}
      <div className={styles.body}>
        {/* Sidebar navigation */}
        <nav className={styles.sidebar}>
          {STEPS.map((s) => (
            <button
              key={s.id}
              className={`${styles.sideBtn} ${activeStep === s.id ? styles.sideBtnActive : ""}`}
              onClick={() => setActiveStep(s.id)}
            >
              <span className={styles.sideBtnNum}><Ico e={s.icon} /></span>
              <span>{s.label}</span>
            </button>
          ))}
          {/* Benefits reminder */}
          <div className={styles.benefitsBox}>
            <h4>Avantages Fondateur</h4>
            <ul>
              <li>✓ 12 mois offerts</li>
              <li>✓ Accompagnement au lancement</li>
              <li>✓ Badge exclusif</li>
              <li>✓ Priorité catalogue</li>
              <li>✓ Accès en avant-première aux nouveautés</li>
            </ul>
          </div>
        </nav>

        {/* Content */}
        <div className={styles.content}>
          {activeStep === 0 && (
            <StepTypeInfo
              onboarding={onboarding}
              saving={saving}
              onSaveSection={saveSection}
              onSetType={setPartnerType}
              onSetLegalEntityType={setLegalEntityType}
              onSetActivity={setActivity}
              onNext={() => setActiveStep(1)}
            />
          )}
          {activeStep === 1 && (
            <StepDocuments
              onboarding={onboarding}
              saving={saving}
              onSaveSection={saveSection}
              onNext={() => setActiveStep(2)}
              onBack={() => setActiveStep(0)}
            />
          )}
          {activeStep === 2 && (
            <StepBusiness
              onboarding={onboarding}
              saving={saving}
              onSaveSection={saveSection}
              onNext={() => setActiveStep(3)}
              onBack={() => setActiveStep(1)}
            />
          )}
          {activeStep === 3 && (
            <StepReview
              onboarding={onboarding}
              saving={saving}
              status={status}
              onSubmit={submitApplication}
              onBack={() => setActiveStep(2)}
              onEditStep={setActiveStep}
              onAcceptLegal={acceptLegal}
            />
          )}
          {activeStep === 4 && (
            <StepDocumentSigning
              onboarding={onboarding}
              status={status}
              token={token}
              businessId={businessId}
              onSign={(type) => setSignModal(type)}
            />
          )}
        </div>
      </div>

      {/* ── Modal Signature ── */}
      {signModal && (
        <SignatureModal
          type={signModal}
          onboarding={onboarding}
          saving={saving}
          onSign={signDocument}
          onClose={() => setSignModal(null)}
        />
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉTAPE 0 : Type de partenaire + Informations entreprise
// ════════════════════════════════════════════════════════════════════════════════
const LEGAL_ENTITY_TYPES = [
  { value: "particulier",   label: "Particulier",   icon: "🧑", desc: "Une seule pièce d'identité suffit (CNI, passeport, autre)" },
  { value: "professionnel", label: "Professionnel",  icon: "💼", desc: "Documents professionnels (licence, attestation fiscale…)" },
  { value: "entreprise",    label: "Entreprise",     icon: "🏢", desc: "Documents légaux d'entreprise (RCCM, immatriculation…)" },
];

function StepTypeInfo({ onboarding, saving, onSaveSection, onSetType, onSetLegalEntityType, onSetActivity, onNext }) {
  // Ouvert d'emblée si le dossier porte déjà un métier spécialisé.
  const [metierSpecialise, setMetierSpecialise] = useState(METIERS_SPECIALISES.includes(onboarding?.partnerType));
  const ci = onboarding?.companyInfo || {};
  const legalEntityType = onboarding?.legalEntityType || "entreprise";
  const isIndividual = legalEntityType === "particulier";
  const { user } = useAuth();
  const { form, set, reset } = useFormState(valeursEntreprise(ci, user));

  useEffect(() => {
    reset(valeursEntreprise(onboarding?.companyInfo || {}, user));
  }, [onboarding, user, reset]);

  const handleSave = async () => {
    const ok = await onSaveSection("company-info", form);
    if (ok) onNext();
  };

  return (
    <div className={styles.stepCard}>
      <div className={styles.stepHeader}>
        <div className={styles.stepIcon}><Ico e="🏢" /></div>
        <div>
          <h2>Type de partenaire & Informations entreprise</h2>
          <p>Choisissez votre catégorie et renseignez les informations de votre entreprise (VA-FP-001 — Section 1)</p>
        </div>
      </div>

      {/* Statut du partenaire — détermine les documents exigés à l'étape suivante */}
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>Statut du partenaire *</h3>
        <p className={styles.noteReprise}>Statut et activité sont repris de votre inscription : modifiez-les seulement s'ils ont changé.</p>
        <div className={styles.typeGrid}>
          {LEGAL_ENTITY_TYPES.map((lt) => (
            <button
              key={lt.value}
              className={`${styles.typeCard} ${legalEntityType === lt.value ? styles.typeCardActive : ""}`}
              onClick={() => onSetLegalEntityType(lt.value)}
              disabled={saving}
              title={lt.desc}
            >
              <span className={styles.typeIcon}><Ico e={lt.icon} /></span>
              <span>{lt.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Activité — voir server/constants/partnerTaxonomy.js, détermine avec le
          statut ci-dessus les documents exigés (StepDocuments) et le parcours
          post-inscription (Register.jsx). */}
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>Activité *</h3>
        <div className={styles.typeGrid}>
          {ACTIVITIES.map((a) => (
            <button
              key={a}
              className={`${styles.typeCard} ${onboarding?.activity === a ? styles.typeCardActive : ""}`}
              onClick={() => onSetActivity(a)}
              disabled={saving}
            >
              <span>{ACTIVITY_LABELS[a]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* « Type de partenaire » (2026-12-01) : la grille complète faisait doublon
          avec l'activité — le serveur DÉDUIT le type des documents juridiques
          de l'activité (effectivePartnerType, ACTIVITY_TO_PARTNER_TYPE). Seuls
          les métiers sans activité équivalente restent à choisir, et derrière
          un lien : assurance, financement, expertise, inspection, transport. */}
      <div className={styles.sectionBlock}>
        {!metierSpecialise ? (
          <button type="button" className={styles.lienMetier} onClick={() => setMetierSpecialise(true)}>
            Votre métier n'est pas dans la liste (assurance, financement, expertise, inspection, transport) ?
          </button>
        ) : (
        <>
        <h3 className={styles.sectionTitle}>Métier spécialisé</h3>
        <div className={styles.typeGrid}>
          {PARTNER_TYPES.filter((pt) => METIERS_SPECIALISES.includes(pt.value)).map((pt) => (
            <button
              key={pt.value}
              className={`${styles.typeCard} ${onboarding?.partnerType === pt.value ? styles.typeCardActive : ""}`}
              onClick={() => onSetType(pt.value)}
              disabled={saving}
            >
              <span className={styles.typeIcon}><Ico e={pt.icon} /></span>
              <span>{pt.label}</span>
            </button>
          ))}
        </div>
        </>
        )}
      </div>

      {/* Informations entreprise / personnelles */}
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>{isIndividual ? "Informations personnelles" : "Informations entreprise"}</h3>
        <div className={styles.formGrid}>
          <Field label={isIndividual ? "Nom complet *" : "Nom légal de l'entreprise *"} value={form.legalName} onChange={set("legalName")} placeholder={isIndividual ? "Ex. Jean Kouassi" : "Ex. VIT MOTORS SARL"} />
          {!isIndividual && (
            <>
              <Field label="Numéro d'immatriculation *" value={form.registrationNumber} onChange={set("registrationNumber")} placeholder="Ex. RC-2023-12345" />
              <Field label="Pays d'immatriculation *" value={form.registrationCountry} onChange={set("registrationCountry")} placeholder="Ex. Maroc" />
              <Field label="Date de création" value={form.incorporationDate} onChange={set("incorporationDate")} type="date" />
            </>
          )}
          <Field label="Adresse complète" value={form.address} onChange={set("address")} placeholder={isIndividual ? "Votre adresse" : "Adresse du siège social"} />
          {!isIndividual && (
            <Field label="Site web" value={form.website} onChange={set("website")} placeholder="https://exemple.com" />
          )}
          <Field label={isIndividual ? "Email" : "Email entreprise"} value={form.email} onChange={set("email")} type="email" placeholder={isIndividual ? "vous@exemple.com" : "contact@entreprise.com"} />
          <Field label="Téléphone" value={form.phone} onChange={set("phone")} placeholder="+212 6 00 00 00 00" />
          <Field label="WhatsApp" value={form.whatsapp} onChange={set("whatsapp")} placeholder="+212 6 00 00 00 00" />
          <Field label="WeChat ID" value={form.wechat} onChange={set("wechat")} placeholder="ID WeChat (pour partenaires chinois)" />
          {!isIndividual && (
            <>
              <Field label="Personne de contact principal" value={form.mainContact} onChange={set("mainContact")} placeholder="Prénom Nom" />
              <Field label="Poste / Fonction" value={form.mainContactPosition} onChange={set("mainContactPosition")} placeholder="Ex. Directeur Commercial" />
            </>
          )}
        </div>
      </div>

      <div className={styles.stepActions}>
        <button className={styles.btnPrimary} onClick={handleSave} disabled={saving || !form.legalName}>
          {saving ? "Enregistrement…" : "Enregistrer & Continuer →"}
        </button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉTAPE 1 : Documents légaux
// ════════════════════════════════════════════════════════════════════════════════
const INDIVIDUAL_DOC_TYPES = [
  { value: "cni",       label: "Carte Nationale d'Identité" },
  { value: "passeport", label: "Passeport" },
  { value: "autre",     label: "Autre document justificatif" },
];

function StepDocuments({ onboarding, saving, onSaveSection, onNext, onBack }) {
  const isIndividual = (onboarding?.legalEntityType || "entreprise") === "particulier";
  const docs = onboarding?.legalDocs || {};
  const [files, setFiles] = useState({
    businessRegistration: docs.businessRegistration || null,
    businessLicense: docs.businessLicense || null,
    exportLicense: docs.exportLicense || null,
    taxCertificate: docs.taxCertificate || null,
    proofOfAddress: docs.proofOfAddress || null,
  });
  const [individualDoc, setIndividualDoc] = useState({
    type: onboarding?.individualDoc?.type || "cni",
    file: onboarding?.individualDoc?.file || null,
  });
  const [fileError, setFileError] = useState("");

  // Resynchronise l'état local quand `onboarding` change (ex. après
  // sauvegarde amont, le parent repasse un objet à jour) — état ajusté
  // pendant le rendu plutôt que dans un useEffect (pattern recommandé React,
  // évite un rendu supplémentaire et l'appel de setState synchrone en effet).
  const [prevOnboarding, setPrevOnboarding] = useState(onboarding);
  if (onboarding !== prevOnboarding) {
    setPrevOnboarding(onboarding);
    const d = onboarding?.legalDocs || {};
    setFiles({
      businessRegistration: d.businessRegistration || null,
      businessLicense: d.businessLicense || null,
      exportLicense: d.exportLicense || null,
      taxCertificate: d.taxCertificate || null,
      proofOfAddress: d.proofOfAddress || null,
    });
    setIndividualDoc({
      type: onboarding?.individualDoc?.type || "cni",
      file: onboarding?.individualDoc?.file || null,
    });
  }

  const MAX_SIZE = 5 * 1024 * 1024; // 5 Mo
  const handleFile = (key) => (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setFileError("");
    // Photos compressées, PDF contrôlés (utils/compresserDocument.js) : avant
    // le 2026-10-05, tout fichier de plus de 5 Mo était refusé avec « compressez
    // le fichier » — impossible pour un partenaire qui photographie son
    // registre de commerce avec son téléphone.
    lireDocument(file, { maxOctets: MAX_SIZE })
      .then(({ data }) => setFiles((f) => ({ ...f, [key]: data })))
      .catch((err) => setFileError(`"${file.name}" : ${err.message}`));
  };

  const handleIndividualFile = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setFileError("");
    // Photos compressées, PDF contrôlés (utils/compresserDocument.js) : avant
    // le 2026-10-05, tout fichier de plus de 5 Mo était refusé avec « compressez
    // le fichier » — impossible pour un partenaire qui photographie son
    // registre de commerce avec son téléphone.
    lireDocument(file, { maxOctets: MAX_SIZE })
      .then(({ data }) => setIndividualDoc((d) => ({ ...d, file: data })))
      .catch((err) => setFileError(`"${file.name}" : ${err.message}`));
  };

  const handleSave = async () => {
    if (isIndividual) {
      // Un particulier n'a ni RCCM ni licence commerciale — une seule pièce
      // justificative au choix (CNI, passeport, autre) suffit. Vérifié aussi
      // côté serveur (submitApplication) : ce contrôle client n'est qu'un confort.
      if (!individualDoc.file) {
        setFileError("Importez au moins une pièce justificative pour continuer.");
        return;
      }
      const ok = await onSaveSection("individual-doc", individualDoc);
      if (ok) onNext();
      return;
    }
    // Au moins un document légal (au choix ou combinés) est requis — vérifié
    // aussi côté serveur (submitApplication).
    const hasAny = Object.values(files).some(Boolean);
    if (!hasAny) {
      setFileError("Fournissez au moins un document légal (au choix ou combinés).");
      return;
    }
    const ok = await onSaveSection("legal-docs", files);
    if (ok) onNext();
  };

  // La licence d'export n'a de sens que pour l'activité exportateur — inutile
  // à afficher à un loueur/vendeur/chauffeur (voir "chaque étape propre à son
  // entité").
  const DOC_FIELDS = [
    { key: "businessRegistration", label: "Certificat d'immatriculation",             hint: "RCCM, Kbis, Business Registration…" },
    { key: "businessLicense",      label: "Licence commerciale",                      hint: "Business License, Trade License…" },
    ...(onboarding?.activity === "exportateur"
      ? [{ key: "exportLicense", label: "Licence d'export (si applicable)", hint: "Export License" }]
      : []),
    { key: "taxCertificate",       label: "Attestation fiscale (si applicable)",      hint: "Tax Registration Certificate" },
    { key: "proofOfAddress",       label: "Justificatif d'adresse",                   hint: "Facture, relevé bancaire avec adresse…" },
  ];

  return (
    <div className={styles.stepCard}>
      <div className={styles.stepHeader}>
        <div className={styles.stepIcon}><Ico e="📁" /></div>
        <div>
          <h2>{isIndividual ? "Pièce justificative" : "Documents légaux"}</h2>
          <p>
            {isIndividual
              ? "Une seule pièce d'identité suffit — CNI, passeport ou tout autre document justificatif."
              : "Fournissez vos documents officiels pour la vérification (VA-FP-001 — Section 2)"}
          </p>
        </div>
      </div>

      {fileError && (
        <div className={styles.alertError} style={{ margin: "0 0 1rem" }}>
          <Ico e="⚠" /> {fileError}
        </div>
      )}

      {isIndividual ? (
        <div className={styles.sectionBlock}>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label>Type de document</label>
              <select
                value={individualDoc.type}
                onChange={(e) => setIndividualDoc((d) => ({ ...d, type: e.target.value }))}
              >
                {INDIVIDUAL_DOC_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
          <div className={styles.docGrid}>
            <div className={styles.docUpload}>
              <div className={styles.docLabel}>Pièce justificative *</div>
              <div className={styles.docHint}>Une seule suffit — au choix</div>
              {individualDoc.file ? (
                <div className={styles.docUploaded}>
                  <span><Ico e="✅" /> Document chargé</span>
                  <button className={styles.docRemove} onClick={() => setIndividualDoc((d) => ({ ...d, file: null }))}>×</button>
                </div>
              ) : (
                <label className={styles.docDropzone}>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleIndividualFile} />
                  <span><Ico e="📎" /> Cliquez pour choisir un fichier</span>
                  <small>PDF, JPG ou PNG — max 5 Mo</small>
                </label>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.sectionBlock}>
          <div className={styles.docGrid}>
            {DOC_FIELDS.map(({ key, label, hint }) => (
              <div key={key} className={styles.docUpload}>
                <div className={styles.docLabel}>{label}</div>
                <div className={styles.docHint}>{hint}</div>
                {files[key] ? (
                  <div className={styles.docUploaded}>
                    <span><Ico e="✅" /> Document chargé</span>
                    <button className={styles.docRemove} onClick={() => setFiles((f) => ({ ...f, [key]: null }))}>×</button>
                  </div>
                ) : (
                  <label className={styles.docDropzone}>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFile(key)} />
                    <span><Ico e="📎" /> Cliquez pour choisir un fichier</span>
                    <small>PDF, JPG ou PNG — max 5 Mo</small>
                  </label>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={styles.stepActions}>
        <button className={styles.btnSecondary} onClick={onBack}>← Retour</button>
        <button className={styles.btnPrimary} onClick={handleSave} disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer & Continuer →"}
        </button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2 : Vérification commerciale + Capacités + Inventaire
// ════════════════════════════════════════════════════════════════════════════════
function StepBusiness({ onboarding, saving, onSaveSection, onNext, onBack }) {
  const bv = onboarding?.businessVerification || {};
  const vi = onboarding?.vehicleInventory || {};
  const ec = onboarding?.exportCapabilities || {};
  const pi = onboarding?.paymentInfo || {};
  const ct = onboarding?.commercialTerms || {};
  const vis = businessVisibilityFor(onboarding?.activity);

  const [presentation, setPresentation] = useState(bv.companyPresentation || "");
  const [brands, setBrands] = useState((bv.brands || []).join(", "));
  const [exportMarkets, setExportMarkets] = useState((bv.exportMarkets || []).join(", "));
  const [activities, setActivities] = useState((bv.mainActivities || []).join(", "));
  const [years, setYears] = useState(bv.yearsExperience || 0);
  const [annualCap, setAnnualCap] = useState(bv.annualExportCapacity || "");
  const [entityTypes, setEntityTypes] = useState(bv.entityTypes || []);

  const [vInv, setVInv] = useState({ ...vi });
  const [ports, setPorts] = useState((ec.shippingPorts || []).join(", "));
  const [incoterms, setIncoterms] = useState(ec.incoterms || { exw: false, fob: false, cif: false, dap: false, ddp: false });
  const [currency, setCurrency] = useState(pi.preferredCurrency || "");
  const [minQty, setMinQty] = useState(ct.minimumOrderQuantity || "");

  // Conditions commerciales structurées
  const [paymentModes, setPaymentModes]   = useState(ct.paymentModes || []);
  const [depositPct, setDepositPct]       = useState(ct.depositPercentage ?? null);
  const [depositTiming, setDepositTiming] = useState(ct.depositTiming || "");
  const [deliveryDays, setDeliveryDays]   = useState(ct.deliveryDays ?? null);
  const [warrantyAvail, setWarrantyAvail] = useState(ct.warrantyAvailable ?? null);
  const [warrantyMonths, setWarrantyMonths] = useState(ct.warrantyMonths ?? "");
  const [inspType, setInspType]           = useState(ct.inspectionType || "");
  const [inspAgency, setInspAgency]       = useState(ct.inspectionAgency || "");

  const split = (val) => val.split(",").map((s) => s.trim()).filter(Boolean);

  // Même pattern que StepDocuments ci-dessus : resynchronise tout l'état
  // local pendant le rendu (pas dans un useEffect) quand `onboarding` change.
  const [prevOnboarding, setPrevOnboarding] = useState(onboarding);
  if (onboarding !== prevOnboarding) {
    setPrevOnboarding(onboarding);
    const bv2 = onboarding?.businessVerification || {};
    const vi2 = onboarding?.vehicleInventory || {};
    const ec2 = onboarding?.exportCapabilities || {};
    const pi2 = onboarding?.paymentInfo || {};
    const ct2 = onboarding?.commercialTerms || {};
    setPresentation(bv2.companyPresentation || "");
    setBrands((bv2.brands || []).join(", "));
    setExportMarkets((bv2.exportMarkets || []).join(", "));
    setActivities((bv2.mainActivities || []).join(", "));
    setYears(bv2.yearsExperience || 0);
    setAnnualCap(bv2.annualExportCapacity || "");
    setEntityTypes(bv2.entityTypes || []);
    setVInv({ ...vi2 });
    setPorts((ec2.shippingPorts || []).join(", "));
    setIncoterms(ec2.incoterms || { exw: false, fob: false, cif: false, dap: false, ddp: false });
    setCurrency(pi2.preferredCurrency || "");
    setMinQty(ct2.minimumOrderQuantity || "");
    setPaymentModes(ct2.paymentModes || []);
    setDepositPct(ct2.depositPercentage ?? null);
    setDepositTiming(ct2.depositTiming || "");
    setDeliveryDays(ct2.deliveryDays ?? null);
    setWarrantyAvail(ct2.warrantyAvailable ?? null);
    setWarrantyMonths(ct2.warrantyMonths ?? "");
    setInspType(ct2.inspectionType || "");
    setInspAgency(ct2.inspectionAgency || "");
  }

  const handleSave = async () => {
    const bvData = {
      companyPresentation: presentation,
      brands: split(brands),
      exportMarkets: split(exportMarkets),
      mainActivities: split(activities),
      yearsExperience: Number(years),
      annualExportCapacity: annualCap,
      entityTypes,
    };
    const viData = { ...vInv };
    const ecData = { shippingPorts: split(ports), incoterms };
    const piData = { preferredCurrency: currency };
    const ctData = {
      minimumOrderQuantity: minQty,
      paymentModes,
      depositPercentage: depositPct !== null ? Number(depositPct) : null,
      depositTiming,
      deliveryDays: deliveryDays !== null ? Number(deliveryDays) : null,
      warrantyAvailable: warrantyAvail,
      warrantyMonths: warrantyMonths !== "" ? Number(warrantyMonths) : null,
      inspectionType: inspType,
      inspectionAgency: inspAgency,
    };

    const results = await Promise.all([
      onSaveSection("business-verification", bvData),
      onSaveSection("vehicle-inventory", viData),
      onSaveSection("export-capabilities", ecData),
      onSaveSection("payment-info", piData),
      onSaveSection("commercial-terms", ctData),
    ]);
    const ok = results.every(Boolean);
    if (ok) onNext();
  };


  return (
    <div className={styles.stepCard}>
      <div className={styles.stepHeader}>
        <div className={styles.stepIcon}><Ico e="🔍" /></div>
        <div>
          <h2>Vérification commerciale & Capacités</h2>
          <p>Sections 3 à 8 du document VA-FP-001</p>
        </div>
      </div>

      {/* Business Verification */}
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>Vérification commerciale</h3>
        <div className={styles.formGrid}>
          <FieldFull
            label="Présentation"
            value={presentation}
            onChange={(e) => setPresentation(e.target.value)}
            placeholder={onboarding?.activity === "chauffeur"
              ? "Présentez-vous : expérience, zones desservies, spécialités (VTC, transferts aéroport, tourisme…)"
              : "Présentez votre activité en quelques lignes…"}
          />
          {vis.brands && <FieldFull label="Marques représentées (séparées par virgule)" value={brands} onChange={(e) => setBrands(e.target.value)} placeholder="Toyota, BYD, Hyundai…" />}
          {vis.exportInfo && <FieldFull label="Marchés d'export (pays, séparés par virgule)" value={exportMarkets} onChange={(e) => setExportMarkets(e.target.value)} placeholder="Maroc, France, Sénégal…" />}
          <FieldFull label="Activités principales" value={activities} onChange={(e) => setActivities(e.target.value)} placeholder={onboarding?.activity === "chauffeur" ? "VTC, transferts aéroport, tourisme…" : "Import, Export, Transit, Courtage…"} />
          <Field label="Années d'expérience" value={years} onChange={(e) => setYears(e.target.value)} type="number" min="0" />
          {vis.exportInfo && <Field label="Capacité annuelle d'export" value={annualCap} onChange={(e) => setAnnualCap(e.target.value)} placeholder="Ex. 500 véhicules/an" />}
        </div>
        {vis.entityTypes && (
          <div style={{ marginTop: 14 }}>
            <div className={styles.sectionSubtitle}>Type d'entité (cochez tout ce qui s'applique)</div>
            <div className={styles.checkGrid}>
              {ENTITY_TYPES.map(({ key, label }) => (
                <label key={key} className={styles.checkItem}>
                  <input
                    type="checkbox"
                    checked={entityTypes.includes(key)}
                    onChange={() => toggleArr(entityTypes, setEntityTypes, key)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Vehicle Inventory */}
      {vis.vehicleInventory && (
        <div className={styles.sectionBlock}>
          <h3 className={styles.sectionTitle}>Inventaire véhicules</h3>
          <div className={styles.checkGrid}>
            {VEHICLE_TYPES.map(({ key, label }) => (
              <label key={key} className={styles.checkItem}>
                <input
                  type="checkbox"
                  checked={!!vInv[key]}
                  onChange={() => setVInv((v) => ({ ...v, [key]: !v[key] }))}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Export Capabilities */}
      {vis.exportCapabilities && (
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>Capacités d'export</h3>
        <div className={styles.formGrid}>
          <FieldFull label="Ports d'expédition disponibles" value={ports} onChange={(e) => setPorts(e.target.value)} placeholder="Casablanca, Tanger Med, Agadir, Shanghai…" />
        </div>
        <div className={styles.incotermGrid}>
          <span className={styles.incotermLabel}>Incoterms proposés :</span>
          {["exw", "fob", "cif", "dap", "ddp"].map((inc) => (
            <label key={inc} className={styles.incotermItem}>
              <input
                type="checkbox"
                checked={!!incoterms[inc]}
                onChange={() => setIncoterms((i) => ({ ...i, [inc]: !i[inc] }))}
              />
              <span>{inc.toUpperCase()}</span>
            </label>
          ))}
        </div>
      </div>
      )}

      {/* Modes de paiement — toujours pertinent, quelle que soit l'activité */}
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>Modes de paiement acceptés</h3>
        <div className={styles.checkGrid}>
          {PAYMENT_MODES.map(({ key, label }) => (
            <label key={key} className={styles.checkItem}>
              <input
                type="checkbox"
                checked={paymentModes.includes(key)}
                onChange={() => toggleArr(paymentModes, setPaymentModes, key)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <div className={styles.formGrid} style={{ marginTop: 14 }}>
          <Field label="Devise préférée" value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="USD, EUR, XOF…" />
        </div>
      </div>

      {/* Conditions commerciales structurées — vente/export uniquement (dépôt,
          délai de livraison, inspection, garantie, MOQ n'ont pas de sens pour
          un loueur ou un chauffeur, voir BUSINESS_STEP_VISIBILITY). */}
      {vis.commercialTerms && (
      <div className={styles.sectionBlock}>
        <h3 className={styles.sectionTitle}>Conditions commerciales</h3>
        <p style={{ fontSize: ".8rem", color: "#64748b", margin: "0 0 14px" }}>
          Ces informations seront affichées sur votre profil — comme Alibaba. Les acheteurs voient exactement vos conditions avant de vous contacter.
        </p>

        {/* Acompte */}
        <div style={{ marginBottom: 18 }}>
          <div className={styles.sectionSubtitle}>Acompte requis</div>
          <div style={inlineRow}>
            {[10, 20, 30, 40, 50].map((pct) => (
              <label key={pct} style={radioSt}>
                <input type="radio" name="depositPct" value={pct} checked={depositPct === pct}
                  onChange={() => setDepositPct(pct)} />
                {pct}%
              </label>
            ))}
            <label style={radioSt}>
              <input type="radio" name="depositPct" value="" checked={depositPct === null}
                onChange={() => setDepositPct(null)} />
              Non spécifié
            </label>
          </div>
          {depositPct !== null && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: ".8rem", color: "#64748b", marginBottom: 6 }}>Solde versé :</div>
              <div style={inlineRow}>
                {[
                  { v: "before_shipment", l: "Avant expédition" },
                  { v: "after_inspection", l: "Après inspection" },
                  { v: "at_boarding", l: "À l'embarquement" },
                  { v: "at_reception", l: "À réception" },
                ].map(({ v, l }) => (
                  <label key={v} style={radioSt}>
                    <input type="radio" name="depositTiming" value={v} checked={depositTiming === v}
                      onChange={() => setDepositTiming(v)} />
                    {l}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Délai de livraison */}
        <div style={{ marginBottom: 18 }}>
          <div className={styles.sectionSubtitle}>Délai de livraison</div>
          <div style={inlineRow}>
            {[15, 30, 45, 60].map((d) => (
              <label key={d} style={radioSt}>
                <input type="radio" name="deliveryDays" value={d} checked={deliveryDays === d}
                  onChange={() => setDeliveryDays(d)} />
                {d} jours
              </label>
            ))}
            <label style={radioSt}>
              <input type="radio" name="deliveryDays" value="" checked={deliveryDays === null}
                onChange={() => setDeliveryDays(null)} />
              À définir
            </label>
          </div>
        </div>

        {/* Inspection */}
        <div style={{ marginBottom: 18 }}>
          <div className={styles.sectionSubtitle}>Inspection véhicule</div>
          <div style={inlineRow}>
            {[
              { v: "mandatory", l: "Obligatoire" },
              { v: "optional",  l: "Optionnelle" },
              { v: "none",      l: "Aucune" },
            ].map(({ v, l }) => (
              <label key={v} style={radioSt}>
                <input type="radio" name="inspType" value={v} checked={inspType === v}
                  onChange={() => { setInspType(v); if (v === "none") setInspAgency(""); }} />
                {l}
              </label>
            ))}
          </div>
          {inspType && inspType !== "none" && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: ".8rem", color: "#64748b", marginBottom: 6 }}>Organisme d'inspection :</div>
              <div style={inlineRow}>
                {[
                  { v: "sgs",            l: "SGS" },
                  { v: "bureau_veritas", l: "Bureau Veritas" },
                  { v: "tuv",            l: "TÜV" },
                  { v: "other",          l: "Autre" },
                ].map(({ v, l }) => (
                  <label key={v} style={radioSt}>
                    <input type="radio" name="inspAgency" value={v} checked={inspAgency === v}
                      onChange={() => setInspAgency(v)} />
                    {l}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Garantie */}
        <div style={{ marginBottom: 18 }}>
          <div className={styles.sectionSubtitle}>Garantie proposée</div>
          <div style={inlineRow}>
            <label style={radioSt}>
              <input type="radio" name="warranty" checked={warrantyAvail === true}
                onChange={() => setWarrantyAvail(true)} />
              Oui
            </label>
            <label style={radioSt}>
              <input type="radio" name="warranty" checked={warrantyAvail === false}
                onChange={() => { setWarrantyAvail(false); setWarrantyMonths(""); }} />
              Non
            </label>
            <label style={radioSt}>
              <input type="radio" name="warranty" checked={warrantyAvail === null}
                onChange={() => setWarrantyAvail(null)} />
              À discuter
            </label>
          </div>
          {warrantyAvail === true && (
            <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: ".84rem", color: "#374151" }}>Durée :</span>
              <input type="number" min="1" max="60" value={warrantyMonths}
                onChange={(e) => setWarrantyMonths(e.target.value)}
                style={{ width: 70, padding: "6px 10px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".85rem" }}
                placeholder="mois"
              />
              <span style={{ fontSize: ".84rem", color: "#64748b" }}>mois</span>
            </div>
          )}
        </div>

        {/* MOQ */}
        <div className={styles.formGrid} style={{ marginTop: 4 }}>
          <Field label="Quantité minimum (MOQ)" value={minQty} onChange={(e) => setMinQty(e.target.value)} placeholder="Ex. 1 véhicule" />
        </div>
      </div>
      )}

      <div className={styles.stepActions}>
        <button className={styles.btnSecondary} onClick={onBack}>← Retour</button>
        <button className={styles.btnPrimary} onClick={handleSave} disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer & Continuer →"}
        </button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉTAPE 3 : Récapitulatif & Soumission
// ════════════════════════════════════════════════════════════════════════════════
function StepReview({ onboarding, saving, status, onSubmit, onBack, onEditStep, onAcceptLegal }) {
  const ci = onboarding?.companyInfo || {};
  const bv = onboarding?.businessVerification || {};
  const canSubmit = ["brouillon", "info_demandee"].includes(status);
  const isSubmitted = !canSubmit && status !== "rejete";
  const [legalChecked, setLegalChecked] = useState(!!onboarding?.legalAcceptance?.accepted);

  const handleLegalCheck = (e) => {
    const checked = e.target.checked;
    setLegalChecked(checked);
    if (checked) onAcceptLegal();
  };

  return (
    <div className={styles.stepCard}>
      <div className={styles.stepHeader}>
        <div className={styles.stepIcon}><Ico e="📋" /></div>
        <div>
          <h2>Récapitulatif & Soumission</h2>
          <p>Vérifiez votre dossier avant de soumettre votre candidature officielle</p>
        </div>
      </div>

      {/* Checklist */}
      <div className={styles.checklist}>
        <CheckRow label="Nom légal de l'entreprise" value={ci.legalName} onEdit={() => onEditStep(0)} />
        <CheckRow label="Numéro d'immatriculation" value={ci.registrationNumber} onEdit={() => onEditStep(0)} />
        <CheckRow label="Pays d'immatriculation" value={ci.registrationCountry} onEdit={() => onEditStep(0)} />
        <CheckRow label="Contact principal" value={ci.mainContact} onEdit={() => onEditStep(0)} />
        <CheckRow label="Email entreprise" value={ci.email} onEdit={() => onEditStep(0)} />
        <CheckRow label="Métier" value={METIERS_SPECIALISES.includes(onboarding?.partnerType)
          ? PARTNER_TYPES.find((p) => p.value === onboarding.partnerType)?.label
          : ACTIVITY_LABELS[onboarding?.activity]} onEdit={() => onEditStep(0)} />
        <CheckRow label="Documents légaux" value={onboarding?.legalDocs?.businessRegistration || onboarding?.legalDocs?.businessLicense} onEdit={() => onEditStep(1)} okText="Chargés" />
        <CheckRow label="Marques représentées" value={bv.brands?.length > 0 ? bv.brands.join(", ") : null} onEdit={() => onEditStep(2)} />
        <CheckRow label="Marchés d'export" value={bv.exportMarkets?.length > 0 ? bv.exportMarkets.join(", ") : null} onEdit={() => onEditStep(2)} />
      </div>

      {/* Commission box */}
      <div className={styles.commissionBox}>
        <h4>Vos conditions Founding Partner</h4>
        <div className={styles.commissionGrid}>
          <div className={styles.commissionItem}>
            <span>Abonnement Premium</span>
            <strong className={styles.commFree}>12 mois OFFERT</strong>
          </div>
          <div className={styles.commissionItem}>
            <span>Commission Location</span>
            <strong>{onboarding?.commissions?.location || 10}%</strong>
          </div>
          <div className={styles.commissionItem}>
            <span>Commission Vente</span>
            <strong>{onboarding?.commissions?.vente || 2}%</strong>
          </div>
          <div className={styles.commissionItem}>
            <span>Badge</span>
            <strong className={styles.commBadge}><Ico e="👑" /> Founding Partner</strong>
          </div>
        </div>
        <p className={styles.commNote}>
          Ces conditions seront verrouillées à la signature de l'accord et garanties pendant 12 mois.
        </p>
      </div>

      {isSubmitted && (
        <div className={styles.alertSuccess}>
          <strong><Ico e="✅" /> Dossier soumis</strong> — Réf. {onboarding?.referenceNumber}<br />
          Notre équipe examine votre candidature. Vous recevrez une notification dès qu'une décision sera prise.
        </div>
      )}

      {canSubmit && (
        <label style={{
          display: "flex", alignItems: "flex-start", gap: 10, margin: "18px 0",
          padding: "14px 16px", background: "#f8fafc", border: "1.5px solid #e2e8f0",
          borderRadius: 10, fontSize: "0.85rem", color: "#374151", cursor: "pointer",
        }}>
          <input type="checkbox" checked={legalChecked} onChange={handleLegalCheck} style={{ marginTop: 3 }} />
          <span>
            J'ai lu et j'accepte la{" "}
            <Link to="/founding-partner-legal?tab=loi" target="_blank" rel="noopener noreferrer" style={{ color: "#ff4d2d", fontWeight: 700 }}>Lettre d'Intention (LOI)</Link>,{" "}
            l'{" "}
            <Link to="/founding-partner-legal?tab=agreement" target="_blank" rel="noopener noreferrer" style={{ color: "#ff4d2d", fontWeight: 700 }}>Accord de Partenariat Fondateur</Link>{" "}
            et la{" "}
            <Link to="/founding-partner-legal?tab=policy" target="_blank" rel="noopener noreferrer" style={{ color: "#ff4d2d", fontWeight: 700 }}>Politique de Vérification Partenaire</Link>{" "}
            de VIT AUTO.
          </span>
        </label>
      )}

      <div className={styles.stepActions}>
        <button className={styles.btnSecondary} onClick={onBack}>← Retour</button>
        {canSubmit && (
          <button
            className={styles.btnSuccess}
            onClick={onSubmit}
            disabled={saving || !ci.legalName || !legalChecked}
          >
            {saving ? "Soumission…" : "Soumettre ma candidature"}
          </button>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉTAPE 4 : Signature LOI / Accord
// ════════════════════════════════════════════════════════════════════════════════
function StepDocumentSigning({ onboarding, status, token, businessId, onSign }) {
  const downloadPDF = async (type) => {
    try {
      const base = type === "loi" ? "/my/loi/pdf" : "/my/agreement/pdf";
      const path = businessId ? `${base}?businessId=${encodeURIComponent(businessId)}` : base;
      const r = await apiFetch(path, token);
      if (!r.ok) return;
      const blob = await r.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = type === "loi"
        ? `LOI-${onboarding?.referenceNumber || "document"}.pdf`
        : `Accord-${onboarding?.referenceNumber || "document"}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { /* silencieux */ }
  };

  return (
    <div className={styles.stepCard}>
      <div className={styles.stepHeader}>
        <div className={styles.stepIcon}><Ico e="✍️" /></div>
        <div>
          <h2>Documents à signer</h2>
          <p>Signez vos documents officiels pour activer votre partenariat fondateur</p>
        </div>
      </div>

      <div className={styles.docSigningFlow}>
        {/* LOI */}
        <div className={`${styles.docSignCard} ${["loi_envoyee", "loi_signee", "accord_envoye", "accord_signe"].includes(status) ? styles.docSignAvailable : ""}`}>
          <div className={styles.docSignIcon}><Ico e="📄" /></div>
          <div className={styles.docSignInfo}>
            <h3>Lettre d'Intention (LOI)</h3>
            <p>Formalise votre intention de rejoindre le programme Founding Partner</p>
            {onboarding?.loi?.sentAt && <small>Envoyée le {new Date(onboarding.loi.sentAt).toLocaleDateString("fr-FR")}</small>}
            {onboarding?.loi?.signedAt && (
              <div className={styles.signedBadge}>
                <Ico e="✅" /> Signée le {new Date(onboarding.loi.signedAt).toLocaleDateString("fr-FR")} par {onboarding.loi.signerName}
                {onboarding.loi.documentHash && (
                  <div style={{ fontSize: ".65rem", color: "#64748b", marginTop: ".2rem", fontFamily: "monospace" }}>
                    SHA-256 : {onboarding.loi.documentHash.slice(0, 24)}…
                  </div>
                )}
              </div>
            )}
          </div>
          <div className={styles.docSignAction} style={{ flexDirection: "column", gap: ".5rem", alignItems: "flex-end" }}>
            {status === "loi_envoyee" ? (
              <button className={styles.btnSign} onClick={() => onSign("loi")}><Ico e="✍️" /> Signer la LOI</button>
            ) : ["loi_signee", "accord_envoye", "accord_signe"].includes(status) ? (
              <span className={styles.docSignDone}>✓ Signé</span>
            ) : (
              <span className={styles.docSignPending}>En attente d'approbation</span>
            )}
            {["loi_envoyee", "loi_signee", "accord_envoye", "accord_signe"].includes(status) && (
              <button
                className={styles.btnSecondary}
                style={{ fontSize: ".75rem", padding: ".4rem .75rem" }}
                onClick={() => downloadPDF("loi")}
              >
                <Ico e="⬇" /> PDF
              </button>
            )}
          </div>
        </div>

        <div className={styles.docSignArrow}>↓</div>

        {/* Founding Partner Agreement */}
        <div className={`${styles.docSignCard} ${["accord_envoye", "accord_signe"].includes(status) ? styles.docSignAvailable : ""}`}>
          <div className={styles.docSignIcon}><Ico e="📜" /></div>
          <div className={styles.docSignInfo}>
            <h3>Accord de Partenariat Fondateur</h3>
            <p>Contrat officiel définissant vos droits, obligations et conditions commerciales</p>
            {onboarding?.agreement?.sentAt && <small>Envoyé le {new Date(onboarding.agreement.sentAt).toLocaleDateString("fr-FR")}</small>}
            {onboarding?.agreement?.signedAt && (
              <div className={styles.signedBadge}>
                <Ico e="✅" /> Signé le {new Date(onboarding.agreement.signedAt).toLocaleDateString("fr-FR")} par {onboarding.agreement.signerName}
                {onboarding.agreement.documentHash && (
                  <div style={{ fontSize: ".65rem", color: "#64748b", marginTop: ".2rem", fontFamily: "monospace" }}>
                    SHA-256 : {onboarding.agreement.documentHash.slice(0, 24)}…
                  </div>
                )}
              </div>
            )}
          </div>
          <div className={styles.docSignAction} style={{ flexDirection: "column", gap: ".5rem", alignItems: "flex-end" }}>
            {status === "accord_envoye" ? (
              <button className={styles.btnSign} onClick={() => onSign("agreement")}><Ico e="✍️" /> Signer l'Accord</button>
            ) : status === "accord_signe" ? (
              <span className={styles.docSignDone}>✓ Signé</span>
            ) : (
              <span className={styles.docSignPending}>En attente LOI signée</span>
            )}
            {["accord_envoye", "accord_signe"].includes(status) && (
              <button
                className={styles.btnSecondary}
                style={{ fontSize: ".75rem", padding: ".4rem .75rem" }}
                onClick={() => downloadPDF("agreement")}
              >
                <Ico e="⬇" /> PDF
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Document viewer */}
      {["loi_envoyee", "loi_signee"].includes(status) && onboarding?.loi?.content && (
        <div className={styles.docViewer}>
          <h4>Lettre d'Intention — Aperçu</h4>
          <pre className={styles.docText}>{onboarding.loi.content}</pre>
        </div>
      )}
      {["accord_envoye", "accord_signe"].includes(status) && onboarding?.agreement?.content && (
        <div className={styles.docViewer}>
          <h4>Accord de Partenariat — Aperçu</h4>
          <pre className={styles.docText}>{onboarding.agreement.content}</pre>
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// BANNIÈRE DOCUMENTS À SIGNER
// ════════════════════════════════════════════════════════════════════════════════
function DocumentSigningBanner({ status, onboarding, onSign }) {
  if (status === "loi_envoyee") return (
    <div className={styles.signingBanner}>
      <div className={styles.signingBannerText}>
        <strong><Ico e="📄" /> Votre LOI est prête à être signée !</strong>
        <span>Réf. {onboarding?.referenceNumber} — Signez votre Lettre d'Intention pour continuer vers l'accord de partenariat.</span>
      </div>
      <button className={styles.btnSign} onClick={() => onSign("loi")}><Ico e="✍️" /> Signer la LOI</button>
    </div>
  );
  if (status === "accord_envoye") return (
    <div className={styles.signingBannerAccord}>
      <div className={styles.signingBannerText}>
        <strong><Ico e="📜" /> L'Accord de Partenariat Fondateur est prêt !</strong>
        <span>Signez l'accord pour activer votre statut de Partenaire Fondateur et débloquer tous vos avantages.</span>
      </div>
      <button className={styles.btnSign} onClick={() => onSign("agreement")}><Ico e="✍️" /> Signer l'Accord</button>
    </div>
  );
  return null;
}

// ════════════════════════════════════════════════════════════════════════════════
// MODAL SIGNATURE
// ════════════════════════════════════════════════════════════════════════════════
function SignatureModal({ type, onboarding, saving, onSign, onClose }) {
  const [signerName, setSignerName] = useState("");
  const [signerPosition, setSignerPosition] = useState("");
  const [accepted, setAccepted] = useState(false);
  // Aperçu tronqué par défaut (document parfois long) — mais le partenaire doit
  // pouvoir lire l'intégralité AVANT de cocher "j'accepte" et de signer, pas
  // seulement un extrait.
  const [showFullDoc, setShowFullDoc] = useState(false);

  const doc = type === "loi" ? onboarding?.loi : onboarding?.agreement;
  const title = type === "loi" ? "Signature — Lettre d'Intention" : "Signature — Accord de Partenariat Fondateur";
  const PREVIEW_LENGTH = 1500;
  const isTruncated = (doc?.content?.length || 0) > PREVIEW_LENGTH;

  return (
    <div className={styles.modalOverlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h3><Ico e="✍️" /> {title}</h3>
          <button className={styles.modalClose} onClick={onClose}>×</button>
        </div>

        <div className={styles.modalBody}>
          {/* Document aperçu — voir le document complet avant d'accepter/signer */}
          {doc?.content && (
            <div className={styles.modalDocPreview}>
              <pre className={styles.docTextSmall}>
                {showFullDoc || !isTruncated ? doc.content : `${doc.content.slice(0, PREVIEW_LENGTH)}…`}
              </pre>
              {isTruncated && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  style={{ fontSize: ".78rem", padding: ".4rem .75rem", marginTop: 8 }}
                  onClick={() => setShowFullDoc((v) => !v)}
                >
                  {showFullDoc ? "▲ Réduire" : "▼ Voir le document complet"}
                </button>
              )}
            </div>
          )}

          <div className={styles.signatureForm}>
            <p>En signant ce document, vous confirmez avoir lu, compris et accepté l'intégralité des termes ci-dessus.</p>
            <Field label="Votre nom complet *" value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Prénom Nom" />
            <Field label="Votre poste / Titre" value={signerPosition} onChange={(e) => setSignerPosition(e.target.value)} placeholder="Directeur Général" />
            <label className={styles.acceptCheck}>
              <input type="checkbox" checked={accepted} onChange={() => setAccepted(!accepted)} />
              <span>
                Je certifie être habilité à signer ce document au nom de{" "}
                <strong>{onboarding?.companyInfo?.legalName || "mon entreprise"}</strong>{" "}
                et j'accepte les termes et conditions.
              </span>
            </label>
            <div className={styles.signatureMetaNote}>
              <Ico e="📍" /> Votre signature sera enregistrée avec la date, l'heure et l'adresse IP pour valeur légale.
            </div>
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button className={styles.btnSecondary} onClick={onClose}>Annuler</button>
          <button
            className={styles.btnSign}
            onClick={() => onSign(type, signerName, signerPosition)}
            disabled={saving || !signerName.trim() || !accepted}
          >
            {saving ? "Signature en cours…" : `Signer ${type === "loi" ? "la LOI" : "l'Accord"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉCRAN SUCCÈS
// ════════════════════════════════════════════════════════════════════════════════
function SuccessScreen({ onboarding, onNavigate }) {
  return (
    <div className={styles.successScreen}>
      <div className={styles.successCard}>
        <div className={styles.successBadge}><Ico e="👑" /></div>
        <h1>Félicitations !</h1>
        <h2>Vous êtes maintenant un Partenaire Fondateur VIT AUTO</h2>
        <p>Votre accord a été signé et votre profil est maintenant activé avec les avantages exclusifs Founding Partner.</p>

        <div className={styles.successStats}>
          <div className={styles.successStat}><strong>12 mois</strong><span>Abonnement offert</span></div>
          <div className={styles.successStat}><strong>{onboarding?.commissions?.location || 10}%</strong><span>Commission Location</span></div>
          <div className={styles.successStat}><strong>{onboarding?.commissions?.vente || 2}%</strong><span>Commission Vente</span></div>
        </div>

        <div className={styles.successRef}>
          Référence partenaire : <strong>{onboarding?.referenceNumber}</strong>
        </div>

        <button className={styles.btnPrimary} onClick={onNavigate}>
          → Accéder à mon espace Partenaire
        </button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// ÉCRAN D'ACCUEIL — DOSSIER SOUMIS (en attente de décision admin)
// ════════════════════════════════════════════════════════════════════════════════
function SubmittedScreen({ onboarding, onNavigate }) {
  return (
    <div className={styles.successScreen}>
      <div className={styles.successCard}>
        <div className={styles.successBadge}><Ico e="✅" /></div>
        <h1>Candidature soumise !</h1>
        <h2>Votre dossier Founding Partner est en cours d'examen</h2>
        <p>
          Notre équipe examine votre candidature et vous notifiera dès qu'une décision sera prise
          (par email et notification). Aucune action supplémentaire n'est requise de votre part pour l'instant.
        </p>

        <div className={styles.successRef}>
          Référence de candidature : <strong>{onboarding?.referenceNumber}</strong>
        </div>

        <button className={styles.btnPrimary} onClick={onNavigate}>
          → Accéder à mon tableau de bord
        </button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// HERO PUBLIC (si non connecté)
// ════════════════════════════════════════════════════════════════════════════════
const WHY_JOIN = [
  { icon: "🌍", title: "Visibilité dans tout le Maroc", text: "Vos annonces présentées aux clients, agences, concessionnaires et gestionnaires de flotte, en 5 langues." },
  { icon: "🛡️", title: "Badge Partenaire Fondateur", text: "Un badge reconnaissable sur chaque annonce, adossé à notre politique de vérification des partenaires." },
  { icon: "💰", title: "Une grille de commission simple", text: "10 % sur la location, le chauffeur et les loisirs, 2 % sur la vente de véhicules (import et export compris), 5 % sur les pièces, 0 % sur la logistique — uniquement sur les opérations conclues." },
  { icon: "🔌", title: "Import de votre flotte", text: "Fichier CSV, flux ou saisie guidée : intégrez votre catalogue existant d'un coup, pas véhicule par véhicule." },
  { icon: "🎁", title: "12 mois offerts", text: "Aucun frais d'inscription, aucun abonnement obligatoire pendant la phase Partenaire Fondateur." },
  { icon: "🤝", title: "Un interlocuteur dédié", text: "Une ligne directe avec l'équipe VIT AUTO pour l'intégration, la mise en ligne et l'accès anticipé aux nouveautés." },
];

const HOW_IT_WORKS = [
  { n: "1", title: "Inscription",           text: "Créez votre compte partenaire en quelques minutes." },
  { n: "2", title: "Vérification",          text: "Envoyez vos documents ; notre équipe les examine." },
  { n: "3", title: "Votre flotte en ligne", text: "Importez votre catalogue (CSV) ou publiez vos annonces une par une." },
  { n: "4", title: "Signature",             text: "Signez en ligne la lettre d'intention et l'accord : vous êtes en ligne." },
];

// ── Écran affiché à un compte connecté qui n'a pas encore de dossier — la création
// exige ce clic explicite (jamais un simple chargement de page, voir applyToProgram).
// Affiché uniquement quand le partenaire possède ≥2 entités (PartnerBusiness)
// avec chacune son propre dossier Founding Partner — le cas courant (0 ou 1
// entité) ne passe jamais par cet écran (voir needsEntitySelector).
function EntitySelectorScreen({ onboardings, onChoose }) {
  return (
    <div className={styles.publicHero}>
      <div className={styles.publicHeroContent}>
        <div className={styles.heroLabel}>VIT AUTO · PROGRAMME PARTENAIRE FONDATEUR</div>
        <h1>Quelle entité souhaitez-vous<br /><span className={styles.heroAccent}>gérer ici ?</span></h1>
        <p>Vous possédez plusieurs entités — chacune a son propre dossier Founding Partner (documents, LOI, Accord).</p>
        <div className={styles.publicActions} style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          {onboardings.map((o) => {
            const cfg = STATUS_CONFIG[o.status] || STATUS_CONFIG.brouillon;
            return (
              <button
                key={o._id}
                className={styles.btnPrimary}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left" }}
                onClick={() => onChoose(o.businessId?._id || o.businessId)}
              >
                <span><Ico e="🏢" /> {o.businessId?.companyName || "Entité"}</span>
                <span style={{ fontSize: ".8rem", opacity: 0.85 }}>{cfg.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StartApplicationScreen({ onStart, starting, finInscriptions }) {
  const navigate = useNavigate();
  const fin = finInscriptions ? new Date(finInscriptions).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : null;
  return (
    <div className={styles.publicHero}>
      <div className={styles.publicHeroContent} style={{ maxWidth: 880 }}>
        <div className={styles.heroLabel}>VIT AUTO · VOTRE ESPACE PARTENAIRE</div>
        <h1>Comment voulez-vous<br /><span className={styles.heroAccent}>démarrer sur VIT AUTO ?</span></h1>
        <div className={styles.choixOffre}>
          <section className={styles.choixCarte} aria-labelledby="choix-offre">
            <h2 id="choix-offre">Offre Partenaire</h2>
            <ul>
              <li><strong>L'Espace Pro offert pendant 12 mois</strong> : tous les outils de votre métier, statistiques, équipe, support prioritaire.</li>
              <li><strong>Commission réduite</strong> sur vos transactions.</li>
              <li>Badge « Partenaire Fondateur » et accompagnement au démarrage.</li>
              <li>Sans frais, sans engagement : signature en ligne.{fin ? ` Inscriptions ouvertes jusqu'au ${fin}.` : ""}</li>
            </ul>
            <button className={styles.btnPrimary} onClick={onStart} disabled={starting}>
              {starting ? "Démarrage…" : "Rejoindre l'Offre Partenaire →"}
            </button>
          </section>
          <section className={styles.choixCarte} aria-labelledby="choix-gratuit">
            <h2 id="choix-gratuit">Espace Gratuit</h2>
            <ul>
              <li>Publiez vos premières annonces (jusqu'à 5) et recevez vos réservations.</li>
              <li>Messagerie, vitrine publique, contrat standard, suivi de vos revenus.</li>
              <li>Commission de l'Espace Gratuit ; outils Pro sur abonnement.</li>
              <li>Vous pourrez rejoindre l'offre plus tard, tant qu'elle est ouverte.</li>
            </ul>
            <button className={styles.btnSecondary} onClick={() => navigate("/vendor/dashboard")}>
              Continuer gratuitement
            </button>
          </section>
        </div>
        <p className={styles.choixNote}><Link to="/plans">Comparer Gratuit, Pro et Premium</Link></p>
      </div>
    </div>
  );
}

function PublicHero() {
  const navigate = useNavigate();
  return (
    <div className={styles.publicPage}>
      {/* ── Hero ── */}
      <div className={styles.publicHero}>
        <div className={styles.publicHeroContent}>
          <div className={styles.heroLabel}>VIT AUTO · PROGRAMME PARTENAIRE FONDATEUR</div>
          <h1>Rejoignez le programme<br /><span className={styles.heroAccent}>Partenaire Fondateur VIT AUTO</span></h1>
          <p>L'Espace Pro offert pendant 12 mois et une commission réduite, avec le badge « Partenaire Fondateur » et l'accompagnement au démarrage. Facultatif : vous pouvez aussi démarrer gratuitement.</p>
          <div className={styles.heroStats}>
            <div className={styles.heroStat}><span>12 mois</span><small>Offerts</small></div>
            <div className={styles.heroStatDivider} />
            <div className={styles.heroStat}><span>0</span><small>Frais d'inscription</small></div>
            <div className={styles.heroStatDivider} />
            <div className={styles.heroStat}><span>7j/7</span><small>Accompagnement</small></div>
          </div>
          <div className={styles.publicActions}>
            <button className={styles.btnPrimary} onClick={() => navigate("/register?role=partenaire&redirect=/partner-onboarding")}>
              Devenir partenaire →
            </button>
            <button className={styles.btnSecondary} onClick={() => navigate("/login?redirect=/partner-onboarding")}>
              Se connecter
            </button>
          </div>
        </div>
      </div>

      {/* ── Why Join ── */}
      <section className={styles.publicSection}>
        <h2 className={styles.publicSectionTitle}>Pourquoi nous rejoindre ?</h2>
        <div className={styles.whyGrid}>
          {WHY_JOIN.map((w) => (
            <div key={w.title} className={styles.whyCard}>
              <div className={styles.whyIcon}><Ico e={w.icon} /></div>
              <h3>{w.title}</h3>
              <p>{w.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How It Works ── */}
      <section className={`${styles.publicSection} ${styles.publicSectionAlt}`}>
        <h2 className={styles.publicSectionTitle}>Comment ça marche</h2>
        <div className={styles.stepsRow}>
          {HOW_IT_WORKS.map((s, i) => (
            <div key={s.n} className={styles.stepItemPublic}>
              <div className={styles.stepNum}>{s.n}</div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              {i < HOW_IT_WORKS.length - 1 && <div className={styles.stepArrow}>→</div>}
            </div>
          ))}
        </div>
      </section>

      {/* ── Legal Documents ── */}
      <section className={styles.publicSection}>
        <h2 className={styles.publicSectionTitle}>Documents juridiques</h2>
        <p className={styles.publicSectionSubtitle}>
          Lisez les documents qui encadrent la relation Partenaire Fondateur avant de
          vous engager.
        </p>
        <div className={styles.legalLinks}>
          <Link to="/founding-partner-legal?tab=loi" className={styles.legalLinkCard}><Ico e="📄" /> Lettre d'intention</Link>
          <Link to="/founding-partner-legal?tab=agreement" className={styles.legalLinkCard}><Ico e="🤝" /> Accord Partenaire Fondateur</Link>
          <Link to="/founding-partner-legal?tab=policy" className={styles.legalLinkCard}><Ico e="🛡" /> Politique de vérification des partenaires</Link>
        </div>
      </section>

      {/* ── Apply Now ── */}
      <section className={`${styles.publicSection} ${styles.applySection}`}>
        <h2 className={styles.publicSectionTitle}>Prêt à nous rejoindre ?</h2>
        <p className={styles.publicSectionSubtitle}>L'Espace Pro offert 12 mois et la commission réduite — sans obligation.</p>
        <div className={styles.publicActions}>
          <button className={styles.btnPrimary} onClick={() => navigate("/register?role=partenaire&redirect=/partner-onboarding")}>
            Devenir partenaire →
          </button>
        </div>
      </section>
    </div>
  );
}

// ── Écran affiché quand le programme est complet, ou en cas d'erreur de chargement ──
function OnboardingErrorScreen({ message, connecte = false }) {
  // Offre terminée (date de fin ou interrupteur) : jamais une impasse — le
  // partenaire continue gratuitement ou s'abonne à l'Espace Pro.
  return (
    <div className={styles.publicHero}>
      <div className={styles.publicHeroContent}>
        <div className={styles.heroLabel}>VIT AUTO · OFFRE PARTENAIRE</div>
        <h1>{message ? "L'Offre Partenaire est terminée" : "Offre terminée"}</h1>
        <p>{message || "L'Offre Partenaire n'est plus proposée."}</p>
        <div className={styles.publicActions}>
          <Link className={styles.btnPrimary} to={connecte ? "/vendor/dashboard" : "/register?role=partenaire"}>
            {connecte ? "Accéder à mon espace partenaire" : "Devenir partenaire"}
          </Link>
          <Link className={styles.btnSecondary} to="/plans">Voir l'Espace Pro</Link>
        </div>
        <p style={{ marginTop: "1rem", fontSize: ".9rem", opacity: .8 }}>
          Contactez VIT AUTO à <strong>contact@vit-auto.com</strong> si le problème persiste.
        </p>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// COMPOSANTS UTILITAIRES
// ════════════════════════════════════════════════════════════════════════════════
function Field({ label, value, onChange, type = "text", placeholder, ...rest }) {
  return (
    <div className={styles.field}>
      <label>{label}</label>
      <input type={type} value={value || ""} onChange={onChange} placeholder={placeholder} {...rest} />
    </div>
  );
}

function FieldFull({ label, value, onChange, placeholder }) {
  return (
    <div className={`${styles.field} ${styles.fieldFull}`}>
      <label>{label}</label>
      <input value={value || ""} onChange={onChange} placeholder={placeholder} />
    </div>
  );
}

function CheckRow({ label, value, onEdit, okText = null }) {
  const ok = !!value;
  return (
    <div className={styles.checkRow}>
      <span className={ok ? styles.checkOk : styles.checkMissing}>
        {ok ? "✅" : "⬜"}
      </span>
      <span className={styles.checkLabel}>{label}</span>
      <span className={styles.checkValue}>
        {ok ? (okText || (typeof value === "string" ? value.slice(0, 40) : "✓")) : "—"}
      </span>
      <button className={styles.checkEdit} onClick={onEdit}>Modifier</button>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div style={{ display:"flex", alignItems:"center", justifyContent:"center", minHeight:"60vh" }}>
      <div style={{ textAlign:"center", color:"#64748b" }}>
        <div style={{ fontSize:"2rem", marginBottom:"1rem" }}><Ico e="⏳" /></div>
        <p>Chargement de votre dossier…</p>
      </div>
    </div>
  );
}
