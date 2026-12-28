import Ico from "../components/Icone/Ico";
import { Check } from "lucide-react";
import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams, Navigate, Link } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource, CameraDirection } from "@capacitor/camera";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import EtapesInscription from "../components/EtapesInscription/EtapesInscription";
import { useOffrePartenaire } from "../hooks/useOffrePartenaire";
import { api } from "../utils/apiClient";
import { hashDocument } from "../utils/kycEngine.js";
import { extractDocumentOcr, checkDocumentQuality, languesOcrPour } from "../utils/ocrEngine.js";
import { checkSelfieQuality } from "../utils/selfie.js";
import { validateExpiryDate } from "../utils/idValidation.js";
import { LICENSE_CATEGORIES, LICENSE_CATEGORY_LABELS, INTERNATIONAL_LICENSE_CODE, INTERNATIONAL_LICENSE_LABEL } from "../constants/licenseCategories";
import { WORLD_COUNTRIES } from "../data/worldCountries";
import { libelleOu, localeDe } from "../utils/localeLangue";
import styles from "./KYC.module.css";

const DOC_TYPES = [
  { value: "cni",          icon: "🪪", label: "Carte Nationale d'Identité" },
  { value: "passport",     icon: "📘", label: "Passeport" },
  { value: "permis",       icon: "🚗", label: "Permis de conduire" },
  { value: "carte_sejour", icon: "📋", label: "Titre de séjour" },
];

/* ── 4 étapes de base ; une 5e (permis de conduire) est ajoutée dynamiquement
   pour l'activité chauffeur — voir isDriverFlow plus bas. ────────────────── */
const BASE_STEPS = [
  { id: 1, label: "Contacts",  icon: "📧" },
  { id: 2, label: "Document",  icon: "📄" },
  { id: 3, label: "Selfie",    icon: "🤳" },
  { id: 4, label: "Résultat",  icon: "🛡️" },
];
const DRIVER_STEP = { id: 5, label: "Permis",  icon: "🚘" };

const KYC_STATUS = {
  VERIFIE:               { color: "#059669", bg: "#d1fae5", border: "#6ee7b7", emoji: "✅", label: "IDENTITÉ VÉRIFIÉE" },
  EN_ATTENTE:            { color: "#d97706", bg: "#fef3c7", border: "#fcd34d", emoji: "⏳", label: "EN ATTENTE D'EXAMEN" },
  A_REVOIR_MANUELLEMENT: { color: "#2563eb", bg: "#dbeafe", border: "#93c5fd", emoji: "🔍", label: "EXAMEN EN COURS" },
  REFUSE:                { color: "#dc2626", bg: "#fee2e2", border: "#fca5a5", emoji: "❌", label: "DOSSIER REFUSÉ" },
};

export default function KYC() {
  const { user, token, updateUser } = useAuth();
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Partenaire (2026-12-01) : sans returnTo, il était renvoyé vers /dashboard —
  // le tableau de bord CLIENT. Il reprend désormais son propre parcours : le
  // portail d'intégration s'il en venait (?next=partner-onboarding, posé à
  // l'inscription), sinon son espace partenaire.
  const estPartenaire = user?.role === "partenaire";
  const versPortail = estPartenaire && searchParams.get("next") === "partner-onboarding";
  // Adresse interne seulement (jamais « //site » ni « https:// ») : returnTo vient de l'URL.
  const returnParam = searchParams.get("returnTo");
  const returnSur = returnParam && returnParam.startsWith("/") && !returnParam.startsWith("//") ? returnParam : null;
  const returnTo = returnSur || (estPartenaire ? (versPortail ? "/partner-onboarding" : "/vendor/dashboard") : "/dashboard");
  // Étape 3 de l'inscription partenaire (23/12/2026) : compte → contact → identité.
  const parcoursInscription = estPartenaire && searchParams.get("parcours") === "inscription";
  // Activité chauffeur (choisie à l'inscription — voir Register.jsx/authController.js)
  // OU redirection explicite ?next=driver-docs (voir src/utils/partnerRequirements.js) :
  // dans les deux cas, une 5e étape "Permis de conduire" s'ajoute, obligatoire
  // avant de pouvoir publier un profil chauffeur (voir driverController.js missingDriverDocs).
  //
  // Bug réel confirmé (base réelle Atlas, 2026-08-02) : ce paramètre d'URL est
  // transitoire — quand l'identité nécessite une revue manuelle admin (le cas
  // courant, pas l'auto-approbation instantanée), le partenaire quitte cette
  // page en attente puis revient PLUS TARD (notification "Identité vérifiée"
  // qui pointe vers /profile, pas vers cette URL avec le paramètre). isDriverFlow
  // redevenait alors faux pour tout partenaire dont l'activité principale
  // n'est pas "chauffeur" — l'étape 5 ne réapparaissait jamais, bloquant la
  // création du profil chauffeur indéfiniment malgré une identité désormais
  // vérifiée (confirmé : plusieurs comptes avec identity.status=verified mais
  // driverLicenseOcr jamais rempli). Flag localStorage posé au moment de la
  // redirection initiale (VendorSubmit.jsx) et lu ici en plus du paramètre
  // d'URL, pour survivre à l'aller-retour KYC admin.
  // Bug réel corrigé (audit régression) : cette clé n'était pas scopée par
  // compte — sur un poste partagé, un utilisateur B qui se connecte après
  // qu'un utilisateur A a entamé (puis abandonné) une publication chauffeur
  // héritait du flag de A. Scopée sur user.id, à l'identique de VendorSubmit.jsx.
  const driverIntentUserId = user?.id || user?._id;
  const driverIntent = (() => {
    if (!driverIntentUserId) return false;
    try { return localStorage.getItem(`vit_driver_intent_${driverIntentUserId}`) === "1"; } catch { return false; }
  })();
  const isDriverFlow = user?.activity === "chauffeur" || searchParams.get("next") === "driver-docs" || driverIntent;
  const STEPS = isDriverFlow ? [...BASE_STEPS, DRIVER_STEP] : BASE_STEPS;

  const [step, setStep] = useState(1);

  /* ── STEP 1 ─────────────────────────────────────────────────────────── */
  const [emailVerified,   setEmailVerified]   = useState(user?.emailVerified || false);
  // La vérification téléphone (OTP SMS) a été retirée du parcours KYC : la
  // délivrabilité n'est pas fiable selon les pays (ex. numéros chinois +86,
  // souvent filtrés par l'opérateur local) et bloquait certains utilisateurs
  // à l'étape 1 sans aucune échappatoire. Seul l'email fait foi désormais ;
  // phoneVerified reste lu/affiché (donnée existante du compte) mais ne
  // conditionne plus rien ici.
  const [phoneVerified,   setPhoneVerified]   = useState(user?.phoneVerified || false);
  const [emailResent,     setEmailResent]     = useState(false);
  const [emailError,      setEmailError]      = useState("");
  // Tant que la délivrabilité en production n'est pas fiable,
  // la vérification email ne doit pas non plus bloquer le KYC (voir
  // emailVerificationRequired dans la réponse de /api/kyc/status).
  const [emailVerifRequired, setEmailVerifRequired] = useState(true);
  // Un compte n'a qu'un seul moyen de contact (email OU téléphone — voir Register.jsx) :
  // on ne doit exiger/afficher que la vérification du canal réellement associé au compte.
  const [hasEmail, setHasEmail] = useState(!!user?.email);
  const [hasPhone, setHasPhone] = useState(!!user?.phone);

  /* ── STEP 2 — Document + OCR ─────────────────────────────────────────── */
  const [docType,         setDocType]         = useState("cni");
  const [docFrontUrl,     setDocFrontUrl]     = useState(null);
  const [docBackUrl,      setDocBackUrl]      = useState(null);
  const [docHash,         setDocHash]         = useState(null);
  const [docBackHash,     setDocBackHash]     = useState(null);
  const [docBackOk,       setDocBackOk]       = useState(false); // verso CNI
  const [docQuality,      setDocQuality]      = useState(null);
  const [docQualityError, setDocQualityError] = useState("");
  const [ocrRunning,      setOcrRunning]      = useState(false);
  const [ocrProgress,     setOcrProgress]     = useState(0);
  const [ocrData,         setOcrData]         = useState(null);
  const [ocrError,        setOcrError]        = useState("");
  const [docImageOk,      setDocImageOk]      = useState(false);
  const [expiryValid,     setExpiryValid]     = useState({ ok: null, message: "" });
  const frontRef = useRef(null);
  const backRef  = useRef(null);

  /* ── STEP 3 — Selfie ─────────────────────────────────────────────────── */
  const [selfieUrl,        setSelfieUrl]        = useState(null);
  const [selfieOk,         setSelfieOk]         = useState(false);
  const [selfieError,      setSelfieError]      = useState("");
  const [cameraActive,     setCameraActive]     = useState(false);
  const [cameraError,      setCameraError]      = useState("");
  const [videoReady,       setVideoReady]       = useState(false);
  const videoRef  = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  /* ── STEP 4 — Soumission ─────────────────────────────────────────────── */
  const [submitting,  setSubmitting]  = useState(false);
  const [submitted,   setSubmitted]   = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [kycResult,   setKycResult]   = useState(null);

  /* ── STEP 5 — Permis de conduire (chauffeur uniquement) ───────────────── */
  const [existingLicense,    setExistingLicense]    = useState(null); // driverLicenseOcr déjà en base (voir /api/kyc/status)
  const [licenseFrontUrl,    setLicenseFrontUrl]    = useState(null);
  const [licenseBackUrl,     setLicenseBackUrl]     = useState(null);
  const [licenseOcrData,     setLicenseOcrData]     = useState(null);
  const [licenseNumber,      setLicenseNumber]      = useState("");
  // Sélection multiple plutôt qu'un champ texte libre — un permis réel
  // combine souvent plusieurs catégories (voir constants/licenseCategories.js,
  // même liste que Driver.permisCategorie côté profil chauffeur pro).
  const [licenseCategories,  setLicenseCategories]  = useState([]);
  // Pays de délivrance saisi manuellement — jusqu'ici uniquement déduit de
  // l'OCR (licenseOcrData.issuingCountry) sans aucun moyen de le corriger ou
  // de le renseigner si l'OCR n'y arrive pas. "International" = Permis de
  // Conduire International (Convention de Vienne 1968), pas rattaché à un
  // pays précis. Pré-rempli depuis l'OCR dès qu'il aboutit (voir useEffect
  // plus bas), reste modifiable par l'utilisateur.
  const [licenseIssuingCountry, setLicenseIssuingCountry] = useState("");
  const [licenseSubmitting,  setLicenseSubmitting]  = useState(false);
  const [licenseSubmitted,   setLicenseSubmitted]   = useState(false);
  const [licenseError,       setLicenseError]       = useState("");
  const licenseFrontRef = useRef(null);
  const licenseBackRef  = useRef(null);
  const licenseAlreadyVerified = !!(existingLicense?.licenseNumber && !existingLicense?.isExpired);

  // Adhésion en ligne (23/12/2026) : l'offre est proposée à un partenaire
  // vérifié qui n'est pas déjà fondateur, tant qu'elle est ouverte.
  const offre = useOffrePartenaire();

  // Modèles OCR chargés à la première analyse, pour la seule langue du pays du
  // compte (voir ocrEngine.languesOcrPour) — plus rien à l'ouverture de la page.
  const languesOcr = languesOcrPour(user?.country);

  useEffect(() => {
    if (!token) return;
    api.get("/api/kyc/status")
      .then((d) => {
        if (!d) return;
        setEmailVerified(d.emailVerified);
        setPhoneVerified(d.phoneVerified);
        if (typeof d.emailVerificationRequired === "boolean") setEmailVerifRequired(d.emailVerificationRequired);
        if (typeof d.hasEmail === "boolean") setHasEmail(d.hasEmail);
        if (typeof d.hasPhone === "boolean") setHasPhone(d.hasPhone);
        if (d.driverLicenseOcr) setExistingLicense(d.driverLicenseOcr);
        // Un compte VERIFIE sans date de soumission existe (partenaire approuvé
        // par le programme Founding, partnerOnboardingController) : il voit son
        // résultat, jamais un formulaire à refaire.
        if (d.kycStatus && d.kycStatus !== "EN_ATTENTE" && (d.kycSubmittedAt || d.kycStatus === "VERIFIE")) {
          setKycResult(d); setSubmitted(true); setStep(4);
        }
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => () => {
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
  }, []);

  /* ════════ STEP 1 ════════════════════════════════════════════════════════ */
  const handleResendEmail = async () => {
    setEmailError(""); setEmailResent(false);
    try {
      await api.post("/api/auth/resend-verification", { email: user?.email });
      setEmailResent(true);
    } catch (err) { setEmailError(err.message || t("kyc.e.envoi")); }
  };

  /* ════════ STEP 2 — Document + OCR ══════════════════════════════════════ */
  const resetDocument = useCallback(() => {
    setDocFrontUrl(null); setDocBackUrl(null); setDocHash(null); setDocBackHash(null);
    setDocBackOk(false);
    setDocImageOk(false); setOcrData(null); setOcrError("");
    setDocQualityError(""); setDocQuality(null); setOcrProgress(0);
    setExpiryValid({ ok: null, message: "" });
  }, []);

  const processDocumentImageUrl = useCallback(async (url, side) => {
    if (side === "back") {
      setDocBackUrl(url);
      const bh = await hashDocument(url);
      setDocBackHash(bh);
      // Contrôle qualité du verso aussi
      const bq = await checkDocumentQuality(url);
      setDocBackOk(bq.ok);
      return;
    }
    // Recto
    setDocFrontUrl(url); setDocImageOk(false); setOcrData(null);
    setOcrError(""); setDocQualityError(""); setDocQuality(null);

    const quality = await checkDocumentQuality(url);
    setDocQuality(quality);
    if (!quality.ok) { setDocQualityError(quality.message); return; }

    const h = await hashDocument(url);
    setDocHash(h);

    // Lancer OCR — montrer la barre immédiatement
    setOcrRunning(true);
    setOcrProgress(5);
    try {
      const extracted = await extractDocumentOcr(url, docType, (p) => setOcrProgress(Math.max(5, p)), languesOcr);
      if (!extracted.success || extracted.ocrConfidence < 20) {
        // OCR trop faible → accepter quand même mais signaler
        setOcrData({
          ...extracted,
          ocrConfidence: extracted.ocrConfidence || 0,
          _lowQuality: true,
        });
        setDocImageOk(true);
        return;
      }
      if (extracted.expiryDate) {
        const ev = validateExpiryDate(extracted.expiryDate);
        setExpiryValid(ev);
        if (ev.expired) { setOcrError(ev.message); return; }
      }
      setOcrData(extracted);
      setDocImageOk(true);
    } catch {
      setOcrError(t("kyc.e.ocr"));
    } finally {
      setOcrRunning(false);
      setOcrProgress(100);
    }
  }, [docType, languesOcr, t]);

  const processDocumentImage = useCallback(async (file, side) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) { setDocQualityError(t("kyc.e.format")); return; }
    if (file.size > 15 * 1024 * 1024) { setDocQualityError(t("kyc.e.lourd")); return; }

    const reader = new FileReader();
    reader.onload = (e) => processDocumentImageUrl(e.target.result, side);
    reader.readAsDataURL(file);
  }, [processDocumentImageUrl, t]);

  // Capture native (iOS/Android) — ouvre directement l'appareil photo/galerie
  // du système au lieu du sélecteur de fichier web (décision produit validée :
  // UI caméra native plutôt que reproduire l'écran web).
  const captureDocumentNative = useCallback(async (side) => {
    try {
      const photo = await Camera.getPhoto({
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
        quality: 90,
      });
      if (photo.dataUrl) await processDocumentImageUrl(photo.dataUrl, side);
    } catch { /* utilisateur a annulé */ }
  }, [processDocumentImageUrl]);

  /* ════════ STEP 3 — Selfie ═══════════════════════════════════════════════ */
  const handleStopCamera = useCallback(() => {
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (videoRef.current) { videoRef.current.srcObject = null; }
    setCameraActive(false); setVideoReady(false);
  }, []);

  // Aucune analyse du visage (CNDP, 2026-10-09) : le selfie est une photo que
  // l'équipe compare elle-même à la pièce d'identité.
  const processSelfie = useCallback(async (url) => {
    setSelfieError(""); setSelfieOk(false);
    const quality = await checkSelfieQuality(url);
    if (!quality.ok) { setSelfieError(quality.message); return; }
    setSelfieUrl(url); setSelfieOk(true);
  }, []);

  const handleStartCamera = useCallback(async () => {
    setCameraError(""); setCameraActive(true); setVideoReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => { videoRef.current.play().catch(() => {}); setVideoReady(true); };
        videoRef.current.oncanplay = () => setVideoReady(true);
      }
    } catch (err) {
      setCameraError(
        err.name === "NotAllowedError" ? t("kyc.e.cameraRefusee")
          : err.name === "NotFoundError" ? t("kyc.e.aucuneCamera")
          : t("kyc.e.camera")
      );
      setCameraActive(false);
    }
  }, [t]);

  const handleCaptureSelfie = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    if (video.readyState < 2 || video.videoWidth === 0) { setSelfieError(t("kyc.e.pasPrete")); return; }
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    const url = canvas.toDataURL("image/jpeg", 0.92);
    handleStopCamera();
    await processSelfie(url);
  }, [handleStopCamera, processSelfie, t]);

  const handleSelfieUpload = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => await processSelfie(ev.target.result);
    reader.readAsDataURL(file);
  }, [processSelfie]);

  // Selfie natif (iOS/Android) — appareil photo frontal natif ou galerie,
  // remplace le flux getUserMedia + cadre ovale custom (natif uniquement).
  const handleNativeSelfie = useCallback(async (source) => {
    setSelfieError("");
    try {
      const photo = await Camera.getPhoto({
        resultType: CameraResultType.DataUrl,
        source: source === "gallery" ? CameraSource.Photos : CameraSource.Camera,
        direction: CameraDirection.Front,
        quality: 90,
      });
      if (photo.dataUrl) await processSelfie(photo.dataUrl);
    } catch { /* utilisateur a annulé */ }
  }, [processSelfie]);

  /* ════════ STEP 4 — Soumission ═══════════════════════════════════════════ */
  const handleSubmitKyc = async () => {
    if (submitting) return;
    setSubmitting(true); setSubmitError("");
    try {
      const data = await api.post("/api/kyc/submit", {
        ocrData:        ocrData || {},
        documentType:   docType,
        frontImageHash: docHash,
        backImageHash:  docBackHash,
        selfieUploaded: selfieOk,
        emailVerified,
        phoneVerified,
        frontImageData: docFrontUrl || null,
        backImageData:  docBackUrl  || null,
        selfieData:     selfieUrl   || null,
      });
      setKycResult(data);
      setSubmitted(true);
      updateUser({
        kycStatus:         data.kycStatus,
        kycScore:          data.kycScore,
        kycBadge:          data.kycBadge,
        documentsVerified: data.kycStatus === "VERIFIE",
      });
    } catch (err) { setSubmitError(err.message || t("kyc.e.connexion")); }
    finally { setSubmitting(false); }
  };

  /* ════════ STEP 5 — Permis de conduire ═══════════════════════════════════ */
  // OCR appliqué au permis (documentType="permis", même moteur que l'étape 2)
  // à titre de pré-remplissage uniquement — le numéro reste modifiable et
  // obligatoire à la saisie manuelle : un OCR raté ne doit jamais empêcher un
  // chauffeur de soumettre son permis (contrairement à l'identité, driverController.js
  // missingDriverDocs exige un licenseNumber non vide pour publier).
  const processLicenseImageUrl = useCallback(async (url, side) => {
    setLicenseError("");
    if (side === "back") { setLicenseBackUrl(url); return; }
    setLicenseFrontUrl(url);
    try {
      const extracted = await extractDocumentOcr(url, "permis", () => {}, languesOcr);
      setLicenseOcrData(extracted);
      if (extracted?.documentNumber && !licenseNumber) setLicenseNumber(extracted.documentNumber);
      if (extracted?.issuingCountry && !licenseIssuingCountry) setLicenseIssuingCountry(extracted.issuingCountry);
    } catch { /* non bloquant, voir commentaire ci-dessus */ }
  }, [licenseNumber, licenseIssuingCountry, languesOcr]);

  const processLicenseImage = useCallback(async (file, side) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) { setLicenseError(t("kyc.e.format")); return; }
    if (file.size > 15 * 1024 * 1024) { setLicenseError(t("kyc.e.lourd")); return; }
    const reader = new FileReader();
    reader.onload = (e) => processLicenseImageUrl(e.target.result, side);
    reader.readAsDataURL(file);
  }, [processLicenseImageUrl, t]);

  const captureLicenseNative = useCallback(async (side) => {
    try {
      const photo = await Camera.getPhoto({ resultType: CameraResultType.DataUrl, source: CameraSource.Prompt, quality: 90 });
      if (photo.dataUrl) await processLicenseImageUrl(photo.dataUrl, side);
    } catch { /* utilisateur a annulé */ }
  }, [processLicenseImageUrl]);

  const handleSubmitLicense = async () => {
    if (!licenseFrontUrl || !licenseBackUrl) { setLicenseError(t("kyc.e.rectoVerso")); return; }
    if (!licenseNumber.trim()) { setLicenseError(t("kyc.e.numero")); return; }
    setLicenseSubmitting(true); setLicenseError("");
    try {
      const frontHash = await hashDocument(licenseFrontUrl);
      await api.post("/api/kyc/submit-driver-license", {
        licenseOcrData: {
          licenseNumber:  licenseNumber.trim(),
          expiryDate:     licenseOcrData?.expiryDate || null,
          // Le choix manuel prime toujours sur la détection OCR — voir
          // licenseIssuingCountry ci-dessus (pré-rempli par l'OCR mais
          // modifiable, notamment pour choisir "International").
          issuingCountry: licenseIssuingCountry || licenseOcrData?.issuingCountry || null,
          categories:     licenseCategories.length ? licenseCategories.join(", ") : null,
          rawOcrText:     licenseOcrData?.rawOcrText || null,
        },
        licenseImageHash: frontHash,
        frontImageData: licenseFrontUrl,
        backImageData:  licenseBackUrl,
      });
      setLicenseSubmitted(true);
      try { localStorage.removeItem(`vit_driver_intent_${driverIntentUserId}`); } catch { /* ignore */ }
    } catch (err) {
      setLicenseError(err.message || t("kyc.e.permis"));
    } finally {
      setLicenseSubmitting(false);
    }
  };

  // Guards APRÈS tous les hooks (règle React) — redirige vers login si non connecté
  if (!token) {
    const kycSearch = returnTo !== "/dashboard" ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
    return <Navigate to="/login" state={{ from: { pathname: "/kyc", search: kycSearch } }} replace />;
  }

  if (!user) {
    return (
      <div className={styles.page}>
        <div className={styles.gateBox}>
          <div className={styles.gateIcon}><Ico e="🔐" /></div>
          <h2>{t("kyc.g.titre")}</h2>
          <p>{t("kyc.g.texte")}</p>
          <button className={styles.primaryBtn} onClick={() => navigate("/login")}>{t("kyc.g.connecter")}</button>
        </div>
      </div>
    );
  }

  const cleStatut  = KYC_STATUS[kycResult?.kycStatus] ? kycResult.kycStatus : "EN_ATTENTE";
  const statusCfg  = { ...KYC_STATUS[cleStatut], label: libelleOu(t, `kyc.statut.${cleStatut}`, KYC_STATUS[cleStatut].label) };
  // Verso obligatoire pour CNI, permis et carte de séjour
  const versoRequired = ["cni", "permis", "carte_sejour"].includes(docType);
  const canGoStep3 = docImageOk && (!versoRequired || docBackOk);
  const canSubmit  = selfieOk;
  // La vérification téléphone n'est plus requise (email uniquement, voir
  // section "Téléphone" plus haut) — exclue du décompte pour que le dossier
  // puisse honnêtement atteindre 100% sans elle.
  const TOTAL_STEPS = 3;
  // Dossier déjà tranché (VERIFIE) : progression pleine — et non « 1/3 » parce
  // que document et selfie n'ont pas été refaits dans cette visite.
  const dejaVerifie = submitted && kycResult?.kycStatus === "VERIFIE";
  const completedCount = dejaVerifie ? TOTAL_STEPS : [emailVerified, docImageOk, selfieOk].filter(Boolean).length;

  return (
    <div className={styles.page}>

      {parcoursInscription && (
        <div className={styles.parcoursInscription}>
          <EtapesInscription etape={3} />
          <p>{t("reg.identiteAvantPublier")} <Link to={returnTo}>{t("reg.plusTard")}</Link></p>
        </div>
      )}

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <div className={styles.hero}>
        <div>
          <h1 className={styles.heroTitle}>{t("kyc.h.titre")}</h1>
          <p className={styles.heroSub}>{dejaVerifie
            ? (estPartenaire ? t("kyc.h.verifiePartenaire") : t("kyc.h.verifieClient"))
            : user?.role === "partenaire"
              ? t("kyc.h.partenaire")
              : t("kyc.h.client")}</p>
        </div>
        <div className={styles.heroProgress}>
          <svg viewBox="0 0 44 44" className={styles.heroProgressCircle}>
            <circle cx="22" cy="22" r="18" fill="none" stroke="#e2e8f0" strokeWidth="4"/>
            <circle cx="22" cy="22" r="18" fill="none" stroke="#1e3a6e" strokeWidth="4"
              strokeDasharray={`${(completedCount / TOTAL_STEPS) * 113} 113`}
              strokeLinecap="round" transform="rotate(-90 22 22)"/>
          </svg>
          <div className={styles.heroProgressText}>
            <span className={styles.heroProgressNum}>{completedCount}</span>
            <span className={styles.heroProgressMax}>/{TOTAL_STEPS}</span>
          </div>
          {/* Légende (2026-12-01) : l'anneau compte les 3 éléments à fournir
              (e-mail, pièce, selfie), la barre affiche 4 étapes dont
              « Résultat » — sans légende, « 1/3 » semblait faux. */}
          <span className={styles.heroProgressLegende}>{t("kyc.h.fournis")}</span>
        </div>
      </div>

      {/* ── Barre d'étapes ────────────────────────────────────────────── */}
      <div className={styles.stepsBar}>
        {STEPS.map((s, i) => (
          <div key={s.id} className={styles.stepWrapper}>
            <div
              className={[styles.stepDot, step === s.id ? styles.stepDotActive : "", step > s.id ? styles.stepDotDone : ""].filter(Boolean).join(" ")}
              onClick={() => step > s.id && setStep(s.id)}
              role={step > s.id ? "button" : undefined}
            >
              <div className={styles.stepDotCircle}>{step > s.id ? <Check size={18} aria-hidden="true" /> : <Ico e={s.icon} />}</div>
              <span className={styles.stepDotLabel}>{libelleOu(t, `kyc.etape.${s.id}`, s.label)}</span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={[styles.stepLine, step > s.id ? styles.stepLineDone : ""].filter(Boolean).join(" ")} />
            )}
          </div>
        ))}
      </div>

      {/* ══ ÉTAPE 1 — EMAIL + TÉLÉPHONE ════════════════════════════════ */}
      {step === 1 && (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardHeaderIcon}><Ico e="📧" /></span>
            <div>
              <h2 className={styles.cardTitle}>{t("kyc.s1.titre")}</h2>
              <p className={styles.cardDesc}>{t("kyc.s1.desc")}</p>
            </div>
          </div>

          {/* Email — uniquement pour les comptes inscrits par email */}
          {hasEmail && (
            <div className={styles.verifySection}>
              <div className={styles.verifyRow}>
                <div className={[styles.verifyDot, emailVerified ? styles.verifyDotOk : styles.verifyDotPending].join(" ")} />
                <div className={styles.verifyInfo}>
                  <span className={styles.verifyLabel}>{t("kyc.s1.email")}</span>
                  <span className={styles.verifyValue}>{user.email}</span>
                </div>
                {emailVerified
                  ? <span className={styles.badgeOk}>✓ {t("kyc.s1.verifie")}</span>
                  : emailVerifRequired
                    ? <span className={styles.badgePending}>{t("kyc.s1.nonConfirme")}</span>
                    : <span className={styles.badgePending}>{t("kyc.s1.facultatif")}</span>}
              </div>
              {!emailVerified && (
                <div className={styles.verifyAction}>
                  {!emailResent
                    ? <button className={styles.actionBtn} onClick={handleResendEmail}><Ico e="📨" /> {t("kyc.s1.renvoyer")}</button>
                    : <div className={styles.infoBox}><strong>{t("kyc.s1.envoye")}</strong><p>{t("kyc.s1.cliquez")} <em>{user.email}</em>{t("kyc.s1.cliquezSuite")}</p></div>
                  }
                  {emailError && <p className={styles.errorMsg}>{emailError}</p>}
                  {!emailVerifRequired && (
                    <p style={{ marginTop: 8, fontSize: "0.82rem", color: "#94a3b8" }}>
                      {t("kyc.s1.momentane")}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Téléphone — informatif uniquement. Sur demande explicite, le KYC ne
              conditionne plus rien à une confirmation par SMS (délivrabilité
              peu fiable selon les pays, ex. numéros chinois filtrés par
              l'opérateur local) : seul l'email fait foi pour cette étape. */}
          {hasPhone && (
            <div className={styles.verifySection}>
              <div className={styles.verifyRow}>
                <div className={styles.verifyDot} />
                <div className={styles.verifyInfo}>
                  <span className={styles.verifyLabel}>{t("kyc.s1.telephone")}</span>
                  <span className={styles.verifyValue}>{user.phone}</span>
                </div>
                <span className={styles.badgePending}>{t("kyc.s1.nonRequis")}</span>
              </div>
              <div className={styles.infoBox}>
                <p>{t("kyc.s1.sms")}</p>
              </div>
            </div>
          )}

          <div className={styles.cardFooter}>
            <div />
            {/* Seul l'email conditionne la suite — plus d'attente sur une
                confirmation par SMS (voir section Téléphone ci-dessus). */}
            <button className={styles.primaryBtn} onClick={() => setStep(2)}
              disabled={hasEmail && emailVerifRequired && !emailVerified}>
              {(hasEmail && emailVerifRequired && !emailVerified) ? t("kyc.s1.completez") : t("kyc.continuer")}
            </button>
          </div>
          {(hasEmail && emailVerifRequired && !emailVerified) && (
            <p className={styles.gateMsg}>
              {t("kyc.s1.doitEtre")}
            </p>
          )}
        </div>
      )}

      {/* ══ ÉTAPE 2 — DOCUMENT + OCR ════════════════════════════════════ */}
      {step === 2 && (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardHeaderIcon}><Ico e="📄" /></span>
            <div>
              <h2 className={styles.cardTitle}>{t("kyc.s2.titre")}</h2>
              <p className={styles.cardDesc}>{t("kyc.s2.desc")}</p>
            </div>
          </div>

          <div className={styles.kycNotice}>
            <span className={styles.kycNoticeIcon}><Ico e="⚠" /></span>
            <span>{t("kyc.s2.avisA")} <strong>{t("kyc.s2.avisB")}</strong>{t("kyc.s2.avisC")}</span>
          </div>

          {/* Type de document */}
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{t("kyc.s2.type")}</label>
            <div className={styles.docTypeGrid}>
              {DOC_TYPES.map((d) => (
                <button key={d.value} type="button"
                  className={[styles.docTypeBtn, docType === d.value ? styles.docTypeBtnActive : ""].join(" ")}
                  onClick={() => { setDocType(d.value); resetDocument(); }}>
                  <span className={styles.docTypeBtnIcon}><Ico e={d.icon} /></span><span>{libelleOu(t, `kyc.doc.${d.value}`, d.label)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Upload recto */}
          <div className={[styles.uploadBlock, docImageOk ? styles.uploadBlockDone : ""].join(" ")}>
            <div className={styles.uploadBlockHeader}>
              <span><Ico e="📷" /> {t("kyc.s2.recto")}</span>
              {docImageOk && <span className={styles.uploadDoneTag}>✓ {t("kyc.s2.analyse")}</span>}
            </div>
            <p className={styles.uploadHint}>{t("kyc.s2.aide")}</p>

            {!docFrontUrl ? (
              <div className={styles.uploadZone} onClick={() => Capacitor.isNativePlatform() ? captureDocumentNative("front") : frontRef.current?.click()}>
                <div className={styles.uploadZoneInner}>
                  <span className={styles.uploadZoneIcon}><Ico e="📷" /></span>
                  <span className={styles.uploadZoneLabel}>{t("kyc.s2.cliquezRecto")}</span>
                  <span className={styles.uploadZoneSub}>{t("kyc.s2.glisser")}</span>
                </div>
              </div>
            ) : (
              <div className={styles.docPreviewBlock}>
                <img src={docFrontUrl} alt={t("kyc.s2.recto")} className={styles.docPreview} />
                {!ocrRunning && (
                  <button className={styles.retakeBtn} onClick={resetDocument}><Ico e="🔄" /> {t("kyc.s2.changer")}</button>
                )}
              </div>
            )}
            <input ref={frontRef} type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: "none" }}
              onChange={(e) => processDocumentImage(e.target.files?.[0], "front")} />

            {/* Barre OCR — visible immédiatement */}
            {ocrRunning && (
              <div className={styles.ocrProgressBlock}>
                <div className={styles.ocrProgressBar}>
                  <div className={styles.ocrProgressFill} style={{ width: `${ocrProgress}%` }} />
                </div>
                <p className={styles.ocrProgressText}>{t("kyc.s2.lecture", { p: ocrProgress })}</p>
              </div>
            )}

            {docQualityError && <p className={styles.errorMsg}><Ico e="❌" /> {docQualityError}</p>}
            {ocrError        && <p className={styles.errorMsg}><Ico e="❌" /> {ocrError}</p>}
            {docQuality?.ok && !ocrRunning && !ocrError && (
              <p className={styles.successMsg}>✓ {t("kyc.s2.qualite", { s: docQuality.score })}</p>
            )}
          </div>

          {/* Verso — OBLIGATOIRE pour CNI, permis, carte de séjour */}
          {versoRequired && docFrontUrl && docImageOk && (
            <div className={[styles.uploadBlock, docBackOk ? styles.uploadBlockDone : styles.uploadBlockRequired].join(" ")} style={{ marginTop: 12 }}>
              <div className={styles.uploadBlockHeader}>
                <span><Ico e="📷" /> {t("kyc.s2.verso")} — {docType === "cni" ? t("kyc.s2.cni") : docType === "permis" ? t("kyc.doc.permis") : t("kyc.etape.2")} <span className={styles.requiredTag}>{t("kyc.obligatoire")}</span></span>
                {docBackOk && <span className={styles.uploadDoneTag}>✓ {t("kyc.s2.versoOk")}</span>}
              </div>
              <p className={styles.uploadHint}>
                {t("kyc.s2.versoAide")}
              </p>
              {!docBackUrl ? (
                <div className={styles.uploadZone} style={{ borderColor: "#fca5a5", background: "#fff7f7" }} onClick={() => Capacitor.isNativePlatform() ? captureDocumentNative("back") : backRef.current?.click()}>
                  <div className={styles.uploadZoneInner}>
                    <span className={styles.uploadZoneIcon}><Ico e="📷" /></span>
                    <span className={styles.uploadZoneLabel}>{t("kyc.s2.uploaderVerso")}</span>
                    <span className={styles.uploadZoneSub}>{t("kyc.s2.formats")}</span>
                  </div>
                </div>
              ) : (
                <div className={styles.docPreviewBlock}>
                  <img src={docBackUrl} alt={t("kyc.s2.uploaderVerso")} className={styles.docPreview} style={{ maxHeight: 150 }} />
                  <button className={styles.retakeBtn} onClick={() => { setDocBackUrl(null); setDocBackHash(null); setDocBackOk(false); }}>
                    <Ico e="🔄" /> {t("kyc.s2.changerVerso")}
                  </button>
                </div>
              )}
              <input ref={backRef} type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: "none" }}
                onChange={(e) => processDocumentImage(e.target.files?.[0], "back")} />
            </div>
          )}

          {/* Résultats OCR — champs verrouillés */}
          {ocrData && docImageOk && (
            <div className={styles.ocrResultCard}>
              <div className={styles.ocrResultHeader}>
                <span className={styles.ocrResultIcon}>{ocrData._lowQuality ? "⚠️" : "✅"}</span>
                <div className={styles.ocrResultTitles}>
                  <strong>{ocrData._lowQuality ? t("kyc.o.faible") : t("kyc.o.extraites")}</strong>
                  <span className={styles.ocrConfBadge}>{t("kyc.o.confiance", { p: ocrData.ocrConfidence })}</span>
                </div>
                <span className={styles.ocrLockIcon}><Ico e="🔒" /></span>
              </div>

              {/* Afficher seulement les champs réellement extraits */}
              {(ocrData.firstName || ocrData.lastName || ocrData.documentNumber || ocrData.issuingCountry || ocrData.birthDate || ocrData.expiryDate) ? (
                <div className={styles.ocrGrid}>
                  {ocrData.firstName     && <OcrField label={t("kyc.o.prenom")}        value={ocrData.firstName} />}
                  {ocrData.lastName      && <OcrField label={t("kyc.o.nom")}           value={ocrData.lastName} />}
                  {ocrData.birthDate     && <OcrField label={t("kyc.o.naissance")} value={new Date(ocrData.birthDate + "T00:00:00").toLocaleDateString(loc, { day: "2-digit", month: "long", year: "numeric" })} />}
                  {ocrData.gender        && <OcrField label={t("kyc.o.sexe")}          value={ocrData.gender === "M" ? t("kyc.o.masculin") : t("kyc.o.feminin")} />}
                  {ocrData.documentNumber && <OcrField label={t("kyc.o.numero")}   value={ocrData.documentNumber} />}
                  {ocrData.expiryDate    && <OcrField label={t("kyc.o.expiration")}    value={new Date(ocrData.expiryDate + "T00:00:00").toLocaleDateString(loc)} expired={expiryValid.ok === false} />}
                  {ocrData.issuingCountry && <OcrField label={t("kyc.o.paysEmetteur")} value={ocrData.issuingCountry} />}
                </div>
              ) : (
                <p style={{ fontSize: ".85rem", color: "#92400e", margin: "4px 0 0" }}>
                  {t("kyc.o.aucune")}
                </p>
              )}

              {ocrData.ocrConfidence < 55 && !ocrData._lowQuality && (
                <div className={styles.ocrWarnBox}>
                  {t("kyc.o.confianceFaible", { p: ocrData.ocrConfidence })}
                </div>
              )}
            </div>
          )}

          <div className={styles.cardFooter}>
            <button className={styles.secondaryBtn} onClick={() => setStep(1)}>{t("kyc.retour")}</button>
            <button className={styles.primaryBtn} onClick={() => setStep(3)} disabled={!canGoStep3}>
              {!docImageOk
                ? t("kyc.s2.dAbord")
                : versoRequired && !docBackOk
                ? (docType === "cni" ? t("kyc.s2.versoCni") : t("kyc.s2.versoPermis"))
                : t("kyc.s2.versSelfie")}
            </button>
          </div>
        </div>
      )}

      {/* ══ ÉTAPE 3 — SELFIE ════════════════════════════════════════════ */}
      {step === 3 && (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardHeaderIcon}><Ico e="🤳" /></span>
            <div>
              <h2 className={styles.cardTitle}>{t("kyc.s3.titre")}</h2>
              <p className={styles.cardDesc}>{t("kyc.s3.desc")}</p>
            </div>
          </div>

          {!selfieOk && !cameraActive && (
            <div className={styles.selfieActions}>
              {Capacitor.isNativePlatform() ? (
                <>
                  <button className={styles.cameraBtn} onClick={() => handleNativeSelfie("camera")}><Ico e="📷" /> {t("kyc.s3.prendre")}</button>
                  <button className={styles.uploadBtnLabel} onClick={() => handleNativeSelfie("gallery")}><Ico e="📎" /> {t("kyc.s3.importer")}</button>
                </>
              ) : (
                <>
                  <button className={styles.cameraBtn} onClick={handleStartCamera}><Ico e="📷" /> {t("kyc.s3.prendre")}</button>
                  <label className={styles.uploadBtnLabel}>
                    <Ico e="📎" /> {t("kyc.s3.importer")}
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleSelfieUpload} />
                  </label>
                </>
              )}
            </div>
          )}

          {!Capacitor.isNativePlatform() && cameraActive && (
            <div className={styles.cameraBlock}>
              <div className={styles.cameraGuide}>
                <video ref={videoRef} autoPlay playsInline muted className={styles.cameraVideo} />
                <div className={styles.cameraOval} />
                {!videoReady && (
                  <div className={styles.cameraLoading}>
                    <div className={styles.cameraSpinner} />
                    <span>{t("kyc.s3.activation")}</span>
                  </div>
                )}
              </div>
              <canvas ref={canvasRef} style={{ display: "none" }} />
              {videoReady && <p className={styles.cameraHint}>{t("kyc.s3.centrez")}</p>}
              <div className={styles.cameraControls}>
                <button className={styles.captureBtn} onClick={handleCaptureSelfie} disabled={!videoReady}>
                  {videoReady ? t("kyc.s3.capturer") : t("kyc.s3.chargement")}
                </button>
                <button className={styles.cancelBtn} onClick={handleStopCamera}>{t("kyc.annuler")}</button>
              </div>
              {cameraError && <p className={styles.errorMsg}>{cameraError}</p>}
            </div>
          )}

          {selfieOk && selfieUrl && (
            <div className={styles.selfiePreview}>
              <img src={selfieUrl} alt="Selfie" className={styles.selfieImg} />
              <div className={styles.selfieBadge}>✓ {t("kyc.s3.enregistre")}</div>
              <p className={styles.ocrProgressText}>{t("kyc.s3.comparera")}</p>
              <button className={styles.retakeBtn} onClick={() => { setSelfieOk(false); setSelfieUrl(null); }}>
                <Ico e="🔄" /> {t("kyc.s3.reprendre")}
              </button>
            </div>
          )}

          {selfieError && <p className={styles.errorMsg}>{selfieError}</p>}

          <div className={styles.selfieRules}>
            <span className={styles.selfieRulesTitle}>{t("kyc.s3.regles")}</span>
            <ul>
              <li>✓ {t("kyc.s3.r1")}</li>
              <li>✓ {t("kyc.s3.r2")}</li>
              <li>✗ {t("kyc.s3.r3")}</li>
              <li>✗ {t("kyc.s3.r4")}</li>
            </ul>
          </div>

          <div className={styles.cardFooter}>
            <button className={styles.secondaryBtn} onClick={() => setStep(2)}>{t("kyc.retour")}</button>
            <button className={styles.primaryBtn} onClick={() => setStep(4)} disabled={!canSubmit}>
              {canSubmit ? t("kyc.s3.versSoumettre") : t("kyc.s3.prenez")}
            </button>
          </div>
        </div>
      )}

      {/* ══ ÉTAPE 4 — RÉCAP + SOUMISSION ════════════════════════════════ */}
      {step === 4 && (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardHeaderIcon}><Ico e="🛡" /></span>
            <div>
              <h2 className={styles.cardTitle}>{t("kyc.s4.titre")}</h2>
              {!submitted && <p className={styles.cardDesc}>{t("kyc.s4.desc")}</p>}
            </div>
          </div>

          {!submitted ? (
            <>
              <div className={styles.summaryBlock}>
                <p className={styles.summaryTitle}>{t("kyc.s4.recap")}</p>
                <div className={styles.summaryGrid}>
                  <SummaryItem ok={emailVerified}  label={t("kyc.s4.emailOk")} />
                  <SummaryItem ok={docImageOk}     label={t("kyc.s4.docOk", { p: ocrData?.ocrConfidence ?? 0 })} />
                  <SummaryItem ok={selfieOk}        label={t("kyc.s3.enregistre")} />
                </div>
              </div>

              {ocrData && (
                <div className={styles.ocrResultCard} style={{ marginBottom: 16 }}>
                  <div className={styles.ocrResultHeader}>
                    <span className={styles.ocrResultIcon}><Ico e="📄" /></span>
                    <div className={styles.ocrResultTitles}><strong>{t("kyc.s4.donnees")}</strong></div>
                    <span className={styles.ocrLockIcon}><Ico e="🔒" /></span>
                  </div>
                  <div className={styles.ocrGrid}>
                    {ocrData.firstName      && <OcrField label={t("kyc.o.prenom")}     value={ocrData.firstName} />}
                    {ocrData.lastName       && <OcrField label={t("kyc.o.nom")}        value={ocrData.lastName} />}
                    {ocrData.documentNumber && <OcrField label={t("kyc.o.numero")} value={ocrData.documentNumber} />}
                    {ocrData.issuingCountry && <OcrField label={t("kyc.o.pays")}       value={ocrData.issuingCountry} />}
                  </div>
                  {(!ocrData.firstName && !ocrData.lastName && !ocrData.documentNumber) && (
                    <p style={{ fontSize: ".83rem", color: "#92400e", margin: "8px 0 0", fontStyle: "italic" }}>
                      {t("kyc.s4.manuel")}
                    </p>
                  )}
                </div>
              )}

              {submitError && <p className={styles.errorMsg}>{submitError}</p>}

              <div className={styles.cardFooter}>
                <button className={styles.secondaryBtn} onClick={() => setStep(3)}>{t("kyc.retour")}</button>
                <button className={styles.primaryBtn} onClick={handleSubmitKyc} disabled={submitting}>
                  {submitting ? t("kyc.envoi") : t("kyc.s4.soumettre")}
                </button>
              </div>
            </>
          ) : (
            <div className={styles.finalResult}>
              <div className={styles.finalCard} style={{ borderColor: statusCfg.border, background: statusCfg.bg }}>
                <div className={styles.finalEmoji}><Ico e={statusCfg.emoji} /></div>
                <div className={styles.finalStatus} style={{ color: statusCfg.color }}>{statusCfg.label}</div>
                <div className={styles.finalDesc}>
                  {kycResult?.kycStatus === "VERIFIE"               && (estPartenaire ? t("kyc.r.verifiePartenaire") : t("kyc.r.verifieClient"))}
                  {kycResult?.kycStatus === "EN_ATTENTE"            && t("kyc.r.attente")}
                  {kycResult?.kycStatus === "A_REVOIR_MANUELLEMENT" && t("kyc.r.revue")}
                  {kycResult?.kycStatus === "REFUSE"                && (kycResult.kycRejectionReason || t("kyc.r.refuse"))}
                </div>
                {kycResult?.kycScore > 0 && (
                  <div className={styles.finalScore}>{t("kyc.r.score", { s: kycResult.kycScore })}</div>
                )}
              </div>
              <div className={styles.finalActions}>
                {/* Bug réel corrigé (audit) : ces deux boutons étaient mutuellement
                    exclusifs (isDriverFlow tranchait lequel afficher). Si isDriverFlow
                    est vrai par erreur (flag résiduel — voir vit_driver_intent plus
                    bas), un client/partenaire sans aucune intention chauffeur perdait
                    tout accès à ses réservations depuis cet écran. L'échappatoire vers
                    le tableau de bord doit toujours rester disponible. */}
                {kycResult?.kycStatus === "VERIFIE" && isDriverFlow && !licenseAlreadyVerified && (
                  <button className={styles.primaryBtn} onClick={() => setStep(5)}>
                    <Ico e="🚘" /> {t("kyc.r.versPermis")}
                  </button>
                )}
                {kycResult?.kycStatus === "VERIFIE" && (
                  <button className={(!isDriverFlow || licenseAlreadyVerified) ? styles.primaryBtn : styles.secondaryBtn} onClick={() => navigate(returnTo)}>
                    <Ico e="🚗" /> {estPartenaire ? (versPortail ? t("kyc.r.formule") : t("kyc.r.espace")) : t("kyc.r.reservations")}
                  </button>
                )}
                {/* Founding Partner : parcours de TOUS les partenaires (2026-12-11),
                    plus seulement des sociétés. */}
                {kycResult?.kycStatus === "VERIFIE" && estPartenaire && !versPortail && offre.ouverte && !user?.isFounder && (
                  <button className={styles.secondaryBtn} onClick={() => navigate("/partner-onboarding")}>
                    <Ico e="🏢" /> {t("kyc.r.fondateur")}
                  </button>
                )}
                {kycResult?.kycStatus === "REFUSE" && (
                  <button className={styles.secondaryBtn} onClick={() => {
                    setSubmitted(false); setStep(1); setKycResult(null); resetDocument();
                    setSelfieOk(false); setSelfieUrl(null);
                  }}>
                    <Ico e="🔄" /> {t("kyc.r.recommencer")}
                  </button>
                )}
                {(kycResult?.kycStatus === "EN_ATTENTE" || kycResult?.kycStatus === "A_REVOIR_MANUELLEMENT") && (
                  <button className={styles.primaryBtn} onClick={() => navigate("/dashboard")}>
                    {t("kyc.r.tableau")}
                  </button>
                )}
              </div>
              {(kycResult?.kycStatus === "EN_ATTENTE" || kycResult?.kycStatus === "A_REVOIR_MANUELLEMENT") && (
                <div className={styles.pendingInfo}>
                  <p><Ico e="📨" /> {t("kyc.r.notif")} <strong>{user.email}</strong> {t("kyc.r.notifSuite")}</p>
                  <p><Ico e="⏱" /> {t("kyc.r.delai")} <strong>{t("kyc.r.heures")}</strong> {t("kyc.r.ouvrables")}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ ÉTAPE 5 — PERMIS DE CONDUIRE (activité chauffeur) ══════════════ */}
      {step === 5 && isDriverFlow && (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardHeaderIcon}><Ico e="🚘" /></span>
            <div>
              <h2 className={styles.cardTitle}>{t("kyc.doc.permis")}</h2>
              <p className={styles.cardDesc}>
                {t("kyc.p.desc")}
              </p>
            </div>
          </div>

          {(licenseAlreadyVerified || licenseSubmitted) ? (
            <>
              <div className={styles.finalCard} style={{ borderColor: "#6ee7b7", background: "#d1fae5" }}>
                <div className={styles.finalEmoji}><Ico e="✅" /></div>
                <div className={styles.finalStatus} style={{ color: "#059669" }}>
                  {licenseSubmitted ? t("kyc.p.enregistre") : t("kyc.p.dejaVerifie")}
                </div>
                <div className={styles.finalDesc}>
                  {licenseSubmitted
                    ? t("kyc.p.enregistreAide")
                    : t("kyc.p.dejaAide")}
                </div>
              </div>
              <div className={styles.cardFooter}>
                <div />
                {/* Bug réel confirmé (compte réel bloqué 5 jours) : ce bouton
                    promettait "Créer mon profil chauffeur" mais renvoyait vers
                    /vendor/dashboard (gestion des annonces déjà publiées), pas
                    vers /vendor (le formulaire de publication qui restaure
                    automatiquement le brouillon chauffeur en attente). Le
                    partenaire atterrissait sur un tableau de bord vide sans
                    que rien ne se publie jamais. */}
                <button className={styles.primaryBtn} onClick={() => navigate("/vendor?type=chauffeur")}>
                  <Ico e="🚘" /> {t("kyc.p.creer")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={[styles.uploadBlock, licenseFrontUrl ? styles.uploadBlockDone : ""].join(" ")}>
                <div className={styles.uploadBlockHeader}>
                  <span><Ico e="📷" /> {t("kyc.p.recto")}</span>
                  {licenseFrontUrl && <span className={styles.uploadDoneTag}>✓ {t("kyc.p.ajoute")}</span>}
                </div>
                {!licenseFrontUrl ? (
                  <div className={styles.uploadZone} onClick={() => Capacitor.isNativePlatform() ? captureLicenseNative("front") : licenseFrontRef.current?.click()}>
                    <div className={styles.uploadZoneInner}>
                      <span className={styles.uploadZoneIcon}><Ico e="📷" /></span>
                      <span className={styles.uploadZoneLabel}>{t("kyc.p.cliquezRecto")}</span>
                    </div>
                  </div>
                ) : (
                  <div className={styles.docPreviewBlock}>
                    <img src={licenseFrontUrl} alt={t("kyc.p.recto")} className={styles.docPreview} />
                    <button className={styles.retakeBtn} onClick={() => { setLicenseFrontUrl(null); setLicenseOcrData(null); }}><Ico e="🔄" /> {t("kyc.p.changer")}</button>
                  </div>
                )}
                <input ref={licenseFrontRef} type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: "none" }}
                  onChange={(e) => processLicenseImage(e.target.files?.[0], "front")} />
              </div>

              <div className={[styles.uploadBlock, licenseBackUrl ? styles.uploadBlockDone : styles.uploadBlockRequired].join(" ")} style={{ marginTop: 12 }}>
                <div className={styles.uploadBlockHeader}>
                  <span><Ico e="📷" /> {t("kyc.p.verso")} <span className={styles.requiredTag}>{t("kyc.obligatoire")}</span></span>
                  {licenseBackUrl && <span className={styles.uploadDoneTag}>✓ {t("kyc.p.ajoute")}</span>}
                </div>
                {!licenseBackUrl ? (
                  <div className={styles.uploadZone} style={{ borderColor: "#fca5a5", background: "#fff7f7" }} onClick={() => Capacitor.isNativePlatform() ? captureLicenseNative("back") : licenseBackRef.current?.click()}>
                    <div className={styles.uploadZoneInner}>
                      <span className={styles.uploadZoneIcon}><Ico e="📷" /></span>
                      <span className={styles.uploadZoneLabel}>{t("kyc.p.cliquezVerso")}</span>
                    </div>
                  </div>
                ) : (
                  <div className={styles.docPreviewBlock}>
                    <img src={licenseBackUrl} alt={t("kyc.p.verso")} className={styles.docPreview} style={{ maxHeight: 150 }} />
                    <button className={styles.retakeBtn} onClick={() => setLicenseBackUrl(null)}><Ico e="🔄" /> {t("kyc.p.changer")}</button>
                  </div>
                )}
                <input ref={licenseBackRef} type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: "none" }}
                  onChange={(e) => processLicenseImage(e.target.files?.[0], "back")} />
              </div>

              <div className={styles.fieldGroup} style={{ marginTop: 12 }}>
                <label className={styles.fieldLabel}>{t("kyc.p.numero")}</label>
                <input type="text" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder={t("kyc.p.numeroEx")} className={styles.textInput} />
                {licenseOcrData?.documentNumber && (
                  <p style={{ fontSize: ".78rem", color: "#8493b0", margin: "4px 0 0" }}>
                    {t("kyc.p.detecte")}
                  </p>
                )}
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>{t("kyc.p.pays")}</label>
                <select value={licenseIssuingCountry} onChange={(e) => setLicenseIssuingCountry(e.target.value)}
                  className={styles.textInput}>
                  <option value="">{t("kyc.p.selectionner")}</option>
                  <option value={INTERNATIONAL_LICENSE_CODE}>{INTERNATIONAL_LICENSE_LABEL}</option>
                  {WORLD_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.name}>{c.flag} {c.name}</option>
                  ))}
                </select>
                {licenseOcrData?.issuingCountry && (
                  <p style={{ fontSize: ".78rem", color: "#8493b0", margin: "4px 0 0" }}>
                    {t("kyc.p.detectePays", { pays: licenseOcrData.issuingCountry })}
                  </p>
                )}
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>{t("kyc.p.categories")}</label>
                <div className={styles.docTypeGrid} style={{ gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))" }}>
                  {LICENSE_CATEGORIES.map((c) => (
                    <label key={c} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".82rem", cursor: "pointer" }}>
                      <input type="checkbox" checked={licenseCategories.includes(c)}
                        onChange={(e) => setLicenseCategories((prev) => e.target.checked
                          ? [...prev, c]
                          : prev.filter((x) => x !== c))} />
                      {LICENSE_CATEGORY_LABELS[c] || c}
                    </label>
                  ))}
                </div>
              </div>

              {licenseError && <p className={styles.errorMsg}><Ico e="❌" /> {licenseError}</p>}

              <div className={styles.cardFooter}>
                <div />
                <button className={styles.primaryBtn} onClick={handleSubmitLicense} disabled={licenseSubmitting}>
                  {licenseSubmitting ? t("kyc.envoi") : t("kyc.p.enregistrer")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function OcrField({ label, value, expired }) {
  return (
    <div className={styles.ocrField}>
      <label className={styles.ocrFieldLabel}>{label}</label>
      <div className={[styles.ocrFieldValue, expired ? styles.ocrFieldExpired : ""].filter(Boolean).join(" ")}>{value}</div>
    </div>
  );
}

function SummaryItem({ ok, warn, label }) {
  const cls  = ok ? styles.summaryOk : warn ? styles.summaryWarn : styles.summaryKo;
  const icon = ok ? "✅" : warn ? "⚠" : "❌";
  return <div className={[styles.summaryItem, cls].join(" ")}><Ico e={icon} /> {label}</div>;
}
