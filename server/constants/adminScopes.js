// ═══════════════════════════════════════════════════════════════════════════
// PERMISSIONS ADMIN — source unique de vérité
// ═══════════════════════════════════════════════════════════════════════════
// Deux niveaux, et deux seulement :
//
//   1. ADMIN GÉNÉRAL — accès à TOUTE l'administration VIT AUTO.
//      N'a besoin d'AUCUNE permission : ses identifiants de connexion
//      suffisent. C'est le niveau par défaut de tout compte administrateur,
//      représenté par un adminScope vide (le défaut) ou contenant
//      explicitement "super_admin" — les deux sont équivalents.
//      Seul habilité à promouvoir un compte en admin, à restreindre un autre
//      admin, à l'activer/désactiver ou à le supprimer. Au moins un admin
//      général actif doit exister en permanence (garde-fou dans
//      usersController.updateAdminScope).
//
//   2. ADMIN À ACCÈS ASSIGNÉ — restriction OPT-IN.
//      Dès qu'un ou plusieurs domaines lui sont attribués, le compte n'agit
//      QUE dans ces domaines. Les onglets hors de son périmètre sont masqués
//      côté interface (TAB_SCOPES dans AdminPanel.jsx) ET refusés côté serveur
//      (requireAdminScope) — les deux, jamais l'un sans l'autre.
//
// Restreindre est donc toujours une décision explicite ; un compte admin ne
// peut pas se retrouver sans aucun droit par simple oubli, ce qui donnait un
// panneau d'administration vide et incompréhensible.

export const ADMIN_SCOPES = [
  "super_admin",
  "finance",
  "kyc",
  "import_export",
  "support",
  "moderation",
  "users",
  "bookings",
  "catalogue",
  "partners",
  "transitaire",
  "lecture_seule",
];

// Libellés affichés dans l'écran « Rôles & Permissions ».
export const ADMIN_SCOPE_LABELS = {
  super_admin:   { label: "Admin général",      icon: "👑", desc: "Accès total — peut tout gérer, y compris les autres comptes admin" },
  finance:       { label: "Finance",            icon: "💰", desc: "Factures, commissions, reversements, paiements, tarification" },
  kyc:           { label: "KYC & Identités",    icon: "🛡️", desc: "Dossiers KYC et pièces d'identité soumises" },
  import_export: { label: "Import / Export",    icon: "🌍", desc: "Transactions internationales, annonces export, logistique" },
  support:       { label: "Support client",     icon: "💬", desc: "Conversations, notifications, WhatsApp" },
  moderation:    { label: "Modération",         icon: "🚩", desc: "Avis clients et signalements" },
  users:         { label: "Comptes",            icon: "👥", desc: "Comptes clients et partenaires : rôles, activation, suppression" },
  bookings:      { label: "Réservations",       icon: "📋", desc: "Validation des demandes, litiges, statuts, export" },
  catalogue:     { label: "Catalogue",          icon: "🚗", desc: "Annonces véhicules, chauffeurs, activités et publicités" },
  partners:      { label: "Partenaires",        icon: "🤝", desc: "Onboarding, certification, vérification, CRM, showrooms" },
  transitaire:   { label: "Transit & Logistique", icon: "🚢", desc: "Assignation des dossiers export aux transitaires et agents, suivi d'expédition" },
  lecture_seule: { label: "Lecture seule",      icon: "👁️", desc: "Consulte finance, réservations, catalogue et import/export sans rien modifier (expert-comptable, associé)" },
};

// ── Postes (gouvernance 2026-11-30) ─────────────────────────────────────────
// Un poste = un ensemble de domaines nommé comme un métier : on attribue un
// poste, pas onze cases. Le poste n'est pas stocké : il se DÉDUIT de
// adminScope (posteDe). Un ensemble qui ne correspond à aucun poste s'affiche
// « Personnalisé ». « Opérations & conformité » réunit, à la demande de
// l'exploitant, le responsable opérations et la conformité (KYC).
export const ADMIN_POSTES = {
  direction: {
    label: "Direction", scopes: ["super_admin"],
    desc: "Accès complet. Nomme et retire les administrateurs, valide les actions sensibles, consulte le journal d'audit.",
  },
  operations_conformite: {
    label: "Opérations & conformité", scopes: ["bookings", "catalogue", "partners", "moderation", "kyc", "users"],
    desc: "Réservations, litiges, annonces, partenaires (inscription, vérification, certification), KYC, comptes, avis et signalements.",
  },
  support: {
    label: "Support client", scopes: ["support", "moderation"],
    desc: "Conversations, WhatsApp, tickets d'assistance, notifications, avis et signalements.",
  },
  finance: {
    label: "Finance", scopes: ["finance"],
    desc: "Factures, commissions, reversements, paiements, taux de change, configuration métier.",
  },
  import_export: {
    label: "Import / Export", scopes: ["import_export", "transitaire"],
    desc: "Exportateurs, annonces export, dossiers d'importation, transitaires et logistique.",
  },
  lecture_seule: {
    label: "Lecture seule", scopes: ["lecture_seule"],
    desc: "Consulte finance, réservations, catalogue et import/export. Ne modifie rien, ne voit ni pièces d'identité ni conversations.",
  },
};

export const posteDe = (scope = []) => {
  const s = [...new Set(scope)].sort();
  if (s.length === 0 || s.includes("super_admin")) return "direction";
  for (const [cle, p] of Object.entries(ADMIN_POSTES)) {
    const attendu = [...p.scopes].sort();
    if (attendu.length === s.length && attendu.every((x, i) => x === s[i])) return cle;
  }
  return "personnalise";
};

// Domaines que le poste Lecture seule peut CONSULTER (méthodes GET/HEAD
// uniquement). Exclus volontairement : KYC et partenaires (pièces d'identité),
// support (conversations privées), comptes (données personnelles), et tout ce
// qui est réservé à la Direction.
export const LECTURE_SEULE_DOMAINES = ["finance", "bookings", "catalogue", "import_export", "transitaire"];

const METHODES_LECTURE = new Set(["GET", "HEAD"]);
export const lectureSeuleAutorise = (user, method, domaines) =>
  (user?.adminScope || []).includes("lecture_seule") &&
  METHODES_LECTURE.has(String(method || "GET").toUpperCase()) &&
  domaines.some((d) => LECTURE_SEULE_DOMAINES.includes(d));

// ── Double authentification obligatoire pour les administrateurs ────────────
// AUCUNE DATE PAR DÉFAUT (décision de l'exploitant, 2026-12-01 : les postes
// ne sont pas encore pourvus). Tant que la variable ADMIN_2FA_DES n'est pas
// posée sur le serveur, la 2FA est seulement RECOMMANDÉE (bandeau). Le jour
// où l'exploitant fixe une date (ADMIN_2FA_DES=2027-03-01 sur Render), un
// compte admin sans 2FA n'agit plus en admin à partir de cette date (403
// ADMIN_2FA_REQUIS) tant qu'il ne l'a pas activée — l'écran d'activation
// reste accessible (routes /api/auth/2fa/*, hors administration).
// Coupe-circuit : ADMIN_2FA=off. En tests (NODE_ENV=test, y compris l'API
// locale du hook), l'obligation est inactive sauf ADMIN_2FA=on.
//
// DÉCISION DE L'EXPLOITANT DU 30/12/2026 : obligatoire « à partir de
// maintenant » (l'administrateur général l'a déjà activée) — échéance par
// défaut le 30/12/2026. ADMIN_2FA_DES, si elle est posée et valide, reste
// prioritaire ; une valeur illisible ne lève plus l'obligation.
export const ECHEANCE_2FA_ADMIN = "2026-12-30T00:00:00.000Z";
export const dateObligation2FA = () => {
  const d = process.env.ADMIN_2FA_DES ? new Date(process.env.ADMIN_2FA_DES) : null;
  return d && !Number.isNaN(d.getTime()) ? d : new Date(ECHEANCE_2FA_ADMIN);
};
export const obligation2FAActive = (maintenant = new Date()) => {
  if (process.env.ADMIN_2FA === "off") return false;
  if (process.env.NODE_ENV === "test" && process.env.ADMIN_2FA !== "on") return false;
  const des = dateObligation2FA();
  return !!des && maintenant >= des;
};
export const admin2FAManquante = (user, maintenant = new Date()) =>
  user?.role === "admin" && !user?.twoFactor?.enabled && obligation2FAActive(maintenant);

// Un admin général passe partout — utilisé côté serveur ET repris à
// l'identique côté interface (canSeeTab). Aucune permission n'est requise :
// un compte admin sans restriction explicite EST un administrateur général.
export const isGeneralAdmin = (user) => {
  if (user?.role !== "admin") return false;
  const scopes = user.adminScope || [];
  return scopes.length === 0 || scopes.includes("super_admin");
};

export const hasAdminScope = (user, scope) =>
  isGeneralAdmin(user) || (user?.role === "admin" && (user.adminScope || []).includes(scope));

// ── Pouvoir admin DANS UN DOMAINE, pour les contrôleurs partagés ────────────
// Faille corrigée (gouvernance 2026-11-30) : une centaine de contrôleurs
// testaient seulement `req.user.role === "admin"`. Sur une route ouverte à
// tous les comptes connectés (changer le statut d'une réservation, modifier
// une annonce, lire un paiement…), un admin restreint au Support passait donc
// partout comme un admin général. agitEnAdmin(req, domaine…) remplace ce test :
//   - la route a déjà vérifié un domaine (requireAdminScope, requireAnyAdminScope,
//     requireGeneralAdmin posent req.adminScopeVerifie) → vrai ;
//   - sinon : admin général, ou admin assigné à l'un des domaines cités.
// Un admin hors domaine est alors traité comme un compte ordinaire : il ne voit
// que ce qui lui appartient.
export const agitEnAdmin = (req, ...domaines) => {
  const u = req?.user;
  if (u?.role !== "admin") return false;
  if (admin2FAManquante(u)) return false;
  if (req.adminScopeVerifie) return true;
  if (lectureSeuleAutorise(u, req.method, domaines)) return true;
  if (isGeneralAdmin(u)) return true;
  const miens = u.adminScope || [];
  return domaines.some((d) => miens.includes(d));
};
