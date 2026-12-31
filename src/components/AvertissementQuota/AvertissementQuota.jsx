import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Gauge } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/I18nContext";

// Audit du 14/12/2026 : un partenaire au-delà du quota de sa formule
// remplissait tout le formulaire (photos comprises) avant d'être refusé à
// l'envoi. L'état du quota est désormais affiché DÈS l'ouverture du
// formulaire. Source unique : GET /api/partner-sectors/me (le serveur compte,
// l'écran affiche — jamais de recomptage ici). Le serveur reste le seul juge
// au moment de publier ; cet encadré ne bloque rien.
export default function AvertissementQuota({ secteur }) {
  const { authFetch, user } = useAuth();
  const { t, lang } = useI18n();
  // L'API ne répond qu'au titulaire d'un compte partenaire (403 pour l'admin,
  // un client ou un membre d'équipe) : ne pas l'appeler pour les autres.
  const titulaire = user?.role === "partenaire" && !user?.teamOf;
  const [etat, setEtat] = useState(null);
  // authFetch change d'identité à chaque rendu du fournisseur : une référence
  // évite de relire le quota en boucle.
  const fetchRef = useRef(authFetch);
  useEffect(() => { fetchRef.current = authFetch; });

  useEffect(() => {
    if (!secteur || !titulaire) { setEtat(null); return undefined; }
    let actif = true;
    (async () => {
      try {
        const r = await fetchRef.current("/api/partner-sectors/me");
        if (!r.ok) return;
        const d = await r.json();
        const s = (d.secteurs || []).find((x) => x.secteur === secteur);
        if (actif) setEtat(s || null);
      } catch { /* indisponible : aucun encadré plutôt qu'un chiffre faux */ }
    })();
    return () => { actif = false; };
  }, [secteur, titulaire]);

  if (!etat || etat.quota == null || !(etat.actives >= etat.quota)) return null;
  return (
    <div role="status" data-testid="avertissement-quota" style={{
      display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap",
      background: "#fff7ed", border: "1.5px solid #fdba74", borderRadius: 14,
      padding: "14px 18px", margin: "0 0 18px", color: "#7c2d12", fontSize: ".92rem", lineHeight: 1.5,
    }}>
      <Gauge size={22} aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 2 }} />
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <strong style={{ display: "block", marginBottom: 2 }}>
          {lang === "fr"
            ? `Quota atteint — ${etat.label || "ce secteur"} : ${etat.actives} annonce${etat.actives > 1 ? "s" : ""} active${etat.actives > 1 ? "s" : ""} pour ${etat.quota} autorisée${etat.quota > 1 ? "s" : ""}`
            : t("fen.q.titre", { secteur: etat.label || t("fen.q.ceSecteur"), actives: etat.actives, quota: etat.quota })}
        </strong>
        {t("fen.q.texte")}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignSelf: "center" }}>
        <Link to="/vendor/dashboard?tab=annonces" style={{ border: "1.5px solid #fdba74", color: "#7c2d12", fontWeight: 700, borderRadius: 10, padding: "10px 14px", minHeight: 44, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
          {t("fen.q.mesAnnonces")}
        </Link>
        <Link to="/plans" style={{ background: "#ff4d2d", color: "#fff", fontWeight: 700, borderRadius: 10, padding: "10px 14px", minHeight: 44, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
          {t("fen.q.voirPro")}
        </Link>
      </div>
    </div>
  );
}
