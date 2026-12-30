import { useState, useCallback } from "react";

// Rôles & permissions : état et actions sortis d'AdminPanel.jsx le 2026-11-02, à l'identique.
export default function useRoles({
  headers, showToast, token,
}) {
  // Rôles & Permissions
  const [adminAccounts,     setAdminAccounts]     = useState([]);
  const [rolesLoading,      setRolesLoading]      = useState(false);
  const [rolesSavingId,     setRolesSavingId]     = useState(null);
  // Postes (server/constants/adminScopes.js ADMIN_POSTES) et échéance de la
  // double authentification, renvoyés avec la liste des comptes.
  const [adminPostes,       setAdminPostes]       = useState({});
  const [obligation2FA,     setObligation2FA]     = useState(null);

  // ── Rôles & Permissions ──────────────────────────────────────────────────────
  const loadAdminAccounts = useCallback(async () => {
    if (!token) return;
    setRolesLoading(true);
    try {
      const r = await fetch("/api/users/admin/accounts", { headers });
      if (r.ok) {
        const d = await r.json();
        setAdminAccounts(d.admins || []);
        setAdminPostes(d.postes || {});
        setObligation2FA(d.obligation2FA || null);
      } else if (r.status === 403) {
        // Échéance passée et compte sans double authentification : le serveur
        // refuse toute l'administration (middleware/auth.js, refus2FA).
        const d = await r.json().catch(() => ({}));
        if (d.code === "ADMIN_2FA_REQUIS") setObligation2FA({ des: d.depuis || null, active: true });
      }
    } catch { /* ignore */ }
    setRolesLoading(false);
  }, [token, headers]);

  // Échéance de la 2FA obligatoire, lisible par tout administrateur quel que
  // soit son poste (GET /api/auth/2fa/obligation) — la liste des comptes, elle,
  // est réservée à l'administrateur général.
  const loadObligation2FA = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch("/api/auth/2fa/obligation", { headers });
      if (r.ok) {
        const d = await r.json();
        setObligation2FA({ des: d.des || null, active: !!d.active });
      }
    } catch { /* ignore */ }
  }, [token, headers]);

  const applyAdminScope = async (adminId, next) => {
    setRolesSavingId(adminId);
    try {
      const r = await fetch(`/api/users/admin/${adminId}/scope`, {
        method: "PATCH", headers,
        body: JSON.stringify({ scope: next }),
      });
      const data = await r.json();
      if (!r.ok) { showToast(data.message || "Erreur", "error"); return; }
      // Donner l'accès Direction attend l'accord d'un second administrateur
      // Direction (onglet « Validations »).
      if (r.status === 202) { showToast(data.message || "Demande envoyée pour validation.", "success"); return; }
      showToast("Poste mis à jour", "success");
      loadAdminAccounts();
    } catch { showToast("Erreur réseau", "error"); }
    finally { setRolesSavingId(null); }
  };

  return {
    adminAccounts, adminPostes, applyAdminScope, loadAdminAccounts, loadObligation2FA, obligation2FA, rolesLoading, rolesSavingId,
  };
}
