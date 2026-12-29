// Délai de réponse affiché dans « À traiter » (lot D2, 22/12/2026).
// `t` facultatif (29/12/2026) : texte dans la langue ; sans lui, le français d'origine.
export function tempsRestant(expireLe, maintenant = Date.now(), t = null) {
  if (!expireLe) return null;
  const min = Math.round((new Date(expireLe).getTime() - maintenant) / 60000);
  const L = (cle, fr, p) => { const x = t ? t(cle, p) : cle; return x === cle ? fr : x; };
  if (min <= 0) return { texte: L("rrp.delaiExpire", "Délai dépassé"), urgent: true };
  const h = Math.floor(min / 60);
  const duree = h ? `${h} h ${String(min % 60).padStart(2, "0")}` : `${min} min`;
  return { texte: L("rrp.expireDans", `Expire dans ${duree}`, { duree }), urgent: min <= 30 };
}

