import { useState } from "react";
import { KeyRound, CircleHelp } from "lucide-react";
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";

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
  const { t } = useI18n();
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const c = booking.controle || {};
  if (!c.clotureDemandeeLe || c.clientReponse || ["completed", "cancelled", "waiting_client_validation"].includes(booking.status)) return null;
  const repondre = async (aEuLieu) => {
    setEnvoi(true);
    const { ok, d } = await appel(`/api/bookings/${booking.id}/controle/reponse-client`, token, { method: "POST", body: JSON.stringify({ aEuLieu }) });
    // Succès : texte de l'écran, dans la langue de la page ; refus : le motif du serveur.
    setRetour({ ok, texte: ok ? t("cs.q.merci") : (d.message || t("cs.q.echec")) });
    setEnvoi(false);
  };
  if (retour?.ok) return <p role="status" style={{ ...boite, color: "#047857" }}>{retour.texte}</p>;
  return (
    <div style={boite}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><CircleHelp size={16} aria-hidden="true" /> {t("cs.q.titre")}</strong>
      <span style={{ color: "#475569" }}>{t("cs.q.texte")}</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" disabled={envoi} onClick={() => repondre(true)} style={bouton("#0f1b3f", "#fff")}>{t("cs.q.oui")}</button>
        <button type="button" disabled={envoi} onClick={() => repondre(false)} style={bouton("#fff", "#0f1b3f")}>{t("cs.q.non")}</button>
      </div>
      {retour && !retour.ok && <span role="status" style={{ color: "#b91c1c" }}>{retour.texte}</span>}
    </div>
  );
}

/** Client : code de remise à donner au partenaire. */
export function CodeRemiseClient({ booking, token }) {
  const { t } = useI18n();
  const [code, setCode] = useState(null);
  const [erreur, setErreur] = useState(null);
  if (!avecCode(booking.type, booking.piece) || !["confirmed", "preparing", "ready", "in_progress"].includes(booking.status) || booking.controle?.remiseConfirmeeLe) return null;
  const afficher = async () => {
    const { ok, d } = await appel(`/api/bookings/${booking.id}/code-remise`, token);
    if (ok) setCode(d.code); else setErreur(d.message || t("cs.code.indispo"));
  };
  return (
    <div style={boite}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><KeyRound size={16} aria-hidden="true" /> {t("cs.code.titre")}</strong>
      <span style={{ color: "#475569" }}>{booking.type === "piece"
        ? t("cs.code.piece")
        : t("cs.code.service")}</span>
      {code
        ? <span aria-label={t("cs.code.aria")} style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: ".3em", color: "#0f1b3f" }}>{code}</span>
        : <button type="button" onClick={afficher} style={{ ...bouton("#fff", "#0f1b3f"), justifySelf: "start" }}>{t("cs.code.afficher")}</button>}
      {erreur && <span role="status" style={{ color: "#b91c1c" }}>{erreur}</span>}
    </div>
  );
}

/** Partenaire : saisir le code de remise donné par le client. */
export function SaisieCodeRemise({ bookingId, type, statut, confirmeLe, token, piece = null }) {
  const { t, lang } = useI18n();
  const [code, setCode] = useState("");
  const [retour, setRetour] = useState(confirmeLe ? { ok: true, texte: t("cs.saisie.confirmeLe", { date: new Date(confirmeLe).toLocaleString(localeDe(lang)) }) } : null);
  const [envoi, setEnvoi] = useState(false);
  if (!avecCode(type, piece) || ["pending", "cancelled", "completed"].includes(statut)) return null;
  const valider = async () => {
    setEnvoi(true);
    const { ok, d } = await appel(`/api/bookings/${bookingId}/code-remise`, token, { method: "POST", body: JSON.stringify({ code }) });
    setRetour({ ok, texte: ok ? t("cs.saisie.ok") : (d.message || t("cs.saisie.refuse")) });
    setEnvoi(false);
  };
  return (
    <div style={boite}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><KeyRound size={16} aria-hidden="true" /> {t("cs.saisie.titre")}</strong>
      {retour?.ok ? <span role="status" style={{ color: "#047857" }}>{retour.texte}</span> : (
        <>
          <span style={{ color: "#475569" }}>{type === "piece"
            ? t("cs.saisie.piece")
            : t("cs.saisie.service")}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontSize: ".78rem", color: "#475569" }}>{t("cs.saisie.champ")}</span>
              <input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} style={{ height: 44, width: 130, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 12px", fontSize: "1.05rem", letterSpacing: ".2em" }} />
            </label>
            <button type="button" disabled={envoi || code.length !== 6} onClick={valider} style={{ ...bouton("#0f1b3f", "#fff"), alignSelf: "end" }}>{t("cs.saisie.confirmer")}</button>
          </div>
          {retour && <span role="status" style={{ color: "#b91c1c" }}>{retour.texte}</span>}
        </>
      )}
    </div>
  );
}
