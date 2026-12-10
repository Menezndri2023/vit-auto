import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

// Verdict des outils d'abonnement pour le compte connecté
// (GET /api/subscriptions/outils — même règle que la garde serveur
// `exigeOutil` : palier, fondateur, membre d'équipe, administrateur).
//
// Avant lui, l'interface IGNORAIT le palier réel : un partenaire non abonné
// remplissait un formulaire de promotions pour apprendre, à l'enregistrement,
// qu'il ne pouvait pas s'en servir. Afficher un cadenas demande de LIRE le
// palier, pas de le deviner.
//
// Échec de lecture = aucun cadenas : on retombe sur le comportement d'avant
// (refus explicite du serveur au clic), jamais sur un outil fermé à tort à
// quelqu'un qui le paie. `ferme()` ne répond vrai que sur un refus EXPLICITE.
//
// Un seul appel par compte et par chargement de page : le tableau de bord et
// les sections du PMS posent la même question plusieurs fois.
const cache = new Map(); // clé = token → Promise<{ plan, statut, fondateurJusquau, outils }>

export function oublierOutils() { cache.clear(); }

export function useOutils() {
  const { token } = useAuth();
  const [reponse, setReponse] = useState(null);

  useEffect(() => {
    if (!token) { setReponse(null); return undefined; }
    let annule = false;
    if (!cache.has(token)) {
      cache.set(token, fetch("/api/subscriptions/outils", { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (d?.outils ? d : null))
        .catch(() => null)
        .then((d) => { if (!d) cache.delete(token); return d; }));
    }
    cache.get(token).then((d) => { if (!annule) setReponse(d); });
    return () => { annule = true; };
  }, [token]);

  const outils = reponse?.outils || null;
  const ferme = (feature) => outils?.[feature]?.ouvert === false;
  const planRequis = (feature) => (ferme(feature) ? outils[feature].planRequis : null);
  // Statut du compte (lot C, 2026-12-10) : « fondateur », « plan », « admin »…
  return {
    ferme, planRequis, charge: outils !== null,
    statut: reponse?.statut || null, plan: reponse?.plan || null,
    fondateurJusquau: reponse?.fondateurJusquau ? new Date(reponse.fondateurJusquau) : null,
  };
}
