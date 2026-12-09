import { useState, useEffect } from "react";
import { useCurrency } from "../context/CurrencyContext";

// Dernière vitrine reçue, par emplacement et par pays (2026-12-09) : au retour
// d'un visiteur, elle s'affiche TOUT DE SUITE au lieu d'attendre la détection
// du pays puis la réponse du moteur (≈ 1,5 s sur mobile, et la photo vedette
// arrivait à 6,4 s). Même principe que le cache du catalogue (VehicleContext).
// Elle n'est reprise que pour le pays de la visite précédente, et effacée dès
// que le pays connu en diffère : jamais une vitrine étrangère à l'écran.
const CLE = "vit-vitrine-v1";
const CLE_PAYS = "vit-vitrine-pays";
const DUREE_MAX_MS = 24 * 60 * 60 * 1000;

const lire = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
const cleVitrine = (emplacement, type, pays) => `${CLE}:${emplacement}:${type || ""}:${pays}`;

function vitrineMemorisee(emplacement, type) {
  // Le pays de la visite : celui choisi pendant la session, sinon le dernier
  // pour lequel une vitrine a été montrée.
  let pays = null;
  try { pays = sessionStorage.getItem("vit_pays_choisi"); } catch { /* rien */ }
  pays = pays || lire(CLE_PAYS);
  if (!pays) return null;
  try {
    const m = JSON.parse(lire(cleVitrine(emplacement, type, pays)) || "null");
    if (!m || !Array.isArray(m.items) || !m.items.length || Date.now() - (m.at || 0) > DUREE_MAX_MS) return null;
    return { pays, items: m.items, repliMondial: !!m.repliMondial };
  } catch { return null; }
}

function memoriser(emplacement, type, pays, items, repliMondial) {
  try {
    localStorage.setItem(CLE_PAYS, pays);
    localStorage.setItem(cleVitrine(emplacement, type, pays), JSON.stringify({ at: Date.now(), items, repliMondial }));
  } catch { /* quota : tant pis */ }
}

/**
 * Charge une vitrine composée par le serveur.
 *
 * L'interface ne décide plus de ce qui mérite d'être montré : elle demande un
 * emplacement, le moteur répond (voir server/services/spotlightEngine.js).
 * Chaque élément porte son `origine` — « epingle », « boost », « abonnement »
 * ou « merite » — pour qu'on puisse toujours expliquer pourquoi il est là.
 *
 * Le pays vient de la position du visiteur (CurrencyContext.catalogCountry),
 * ou de celui qu'il a choisi avec le filtre. Depuis le 2026-10-09, plus de
 * repli mondial : un pays sans mise en avant reçoit une vitrine vide, que la
 * section n'affiche pas. Rien n'est demandé avant que le pays soit connu
 * (paysPret) — sinon une vitrine étrangère s'affichait une seconde.
 */
export function useSpotlight(emplacement, { type = null } = {}) {
  const { catalogCountry, paysPret } = useCurrency();
  const [etat, setEtat] = useState(() => {
    const m = vitrineMemorisee(emplacement, type);
    return m
      ? { chargement: true, items: m.items, repliMondial: m.repliMondial, pays: m.pays }
      : { chargement: true, items: [] };
  });

  useEffect(() => {
    if (!paysPret) return undefined;
    let annule = false;
    // Pays connu et différent de la vitrine mémorisée : on la retire aussitôt.
    setEtat((e) => (e.pays && e.pays !== catalogCountry ? { chargement: true, items: [] } : e));
    const params = new URLSearchParams();
    if (catalogCountry) params.set("country", catalogCountry);
    if (type) params.set("type", type);

    fetch(`/api/spotlight/${emplacement}?${params}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (annule) return;
        const items = d?.items || [];
        setEtat({ chargement: false, items, repliMondial: !!d?.repliMondial, pays: catalogCountry });
        if (d && catalogCountry) memoriser(emplacement, type, catalogCountry, items, !!d.repliMondial);
      })
      // Une vitrine indisponible ne doit jamais casser la page d'accueil :
      // la section se contente de ne pas s'afficher.
      .catch(() => { if (!annule) setEtat({ chargement: false, items: [] }); });

    return () => { annule = true; };
  }, [emplacement, catalogCountry, type, paysPret]);

  return etat;
}
