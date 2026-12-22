// Plage des envois automatiques de prospection et de campagnes (22/12/2026) :
// du lundi au samedi, entre l'heure de début propre à chaque campagne et 18 h
// (heure du Maroc = UTC toute l'année). Sans heure de fin, une campagne activée
// le soir ou un serveur redémarré tard envoyait ses messages à 21 h.
export const HEURE_FIN_ENVOI = 18;

/** Raison de ne pas envoyer maintenant, ou null si l'on est dans la plage. */
export function horsPlageEnvoi(maintenant, heureDebut) {
  if (maintenant.getUTCDay() === 0) return "dimanche";
  const h = maintenant.getUTCHours();
  if (h < heureDebut) return "trop tôt";
  if (h >= HEURE_FIN_ENVOI) return "trop tard";
  return null;
}
