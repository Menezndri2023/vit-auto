// ═══════════════════════════════════════════════════════════════════════════
// FICHE DU COMPTE (02/01/2027) — demande de l'exploitant : « distinguer chaque
// compte dans l'administration, surtout les partenaires, leurs entités,
// métiers, formule et tout ce que je devrais savoir sur cet utilisateur ».
// ═══════════════════════════════════════════════════════════════════════════
// Complète le dossier partenaire (services/dossierPartenaire.js) de ce qu'il
// ne disait pas, pour TOUT compte (client, partenaire, administrateur) :
//   · résumé du type de compte (client / partenaire société ou indépendant /
//     administrateur et son poste), compte de test ou de démonstration ;
//   · compte et sécurité : dernière connexion, mode de connexion, contact
//     vérifié, double authentification, parrain ;
//   · formule : palier effectif, dates, essai, reconduction, suspension pour
//     impayé, Offre Partenaire Fondateur, mises en avant en cours, crédits ;
//   · finances : solde du relevé par devise, à facturer, virements déclarés ;
//   · en tant que client : réservations faites, dépenses terminées par devise,
//     points de fidélité, dossiers d'import.
// Aussi : résumé court par compte pour la LISTE des comptes (resumesComptes),
// calculé par lots — jamais une requête par compte.
import User from "../models/User.js";
import Subscription from "../models/Subscription.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import Booking from "../models/Booking.js";
import DossierImport from "../models/DossierImport.js";
import ReglementVitAuto from "../models/ReglementVitAuto.js";
import { LIBELLE_PLAN } from "../constants/planFeatures.js";
import { LIBELLES_PALIER } from "../constants/miseEnAvant.js";
import { ADMIN_POSTES, posteDe } from "../constants/adminScopes.js";
import { estEmailDeTest } from "../constants/testAccounts.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";
import { secteursDuPartenaire, SECTEUR_LABELS } from "../constants/partnerTaxonomy.js";
import { planActifDe, planEffectif } from "./planAccess.js";
import { fondateurActif, finOffreFondateur, idsFondateursActifs } from "./fondateur.js";
import { releveDeCompte } from "./finance/tableauFinance.js";
import { commandesAFacturer, suspendueImpaye } from "./finance/facturationFormules.js";
import { arrondiDevise } from "./payment/montants.js";

// Société ou indépendant : lu du type d'entité déclaré (entityType, sinon
// sellerType). Un particulier, un auto-entrepreneur ou un chauffeur seul est
// « indépendant » ; une entreprise, un concessionnaire, une agence, « société ».
const SOCIETES = new Set(["entreprise", "concessionnaire", "professionnel", "societe", "agence", "sarl", "sa"]);
export function natureEntite(user) {
  const e = String(user?.entityType || user?.sellerType || "").toLowerCase();
  if (!e) return null;
  return SOCIETES.has(e) ? "societe" : "independant";
}

/** Type de compte lisible, pour distinguer les comptes d'un coup d'œil. */
export function typeDeCompte(user) {
  if (user.role === "admin") {
    const poste = posteDe(user.adminScope || []);
    return { code: "admin", libelle: "Administrateur", detail: ADMIN_POSTES[poste]?.label || (poste === "direction" ? "Direction (admin général)" : "Poste personnalisé") };
  }
  if (user.role === "partenaire") {
    const n = natureEntite(user);
    return { code: "partenaire", libelle: "Partenaire", detail: n === "societe" ? "Société" : n === "independant" ? "Indépendant" : "Entité non précisée" };
  }
  return { code: "client", libelle: "Client", detail: null };
}

const marqueurs = (user) => ({
  compteTest: user.isTestAccount === true || estEmailDeTest(user.email),
  compteDemo: String(user.email || "").toLowerCase() === EMAIL_COMPTE_DEMO,
});

/**
 * Résumé court de chaque compte de la liste admin : type, formule effective,
 * Offre Fondateur en cours, nombre d'entreprises, métiers, marqueurs.
 * Trois requêtes pour toute la page, quel que soit le nombre de comptes.
 */
export async function resumesComptes(users, maintenant = new Date()) {
  const partenaires = users.filter((u) => u.role === "partenaire").map((u) => u._id);
  const [subs, entreprises, fondateurs] = await Promise.all([
    partenaires.length ? Subscription.find({ vendor: { $in: partenaires } }).select("vendor plan planDetails").lean() : [],
    partenaires.length ? PartnerBusiness.aggregate([{ $match: { owner: { $in: partenaires } } }, { $group: { _id: "$owner", n: { $sum: 1 } } }]) : [],
    partenaires.length ? idsFondateursActifs(maintenant).catch(() => []) : [],
  ]);
  const subDe = new Map(subs.map((s) => [String(s.vendor), s]));
  const nbEntreprises = new Map(entreprises.map((e) => [String(e._id), e.n]));
  const fondateursSet = new Set(fondateurs.map(String));
  return new Map(users.map((u) => {
    const id = String(u._id);
    let formule = null;
    if (u.role === "partenaire") {
      const sub = subDe.get(id);
      const paye = planActifDe(sub) ? sub.plan : "free";
      const fondateur = fondateursSet.has(id);
      const code = paye === "free" && fondateur ? "business" : paye;
      formule = {
        code, libelle: LIBELLE_PLAN[code] || code, fondateur,
        essai: !!(planActifDe(sub) && sub.planDetails?.isTrial),
        suspendueImpaye: suspendueImpaye(sub),
        finLe: planActifDe(sub) ? sub.planDetails.endDate : null,
      };
    }
    return [id, {
      type: typeDeCompte(u),
      formule,
      entreprises: nbEntreprises.get(id) || 0,
      metiers: u.role === "partenaire" ? secteursDuPartenaire(u).map((s) => SECTEUR_LABELS[s] || s) : [],
      ...marqueurs(u),
    }];
  }));
}

/** Blocs de la fiche du compte, en plus du dossier partenaire. */
export async function complementFicheCompte(userId, maintenant = new Date()) {
  const user = await User.findById(userId)
    .select("firstName lastName email role adminScope entityType sellerType isTestAccount isFounder lastLogin authProvider emailVerified phoneVerified twoFactor.enabled twoFactor.enabledAt referredBy loyaltyPoints createdAt")
    .populate("referredBy", "firstName lastName email")
    .lean();
  if (!user) return null;
  const partenaire = user.role === "partenaire";

  const [sub, plan, fondateur, finFondateur, releve, aFacturer, declares, resasClient, depenses, dossiersImport] = await Promise.all([
    partenaire ? Subscription.findOne({ vendor: user._id }).lean() : null,
    partenaire ? planEffectif(user._id, maintenant).catch(() => "free") : null,
    partenaire ? fondateurActif(user._id, maintenant).catch(() => false) : false,
    partenaire ? finOffreFondateur(user._id).catch(() => null) : null,
    releveDeCompte(user._id, { depuis: "2000-01-01" }, maintenant).catch(() => ({ devises: [] })),
    partenaire ? commandesAFacturer({ partnerId: user._id }).catch(() => []) : [],
    ReglementVitAuto.aggregate([
      { $match: { partenaire: user._id, statut: "declare" } },
      { $group: { _id: "$deviseDeclaree", montant: { $sum: "$montantDeclare" }, nombre: { $sum: 1 } } },
    ]),
    Booking.aggregate([{ $match: { client: user._id } }, { $group: { _id: "$status", n: { $sum: 1 }, derniere: { $max: "$createdAt" } } }]),
    Booking.aggregate([
      { $match: { client: user._id, status: "completed" } },
      { $group: { _id: "$devise", montant: { $sum: { $ifNull: ["$transaction.finalAmount", "$montantTotal"] } }, n: { $sum: 1 } } },
    ]),
    DossierImport.countDocuments({ client: user._id }),
  ]);

  // ── Formule et mises en avant (partenaires) ────────────────────────────────
  let formule = null;
  if (partenaire) {
    const actif = planActifDe(sub);
    const pd = sub?.planDetails || {};
    const derniere = [...(sub?.paymentHistory || [])].filter((p) => p.status !== "annule").sort((a, b) => new Date(b.paidAt || 0) - new Date(a.paidAt || 0))[0];
    const boostsEnCours = (sub?.boosts || [])
      .filter((b) => b.isActive && b.endDate && new Date(b.endDate) > maintenant)
      .map((b) => ({ palier: b.tier, libelle: LIBELLES_PALIER[b.tier] || b.tier, cible: b.cible || "vehicule", debut: b.startDate || null, fin: b.endDate }));
    formule = {
      code: plan, libelle: LIBELLE_PLAN[plan] || plan,
      abonnement: actif ? {
        code: sub.plan, libelle: LIBELLE_PLAN[sub.plan] || sub.plan,
        debut: pd.startDate || null, fin: pd.endDate || null, essai: !!pd.isTrial,
        renouvellementAuto: sub.renouvellementAuto === true && !pd.isTrial,
        dureeMois: derniere?.dureeMois || null,
      } : null,
      suspendueImpaye: suspendueImpaye(sub) ? { reference: pd.suspendueImpaye.reference || null, le: pd.suspendueImpaye.le || null } : null,
      fondateur: { actif: !!fondateur, fin: fondateur ? finFondateur : null, inscrit: !!user.isFounder },
      misesEnAvant: { enCours: boostsEnCours, creditsPack: sub?.creditsUne || 0, total: (sub?.boosts || []).length },
    };
  }

  // ── Finances ───────────────────────────────────────────────────────────────
  const aFacturerParDevise = {};
  for (const l of aFacturer) {
    const d = l.currency || "USD";
    aFacturerParDevise[d] = arrondiDevise((aFacturerParDevise[d] || 0) + (l.commissionAmount || 0), d);
  }
  const finances = {
    soldes: releve.devises.map((c) => ({ devise: c.devise, solde: c.soldeCloture, facture: c.totalDebit, regle: c.totalCredit })),
    aFacturer: Object.entries(aFacturerParDevise).map(([devise, montant]) => ({ devise, montant })),
    enVerification: declares.map((d) => ({ devise: d._id, montant: arrondiDevise(d.montant, d._id), nombre: d.nombre })),
  };

  // ── En tant que client ─────────────────────────────────────────────────────
  const parStatut = Object.fromEntries(resasClient.map((r) => [r._id, r.n]));
  const totalResas = resasClient.reduce((t, r) => t + r.n, 0);
  const client = {
    reservations: totalResas,
    terminees: parStatut.completed || 0,
    enCours: totalResas - (parStatut.completed || 0) - (parStatut.cancelled || 0),
    annulees: parStatut.cancelled || 0,
    derniereReservation: resasClient.reduce((m, r) => (r.derniere && (!m || r.derniere > m) ? r.derniere : m), null),
    depenses: depenses.map((d) => ({ devise: d._id || "USD", montant: arrondiDevise(d.montant, d._id || "USD"), commandes: d.n })),
    pointsFidelite: user.loyaltyPoints || 0,
    dossiersImport,
  };

  return {
    type: typeDeCompte(user),
    ...marqueurs(user),
    securite: {
      derniereConnexion: user.lastLogin || null,
      connexionPar: { local: "E-mail et mot de passe", google: "Google", apple: "Apple" }[user.authProvider] || "E-mail et mot de passe",
      emailVerifie: !!user.emailVerified,
      telephoneVerifie: !!user.phoneVerified,
      doubleAuthentification: !!user.twoFactor?.enabled,
      parrain: user.referredBy ? { id: user.referredBy._id, nom: [user.referredBy.firstName, user.referredBy.lastName].filter(Boolean).join(" ") || user.referredBy.email } : null,
    },
    formule,
    finances,
    client,
  };
}
