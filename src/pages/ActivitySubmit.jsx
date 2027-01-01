import Ico from "../components/Icone/Ico";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { libelleOu } from "../utils/localeLangue";
import RefusPublication from "../components/RefusPublication/RefusPublication";
import AvertissementQuota from "../components/AvertissementQuota/AvertissementQuota";
import { refusPublication } from "../utils/refusPublication";

import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import { useToast } from "../context/ToastContext";
import { api } from "../utils/apiClient";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS, WEATHER_DEPENDENT_TYPES, WEATHER_CONDITION_TEXT } from "../constants/activityTypes";
import styles from "./VendorSubmit.module.css";
import { Banknote, Camera, ClipboardList, Compass } from "lucide-react";
import { FriseEtapes, NavEtapes } from "../components/EtapesPublication/EtapesPublication";
import { premiereEtapeEnErreur } from "../utils/etapesPublication";
import { lirePrefillActivite } from "../utils/brouillonImport";

const MAX_PHOTOS = 8;

// Même logique de recompression que VendorSubmit.jsx (compressImage) — champ
// d'application volontairement réduit à cette page (formulaire à un seul écran,
// pas besoin du reste de l'assistant véhicule/chauffeur).
const MAX_DIMENSION = 1600;
const compressImage = (dataUrl) =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width  = Math.round(img.width  * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

// Montant saisi (devise de saisie) : `null` quand la saisie est vide, pour
// distinguer « pas de prix » de « zéro ». Plus de pivot USD (2026-12-06) :
// tout part dans la devise tapée, annoncée par `prixDevise`.
const montantSaisi = (entry) => (entry !== "" && !isNaN(Number(entry)) ? Number(entry) : null);

// Fiche activité complète (exploitant, 2026-12-12) — mêmes règles que
// server/utils/ficheActivite.js. Exemples de prix dans la devise du pays
// seulement (aucun exemple quand la devise n'a pas d'ordre de grandeur connu).
const EXEMPLES_PRIX_ACTIVITE = { MAD: { prix: 400, groupe: 350 }, EUR: { prix: 40, groupe: 35 }, XOF: { prix: 25000, groupe: 20000 } };
const INCLUS_ACTIVITE = [
  ["equipement", "Équipement"],
  ["encadrement", "Encadrement / moniteur"],
  ["assurance", "Assurance"],
  ["transport", "Transport"],
];
const JOURS = [["lun", "Lun"], ["mar", "Mar"], ["mer", "Mer"], ["jeu", "Jeu"], ["ven", "Ven"], ["sam", "Sam"], ["dim", "Dim"]];
const HORAIRES_DEFAUT = { jours: JOURS.map(([j]) => j), debut: "09:00", fin: "18:00" };
// Langues parlées pendant l'activité (optionnel, 22/12/2026) — mêmes codes que
// server/utils/ficheActivite.js (LANGUES_ACTIVITE).
const LANGUES_ACTIVITE = [["fr", "Français"], ["ar", "Arabe"], ["zgh", "Amazigh"], ["en", "Anglais"], ["es", "Espagnol"], ["de", "Allemand"], ["it", "Italien"]];

// Parcours en 4 étapes (exploitant, 22/12/2026) : l'activité → bon à savoir →
// prix et disponibilité → photos et aperçu. Chaque erreur appartient à une étape.
const ETAPES_ACTIVITE = [
  { id: 1, label: "L'activité", cle: "ppa.etape.activite", Icone: Compass },
  { id: 2, label: "Bon à savoir", cle: "pub.etape.bonASavoir", Icone: ClipboardList },
  { id: 3, label: "Prix et disponibilité", cle: "pub.etape.prix", Icone: Banknote },
  { id: 4, label: "Photos et aperçu", cle: "pub.etape.photos", Icone: Camera },
];
const ETAPE_ERREUR = { title: 1, ageMin: 2, inclus: 2, pointRendezVous: 2, debutantAccepte: 2, priceEntry: 3, essaiPriceEntry: 3, horaires: 3, photos: 4 };

const ActivitySubmit = () => {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const [refus, setRefus] = useState(null);
  const ETAPES = ETAPES_ACTIVITE.map((s) => ({ ...s, label: libelleOu(t, s.cle, s.label) }));
  const { addActivity } = useVehicles();
  const { COUNTRIES_CONFIG, currencyCode } = useCurrency();
  const { success, error } = useToast();
  const navigate = useNavigate();

  const [businesses, setBusinesses] = useState([]);
  const [businessId, setBusinessId] = useState("");

  useEffect(() => {
    if (!token) return;
    api.get("/api/partner/businesses")
      .then((res) => setBusinesses(res.businesses || []))
      .catch(() => {});
  }, [token]);

  const [activityType, setActivityType] = useState("QUAD");
  const [title,        setTitle]        = useState("");
  const [description,  setDescription]  = useState("");
  const [priceUnit,    setPriceUnit]    = useState("per_person");
  // Devise du pays IMPOSÉE (2026-12-12) : celle du pays de l'entreprise
  // choisie, sinon du partenaire — le serveur enregistre dans cette devise.
  // Repli (pays inconnu de la configuration) : devise affichée, sinon dirham.
  const paysFiche = businesses.find((b) => b._id === businessId)?.country || user?.country || null;
  const priceCurrency = COUNTRIES_CONFIG.find((c) => c.code === paysFiche)?.currency || currencyCode || "MAD";
  const exemple = (k) => (EXEMPLES_PRIX_ACTIVITE[priceCurrency]?.[k] != null ? t("pub.exN", { n: EXEMPLES_PRIX_ACTIVITE[priceCurrency][k] }) : "");
  const [priceEntry,   setPriceEntry]   = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [capacity,     setCapacity]     = useState(1);
  const [essaiDisponible, setEssaiDisponible] = useState(false);
  // null = décidé par le type d'activité (mer, air → soumis à la météo)
  const [weatherDependent, setWeatherDependent] = useState(null);
  const [essaiDurationMinutes, setEssaiDurationMinutes] = useState(30);
  const [essaiPriceEntry, setEssaiPriceEntry] = useState("");
  // ── Paliers de groupe (outil du palier Business) ────────────────────────
  // Vide = un prix unique par personne, exactement comme avant. Le serveur
  // refuse de POSER des paliers sans le palier d'abonnement qui les ouvre.
  const [paliers, setPaliers] = useState([]);
  const setPalierField = (i, champ, valeur) =>
    setPaliers((prev) => prev.map((p, idx) => (idx === i ? { ...p, [champ]: valeur } : p)));
  // ── Fiche complète (obligatoire, affichée au client) ────────────────────
  const [ageMin,          setAgeMin]          = useState("");
  const [inclus,          setInclus]          = useState({ equipement: null, encadrement: null, assurance: null, transport: null });
  const [pointRendezVous, setPointRendezVous] = useState("");
  const [debutantAccepte, setDebutantAccepte] = useState(null);
  const [restrictions,    setRestrictions]    = useState("");
  const [horaires,        setHoraires]        = useState(HORAIRES_DEFAUT);
  const basculerJour = (j) => setHoraires((h) => ({
    ...h,
    jours: h.jours.includes(j) ? h.jours.filter((x) => x !== j) : JOURS.map(([k]) => k).filter((k) => k === j || h.jours.includes(k)),
  }));
  const [langues,      setLangues]      = useState([]);
  const basculerLangue = (code) => setLangues((l) => (l.includes(code) ? l.filter((x) => x !== code) : LANGUES_ACTIVITE.map(([c]) => c).filter((c) => c === code || l.includes(c))));
  const [etape,        setEtape]        = useState(1);
  const [ville,        setVille]        = useState("");
  const [adresse,      setAdresse]      = useState("");
  const [photos,       setPhotos]       = useState([]); // [{ id, preview }]
  const [errors,       setErrors]       = useState({});
  const [submitting,   setSubmitting]   = useState(false);
  const [result,       setResult]       = useState(null);

  // Ligne d'un import de fichier à compléter (lot I2, 31/12/2026) : le
  // formulaire s'ouvre avec ce que le fichier contenait ; les photos restent à
  // ajouter. Lue une seule fois, puis effacée (voir utils/brouillonImport.js).
  const userIdPrefill = user?.id || user?._id;
  useEffect(() => {
    const d = lirePrefillActivite(userIdPrefill);
    if (!d) return;
    const txt = (v) => (v === undefined || v === null ? "" : String(v));
    if (ACTIVITY_TYPES.includes(d.activityType)) setActivityType(d.activityType);
    if (d.title) setTitle(txt(d.title));
    if (d.description) setDescription(txt(d.description));
    if (["per_person", "per_session"].includes(d.priceUnit)) setPriceUnit(d.priceUnit);
    if (Number(d.price) > 0) setPriceEntry(txt(d.price));
    if (Number(d.durationMinutes) > 0) setDurationMinutes(Number(d.durationMinutes));
    if (Number(d.capacity) > 0) setCapacity(Math.round(Number(d.capacity)));
    if (d.ville) setVille(txt(d.ville));
    if (d.adresse) setAdresse(txt(d.adresse));
    if (d.ageMin !== undefined && d.ageMin !== "") setAgeMin(txt(d.ageMin));
    if (d.inclus && typeof d.inclus === "object") setInclus((p) => ({ ...p, ...Object.fromEntries(Object.entries(d.inclus).filter(([k, v]) => k in p && (v === true || v === false))) }));
    if (d.pointRendezVous) setPointRendezVous(txt(d.pointRendezVous));
    if (d.debutantAccepte === true || d.debutantAccepte === false) setDebutantAccepte(d.debutantAccepte);
    if (d.restrictions) setRestrictions(txt(d.restrictions));
    if (d.horaires?.jours?.length) setHoraires({ jours: JOURS.map(([j]) => j).filter((j) => d.horaires.jours.includes(j)), debut: d.horaires.debut || HORAIRES_DEFAUT.debut, fin: d.horaires.fin || HORAIRES_DEFAUT.fin });
    if (Array.isArray(d.langues)) setLangues(LANGUES_ACTIVITE.map(([c]) => c).filter((c) => d.langues.includes(c)));
    success(t("ppa.importRepris"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userIdPrefill]);

  const prix      = montantSaisi(priceEntry) ?? 0;
  const prixEssai = montantSaisi(essaiPriceEntry);

  const readFile = (file) =>
    new Promise((resolve) => {
      if (!file.type.startsWith("image/")) return resolve(null);
      if (file.size > 5 * 1024 * 1024) return resolve(null);
      const reader = new FileReader();
      reader.onload = async (e) => {
        const compressed = await compressImage(e.target.result);
        resolve({ id: `${file.name}-${Date.now()}`, preview: compressed });
      };
      reader.readAsDataURL(file);
    });

  const addFiles = async (files) => {
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) return;
    const toProcess = Array.from(files).slice(0, remaining);
    const results = await Promise.all(toProcess.map(readFile));
    setPhotos((prev) => [...prev, ...results.filter(Boolean)]);
  };

  const removePhoto = (id) => setPhotos((prev) => prev.filter((p) => p.id !== id));

  const erreursActivite = () => {
    const e = {};
    if (!title.trim()) e.title = t("pub.err.titre");
    if (!prix || prix <= 0) e.priceEntry = t("ppa.err.prix");
    if (photos.length === 0) e.photos = t("ppa.err.photo");
    if (essaiDisponible && essaiPriceEntry !== "" && !(prixEssai > 0)) e.essaiPriceEntry = t("ppa.err.prixEssai");
    const age = Number(ageMin);
    if (ageMin === "" || !Number.isInteger(age) || age < 0 || age > 99) e.ageMin = t("ppa.err.age");
    if (INCLUS_ACTIVITE.some(([k]) => inclus[k] == null)) e.inclus = t("ppa.err.inclus");
    if (pointRendezVous.trim().length < 3) e.pointRendezVous = t("ppa.err.rdv");
    if (debutantAccepte == null) e.debutantAccepte = t("ppa.err.debutant");
    if (!horaires.jours.length) e.horaires = t("ppa.err.jour");
    else if (!horaires.debut || !horaires.fin || horaires.debut >= horaires.fin) e.horaires = t("ppa.err.heures");
    return e;
  };

  const haut = () => window.scrollTo?.({ top: 0, behavior: "smooth" });
  // Suivant : seules les erreurs de l'étape en cours bloquent.
  const suivant = () => {
    const e = Object.fromEntries(Object.entries(erreursActivite()).filter(([k]) => (ETAPE_ERREUR[k] || 1) === etape));
    setErrors(e);
    if (Object.keys(e).length) return;
    setEtape((n) => Math.min(n + 1, ETAPES_ACTIVITE.length));
    haut();
  };
  const precedent = () => { setErrors({}); setEtape((n) => Math.max(n - 1, 1)); haut(); };

  const handleSubmit = async () => {
    if (submitting) return;
    // Publier contrôle toute la fiche et ramène à la première étape incomplète.
    const e = erreursActivite();
    setErrors(e);
    const premiere = premiereEtapeEnErreur(e, ETAPE_ERREUR);
    if (premiere) { setEtape(premiere); haut(); return; }
    setSubmitting(true);
    try {
      const saved = await addActivity({
        activityType, title: title.trim(), description: description.trim(),
        price: prix, priceUnit,
        ficheActivite: 2,
        ageMin: Number(ageMin),
        inclus,
        pointRendezVous: pointRendezVous.trim(),
        debutantAccepte,
        restrictions: restrictions.trim(),
        horaires,
        langues,
        currency: priceCurrency !== "USD" ? priceCurrency : null,
        priceEntered: priceEntry !== "" ? Number(priceEntry) : null,
        priceEntryCurrency: priceCurrency,
        durationMinutes: Number(durationMinutes) || 60,
        capacity: Number(capacity) || 1,
        essaiDisponible,
        weatherDependent,
        essaiDurationMinutes: Number(essaiDurationMinutes) || 30,
        // Tous les montants dans la devise de saisie (`prixDevise`) : le
        // serveur les enregistre dans la devise du pays, sans aller-retour USD.
        prixDevise: priceCurrency,
        essaiPrice: essaiDisponible && prixEssai != null ? prixEssai : null,
        // Seulement par personne : un forfait par sortie ne se dégresse pas au
        // nombre de participants, et le serveur ignore les paliers dans ce cas.
        tarifsGroupe: priceUnit === "per_person"
          ? paliers
              .filter((p) => p.aPartirDe !== "" && p.prixEntry !== "")
              .map((p) => ({
                aPartirDe: Number(p.aPartirDe),
                prixParPersonne: Number(p.prixEntry),
              }))
          : [],
        ville: ville.trim(), adresse: adresse.trim(),
        images: photos.map((p) => p.preview),
        thumbnail: photos[0]?.preview || null,
        businessId: businessId || undefined,
      });
      setResult(saved);
      success(saved?.status === "approved" ? t("ppa.activitePubliee") : t("ppa.activiteEnregistree"));
    } catch (err) {
      const r = refusPublication(err, user);
      if (r) { setRefus(r); error(r.message); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      error(err.message || t("ppa.erreurEnvoi"));
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className={styles.page}>
        <div className={styles.resultCard}>
          <div className={styles.resultIcon}>{result.status === "approved" ? "✅" : "⏳"}</div>
          <h2 className={styles.resultTitle}>
            {result.status === "approved" ? t("ppa.publiee") : t("ppa.enVerification")}
          </h2>
          <p className={styles.resultDesc}>
            {result.status === "approved"
              ? t("ppa.visibleActivite")
              : t("ppa.enregistree")}
          </p>
          <div className={styles.resultActions}>
            <button type="button" className={styles.primaryBtn} onClick={() => navigate("/vendor/dashboard")}>
              {t("ppa.allerTdb")}
            </button>
            <button type="button" className={styles.secondaryBtn} onClick={() => { setResult(null); setTitle(""); setPhotos([]); setEtape(1); }}>
              {t("ppa.autreActivite")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1><Ico e="🎈" /> {t("ppa.titreActivite")}</h1>
        <p>{t("pub.etapeSur", { n: etape, total: ETAPES.length, label: ETAPES[etape - 1].label })}</p>
      </div>

      <RefusPublication refus={refus} />
      {!refus && <AvertissementQuota secteur="loisirs" />}

      <FriseEtapes etapes={ETAPES} etape={etape} />

      <div key={etape}>
        {etape === 1 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.typeActivite")}</h2>
              <div className={styles.typeActiviteGrid}>
                {ACTIVITY_TYPES.map((ty) => (
                  <button key={ty} type="button"
                    className={`${styles.adTypeCard} ${activityType === ty ? styles.adTypeActive : ""}`}
                    onClick={() => setActivityType(ty)}>
                    <div className={styles.adTypeIcon}>{ACTIVITY_TYPE_ICONS[ty] || "🎟️"}</div>
                    <h3>{libelleOu(t, `activity.${ty}`, ACTIVITY_TYPE_LABELS[ty] || ty)}</h3>
                  </button>
                ))}
              </div>
            </div>
            {businesses.length > 0 && (
              <div className={styles.card}>
                <h2 className={styles.cardTitle}>{t("ppa.entreprise")}</h2>
                <select className={styles.field} value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                  <option value="">{t("ppa.comptePerso")}</option>
                  {businesses.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                </select>
              </div>
            )}
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.informations")}</h2>
              <label className={styles.field}>
                <span>{t("ppa.titre")}</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("ppa.titreActiviteEx")} />
              </label>
              {errors.title && <p className={styles.err}>{errors.title}</p>}
              <label className={styles.field}>
                <span>{t("ppa.description")}</span>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
              </label>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.ville")}</span>
                  <input value={ville} onChange={(e) => setVille(e.target.value)} />
                </label>
                <label className={styles.field}>
                  <span>{t("ppa.adresse")}</span>
                  <input value={adresse} onChange={(e) => setAdresse(e.target.value)} />
                </label>
              </div>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.dureeSession")}</span>
                  <input type="number" min="1" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
                </label>
                <label className={styles.field}>
                  <span>{t("ppa.capacite")}</span>
                  <input type="number" min="1" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                </label>
              </div>
              <div className={styles.field}>
                <span>{t("ppa.langues")}</span>
                <div className={styles.checkboxRow} style={{ flexWrap: "wrap" }}>
                  {LANGUES_ACTIVITE.map(([code, lib]) => {
                    const on = langues.includes(code);
                    return (
                      <label key={code} className={`${styles.checkItem} ${on ? styles.checkActive : ""}`}>
                        <input type="checkbox" checked={on} onChange={() => basculerLangue(code)} />
                        {libelleOu(t, `langueParlee.${lib}`, lib)}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}
        {etape === 2 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.basClient")}</h2>
              <p className={styles.hint} style={{ marginTop: 0 }}>{t("ppa.basClientAide")}</p>

              <label className={styles.field}>
                <span>{t("ppa.ageMin")}</span>
                <div className={styles.inputAffix} style={{ maxWidth: 220 }}>
                  <input id="act-age" type="number" min="0" max="99" value={ageMin} onChange={(e) => setAgeMin(e.target.value)} placeholder={t("ppa.ageEx")} />
                  <span>{t("pub.ans")}</span>
                </div>
              </label>
              {errors.ageMin && <p className={styles.err}>{errors.ageMin}</p>}

              <div className={styles.field}>
                <span>{t("ppa.inclusPrix")}</span>
                {INCLUS_ACTIVITE.map(([k, libFr]) => { const lib = libelleOu(t, `ppa.inclus.${k}`, libFr); return (
                  <div key={k} role="radiogroup" aria-label={lib} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, minHeight: 44 }}>
                    <strong style={{ minWidth: 190, fontWeight: 500 }}>{lib}</strong>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name={`act-inclus-${k}`} checked={inclus[k] === true} onChange={() => setInclus((p) => ({ ...p, [k]: true }))} />
                      {t("ppa.inclus")}
                    </label>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name={`act-inclus-${k}`} checked={inclus[k] === false} onChange={() => setInclus((p) => ({ ...p, [k]: false }))} />
                      {t("ppa.nonInclus")}
                    </label>
                  </div>
                ); })}
              </div>
              {errors.inclus && <p className={styles.err}>{errors.inclus}</p>}

              <label className={styles.field}>
                <span>{t("ppa.rdv")}</span>
                <input id="act-rdv" value={pointRendezVous} maxLength={200} onChange={(e) => setPointRendezVous(e.target.value)} placeholder={t("ppa.rdvEx")} />
              </label>
              {errors.pointRendezVous && <p className={styles.err}>{errors.pointRendezVous}</p>}

              <div className={styles.field}>
                <span>{t("ppa.niveau")}</span>
                <div role="radiogroup" aria-label={t("ppa.niveauAria")} style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                  <label className={styles.checkboxRow}>
                    <input type="radio" name="act-debutant" checked={debutantAccepte === true} onChange={() => setDebutantAccepte(true)} />
                    {t("ppa.debutants")}
                  </label>
                  <label className={styles.checkboxRow}>
                    <input type="radio" name="act-debutant" checked={debutantAccepte === false} onChange={() => setDebutantAccepte(false)} />
                    {t("ppa.experience")}
                  </label>
                </div>
              </div>
              {errors.debutantAccepte && <p className={styles.err}>{errors.debutantAccepte}</p>}

              <label className={styles.field}>
                <span>{t("ppa.restrictions")}</span>
                <input id="act-restrictions" value={restrictions} maxLength={300} onChange={(e) => setRestrictions(e.target.value)} placeholder={t("ppa.restrictionsEx")} />
              </label>
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.meteo")}</h2>
              <label className={styles.switchLabel}>
                <input type="checkbox" className={styles.switchInput}
                  checked={weatherDependent ?? WEATHER_DEPENDENT_TYPES.includes(activityType)}
                  onChange={(e) => setWeatherDependent(e.target.checked)} />
                <span className={styles.switchSlider} />
                {t("ppa.meteoSwitch")}
              </label>
              <p className={styles.hint} style={{ marginTop: 8 }}>{libelleOu(t, "ab.weatherText", WEATHER_CONDITION_TEXT)}</p>
            </div>
          </>
        )}
        {etape === 3 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.tarification")}</h2>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.prix")}</span>
                  <div className={styles.inputAffix}>
                    <input id="act-prix" type="number" min="0" value={priceEntry} onChange={(e) => setPriceEntry(e.target.value)} placeholder={exemple("prix")} />
                    <span>{priceCurrency}</span>
                  </div>
                  <small className={styles.hint}>{t("ppa.devisePays", { d: priceCurrency })}</small>
                </label>
                <label className={styles.field}>
                  <span>{t("ppa.unite")}</span>
                  <select value={priceUnit} onChange={(e) => setPriceUnit(e.target.value)}>
                    <option value="per_person">{t("ppa.parPersonne")}</option>
                    <option value="per_session">{t("ppa.parSortie")}</option>
                  </select>
                </label>
              </div>
              {errors.priceEntry && <p className={styles.err}>{errors.priceEntry}</p>}
              {priceUnit === "per_person" && (
                <>
                  <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "18px 0 6px" }}>
                    {t("ppa.tarifsGroupe")}{" "}
                    <small style={{ fontWeight: 400, color: "#6d7a95" }}>{t("fp.inclusPro")}</small>
                  </h3>
                  <p style={{ fontSize: ".82rem", color: "#6d7a95", margin: "0 0 10px" }}>
                    {t("ppa.tarifsGroupeAide")}
                  </p>
                  {paliers.map((p, i) => (
                    <div key={i} className={styles.ligneRepetable}>
                      <label className={styles.field}>
                        <span>{t("ppa.aPartirDe")}</span>
                        <input type="number" min="2" value={p.aPartirDe} onChange={(e) => setPalierField(i, "aPartirDe", e.target.value)} placeholder={t("pub.exN", { n: 6 })} />
                      </label>
                      <label className={styles.field}>
                        <span>{t("ppa.prixParPersonne", { d: priceCurrency })}</span>
                        <input type="number" min="0" value={p.prixEntry} onChange={(e) => setPalierField(i, "prixEntry", e.target.value)} placeholder={exemple("groupe")} />
                      </label>
                      <button type="button" className={styles.secondaryBtn} onClick={() => setPaliers((prev) => prev.filter((_, idx) => idx !== i))} aria-label={t("fp.retirerPalier")}>✕</button>
                    </div>
                  ))}
                  <button type="button" className={styles.secondaryBtn}
                    onClick={() => setPaliers((prev) => [...prev, { aPartirDe: "", prixEntry: "" }])}
                    disabled={paliers.length >= 6}>
                    {t("ppa.ajouterPalier")}
                  </button>
                </>
              )}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.horaires")}</h2>
              <div className={styles.checkboxRow} style={{ flexWrap: "wrap" }}>
                {JOURS.map(([j, l]) => {
                  const on = horaires.jours.includes(j);
                  return (
                    <label key={j} className={`${styles.checkItem} ${on ? styles.checkActive : ""}`}>
                      <input type="checkbox" checked={on} onChange={() => basculerJour(j)} />
                      {libelleOu(t, `pub.jour.${j}`, l)}
                    </label>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                <label htmlFor="act-h-debut" className={styles.hint}>{t("pub.de")}</label>
                <input id="act-h-debut" type="time" value={horaires.debut} style={{ maxWidth: 140 }}
                  onChange={(e) => setHoraires((h) => ({ ...h, debut: e.target.value }))} />
                <label htmlFor="act-h-fin" className={styles.hint}>{t("pub.a")}</label>
                <input id="act-h-fin" type="time" value={horaires.fin} style={{ maxWidth: 140 }}
                  onChange={(e) => setHoraires((h) => ({ ...h, fin: e.target.value }))} />
              </div>
              <p className={styles.hint} style={{ marginTop: 8 }}>
                {t("ppa.horairesAide")}
              </p>
              {errors.horaires && <p className={styles.err}>{errors.horaires}</p>}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.essai")}</h2>
              <label className={styles.switchLabel}>
                <input type="checkbox" className={styles.switchInput} checked={essaiDisponible}
                  onChange={(e) => setEssaiDisponible(e.target.checked)} />
                <span className={styles.switchSlider} />
                {t("ppa.essaiSwitch")}
              </label>
              {essaiDisponible && (
                <div className={styles.grid2} style={{ marginTop: 12 }}>
                  <label className={styles.field}>
                    <span>{t("ppa.dureeEssai")}</span>
                    <input type="number" min="1" value={essaiDurationMinutes} onChange={(e) => setEssaiDurationMinutes(e.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span>{t("ppa.prixEssai", { d: priceCurrency })}</span>
                    <input type="number" min="0" value={essaiPriceEntry} onChange={(e) => setEssaiPriceEntry(e.target.value)} />
                  </label>
                </div>
              )}
              {errors.essaiPriceEntry && <p className={styles.err}>{errors.essaiPriceEntry}</p>}
            </div>
          </>
        )}
        {etape === 4 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.photos")}</h2>
              <div className={styles.photoGrid}>
                {photos.map((p) => (
                  <div key={p.id} className={styles.previewBox}>
                    <img src={p.preview} alt="" className={styles.previewImg} />
                    <button type="button" className={styles.photoRemove} onClick={() => removePhoto(p.id)}>✕</button>
                  </div>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <label className={styles.photoAdd}>
                    <input type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
                    <span className={styles.dropIcon}><Ico e="📷" /></span>
                    <span className={styles.dropTitle}>{t("pub.ajouter")}</span>
                  </label>
                )}
              </div>
              {errors.photos && <p className={styles.err}>{errors.photos}</p>}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.apercu")}</h2>
              <ul className={styles.hint} style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
                <li><strong>{title.trim() || t("ppa.sansTitre")}</strong> — {libelleOu(t, `activity.${activityType}`, ACTIVITY_TYPE_LABELS[activityType] || activityType)}{ville.trim() ? ` · ${ville.trim()}` : ""}</li>
                <li>{prix > 0 ? `${prix} ${priceCurrency} ${priceUnit === "per_person" ? t("ppa.parPersonneMin") : t("ppa.parSortieMin")}` : t("ppa.prixARenseigner")} · {Number(durationMinutes) || 60} min · {t("ppa.participantsMax", { n: Number(capacity) || 1 })}</li>
                <li>{t("ppa.apAge")} {ageMin === "" ? "—" : t("ppa.nAns", { n: ageMin })} · {debutantAccepte == null ? t("ppa.niveauAPreciser") : debutantAccepte ? t("ppa.debutantsMin") : t("ppa.experienceMin")}</li>
                <li>{t("ppa.apInclus")} {INCLUS_ACTIVITE.filter(([k]) => inclus[k]).map(([k, l]) => libelleOu(t, `ppa.inclus.${k}`, l)).join(", ") || t("ppa.rienCoche")}</li>
                <li>{t("ppa.apRdv")} {pointRendezVous.trim() || "—"}</li>
                <li>{t("ppa.apHoraires")} {horaires.jours.map((j) => libelleOu(t, `pub.jour.${j}`, JOURS.find(([k]) => k === j)?.[1])).join(", ")} · {horaires.debut}–{horaires.fin}</li>
                {langues.length > 0 && <li>{t("ppa.apLangues")} {langues.map((c) => { const l = LANGUES_ACTIVITE.find(([k]) => k === c)?.[1]; return libelleOu(t, `langueParlee.${l}`, l); }).join(", ")}</li>}
              </ul>
            </div>
          </>
        )}
      </div>

      <NavEtapes etape={etape} total={ETAPES_ACTIVITE.length} onPrecedent={precedent} onSuivant={suivant}
        onPublier={handleSubmit} envoi={submitting} libellePublier={t("ppa.publierActivite")}
        retour={<Link to="/vendor" className={styles.prevBtn}>{t("ppa.retour")}</Link>} />
    </div>
  );
};

export default ActivitySubmit;
