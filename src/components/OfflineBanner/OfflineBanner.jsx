import Ico from "../Icone/Ico";
import { useEffect, useState } from "react";
import styles from "./OfflineBanner.module.css";
import { useI18n } from "../../context/I18nContext";

// Signale la perte de connexion — indispensable en app native où il n'y a
// pas de chrome navigateur (icône wifi barrée, etc.) pour le faire à notre place.
export default function OfflineBanner() {
  const { t } = useI18n();
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const goOnline  = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div className={styles.banner} role="status">
      <Ico e="📡" /> {t("fen.horsLigne")}
    </div>
  );
}
