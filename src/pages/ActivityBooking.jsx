import Ico from "../components/Icone/Ico";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import { libelleTraduit } from "../i18n/libelles";
import ReportButton from "../components/ReportButton/ReportButton";
import PriceTag from "../components/PriceTag/PriceTag";
import AvisRessource from "../components/AvisRessource/AvisRessource";
import { ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS, isWeatherDependent } from "../constants/activityTypes";
import styles from "./Booking.module.css";
import { especesUniquement } from "../constants/paiement";
import dbStyles from "./DriverBooking.module.css";
import { initierPaiement } from "../utils/initierPaiement.js";
import { BandeauDemo } from "../components/BadgeDemo/BadgeDemo";
import { controleHoraireActivite, libelleHoraires } from "../utils/horairesActivite.js";
import BadgeDelaiReponse from "../components/BadgeDelaiReponse/BadgeDelaiReponse";
import { CalendarDays, ClipboardCheck, User } from "lucide-react";
import { FriseEtapes } from "../components/EtapesPublication/EtapesPublication";
import { lignesBonASavoir, libelleAnnulation } from "../utils/bonASavoir";

// Parcours client en 3 étapes (exploitant, 22/12/2026). Libellés traduits au
// rendu (clés i18n) : la page entière était en français.
const ETAPES_RESERVATION = [
  { id: 1, cle: "ab.step1", Icone: CalendarDays },
  { id: 2, cle: "booking.etape2", Icone: User },
  { id: 3, cle: "booking.etape3", Icone: ClipboardCheck },
];

// Mêmes moyens de paiement que DriverBooking.jsx/Booking.jsx (voir Checkout.jsx).
// Les noms de marque restent tels quels ; carte et espèces sont traduits.
const METHOD_LABELS = {
  orange_money: "Orange Money",
  wave:         "Wave",
  mtn:          "MTN Mobile Money",
  moov:         "Moov Money",
  card:         "booking.paymentCard",
  cash:         "booking.paymentCash",
};

const ActivityBooking = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getItemById } = useVehicles();
  const { user, token } = useAuth();
  const { success, error } = useToast();
  const { methodePermise, catalogCountry, countryCode } = useCurrency();
  const { t, lang } = useI18n();
  const libelleMoyen = (val) => (METHOD_LABELS[val]?.includes(".") ? t(METHOD_LABELS[val]) : METHOD_LABELS[val] || val);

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
        setExtras({ bonASavoir: d.bonASavoir || [], bonASavoirDetail: d.bonASavoirDetail || null, horaires: d.horaires || null, annulation: d.annulation || null, delaiReponse: d.delaiReponse || null });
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
    ? controleHoraireActivite(horaires, { debut: activityStart, dureeMinutes: durationMinutes, pays: activity?.country }, t)
    : null;
  const ageMin = Number(activity?.ageMin) || 0;

  if (!activity) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 className={dbStyles.driverName}>{t("ab.notFound")}</h1>
        <p className={dbStyles.driverSubtitle}>{t("ab.notFoundSub")}</p>
        <Link to="/catalogue?mode=Autres" className={dbStyles.notFoundLink}>{t("ab.backToActivities")}</Link>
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
    ? { cash: libelleMoyen("cash") }
    : Object.fromEntries(Object.keys(METHOD_LABELS).filter((val) => methodePermise(val, paysActivite)).map((val) => [val, libelleMoyen(val)]));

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
      error(t("ab.errWeather"));
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim()) {
      error(t("ab.errFill"));
      return;
    }
    // Aucun document exigé pour une activité (décision de l'exploitant,
    // 2026-09-15 : les documents suivent le service ; le client ne conduit
    // pas). Le numéro de passeport reste possible, pour les prestataires qui
    // le demandent à l'accueil (plongée, sorties en mer), jamais obligatoire.
    if (!activityStart) {
      error(t("ab.errDate"));
      return;
    }
    if (activityStart < new Date()) {
      error(t("ab.errPast"));
      return;
    }
    if (!Number.isFinite(Number(participants)) || Number(participants) <= 0) {
      error(t("ab.errParticipants"));
      return;
    }
    if (capacityExceeded) {
      error(t("ab.errCapacity"));
      return;
    }
    if (horsHoraires) {
      error(horsHoraires);
      return;
    }
    if (ageMin > 0 && !ageConfirme) {
      error(t("ab.errAge", { n: ageMin }));
      return;
    }
    if (isMobile && !mobileNumber.trim()) {
      error(t("ab.errMobile"));
      return;
    }
    if (isCard && (!cardNumber.trim() || !cardHolder.trim())) {
      error(t("ab.errCard"));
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
      if (!res.ok) throw new Error(data.message || t("ab.errGeneric"));

      if (["card", "orange_money", "wave"].includes(selectedMethod) && data.booking?._id) {
        try {
          const { ok: initOk, data: initData } = await initierPaiement({ headers, body: { bookingId: data.booking._id, method: selectedMethod } });
          if (initOk) {
            window.location.href = initData.checkoutUrl;
            return;
          }
          error(t("booking.paymentGatewayDownError"));
          navigate("/booking/success", {
            state: { booking: data.booking, payment: { paymentMethod: selectedMethod, mobileNumber, initFailed: true } },
          });
          return;
        } catch {
          error(t("booking.paymentGatewayDownError"));
          navigate("/booking/success", {
            state: { booking: data.booking, payment: { paymentMethod: selectedMethod, mobileNumber, initFailed: true } },
          });
          return;
        }
      }

      success(t(wantEssai ? "ab.okTrial" : "ab.okSent"));
      navigate("/booking/success", {
        state: { booking: data.booking, payment: { paymentMethod: selectedMethod, mobileNumber } },
      });
    } catch (err) {
      error(err.message || t("ab.errGeneric"));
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
      <Link to="/catalogue?mode=Autres" className={dbStyles.backLink}>{t("ab.allActivities")}</Link>

      <div className={dbStyles.driverSummary}>
        {activity.thumbnail || activity.images?.[0]
          ? <img src={activity.thumbnail || activity.images[0]} alt={activity.title} className={dbStyles.driverAvatar} />
          : <div className={dbStyles.driverAvatarFallback}>{ACTIVITY_TYPE_ICONS[activity.activityType] || "🎟️"}</div>
        }
        <div>
          <strong className={dbStyles.driverName}>{activity.title}</strong>
          <p className={dbStyles.driverSubtitle}>{ACTIVITY_TYPE_ICONS[activity.activityType] || "🎟️"} {libelleTraduit(t, "activity", activity.activityType, ACTIVITY_TYPE_LABELS)}</p>
          <p className={dbStyles.driverMeta}>
            <Ico e="📍" /> {activity.ville || "—"} · <Ico e="⏱️" /> {activity.durationMinutes || 60} min · <Ico e="👥" /> {t("ab.upTo", { n: activity.capacity || 1 })}
            {activity.noteMoyenne > 0 && <> · <Ico e="⭐" /> {activity.noteMoyenne.toFixed(1)} ({activity.nombreAvis || 0})</>}
          </p>
        </div>
        <div className={dbStyles.reportWrap}>
          <ReportButton targetType="activity" targetId={activity._id || activity.id} compact />
        </div>
      </div>

      {galleryImages.length > 0 && (
        <section className={dbStyles.vehiclePhotos} aria-label={t("ab.photosTitle")}>
          <h2 className={dbStyles.vehiclePhotosTitle}>{t("ab.photosTitle")}</h2>
          <div className={dbStyles.vehiclePhotosGrid}>
            {galleryImages.map((image, index) => (
              <a key={image} href={image} target="_blank" rel="noreferrer" aria-label={t("ab.photoN", { i: index + 1, titre: activity.title })}>
                <img className={dbStyles.vehiclePhotoImg} src={image} alt={t("ab.photoAlt", { i: index + 1, titre: activity.title })} loading="lazy" decoding="async" />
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
      <FriseEtapes etapes={ETAPES_RESERVATION.map((e) => ({ ...e, label: t(e.cle) }))} etape={etape} />

      {etape === 1 && (
        <>
          {(extras.bonASavoir.length > 0 || extras.annulation) && (
            <section data-testid="bon-a-savoir-activite" aria-label={t("fiche.goodToKnowBook")}
              style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 16px", margin: "16px 0" }}>
              <h2 className={dbStyles.sectionTitle} style={{ marginTop: 0 }}>{t("fiche.goodToKnowBook")}</h2>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: ".9rem", color: "#334155" }}>
                {lignesBonASavoir(t, lang, extras.bonASavoir, extras.bonASavoirDetail).map((l) => <li key={l}>{l}</li>)}
                {extras.annulation && <li>{t("fiche.cancellation")} {libelleAnnulation(t, extras.annulation)}.</li>}
              </ul>
            </section>
          )}

          {activity.essaiDisponible && (
            <div className={dbStyles.fieldBlockTight}>
              <label className={dbStyles.fieldLabel} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={wantEssai} onChange={(e) => setWantEssai(e.target.checked)} />
                <Ico e="🔰" /> {t("ab.trialPrefix")} ({t("spot.duration", { min: activity.essaiDurationMinutes || 30 })}{activity.essaiPrice != null && <>, <PriceTag amountUSD={activity.essaiPrice} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} compact /></>}) {t("ab.trialSuffix")}
              </label>
            </div>
          )}

          <h2 className={dbStyles.sectionTitle}>{t("ab.dateTimeTitle")}</h2>
          <div className={dbStyles.dateTimeGrid}>
            <label className={dbStyles.fieldCol}>
              <span className={dbStyles.fieldColLabel}>{t("ab.dateLabel")}</span>
              <input type="date" value={activityDate} min={new Date().toISOString().split("T")[0]}
                onChange={(e) => setActivityDate(e.target.value)}
                className={dbStyles.textInput} />
            </label>
            <label className={dbStyles.fieldCol}>
              <span className={dbStyles.fieldColLabel}>{t("ab.timeLabel")}</span>
              <input type="time" value={activityTime}
                onChange={(e) => setActivityTime(e.target.value)}
                className={dbStyles.textInput} />
            </label>
          </div>
          {horaires && (
            <p className={dbStyles.hoursHint} data-testid="horaires-partenaire">
              <Ico e="🕘" /> {t("ab.hours", { horaires: libelleHoraires(horaires, t), min: durationMinutes })}
            </p>
          )}
          {horsHoraires && (
            <div className={dbStyles.conflictWarning} role="alert">
              <Ico e="⛔" /> {horsHoraires}
            </div>
          )}
          {capacityExceeded && (
            <div className={dbStyles.conflictWarning}>
              <Ico e="⛔" /> {t("ab.capacityExceeded", { n: remainingCapacity })}
            </div>
          )}
          <div className={dbStyles.fieldBlock}>
            <label className={dbStyles.fieldLabel}>{t("ab.participants")}</label>
            <input type="number" min="1" max={activity.capacity || 1} value={participants}
              onChange={(e) => setParticipants(e.target.value)}
              className={dbStyles.textInput} />
            <p className={dbStyles.hoursHint}>
              {activity.priceUnit === "per_session"
                ? t("ab.flatPrice")
                : <><PriceTag amountUSD={unitPrice} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} enteredAmount={enteredUnitPrice} enteredCurrency={activity.priceEntryCurrency} compact /> {t("ab.perPerson")}</>}
            </p>
          </div>
          <div className={dbStyles.fieldBlockTight}>
            <label className={dbStyles.fieldLabel}>{t("booking.notesPlaceholder")}</label>
            <input type="text" placeholder={t("ab.notesPh")} value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={dbStyles.textInput} />
          </div>

          <div className={dbStyles.totalBar}>
            <span className={dbStyles.totalLabel}>{t("ab.totalEstimated")}</span>
            <strong className={dbStyles.totalValue}>
              <PriceTag amountUSD={total} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} enteredAmount={enteredTotal} enteredCurrency={activity.priceEntryCurrency} />
            </strong>
          </div>

          <button type="button" className={dbStyles.submitBtn} onClick={suivant1}
            disabled={!activityStart || capacityExceeded || !!horsHoraires}>
            {t("booking.next")}
          </button>
        </>
      )}

      {etape === 2 && (
        <>
          <h2 className={dbStyles.sectionTitle}>{t("booking.etape2")}</h2>
          <div className={dbStyles.formGrid2}>
            <input className={styles.input} placeholder={t("booking.firstNamePlaceholder")} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <input className={styles.input} placeholder={t("booking.lastNamePlaceholder")} value={lastName} onChange={(e) => setLastName(e.target.value)} />
            <input className={styles.input} type="email" placeholder={t("booking.emailPlaceholder")} value={email} onChange={(e) => setEmail(e.target.value)} />
            <input className={styles.input} type="tel" placeholder={t("booking.phonePlaceholder")} value={phone} onChange={(e) => setPhone(e.target.value)} />
            <input className={`${styles.input} ${dbStyles.fieldFull}`} placeholder={t("ab.passportPh")} value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} />
          </div>

          <h2 className={dbStyles.sectionTitle}>{t("booking.paymentMethodTitle")}</h2>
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
              {t("ab.cashMessage")}
            </p>
          )}

          {isMobile && (
            <div className={dbStyles.fieldBlock}>
              <label className={dbStyles.fieldLabel}>{t("checkout.mobileNumber")}</label>
              <input type="tel" placeholder="Ex: +212 6 00 00 00 00" value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className={dbStyles.textInput} />
            </div>
          )}

          {isCard && (
            <div className={dbStyles.cardFieldsWrap}>
              <div>
                <label className={dbStyles.fieldLabel}>{t("checkout.cardNumber")}</label>
                <input type="text" placeholder="1234 5678 9012 3456" maxLength={19} value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className={dbStyles.textInput} />
              </div>
              <div>
                <label className={dbStyles.fieldLabel}>{t("checkout.cardHolder")}</label>
                <input type="text" placeholder={t("ab.cardHolderPh")} value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  className={dbStyles.textInput} />
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button type="button" className={dbStyles.backLink} onClick={() => setEtape(1)} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 44 }}>{t("iel.previous")}</button>
            <button type="button" className={dbStyles.submitBtn} onClick={() => setEtape(3)}
              disabled={!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim() || (isMobile && !mobileNumber.trim()) || (isCard && (!cardNumber.trim() || !cardHolder.trim()))}>
              {t("booking.viewSummary")}
            </button>
          </div>
        </>
      )}

      {etape === 3 && (
        <>
          <h2 className={dbStyles.sectionTitle}>{t("booking.etape3")}</h2>
          <ul data-testid="recapitulatif-activite" style={{ margin: "0 0 12px", paddingLeft: 18, lineHeight: 1.7, fontSize: ".9rem", color: "#334155" }}>
            <li><strong>{activity.title}</strong>{wantEssai ? t("ab.trialTag") : ""}</li>
            <li>{activityStart ? activityStart.toLocaleString(lang === "zh" ? "zh-Hans" : lang, { dateStyle: "full", timeStyle: "short" }) : "—"} · {t("ab.participantsN", { n: Number(participants) || 1 })}</li>
            <li>{firstName} {lastName} · {email} · {phone}</li>
            <li>{t("booking.paymentLabel")} : {visibleMethodLabels[selectedMethod] || selectedMethod}</li>
          </ul>

          {(extras.bonASavoir.length > 0 || extras.annulation) && (
            <section data-testid="bon-a-savoir-activite" aria-label={t("fiche.goodToKnowBook")}
              style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 16px", margin: "16px 0" }}>
              <h2 className={dbStyles.sectionTitle} style={{ marginTop: 0 }}>{t("fiche.goodToKnowBook")}</h2>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: ".9rem", color: "#334155" }}>
                {lignesBonASavoir(t, lang, extras.bonASavoir, extras.bonASavoirDetail).map((l) => <li key={l}>{l}</li>)}
                {extras.annulation && <li>{t("fiche.cancellation")} {libelleAnnulation(t, extras.annulation)}.</li>}
              </ul>
            </section>
          )}

          {isWeatherDependent(activity) && (
            <div className={dbStyles.fieldBlockTight} style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 12, padding: "12px 14px" }}>
              <p style={{ margin: "0 0 8px", fontWeight: 800, color: "#1e3a8a", fontSize: ".92rem" }}><Ico e="🌤️" /> {t("ab.weatherTitle")}</p>
              <p style={{ margin: "0 0 10px", fontSize: ".86rem", color: "#1e3a8a", lineHeight: 1.5 }}>{t("ab.weatherText")}</p>
              <label className={dbStyles.fieldLabel} style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", minHeight: 44 }}>
                <input type="checkbox" checked={weatherAck} onChange={(e) => setWeatherAck(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: "0 0 auto" }} />
                <span>{t("ab.weatherAck")}</span>
              </label>
            </div>
          )}

          {ageMin > 0 && (
            <div className={dbStyles.fieldBlockTight}>
              <label className={dbStyles.fieldLabel} style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", minHeight: 44 }}>
                <input type="checkbox" checked={ageConfirme} onChange={(e) => setAgeConfirme(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: "0 0 auto" }} />
                <span>{t("ab.ageConfirm", { n: ageMin })}</span>
              </label>
            </div>
          )}

          <div className={dbStyles.totalBar}>
            <span className={dbStyles.totalLabel}>{t("ab.totalEstimated")}</span>
            <strong className={dbStyles.totalValue}>
              <PriceTag amountUSD={total} pinnedCurrency={activity.currency} devisePrix={activity.prixDevise} enteredAmount={enteredTotal} enteredCurrency={activity.priceEntryCurrency} />
            </strong>
          </div>

          <p data-testid="delai-reponse" style={{ margin: "8px 0", fontSize: ".86rem", color: "#475569" }}>
            {t("ab.responseDelay")}
          </p>

          <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
            <button type="button" className={dbStyles.backLink} onClick={() => setEtape(2)} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 44 }}>{t("booking.editButton")}</button>
            <button onClick={handleSubmit} disabled={submitting || !activityStart || capacityExceeded || !!horsHoraires || (ageMin > 0 && !ageConfirme) || (isWeatherDependent(activity) && !weatherAck)}
              className={dbStyles.submitBtn}>
              {submitting ? t("iel.sending") : wantEssai ? t("ab.bookTrial") : t("card.book")}
            </button>
          </div>
        </>
      )}

      <AvisRessource targetType="activity" targetId={activity._id || activity.id} />
    </div>
  );
};

export default ActivityBooking;
