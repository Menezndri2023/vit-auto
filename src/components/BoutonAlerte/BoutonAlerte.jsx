import { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { BellPlus, BellRing } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useI18n } from "../../context/I18nContext";

// « Créer une alerte » (lot 4, 2026-12-17) : enregistre la recherche affichée
// (louer / acheter / pièces / loisirs / chauffeurs, pays, lieu, catégorie,
// état, prix max dans la devise du pays). Un visiteur passe d'abord
// par la connexion — tout service exige un compte.
export default function BoutonAlerte({ criteres }) {
  const { isAuthenticated, authFetch } = useAuth();
  const { error } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [etat, setEtat] = useState(null); // null | "envoi" | "ok"
  const [message, setMessage] = useState("");

  const creer = async () => {
    if (!isAuthenticated) { navigate("/login", { state: { from: location } }); return; }
    setEtat("envoi");
    try {
      const r = await authFetch("/api/alertes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(criteres),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setEtat("ok"); setMessage(d.message || "Alerte créée."); }
      else { setEtat(null); error(d.message || "Impossible de créer l'alerte."); }
    } catch { setEtat(null); error("Service indisponible, réessayez."); }
  };

  if (etat === "ok") {
    return (
      <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: ".82rem", color: "#15803d", fontWeight: 700 }}>
        <BellRing size={16} aria-hidden="true" /> {message} <Link to="/alertes" style={{ color: "#1d4ed8" }}>{t("alerte.mine")}</Link>
      </span>
    );
  }
  return (
    <button type="button" onClick={creer} disabled={etat === "envoi"}
      style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 14px", borderRadius: 999,
        border: "1.5px solid #1d4ed8", background: "#fff", color: "#1d4ed8", font: "inherit", fontSize: ".82rem", fontWeight: 700, cursor: "pointer" }}>
      <BellPlus size={16} aria-hidden="true" /> {etat === "envoi" ? "…" : t("alerte.create")}
    </button>
  );
}
