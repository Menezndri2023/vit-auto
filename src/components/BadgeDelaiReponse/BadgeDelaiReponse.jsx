import Ico from "../Icone/Ico";

// « Répond en général en moins d'une heure » — délai MÉDIAN mesuré par le
// serveur (services/delaiReponse.js), jamais affiché sans assez de réponses.
export default function BadgeDelaiReponse({ delai }) {
  if (!delai?.libelle) return null;
  return (
    <p data-testid="badge-delai-reponse"
      style={{ margin: "8px 0", fontSize: ".88rem", fontWeight: 700, color: delai.repondVite ? "#15803d" : "#475569" }}>
      {delai.repondVite && <><Ico e="⚡" /> </>}Le partenaire répond en général {delai.libelle}
    </p>
  );
}
