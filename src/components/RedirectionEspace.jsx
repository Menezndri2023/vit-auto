import { Navigate, useLocation, useParams } from "react-router-dom";

// ── Adresses de l'espace partenaire (lot E, 2026-12-10) ─────────────────────
// Adresses lisibles (/espace, /espace/outils-pro, /espace/dossier) et anciens
// liens morts encore présents dans des notifications déjà envoyées
// (/vendor-dashboard, /support/<id>) : tous redirigent vers la page réelle en
// GARDANT la requête (?tab=…) — aucun lien existant ne casse. Table :
// REDIRECTIONS_ESPACE dans src/constants/espacePartenaire.js.

export function RedirectionEspace({ vers }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${vers}${search}${hash}`} replace />;
}

// /support/<id> : réponse du support → Espace Pro, onglet Assistance, ticket ouvert.
export function RedirectionTicket() {
  const { id } = useParams();
  return <Navigate to={`/vendor/pro?onglet=support&ticket=${encodeURIComponent(id || "")}`} replace />;
}
