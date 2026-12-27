import Ico from "../Icone/Ico";
import { useI18n } from "../../context/I18nContext";
import { libelleDelaiReponse } from "../../utils/bonASavoir";

// « Répond en général en moins d'une heure » — délai MÉDIAN mesuré par le
// serveur (services/delaiReponse.js), jamais affiché sans assez de réponses.
export default function BadgeDelaiReponse({ delai }) {
  const { t } = useI18n();
  if (!delai?.libelle) return null;
  return (
    <p data-testid="badge-delai-reponse"
      style={{ margin: "8px 0", fontSize: ".88rem", fontWeight: 700, color: delai.repondVite ? "#15803d" : "#475569" }}>
      {delai.repondVite && <><Ico e="⚡" /> </>}{t("delai.badge", { delai: libelleDelaiReponse(t, delai) })}
    </p>
  );
}
