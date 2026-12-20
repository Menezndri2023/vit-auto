import { useState, useCallback } from "react";

// Emails & livraison : état et actions sortis d'AdminPanel.jsx le 2026-11-02, à l'identique.
export default function useEmailsLivraison({
  headers, token,
}) {
  // Emails & livraison — voir commWebhookController.js pour l'origine des
  // statuts "bounced"/"complained" (webhook Resend, sans lequel un email
  // rejeté par le serveur destinataire restait indiscernable d'un email
  // réellement livré).
  const [emailStats,           setEmailStats]           = useState(null);
  const [emailFailures,        setEmailFailures]        = useState([]);
  const [emailDeliveryLoading, setEmailDeliveryLoading] = useState(false);
  // Pastille du menu (20/12/2026) : échecs des 7 derniers jours seulement — la
  // longueur de la liste (100 derniers échecs, toutes dates) ne redescendait jamais.
  const [echecsEmailRecents,   setEchecsEmailRecents]   = useState(0);

  // ── Emails & livraison (bounces/échecs Resend) ───────────────────────────────
  const loadEmailDelivery = useCallback(async () => {
    if (!token) return;
    setEmailDeliveryLoading(true);
    try {
      const [sRes, fRes] = await Promise.all([
        fetch("/api/comm/stats", { headers }),
        fetch("/api/comm/failures?limit=100", { headers }),
      ]);
      if (sRes.ok) setEmailStats((await sRes.json()).stats);
      if (fRes.ok) {
        const liste = (await fRes.json()).failures || [];
        setEmailFailures(liste);
        const depuis = Date.now() - 7 * 86400000;
        setEchecsEmailRecents(liste.filter((f) => new Date(f.createdAt).getTime() >= depuis).length);
      }
    } catch { /* ignore */ }
    setEmailDeliveryLoading(false);
  }, [token, headers]);

  return {
    emailDeliveryLoading, emailFailures, echecsEmailRecents, emailStats, loadEmailDelivery,
  };
}
