// Délai de réponse affiché dans « À traiter » (lot D2, 22/12/2026).
export function tempsRestant(expireLe, maintenant = Date.now()) {
  if (!expireLe) return null;
  const min = Math.round((new Date(expireLe).getTime() - maintenant) / 60000);
  if (min <= 0) return { texte: "Délai dépassé", urgent: true };
  const h = Math.floor(min / 60);
  return { texte: `Expire dans ${h ? `${h} h ${String(min % 60).padStart(2, "0")}` : `${min} min`}`, urgent: min <= 30 };
}

