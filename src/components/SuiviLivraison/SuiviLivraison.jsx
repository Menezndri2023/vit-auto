import { useCallback, useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Check, Navigation, MapPin, Truck, Radio, Square } from "lucide-react";
import { getCurrentPosition, messageErreurPosition } from "../../utils/geo";

// ═══════════════════════════════════════════════════════════════════════════
// Suivi de livraison — même écran pour le client et le partenaire
// (location livrée à domicile, pièce détachée ; 2026-11-29).
//   GET  /api/bookings/:id/suivi-livraison           étapes, carte, estimation
//   POST /api/bookings/:id/suivi-livraison/position  position du livreur
// La carte n'apparaît que pendant le trajet. Le partenaire partage sa
// position d'un bouton ; elle est envoyée toutes les 20 s tant que l'écran
// reste ouvert, et effacée par le serveur à la remise.
// ═══════════════════════════════════════════════════════════════════════════

const icone = (fond, texte) => L.divIcon({
  className: "",
  html: `<div style="width:34px;height:34px;border-radius:50%;background:${fond};color:#fff;display:flex;align-items:center;justify-content:center;font:700 15px Poppins,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3);border:2px solid #fff">${texte}</div>`,
  iconSize: [34, 34], iconAnchor: [17, 17],
});
const ICONE_LIVREUR = icone("#ff4d2d", "➜");
const ICONE_ARRIVEE = icone("#0f1b3f", "●");

function Cadrer({ points }) {
  const map = useMap();
  useEffect(() => {
    const valides = points.filter((p) => p && p[0] != null);
    if (valides.length === 1) map.setView(valides[0], 14);
    if (valides.length > 1) map.fitBounds(valides, { padding: [40, 40], maxZoom: 15 });
  }, [map, points]);
  return null;
}

const heure = (d) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");

// `sansEtapes` : l'écran parent affiche déjà les étapes (mission chauffeur).
// `autoPartage` : le chauffeur qui vient d'appuyer sur « Je pars » partage sa
// position sans second geste (2026-12-10 — au test réel, le partage n'avait
// jamais été lancé, le client n'avait rien à suivre). Il peut l'arrêter ;
// ce choix est retenu pour la commande (sessionStorage).
export default function SuiviLivraison({ bookingId, token, sansEtapes = false, autoPartage = false }) {
  const [suivi, setSuivi] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [partage, setPartage] = useState(false);
  const cleArret = `suivi-arrete-${bookingId}`;
  const minuteur = useRef(null);
  const headers = useCallback(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }), [token]);

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/bookings/${bookingId}/suivi-livraison`, { headers: headers() });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(r.status === 409 ? null : d.message || "Suivi indisponible."); setSuivi(r.status === 409 ? false : null); return; }
      setSuivi(d); setErreur(null);
    } catch { setErreur("Connexion impossible : le suivi se met à jour dès le retour du réseau."); }
  }, [bookingId, headers]);

  useEffect(() => { charger(); }, [charger]);
  // Actualisation : toutes les 20 s pendant le trajet, sinon toutes les 2 min.
  useEffect(() => {
    const t = setInterval(charger, suivi?.enRoute ? 20000 : 120000);
    return () => clearInterval(t);
  }, [charger, suivi?.enRoute]);

  const envoyerPosition = useCallback(() => {
    getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords || pos;
        // Réseau coupé en route (2026-12-16) : l'échec n'était pas rattrapé ;
        // le partage continue, le prochain envoi (20 s) reprendra.
        let r;
        try {
          r = await fetch(`/api/bookings/${bookingId}/suivi-livraison/position`, { method: "POST", headers: headers(), body: JSON.stringify({ lat, lng, precision: accuracy }) });
        } catch { setErreur("Réseau indisponible : la position sera renvoyée dès le retour de la connexion."); return; }
        if (!r.ok) { const d = await r.json().catch(() => ({})); setErreur(d.message || "Position non transmise."); setPartage(false); }
        else { setErreur(null); charger(); }
      },
      (err) => { setErreur(messageErreurPosition(err)); setPartage(false); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }, [bookingId, headers, charger]);

  useEffect(() => {
    let arrete = false;
    try { arrete = sessionStorage.getItem(cleArret) === "1"; } catch { /* navigation privée */ }
    if (autoPartage && suivi?.peutPartager && !arrete) setPartage(true);
  }, [autoPartage, suivi?.peutPartager, cleArret]);

  useEffect(() => {
    if (!partage) return undefined;
    envoyerPosition();
    minuteur.current = setInterval(envoyerPosition, 20000);
    return () => clearInterval(minuteur.current);
  }, [partage, envoyerPosition]);

  const arreter = async () => {
    setPartage(false);
    try { sessionStorage.setItem(cleArret, "1"); } catch { /* navigation privée */ }
    await fetch(`/api/bookings/${bookingId}/suivi-livraison/position`, { method: "POST", headers: headers(), body: JSON.stringify({ arret: true }) }).catch(() => {});
    charger();
  };

  if (suivi === false) return null; // commande non livrée
  if (!suivi) return erreur ? <p role="status" style={{ color: "#b91c1c", fontSize: ".85rem" }}>{erreur}</p> : null;

  // Étapes affichées ailleurs et rien à suivre pour l'instant : pas de cadre vide.
  if (sansEtapes && !suivi.enRoute && !suivi.peutPartager) return null;

  const dest = suivi.destination;
  const pos = suivi.position;
  // Mission chauffeur (2026-11-30) : même écran, vocabulaire du trajet vers le client.
  const chauffeur = suivi.type === "chauffeur";
  const points = [pos ? [pos.lat, pos.lng] : null, dest?.lat != null ? [dest.lat, dest.lng] : null];
  const lienNav = dest?.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}` : dest?.adresse ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dest.adresse)}` : null;
  const lienWaze = dest?.lat != null ? `https://waze.com/ul?ll=${dest.lat},${dest.lng}&navigate=yes` : null;

  return (
    <section aria-label={chauffeur ? "Suivi du chauffeur" : "Suivi de livraison"} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 14, display: "grid", gap: 12, marginTop: 10 }}>
      <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: ".95rem", color: "#0f1b3f" }}>
        <Truck size={18} aria-hidden="true" /> {chauffeur ? "Suivi du chauffeur" : "Suivi de la livraison"}
      </h4>

      {sansEtapes ? null : suivi.annulee ? <p style={{ margin: 0, color: "#b91c1c" }}>Commande annulée.</p> : (
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
          {suivi.etapes.map((e) => (
            <li key={e.cle} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: ".86rem", color: e.faite || e.courante ? "#0f1b3f" : "#94a3b8", fontWeight: e.courante ? 700 : 500 }}>
              <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                background: e.faite ? "#16a34a" : e.courante ? "#ff4d2d" : "#e2e8f0", color: "#fff" }}>
                {e.faite ? <Check size={14} /> : e.courante ? <Radio size={13} /> : null}
              </span>
              {e.libelle}{e.courante && <span style={{ fontWeight: 500, color: "#475569" }}> — en cours</span>}
            </li>
          ))}
        </ol>
      )}

      {suivi.enRoute && (
        <div style={{ display: "grid", gap: 8 }}>
          {pos ? (
            <p style={{ margin: 0, fontSize: ".9rem", color: "#0f1b3f" }}>
              <strong>{suivi.distanceKm} km</strong> restants · arrivée estimée vers <strong>{heure(Date.now() + suivi.etaMinutes * 60000)}</strong>
              <span style={{ color: "#64748b" }}> (position de {heure(pos.majLe)})</span>
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: ".85rem", color: "#475569" }}>
              {suivi.type === "piece" && suivi.transporteur?.numero
                ? <>Expédiée{suivi.transporteur.nom ? ` par ${suivi.transporteur.nom}` : ""} — n° de suivi <strong>{suivi.transporteur.numero}</strong>.</>
                : chauffeur ? "Le chauffeur est en route. Sa position s'affichera ici dès qu'il la partage."
                : "En route. La position du livreur s'affichera ici dès qu'il la partage."}
            </p>
          )}
          {(pos || dest?.lat != null) && (
            <div style={{ height: 240, borderRadius: 12, overflow: "hidden", border: "1px solid #e2e8f0" }}>
              <MapContainer center={points.find(Boolean) || [33.57, -7.59]} zoom={13} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
                <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {pos && <Marker position={[pos.lat, pos.lng]} icon={ICONE_LIVREUR} />}
                {dest?.lat != null && <Marker position={[dest.lat, dest.lng]} icon={ICONE_ARRIVEE} />}
                <Cadrer points={points} />
              </MapContainer>
            </div>
          )}
          {dest?.adresse && <p style={{ margin: 0, fontSize: ".82rem", color: "#475569", display: "flex", gap: 6 }}><MapPin size={15} aria-hidden="true" /> {dest.adresse}</p>}
        </div>
      )}

      {suivi.peutPartager && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!partage ? (
            <button type="button" onClick={() => { try { sessionStorage.removeItem(cleArret); } catch { /* navigation privée */ } setPartage(true); }} style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, border: "none", background: "#ff4d2d", color: "#fff", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <Navigation size={16} aria-hidden="true" /> Partager ma position avec le client
            </button>
          ) : (
            <button type="button" onClick={arreter} style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, border: "1.5px solid #e2e8f0", background: "#fff", color: "#0f1b3f", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <Square size={14} aria-hidden="true" /> Arrêter le partage
            </button>
          )}
          {lienNav && <a href={lienNav} target="_blank" rel="noopener noreferrer" style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, border: "1.5px solid #e2e8f0", display: "inline-flex", alignItems: "center", fontWeight: 600, color: "#0f1b3f", textDecoration: "none" }}>Itinéraire Google Maps</a>}
          {lienWaze && <a href={lienWaze} target="_blank" rel="noopener noreferrer" style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, border: "1.5px solid #e2e8f0", display: "inline-flex", alignItems: "center", fontWeight: 600, color: "#0f1b3f", textDecoration: "none" }}>Waze</a>}
          {partage && <p style={{ margin: 0, flexBasis: "100%", fontSize: ".78rem", color: "#64748b" }}>Position envoyée toutes les 20 secondes tant que cet écran reste ouvert. Elle est effacée {chauffeur ? "à votre arrivée auprès du client" : "à la remise"}.</p>}
        </div>
      )}
      {erreur && <p role="status" style={{ margin: 0, color: "#b91c1c", fontSize: ".82rem" }}>{erreur}</p>}
    </section>
  );
}
