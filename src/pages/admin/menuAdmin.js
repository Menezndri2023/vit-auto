// ══════════════════════════════════════════════════════════════════════════════
// MENU D'ADMINISTRATION À 29 ENTRÉES (exploitant, 14/12/2026)
//
// Avant : 51 onglets dans 10 rubriques — une même tâche éclatée sur plusieurs
// onglets (9 pour la confiance partenaire, 3 pour répondre à quelqu'un…).
// Désormais une entrée du menu peut regrouper plusieurs écrans, affichés en
// sous-onglets en haut de page. AUCUN écran n'est réécrit : chaque sous-onglet
// est l'ancien onglet, avec sa clé (?tab=…), son aide et ses droits par poste.
//
// `membres` : clé d'onglet seule (libellé du menu d'origine) ou [clé, libellé
// court du sous-onglet]. Le premier membre visible par le poste s'ouvre au clic.
// ══════════════════════════════════════════════════════════════════════════════

export const MENU_ADMIN = [
  {
    label: "PILOTAGE",
    description: "Votre file, les chiffres et les décisions",
    entrees: [
      { id: "mon_poste", membres: ["mon_poste"] },
      { id: "dashboard", membres: ["dashboard"] },
      { id: "direction", label: "Direction et statistiques", membres: [["direction", "Direction"], ["analytics", "Statistiques"]] },
      { id: "validations", membres: ["validations"] },
    ],
  },
  {
    label: "PARTENAIRES",
    description: "Qui est inscrit, vérifié, suivi",
    entrees: [
      {
        id: "partenaires", label: "Dossiers partenaires",
        membres: [
          ["kyc", "Identités"], ["partner_verif", "Vérification"],
          ["secteurs", "Secteurs"], ["founding_partners", "Offre Partenaire Fondateur"], ["pms_partners", "Vitrines"],
          ["rental_policies", "Politiques de location"], ["exportateurs", "Exportateurs"],
        ],
      },
      { id: "partner_crm", membres: ["partner_crm"] },
      { id: "users", membres: ["users"] },
    ],
  },
  {
    label: "ANNONCES",
    description: "Tout ce qui est publié, par métier",
    entrees: [
      { id: "annonces", label: "Annonces", membres: [["catalogue", "Véhicules"], ["chauffeurs", "Chauffeurs"], ["activites", "Loisirs"], ["pieces", "Pièces"]] },
      { id: "mise_en_avant", label: "Mise en avant et publicités", membres: [["marketing", "Mise en avant"], ["ads", "Publicités"]] },
    ],
  },
  {
    label: "CLIENTS ET RÉSERVATIONS",
    description: "Demandes des clients, de bout en bout",
    entrees: [
      { id: "reservations", label: "Réservations", membres: [["bookings", "Réservations"], ["pending_validation", "À valider"], ["contrats", "Contrats"]] },
      { id: "sales_leads", membres: ["sales_leads"] },
      { id: "demandes_services", label: "Demandes de services", membres: [["financement", "Financement"], ["assurance", "Assurance"], ["service_requests", "Autres services"]] },
    ],
  },
  {
    label: "IMPORT-EXPORT",
    description: "Transactions, dossiers, transport et coûts",
    entrees: [
      { id: "import_export", membres: ["import_export"] },
      { id: "dossiers_import", membres: ["dossiers_import"] },
      { id: "logistique_transit", label: "Logistique et transit", membres: [["logistique", "Logistique"], ["zone_transit", "Zone de transit"]] },
      { id: "tarifs_import", label: "Tarifs import", membres: [["transport", "Transport international"], ["import_cost", "Coûts d'import"]] },
    ],
  },
  {
    label: "FINANCE",
    description: "Commissions, factures, règlements",
    entrees: [
      // Tableau de bord financier (lot F4, 02/01/2027) : sous-onglet ouvert en premier.
      { id: "factures", label: "Tableau et factures", membres: [["tableau_finance", "Tableau de bord"], ["factures", "Factures"]] },
      { id: "commissions", membres: ["commissions"] },
      { id: "paiements", membres: ["paiements"] },
      { id: "reversements", membres: ["reversements"] },
      { id: "business_config", membres: ["business_config"] },
    ],
  },
  {
    label: "SUPPORT ET MODÉRATION",
    description: "Répondre, arbitrer, modérer",
    entrees: [
      { id: "demandes_support", label: "Demandes et conversations", membres: [["support", "Conversations"], ["assistance", "Tickets"], ["whatsapp", "Robot WhatsApp"]] },
      { id: "litiges", membres: ["litiges"] },
      { id: "moderation", label: "Modération", membres: [["reports", "Signalements"], ["reviews", "Avis"], ["chat_supervision", "Messagerie client ↔ partenaire"]] },
    ],
  },
  {
    label: "COMMUNICATION",
    description: "Messages envoyés par VIT AUTO",
    entrees: [
      { id: "notifications", membres: ["notifications"] },
      { id: "email_delivery", membres: ["email_delivery"] },
    ],
  },
  {
    label: "SYSTÈME",
    description: "Accès, traces et état technique",
    entrees: [
      { id: "roles", membres: ["roles"] },
      { id: "audit", membres: ["audit"] },
      { id: "system_health", membres: ["system_health"] },
    ],
  },
];

// Onglet → entrée du menu qui le contient.
export const ENTREE_DE_ONGLET = Object.fromEntries(
  MENU_ADMIN.flatMap((g) => g.entrees).flatMap((e) => e.membres.map((m) => [Array.isArray(m) ? m[0] : m, e.id])),
);

/**
 * Construit le menu affiché : `onglets` = { clé: { label, icon, badge } } (le
 * catalogue complet des onglets), `peutVoir(clé)` = droits du poste. Une
 * entrée sans aucun membre visible disparaît ; sa pastille additionne celles
 * de ses membres visibles.
 */
export function construireMenu(onglets, peutVoir) {
  return MENU_ADMIN.map((g) => ({
    label: g.label,
    description: g.description,
    items: g.entrees.map((e) => {
      const membres = e.membres
        .map((m) => (Array.isArray(m) ? { key: m[0], label: m[1] } : { key: m, label: onglets[m]?.label }))
        .filter((m) => onglets[m.key] && peutVoir(m.key));
      if (!membres.length) return null;
      const badge = membres.reduce((n, m) => n + (Number(onglets[m.key].badge) > 0 ? Number(onglets[m.key].badge) : 0), 0);
      const premier = onglets[membres[0].key];
      return {
        id: e.id,
        key: membres[0].key,
        label: e.label || premier.label,
        icon: premier.icon,
        badge: badge || undefined,
        membres: membres.map((m) => ({ ...m, badge: Number(onglets[m.key].badge) > 0 ? Number(onglets[m.key].badge) : 0 })),
      };
    }).filter(Boolean),
  })).filter((g) => g.items.length > 0);
}
