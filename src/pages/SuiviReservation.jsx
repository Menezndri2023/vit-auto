import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Send, CheckCircle2, PlayCircle, Flag } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { FriseEtapes } from "../components/EtapesPublication/EtapesPublication";
import { etapesSuivi, etatSuivi, titreSuivi, quandSuivi, LIBELLE_SERVICE } from "../utils/suiviReservation";
import { COMPANY } from "../constants/company";
import styles from "./TestDriveLead.module.css";

// Suivi unique d'une réservation, tous services (exploitant, 22/12/2026 —
// lot 3b) : lu depuis le serveur, donc toujours à jour, et la même adresse
// sert après la réservation, depuis le tableau de bord et dans les
// notifications. Les actions (annuler, prolonger, clôturer, avis) restent
// dans le tableau de bord, qui les porte déjà.
const ICONES = [Send, CheckCircle2, PlayCircle, Flag];

export default function SuiviReservation() {
  const { id } = useParams();
  const { authFetch, authReady, isAuthenticated } = useAuth();
  const { fmtResa } = useCurrency();
  const [booking, setBooking] = useState(null);
  const [erreur, setErreur] = useState("");
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    if (!authReady) return;
    if (!isAuthenticated) { setChargement(false); return; }
    let annule = false;
    setChargement(true);
    authFetch(`/api/bookings/${encodeURIComponent(id)}/detail`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (annule) return;
        if (r.ok && d.booking) setBooking(d.booking);
        else setErreur(d.message || "Réservation introuvable.");
      })
      .catch(() => { if (!annule) setErreur("Réseau indisponible. Réessayez dans un instant."); })
      .finally(() => { if (!annule) setChargement(false); });
    return () => { annule = true; };
  }, [id, authReady, isAuthenticated, authFetch]);

  if (chargement) return <div className={styles.page}><div className={styles.card}>Chargement…</div></div>;

  if (!booking) {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.h1}>Suivi indisponible</h1>
          <p className={styles.muted}>
            {isAuthenticated ? erreur : <>Connectez-vous pour suivre votre réservation. <Link to={`/login?next=/suivi/${id}`}>Se connecter</Link></>}
          </p>
          <Link to="/dashboard" className={styles.primary}>Mon tableau de bord</Link>
        </div>
      </div>
    );
  }

  const etat = etatSuivi(booking);
  const etapes = etapesSuivi(booking.type).map((e, i) => ({ ...e, Icone: ICONES[i] }));
  // Étape finale atteinte : toutes les pastilles cochées.
  const etapeFrise = etat.issue ? etat.etape : etat.etape === 4 ? 5 : etat.etape;
  const quand = quandSuivi(booking);
  const contact = booking.vehicle?.contactTel || booking.driver?.phone || null;
  const nomContact = booking.vehicle?.contactNom || null;
  const couleur = etat.issue === "annulee" ? ["#fee2e2", "#991b1b"] : etat.issue === "litige" ? ["#fef3c7", "#92400e"] : etat.etape >= 4 ? ["#dcfce7", "#166534"] : ["#eff6ff", "#1e3a8a"];

  return (
    <div className={styles.page}>
      <div className={styles.card} data-testid="suivi-reservation">
        <div>
          <p className={styles.ref}>{LIBELLE_SERVICE[booking.type] || "Réservation"} · {booking.reference || ""}</p>
          <h1 className={styles.h1}>{titreSuivi(booking)}</h1>
          {quand && <p className={styles.muted}>{quand}</p>}
        </div>

        {!etat.issue && <FriseEtapes etapes={etapes} etape={etapeFrise} />}

        <div className={styles.highlight} style={{ background: couleur[0], borderColor: couleur[0] }} data-testid="suivi-etat">
          <p className={styles.big} style={{ color: couleur[1] }}>{etat.titre}</p>
          <p className={styles.line} style={{ color: couleur[1] }}>{etat.message}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.h2}>Récapitulatif</h2>
          {booking.montantTotal > 0 && <p className={styles.line}>Total : <strong>{fmtResa(booking, booking.montantTotal)}</strong></p>}
          {booking.type === "location" && booking.location?.days > 0 && <p className={styles.line}>Durée : {booking.location.days} jour{booking.location.days > 1 ? "s" : ""}</p>}
          {booking.type === "activite" && booking.activite?.participants > 0 && <p className={styles.line}>Participants : {booking.activite.participants}</p>}
          {booking.type === "piece" && booking.piece?.quantity > 0 && <p className={styles.line}>Quantité : {booking.piece.quantity}</p>}
          {booking.location?.pickupLocation && <p className={styles.line}>Prise en charge : {booking.location.pickupLocation}</p>}
          {booking.cautionAmount > 0 && <p className={styles.line}>Caution (réglée au partenaire, hors total) : {fmtResa(booking, booking.cautionAmount)}</p>}
        </div>

        {!etat.issue && etat.etape >= 2 && contact && (
          <div className={styles.section}>
            <h2 className={styles.h2}>Contact</h2>
            <p className={styles.line}>{nomContact ? `${nomContact} · ` : ""}<a href={`tel:${contact}`}>{contact}</a></p>
          </div>
        )}

        <div className={styles.actions}>
          <Link to="/dashboard" className={styles.primary}>Gérer depuis mon tableau de bord</Link>
        </div>
        <p className={styles.footnote}>
          Une question ? Le support répond 7j/7 : <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
        </p>
      </div>
    </div>
  );
}
