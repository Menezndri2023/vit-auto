import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { useI18n } from "../../../context/I18nContext";
import { pageDepuisChemin } from "./connaissances";

// Contexte réel de l'assistant (2026-12-15) : rôle, page ouverte, langue, et,
// seulement quand la fenêtre est ouverte (`actif`), l'état du compte lu sur
// les mêmes routes que les pages : /api/users/me/validation (dossier
// partenaire), /api/bookings/partner (demandes à traiter), /api/bookings/mine
// (réservations du client). Rien n'est envoyé ailleurs.
const titreReservation = (b) =>
  b.vehicle?.title || b.activity?.title || b.part?.title
  || (b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim() : "")
  || "";

export default function useContexteAssistant(actif) {
  const { user, token } = useAuth();
  const { lang } = useI18n();
  const { pathname } = useLocation();
  // Chauffeurs et prestataires sont des partenaires pour l'assistant.
  const role = !user ? "visiteur"
    : ["partenaire", "chauffeur", "prestataire"].includes(user.role) ? "partenaire"
    : user.role === "admin" ? "admin"
    : "client";
  const [donnees, setDonnees] = useState({});

  useEffect(() => {
    if (!actif || !token || role === "visiteur" || role === "admin") return undefined;
    let vivant = true;
    const lire = (url) => fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    (async () => {
      if (role === "partenaire") {
        const [v, b] = await Promise.all([lire("/api/users/me/validation"), lire("/api/bookings/partner?limit=50")]);
        if (!vivant) return;
        setDonnees({
          validation: v?.validation || null,
          demandesEnAttente: (b?.bookings || []).filter((x) => x.status === "pending").length,
        });
      } else {
        const b = await lire("/api/bookings/mine?limit=5");
        if (!vivant) return;
        setDonnees({ reservations: (b?.bookings || []).map((x) => ({ _id: x._id, status: x.status, titre: titreReservation(x) })) });
      }
    })();
    return () => { vivant = false; };
  }, [actif, token, role, pathname]);

  return {
    role,
    lang: lang || "fr",
    page: pageDepuisChemin(pathname),
    prenom: user?.firstName || "",
    identite: user?.kycStatus || null,
    ...donnees,
  };
}
