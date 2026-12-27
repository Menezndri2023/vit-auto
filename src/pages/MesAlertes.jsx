import { useEffect, useState, useCallback } from "react";
import { Link, Navigate } from "react-router-dom";
import { BellRing, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useI18n } from "../context/I18nContext";
import { dateLangue } from "../utils/localeLangue";
import styles from "./MesAlertes.module.css";

// Alertes de recherche (lot 4, exploitant 2026-12-17) : l'acheteur retrouve
// ses alertes, les ouvre dans le catalogue et les supprime. Elles se créent
// depuis le catalogue (« Créer une alerte »).
export default function MesAlertes() {
  const { isAuthenticated, authFetch } = useAuth();
  const { success, error } = useToast();
  const { t, lang } = useI18n();
  const [alertes, setAlertes] = useState([]);
  const [chargement, setChargement] = useState(true);

  const charger = useCallback(async () => {
    setChargement(true);
    try {
      const r = await authFetch("/api/alertes");
      if (r.ok) setAlertes((await r.json()).alertes || []);
    } catch { /* liste vide */ }
    setChargement(false);
  }, [authFetch]);

  useEffect(() => { if (isAuthenticated) charger(); }, [charger, isAuthenticated]);

  if (!isAuthenticated) return <Navigate to="/login" state={{ from: { pathname: "/alertes" } }} replace />;

  const supprimer = async (id) => {
    const r = await authFetch(`/api/alertes/${id}`, { method: "DELETE" });
    if (r.ok) { setAlertes((l) => l.filter((a) => a.id !== id)); success(t("alt.deleted")); }
    else error(t("alt.deleteFail"));
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.titre}><BellRing size={24} aria-hidden="true" /> {t("alerte.mine")}</h1>
      <p className={styles.intro}>
        {t("alt.intro")}
      </p>
      {chargement ? (
        <p className={styles.vide}>{t("common.loading")}</p>
      ) : alertes.length === 0 ? (
        <div className={styles.vide}>
          <p>{t("alt.empty")}</p>
          <Link to="/catalogue?mode=Louer" className={styles.cta}>{t("alt.open")}</Link>
        </div>
      ) : (
        <ul className={styles.liste}>
          {alertes.map((a) => (
            <li key={a.id} className={styles.ligne}>
              <div className={styles.infos}>
                <strong>{a.libelle}</strong>
                <span className={styles.meta}>
                  {a.actif ? t("alt.active") : t("alt.inactive")}
                  {a.dernierEnvoi && t("alt.lastSent", { date: dateLangue(a.dernierEnvoi, lang, { day: "numeric", month: "numeric", year: "numeric" }) })}
                </span>
              </div>
              <Link to={a.lien || `/catalogue?mode=${encodeURIComponent(a.criteres?.mode || "Louer")}`} className={styles.voir}>{t("alt.see")}</Link>
              <button type="button" className={styles.supprimer} onClick={() => supprimer(a.id)} aria-label={t("alt.delete", { nom: a.libelle })}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
