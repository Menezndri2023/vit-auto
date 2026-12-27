import Ico from "../Icone/Ico";
import styles from "./LoyaltyTierBadge.module.css";
import { useI18n } from "../../context/I18nContext";

const TIER_STYLE = {
  bronze: { emoji: "🥉", className: "bronze" },
  argent: { emoji: "🥈", className: "argent" },
  or:     { emoji: "🥇", className: "or" },
};

export default function LoyaltyTierBadge({ tierKey, label, size = "md" }) {
  const { t } = useI18n();
  const style = TIER_STYLE[tierKey] || TIER_STYLE.bronze;
  // Nom du palier dans la langue du visiteur ; libellé du serveur en repli.
  const cle = `fid.tier.${tierKey}`;
  const nom = t(cle) === cle ? label : t(cle);
  return (
    <span className={`${styles.badge} ${styles[style.className]} ${styles[size] || ""}`}>
      <Ico e={style.emoji} /> {nom}
    </span>
  );
}
