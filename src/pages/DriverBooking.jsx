import Ico from "../components/Icone/Ico";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import ReportButton from "../components/ReportButton/ReportButton";
import PriceTag from "../components/PriceTag/PriceTag";
import styles from "./Booking.module.css";
import dbStyles from "./DriverBooking.module.css";
import { MESSAGE_ESPECES } from "../constants/paiement";
import { BandeauDemo } from "../components/BadgeDemo/BadgeDemo";
import { adresseDePosition, getCurrentPosition, messageErreurPosition, permissionPosition } from "../utils/geo";
import { destinationRequise, estZoneAeroport } from "../constants/parcoursChauffeur";

const DriverBooking = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getItemById } = useVehicles();
  const { user, token } = useAuth();
  const { success, error } = useToast();

  // Fiche absente du catalogue chargé (filtré par pays du visiteur depuis le
  // 2026-10-09, ou lien direct avant chargement) : on la lit directement.
  const depuisCatalogue = getItemById(id);
  const [lue, setLue] = useState(null);
  // Règle d'annulation commune aux chauffeurs (exploitant, 2026-12-12),
  // montrée AVANT la réservation — renvoyée par la fiche publique.
  const [annulation, setAnnulation] = useState(null);
  useEffect(() => {
    if (!id) return;
    // Toujours lue : la fiche publique porte la fiche complète (heures,
    // ce que comprend le prix…) et la règle d'annulation.
    fetch(`/api/drivers/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.driver) setLue(d.driver); if (d?.annulation) setAnnulation(d.annulation); })
      .catch(() => {});
  }, [id]);
  const driver = depuisCatalogue ? { ...depuisCatalogue, ...(lue || {}) } : lue;
  const [passagers, setPassagers] = useState("");
  const [bagages, setBagages] = useState("");
  const [numeroVol, setNumeroVol] = useState("");

  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName,  setLastName]  = useState(user?.lastName  || "");
  const [email,     setEmail]     = useState(user?.email     || "");
  const [phone,     setPhone]     = useState(user?.phone     || "");
  // Coordonnées pré-remplies (22/12/2026) : le compte arrive souvent après
  // l'ouverture de la page — on complète les champs encore vides seulement.
  useEffect(() => {
    if (!user) return;
    setFirstName((v) => v || user.firstName || "");
    setLastName((v) => v || user.lastName || "");
    setEmail((v) => v || user.email || "");
    setPhone((v) => v || user.phone || "");
  }, [user]);
  // Documents liés à LA RÉSERVATION (restructuration 2026-09, même principe
  // que Booking.jsx) : un chauffeur professionnel conduit à la place du
  // client — seule la pièce d'identité est demandée, jamais de permis
  // (voir eligibilityEngine.js, bookingType "chauffeur" avec withDriver:true).
  // Demandée en dernière étape, pour conclure la réservation.
  const [missionDate, setMissionDate] = useState("");
  const [missionTime, setMissionTime] = useState("");
  const [lieuDepart,  setLieuDepart]  = useState("");
  // Destination et consignes (2026-12-10) : le chauffeur les voyait dans sa
  // mission (« Départ → Destination ») mais le client ne pouvait pas les saisir.
  const [destination, setDestination] = useState("");
  const [notes,       setNotes]       = useState("");
  // Coordonnées : déjà connues pour un client connecté — repliées en une
  // ligne, modifiables. Dépliées si l'une manque.
  const [editerCoordonnees, setEditerCoordonnees] = useState(false);
  // Unité de facturation : à l'heure, à la demi-journée ou à la journée —
  // choisie parmi celles que le chauffeur tarife (2026-09-14 : auparavant seul
  // le tarif horaire était réservable en ligne).
  const [unite,     setUnite]     = useState(null);
  const [quantite,  setQuantite]  = useState(1);
  const [zone,      setZone]      = useState("");
  // Position du point de prise en charge (facultative) : permet au client de
  // suivre le chauffeur sur la carte, distance et heure d'arrivée comprises.
  const [positionDepart, setPositionDepart] = useState(null);
  const [geoEnCours, setGeoEnCours] = useState(false);
  const [geoErreur, setGeoErreur] = useState("");
  const [occupiedSlots, setOccupiedSlots] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  // CV (exploitant, 14/12/2026) : plus dans la fiche publique. Lu à part,
  // pour l'admin, le chauffeur lui-même ou le client dont la réservation a été
  // acceptée ; les autres voient seulement « CV fourni ».
  const [cvUrl, setCvUrl] = useState(null);
  const cvFourni = driver?.cvFourni === true;
  useEffect(() => {
    if (!id || !token || !cvFourni) { setCvUrl(null); return undefined; }
    let actif = true;
    fetch(`/api/drivers/${id}/cv`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (actif) setCvUrl(d?.cv || null); })
      .catch(() => {});
    return () => { actif = false; };
  }, [id, token, cvFourni]);
  const ouvrirCv = (e) => {
    // Ancien CV en base64 : un onglet ne s'ouvre pas sur une adresse data:.
    if (!cvUrl?.startsWith("data:")) return;
    e.preventDefault();
    try {
      const [entete, donnees] = cvUrl.split(",");
      const octets = Uint8Array.from(atob(donnees), (c) => c.charCodeAt(0));
      const type = entete.slice(5).split(";")[0] || "application/pdf";
      window.open(URL.createObjectURL(new Blob([octets], { type })), "_blank", "noopener");
    } catch { /* CV illisible */ }
  };

  // Créneaux déjà réservés pour ce chauffeur — permet d'avertir le client
  // avant soumission plutôt que de découvrir le conflit après coup (le
  // serveur reste seul garant : voir bookingController.createBooking).
  useEffect(() => {
    if (!id) return;
    fetch(`/api/bookings/driver/${id}/occupied-slots`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.occupied) setOccupiedSlots(d.occupied); })
      .catch(() => {});
  }, [id]);

  // ── Position du client (2026-12-10, demande de l'exploitant) ─────────────
  // Lue AUTOMATIQUEMENT à l'ouverture (sauf refus déjà donné), traduite en
  // adresse lisible pour le lieu de prise en charge, sans jamais écraser ce
  // que le client a tapé. Le bouton relance la même lecture à la demande.
  // `auto` : pas de message d'erreur (le client n'a rien demandé).
  const lieuAutoRef = useRef("");
  const localiser = useCallback((auto = false) => {
    setGeoEnCours(true);
    setGeoErreur("");
    getCurrentPosition(
      async (pos) => {
        const c = pos.coords || pos;
        const point = { lat: c.latitude, lng: c.longitude };
        if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) { setGeoEnCours(false); return; }
        setPositionDepart({ ...point, precision: Number.isFinite(c.accuracy) ? Math.round(c.accuracy) : null });
        const adresse = await adresseDePosition(point.lat, point.lng).catch(() => null);
        const libelle = adresse || "Ma position (point GPS envoyé au chauffeur)";
        // Remplace un libellé posé par une lecture précédente, jamais une saisie.
        setLieuDepart((avant) => (!avant.trim() || avant === lieuAutoRef.current ? libelle : avant));
        lieuAutoRef.current = libelle;
        setGeoEnCours(false);
      },
      (err) => {
        setGeoEnCours(false);
        if (!auto) { const m = messageErreurPosition(err); setGeoErreur(m); error(m); }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }, [error]);
  const dejaLocalise = useRef(false);
  const avecFiche = !!driver && !driver.demo;
  useEffect(() => {
    if (!avecFiche || dejaLocalise.current) return;
    dejaLocalise.current = true;
    permissionPosition().then((etat) => { if (etat !== "denied") localiser(true); });
  }, [avecFiche, localiser]);

  const missionStart = useMemo(() => {
    if (!missionDate || !missionTime) return null;
    const dt = new Date(`${missionDate}T${missionTime}`);
    return isNaN(dt.getTime()) ? null : dt;
  }, [missionDate, missionTime]);

  // Unités de facturation proposées par CE chauffeur (mêmes règles que le
  // serveur, bookingController type "chauffeur") : chaque unité a son tarif,
  // jamais de repli d'une unité sur l'autre (le tarif journée × heures
  // surfacturait ×24).
  // Transfert à prix fixe (2026-11-30) en tête : c'est la formule la plus
  // demandée (aéroport, gare) et la seule au prix connu d'avance.
  const forfait = driver?.forfaitTransfert?.actif && Number(driver.forfaitTransfert.prix) > 0 ? driver.forfaitTransfert : null;
  const UNITES = [
    ...(forfait ? [{ key: "transfert", label: forfait.libelle ? `Transfert · ${forfait.libelle}` : "Transfert à prix fixe", tarif: Number(forfait.prix), entered: forfait.prixEntered, heures: Number(forfait.dureeHeures) || 2, unitLabel: "trajet", max: 2 }] : []),
    { key: "heure",       label: "À l'heure",        tarif: Number(driver?.tarifHeure) || 0,       entered: driver?.tarifHeureEntered,       heures: 1,  unitLabel: "heure",        max: 24 },
    { key: "demi_journee", label: "Demi-journée",     tarif: Number(driver?.tarifDemiJournee) || 0, entered: driver?.tarifDemiJourneeEntered, heures: 4,  unitLabel: "demi-journée", max: 14 },
    { key: "journee",      label: "Journée complète", tarif: Number(driver?.tarif) || 0,            entered: driver?.tarifEntered,            heures: 24, unitLabel: "jour",         max: 31 },
    { key: "mois",         label: "Au mois",          tarif: Number(driver?.tarifMois) || 0,        entered: driver?.tarifMoisEntered,        heures: 24 * 30, unitLabel: "mois",    max: 12 },
  ].filter((u) => u.tarif > 0);
  const uniteActive = UNITES.find((u) => u.key === unite) || UNITES[0] || null;
  const qte = Math.max(1, Math.floor(Number(quantite) || 1));
  const heures = uniteActive ? uniteActive.heures * qte : 0;
  // Zone tarifaire (supplément UNE fois par mission, même règle que le
  // serveur). Le choix n'était proposé nulle part : le supplément configuré
  // par le chauffeur ne s'appliquait jamais (2026-11-30).
  const zones = Array.isArray(driver?.zonesTarifaires) ? driver.zonesTarifaires : [];
  const zoneActive = zones.find((z) => z.nom === zone) || null;
  const supplement = zoneActive ? Number(zoneActive.supplement) || 0 : 0;
  const prixFormule = uniteActive ? uniteActive.tarif * qte : 0;
  const total = uniteActive ? prixFormule + supplement : 0;
  // Lot D (test réel du 2026-12-11) : destination obligatoire pour un
  // transfert ou une zone aéroport ; transfert à prix fixe suggéré si le client
  // choisit une zone aéroport à l'heure.
  const destinationObligatoire = destinationRequise(uniteActive?.key, zoneActive?.nom);
  const suggererTransfert = !!forfait && uniteActive?.key !== "transfert" && estZoneAeroport(zoneActive?.nom);
  // Multiplier le montant SAISI (pas l'USD reconverti) préserve l'exactitude —
  // même principe que PriceTag (voir son commentaire) appliqué à un total calculé.
  // Avec un supplément (stocké en USD seulement), on repasse par l'USD.
  const enteredTotal = uniteActive && uniteActive.entered != null && !supplement ? uniteActive.entered * qte : null;

  const missionEnd = useMemo(() => {
    if (!missionStart) return null;
    return new Date(missionStart.getTime() + (Number(heures) || 0) * 3600000);
  }, [missionStart, heures]);

  const slotConflict = useMemo(() => {
    if (!missionStart || !missionEnd) return null;
    return occupiedSlots.find((s) => new Date(s.date) < missionEnd && new Date(s.dateFin) > missionStart) || null;
  }, [missionStart, missionEnd, occupiedSlots]);

  if (!driver) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 className={dbStyles.driverName}>Chauffeur introuvable</h1>
        <p className={dbStyles.driverSubtitle}>Ce chauffeur n'est plus disponible ou n'existe pas.</p>
        <Link to="/catalogue?mode=Chauffeur" className={dbStyles.notFoundLink}>← Retour aux chauffeurs</Link>
      </div>
    );
  }


  const handleSubmit = async () => {
    if (submitting) return;
    // POST /api/bookings exige un compte (routes/bookings.js) : sans ce
    // renvoi, un visiteur non connecté recevait « Token manquant » en toast
    // (Booking.jsx avait déjà ce garde, pas les autres tunnels).
    if (!token) {
      navigate("/login", { state: { from: { pathname: window.location.pathname + window.location.search } } });
      return;
    }
    if (!uniteActive) {
      error("Ce chauffeur n'a pas encore de tarif réservable en ligne.");
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim()) {
      error("Veuillez remplir toutes vos informations.");
      return;
    }
    if (!missionStart) {
      error("Veuillez choisir la date et l'heure de la mission.");
      return;
    }
    if (missionStart < new Date()) {
      error("La date de la mission ne peut pas être dans le passé.");
      return;
    }
    if (destinationObligatoire && !destination.trim()) {
      error("Indiquez la destination : elle est obligatoire pour un transfert ou une course vers l'aéroport.");
      return;
    }
    if (!Number.isFinite(Number(quantite)) || Number(quantite) <= 0) {
      error(`Nombre de ${uniteActive.unitLabel}s invalide.`);
      return;
    }
    if (slotConflict) {
      error("Ce chauffeur est déjà réservé sur ce créneau. Choisissez une autre date/heure.");
      return;
    }

    setSubmitting(true);
    try {
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/bookings", {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "chauffeur",
          driverId: id,
          clientInfo: { firstName, lastName, email, phone },
          chauffeur: {
            date: missionStart.toISOString(), unite: uniteActive.key, quantite: qte, heures,
            lieuDepart: lieuDepart.trim() || undefined,
            destination: destination.trim() || undefined,
            notes: notes.trim() || undefined,
            passagers: passagers !== "" ? Number(passagers) : undefined,
            bagages: bagages !== "" ? Number(bagages) : undefined,
            numeroVol: numeroVol.trim() || undefined,
            lieuDepartPosition: positionDepart || undefined,
            zone: zoneActive ? zoneActive.nom : undefined,
          },
          // Chauffeur = espèces auprès du partenaire (TYPES_ESPECES_UNIQUEMENT,
          // règle serveur) : aucun choix à faire ici.
          payment: { method: "cash" },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur lors de la réservation.");

      // Transmission directe (2026-09-14) : la demande part chez le
      // partenaire à l'instant, sans validation admin — voir
      // bookingController.createBooking (type "chauffeur").
      success("Demande transmise au partenaire ! Il vous répond dans les plus brefs délais.");
      navigate("/booking/success", {
        state: { booking: data.booking, payment: { paymentMethod: "cash" } },
      });
    } catch (err) {
      error(err.message || "Erreur lors de la réservation.");
    } finally {
      setSubmitting(false);
    }
  };

  // Annonce de démonstration : explication, aucun formulaire (le serveur
  // refuserait de toute façon : ANNONCE_DEMONSTRATION).
  if (driver?.demo) {
    return (
    <div className={styles.content} style={{ maxWidth: 640, margin: "32px auto" }}>
        <BandeauDemo />
      </div>
    );
  }

  return (
    <div className={styles.content} style={{ maxWidth: 640, margin: "32px auto" }}>
      <Link to="/catalogue?mode=Chauffeur" className={dbStyles.backLink}>← Tous les chauffeurs</Link>

      {/* Résumé chauffeur */}
      <div className={dbStyles.driverSummary}>
        {driver.profilePhoto || driver.images?.[0]
          ? <img src={driver.profilePhoto || driver.images[0]} alt={`${driver.firstName} ${driver.lastName}`} className={dbStyles.driverAvatar} />
          : <div className={dbStyles.driverAvatarFallback}><Ico e="🧑‍✈️" /></div>
        }
        <div>
          <strong className={dbStyles.driverName}>{driver.firstName} {driver.lastName}</strong>
          <p className={dbStyles.driverSubtitle}>{driver.title || "Chauffeur professionnel"}</p>
          {/* Chauffeur d'une société (24/12/2026) : le client sait avec qui il
              traite — la société confirme la course et en répond. */}
          {driver.societe?.nom && (
            <p className={dbStyles.driverSubtitle}>
              Chauffeur de <strong>{driver.societe.nom}</strong>{driver.societe.entrepriseVerifiee ? " · Entreprise vérifiée" : ""} — la société confirme votre course.
            </p>
          )}
          <p className={dbStyles.driverMeta}>
            <Ico e="📍" /> {driver.zone || driver.ville || "—"} · {driver.experience || 0} ans d'expérience
            {driver.noteMoyenne > 0 && <> · <Ico e="⭐" /> {driver.noteMoyenne.toFixed(1)} ({driver.nombreAvis || 0})</>}
          </p>
          <p className={dbStyles.driverMetaTop}>
            {driver.vehiculePersonnel ? `Avec véhicule${driver.typeVehicule ? ` (${driver.typeVehicule})` : ""}` : "Sans véhicule — conduit votre véhicule"}
          </p>
          {driver.langues?.length > 0 && (
            <p className={dbStyles.driverMetaTop}><Ico e="💬" /> {driver.langues.join(", ")}</p>
          )}
          {/* Délai médian MESURÉ sur ses dernières demandes (au moins 3) — rien
              n'est affiché tant qu'il n'y en a pas assez. */}
          {driver.delaiReponse?.libelle && (
            <p className={dbStyles.driverMetaTop} style={driver.delaiReponse.repondVite ? { color: "#15803d", fontWeight: 700 } : undefined}>
              {driver.delaiReponse.repondVite ? "⚡ " : "⏱ "}Répond en général {driver.delaiReponse.libelle}
            </p>
          )}
        </div>
        <div className={dbStyles.reportWrap}>
          <ReportButton targetType="driver" targetId={driver._id || driver.id} compact />
        </div>
      </div>

      {/* Badges de vérification — booléens calculés côté serveur (getDrivers),
          jamais les documents/images bruts (identité, permis) qui restent
          strictement privés et visibles uniquement par l'admin. */}
      {(driver.identityVerified || driver.licenseVerified || driver.identityProvided || driver.licenseProvided || driver.cvFourni || cvUrl) && (
        <div className={dbStyles.badges}>
          {driver.identityVerified ? (
            <span className={dbStyles.badgeVerified}>✓ Identité vérifiée</span>
          ) : driver.identityProvided && (
            <span className={dbStyles.badgeVerified}><Ico e="📄" /> Identité fournie</span>
          )}
          {driver.licenseVerified ? (
            <span className={dbStyles.badgeVerified}>✓ Permis vérifié</span>
          ) : driver.licenseProvided && (
            <span className={dbStyles.badgeVerified}><Ico e="📄" /> Permis fourni</span>
          )}
          {cvUrl ? (
            <a href={cvUrl} onClick={ouvrirCv} target="_blank" rel="noopener noreferrer" className={dbStyles.badgeCv} data-testid="voir-cv">
              <Ico e="📄" /> Voir le CV
            </a>
          ) : driver.cvFourni && (
            <span className={dbStyles.badgeVerified} title="Le CV est visible après acceptation de votre réservation" data-testid="cv-fourni">
              <Ico e="📄" /> CV fourni
            </span>
          )}
        </div>
      )}

      {driver.description && (
        <p className={dbStyles.description}>{driver.description}</p>
      )}

      {/* Photos du véhicule (chauffeur avec véhicule) */}
      {driver.vehiculePersonnel && Array.isArray(driver.images) && driver.images.length > 0 && (
        <div className={dbStyles.vehiclePhotos}>
          <h2 className={dbStyles.vehiclePhotosTitle}>Photos du véhicule</h2>
          <div className={dbStyles.vehiclePhotosGrid}>
            {driver.images.map((src, i) => (
              <img key={i} src={src} alt={`Véhicule ${i + 1}`} className={dbStyles.vehiclePhotoImg} loading="lazy" decoding="async" />
            ))}
          </div>
        </div>
      )}

      {/* Ce que le client réserve, dit AVANT (fiche complète, 2026-12-12). */}
      <div className={dbStyles.fieldBlockTight} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: 14 }}>
        <h2 className={dbStyles.fieldLabel} style={{ margin: "0 0 6px" }}>Bon à savoir avant de réserver</h2>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: ".9rem", color: "#334155", lineHeight: 1.6 }}>
          {driver.inclus && ["carburant", "peage", "parking"].some((c) => typeof driver.inclus[c] === "boolean") && (
            <li>
              {[["carburant", "carburant"], ["peage", "péages"], ["parking", "parking"]]
                .filter(([c]) => typeof driver.inclus[c] === "boolean")
                .map(([c, l]) => `${l[0].toUpperCase()}${l.slice(1)} ${driver.inclus[c] ? "inclus" : "en plus, à votre charge"}`)
                .join(" · ")}
            </li>
          )}
          {driver.attente && driver.attente.gratuiteMinutes != null && (
            <li>
              Attente gratuite : {driver.attente.gratuiteMinutes} min
              {Number(driver.attente.prixHeure) > 0 && <> · au-delà <PriceTag amountUSD={Number(driver.attente.prixHeure)} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} compact /> / heure</>}
            </li>
          )}
          {driver.vehiculePersonnel && driver.vehicule?.marque && (
            <li>
              Véhicule : {driver.vehicule.marque} {driver.vehicule.modele}{driver.vehicule.annee ? ` (${driver.vehicule.annee})` : ""}
              {driver.vehicule.places ? ` · ${driver.vehicule.places} places` : ""}{driver.vehicule.bagages != null ? ` · ${driver.vehicule.bagages} valises` : ""}
              {driver.vehicule.climatisation ? " · climatisé" : ""}{driver.vehiculeAssure ? " · véhicule assuré" : ""}
            </li>
          )}
          {Array.isArray(driver.options) && driver.options.length > 0 && (
            <li>
              En plus : {driver.options.map((o) => ({ siege_enfant: "siège enfant", pancarte_accueil: "accueil avec pancarte", wifi: "Wi-Fi", eau: "eau offerte", accessibilite_pmr: "accessible fauteuil roulant" }[o])).filter(Boolean).join(", ")}
            </li>
          )}
          {annulation?.libelle && <li>Annulation : {annulation.libelle}.</li>}
        </ul>
      </div>

      {/* ── 1. La mission ─────────────────────────────────────────────
          Réorganisée le 2026-12-10 (test réel de l'exploitant) : la mission
          d'abord, dans l'ordre où on la pense — formule, quand, où —, les
          coordonnées déjà connues repliées en fin de page. */}
      <h2 className={dbStyles.sectionTitle}>1. Votre mission</h2>
      <div className={dbStyles.fieldBlock}>
        <label className={dbStyles.fieldLabel}>Formule</label>
        {UNITES.length > 0 ? (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              {UNITES.map((u) => (
                <button key={u.key} type="button" onClick={() => { setUnite(u.key); setQuantite(1); }}
                  aria-pressed={uniteActive?.key === u.key}
                  style={{ minHeight: 44, padding: "8px 14px", borderRadius: 999, border: `1.5px solid ${uniteActive?.key === u.key ? "#ff4d2d" : "#cbd5e1"}`, background: uniteActive?.key === u.key ? "#fff5f3" : "#fff", color: uniteActive?.key === u.key ? "#c2410c" : "#0f1b3f", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                  {u.label} · <PriceTag amountUSD={u.tarif} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} enteredAmount={u.entered} enteredCurrency={driver.priceEntryCurrency} compact />
                </button>
              ))}
            </div>
            {uniteActive.key === "transfert" ? (
              <div role="radiogroup" aria-label="Trajet" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[[1, "Aller simple"], [2, "Aller-retour"]].map(([n, l]) => (
                  <button key={n} type="button" role="radio" aria-checked={qte === n} onClick={() => setQuantite(n)}
                    style={{ minHeight: 44, padding: "8px 14px", borderRadius: 10, border: `1.5px solid ${qte === n ? "#ff4d2d" : "#cbd5e1"}`, background: qte === n ? "#fff5f3" : "#fff", color: "#0f1b3f", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                    {l}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <label className={dbStyles.fieldLabel} htmlFor="quantite-mission">Nombre de {uniteActive.unitLabel}s</label>
                <input id="quantite-mission" type="number" min="1" max={uniteActive.max} value={quantite}
                  onChange={(e) => setQuantite(e.target.value)}
                  className={dbStyles.textInput} />
              </>
            )}
            <p className={dbStyles.hoursHint}>
              {uniteActive.key === "transfert" && "Prix fixe par trajet, connu d'avance : pas de compteur, pas de surprise."}
              {uniteActive.key === "heure" && "Mission facturée à l'heure, à partir de l'heure de départ."}
              {uniteActive.key === "demi_journee" && "Une demi-journée = 4 heures de mise à disposition."}
              {uniteActive.key === "journee" && `Journée = ${Number(driver.heuresParJournee) || 8} h de mise à disposition${Number(driver.tarifHeureSup) > 0 ? ", puis heure supplémentaire au tarif affiché" : ""}.`}
            </p>
          </>
        ) : (
          <div className={dbStyles.noRateWarning}>
            <Ico e="⚠" /> Ce chauffeur n'a pas encore de tarif réservable en ligne. Le service client VIT AUTO peut organiser la mission pour vous.
          </div>
        )}
      </div>

      <div className={dbStyles.fieldBlockTight}>
        <span className={dbStyles.fieldLabel}>Quand ?</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          {[[0, "Aujourd'hui"], [1, "Demain"]].map(([j, l]) => {
            const d = new Date(); d.setDate(d.getDate() + j);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            return (
              <button key={j} type="button" aria-pressed={missionDate === iso} onClick={() => setMissionDate(iso)}
                style={{ minHeight: 44, padding: "8px 14px", borderRadius: 10, border: `1.5px solid ${missionDate === iso ? "#ff4d2d" : "#cbd5e1"}`, background: missionDate === iso ? "#fff5f3" : "#fff", color: "#0f1b3f", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                {l}
              </button>
            );
          })}
        </div>
        <div className={dbStyles.dateTimeGrid}>
          <label className={dbStyles.fieldCol}>
            <span className={dbStyles.fieldColLabel}>Date *</span>
            <input type="date" value={missionDate} min={new Date().toISOString().split("T")[0]}
              onChange={(e) => setMissionDate(e.target.value)}
              className={dbStyles.textInput} />
          </label>
          <label className={dbStyles.fieldCol}>
            <span className={dbStyles.fieldColLabel}>Heure de prise en charge *</span>
            <input type="time" value={missionTime}
              onChange={(e) => setMissionTime(e.target.value)}
              className={dbStyles.textInput} />
          </label>
        </div>
      </div>
      {slotConflict && (
        <div className={dbStyles.conflictWarning}>
          <Ico e="⛔" /> Ce chauffeur est déjà réservé sur ce créneau. Choisissez une autre date/heure.
        </div>
      )}

      <div className={dbStyles.fieldBlockTight}>
        <label className={dbStyles.fieldLabel} htmlFor="lieu-depart">Où vous prend-il ?</label>
        <input id="lieu-depart" type="text" maxLength={200} placeholder="Ex : Aéroport Marrakech-Ménara, terminal 1" value={lieuDepart}
          onChange={(e) => setLieuDepart(e.target.value)}
          className={dbStyles.textInput} />
        <button type="button" disabled={geoEnCours} onClick={() => localiser(false)}
          style={{ marginTop: 8, minHeight: 44, padding: "0 14px", borderRadius: 10, border: "1.5px solid #cbd5e1", background: "#fff", color: "#0f1b3f", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
          {geoEnCours ? "Localisation…" : positionDepart ? "Mettre à jour ma position" : "Utiliser ma position actuelle"}
        </button>
        {positionDepart && !geoEnCours && (
          <p className={dbStyles.hoursHint} role="status" style={{ color: "#15803d", fontWeight: 700 }}>
            ✓ Position enregistrée{positionDepart.precision ? ` (précision ± ${positionDepart.precision} m)` : ""} : elle sera envoyée au chauffeur.
          </p>
        )}
        {geoErreur && <p className={dbStyles.hoursHint} role="alert" style={{ color: "#b91c1c" }}>{geoErreur}</p>}
        <p className={dbStyles.hoursHint}>Avec votre position, le chauffeur vous trouve plus vite et vous le suivez sur la carte pendant son trajet vers vous.</p>
      </div>
      <div className={dbStyles.fieldBlockTight}>
        <label className={dbStyles.fieldLabel} htmlFor="destination">Destination {destinationObligatoire ? "(obligatoire)" : "(facultatif)"}</label>
        <input id="destination" type="text" maxLength={200} placeholder="Ex : Hôtel Atlas, Guéliz" value={destination}
          required={destinationObligatoire} aria-required={destinationObligatoire}
          onChange={(e) => setDestination(e.target.value)}
          className={dbStyles.textInput} />
      </div>
      <div className={dbStyles.fieldBlockTight}>
        <div className={dbStyles.dateTimeGrid}>
          <label className={dbStyles.fieldCol}>
            <span className={dbStyles.fieldColLabel}>Passagers</span>
            <input type="number" min="1" max={Number(driver.vehicule?.places) || 60} value={passagers} placeholder="Ex : 2"
              onChange={(e) => setPassagers(e.target.value)} className={dbStyles.textInput} />
          </label>
          <label className={dbStyles.fieldCol}>
            <span className={dbStyles.fieldColLabel}>Valises</span>
            <input type="number" min="0" max="60" value={bagages} placeholder="Ex : 2"
              onChange={(e) => setBagages(e.target.value)} className={dbStyles.textInput} />
          </label>
        </div>
        {driver.vehiculePersonnel && Number(driver.vehicule?.places) > 0 && Number(passagers) > Number(driver.vehicule.places) && (
          <p className={dbStyles.hoursHint} role="alert" style={{ color: "#b91c1c" }}>
            Ce véhicule compte {driver.vehicule.places} places passagers.
          </p>
        )}
        <label className={dbStyles.fieldLabel} htmlFor="numero-vol" style={{ marginTop: 8 }}>N° de vol (si prise en charge à l'aéroport)</label>
        <input id="numero-vol" type="text" maxLength={12} placeholder="Ex : AT 205" value={numeroVol}
          onChange={(e) => setNumeroVol(e.target.value.toUpperCase())} className={dbStyles.textInput} />
        <p className={dbStyles.hoursHint}>Le chauffeur suit l'heure d'arrivée réelle du vol.</p>
      </div>
      <div className={dbStyles.fieldBlockTight}>
        <label className={dbStyles.fieldLabel} htmlFor="notes-mission">Précisions pour le chauffeur (facultatif)</label>
        <textarea id="notes-mission" rows={2} maxLength={500} placeholder="Siège enfant, accès, consignes…" value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={dbStyles.textInput} style={{ resize: "vertical", fontFamily: "inherit" }} />
      </div>
      {zones.length > 0 && (
        <div className={dbStyles.fieldBlockTight}>
          <span className={dbStyles.fieldLabel} id="zone-mission">Zone de la mission</span>
          {/* Boutons plutôt qu'une liste : chaque zone montre son supplément
              AVANT le choix (lot D — le test réel avait découvert +2 000 DH au
              total sans l'avoir vu). */}
          <div role="radiogroup" aria-labelledby="zone-mission" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {[{ nom: "", supplement: 0 }, ...zones].map((z) => {
              const actif = zone === z.nom;
              return (
                <button key={z.nom || "habituelle"} type="button" role="radio" aria-checked={actif} onClick={() => setZone(z.nom)}
                  style={{ minHeight: 44, padding: "8px 14px", borderRadius: 10, border: `1.5px solid ${actif ? "#ff4d2d" : "#cbd5e1"}`, background: actif ? "#fff5f3" : "#fff", color: "#0f1b3f", fontWeight: 700, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                  {z.nom
                    ? <>{z.nom} · +<PriceTag amountUSD={Number(z.supplement) || 0} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} compact /></>
                    : <>Zone habituelle ({driver.zone || driver.ville || "—"}) · sans supplément</>}
                </button>
              );
            })}
          </div>
          {zoneActive && (
            <p className={dbStyles.hoursHint}>Le supplément s'ajoute une fois par mission, quelle que soit la durée.</p>
          )}
          {suggererTransfert && (
            <p className={dbStyles.hoursHint} role="note" style={{ color: "#0f1b3f" }}>
              Pour l'aéroport, ce chauffeur propose un <strong>transfert à prix fixe</strong> (<PriceTag amountUSD={Number(forfait.prix)} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} enteredAmount={forfait.prixEntered} enteredCurrency={driver.priceEntryCurrency} compact /> le trajet).{" "}
              <button type="button" onClick={() => { setUnite("transfert"); setQuantite(1); setZone(""); }}
                style={{ minHeight: 44, padding: "0 12px", borderRadius: 10, border: "1.5px solid #ff4d2d", background: "#fff5f3", color: "#c2410c", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                Choisir le transfert
              </button>
            </p>
          )}
        </div>
      )}

      {/* ── 2. Coordonnées ─────────────────────────────────────────── */}
      <h2 className={dbStyles.sectionTitle}>2. Vos coordonnées</h2>
      {firstName && lastName && email && phone && !editerCoordonnees ? (
        <p style={{ margin: "0 0 8px", fontSize: ".9rem", color: "#334155", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <span><strong>{firstName} {lastName}</strong> · {phone} · {email}</span>
          <button type="button" onClick={() => setEditerCoordonnees(true)}
            style={{ minHeight: 44, padding: "0 12px", borderRadius: 10, border: "1.5px solid #cbd5e1", background: "#fff", color: "#1e3a6e", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
            Modifier
          </button>
        </p>
      ) : (
        <div className={dbStyles.formGrid2}>
          <input className={styles.input} aria-label="Prénom" placeholder="Prénom *" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          <input className={styles.input} aria-label="Nom" placeholder="Nom *" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          <input className={styles.input} aria-label="E-mail" type="email" placeholder="E-mail *" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className={styles.input} aria-label="Téléphone" type="tel" placeholder="Téléphone *" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
      )}

      {/* ── 3. Récapitulatif ───────────────────────────────────────── */}
      <h2 className={dbStyles.sectionTitle}>3. Récapitulatif</h2>
      <ul style={{ margin: "0 0 10px", paddingLeft: 18, fontSize: ".88rem", color: "#334155", lineHeight: 1.6 }} data-recap="chauffeur">
        <li>{uniteActive ? (uniteActive.key === "transfert" ? `${uniteActive.label} · ${qte === 2 ? "aller-retour" : "aller simple"}` : `${uniteActive.label} · ${qte} ${uniteActive.unitLabel}${qte > 1 ? "s" : ""}`) : "Formule à choisir"}</li>
        <li>{missionStart ? missionStart.toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "Date et heure à choisir"}</li>
        <li>{lieuDepart.trim() || "Lieu de prise en charge à préciser avec le chauffeur"}{destination.trim() ? ` → ${destination.trim()}` : ""}</li>
      </ul>
      {/* Détail du prix (lot D) : formule, puis supplément de zone s'il y en a un. */}
      {uniteActive && (
        <dl data-detail-prix="chauffeur" style={{ margin: "0 0 10px", fontSize: ".86rem", color: "#334155", display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 12px" }}>
          <dt>{uniteActive.key === "transfert" ? `Transfert · ${qte === 2 ? "aller-retour" : "aller simple"}` : `${uniteActive.label} × ${qte}`}</dt>
          <dd style={{ margin: 0, textAlign: "right" }}><PriceTag amountUSD={prixFormule} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} enteredAmount={uniteActive.entered != null ? uniteActive.entered * qte : null} enteredCurrency={driver.priceEntryCurrency} compact /></dd>
          {zoneActive && (<>
            <dt>Supplément zone « {zoneActive.nom} »</dt>
            <dd style={{ margin: 0, textAlign: "right" }}>+<PriceTag amountUSD={supplement} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} compact /></dd>
          </>)}
        </dl>
      )}
      {/* Paiement : espèces uniquement pour une mission chauffeur (voir
          src/constants/paiement.js) — la demande part directement chez le
          partenaire, qui l'accepte ou la refuse. */}
      <p style={{ margin: "0 0 4px", fontSize: ".86rem", color: "#475569", lineHeight: 1.55 }}>
        {MESSAGE_ESPECES}
      </p>
      <p style={{ margin: "0 0 18px", fontSize: ".86rem", color: "#475569", lineHeight: 1.55 }}>
        Votre demande est transmise <strong>directement au chauffeur</strong> : vous êtes prévenu(e) dès qu'il accepte, puis quand il part vous chercher — vous le suivez alors sur la carte dans « Mes réservations ».
      </p>
      <p data-testid="delai-reponse" style={{ margin: "-10px 0 18px", fontSize: ".86rem", color: "#475569", lineHeight: 1.55 }}>
        Le chauffeur répond sous 2 heures. Sans réponse dans ce délai, la demande est annulée automatiquement et vous êtes prévenu(e).
      </p>

      {/* Aucun document demandé au client pour une mission chauffeur (décision
          de l'exploitant, 2026-09-15) : c'est le chauffeur partenaire qui a
          fourni identité et permis à la publication de son profil. Le client
          ne conduit pas. Même règle côté serveur (eligibilityEngine). */}

      <div className={dbStyles.totalBar}>
        <span className={dbStyles.totalLabel}>Total estimé</span>
        <strong className={dbStyles.totalValue}>
          <PriceTag amountUSD={total} pinnedCurrency={driver.currency} devisePrix={driver.prixDevise} enteredAmount={enteredTotal} enteredCurrency={driver.priceEntryCurrency} />
        </strong>
      </div>

      <button onClick={handleSubmit} disabled={submitting || !missionStart || !!slotConflict || !uniteActive}
        className={dbStyles.submitBtn}>
        {submitting ? "Envoi en cours…" : "Réserver ce chauffeur"}
      </button>
      {!missionStart && uniteActive && (
        <p className={dbStyles.hoursHint} role="note" style={{ textAlign: "center" }}>Choisissez la date et l'heure de prise en charge pour réserver.</p>
      )}

      {/* Autre option, après la réservation ponctuelle — seulement si le
          partenaire propose ce chauffeur à l'embauche (24/12/2026). */}
      {driver.proposeEmploi && (
        <Link to={`/driver-employment/${driver._id || driver.id}`} className={dbStyles.employLink}>
          <Ico e="💼" /> Employer ce chauffeur à temps plein (CDD / CDI)
        </Link>
      )}
    </div>
  );
};

export default DriverBooking;
