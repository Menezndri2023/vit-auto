// Mesure d'usage des espaces partenaire (étape 5, 2026-12-09) : signale au
// serveur l'ouverture d'une rubrique, une seule fois par rubrique et par
// chargement de page. Silencieux : une mesure qui échoue ne gêne jamais le
// partenaire, et rien n'est stocké sur l'appareil.
const dejaNotees = new Set();

export function noterOuvertureEspace(token, espace, rubrique) {
  if (!token || !espace || !rubrique) return;
  const cle = `${espace}|${rubrique}`;
  if (dejaNotees.has(cle)) return;
  dejaNotees.add(cle);
  try {
    fetch("/api/analytics/espace-partenaire", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ espace, rubrique }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* mesure facultative */ }
}

// Pour les tests uniquement.
export const _oublierMesures = () => dejaNotees.clear();
