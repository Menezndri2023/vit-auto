import Ico from "../Icone/Ico";
import useVersionCheck from "../../hooks/useVersionCheck";
import styles from "./UpdateBanner.module.css";
import { useI18n } from "../../context/I18nContext";

const UpdateBanner = () => {
  const { t } = useI18n();
  const updateAvailable = useVersionCheck();
  if (!updateAvailable) return null;

  return (
    <div className={styles.bar}>
      <span><Ico e="🔄" /> {t("fen.maj")}</span>
      <button className={styles.btn} onClick={() => window.location.reload()}>
        {t("fen.recharger")}
      </button>
    </div>
  );
};

export default UpdateBanner;
