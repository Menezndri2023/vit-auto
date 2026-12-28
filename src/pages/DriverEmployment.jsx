import Ico from "../components/Icone/Ico";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import styles from "./Booking.module.css";
import { useI18n } from "../context/I18nContext";

// ── Demande d'embauche chauffeur à temps plein (CDD/CDI) ─────────────────────
// Distinct de DriverBooking.jsx (mission ponctuelle payée en ligne) : ici le
// client propose un contrat de travail durable, que le partenaire propriétaire
// du profil chauffeur accepte ou refuse depuis son tableau de bord — voir
// server/controllers/driverEmploymentController.js.
const DriverEmployment = () => {
  const { t } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const { getItemById } = useVehicles();
  const { user, token } = useAuth();
  const { success, error } = useToast();
  const { currency: displayCurrency, CURRENCIES } = useCurrency();

  // Fiche absente du catalogue chargé (filtré par pays du visiteur depuis le
  // 2026-10-09, ou lien direct avant chargement) : on la lit directement.
  const depuisCatalogue = getItemById(id);
  const [lue, setLue] = useState(null);
  // Toujours relue (24/12/2026) : la case « embauche » peut avoir changé
  // depuis le chargement du catalogue ; la fiche fraîche fait foi.
  useEffect(() => {
    if (!id) return;
    fetch(`/api/drivers/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.driver) setLue(d.driver); })
      .catch(() => {});
  }, [id]);
  const driver = lue || depuisCatalogue;

  const [contractType, setContractType] = useState("cdi");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [proposedSalary, setProposedSalary] = useState("");
  // Devise du salaire : celle affichée au client par défaut (MAD, XOF…), pas
  // un USD imposé — le partenaire et l'admin voient le montant dans SA devise.
  const [salaryCurrency, setSalaryCurrency] = useState(displayCurrency?.code || "MAD");
  const [ville, setVille] = useState("");
  const [workSchedule, setWorkSchedule] = useState("");
  const [missionDescription, setMissionDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  if (!driver) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 style={{ color: "#0f1b3f" }}>{t("emb.introuvable")}</h1>
        <p style={{ color: "#64748b" }}>{t("emb.introuvableTexte")}</p>
        <Link to="/catalogue?mode=Chauffeur" style={{ color: "#ff4d2d", fontWeight: 700 }}>{t("emb.retourChauffeurs")}</Link>
      </div>
    );
  }

  // Embauche proposée par le partenaire seulement (24/12/2026) : sans elle, le
  // serveur refuse la demande (EMBAUCHE_NON_PROPOSEE) — on le dit d'emblée.
  if (lue && lue.proposeEmploi === false) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 style={{ color: "#0f1b3f" }}>{t("emb.nonPropose")}</h1>
        <p style={{ color: "#64748b" }}>{t("emb.nonProposeTexte")}</p>
        <Link to={`/driver-booking/${id}`} style={{ color: "#ff4d2d", fontWeight: 700 }}>{t("emb.reserver")}</Link>
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 style={{ color: "#0f1b3f" }}>{t("emb.connexion")}</h1>
        <p style={{ color: "#64748b" }}>{t("emb.connexionTexte")}</p>
        <button className={styles.input} style={{ background: "#ff4d2d", color: "#fff", fontWeight: 700, cursor: "pointer" }}
          onClick={() => navigate(`/login?returnTo=/driver-employment/${id}`)}>
          {t("si.dem.seConnecter")}
        </button>
      </div>
    );
  }

  const handleSubmit = async () => {
    if (submitting) return;
    if (!startDate) { error(t("emb.e.debut")); return; }
    if (contractType === "cdd" && !endDate) { error(t("emb.e.fin")); return; }
    if (!proposedSalary || Number(proposedSalary) <= 0) { error(t("emb.e.salaire")); return; }

    setSubmitting(true);
    try {
      const res = await fetch("/api/driver-employment", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          driverId: id,
          contractType,
          startDate,
          endDate: contractType === "cdd" ? endDate : undefined,
          proposedSalary: Number(proposedSalary),
          currency: salaryCurrency,
          country: user?.country || undefined,
          ville: ville.trim() || undefined,
          workSchedule,
          missionDescription,
        }),
      });
      if (res.ok) {
        setSent(true);
        success(t("emb.ok"));
      } else {
        const data = await res.json().catch(() => null);
        error(data?.message || t("emb.e.envoi"));
      }
    } catch {
      error(t("emb.e.reseau"));
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "60px auto", textAlign: "center" }}>
        <div style={{ fontSize: "3rem", marginBottom: 12 }}><Ico e="💼" /></div>
        <h1 style={{ color: "#0f1b3f" }}>{t("emb.envoyee")}</h1>
        <p style={{ color: "#64748b" }}>
          {t("emb.envoyeeTexte", { contrat: t(`emb.court.${contractType}`), nom: `${driver.firstName || ""} ${driver.lastName || ""}`.trim() })}
        </p>
        <Link to="/dashboard" style={{ color: "#ff4d2d", fontWeight: 700 }}>{t("emb.voirTableau")}</Link>
      </div>
    );
  }

  return (
    <div className={styles.content} style={{ maxWidth: 640, margin: "32px auto" }}>
      <Link to={`/driver-booking/${id}`} style={{ color: "#64748b", fontSize: "0.85rem", textDecoration: "none" }}>{t("emb.retourProfil")}</Link>

      <div style={{ display: "flex", gap: 16, alignItems: "center", margin: "16px 0 24px", padding: 16, background: "#f8fafc", borderRadius: 14, border: "1.5px solid #e5e9f4" }}>
        {driver.profilePhoto || driver.images?.[0]
          ? <img src={driver.profilePhoto || driver.images[0]} alt={`${driver.firstName} ${driver.lastName}`} style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover" }} />
          : <div style={{ width: 64, height: 64, borderRadius: "50%", background: "#e5e9f4", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.8rem" }}><Ico e="🧑‍✈️" /></div>
        }
        <div>
          <strong style={{ color: "#0f1b3f", fontSize: "1.1rem" }}>{driver.firstName} {driver.lastName}</strong>
          <p style={{ margin: "2px 0", color: "#64748b", fontSize: "0.9rem" }}>{driver.title || t("emb.pro")}</p>
          <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.82rem" }}><Ico e="📍" /> {driver.zone || driver.ville || "—"} · {t("emb.experience", { n: driver.experience || 0 })}</p>
        </div>
      </div>

      <h1 style={{ color: "#0f1b3f", fontSize: "1.3rem", marginBottom: 4 }}><Ico e="💼" /> {t("emb.titre")}</h1>
      <p style={{ color: "#64748b", fontSize: "0.9rem", marginBottom: 20 }}>
        {t("emb.intro")}
      </p>

      <div style={{ marginBottom: 20 }}>
        <span style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem", display: "block", marginBottom: 8 }}>{t("emb.type")}</span>
        <div style={{ display: "flex", gap: 10 }}>
          {[{ v: "cdi", l: t("emb.cdi") }, { v: "cdd", l: t("emb.cdd") }].map((opt) => (
            <label key={opt.v} style={{
              flex: 1, display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderRadius: 12, cursor: "pointer",
              border: `1.5px solid ${contractType === opt.v ? "#ff4d2d" : "#e5e9f4"}`,
              background: contractType === opt.v ? "#fff5f3" : "#fff",
              fontWeight: contractType === opt.v ? 700 : 400,
              color: contractType === opt.v ? "#ff4d2d" : "#374151",
            }}>
              <input type="radio" name="contractType" value={opt.v} checked={contractType === opt.v}
                onChange={() => setContractType(opt.v)} style={{ accentColor: "#ff4d2d" }} />
              {opt.l}
            </label>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: contractType === "cdd" ? "1fr 1fr" : "1fr", gap: 12, marginBottom: 20 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem" }}>{t("emb.debut")}</span>
          <input type="date" value={startDate} min={new Date().toISOString().split("T")[0]}
            onChange={(e) => setStartDate(e.target.value)}
            style={{ padding: "12px 16px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", boxSizing: "border-box" }} />
        </label>
        {contractType === "cdd" && (
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem" }}>{t("emb.fin")}</span>
            <input type="date" value={endDate} min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              style={{ padding: "12px 16px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", boxSizing: "border-box" }} />
          </label>
        )}
      </div>

      <div style={{ marginBottom: 20 }}>
        <label style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem", display: "block", marginBottom: 6 }}>
          {t("emb.salaire")}
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <input type="number" min="1" inputMode="decimal" placeholder={t("emb.exSalaire")} value={proposedSalary}
            onChange={(e) => setProposedSalary(e.target.value)}
            style={{ flex: 1, minWidth: 0, padding: "12px 16px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", boxSizing: "border-box" }} />
          <select value={salaryCurrency} onChange={(e) => setSalaryCurrency(e.target.value)} aria-label={t("emb.devise")}
            style={{ padding: "12px 12px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", background: "#fff" }}>
            {(CURRENCIES || []).map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <label style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem", display: "block", marginBottom: 6 }}>
          {t("emb.ville")}
        </label>
        <input type="text" placeholder={t("emb.exVille")} value={ville}
          onChange={(e) => setVille(e.target.value)}
          style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", boxSizing: "border-box" }} />
      </div>

      <div style={{ marginBottom: 20 }}>
        <label style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem", display: "block", marginBottom: 6 }}>
          {t("emb.horaires")}
        </label>
        <input type="text" placeholder={t("emb.exHoraires")} value={workSchedule}
          onChange={(e) => setWorkSchedule(e.target.value)}
          style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", boxSizing: "border-box" }} />
      </div>

      <div style={{ marginBottom: 24 }}>
        <label style={{ fontWeight: 700, color: "#374151", fontSize: "0.85rem", display: "block", marginBottom: 6 }}>
          {t("emb.description")}
        </label>
        <textarea rows={4} placeholder={t("emb.exDescription")}
          value={missionDescription} onChange={(e) => setMissionDescription(e.target.value)}
          style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: "1.5px solid #e5e9f4", fontSize: "0.95rem", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }} />
      </div>

      <button onClick={handleSubmit} disabled={submitting}
        style={{
          width: "100%", padding: "15px", borderRadius: 14, border: "none",
          cursor: submitting ? "not-allowed" : "pointer",
          background: submitting ? "#94a3b8" : "linear-gradient(135deg, #ff4d2d, #e03519)",
          color: "#fff", fontWeight: 800, fontSize: "1rem",
        }}>
        {submitting ? t("emb.envoiEnCours") : t("emb.envoyer")}
      </button>
    </div>
  );
};

export default DriverEmployment;
