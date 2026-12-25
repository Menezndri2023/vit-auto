import { useCallback, useEffect, useState } from "react";
import { UserCog, Link2, Copy, MessageCircle, MessageSquare } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

// ════════════════════════════════════════════════════════════════════════════
// INTERVENANT DE LA MISSION — côté gérant d'une société (lot « Intervenants »,
// 24/12/2026)
//
//   · Confier la mission à un autre de ses chauffeurs avant le départ : le
//     client est prévenu (nom + véhicule) et peut annuler sans frais.
//   · Lien de mission pour le chauffeur salarié, sans compte : envoyé depuis
//     le téléphone du gérant (WhatsApp ou SMS) ou copié.
// N'apparaît que pour une société, ou un compte qui gère plusieurs chauffeurs :
// le chauffeur indépendant suit déjà ses missions dans « Mes missions ».
//
// Lot Loueur (24/12/2026) : pour une location d'une société, le gérant crée
// le lien pour l'agent qui remet le véhicule (prénom facultatif) : étapes,
// GPS de livraison, code de remise du client, état des lieux photo.
// Lot Loisirs (24/12/2026) : pour une activité, le lien couvre la séance
// entière (guide / moniteur) : participants et validation des billets.
// Lot Pièces (25/12/2026) : pour une commande livrée localement, le lien sert
// au préparateur ou au livreur (étapes, GPS, code de remise du client).
// Lot import-export (25/12/2026) : pour une vente à l'export, le lien sert au
// responsable du dossier (documents, expédition, transport) — LienDossierExport.
// ════════════════════════════════════════════════════════════════════════════

const STATUTS_LIEN = ["confirmed", "preparing", "in_progress", "client_arrived", "driver_arrived", "waiting_client_validation"];
const STATUTS_LIEN_LOCATION = ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "transaction_concluded", "waiting_client_validation"];
// Séance de loisirs : réservation acceptée, ni annulée ni terminée.
const STATUTS_LIEN_SEANCE = ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "transaction_concluded", "waiting_client_validation"];
// Pièces livrées localement : de l'acceptation jusqu'au départ en livraison.
const STATUTS_LIEN_PIECE = ["confirmed", "preparing", "in_progress"];
// Vente à l'export : du règlement confirmé jusqu'à l'arrivée.
const STATUTS_LIEN_DOSSIER = ["in_escrow", "preparing", "shipped", "in_transit"];
const SOCIETES = ["entreprise", "concessionnaire"];
const chiffres = (t) => String(t || "").replace(/[^\d]/g, "");

const boite = { background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", margin: "12px 0 0", display: "flex", flexDirection: "column", gap: 8 };
const titre = { display: "flex", alignItems: "center", gap: 6, fontWeight: 800, color: "#0f1b3f", fontSize: ".92rem" };
const aide = { margin: 0, fontSize: ".8rem", color: "#64748b" };
const bouton = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, padding: "8px 12px", borderRadius: 10, border: "1.5px solid #e2e8f0", background: "#fff", color: "#1e3a6e", font: "inherit", fontSize: ".84rem", fontWeight: 700, cursor: "pointer", textDecoration: "none" };
const principal = { ...bouton, background: "#1e3a6e", color: "#fff", borderColor: "#1e3a6e" };

export function PartageLien({ lien, onRecreer, envoi, fin }) {
  const [info, setInfo] = useState(null);
  const tel = chiffres(lien?.telephone);
  const texte = encodeURIComponent(lien?.message || "");
  const copier = async () => {
    try { await navigator.clipboard.writeText(lien.lien); setInfo("Lien copié."); }
    catch { setInfo("Copie impossible : sélectionnez le lien ci-dessous."); }
  };
  return (
    <>
      <input readOnly value={lien.lien} aria-label="Lien de mission" onFocus={(e) => e.target.select()} style={{ minHeight: 44, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 10px", font: "inherit", fontSize: ".8rem" }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a style={principal} href={`https://wa.me/${tel}?text=${texte}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>
        <a style={bouton} href={`sms:${tel ? `+${tel}` : ""}?&body=${texte}`}><MessageSquare size={16} aria-hidden="true" /> SMS</a>
        <button type="button" style={bouton} onClick={copier}><Copy size={16} aria-hidden="true" /> Copier</button>
      </div>
      <p style={aide}>Recréer le lien désactive le précédent. Il cesse de marcher {fin}.</p>
      <button type="button" style={{ ...bouton, alignSelf: "flex-start" }} disabled={envoi} onClick={onRecreer}>Recréer le lien</button>
      {info && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#15803d", fontWeight: 700 }}>{info}</p>}
    </>
  );
}

// Lien sans compte pour l'intervenant d'une location (agent de remise) ou
// d'une séance de loisirs (guide / moniteur) : même formulaire, textes propres.
const AGENTS = {
  location: {
    statuts: STATUTS_LIEN_LOCATION,
    titre: "Lien de mission pour l'agent de remise",
    aide: "L'agent qui remet le véhicule n'a pas besoin de compte. Avec ce lien, il voit le véhicule, le lieu et l'heure, indique chaque étape (position partagée pendant une livraison), saisit le code de remise que le client lui donne et fait l'état des lieux photo si votre formule l'inclut. Ni le téléphone ni le montant du client n'y figurent.",
    libelle: "Prénom de l'agent (facultatif)", exemple: "Ex : Mehdi", fin: "à la fin de la location",
  },
  activite: {
    statuts: STATUTS_LIEN_SEANCE,
    titre: "Lien de séance pour le guide ou le moniteur",
    aide: "Le guide n'a pas besoin de compte. Le lien couvre toute la séance (même activité, même heure) : point de rendez-vous, durée et liste des participants avec leur nombre de personnes. Gardé ouvert sur son téléphone, il valide les billets à QR code en les scannant avec l'appareil photo. Ni téléphone, ni e-mail, ni montant n'y figurent.",
    libelle: "Prénom du guide (facultatif)", exemple: "Ex : Nadia", fin: "le lendemain de la séance",
  },
  piece: {
    statuts: STATUTS_LIEN_PIECE,
    titre: "Lien de mission pour le préparateur ou le livreur",
    aide: "Votre préparateur ou livreur n'a pas besoin de compte. Avec ce lien, il voit la pièce, la quantité et l'adresse de livraison (itinéraire, instructions), indique chaque étape (position partagée pendant la livraison) et remet la commande contre le code de remise du client. Ni le téléphone ni le montant du client n'y figurent.",
    libelle: "Prénom du livreur (facultatif)", exemple: "Ex : Karim", fin: "à la remise de la commande",
  },
};

function AgentLien({ bookingId, statut, entetes, type }) {
  const cfg = AGENTS[type];
  const [prenom, setPrenom] = useState("");
  const [lien, setLien] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  if (!cfg || !cfg.statuts.includes(statut)) return null;
  const emettre = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/lien-mission`, { method: "POST", headers: entetes(), body: JSON.stringify({ intervenant: prenom }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Lien indisponible."); return; }
      setLien(d);
    } catch { setErreur("Réseau indisponible : réessayez."); }
    finally { setEnvoi(false); }
  };
  return (
    <section style={boite} aria-labelledby={`agent-${bookingId}`}>
      <div id={`agent-${bookingId}`} style={titre}><Link2 size={16} aria-hidden="true" /> {cfg.titre}</div>
      <p style={aide}>{cfg.aide}</p>
      <label htmlFor={`agent-prenom-${bookingId}`} style={aide}>{cfg.libelle}</label>
      <input id={`agent-prenom-${bookingId}`} value={prenom} maxLength={60} onChange={(e) => setPrenom(e.target.value)} placeholder={cfg.exemple} style={{ minHeight: 44, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 10px", font: "inherit" }} />
      {!lien
        ? <button type="button" style={bouton} disabled={envoi} onClick={emettre}>{type === "activite" ? "Créer le lien de séance" : "Créer le lien de mission"}</button>
        : <PartageLien lien={lien} onRecreer={emettre} envoi={envoi} fin={cfg.fin} />}
      {erreur && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#b91c1c" }}>{erreur}</p>}
    </section>
  );
}

export default function IntervenantMission({ bookingId, statut, type = "chauffeur" }) {
  const { user, token } = useAuth();
  const [donnees, setDonnees] = useState(null);
  const [choix, setChoix] = useState("");
  const [lien, setLien] = useState(null);
  const [message, setMessage] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  const entetes = useCallback(() => ({ "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }), [token]);

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/bookings/${bookingId}/intervenants`, { headers: entetes() });
      if (!r.ok) { setDonnees(null); return; }
      setDonnees(await r.json());
    } catch { setDonnees(null); }
  }, [bookingId, entetes]);

  useEffect(() => { if (type === "chauffeur") charger(); }, [charger, statut, type]);

  const societe = SOCIETES.includes(user?.entityType) || SOCIETES.includes(user?.sellerType);
  if (AGENTS[type]) return societe ? <AgentLien bookingId={bookingId} statut={statut} entetes={entetes} type={type} /> : null;
  if (!donnees || (!societe && donnees.intervenants.length === 0)) return null;

  const disponibles = donnees.intervenants.filter((i) => i.disponible);

  const remplacer = async () => {
    if (!choix) return;
    setEnvoi(true); setErreur(null); setMessage(null);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/intervenant`, { method: "PATCH", headers: entetes(), body: JSON.stringify({ driverId: choix }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Changement refusé."); return; }
      setMessage(`Mission confiée à ${d.chauffeur?.nom}. Le client est prévenu et peut annuler sans frais.`);
      setChoix(""); setLien(null);
      await charger();
    } catch { setErreur("Réseau indisponible : réessayez."); }
    finally { setEnvoi(false); }
  };

  const emettre = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/lien-mission`, { method: "POST", headers: entetes() });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Lien indisponible."); return; }
      setLien(d);
    } catch { setErreur("Réseau indisponible : réessayez."); }
    finally { setEnvoi(false); }
  };

  return (
    <section style={boite} aria-labelledby={`intervenant-${bookingId}`}>
      <div id={`intervenant-${bookingId}`} style={titre}><UserCog size={16} aria-hidden="true" /> Chauffeur de la mission</div>
      <p style={{ margin: 0, fontSize: ".88rem", color: "#1e293b" }}>
        <strong>{donnees.actuel.nom || "—"}</strong>{donnees.actuel.vehicule ? ` · ${donnees.actuel.vehicule}` : ""}
      </p>

      {donnees.remplacable && donnees.intervenants.length > 0 && (
        <>
          <label htmlFor={`choix-${bookingId}`} style={aide}>Confier la mission à un autre de vos chauffeurs (avant le départ) :</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select id={`choix-${bookingId}`} value={choix} onChange={(e) => setChoix(e.target.value)} style={{ flex: "1 1 200px", minHeight: 44, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 10px", font: "inherit" }}>
              <option value="">Choisir un chauffeur…</option>
              {donnees.intervenants.map((i) => (
                <option key={i.id} value={i.id} disabled={!i.disponible}>
                  {i.nom}{i.vehicule ? ` — ${i.vehicule}` : ""}{i.raison ? ` (${i.raison})` : ""}
                </option>
              ))}
            </select>
            <button type="button" style={principal} disabled={!choix || envoi} onClick={remplacer}>Confier la mission</button>
          </div>
          {disponibles.length === 0 && <p style={aide}>Aucun autre chauffeur libre sur ce créneau (fiche publiée et permis déposé).</p>}
          <p style={aide}>Le client reçoit le nom du nouveau chauffeur et son véhicule, et peut annuler sans frais.</p>
        </>
      )}

      {STATUTS_LIEN.includes(statut) && (
        <>
          <div style={{ ...titre, marginTop: 4 }}><Link2 size={16} aria-hidden="true" /> Lien de mission</div>
          <p style={aide}>Votre chauffeur n'a pas besoin de compte : avec ce lien, il voit la course, indique chaque étape et partage sa position pendant le trajet. Ni le téléphone ni le montant du client n'y figurent.</p>
          {!lien ? (
            <button type="button" style={bouton} disabled={envoi} onClick={emettre}>Créer le lien de mission</button>
          ) : (
            <PartageLien lien={lien} onRecreer={emettre} envoi={envoi} fin="à la fin de la mission ou si vous changez de chauffeur" />
          )}
        </>
      )}

      {message && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#15803d", fontWeight: 700 }}>{message}</p>}
      {erreur && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#b91c1c" }}>{erreur}</p>}
    </section>
  );
}

// Lien du responsable du dossier d'export (lot import-export, 25/12/2026).
export function LienDossierExport({ txId, statut }) {
  const { user, token } = useAuth();
  const [prenom, setPrenom] = useState("");
  const [lien, setLien] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const societe = SOCIETES.includes(user?.entityType) || SOCIETES.includes(user?.sellerType);
  if (!societe || !STATUTS_LIEN_DOSSIER.includes(statut)) return null;
  const emettre = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/import-export/transactions/${txId}/lien-mission`, {
        method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ intervenant: prenom }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Lien indisponible."); return; }
      setLien(d);
    } catch { setErreur("Réseau indisponible : réessayez."); }
    finally { setEnvoi(false); }
  };
  return (
    <section style={boite} aria-labelledby={`dossier-${txId}`}>
      <div id={`dossier-${txId}`} style={titre}><Link2 size={16} aria-hidden="true" /> Lien du responsable du dossier</div>
      <p style={aide}>Votre employé n'a pas besoin de compte. Avec ce lien, il voit le véhicule, la destination, l'Incoterm et les documents d'export ; il joint les documents, déclare l'expédition et met à jour le transport. Ni les coordonnées de l'acheteur ni les montants n'y figurent. Le transitaire, lui, reste géré à part.</p>
      <label htmlFor={`dossier-prenom-${txId}`} style={aide}>Prénom du responsable (facultatif)</label>
      <input id={`dossier-prenom-${txId}`} value={prenom} maxLength={60} onChange={(e) => setPrenom(e.target.value)} placeholder="Ex : Yassine" style={{ minHeight: 44, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 10px", font: "inherit" }} />
      {!lien
        ? <button type="button" style={bouton} disabled={envoi} onClick={emettre}>Créer le lien du dossier</button>
        : <PartageLien lien={lien} onRecreer={emettre} envoi={envoi} fin="à la livraison du véhicule" />}
      {erreur && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#b91c1c" }}>{erreur}</p>}
    </section>
  );
}
