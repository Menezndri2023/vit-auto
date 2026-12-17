import { useEffect, useState, useCallback } from "react";
import { Link, Navigate } from "react-router-dom";
import { BellRing, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import styles from "./MesAlertes.module.css";

// Alertes de recherche (lot 4, exploitant 2026-12-17) : l'acheteur retrouve
// ses alertes, les ouvre dans le catalogue et les supprime. Elles se créent
// depuis le catalogue (« Créer une alerte »).
export default function MesAlertes() {
  const { isAuthenticated, authFetch } = useAuth();
  const { success, error } = useToast();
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
    if (r.ok) { setAlertes((l) => l.filter((a) => a.id !== id)); success("Alerte supprimée."); }
    else error("Suppression impossible, réessayez.");
  };

  const lien = (c) => {
    const p = new URLSearchParams({ mode: c.mode });
    if (c.lieu) p.set("location", c.lieu);
    if (c.vehicleType) p.set("type", c.vehicleType);
    if (c.etat) p.set("etat", c.etat);
    return `/catalogue?${p.toString()}`;
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.titre}><BellRing size={24} aria-hidden="true" /> Mes alertes</h1>
      <p className={styles.intro}>
        Nous vous prévenons des nouvelles annonces qui correspondent à vos recherches — dans l'application et par e-mail, au plus une fois par jour.
      </p>
      {chargement ? (
        <p className={styles.vide}>Chargement…</p>
      ) : alertes.length === 0 ? (
        <div className={styles.vide}>
          <p>Aucune alerte pour l'instant. Lancez une recherche dans le catalogue, puis touchez « Créer une alerte ».</p>
          <Link to="/catalogue?mode=Louer" className={styles.cta}>Ouvrir le catalogue</Link>
        </div>
      ) : (
        <ul className={styles.liste}>
          {alertes.map((a) => (
            <li key={a.id} className={styles.ligne}>
              <div className={styles.infos}>
                <strong>{a.libelle}</strong>
                <span className={styles.meta}>
                  {a.actif ? "Active" : "Désactivée (lien de désabonnement)"}
                  {a.dernierEnvoi && ` · dernier envoi le ${new Date(a.dernierEnvoi).toLocaleDateString("fr-FR")}`}
                </span>
              </div>
              <Link to={lien(a.criteres)} className={styles.voir}>Voir les annonces</Link>
              <button type="button" className={styles.supprimer} onClick={() => supprimer(a.id)} aria-label={`Supprimer l'alerte ${a.libelle}`}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
