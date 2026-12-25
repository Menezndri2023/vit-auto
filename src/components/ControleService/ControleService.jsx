import { useState } from "react";
import { KeyRound, CircleHelp } from "lucide-react";

// Contrôle VIT AUTO (2026-11-29) — côté client et côté partenaire.
//   Client : « Votre service a-t-il eu lieu ? » après la fin prévue ; code de
//   remise à donner au partenaire à la prise en charge.
//   Partenaire : saisie du code de remise (preuve datée du service).
const boite = { background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", marginTop: 10, display: "grid", gap: 8, fontSize: ".88rem", color: "#0f1b3f" };
const bouton = (fond, texte) => ({ minHeight: 44, padding: "0 16px", borderRadius: 10, border: fond === "#fff" ? "1.5px solid #e2e8f0" : "none", background: fond, color: texte, fontWeight: 700, cursor: "pointer" });

// Pièces (25/12/2026) : code de remise pour une commande livrée localement,
// hors transporteur (commande internationale, import ou numéro de suivi).
const pieceEnMain = (piece) => Boolean(piece) && !piece.international && piece.saleMode !== "import" && !piece.tracking?.trackingNumber;
const avecCode = (type, piece) => ["location", "chauffeur"].includes(type) || (type === "piece" && pieceEnMain(piece));

async function appel(url, token, options = {}) {
  const r = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, d };
}

/** Client : le service a-t-il eu lieu ? */
export function QuestionServiceRendu({ booking, token }) {
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const c = booking.controle || {};
  if (!c.clotureDemandeeLe || c.clientReponse || ["completed", "cancelled", "waiting_client_validation"].includes(booking.status)) return null;
  const repondre = async (aEuLieu) => {
    setEnvoi(true);
    const { ok, d } = await appel(`/api/bookings/${booking.id}/controle/reponse-client`, token, { method: "POST", body: JSON.stringify({ aEuLieu }) });
    setRetour({ ok, texte: d.message || (ok ? "Merci !" : "Réponse non enregistrée.") });
    setEnvoi(false);
  };
  if (retour?.ok) return <p role="status" style={{ ...boite, color: "#047857" }}>{retour.texte}</p>;
  return (
    <div style={boite}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><CircleHelp size={16} aria-hidden="true" /> Votre service a-t-il bien eu lieu ?</strong>
      <span style={{ color: "#475569" }}>La date de fin est passée. Votre réponse nous aide à clôturer la réservation avec le partenaire.</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" disabled={envoi} onClick={() => repondre(true)} style={bouton("#0f1b3f", "#fff")}>Oui, il a eu lieu</button>
        <button type="button" disabled={envoi} onClick={() => repondre(false)} style={bouton("#fff", "#0f1b3f")}>Non</button>
      </div>
      {retour && !retour.ok && <span role="status" style={{ color: "#b91c1c" }}>{retour.texte}</span>}
    </div>
  );
}

/** Client : code de remise à donner au partenaire. */
export function CodeRemiseClient({ booking, token }) {
  const [code, setCode] = useState(null);
  const [erreur, setErreur] = useState(null);
  if (!avecCode(booking.type, booking.piece) || !["confirmed", "preparing", "ready", "in_progress"].includes(booking.status) || booking.controle?.remiseConfirmeeLe) return null;
  const afficher = async () => {
    const { ok, d } = await appel(`/api/bookings/${booking.id}/code-remise`, token);
    if (ok) setCode(d.code); else setErreur(d.message || "Code indisponible.");
  };
  return (
    <div style={boite}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><KeyRound size={16} aria-hidden="true" /> Code de remise</strong>
      <span style={{ color: "#475569" }}>{booking.type === "piece"
        ? "À donner au livreur à la réception de votre commande : il confirme ainsi qu'elle vous a bien été remise."
        : "À donner au partenaire, ou à son agent, au moment de la prise en charge : il confirme ainsi que votre réservation VIT AUTO a bien commencé."}</span>
      {code
        ? <span aria-label="Votre code de remise" style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: ".3em", color: "#0f1b3f" }}>{code}</span>
        : <button type="button" onClick={afficher} style={{ ...bouton("#fff", "#0f1b3f"), justifySelf: "start" }}>Afficher mon code</button>}
      {erreur && <span role="status" style={{ color: "#b91c1c" }}>{erreur}</span>}
    </div>
  );
}

/** Partenaire : saisir le code de remise donné par le client. */
export function SaisieCodeRemise({ bookingId, type, statut, confirmeLe, token, piece = null }) {
  const [code, setCode] = useState("");
  const [retour, setRetour] = useState(confirmeLe ? { ok: true, texte: `Prise en charge confirmée le ${new Date(confirmeLe).toLocaleString("fr-FR")}.` } : null);
  const [envoi, setEnvoi] = useState(false);
  if (!avecCode(type, piece) || ["pending", "cancelled", "completed"].includes(statut)) return null;
  const valider = async () => {
    setEnvoi(true);
    const { ok, d } = await appel(`/api/bookings/${bookingId}/code-remise`, token, { method: "POST", body: JSON.stringify({ code }) });
    setRetour({ ok, texte: d.message || (ok ? "Confirmé." : "Code refusé.") });
    setEnvoi(false);
  };
  return (
    <div style={boite}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><KeyRound size={16} aria-hidden="true" /> Code de remise du client</strong>
      {retour?.ok ? <span role="status" style={{ color: "#047857" }}>{retour.texte}</span> : (
        <>
          <span style={{ color: "#475569" }}>{type === "piece"
            ? "Demandez au client son code à 6 chiffres à la livraison : c'est la preuve que la commande lui a été remise."
            : "Demandez au client son code à 6 chiffres à la prise en charge : c'est la preuve que le service a commencé."}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontSize: ".78rem", color: "#475569" }}>Code à 6 chiffres</span>
              <input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} style={{ height: 44, width: 130, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 12px", fontSize: "1.05rem", letterSpacing: ".2em" }} />
            </label>
            <button type="button" disabled={envoi || code.length !== 6} onClick={valider} style={{ ...bouton("#0f1b3f", "#fff"), alignSelf: "end" }}>Confirmer</button>
          </div>
          {retour && <span role="status" style={{ color: "#b91c1c" }}>{retour.texte}</span>}
        </>
      )}
    </div>
  );
}
