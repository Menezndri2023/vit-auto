// Origine d'une inscription (2026-12-16) — miroir de src/utils/origineInscription.js.
//
// Le formulaire d'inscription envoie `origine` : { from, utm_source,
// utm_medium, utm_campaign }, lus dans l'adresse (la page /partenaires pose
// from=partenaires). Posée UNE SEULE FOIS à la création du compte, jamais
// réécrite ensuite. Aucune donnée personnelle : des étiquettes de campagne.

const nettoyer = (v) => {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return s || null;
};

/** Corps de requête → sous-document `origineInscription`, ou null si rien d'exploitable. */
export function origineDepuisRequete(origine) {
  if (!origine || typeof origine !== "object") return null;
  const o = {
    from:        nettoyer(origine.from),
    utmSource:   nettoyer(origine.utm_source),
    utmMedium:   nettoyer(origine.utm_medium),
    utmCampaign: nettoyer(origine.utm_campaign),
  };
  return Object.values(o).some(Boolean) ? o : null;
}

/**
 * Étiquette de regroupement pour le tableau de Direction :
 * « partenaires · facebook » (page + source), « facebook », « partenaires »,
 * ou « direct » quand l'inscription ne porte aucune origine.
 */
export function libelleOrigine(o) {
  if (!o) return "direct";
  const morceaux = [o.from, o.utmSource].filter(Boolean);
  return morceaux.length ? morceaux.join(" · ") : "direct";
}
