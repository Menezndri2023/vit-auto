import Ico from "../components/Icone/Ico";
import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCurrency } from "../context/CurrencyContext";
import { useNotifications } from "../context/NotificationContext";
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
const fmtDate = (d) => {
  if (!d) return "—";
  try {
    // Évite le décalage UTC en splitant la chaîne ISO
    const [year, month, day] = d.toString().split("T")[0].split("-");
    return new Date(Number(year), Number(month) - 1, Number(day))
      .toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  } catch { return d; }
};

const BookingSuccess = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { fmt: fmtVisiteur, fmtPinned, formatLiteral } = useCurrency();
  const booking  = location.state?.booking;
  const paymentInitFailed = !!location.state?.payment?.initFailed;
  const { triggerCelebration } = useNotifications();

  // Déclenché une seule fois par visite de cette page (un remount via retour
  // arrière/actualisation ne doit pas relancer l'animation — booking.isFirstBooking
  // reste true dans le state mémorisé même après la 2e réservation du client).
  const celebrated = useRef(false);
  useEffect(() => {
    if (booking?.isFirstBooking && !celebrated.current) {
      celebrated.current = true;
      triggerCelebration({
        emoji:   "🥳",
        title:   "Votre toute première réservation !",
        message: "Merci de votre confiance — bienvenue chez VIT AUTO. Bonne route !",
      });
    }
  }, [booking, triggerCelebration]);

  // N° du contrat = référence de la réservation (le tirage au hasard changeait
  // à chaque affichage et ne correspondait à rien en base).
  const contractNumber = booking?.reference || "—";
  const idSuivi = booking?.serverBookingId || booking?._id || null;
  const today = new Date().toLocaleDateString("fr-FR", { year: "numeric", month: "long", day: "numeric" });

  if (!booking) {
    return (
      <div style={{
        minHeight: "60vh", display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", padding: "3rem 1.5rem", textAlign: "center",
      }}>
        <div style={{ fontSize: "3rem", marginBottom: 16 }}><Ico e="📋" /></div>
        <h2 style={{ color: "#0f1b3f", margin: "0 0 10px" }}>Aucune réservation trouvée</h2>
        <p style={{ color: "#5a6a8a", marginBottom: 24 }}>
          Cette page est accessible uniquement après une réservation.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link to="/catalogue" style={{ background: "#ff4d2d", color: "#fff", padding: "12px 24px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}>
            Explorer le catalogue
          </Link>
          <button onClick={() => navigate(-1)} style={{ background: "transparent", border: "1.5px solid #d1d9e8", color: "#0f1b3f", padding: "11px 22px", borderRadius: 10, cursor: "pointer", fontWeight: 600 }}>
            ← Retour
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
  const MODES_PAIEMENT = { cash: "Espèces, au partenaire", card: "Carte bancaire", virement: "Virement bancaire", mobile: "Mobile money" };
  const modePaiement = MODES_PAIEMENT[booking.paidWith] || (booking.paidWith ? booking.paidWith : "Directement au partenaire");
  // Pièce détachée : commande livrée, pas de contrat de location — un
  // récapitulatif de commande remplace le bloc contrat ci-dessous.
  const isPiece = booking.type === "piece";
  // Bug réel corrigé (audit conversion) : le bandeau affichait "Réservation
  // confirmée !" de façon inconditionnelle, alors que le statut réel à ce
  // stade est TOUJOURS "pending" (Booking.js default — le partenaire dispose
  // de 24h pour accepter, voir newBookingPartnerTemplate côté email). Le
  // client croyait sa réservation actée alors qu'elle ne l'était pas encore
  // — message trompeur, contraire à "chaque utilisateur doit comprendre ce
  // qui se passe après son action".
  const isPendingConfirmation = !isEssai && booking.status === "pending";
  const activeOptions = Object.entries(booking.selectedOptions || {})
    .filter(([, v]) => v)
    .map(([k]) => OPTION_LABELS[k] || k);

  const handlePrint = () => window.print();

  return (
    <div className={styles.page}>
      {/* ── Bandeau succès ─────────────────────── */}
      <div className={styles.successBanner}>
        <span className={styles.successIcon}>{isPendingConfirmation ? "⏳" : "✓"}</span>
        <div>
          <h1>
            {isEssai ? "Demande d'essai envoyée !"
              : isPiece ? "Commande enregistrée !"
              : isPendingConfirmation ? "Réservation enregistrée !"
              : "Réservation confirmée !"}
          </h1>
          <p>Merci {booking.firstName || booking.clientInfo?.firstName || ""} {booking.lastName || booking.clientInfo?.lastName || ""}. {isPiece ? "Le récapitulatif de votre commande est ci-dessous." : "Votre contrat numérique est généré ci-dessous."}</p>
        </div>
      </div>

      {/* ── Prochaines étapes — en attente de confirmation partenaire ───── */}
      {isPendingConfirmation && (
        <div style={{ background: "#eff6ff", border: "1.5px solid #bfdbfe", borderRadius: 12, padding: "16px 18px", margin: "0 auto 1.5rem", maxWidth: 900 }}>
          <strong style={{ color: "#1e3a8a", display: "block", marginBottom: 8 }}><Ico e="📋" /> Ce qui se passe maintenant</strong>
          <ol style={{ margin: 0, paddingLeft: 20, color: "#1e3a8a", fontSize: ".88rem", lineHeight: 1.7 }}>
            <li>Votre demande a été <strong>transmise directement au partenaire</strong> — aucune étape intermédiaire.</li>
            <li>Le {isPiece ? "vendeur" : "partenaire"} dispose de <strong>2 heures</strong> pour confirmer votre {booking.type === "chauffeur" ? "mission" : isPiece ? "commande" : "réservation"}.</li>
            <li>Sans réponse dans ce délai, la demande est annulée automatiquement et vous êtes prévenu.</li>
            <li>Vous recevrez un e-mail et une notification dès qu'il aura répondu.</li>
            <li>Suivez où en est votre demande sur {idSuivi ? <Link to={`/suivi/${idSuivi}`} style={{ color: "#1d4ed8", fontWeight: 700 }}>sa page de suivi</Link> : <Link to="/dashboard" style={{ color: "#1d4ed8", fontWeight: 700 }}>votre tableau de bord</Link>}.</li>
          </ol>
        </div>
      )}

      {/* ── Avertissement paiement en ligne non initié ─────────────────── */}
      {paymentInitFailed && (
        <div style={{ background: "#fef3c7", border: "1.5px solid #f59e0b", borderRadius: 12, padding: "14px 18px", margin: "0 auto 1.5rem", maxWidth: 900, display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span style={{ fontSize: "1.3rem" }}><Ico e="⚠" /></span>
          <div style={{ fontSize: ".88rem", color: "#78350f" }}>
            <strong>Votre réservation est bien enregistrée</strong>, mais le paiement en ligne n'a pas pu être initié (passerelle momentanément indisponible). Rendez-vous sur votre <Link to="/dashboard" style={{ color: "#78350f", textDecoration: "underline", fontWeight: 700 }}>tableau de bord</Link> pour réessayer le paiement, ou contactez le support.
          </div>
        </div>
      )}

      {/* ── Récapitulatif de commande (pièce détachée) ─── */}
      {isPiece && (
        <div className={styles.contract} id="contract-to-print">
          <div className={styles.contractHeader}>
            <div className={styles.contractLogo}><strong>VIT AUTO</strong><span>Pièces détachées</span></div>
            <div className={styles.contractMeta}>
              <div><span>Référence</span><strong>{booking.reference}</strong></div>
              <div><span>Date</span><strong>{today}</strong></div>
              <div><span>Type</span><strong className={styles.tagLocation}>{booking.piece?.saleMode === "import" ? "Importation" : "Vente directe"}</strong></div>
            </div>
          </div>
          <div className={styles.contractBody}>
            <div className={styles.contractSection}>
              <h2>Commande</h2>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}><span>Quantité</span><strong>{booking.piece?.quantity || 1}</strong></div>
                <div className={styles.infoItem}><span>Prix unitaire</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece?.unitPrice || 0} pinnedCurrency={booking.piece?.currency} enteredAmount={booking.piece?.unitPriceEntered} enteredCurrency={booking.piece?.currency} /></strong></div>
                <div className={styles.infoItem}><span>Livraison</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece?.delivery?.fee || 0} pinnedCurrency={booking.piece?.currency} /></strong></div>
                {booking.piece?.importFees > 0 && <div className={styles.infoItem}><span>Frais d'importation</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece.importFees} pinnedCurrency={booking.piece?.currency} /></strong></div>}
                <div className={styles.infoItem}><span>Total</span><strong><PriceTag amountUSD={booking.montantTotal || 0} pinnedCurrency={booking.piece?.currency} /></strong></div>
                {booking.piece?.deposit > 0 && <div className={styles.infoItem}><span>Acompte à la confirmation</span><strong><PriceTag devisePrix={booking.devise} amountUSD={booking.piece.deposit} pinnedCurrency={booking.piece?.currency} /></strong></div>}
              </div>
            </div>
            <div className={styles.contractSection}>
              <h2>Adresse de livraison</h2>
              <p>{booking.piece?.delivery?.address}, {booking.piece?.delivery?.ville} ({booking.piece?.delivery?.country})</p>
              {booking.piece?.delivery?.daysMin != null && <p>Délai annoncé : {booking.piece.delivery.daysMin}–{booking.piece.delivery.daysMax} jours{booking.piece?.saleMode === "import" ? " après réception de la pièce importée" : ""}.</p>}
              <p>Règlement en espèces au livreur, à la réception. Vous confirmerez la réception depuis votre tableau de bord.</p>
            </div>
          </div>
          <div className={styles.contractFooter}>
            <p>VIT AUTO — {today} — Réf. {booking.reference}</p>
          </div>
        </div>
      )}

      {/* ── Contrat digital ───────────────────── */}
      {!isPiece && (
      <div className={styles.contract} id="contract-to-print">
        {/* En-tête contrat */}
        <div className={styles.contractHeader}>
          <div className={styles.contractLogo}>
            <strong>VIT AUTO</strong>
            <span>Location & Vente de véhicules</span>
          </div>
          <div className={styles.contractMeta}>
            <div><span>N° Contrat</span><strong>{contractNumber}</strong></div>
            <div><span>Date émission</span><strong>{today}</strong></div>
            <div>
              <span>Type</span>
              <strong className={isEssai ? styles.tagEssai : styles.tagLocation}>
                {isEssai ? "Essai" : isLeasing ? "Leasing" : "Location"}
              </strong>
            </div>
          </div>
        </div>

        <div className={styles.contractBody}>
          {/* Parties */}
          <div className={styles.contractSection}>
            <h2>Parties du contrat</h2>
            <div className={styles.partiesGrid}>
              <div className={styles.party}>
                <h3>{isEssai ? "Le Vendeur" : "Le Bailleur"}</h3>
                {/* Le bailleur est le PARTENAIRE propriétaire du véhicule : le
                    client le paie directement. VIT AUTO n'est que la plateforme
                    de mise en relation (bloc ci-dessous). */}
                <p><strong>{booking.partnerName || "Le partenaire propriétaire du véhicule"}</strong></p>
                {booking.partnerCity && <p>{booking.partnerCity}</p>}
                {/* Seulement si l'identité du partenaire est vérifiée (14/12/2026). */}
                {booking.partnerIdentiteVerifiee && <p>Identité du partenaire vérifiée par VIT AUTO</p>}
              </div>
              <div className={styles.party}>
                <h3>Plateforme de mise en relation</h3>
                <p><strong>{COMPANY.name}</strong></p>
                <p>Éditée par {COMPANY.legalName} {COMPANY.legalForm}</p>
                <p>RC {COMPANY.rc} Casablanca · ICE {COMPANY.ice}</p>
                <p>{COMPANY_ADDRESS}</p>
                <p>{COMPANY.email}</p>
              </div>
              <div className={styles.party}>
                <h3>Le Locataire</h3>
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
            <h2>Véhicule concerné</h2>
            <div className={styles.infoGrid}>
              <div className={styles.infoItem}><span>Modèle</span><strong>{booking.vehicleName}</strong></div>
              <div className={styles.infoItem}><span>Type</span><strong>{booking.vehicleType || "—"}</strong></div>
              <div className={styles.infoItem}><span>Mode</span><strong>{booking.vehicleMode || "Location"}</strong></div>
              <div className={styles.infoItem}><span>Tarif journalier</span><strong><PriceTag amountUSD={booking.pricePerDay || 0} pinnedCurrency={devise} devisePrix={booking.pricePerDayDevise} enteredAmount={booking.pricePerDayEntered} enteredCurrency={booking.priceEntryCurrency} /></strong></div>
            </div>
          </div>

          {/* Modalités */}
          {isEssai ? (
            <div className={styles.contractSection}>
              <h2>Modalités de l'essai</h2>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}><span>Date RDV</span><strong>{fmtDate(booking.preferredDate)}</strong></div>
                <div className={styles.infoItem}><span>Heure</span><strong>{booking.preferredTime || "—"}</strong></div>
                <div className={styles.infoItem}><span>Notes</span><strong>{booking.notes || "Aucune"}</strong></div>
              </div>
            </div>
          ) : (
            <div className={styles.contractSection}>
              <h2>Modalités de location</h2>
              <div className={styles.infoGrid}>
                <div className={styles.infoItem}><span>Date début</span><strong>{fmtDate(booking.startDate)}</strong></div>
                <div className={styles.infoItem}><span>Date fin</span><strong>{fmtDate(booking.endDate)}</strong></div>
                <div className={styles.infoItem}><span>Durée</span><strong>{booking.days} jour{booking.days > 1 ? "s" : ""}</strong></div>
                <div className={styles.infoItem}><span>Lieu de prise en charge</span><strong>{booking.pickupLocation || booking.pickupAddress || "—"}</strong></div>
                {activeOptions.length > 0 && (
                  <div className={styles.infoItem}><span>Options</span><strong>{activeOptions.join(", ")}</strong></div>
                )}
              </div>
            </div>
          )}

          {/* Conditions financières */}
          <div className={styles.contractSection}>
            <h2>Conditions financières</h2>
            <div className={styles.financialTable}>
              {!isEssai && (
                <>
                  <div className={styles.fRow}><span>Prix de base</span><span>{fmt(booking.baseTotal || 0)}</span></div>
                  <div className={styles.fRow}><span>Options</span><span>{fmt(booking.optionsTotal || 0)}</span></div>
                </>
              )}
              {booking.fraisService > 0 && <div className={styles.fRow}><span>Frais de service plateforme</span><span>{fmt(booking.fraisService)}</span></div>}
              <div className={`${styles.fRow} ${styles.fRowTotal}`}>
                <span>Total à payer</span>
                {/* montantTotal = champ backend, total = champ frontend booking */}
                <span>{montantsDevise ? fmt(booking.montantTotal || booking.total || 0) : <PriceTag amountUSD={booking.montantTotal || booking.total || 0} pinnedCurrency={devise} />}</span>
              </div>
              {!isEssai && (booking.cautionAmount > 0) && (
                <div className={`${styles.fRow} ${styles.fRowCaution}`}>
                  <span>Caution — à régler au partenaire sur place (restituée au retour)</span>
                  <span>{fmt(booking.cautionAmount)}</span>
                </div>
              )}
              <div className={styles.fRow} style={{ color: "#64748b", fontSize: "0.82rem" }}>
                <span>Mode de paiement</span>
                <span>{modePaiement}</span>
              </div>
            </div>
          </div>

          {/* Conditions générales */}
          <div className={styles.contractSection}>
            <h2>Conditions générales</h2>
            <ol className={styles.conditionsList}>
              {CONDITIONS.map((c, i) => (
                <li key={i}>{c.replace(/^\d+\.\s/, "")}</li>
              ))}
            </ol>
          </div>

          {/* Signature */}
          <div className={styles.contractSection}>
            <h2>Signatures</h2>
            <div className={styles.signaturesGrid}>
              <div className={styles.signatureBox}>
                <p>{isEssai ? "Le Vendeur" : "Le Bailleur"}</p>
                <div className={styles.signatureLine}>
                  <em>{booking.partnerName || "Le partenaire"}</em>
                </div>
                <small>Acceptation à la confirmation de la demande</small>
              </div>
              <div className={styles.signatureBox}>
                <p>Le Locataire</p>
                <div className={styles.signatureLine}>
                  <em>{booking.firstName} {booking.lastName}</em>
                </div>
                <small>Accepté lors de la réservation en ligne</small>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.contractFooter}>
          <p>Ce document constitue un contrat légalement opposable entre les parties.</p>
          <p>VIT AUTO — {today} — Réf. {contractNumber}</p>
        </div>
      </div>
      )}

      {/* ── Actions ──────────────────────────── */}
      <div className={styles.actions}>
        {idSuivi && (
          <Link to={`/suivi/${idSuivi}`} className={styles.btnPrimary} data-testid="lien-suivi">
            Suivre ma demande
          </Link>
        )}
        <button className={styles.btnPrint} onClick={handlePrint}>
          Imprimer / Télécharger PDF
        </button>
        <Link to={isPiece ? "/catalogue?mode=Pieces" : "/catalogue"} className={styles.btnPrimary}>
          {isPiece ? "Voir d'autres pièces" : "Voir d'autres véhicules"}
        </Link>
        <Link to="/dashboard" className={styles.btnSecondary}>
          Mon tableau de bord
        </Link>
      </div>

      {/* ── Info support ─────────────────────── */}
      <div className={styles.supportBox}>
        <strong>Besoin d'aide ?</strong>
        <p>Notre support client est disponible 7j/7 — <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>
      </div>
    </div>
  );
};

export default BookingSuccess;
