import { Navigate, useLocation, useParams } from "react-router-dom";
import { lienDepuisEspacePro, lienDepuisMaFlotte } from "../constants/espacePartenaire";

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

// /support/<id> : réponse du support → Mon espace, onglet Assistance, ticket ouvert.
export function RedirectionTicket() {
  const { id } = useParams();
  return <Navigate to={`/vendor/dashboard?tab=assistance&ticket=${encodeURIComponent(id || "")}`} replace />;
}

// Un seul espace partenaire (exploitant, 01/01/2027) : les anciennes pages
// « Outils Pro » (/vendor/pro, /espace/outils-pro) et « Ma flotte »
// (/partner-pms) mènent à l'onglet correspondant de Mon espace — liens déjà
// envoyés par e-mail ou notification compris.
export function RedirectionEspacePro() {
  const { search } = useLocation();
  return <Navigate to={lienDepuisEspacePro(search)} replace />;
}

export function RedirectionMaFlotte() {
  const { search } = useLocation();
  return <Navigate to={lienDepuisMaFlotte(search)} replace />;
}
