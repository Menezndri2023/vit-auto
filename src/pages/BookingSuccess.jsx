import Ico from "../components/Icone/Ico";
import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCurrency } from "../context/CurrencyContext";
import { useNotifications } from "../context/NotificationContext";
import { useI18n } from "../context/I18nContext";
import { libelleOu, localeDe } from "../utils/localeLangue";
import PriceTag from "../components/PriceTag/PriceTag";
import { COMPANY, COMPANY_ADDRESS } from "../constants/company";
import styles from "./BookingSuccess.module.css";

const CONDITIONS = [
  "1. Le locataire s'engage à restituer le véhicule dans l'état décrit au moment de la prise en charge.",
  "2. Tout dommage constaté sera imputé sur la caution versée.",
  "3. Le véhicule doit être restitué avec le même niveau d'essence.",
  "4. L'utilisation hors territoire national est interdite sauf accord écrit.",
  "5. En cas d'accident ou de panne, prévenir immédiatement le partenaire bailleur (et VIT AUTO si besoin d'assistance).",
  "6. Le non-respect entraîne la perte totale ou partielle de la caution.",
  "7. Sous-location à un tiers formellement interdite.",
];

const OPTION_LABELS = {
  gps: "GPS intégré",
  babySeat: "Siège bébé",
  insurance: "Prime d'assurance",
  driver: "Chauffeur privé",
  additionalDriver: "Conducteur additionnel",
  unlimitedMileage: "Kilométrage illimité",
  airportDelivery: "Remise / restitution gare ou aéroport",
};

// Formate une date ISO ou YYYY-MM-DD en "20 décembre 2025"
const fmtDate = (d, lang = "fr") => {
  if (!d) return "—";
  try {
    // Évite le décalage UTC en splitant la chaîne ISO
    const [year, month, day] = d.toString().split("T")[0].split("-");
    return new Date(Number(year), Number(month) - 1, Number(day))
      .toLocaleDateString(localeDe(lang), { day: "numeric", month: "long", year: "numeric" });
  } catch { return d; }
};

const BookingSuccess = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { fmt: fmtVisiteur, fmtPinned, formatLiteral } = useCurrency();
  const booking  = location.state?.booking;
  const paymentInitFailed = !!location.state?.payment?.initFailed;
  const { triggerCelebration } = useNotifications();
  const { t, lang } = useI18n();

  // Déclenché une seule fois par visite de cette page (un remount via retour
  // arrière/actualisation ne doit pas relancer l'animation — booking.isFirstBooking
  // reste true dans le state mémorisé même après la 2e réservation du client).
  const celebrated = useRef(false);
  useEffect(() => {
    if (booking?.isFirstBooking && !celebrated.current) {
      celebrated.current = true;
      triggerCelebration({
        emoji:   "🥳",
        title:   t("bs.premiere"),
        message: t("bs.premiereMsg"),
      });
    }
  }, [booking, triggerCelebration, t]);

  // N° du contrat = référence de la réservation (le tirage au hasard changeait
  // à chaque affichage et ne correspondait à rien en base).
  const contractNumber = booking?.reference || "—";
  const idSuivi = booking?.serverBookingId || booking?._id || null;
  const today = new Date().toLocaleDateString(localeDe(lang), { year: "numeric", month: "long", day: "numeric" });

  if (!booking) {
    return (
      <div style={{
        minHeight: "60vh", display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", padding: "3rem 1.5rem", textAlign: "center",
      }}>
        <div style={{ fontSize: "3rem", marginBottom: 16 }}><Ico e="📋" /></div>
        <h2 style={{ color: "#0f1b3f", margin: "0 0 10px" }}>{t("bs.aucune")}</h2>
        <p style={{ color: "#5a6a8a", marginBottom: 24 }}>
          {t("bs.aucuneAide")}
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link to="/catalogue" style={{ background: "#ff4d2d", color: "#fff", padding: "12px 24px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}>
            {t("bs.explorer")}
          </Link>
          <button onClick={() => navigate(-1)} style={{ background: "transparent", border: "1.5px solid #d1d9e8", color: "#0f1b3f", padding: "11px 22px", borderRadius: 10, cursor: "pointer", fontWeight: 600 }}>
            {t("bs.retour")}
          </button>
        </div>
      </div>
    );
  }

  const isEssai = booking.type === "essai";
  const isLeasing = booking.type === "leasing";
  // Montants dans la devise de l'annonce (celle du partenaire), comme à l'étape
  // de réservation — sinon le contrat change de chiffre avec le taux du jour.
  const devise = booking.devise || null;
  // Montants renvoyés par le serveur dans la devise de la réservation (lot 3,
  // 2026-12-03) : affichés tels quels. Sinon (estimation locale), en USD.
  const montantsDevise = booking.montantsDevise && booking.montantsDevise !== "USD" ? booking.montantsDevise : null;
  const fmt = (m) => (montantsDevise ? formatLiteral(Number(m) || 0, montantsDevise) : devise ? fmtPinned(m, devise) : fmtVisiteur(m));
  const MODES_PAIEMENT = { cash: t("bs.pay.cash"), card: libelleOu(t, "gc.pay.card", "Carte bancaire"), virement: libelleOu(t, "gc.pay.virement", "Virement bancaire"), mobile: t("bs.pay.mobile") };
  const modePaiement = MODES_PAIEMENT[booking.paidWith] || (booking.paidWith ? booking.paidWith : t("bs.pay.direct"));
  // Pièce détachée : commande livrée, pas de contrat de location — un
  // récapitulatif de commande remplace le bloc contrat ci-dessous.
  const isPiece = booking.type === "piece";
  // Bug réel corrigé (audit conversion) : le bandeau affichait "Réservation
  // confirmée !" de façon inconditionnelle, alors que le statut réel à ce
  // stade est TOUJOURS "pending" (Booking.js default — le partenaire dispose
  // de 2 h pour accepter, voir partnerResponseReminders côté email). Le
  // client croyait sa réservation actée alors qu'elle ne l'était pas encore
  // — message trompeur, contraire à "chaque utilisateur doit comprendre ce
  // qui se passe après son action".
  const isPendingConfirmation = !isEssai && booking.status === "pending";
  const activeOptions = Object.entries(booking.selectedOptions || {})
    .filter(([, v]) => v)
    .map(([k]) => libelleOu(t, `gc.m.opt.${k}`, libelleOu(t, `dc.opt.${k}`, OPTION_LABELS[k] || k)));

  const handlePrint = () => window.print();

  return (
    <div className={styles.page}>
      {/* ── Bandeau succès ─────────────────────── */}
      <div className={styles.successBanner}>
        <span className={styles.successIcon}>{isPendingConfirmation ? "⏳" : "✓"}</span>
        <div>
          <h1>
            {isEssai ? t("bs.titre.essai")
              : isPiece ? t("bs.titre.piece")
              : isPendingConfirmation ? t("bs.titre.attente")
              : t("bs.titre.confirmee")}
          </h1>
          <p>{t("bs.merci")} {booking.firstName || booking.clientInfo?.firstName || ""} {booking.lastName || booking.clientInfo?.lastName || ""}. {isPiece ? t("bs.recapCi") : t("bs.contratCi")}</p>
        </div>
      </div>

      {/* ── Prochaines étapes — en attente de confirmation partenaire ───── */}
      {isPendingConfirmation && (
        <div style={{ background: "#eff6ff", border: "1.5px solid #bfdbfe", borderRadius: 12, padding: "16px 18px", margin: "0 auto 1.5rem", maxWidth: 900 }}>
          <strong style={{ color: "#1e3a8a", display: "block", marginBottom: 8 }}><Ico e="📋" /> {t("bs.maintenant")}</strong>
          <ol style={{ margin: 0, paddingLeft: 20, color: "#1e3a8a", fontSize: ".88rem", lineHeight: 1.7 }}>
            <li>{t("bs.e1a")} <strong>{t("bs.e1b")}</strong> {t("bs.e1c")}</li>
            <li>{isPiece ? t("bs.e2a.piece") : t("bs.e2a")} <strong>{t("bs.e2b")}</strong> {booking.type === "chauffeur" ? t("bs.e2c.chauffeur") : isPiece ? t("bs.e2c.piece") : t("bs.e2c")}</li>
            <li>{t("bs.e3")}</li>
            <li>{t("bs.e4")}</li>
            <li>{t("bs.e5")} {idSuivi ? <Link to={`/suivi/${idSuivi}`} style={{ color: "#1d4ed8", fontWeight: 700 }}>{t("bs.e5suivi")}</Link> : <Link to="/dashboard" style={{ color: "#1d4ed8", fontWeight: 700 }}>{t("bs.e5tdb")}</Link>}.</li>
          </ol>
        </div>
      )}

      {/* ── Avertissement paiement en ligne non initié ─────────────────── */}
      {paymentInitFailed && (
        <div style={{ background: "#fef3c7", border: "1.5px solid #f59e0b", borderRadius: 12, padding: "14px 18px", margin: "0 auto 1.5rem", maxWidth: 900, display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span style={{ fontSize: "1.3rem" }}><Ico e="⚠" /></span>
          <div style={{ fontSize: ".88rem", color: "#78350f" }}>
            <strong>{t("bs.pi.a")}</strong>{t("bs.pi.b")} <Link to="/dashboard" style={{ color: "#78350f", textDecoration: "underline", fontWeight: 700 }}>{t("bs.pi.tdb")}</Link> {t("bs.pi.c")}
          </div>
        </div>
      )}

      {/* ── Récapitulatif de commande (pièce détachée) ─── */}
      {isPiece && (
        <div className={styles.contract} id="contract-to-print">
          <div className={styles.contractHeader}>
            <div className={styles.contractLogo}><strong>VIT AUTO</strong><span>{t("bs.pc.logo")}</span></div>
            <div className={styles.contractMeta}>
              <div><span>{t("bs.pc.reference")}</span><strong>{booking.reference}</strong></div>
              <div><span>{t("bs.pc.date")}</span><strong>{today}</strong></div>
              <div><span>{t("bs.pc.type")}</span><strong className={styles.tagLocation}>{booking.piece?.saleMode === "import" ? t("bs.pc.import") : t("bs.pc.direct")}</strong></div>
            </div>
          </div>
          <div className={styles.contractBody}>
            <div className={styles.contractSection}>
              <h2>{t("bs.pc.commande")}</h2>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}><span>{t("bs.pc.quantite")}</span><strong>{booking.piece?.quantity || 1}</strong></div>
                <div className={styles.infoItem}><span>{t("bs.pc.prixUnitaire")}</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece?.unitPrice || 0} pinnedCurrency={booking.piece?.currency} enteredAmount={booking.piece?.unitPriceEntered} enteredCurrency={booking.piece?.currency} /></strong></div>
                <div className={styles.infoItem}><span>{t("bs.pc.livraison")}</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece?.delivery?.fee || 0} pinnedCurrency={booking.piece?.currency} /></strong></div>
                {booking.piece?.importFees > 0 && <div className={styles.infoItem}><span>{t("bs.pc.fraisImport")}</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece.importFees} pinnedCurrency={booking.piece?.currency} /></strong></div>}
                <div className={styles.infoItem}><span>{t("bs.pc.total")}</span><strong><PriceTag amountUSD={booking.montantTotal || 0} pinnedCurrency={booking.piece?.currency} /></strong></div>
                {booking.piece?.deposit > 0 && <div className={styles.infoItem}><span>{t("bs.pc.acompte")}</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece.deposit} pinnedCurrency={booking.piece?.currency} /></strong></div>}
              </div>
            </div>
            <div className={styles.contractSection}>
              <h2>{t("bs.pc.adresse")}</h2>
              <p>{booking.piece?.delivery?.address}, {booking.piece?.delivery?.ville} ({booking.piece?.delivery?.country})</p>
              {booking.piece?.delivery?.daysMin != null && <p>{t("bs.pc.delai", { min: booking.piece.delivery.daysMin, max: booking.piece.delivery.daysMax })}{booking.piece?.saleMode === "import" ? " " + t("bs.pc.apresImport") : ""}.</p>}
              <p>{t("bs.pc.reglement")}</p>
            </div>
          </div>
          <div className={styles.contractFooter}>
            <p>VIT AUTO — {today} — {t("bs.ref")} {booking.reference}</p>
          </div>
        </div>
      )}

      {/* ── Reçu de réservation ───────────────── */}
      {!isPiece && (
      <div className={styles.contract} id="contract-to-print">
        {/* En-tête contrat */}
        <div className={styles.contractHeader}>
          <div className={styles.contractLogo}>
            <strong>VIT AUTO</strong>
            <span>{t("rcu.sousMarque")}</span>
          </div>
          <div className={styles.contractMeta}>
            <div><span>{t("bsr.numRecu")}</span><strong>{contractNumber}</strong></div>
            <div><span>{t("bsr.dateEmission")}</span><strong>{today}</strong></div>
            <div>
              <span>{t("bsr.type")}</span>
              <strong className={isEssai ? styles.tagEssai : styles.tagLocation}>
                {t(isEssai ? "bsr.t.essai" : isLeasing ? "bsr.t.leasing" : "bsr.t.location")}
              </strong>
            </div>
          </div>
        </div>

        <div className={styles.contractBody}>
          {/* Parties */}
          <div className={styles.contractSection}>
            <h2>{t("bsr.parties")}</h2>
            <div className={styles.partiesGrid}>
              <div className={styles.party}>
                <h3>{t(isEssai ? "bsr.vendeur" : "bsr.bailleur")}</h3>
                {/* Le bailleur est le PARTENAIRE propriétaire du véhicule : le
                    client le paie directement. VIT AUTO n'est que la plateforme
                    de mise en relation (bloc ci-dessous). */}
                <p><strong>{booking.partnerName || t("bsr.partProprio")}</strong></p>
                {booking.partnerCity && <p>{booking.partnerCity}</p>}
                {/* Seulement si l'identité du partenaire est vérifiée (14/12/2026). */}
                {booking.partnerIdentiteVerifiee && <p>{t("bsr.partVerifie")}</p>}
              </div>
              <div className={styles.party}>
                <h3>{t("bsr.plateforme")}</h3>
                <p><strong>{COMPANY.name}</strong></p>
                <p>{t("bsr.editee", { societe: `${COMPANY.legalName} ${COMPANY.legalForm}` })}</p>
                <p>RC {COMPANY.rc} Casablanca · ICE {COMPANY.ice}</p>
                <p>{COMPANY_ADDRESS}</p>
                <p>{COMPANY.email}</p>
              </div>
              <div className={styles.party}>
                <h3>{t("bsr.locataire")}</h3>
                <p><strong>{booking.firstName} {booking.lastName}</strong></p>
                <p>{booking.email}</p>
                <p>{booking.phone}</p>
                {booking.clientVerification?.idType && (
                  <p>
                    {booking.clientVerification.idType.toUpperCase()} : {booking.clientVerification.idNumber}
                  </p>
                )}
                {booking.clientVerification?.address && (
                  <p>{booking.clientVerification.address}</p>
                )}
              </div>
            </div>
          </div>

          {/* Véhicule */}
          <div className={styles.contractSection}>
            <h2>{t("rcu.vehicule")}</h2>
            <div className={styles.infoGrid}>
              <div className={styles.infoItem}><span>{t("bsr.modele")}</span><strong>{booking.vehicleName}</strong></div>
              <div className={styles.infoItem}><span>{t("bsr.type")}</span><strong>{booking.vehicleType || "—"}</strong></div>
              <div className={styles.infoItem}><span>{t("bsr.mode")}</span><strong>{booking.vehicleMode || t("bsr.t.location")}</strong></div>
              <div className={styles.infoItem}><span>{t("rcu.tarifJour")}</span><strong><PriceTag amountUSD={booking.pricePerDay || 0} pinnedCurrency={devise} devisePrix={booking.pricePerDayDevise} enteredAmount={booking.pricePerDayEntered} enteredCurrency={booking.priceEntryCurrency} /></strong></div>
            </div>
          </div>

          {/* Modalités */}
          {isEssai ? (
            <div className={styles.contractSection}>
              <h2>{t("bsr.modEssai")}</h2>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}><span>{t("bsr.dateRdv")}</span><strong>{fmtDate(booking.preferredDate, lang)}</strong></div>
                <div className={styles.infoItem}><span>{t("bsr.heure")}</span><strong>{booking.preferredTime || "—"}</strong></div>
                <div className={styles.infoItem}><span>{t("bsr.notes")}</span><strong>{booking.notes || t("bsr.aucune")}</strong></div>
              </div>
            </div>
          ) : (
            <div className={styles.contractSection}>
              <h2>{t("bsr.modLoc")}</h2>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}><span>{t("rcu.debut")}</span><strong>{fmtDate(booking.startDate, lang)}</strong></div>
                <div className={styles.infoItem}><span>{t("rcu.fin")}</span><strong>{fmtDate(booking.endDate, lang)}</strong></div>
                <div className={styles.infoItem}><span>{t("rcu.duree")}</span><strong>{t(booking.days > 1 ? "rcu.jours" : "rcu.jour", { n: booking.days })}</strong></div>
                <div className={styles.infoItem}><span>{t("bsr.lieuPrise")}</span><strong>{booking.pickupLocation || booking.pickupAddress || "—"}</strong></div>
                {activeOptions.length > 0 && (
                  <div className={styles.infoItem}><span>{t("rcu.options")}</span><strong>{activeOptions.join(", ")}</strong></div>
                )}
              </div>
            </div>
          )}

          {/* Conditions financières */}
          <div className={styles.contractSection}>
            <h2>{t("rcu.finances")}</h2>
            <div className={styles.financialTable}>
              {!isEssai && (
                <>
                  <div className={styles.fRow}><span>{t("bsr.prixBase")}</span><span>{fmt(booking.baseTotal || 0)}</span></div>
                  <div className={styles.fRow}><span>{t("rcu.options")}</span><span>{fmt(booking.optionsTotal || 0)}</span></div>
                </>
              )}
              {booking.fraisService > 0 && <div className={styles.fRow}><span>{t("rcu.frais")}</span><span>{fmt(booking.fraisService)}</span></div>}
              <div className={`${styles.fRow} ${styles.fRowTotal}`}>
                <span>{t("bsr.totalPayer")}</span>
                {/* montantTotal = champ backend, total = champ frontend booking */}
                <span>{montantsDevise ? fmt(booking.montantTotal || booking.total || 0) : <PriceTag amountUSD={booking.montantTotal || booking.total || 0} pinnedCurrency={devise} />}</span>
              </div>
              {!isEssai && (booking.cautionAmount > 0) && (
                <div className={`${styles.fRow} ${styles.fRowCaution}`}>
                  <span>{t("bsr.caution")}</span>
                  <span>{fmt(booking.cautionAmount)}</span>
                </div>
              )}
              <div className={styles.fRow} style={{ color: "#64748b", fontSize: "0.82rem" }}>
                <span>{t("bsr.modePaiement")}</span>
                <span>{modePaiement}</span>
              </div>
            </div>
          </div>

          {/* Conditions générales */}
          <div className={styles.contractSection}>
            <h2>{t("rcu.conditions")}</h2>
            {/* Comme le reçu /contract : conditions en français, qui fait foi. */}
            {lang !== "fr" && <p role="note" style={{ fontSize: ".85rem", color: "#1e3a8a", margin: "0 0 10px" }}>{t("rcu.foi")}</p>}
            <ol className={styles.conditionsList} lang="fr" dir="ltr">
              {CONDITIONS.map((c, i) => (
                <li key={i}>{c.replace(/^\d+\.\s/, "")}</li>
              ))}
            </ol>
          </div>

          {/* Signature */}
          <div className={styles.contractSection}>
            <h2>{t("bsr.signatures")}</h2>
            <div className={styles.signaturesGrid}>
              <div className={styles.signatureBox}>
                <p>{t(isEssai ? "bsr.vendeur" : "bsr.bailleur")}</p>
                <div className={styles.signatureLine}>
                  <em>{booking.partnerName || t("bsr.lePartenaire")}</em>
                </div>
                <small>{t("bsr.accPart")}</small>
              </div>
              <div className={styles.signatureBox}>
                <p>{t("bsr.locataire")}</p>
                <div className={styles.signatureLine}>
                  <em>{booking.firstName} {booking.lastName}</em>
                </div>
                <small>{t("bsr.accClient")}</small>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.contractFooter}>
          {/* Aligné sur le reçu /contract (accord de l'exploitant, 31/12/2026) : ce
              document récapitule la demande et son acceptation ; il n'est pas un
              contrat de location définitif. */}
          <p>{t("bsr.pied")}</p>
          <p>VIT AUTO — {today} — {t("bs.ref")} {contractNumber}</p>
        </div>
      </div>
      )}

      {/* ── Actions ──────────────────────────── */}
      <div className={styles.actions}>
        {idSuivi && (
          <Link to={`/suivi/${idSuivi}`} className={styles.btnPrimary} data-testid="lien-suivi">
            {t("bs.suivre")}
          </Link>
        )}
        <button className={styles.btnPrint} onClick={handlePrint}>
          {t("bs.imprimer")}
        </button>
        <Link to={isPiece ? "/catalogue?mode=Pieces" : "/catalogue"} className={styles.btnPrimary}>
          {isPiece ? t("bs.autresPieces") : t("bs.autresVehicules")}
        </Link>
        <Link to="/dashboard" className={styles.btnSecondary}>
          {t("bs.monTdb")}
        </Link>
      </div>

      {/* ── Info support ─────────────────────── */}
      <div className={styles.supportBox}>
        <strong>{t("bs.aide")}</strong>
        <p>{t("bs.support")} <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>
      </div>
    </div>
  );
};

export default BookingSuccess;
