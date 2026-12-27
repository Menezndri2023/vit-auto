import Ico from "../components/Icone/Ico";
import { useEffect, useState, useCallback } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import VehicleCard from "../components/VehicleCard/VehicleCard";
import styles from "./Favorites.module.css";
import { optimizedImageUrl } from "../utils/imageOptim";

export default function Favorites() {
  const { isAuthenticated, authFetch } = useAuth();
  const { t } = useI18n();
  const [favorites, setFavorites] = useState([]);
  const [loading,   setLoading]   = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/favorites");
      if (res.ok) setFavorites((await res.json()).favorites || []);
    } catch { /* liste vide affichée par défaut */ }
    setLoading(false);
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  if (!isAuthenticated) return <Navigate to="/login" state={{ from: { pathname: "/favorites" } }} replace />;

  const vehicles = favorites.filter((f) => f.itemType === "vehicle");
  const listings  = favorites.filter((f) => f.itemType === "ie_listing");

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1><Ico e="❤️" /> {t("fav.title")}</h1>
        <p>{t("fav.intro")}</p>
      </div>

      {loading ? (
        <div className={styles.grid}>
          {[...Array(4)].map((_, i) => <div key={i} className={styles.skeleton} />)}
        </div>
      ) : favorites.length === 0 ? (
        <div className={styles.empty}>
          <div className={styles.emptyIcon}><Ico e="🤍" /></div>
          <p>{t("fav.empty")}</p>
          <Link to="/catalogue" className={styles.cta}>{t("esp.explore")}</Link>
        </div>
      ) : (
        <>
          {vehicles.length > 0 && (
            <>
              <h2 className={styles.sectionTitle}><Ico e="🚗" /> {t("fav.vehicles", { n: vehicles.length })}</h2>
              <div className={styles.grid}>
                {vehicles.map((f) => <VehicleCard key={f.favoriteId} car={f.item} />)}
              </div>
            </>
          )}
          {listings.length > 0 && (
            <>
              <h2 className={styles.sectionTitle}><Ico e="🌍" /> {t("fav.ie", { n: listings.length })}</h2>
              <div className={styles.grid}>
                {listings.map((f) => (
                  <Link key={f.favoriteId} to={`/import-export/listings/${f.item._id}`} className={styles.ieCard}>
                    {f.item.mainPhoto && <img src={optimizedImageUrl(f.item.mainPhoto, { width: 640 })} alt={f.item.title} loading="lazy" decoding="async" />}
                    <div className={styles.ieCardBody}>
                      <strong>{f.item.title}</strong>
                      <span>{f.item.make} {f.item.model} — {f.item.year}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
