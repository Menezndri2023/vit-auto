import { Link } from "react-router-dom";
import { FlaskConical } from "lucide-react";
import { useI18n } from "../../context/I18nContext";

// Annonce de démonstration (exploitant, 2026-11-29) : elle illustre un
// service dans un pays qui n'a pas encore d'annonce réelle. Toujours
// signalée, jamais réservable (le serveur refuse : ANNONCE_DEMONSTRATION).
const pastille = {
  display: "inline-flex", alignItems: "center", gap: 4, background: "#fef3c7", color: "#92400e",
  border: "1px solid #fcd34d", borderRadius: 999, padding: "3px 9px", fontSize: ".72rem", fontWeight: 700,
  letterSpacing: ".02em", textTransform: "uppercase",
};

export function BadgeDemo({ style }) {
  const { t } = useI18n();
  return (
    <span style={{ ...pastille, ...style }} title={t("demo.infobulle")}>
      <FlaskConical size={13} aria-hidden="true" /> {t("demo.badge")}
    </span>
  );
}

export function BandeauDemo() {
  const { t } = useI18n();
  return (
    <div role="note" style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 12, padding: "12px 14px", color: "#78350f", fontSize: ".9rem", lineHeight: 1.5, display: "flex", gap: 10, alignItems: "flex-start" }}>
      <FlaskConical size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
      <span>
        <strong>{t("demo.badge")}</strong> — {t("demo.bandeau")}{" "}
        <Link to="/partenaires" style={{ color: "#92400e", fontWeight: 700 }}>{t("demo.devenirPartenaire")}</Link>
      </span>
    </div>
  );
}
