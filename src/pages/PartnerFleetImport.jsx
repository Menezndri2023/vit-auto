import { refusPublication } from "../utils/refusPublication";
import Ico from "../components/Icone/Ico";
import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api } from "../utils/apiClient";
import styles from "./PartnerFleetImport.module.css";
import VerrouOutil from "../components/VerrouOutil/VerrouOutil.jsx";
import { useOutils } from "../hooks/useOutils";
import { useI18n } from "../context/I18nContext";
import { libelleOu } from "../utils/localeLangue";
import { brouillonEnCours, ecrireBrouillonPublication, ecrirePrefill } from "../utils/brouillonImport";

const METHODS = (isExport) => [
  {
    id: "file",
    icon: "📤",
    title: "Fichier Excel / CSV",
    desc: isExport
      ? "Téléchargez notre template, remplissez vos véhicules à exporter et importez-le."
      : "Téléchargez notre template, remplissez votre inventaire et importez-le.",
  },
  {
    id: "google_sheet",
    icon: "🔗",
    title: "Google Sheet",
    desc: "Collez le lien d'une feuille Google Sheet partagée en lecture publique.",
  },
  {
    id: "api",
    icon: "⚙️",
    title: "API / Webhook",
    desc: "Connectez votre système de gestion de flotte directement.",
    soon: true,
  },
];

const STATUS_CONFIG = {
  created:            { icon: "✅", label: "Créé" },
  skipped_duplicate:  { icon: "⚠️", label: "Doublon ignoré" },
  error:              { icon: "❌", label: "Erreur" },
};

// Doit correspondre à KEY_FIELD_LABELS côté serveur (vehicleImportService.js) —
// mêmes clés que `missingKeyFields`/`missingFieldsBreakdown` renvoyés par l'API.
const MISSING_FIELD_LABELS = {
  price:        "Prix",
  carburant:    "Carburant",
  transmission: "Transmission",
  ville:        "Ville",
  adresse:      "Adresse",
};

const readFileAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

const PartnerFleetImport = () => {
  const { t } = useI18n();
  const manquant = (f) => libelleOu(t, `fi.manq.${f}`, MISSING_FIELD_LABELS[f] || f);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isExport = searchParams.get("type") === "export";
  const { user } = useAuth();
  // Ligne refusée → formulaire de publication pré-rempli (lots I1 et I3, 31/12) :
  // formulaire véhicule (/vendor, brouillon automatique) ou formulaire
  // d'annonce export (Publier › Import/Export, reprise lue une fois).
  const publierLigne = (r) => {
    const uid = user?.id || user?._id;
    if (isExport) {
      if (ecrirePrefill("export", uid, r.brouillon)) navigate("/vendor/publish?tab=import-export");
      return;
    }
    if (brouillonEnCours(uid) && !window.confirm(t("fi.r.remplacerBrouillon"))) return;
    if (ecrireBrouillonPublication(uid, r.brouillon)) navigate("/vendor");
  };
  const { success, error } = useToast();
  // Sans le palier, le partenaire préparait son fichier, l'envoyait, et
  // apprenait le refus à l'analyse : le cadenas est désormais lu avant.
  const outils = useOutils();
  const importFerme = outils.ferme("importFlotte");

  const [step, setStep] = useState(1); // 1: méthode, 2: saisie, "mapping": correspondance colonnes, 3: progression/résultats
  const [method, setMethod] = useState(null);

  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const [googleSheetUrl, setGoogleSheetUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // ── Aperçu + mappage colonne-par-colonne (avant l'import réel) ─────────────
  // Deviner le bon en-tête par ressemblance s'est révélé risqué en production
  // (un alias trop générique avait collisionné avec une colonne sans rapport
  // dans un vrai fichier partenaire, provoquant un échec total silencieux) —
  // le partenaire confirme désormais explicitement la correspondance.
  const [analyzing, setAnalyzing] = useState(false);
  const [preview, setPreview] = useState(null); // { totalRows, detectedHeaders, suggestion, columns }
  const [mapping, setMapping] = useState({});
  const [defaultType, setDefaultType] = useState(""); // "location" | "vente" | "" — si aucune colonne type
  const [pendingBody, setPendingBody] = useState(null);

  const [batchId, setBatchId] = useState(null);
  const [batch, setBatch] = useState(null);

  // ── Entreprise du partenaire (facultatif, multi-entité/multi-pays — voir
  // VendorSubmit.jsx) : son pays prime alors sur celui du compte pour toutes
  // les lignes de ce batch. Pas encore branché pour l'export en masse : bien
  // qu'ImportExportListing supporte désormais businessId (voir VendorPublish.jsx
  // / ImporterDashboard.jsx pour la création/édition unitaire), le pipeline de
  // batch (vehicleImportService.js) ne le propage pas encore ligne par ligne.
  const [businesses, setBusinesses] = useState([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState("");

  useEffect(() => {
    if (isExport) return;
    api.get("/api/partner/businesses")
      .then((res) => {
        const list = res.businesses || [];
        setBusinesses(list);
        const def = list.find((b) => b.isDefault);
        if (def) setSelectedBusinessId(def._id);
      })
      .catch(() => {});
  }, [isExport]);

  const chooseMethod = (m) => {
    if (m.soon) return;
    setMethod(m.id);
    setStep(2);
  };

  const backToMethods = () => {
    setStep(1);
    setMethod(null);
    setFile(null);
    setGoogleSheetUrl("");
    setPreview(null);
    setMapping({});
    setDefaultType("");
  };

  // ── Fichier ──────────────────────────────────────────────────────────────
  const handleFiles = (fileList) => {
    const f = fileList?.[0];
    if (!f) return;
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (ext === "xls") {
      error(t("fi.e.xls"));
      return;
    }
    if (!["csv", "xlsx"].includes(ext)) {
      error(t("fi.e.format"));
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      error(t("fi.e.taille"));
      return;
    }
    setFile(f);
  };

  const handleFileInput = (e) => handleFiles(e.target.files);
  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    handleFiles(e.dataTransfer.files);
  };

  // Redirige vers l'écran de vérification manquant plutôt que d'afficher une
  // simple erreur générique — même logique que VendorSubmit.jsx : un partenaire
  // bloqué par KYC/certification doit être guidé vers la bonne page, pas
  // laissé face à un message sans action possible.
  const handleGateError = (e, fallback) => {
    if (e.code === "KYC_REQUIRED") {
      error(t("fi.e.kyc"));
      setTimeout(() => navigate("/kyc"), 1500);
    } else if (e.code === "CERTIFICATION_REQUIRED") {
      // Même cible que utils/refusPublication.js (lot C) : la page où déposer
      // la pièce qui manque, nommée dans le message.
      const { lien } = refusPublication(e, user);
      const pieces = (e.manquants || []).map((m) => m.libelle).filter(Boolean);
      error(pieces.length
        ? t("fi.e.pieces", { pieces: pieces.join(", ") })
        : t("fi.e.dossier"));
      setTimeout(() => navigate(lien), 2500);
    } else {
      error(e.message || fallback);
    }
  };

  const startImport = async (body) => {
    setSubmitting(true);
    try {
      const res = await api.post("/api/vehicles/import", {
        ...body,
        targetType: isExport ? "export" : "vehicle",
        businessId: !isExport ? (selectedBusinessId || undefined) : undefined,
      });
      setBatchId(res.batchId);
      setBatch(null);
      setStep(3);
    } catch (e) {
      handleGateError(e, t("fi.e.demarrage"));
    } finally {
      setSubmitting(false);
    }
  };

  // Analyse le fichier/la feuille (en-têtes détectées + suggestion de mappage)
  // AVANT de lancer l'import réel sur potentiellement des centaines de lignes.
  const analyzeFile = async (body) => {
    setAnalyzing(true);
    try {
      const res = await api.post("/api/vehicles/import/preview", { ...body, targetType: isExport ? "export" : "vehicle" });
      setPreview(res);
      setMapping(res.suggestion || {});
      setDefaultType("");
      setPendingBody(body);
      setStep("mapping");
    } catch (e) {
      handleGateError(e, t("fi.e.analyse"));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmitFile = async () => {
    if (!file) return;
    const base64 = await readFileAsBase64(file);
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    await analyzeFile({ source: ext === "csv" ? "csv" : "excel", fileBase64: base64, fileName: file.name });
  };

  const handleSubmitGoogleSheet = async () => {
    if (!googleSheetUrl.trim()) return;
    await analyzeFile({ source: "google_sheet", googleSheetUrl: googleSheetUrl.trim() });
  };

  const setMappingField = (key, header) => setMapping((p) => ({ ...p, [key]: header || null }));

  const missingTypeMapping = !isExport && !mapping.type && !defaultType;

  const confirmMappingAndImport = async () => {
    if (missingTypeMapping) {
      error(t("fi.e.type"));
      return;
    }
    await startImport({ ...pendingBody, columnMapping: mapping, defaultType: defaultType || undefined });
  };

  // ── Suivi de l'import ────────────────────────────────────────────────────
  const pollBatch = useCallback(async (id) => {
    try {
      const res = await api.get(`/api/vehicles/import/${id}`);
      return res.batch;
    } catch (e) {
      error(e.message || t("fi.e.suivi"));
      return null;
    }
  }, [error, t]);

  useEffect(() => {
    if (!batchId || step !== 3) return undefined;
    let cancelled = false;
    let timer = null;

    const tick = async () => {
      const b = await pollBatch(batchId);
      if (cancelled || !b) return;
      setBatch(b);
      if (b.status === "processing") {
        timer = setTimeout(tick, 2000);
      } else if (b.status === "completed") {
        success(t("fi.ok"));
      } else if (b.status === "failed") {
        error(b.errorMessage || t("fi.e.echec"));
      }
    };
    tick();

    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [batchId, step, pollBatch, success, error, t]);

  const resetAll = () => {
    setStep(1);
    setMethod(null);
    setFile(null);
    setGoogleSheetUrl("");
    setPreview(null);
    setMapping({});
    setDefaultType("");
    setPendingBody(null);
    setBatchId(null);
    setBatch(null);
  };

  // Réessayer = revenir directement à l'étape d'envoi avec la même méthode déjà
  // choisie (fichier/Google Sheet), sans repasser par le choix de méthode — utile
  // après un batch en erreur pour renvoyer rapidement un fichier corrigé.
  const retrySameMethod = () => {
    setStep(2);
    setFile(null);
    setGoogleSheetUrl("");
    setPreview(null);
    setMapping({});
    setDefaultType("");
    setPendingBody(null);
    setBatchId(null);
    setBatch(null);
  };

  const created = batch?.results?.filter((r) => r.status === "created").length || 0;
  const skipped = batch?.results?.filter((r) => r.status === "skipped_duplicate").length || 0;
  const errored = batch?.results?.filter((r) => r.status === "error").length || 0;

  // Regroupe les erreurs identiques — sur un batch de 300 lignes, répéter le même
  // message 300 fois masque la vraie cause ; un résumé groupé la rend évidente
  // d'un coup d'œil (ex. "263 lignes : Type d'annonce manquant").
  const errorGroups = Object.values(
    (batch?.results || [])
      .filter((r) => r.status === "error")
      .flatMap((r) => (r.errors?.length ? r.errors : [t("fi.e.inconnue")]).map((message) => ({ message, rowIndex: r.rowIndex })))
      .reduce((acc, { message, rowIndex }) => {
        if (!acc[message]) acc[message] = { message, count: 0, firstRow: rowIndex };
        acc[message].count += 1;
        return acc;
      }, {})
  ).sort((a, b) => b.count - a.count);

  // Import en masse d'annonces export : même règle que la publication
  // manuelle (2026-12-11) — fondateur, ou partenaire autorisé à publier.
  if (isExport && !user?.isFounder && !user?.peutPublier) {
    return (
      <div className={styles.page}>
        <div className={styles.card} style={{ textAlign: "center" }}>
          <h2 className={styles.cardTitle}><Ico e="🔒" /> {t("fi.v.titre")}</h2>
          <p className={styles.hint}>
            {t("fi.v.texte")}
          </p>
          <Link to="/vendor/dossier" className={styles.primaryBtn} style={{ display: "inline-block", textDecoration: "none", marginTop: 12 }}>
            {t("fi.v.btn")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{isExport ? t("fi.titreExport") : t("fi.titre")}</h1>
        <p className={styles.subtitle}>
          {isExport
            ? t("fi.sousTitreExport")
            : t("fi.sousTitre")}
        </p>
      </div>

      <VerrouOutil outils={outils} feature="importFlotte" nom={t("fi.verrou.nom")}
        lecture={t("fi.verrou.lecture")} />

      {step === 1 && (
        <div className={styles.methodGrid}>
          {METHODS(isExport).map((m) => (
            <button
              key={m.id}
              type="button"
              className={`${styles.methodCard} ${m.soon ? styles.methodCardSoon : ""}`}
              onClick={() => chooseMethod(m)}
              disabled={m.soon || importFerme}
            >
              <span className={styles.methodIcon}><Ico e={m.icon} /></span>
              <strong>
                {libelleOu(t, `fi.m.${m.id}`, m.title)}
                {m.soon && <span className={styles.soonBadge}>{t("fi.bientot")}</span>}
              </strong>
              <p>{libelleOu(t, `fi.m.${m.id}Desc${m.id === "file" && isExport ? "Export" : ""}`, m.desc)}</p>
            </button>
          ))}
        </div>
      )}

      {step === 2 && method === "file" && (
        <div className={styles.card}>
          <button type="button" className={styles.backBtn} onClick={backToMethods}>{t("fi.changerMethode")}</button>
          <h2 className={styles.cardTitle}>{t("fi.m.file")}</h2>
          <p className={styles.hint}>
            {t("fi.f.aide")}
          </p>

          <div
            className={`${styles.dropZone} ${dragOver ? styles.dropZoneActive : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            {file ? (
              <>
                <div className={styles.dropIcon}><Ico e="📄" /></div>
                <p className={styles.dropTitle}>{file.name}</p>
                <p className={styles.dropSub}>{t("fi.f.taille", { n: (file.size / 1024).toFixed(0) })}</p>
              </>
            ) : (
              <>
                <div className={styles.dropIcon}><Ico e="🖼️" /></div>
                <p className={styles.dropTitle}>{t("fi.f.glissez")}</p>
                <p className={styles.dropSub}>{t("fi.f.cliquez")}</p>
              </>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            style={{ display: "none" }}
            onChange={handleFileInput}
          />

          <button
            type="button"
            className={styles.primaryBtn}
            disabled={!file || analyzing || importFerme}
            onClick={handleSubmitFile}
          >
            {analyzing ? t("fi.analyse") : t("fi.f.analyser")}
          </button>
        </div>
      )}

      {step === 2 && method === "google_sheet" && (
        <div className={styles.card}>
          <button type="button" className={styles.backBtn} onClick={backToMethods}>{t("fi.changerMethode")}</button>
          <h2 className={styles.cardTitle}>{t("fi.m.google_sheet")}</h2>
          <p className={styles.hint}>
            {t("fi.g.aide")}
          </p>
          <input
            type="url"
            className={styles.textInput}
            placeholder="https://docs.google.com/spreadsheets/d/..."
            value={googleSheetUrl}
            onChange={(e) => setGoogleSheetUrl(e.target.value)}
          />
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={!googleSheetUrl.trim() || analyzing || importFerme}
            onClick={handleSubmitGoogleSheet}
          >
            {analyzing ? t("fi.analyse") : t("fi.g.analyser")}
          </button>
        </div>
      )}

      {step === "mapping" && preview && (
        <div className={styles.card}>
          <button type="button" className={styles.backBtn} onClick={() => setStep(2)}>{t("fi.mp.changer")}</button>
          <h2 className={styles.cardTitle}>{t("fi.mp.titre")}</h2>
          <p className={styles.hint}>
            {t("fi.mp.aide", { n: preview.totalRows })}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 16 }}>
            {preview.columns.map((col) => (
              <div key={col.key} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <label style={{ flex: "0 0 210px", fontSize: ".85rem", fontWeight: 700, color: "#334155" }}>
                  {libelleOu(t, `fi.col.${col.key}`, col.label)}{col.required ? " *" : ""}
                </label>
                <select
                  value={mapping[col.key] || ""}
                  onChange={(e) => setMappingField(col.key, e.target.value)}
                  style={{ flex: "1 1 200px", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                >
                  <option value="">{t("fi.mp.aucune")}</option>
                  {preview.detectedHeaders.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            ))}
          </div>

          {!isExport && businesses.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <label style={{ display: "block", fontSize: ".85rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                {t("fi.mp.entreprise")}
              </label>
              <select
                value={selectedBusinessId}
                onChange={(e) => setSelectedBusinessId(e.target.value)}
                style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
              >
                <option value="">{t("fi.mp.personnel")}</option>
                {businesses.map((b) => (
                  <option key={b._id} value={b._id}>{b.companyName} — {b.ville}, {b.country}</option>
                ))}
              </select>
            </div>
          )}

          {!isExport && !mapping.type && (
            <div style={{ marginTop: 18, padding: "14px 18px", background: "#eff6ff", border: "1.5px solid #93c5fd", borderRadius: 12 }}>
              <strong style={{ display: "block", fontSize: ".85rem", marginBottom: 8, color: "#1e3a8a" }}>
                {t("fi.mp.aucunType")}
              </strong>
              <div style={{ display: "flex", gap: 18 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".85rem" }}>
                  <input type="radio" name="defaultType" checked={defaultType === "location"} onChange={() => setDefaultType("location")} />
                  {t("fi.mp.location")}
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".85rem" }}>
                  <input type="radio" name="defaultType" checked={defaultType === "vente"} onChange={() => setDefaultType("vente")} />
                  {t("fi.mp.vente")}
                </label>
              </div>
            </div>
          )}

          <button
            type="button"
            className={styles.primaryBtn}
            style={{ marginTop: 18 }}
            disabled={submitting || missingTypeMapping}
            onClick={confirmMappingAndImport}
          >
            {submitting ? t("fi.enCours") : t("fi.mp.importer", { n: preview.totalRows })}
          </button>
        </div>
      )}

      {step === 3 && (
        <div className={styles.card}>
          {(!batch || batch.status === "processing") && (
            <>
              <h2 className={styles.cardTitle}><Ico e="⏳" /> {t("fi.enCours")}</h2>
              <div className={styles.progressWrap}>
                <div className={styles.progressBar}>
                  <div
                    className={styles.progressFill}
                    style={{ width: `${batch ? Math.round((batch.processedRows / Math.max(batch.totalRows, 1)) * 100) : 0}%` }}
                  />
                </div>
                <p className={styles.progressLabel}>
                  {batch ? t("fi.r.traites", { a: batch.processedRows, b: batch.totalRows }) : t("fi.r.demarrage")}
                </p>
              </div>
            </>
          )}

          {batch && batch.status === "failed" && (
            <>
              <h2 className={styles.cardTitle}><Ico e="❌" /> {t("fi.r.echoue")}</h2>
              <p className={styles.resultErrorText} style={{ marginTop: 8 }}>
                {batch.errorMessage || t("fi.r.inattendue")}
              </p>
              <div className={styles.resultActions}>
                <button type="button" className={styles.secondaryBtn} onClick={resetAll}>
                  {t("fi.r.reessayer")}
                </button>
              </div>
            </>
          )}

          {batch && !["processing", "failed"].includes(batch.status) && (
            <>
              <h2 className={styles.cardTitle}>
                {batch.status === "completed" ? t("fi.r.termine") : t("fi.r.termineErreurs")}
              </h2>
              <div className={styles.summaryRow}>
                <span className={styles.summaryCreated}>{t("fi.r.crees", { n: created })}</span>
                <span className={styles.summarySkipped}>{t("fi.r.doublons", { n: skipped })}</span>
                <span className={styles.summaryError}>{t("fi.r.erreurs", { n: errored })}</span>
              </div>

              {batch.incompleteCount > 0 && (
                <div style={{ background: "#fffbeb", border: "1.5px solid #fcd34d", borderRadius: 12, padding: "14px 18px", marginBottom: 16 }}>
                  <strong style={{ display: "block", color: "#92400e", fontSize: ".88rem", marginBottom: 6 }}>
                    <Ico e="⚠" /> {t("fi.r.incomplets", { n: batch.incompleteCount })}
                  </strong>
                  <p style={{ margin: 0, color: "#92400e", fontSize: ".82rem" }}>
                    {Object.entries(batch.missingFieldsBreakdown || {})
                      .map(([field, count]) => t("fi.r.manquantSur", { champ: manquant(field), n: count }))
                      .join(" · ")}
                  </p>
                </div>
              )}

              {errorGroups.length > 0 && (
                <div style={{ background: "#fef2f2", border: "1.5px solid #fca5a5", borderRadius: 12, padding: "14px 18px", marginBottom: 16 }}>
                  <strong style={{ display: "block", color: "#991b1b", fontSize: ".88rem", marginBottom: 8 }}>
                    {t("fi.r.motifs")}
                  </strong>
                  <ul style={{ margin: 0, paddingLeft: 20 }}>
                    {errorGroups.slice(0, 5).map((g) => (
                      <li key={g.message} style={{ color: "#991b1b", fontSize: ".82rem", marginBottom: 4 }}>
                        <strong>{g.count > 1 ? t("fi.r.lignes", { n: g.count }) : t("fi.r.ligne", { n: g.count })}</strong> : {g.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <ul className={styles.resultList}>
                {(batch.results || []).map((r) => {
                  const cfg = STATUS_CONFIG[r.status] || {};
                  return (
                    <li key={r.rowIndex} className={styles.resultRow}>
                      <span className={styles.resultIcon}><Ico e={cfg.icon} /></span>
                      <div className={styles.resultInfo}>
                        <strong>{r.vehicleLabel || t("fi.r.ligneN", { n: r.rowIndex })}</strong>
                        {(r.errors || []).map((e, i) => <p key={`e${i}`} className={styles.resultErrorText}><Ico e="❌" /> {e}</p>)}
                        {(r.warnings || []).map((w, i) => <p key={`w${i}`} className={styles.resultWarningText}><Ico e="⚠" /> {w}</p>)}
                        {r.missingKeyFields?.length > 0 && (
                          <p className={styles.resultWarningText}>
                            <Ico e="⚠" /> {t("fi.r.aCompleter", { champs: r.missingKeyFields.map(manquant).join(", ") })}
                          </p>
                        )}
                      </div>
                      {/* Lot I1 (31/12) : l'annonce créée incomplète s'ouvre dans sa
                          fenêtre de modification ; la ligne refusée pré-remplit
                          le formulaire de publication. */}
                      {!isExport && r.status === "created" && r.vehicleId && r.missingKeyFields?.length > 0 && (
                        <Link to={`/vendor/dashboard?modifier=vehicule:${r.vehicleId}`} className={styles.resultAction}>
                          {t("fi.r.completer")}
                        </Link>
                      )}
                      {r.status === "error" && r.brouillon && (
                        <button type="button" className={styles.resultAction} onClick={() => publierLigne(r)}>
                          {t("fi.r.publierLigne")}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className={styles.resultActions}>
                {created > 0 && (
                  <button type="button" className={styles.primaryBtn} onClick={() => navigate(isExport ? "/vendor/publish?tab=import-export" : "/vendor/dashboard")}>
                    {t("fi.r.voir")}
                  </button>
                )}
                {errored > 0 && (
                  <button type="button" className={created > 0 ? styles.secondaryBtn : styles.primaryBtn} onClick={retrySameMethod}>
                    <Ico e="🔄" /> {t("fi.r.reessayer")}
                  </button>
                )}
                <button type="button" className={styles.secondaryBtn} onClick={resetAll}>
                  {t("fi.r.nouvel")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default PartnerFleetImport;
