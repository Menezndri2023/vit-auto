import { useEffect, useState } from "react";

// État public de l'Offre Partenaire Fondateur (2026-12-11) : ouverte jusqu'à sa date de
// fin automatique (30/06/2027 par défaut), ou fermée par l'interrupteur de
// l'admin général. Fermée, elle n'est plus proposée nulle part
// (server/services/offreFondateur.js, GET /api/partner-onboarding/availability).
//
// Tant que la réponse n'est pas arrivée — ou si l'appel échoue — l'offre est
// supposée ouverte, sans date : le serveur refuse de toute façon de créer un
// dossier quand elle est fermée.
export const FIN_OFFRE_DEFAUT = "2027-06-30T23:59:59Z";

let cache = null;          // une seule requête par chargement de page
export function _reinitialiserCacheOffre() { cache = null; }

export function useOffrePartenaire() {
  const [etat, setEtat] = useState({ ouverte: true, finInscriptions: null, charge: false });
  useEffect(() => {
    let actif = true;
    cache ||= fetch("/api/partner-onboarding/availability")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    cache.then((d) => {
      if (!actif) return;
      setEtat({
        ouverte: d?.available !== false,
        finInscriptions: d?.finInscriptions || null,
        charge: true,
      });
    });
    return () => { actif = false; };
  }, []);
  return etat;
}

/** « 30/06/2027 » — la date de fin dans la langue de l'interface. */
export function dateFinOffre(finInscriptions, lang = "fr") {
  const d = new Date(finInscriptions || FIN_OFFRE_DEFAUT);
  return d.toLocaleDateString(lang === "zh" ? "zh-Hans" : lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
