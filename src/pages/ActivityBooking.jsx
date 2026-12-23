import Ico from "../components/Icone/Ico";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import ReportButton from "../components/ReportButton/ReportButton";
import PriceTag from "../components/PriceTag/PriceTag";
import AvisRessource from "../components/AvisRessource/AvisRessource";
import { ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS, isWeatherDependent, WEATHER_CONDITION_TEXT } from "../constants/activityTypes";
import styles from "./Booking.module.css";
import { especesUniquement, MESSAGE_ESPECES } from "../constants/paiement";
import dbStyles from "./DriverBooking.module.css";
import { initierPaiement } from "../utils/initierPaiement.js";
import { BandeauDemo } from "../components/BadgeDemo/BadgeDemo";
import { controleHoraireActivite, libelleHoraires } from "../utils/horairesActivite.js";
import BadgeDelaiReponse from "../components/BadgeDelaiReponse/BadgeDelaiReponse";
import { CalendarDays, ClipboardCheck, User } from "lucide-react";
import { FriseEtapes } from "../components/EtapesPublication/EtapesPublication";

// Parcours client en 3 étapes (exploitant, 22/12/2026).
const ETAPES_RESERVATION = [
  { id: 1, label: "Date et participants", Icone: CalendarDays },
  { id: 2, label: "Vos informations", Icone: User },
  { id: 3, label: "Récapitulatif", Icone: ClipboardCheck },
];

// Mêmes moyens de paiement que DriverBooking.jsx/Booking.jsx (voir Checkout.jsx).
const METHOD_LABELS = {
  orange_money: "Orange Money",
  wave:         "Wave",
  mtn:          "MTN Mobile Money",
  moov:         "Moov Money",
  card:         "Carte bancaire",
  cash:         "Espèces sur place",
};

const ActivityBooking = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getItemById } = useVehicles();
  const { user, token } = useAuth();
  const { success, error } = useToast();
  const { methodePermise, catalogCountry, countryCode } = useCurrency();

  // Fiche absente du catalogue chargé (filtré par pays du visiteur depuis le
  // 2026-10-09, ou lien direct avant chargement) : on la lit directement.
  // La fiche est TOUJOURS lue (2026-12-12) : elle porte aussi le « Bon à
  // savoir », les horaires du partenaire et la règle d'annulation applicable.
  const depuisCatalogue = getItemById(id);
  const [lue, setLue] = useState(null);
  const [extras, setExtras] = useState({ bonASavoir: [], horaires: null, annulation: null });
  useEffect(() => {
    if (!id) return;
    fetch(`/api/activities/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.activity) return;
        setLue(d.activity);
        setExtras({ bonASavoir: d.bonASavoir || [], horaires: d.horaires || null, annulation: d.annulation || null, delaiReponse: d.delaiReponse || null });
      })
      .catch(() => {});
  }, [id]);
  const activity = depuisCatalogue || lue;

  const [etape, setEtape] = useState(1);
  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName,  setLastName]  = useState(user?.lastName  || "");
  const [email,     setEmail]     = useState(user?.email     || "");
  const [phone,     setPhone]     = useState(user?.phone     || "");
  const [passportNumber, setPassportNumber] = useState("");
  // Coordonnées pré-remplies (22/12/2026) : le compte se charge souvent après
  // l'ouverture de la page — on complète les champs encore vides, sans jamais
  // écraser une saisie.
  useEffect(() => {
    if (!user) return;
    setFirstName((v) => v || user.firstName || "");
    setLastName((v) => v || user.lastName || "");
    setEmail((v) => v || user.email || "");
    setPhone((v) => v || user.phone || "");
  }, [user]);
  const [activityDate, setActivityDate] = useState("");
  const [activityTime, setActivityTime] = useState("");
  const [participants, setParticipants] = useState(1);
  const [wantEssai, setWantEssai] = useState(false);
  // Sortie soumise à la météo (plongée, mer, air) : condition à accepter.
  const [weatherAck, setWeatherAck] = useState(false);
  // Âge minimum de l'activité : le client confirme pour chaque participant.
  const [ageConfirme, setAgeConfirme] = useState(false);
  const [notes, setNotes] = useState("");
  const [occupiedSlots, setOccupiedSlots] = useState([]);
  // « cash » et non « orange_money » : le premier moyen affiché doit être celui
  // qu'on accepte réellement, sinon un client validant sans toucher au
  // sélecteur enverrait un mode de paiement refusé côté serveur.
  const [selectedMethod, setSelectedMethod] = useState(especesUniquement("activite") ? "cash" : "orange_money");
  const [mobileNumber, setMobileNumber] = useState("");
  const [cardNumber,   setCardNumber]   = useState("");
  const [cardHolder,   setCardHolder]   = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Créneaux déjà réservés pour cette activité — permet d'avertir le client
  // avant soumission ; le serveur reste seul garant (voir
  // bookingController.createBooking, capacité re-vérifiée atomiquement).
  useEffect(() => {
    if (!id) return;
    fetch(`/api/bookings/activity/${id}/occupied-slots`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.occupied) setOccupiedSlots(d.occupied); })
      .catch(() => {});
  }, [id]);

  const activityStart = useMemo(() => {
    if (!activityDate || !activityTime) return null;
    const dt = new Date(`${activityDate}T${activityTime}`);
    return isNaN(dt.getTime()) ? null : dt;
  }, [activityDate, activityTime]);

  const durationMinutes = wantEssai
    ? (activity?.essaiDurationMinutes || 30)
    : (activity?.durationMinutes || 60);

  const activityEnd = useMemo(() => {
    if (!activityStart) return null;
    return new Date(activityStart.getTime() + durationMinutes * 60000);
  }, [activityStart, durationMinutes]);

  // Capacité déjà réservée sur le créneau choisi — la réservation est bloquée
  // côté client dès que la capacité restante est insuffisante (le serveur
  // revérifie de toute façon dans une transaction, voir createBooking).
  const alreadyBookedOnSlot = useMemo(() => {
    if (!activityStart || !activityEnd) return 0;
    return occupiedSlots
      .filter((s) => new Date(s.date) < activityEnd && new Date(s.dateFin) > activityStart)
      .reduce((sum, s) => sum + (s.participants || 1), 0);
  }, [activityStart, activityEnd, occupiedSlots]);

  const remainingCapacity = Math.max(0, (activity?.capacity || 1) - alreadyBookedOnSlot);
  const capacityExceeded = activityStart && Number(participants) > remainingCapacity;

  // Horaires du partenaire, heure locale du pays de l'activité.
  const horaires = extras.horaires || activity?.horaires || null;
  const horsHoraires = activityStart
    ? controleHoraireActivite(horaires, { debut: activityStart, dureeMinutes: durationMinutes, pays: activity?.country })
    : null;
  const ageMin = Number(activity?.ageMin) || 0;

  if (!activity) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 className={dbStyles.driverName}>Activité introuvable</h1>
        <p className={dbStyles.driverSubtitle}>Cette activité n'est plus disponible ou n'existe pas.</p>
        <Link to="/catalogue?mode=Autres" className={dbStyles.notFoundLink}>← Retour aux activités</Link>
      </div>
    );
  }

  // Une activité peut regrouper plusieurs expériences (quad, buggy,
  // sandboard…). La carte catalogue utilise une image de couverture, mais la
  // fiche doit rendre toute la galerie pour que le client voie l'expérience
  // complète avant de réserver.
  const galleryImages = [...new Set([activity.thumbnail, ...(activity.images || [])].filter(Boolean))];
  const unitPrice = wantEssai ? (activity.essaiPrice ?? activity.price) : activity.price;
  const total = activity.priceUnit === "per_person" ? unitPrice * (Number(participants) || 1) : unitPrice;
  // essaiPrice ne conserve pas de montant saisi exact (voir Activity.js) —
  // seul le tarif normal (price/priceEntered) préserve la précision d'origine.
  const enteredUnitPrice = wantEssai ? null : activity.priceEntered;
  const enteredTotal = enteredUnitPrice != null
    ? (activity.priceUnit === "per_person" ? enteredUnitPrice * (Number(participants) || 1) : enteredUnitPrice)
    : null;

  const isMobile = ["orange_money", "wave", "mtn", "moov"].includes(selectedMethod);
  const isCard   = selectedMethod === "card";

  // Les activités de loisir se règlent EXCLUSIVEMENT en espèces, sur place
  // (voir src/constants/paiement.js, miroir du serveur). Cet écran proposait
  // encore Orange Money par défaut et la carte bancaire, alors qu'aucun
  // prestataire n'est branché : un client pouvait croire avoir payé sa sortie
  // en quad, et le partenaire le recevoir sans avoir rien encaissé.
  // Moyens permis pour le pays de l'activité : moyens du pays et, en ligne,
  // prestataires autorisés dans ce pays (CurrencyContext.methodePermise).
  const paysActivite = activity.country || catalogCountry || countryCode;
  const visibleMethodLabels = especesUniquement("activite")
    ? { cash: METHOD_LABELS.cash }
    : Object.fromEntries(Object.entries(METHOD_LABELS).filter(([val]) => methodePermise(val, paysActivite)));

  // Étape 1 → 2 : un visiteur se connecte d'abord, avant de saisir ses
  // informations (la connexion le ramène sur cette page).
  const suivant1 = () => {
    if (!token) {
      navigate("/login", { state: { from: { pathname: window.location.pathname + window.location.search } } });
      return;
    }
    setEtape(2);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    // POST /api/bookings exige un compte (routes/bookings.js) : sans ce
    // renvoi, un visiteur non connecté recevait « Token manquant » en toast
    // (Booking.jsx avait déjà ce garde, pas les autres tunnels).
    if (!token) {
      navigate("/login", { state: { from: { pathname: window.location.pathname + window.location.search } } });
      return;
    }
    if (isWeatherDependent(activity) && !weatherAck) {
      error("Merci de confirmer que vous avez pris connaissance de la condition météo.");
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim()) {
      error("Veuillez remplir toutes vos informations.");
      return;
    }
    // Aucun document exigé pour une activité (décision de l'exploitant,
    // 2026-09-15 : les documents suivent le service ; le client ne conduit
    // pas). Le numéro de passeport reste possible, pour les prestataires qui
    // le demandent à l'accueil (plongée, sorties en mer), jamais obligatoire.
    if (!activityStart) {
      error("Veuillez choisir la date et l'heure de l'activité.");
      return;
    }
    if (activityStart < new Date()) {
      error("La date de l'activité ne peut pas être dans le passé.");
      return;
    }
    if (!Number.isFinite(Number(participants)) || Number(participants) <= 0) {
      error("Nombre de participants invalide.");
      return;
    }
    if (capacityExceeded) {
      error("Capacité insuffisante sur ce créneau pour ce nombre de participants.");
      return;
    }
    if (horsHoraires) {
      error(horsHoraires);
      return;
    }
    if (ageMin > 0 && !ageConfirme) {
      error(`Merci de confirmer que chaque participant a au moins ${ageMin} ans.`);
      return;
    }
    if (isMobile && !mobileNumber.trim()) {
      error("Veuillez saisir votre numéro de téléphone mobile.");
      return;
    }
    if (isCard && (!cardNumber.trim() || !cardHolder.trim())) {
      error("Veuillez remplir les informations de carte.");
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
          type: "activite",
          activityId: id,
          clientInfo: { firstName, lastName, email, phone, passportNumber },
          activite: {
            date: activityStart.toISOString(),
            participants: Number(participants),
            essai: wantEssai,
            weatherAcknowledged: isWeatherDependent(activity) ? weatherAck : undefined,
            ageConfirme: ageMin > 0 ? ageConfirme : undefined,
            notes: notes.trim() || undefined,
          },
          payment: {
            method: selectedMethod,
            mobileNumber: isMobile ? mobileNumber : undefined,
            cardLast4: isCard ? cardNumber.replace(/\s/g, "").slice(-4) : undefined,
            cardHolder: isCard ? cardHolder : undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Erreur lors de la réservation.");

      if (["card", "orange_money", "wave"].includes(selectedMethod) && data.booking?._id) {
        try {
          const { ok: initOk, data: initData } = await initierPaiement({ headers, body: { bookingId: data.booking._id, method: selectedMethod } });
          if (initOk) {
            window.location.href = initData.checkoutUrl;
            return;
          }
          error("La passerelle de paiement est momentanément indisponible. Votre réservation est enregistrée, complétez le paiement depuis votre tableau de bord.");
          navigate("/booking/success", {
            state: { booking: data.booking, payment: { paymentMethod: selectedMethod, mobileNumber, initFailed: true } },
          });
          return;
        } catch {
          error("La passerelle de paiement est momentanément indisponible. Votre réservation est enregistrée, complétez le paiement depuis votre tableau de bord.");
          navigate("/booking/success", {
            state: { booking: data.booking, payment: { paymentMethod: selectedMethod, mobileNumber, initFailed: true } },
          });
          return;
        }
      }

      success(wantEssai ? "Essai réservé !" : "Réservation envoyée ! En attente de confirmation.");
      navigate("/booking/success", {
        state: { booking: data.booking, payment: { paymentMethod: selectedMethod, mobileNumber } },
      });
    } catch (err) {
      error(err.message || "Erreur lors de la réservation.");
    } finally {
      setSubmitting(false);
    }
  };

  // Annonce de démonstration : explication, aucun formulaire (le serveur
  // refuserait de toute façon : ANNONCE_DEMONSTRATION).
  if (activity?.demo) {
    return (
    <div className={styles.content} style={{ maxWidth: 640, margin: "32px auto" }}>
        <BandeauDemo />
      </div>
    );
  }

  return (
    <div className={styles.content} style={{ maxWidth: 640, margin: "32px auto" }}>
      <Link to="/catalogue?mode=Autres" className={dbStyles.backLink}>← Toutes les activités</Link>

      <div className={dbStyles.driverSummary}>
        {activity.thumbnail || activity.images?.[0]
          ? <img src={activity.thumbnail || activity.images[0]} alt={activity.title} className={dbStyles.driverAvatar} />
          : <div className={dbStyles.driverAvatarFallback}>{ACTIVITY_TYPE_ICONS[activity.activityType] || "🎟️"}</div>
        }
        <div>
          <strong className={dbStyles.driverName}>{activity.title}</strong>
          <p className={dbStyles.driverSubtitle}>{ACTIVITY_TYPE_ICONS[activity.activityType] || "🎟️"} {ACTIVITY_TYPE_LABELS[activity.activityType] || activity.activityType}</p>
          <p className={dbStyles.driverMeta}>
            <Ico e="📍" /> {activity.ville || "—"} · <Ico e="⏱️" /> {activity.durationMinutes || 60} min · <Ico e="👥" /> jusqu'à {activity.capacity || 1} pers.
            {activity.noteMoyenne > 0 && <> · <Ico e="⭐" /> {activity.noteMoyenne.toFixed(1)} ({activity.nombreAvis || 0})</>}
          </p>
        </div>
        <div className={dbStyles.reportWrap}>
          <ReportButton targetType="activity" targetId={activity._id || activity.id} compact />
        </div>
      </div>

      {galleryImages.length > 0 && (
        <section className={dbStyles.vehiclePhotos} aria-label="Photos de l'expérience">
          <h2 className={dbStyles.vehiclePhotosTitle}>Photos de l’expérience</h2>
          <div className={dbStyles.vehiclePhotosGrid}>
            {galleryImages.map((image, index) => (
              <a key={image} href={image} target="_blank" rel="noreferrer" aria-label={`Voir la photo ${index + 1} de ${activity.title}`}>
                <img className={dbStyles.vehiclePhotoImg} src={image} alt={`${activity.title} — photo ${index + 1}`} loading="lazy" decoding="async" />
              </a>
            ))}
          </div>
        </section>
      )}

      {activity.description && (
        <p className={dbStyles.description}>{activity.description}</p>
      )}

      <BadgeDelaiReponse delai={extras.delaiReponse} />

      {/* Parcours client en 3 étapes (22/12/2026) : date et participants (total
          en direct) → vos informations → récapitulatif → réserver. */}
      <FriseEtapes etapes={ETAPES_RESERVATION} etape={etape} />

      {etape === 1 && (
        <>
          {(extras.bonASavoir.length > 0 || extras.annulation) && (
            <section data-testid="bon-a-savoir-activite" aria-label="Bon à savoir avant de réserver"
              style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 16px", margin: "16px 0" }}>
              <h2 className={dbStyles.sectionTitle} style={{ marginTop: 0 }}>Bon à savoir avant de réserver</h2>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: ".9rem", color: "#334155" }}>
                {extras.bonASavoir.map((l) => <li key={l}>{l}</li>)}
                {extras.annulation && <li>Annulation : {extras.annulation.libelle}.</li>}
              </ul>
            </section>
          )}

          {activity.essaiDisponible && (
            <div className={dbStyles.fieldBlockTight}>
              <label className={dbStyles.fieldLabel} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={wantEssai} onChange={(e) => setWantEssai(e.target.checked)} />
                <Ico e="🔰" /> Réserver un essai/découverte ({activity.essaiDurationMinutes || 30} min{activity.essaiPrice != null && <>, <PriceTag amountUSD={activity.essaiPrice} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} compact /></>}) au lieu de la session complète
              </label>
            </div>
          )}

          <h2 className={dbStyles.sectionTitle}>Date, heure et participants</h2>
          <div className={dbStyles.dateTimeGrid}>
            <label className={dbStyles.fieldCol}>
              <span className={dbStyles.fieldColLabel}>Date *</span>
              <input type="date" value={activityDate} min={new Date().toISOString().split("T")[0]}
                onChange={(e) => setActivityDate(e.target.value)}
                className={dbStyles.textInput} />
            </label>
            <label className={dbStyles.fieldCol}>
              <span className={dbStyles.fieldColLabel}>Heure *</span>
              <input type="time" value={activityTime}
                onChange={(e) => setActivityTime(e.target.value)}
                className={dbStyles.textInput} />
            </label>
          </div>
          {horaires && (
            <p className={dbStyles.hoursHint} data-testid="horaires-partenaire">
              <Ico e="🕘" /> Départs possibles : {libelleHoraires(horaires)} (heure locale). La sortie dure {durationMinutes} min.
            </p>
          )}
          {horsHoraires && (
            <div className={dbStyles.conflictWarning} role="alert">
              <Ico e="⛔" /> {horsHoraires}
            </div>
          )}
          {capacityExceeded && (
            <div className={dbStyles.conflictWarning}>
              <Ico e="⛔" /> Capacité insuffisante sur ce créneau ({remainingCapacity} place(s) restante(s)). Choisissez une autre date/heure ou réduisez le nombre de participants.
            </div>
          )}
          <div className={dbStyles.fieldBlock}>
            <label className={dbStyles.fieldLabel}>Nombre de participants</label>
            <input type="number" min="1" max={activity.capacity || 1} value={participants}
              onChange={(e) => setParticipants(e.target.value)}
              className={dbStyles.textInput} />
            <p className={dbStyles.hoursHint}>
              {activity.priceUnit === "per_session"
                ? "Prix forfaitaire, quel que soit le nombre de participants."
                : <><PriceTag amountUSD={unitPrice} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} enteredAmount={enteredUnitPrice} enteredCurrency={activity.priceEntryCurrency} compact /> par personne.</>}
            </p>
          </div>
          <div className={dbStyles.fieldBlockTight}>
            <label className={dbStyles.fieldLabel}>Notes (optionnel)</label>
            <input type="text" placeholder="Ex : niveau débutant, allergie, préférence horaire..." value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={dbStyles.textInput} />
          </div>

          <div className={dbStyles.totalBar}>
            <span className={dbStyles.totalLabel}>Total estimé</span>
            <strong className={dbStyles.totalValue}>
              <PriceTag amountUSD={total} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} enteredAmount={enteredTotal} enteredCurrency={activity.priceEntryCurrency} />
            </strong>
          </div>

          <button type="button" className={dbStyles.submitBtn} onClick={suivant1}
            disabled={!activityStart || capacityExceeded || !!horsHoraires}>
            Suivant →
          </button>
        </>
      )}

      {etape === 2 && (
        <>
          <h2 className={dbStyles.sectionTitle}>Vos informations</h2>
          <div className={dbStyles.formGrid2}>
            <input className={styles.input} placeholder="Prénom *" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <input className={styles.input} placeholder="Nom *" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            <input className={styles.input} type="email" placeholder="E-mail *" value={email} onChange={(e) => setEmail(e.target.value)} />
            <input className={styles.input} type="tel" placeholder="Téléphone *" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <input className={`${styles.input} ${dbStyles.fieldFull}`} placeholder="N° de passeport (facultatif)" value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} />
          </div>

          <h2 className={dbStyles.sectionTitle}>Mode de paiement</h2>
          <div className={dbStyles.paymentGrid}>
            {Object.entries(visibleMethodLabels).map(([val, label]) => (
              <label key={val} className={`${dbStyles.paymentOption} ${selectedMethod === val ? dbStyles.paymentOptionActive : ""}`}>
                <input type="radio" name="method" value={val} checked={selectedMethod === val}
                  onChange={() => setSelectedMethod(val)} className={dbStyles.paymentRadio} />
                {label}
              </label>
            ))}
          </div>

          {/* Dire au client CE QU'IL DEVRA FAIRE : sans cette phrase, un seul choix
              affiché ressemble à une option manquante, et il découvre qu'il doit
              payer sur place au moment de la prestation. */}
          {especesUniquement("activite") && (
            <p style={{ margin: "10px 0 0", fontSize: ".86rem", color: "#475569", lineHeight: 1.55 }}>
              {MESSAGE_ESPECES}
            </p>
          )}

          {isMobile && (
            <div className={dbStyles.fieldBlock}>
              <label className={dbStyles.fieldLabel}>Numéro Mobile Money</label>
              <input type="tel" placeholder="Ex: +212 6 00 00 00 00" value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className={dbStyles.textInput} />
            </div>
          )}

          {isCard && (
            <div className={dbStyles.cardFieldsWrap}>
              <div>
                <label className={dbStyles.fieldLabel}>Numéro de carte</label>
                <input type="text" placeholder="1234 5678 9012 3456" maxLength={19} value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className={dbStyles.textInput} />
              </div>
              <div>
                <label className={dbStyles.fieldLabel}>Titulaire de la carte</label>
                <input type="text" placeholder="NOM PRÉNOM" value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  className={dbStyles.textInput} />
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button type="button" className={dbStyles.backLink} onClick={() => setEtape(1)} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 44 }}>← Précédent</button>
            <button type="button" className={dbStyles.submitBtn} onClick={() => setEtape(3)}
              disabled={!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim() || (isMobile && !mobileNumber.trim()) || (isCard && (!cardNumber.trim() || !cardHolder.trim()))}>
              Voir le récapitulatif →
            </button>
          </div>
        </>
      )}

      {etape === 3 && (
        <>
          <h2 className={dbStyles.sectionTitle}>Récapitulatif</h2>
          <ul data-testid="recapitulatif-activite" style={{ margin: "0 0 12px", paddingLeft: 18, lineHeight: 1.7, fontSize: ".9rem", color: "#334155" }}>
            <li><strong>{activity.title}</strong>{wantEssai ? " — essai / découverte" : ""}</li>
            <li>{activityStart ? activityStart.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" }) : "—"} · {Number(participants) || 1} participant(s)</li>
            <li>{firstName} {lastName} · {email} · {phone}</li>
            <li>Paiement : {visibleMethodLabels[selectedMethod] || selectedMethod}</li>
          </ul>

          {(extras.bonASavoir.length > 0 || extras.annulation) && (
            <section data-testid="bon-a-savoir-activite" aria-label="Bon à savoir avant de réserver"
              style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 16px", margin: "16px 0" }}>
              <h2 className={dbStyles.sectionTitle} style={{ marginTop: 0 }}>Bon à savoir avant de réserver</h2>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: ".9rem", color: "#334155" }}>
                {extras.bonASavoir.map((l) => <li key={l}>{l}</li>)}
                {extras.annulation && <li>Annulation : {extras.annulation.libelle}.</li>}
              </ul>
            </section>
          )}

          {isWeatherDependent(activity) && (
            <div className={dbStyles.fieldBlockTight} style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 12, padding: "12px 14px" }}>
              <p style={{ margin: "0 0 8px", fontWeight: 800, color: "#1e3a8a", fontSize: ".92rem" }}><Ico e="🌤️" /> Condition météo</p>
              <p style={{ margin: "0 0 10px", fontSize: ".86rem", color: "#1e3a8a", lineHeight: 1.5 }}>{WEATHER_CONDITION_TEXT}</p>
              <label className={dbStyles.fieldLabel} style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", minHeight: 44 }}>
                <input type="checkbox" checked={weatherAck} onChange={(e) => setWeatherAck(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: "0 0 auto" }} />
                <span>J'ai compris que cette sortie est soumise aux conditions météo et qu'elle peut être reportée ou remboursée en cas de conditions défavorables. *</span>
              </label>
            </div>
          )}

          {ageMin > 0 && (
            <div className={dbStyles.fieldBlockTight}>
              <label className={dbStyles.fieldLabel} style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", minHeight: 44 }}>
                <input type="checkbox" checked={ageConfirme} onChange={(e) => setAgeConfirme(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: "0 0 auto" }} />
                <span>Je confirme que chaque participant a au moins {ageMin} ans. *</span>
              </label>
            </div>
          )}

          <div className={dbStyles.totalBar}>
            <span className={dbStyles.totalLabel}>Total estimé</span>
            <strong className={dbStyles.totalValue}>
              <PriceTag amountUSD={total} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} enteredAmount={enteredTotal} enteredCurrency={activity.priceEntryCurrency} />
            </strong>
          </div>

          <p data-testid="delai-reponse" style={{ margin: "8px 0", fontSize: ".86rem", color: "#475569" }}>
            Le partenaire répond sous 2 heures. Sans réponse dans ce délai, la demande est annulée automatiquement et vous êtes prévenu(e).
          </p>

          <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
            <button type="button" className={dbStyles.backLink} onClick={() => setEtape(2)} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 44 }}>← Modifier</button>
            <button onClick={handleSubmit} disabled={submitting || !activityStart || capacityExceeded || !!horsHoraires || (ageMin > 0 && !ageConfirme) || (isWeatherDependent(activity) && !weatherAck)}
              className={dbStyles.submitBtn}>
              {submitting ? "Envoi en cours…" : wantEssai ? "Réserver l'essai" : "Réserver"}
            </button>
          </div>
        </>
      )}

      <AvisRessource targetType="activity" targetId={activity._id || activity.id} />
    </div>
  );
};

export default ActivityBooking;
