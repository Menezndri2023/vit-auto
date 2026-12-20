// Aides partagées par les écrans de campagnes (CRM lots 4 et 5).
export const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".85rem", minHeight: 44, boxSizing: "border-box", width: "100%" };
export const bouton = (fond, texte = "#fff") => ({ padding: "8px 14px", border: fond === "#fff" ? "1.5px solid #0f1b3f" : "none", borderRadius: 8, background: fond, color: texte, fontWeight: 700, fontSize: ".82rem", cursor: "pointer", minHeight: 44 });

export async function appeler(url, headers, { method = "GET", corps } = {}) {
  const r = await fetch(url, {
    method,
    headers: corps ? { ...headers, "Content-Type": "application/json" } : headers,
    ...(corps ? { body: JSON.stringify(corps) } : {}),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `Erreur ${r.status}`);
  return d;
}
