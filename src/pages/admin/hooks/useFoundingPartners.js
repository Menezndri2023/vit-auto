import { useState, useCallback } from "react";

// Founding Partners : état et actions sortis d'AdminPanel.jsx le 2026-11-02, à l'identique.
export default function useFoundingPartners({
  fetchPaged, headers, showToast, token,
}) {
  // Founding Partner Onboarding Admin
  const [foundingList,      setFoundingList]     = useState([]);
  const [foundingStats,     setFoundingStats]    = useState(null);
  const [foundingLoading,   setFoundingLoading]  = useState(false);
  const [foundingDetail,    setFoundingDetail]   = useState(null);
  const [foundingNote,      setFoundingNote]     = useState("");
  const [foundingAction,    setFoundingAction]   = useState(null); // { id, type: 'retirer' }
  const [foundingSubmitting, setFoundingSubmitting] = useState(false); // évite le double-clic — utilisé uniquement par le MODAL (une seule cible à la fois)
  // Bug réel corrigé (audit — remonté par l'utilisateur) : les boutons "Relancer"/
  // "Envoyer Accord"/"Renvoyer la LOI"/"Renvoyer l'accord" de CHAQUE ligne du
  // tableau Founding Partner partageaient tous le même booléen foundingSubmitting
  // — cliquer "Relancer" sur UN partenaire désactivait/grisait visuellement les
  // boutons de TOUS les autres partenaires de la liste pendant l'appel réseau
  // (aucun mauvais envoi ne partait réellement, mais l'admin le percevait comme
  // "le bouton s'active pour tous"). Un id précis (plutôt qu'un booléen global)
  // permet de ne griser que le bouton de la ligne réellement concernée.
  const [foundingRowActionId, setFoundingRowActionId] = useState(null);
  // CRM Directory
  const [foundingView,      setFoundingView]     = useState("onboarding"); // "onboarding" | "crm"
  const [foundingCRMFilter, setFoundingCRMFilter]= useState("");           // crmStatus filter
  const [foundingCRMEdit,   setFoundingCRMEdit]  = useState(null);         // { id, data: {...} }

  const loadFoundingPartners = useCallback(async () => {
    if (!token) return;
    setFoundingLoading(true);
    try {
      const [listRes, statsRes] = await Promise.all([
        fetchPaged("/api/partner-onboarding/admin/list", { limit: 5000, pageSize: 100, key: "onboardings" }),
        fetch("/api/partner-onboarding/admin/stats",          { headers }),
      ]);
      // Toutes les pages (fetchPaged) — l'onglet n'en montrait que 100.
      setFoundingList(listRes.items || []);
      if (statsRes.ok) setFoundingStats(await statsRes.json());
    } catch { /* ignore */ }
    setFoundingLoading(false);
  }, [token, headers, fetchPaged]);

  // Relance une entité SANS AUCUN dossier de l'Offre Partenaire Fondateur (voir adminList,
  // lignes "orphanRows" — un partenaire ayant une entité PartnerBusiness mais
  // n'ayant jamais cliqué "Commencer ma candidature"). `id` est ici l'ID de
  // l'entité (PartnerBusiness), pas d'un PartnerOnboarding — il n'en existe pas.
  const foundingRelaunchBusiness = async (businessId) => {
    if (foundingRowActionId) return;
    setFoundingRowActionId(businessId);
    try {
      const r = await fetch(`/api/partner-onboarding/admin/relaunch-business/${businessId}`, {
        method: "POST", headers,
      });
      const data = await r.json();
      if (!r.ok) { showToast(data.message || "Erreur", "error"); return; }
      showToast("Invitation à démarrer sa candidature envoyée par email", "success");
      loadFoundingPartners();
    } catch { showToast("Erreur réseau", "error"); }
    finally { setFoundingRowActionId(null); }
  };

  // Retrait de l'offre après coup (adhésion en ligne, 23/12/2026) : motif obligatoire.
  const foundingRetirer = async (id, motif) => {
    if (!motif?.trim()) { showToast("Indiquez le motif du retrait", "error"); return; }
    if (foundingSubmitting) return; // évite le double-clic
    setFoundingSubmitting(true);
    try {
      const r = await fetch(`/api/partner-onboarding/admin/${id}/retirer`, {
        method: "POST", headers,
        body: JSON.stringify({ motif }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { showToast(data.message || "Erreur", "error"); return; }
      showToast("Offre retirée — partenaire prévenu", "success");
      setFoundingAction(null);
      setFoundingNote("");
      loadFoundingPartners();
    } catch { showToast("Erreur réseau", "error"); }
    finally { setFoundingSubmitting(false); }
  };

  const foundingUpdateCRM = async (id, data) => {
    try {
      const r = await fetch(`/api/partner-onboarding/admin/${id}/crm`, {
        method: "PATCH", headers,
        body: JSON.stringify(data),
      });
      const json = await r.json();
      if (!r.ok) { showToast(json.message || "Erreur CRM", "error"); return; }
      showToast("CRM mis à jour", "success");
      setFoundingCRMEdit(null);
      setFoundingList((prev) => prev.map((o) =>
        o._id === id ? { ...o, adminCRM: json.adminCRM } : o
      ));
    } catch { showToast("Erreur réseau", "error"); }
  };

  return {
    foundingAction, foundingCRMEdit, foundingCRMFilter, foundingDetail,
    foundingList, foundingLoading, foundingNote, foundingRelaunchBusiness, foundingRetirer,
    foundingRowActionId, foundingStats, foundingSubmitting, foundingUpdateCRM, foundingView, loadFoundingPartners,
    setFoundingAction, setFoundingCRMEdit, setFoundingCRMFilter, setFoundingDetail, setFoundingNote,
    setFoundingView,
  };
}
